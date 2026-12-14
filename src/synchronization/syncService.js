import { db, nowIso } from '@/database/db';
import { getSupabaseClient, getSupabaseConfig } from '@/synchronization/supabaseClient';

const CONFIG_LAST_SYNC = 'last_sync_at';
const CONFIG_CONFLICTS = 'sync_conflicts';

const ENTITY_ORDER = ['torneos', 'equipos', 'listasBuenaFe', 'partidos', 'planillas'];

const REMOTE_TABLE_BY_ENTITY = {
  torneos: 'torneos',
  equipos: 'equipos',
  listasBuenaFe: 'listas_buena_fe',
  partidos: 'partidos',
  planillas: 'planillas',
};

export async function obtenerEstadoSincronizacion() {
  const config = getSupabaseConfig();
  const [pendientes, lastSyncRow, conflictsRow] = await Promise.all([
    db.syncQueue.count(),
    db.appConfig.get(CONFIG_LAST_SYNC),
    db.appConfig.get(CONFIG_CONFLICTS),
  ]);

  const conflictos = Array.isArray(conflictsRow?.valor) ? conflictsRow.valor : [];
  let estado = 'sin_configurar';

  if (config.configured) {
    if (conflictos.length > 0) {
      estado = 'conflicto';
    } else if (pendientes > 0) {
      estado = 'pendiente';
    } else {
      estado = 'sincronizado';
    }
  }

  return {
    configurado: config.configured,
    fuenteConfig: config.source,
    estado,
    pendientes,
    lastSyncAt: lastSyncRow?.valor ?? null,
    conflictos,
  };
}

export async function obtenerSesionActual() {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data, error } = await client.auth.getSession();
  if (error) throw new Error(error.message);
  return data.session ?? null;
}

export async function iniciarSesionEmail(email, password) {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase no está configurado.');
  }
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(error.message);
  return data.session;
}

export async function registrarUsuarioEmail(email, password) {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase no está configurado.');
  }
  const { data, error } = await client.auth.signUp({ email, password });
  if (error) throw new Error(error.message);
  return data;
}

export async function cerrarSesion() {
  const client = getSupabaseClient();
  if (!client) return;
  await client.auth.signOut();
}

async function resolveSyncIdFromLocal(table, localId) {
  if (!localId) return null;
  const item = await table.get(Number(localId));
  return item?.syncId ?? null;
}

async function resolveLocalIdFromSyncId(table, syncId) {
  if (!syncId) return null;
  const item = await table.where('syncId').equals(syncId).first();
  return item?.id ?? null;
}

async function buildRemotePayload(entidad, localRecord, userId) {
  const base = {
    user_id: userId,
    sync_id: localRecord.syncId,
    updated_at: localRecord.updatedAt || nowIso(),
    deleted_at: null,
  };

  if (entidad === 'torneos') {
    return {
      ...base,
      nombre: localRecord.nombre,
      temporada: localRecord.temporada,
      localidad: localRecord.localidad ?? '',
      fecha_inicio: localRecord.fechaInicio ?? '',
      fecha_fin: localRecord.fechaFin ?? '',
      activo: Boolean(localRecord.activo),
    };
  }

  if (entidad === 'equipos') {
    const torneoSyncId = await resolveSyncIdFromLocal(db.torneos, localRecord.torneoId);
    if (!torneoSyncId) return null;
    return {
      ...base,
      torneo_sync_id: torneoSyncId,
      nombre: localRecord.nombre,
      club: localRecord.club ?? '',
      categoria: localRecord.categoria,
      rama: localRecord.rama,
      localidad: localRecord.localidad ?? '',
    };
  }

  if (entidad === 'listasBuenaFe') {
    const [torneoSyncId, equipoSyncId] = await Promise.all([
      resolveSyncIdFromLocal(db.torneos, localRecord.torneoId),
      resolveSyncIdFromLocal(db.equipos, localRecord.equipoId),
    ]);
    if (!torneoSyncId || !equipoSyncId) return null;
    return {
      ...base,
      torneo_sync_id: torneoSyncId,
      equipo_sync_id: equipoSyncId,
      nombre_archivo: localRecord.nombreArchivo ?? '',
      fecha_importacion: localRecord.fechaImportacion ?? '',
      jugadores: localRecord.jugadores ?? [],
      cuerpo_tecnico: localRecord.cuerpoTecnico ?? [],
      observaciones: localRecord.observaciones ?? '',
    };
  }

  if (entidad === 'partidos') {
    const [torneoSyncId, equipoASyncId, equipoBSyncId, listaASyncId, listaBSyncId] =
      await Promise.all([
        resolveSyncIdFromLocal(db.torneos, localRecord.torneoId),
        resolveSyncIdFromLocal(db.equipos, localRecord.equipoAId),
        resolveSyncIdFromLocal(db.equipos, localRecord.equipoBId),
        resolveSyncIdFromLocal(db.listasBuenaFe, localRecord.listaAId),
        resolveSyncIdFromLocal(db.listasBuenaFe, localRecord.listaBId),
      ]);
    if (!torneoSyncId || !equipoASyncId || !equipoBSyncId) return null;
    return {
      ...base,
      torneo_sync_id: torneoSyncId,
      numero_partido: localRecord.numeroPartido ?? '',
      categoria: localRecord.categoria,
      rama: localRecord.rama,
      zona: localRecord.zona ?? '',
      cancha: localRecord.cancha ?? '',
      fecha: localRecord.fecha ?? '',
      hora: localRecord.hora ?? '',
      ciudad: localRecord.ciudad ?? '',
      equipo_a_sync_id: equipoASyncId,
      equipo_b_sync_id: equipoBSyncId,
      lista_a_sync_id: listaASyncId,
      lista_b_sync_id: listaBSyncId,
      estado: localRecord.estado ?? 'pendiente',
    };
  }

  if (entidad === 'planillas') {
    const [torneoSyncId, partidoSyncId] = await Promise.all([
      resolveSyncIdFromLocal(db.torneos, localRecord.torneoId),
      resolveSyncIdFromLocal(db.partidos, localRecord.partidoId),
    ]);
    if (!torneoSyncId || !partidoSyncId) return null;
    return {
      ...base,
      torneo_sync_id: torneoSyncId,
      partido_sync_id: partidoSyncId,
      fecha_generacion: localRecord.fechaGeneracion ?? nowIso(),
      formato: localRecord.formato ?? 'A4',
      plantilla_usada: localRecord.plantillaUsada ?? 'base',
    };
  }

  return null;
}

async function applyRemoteRecord(entidad, remote) {
  const table = db[entidad];
  const existing = await table.where('syncId').equals(remote.sync_id).first();

  if (remote.deleted_at) {
    if (existing) {
      await table.delete(existing.id);
    }
    return;
  }

  let mapped = null;
  if (entidad === 'torneos') {
    mapped = {
      syncId: remote.sync_id,
      nombre: remote.nombre,
      temporada: remote.temporada,
      localidad: remote.localidad ?? '',
      fechaInicio: remote.fecha_inicio ?? '',
      fechaFin: remote.fecha_fin ?? '',
      activo: Boolean(remote.activo),
      createdAt: remote.created_at,
      updatedAt: remote.updated_at,
      syncStatus: 'sincronizado',
    };
  } else if (entidad === 'equipos') {
    const torneoId = await resolveLocalIdFromSyncId(db.torneos, remote.torneo_sync_id);
    if (!torneoId) return;
    mapped = {
      syncId: remote.sync_id,
      torneoId,
      nombre: remote.nombre,
      club: remote.club ?? '',
      categoria: remote.categoria,
      rama: remote.rama,
      localidad: remote.localidad ?? '',
      createdAt: remote.created_at,
      updatedAt: remote.updated_at,
      syncStatus: 'sincronizado',
    };
  } else if (entidad === 'listasBuenaFe') {
    const [torneoId, equipoId] = await Promise.all([
      resolveLocalIdFromSyncId(db.torneos, remote.torneo_sync_id),
      resolveLocalIdFromSyncId(db.equipos, remote.equipo_sync_id),
    ]);
    if (!torneoId || !equipoId) return;
    mapped = {
      syncId: remote.sync_id,
      torneoId,
      equipoId,
      equipoSyncId: remote.equipo_sync_id,
      nombreArchivo: remote.nombre_archivo ?? '',
      fechaImportacion: remote.fecha_importacion ?? '',
      jugadores: (remote.jugadores ?? []).map((j) => ({
        ...j,
        equipoId,
        equipoSyncId: remote.equipo_sync_id,
      })),
      cuerpoTecnico: (remote.cuerpo_tecnico ?? []).map((ct) => ({
        ...ct,
        equipoId,
        equipoSyncId: remote.equipo_sync_id,
      })),
      observaciones: remote.observaciones ?? '',
      createdAt: remote.created_at,
      updatedAt: remote.updated_at,
      syncStatus: 'sincronizado',
    };
  } else if (entidad === 'partidos') {
    const [torneoId, equipoAId, equipoBId, listaAId, listaBId] = await Promise.all([
      resolveLocalIdFromSyncId(db.torneos, remote.torneo_sync_id),
      resolveLocalIdFromSyncId(db.equipos, remote.equipo_a_sync_id),
      resolveLocalIdFromSyncId(db.equipos, remote.equipo_b_sync_id),
      resolveLocalIdFromSyncId(db.listasBuenaFe, remote.lista_a_sync_id),
      resolveLocalIdFromSyncId(db.listasBuenaFe, remote.lista_b_sync_id),
    ]);
    if (!torneoId || !equipoAId || !equipoBId) return;
    mapped = {
      syncId: remote.sync_id,
      torneoId,
      numeroPartido: remote.numero_partido ?? '',
      categoria: remote.categoria,
      rama: remote.rama,
      zona: remote.zona ?? '',
      cancha: remote.cancha ?? '',
      fecha: remote.fecha ?? '',
      hora: remote.hora ?? '',
      ciudad: remote.ciudad ?? '',
      equipoAId,
      equipoBId,
      listaAId,
      listaBId,
      estado: remote.estado ?? 'pendiente',
      createdAt: remote.created_at,
      updatedAt: remote.updated_at,
      syncStatus: 'sincronizado',
    };
  } else if (entidad === 'planillas') {
    const [torneoId, partidoId] = await Promise.all([
      resolveLocalIdFromSyncId(db.torneos, remote.torneo_sync_id),
      resolveLocalIdFromSyncId(db.partidos, remote.partido_sync_id),
    ]);
    if (!torneoId || !partidoId) return;
    mapped = {
      syncId: remote.sync_id,
      torneoId,
      partidoId,
      fechaGeneracion: remote.fecha_generacion,
      formato: remote.formato ?? 'A4',
      plantillaUsada: remote.plantilla_usada ?? 'base',
      createdAt: remote.created_at,
      updatedAt: remote.updated_at,
      syncStatus: 'sincronizado',
    };
  }

  if (!mapped) return;

  if (existing) {
    await table.put({
      ...(entidad === 'listasBuenaFe'
        ? {
            tipoOrigen: existing.tipoOrigen,
            archivoAdjunto: existing.archivoAdjunto,
          }
        : {}),
      ...mapped,
      id: existing.id,
    });
  } else {
    await table.add(mapped);
  }
}

/**
 * Ejecuta push de cola local y pull incremental desde Supabase con detección de conflictos.
 */
export async function sincronizarAhora() {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase no está configurado en el proyecto.');
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('Sin conexión a Internet. Los cambios permanecen seguros en la cola local.');
  }

  const session = await obtenerSesionActual();
  if (!session?.user) {
    throw new Error('Debe iniciar sesión en Supabase para sincronizar.');
  }

  const userId = session.user.id;
  const lastSyncRow = await db.appConfig.get(CONFIG_LAST_SYNC);
  const lastSyncAt = lastSyncRow?.valor ?? null;

  const conflictsRow = await db.appConfig.get(CONFIG_CONFLICTS);
  const conflictos = Array.isArray(conflictsRow?.valor) ? [...conflictsRow.valor] : [];

  let enviados = 0;
  let recibidos = 0;
  const errores = [];

  // 1. Push de cola local ordenada por dependencias
  const queueItems = await db.syncQueue.toArray();
  const sortedQueue = [...queueItems].sort(
    (a, b) => ENTITY_ORDER.indexOf(a.entidad) - ENTITY_ORDER.indexOf(b.entidad)
  );

  for (const item of sortedQueue) {
    const remoteTable = REMOTE_TABLE_BY_ENTITY[item.entidad];
    if (!remoteTable) continue;

    try {
      const { data: remoteExisting, error: fetchErr } = await client
        .from(remoteTable)
        .select('*')
        .eq('user_id', userId)
        .eq('sync_id', item.syncId)
        .maybeSingle();

      if (fetchErr) throw fetchErr;

      // Detectar conflicto si el registro remoto cambió después de la última sincronización
      const localUpdated = item.payload?.updatedAt || item.createdAt;
      if (
        remoteExisting &&
        lastSyncAt &&
        remoteExisting.updated_at > lastSyncAt &&
        remoteExisting.updated_at > localUpdated
      ) {
        const yaRegistrado = conflictos.some(
          (c) => c.entidad === item.entidad && c.syncId === item.syncId
        );
        if (!yaRegistrado) {
          conflictos.push({
            id: `${item.entidad}:${item.syncId}`,
            entidad: item.entidad,
            syncId: item.syncId,
            operacion: item.operacion,
            localPayload: item.payload,
            remotePayload: remoteExisting,
            detectadoEn: nowIso(),
          });
        }
        continue;
      }

      if (item.operacion === 'delete') {
        if (remoteExisting) {
          const { error: delErr } = await client
            .from(remoteTable)
            .update({ deleted_at: nowIso(), updated_at: nowIso() })
            .eq('user_id', userId)
            .eq('sync_id', item.syncId);
          if (delErr) throw delErr;
        }
        await db.syncQueue.delete(item.id);
        enviados += 1;
        continue;
      }

      const localRecord =
        (await db[item.entidad].where('syncId').equals(item.syncId).first()) ?? item.payload;

      if (!localRecord) {
        await db.syncQueue.delete(item.id);
        continue;
      }

      const payload = await buildRemotePayload(item.entidad, localRecord, userId);
      if (!payload) continue;

      const { error: upsertErr } = await client
        .from(remoteTable)
        .upsert(payload, { onConflict: 'user_id,sync_id' });
      if (upsertErr) throw upsertErr;

      if (localRecord.id) {
        await db[item.entidad].update(localRecord.id, { syncStatus: 'sincronizado' });
      }
      await db.syncQueue.delete(item.id);
      enviados += 1;
    } catch (err) {
      const msg = err?.message || 'Error desconocido al enviar cambio.';
      errores.push(`${item.entidad} (${item.syncId}): ${msg}`);
      await db.syncQueue.update(item.id, {
        intentos: (item.intentos ?? 0) + 1,
        ultimoError: msg,
      });
    }
  }

  // 2. Pull incremental desde Supabase
  const pendingAfterPush = await db.syncQueue.toArray();
  const pendingKeys = new Set(pendingAfterPush.map((p) => `${p.entidad}:${p.syncId}`));

  for (const entidad of ENTITY_ORDER) {
    const remoteTable = REMOTE_TABLE_BY_ENTITY[entidad];
    let query = client
      .from(remoteTable)
      .select('*')
      .eq('user_id', userId)
      .order('updated_at', { ascending: true });

    if (lastSyncAt) {
      query = query.gt('updated_at', lastSyncAt);
    }

    const { data: rows, error: pullErr } = await query;
    if (pullErr) {
      errores.push(`Descarga ${entidad}: ${pullErr.message}`);
      continue;
    }

    for (const remote of rows ?? []) {
      const key = `${entidad}:${remote.sync_id}`;
      if (pendingKeys.has(key)) {
        continue;
      }
      await applyRemoteRecord(entidad, remote);
      recibidos += 1;
    }
  }

  const syncTimestamp = nowIso();
  await db.appConfig.put({ clave: CONFIG_LAST_SYNC, valor: syncTimestamp });
  await db.appConfig.put({ clave: CONFIG_CONFLICTS, valor: conflictos });

  return {
    enviados,
    recibidos,
    conflictos,
    errores,
    lastSyncAt: syncTimestamp,
  };
}

/**
 * Resuelve un conflicto eligiendo explícitamente la versión local o la versión remota.
 */
export async function resolverConflicto(conflictoId, decision) {
  const client = getSupabaseClient();
  const session = await obtenerSesionActual();
  if (!client || !session?.user) {
    throw new Error('Debe iniciar sesión en Supabase para resolver conflictos.');
  }

  const conflictsRow = await db.appConfig.get(CONFIG_CONFLICTS);
  const conflictos = Array.isArray(conflictsRow?.valor) ? conflictsRow.valor : [];
  const objetivo = conflictos.find((c) => c.id === conflictoId);
  if (!objetivo) return;

  const userId = session.user.id;
  const remoteTable = REMOTE_TABLE_BY_ENTITY[objetivo.entidad];

  if (decision === 'remoto') {
    await applyRemoteRecord(objetivo.entidad, objetivo.remotePayload);
    const queueMatches = await db.syncQueue
      .where('entidad')
      .equals(objetivo.entidad)
      .filter((q) => q.syncId === objetivo.syncId)
      .toArray();
    if (queueMatches.length > 0) {
      await db.syncQueue.bulkDelete(queueMatches.map((q) => q.id));
    }
  } else if (decision === 'local') {
    if (objetivo.operacion === 'delete') {
      const { error } = await client
        .from(remoteTable)
        .update({ deleted_at: nowIso(), updated_at: nowIso() })
        .eq('user_id', userId)
        .eq('sync_id', objetivo.syncId);
      if (error) throw error;
    } else {
      const localRecord =
        (await db[objetivo.entidad].where('syncId').equals(objetivo.syncId).first()) ??
        objetivo.localPayload;
      if (localRecord) {
        const refreshed = { ...localRecord, updatedAt: nowIso(), syncStatus: 'sincronizado' };
        const payload = await buildRemotePayload(objetivo.entidad, refreshed, userId);
        if (payload) {
          const { error } = await client
            .from(remoteTable)
            .upsert(payload, { onConflict: 'user_id,sync_id' });
          if (error) throw error;
          if (localRecord.id) {
            await db[objetivo.entidad].update(localRecord.id, {
              updatedAt: refreshed.updatedAt,
              syncStatus: 'sincronizado',
            });
          }
        }
      }
    }

    const queueMatches = await db.syncQueue
      .where('entidad')
      .equals(objetivo.entidad)
      .filter((q) => q.syncId === objetivo.syncId)
      .toArray();
    if (queueMatches.length > 0) {
      await db.syncQueue.bulkDelete(queueMatches.map((q) => q.id));
    }
  }

  const restantes = conflictos.filter((c) => c.id !== conflictoId);
  await db.appConfig.put({ clave: CONFIG_CONFLICTS, valor: restantes });
}
