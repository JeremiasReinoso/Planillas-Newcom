import { db, generateSyncId, nowIso, normalizeText } from '@/database/db';
import { enqueueSyncChange } from '@/synchronization/queueHelper';

/**
 * Obtiene todos los torneos ordenados con el activo primero y luego por fecha de actualización.
 */
export async function listarTorneos() {
  const todos = await db.torneos.toArray();
  return todos.sort((a, b) => {
    if (Boolean(a.activo) !== Boolean(b.activo)) {
      return a.activo ? -1 : 1;
    }
    return String(b.updatedAt ?? '').localeCompare(String(a.updatedAt ?? ''));
  });
}

/**
 * Obtiene el torneo marcado como activo (o null si no existe ninguno).
 */
export async function obtenerTorneoActivo() {
  const todos = await db.torneos.toArray();
  return todos.find((t) => Boolean(t.activo)) ?? null;
}

/**
 * Crea o actualiza un torneo en IndexedDB.
 * Si es el primer torneo o se marca activo, desactiva los demás.
 */
export async function guardarTorneo(datos, idExistente = null) {
  const nombre = String(datos.nombre ?? '').trim();
  const temporada = String(datos.temporada ?? '').trim();
  const localidad = String(datos.localidad ?? '').trim();
  const fechaInicio = String(datos.fechaInicio ?? '').trim();
  const fechaFin = String(datos.fechaFin ?? '').trim();

  if (!nombre) {
    throw new Error('El nombre del torneo es obligatorio.');
  }
  if (!temporada) {
    throw new Error('La temporada del torneo es obligatoria.');
  }

  const todos = await db.torneos.toArray();
  const duplicado = todos.find(
    (t) =>
      t.id !== idExistente &&
      normalizeText(t.nombre) === normalizeText(nombre) &&
      normalizeText(t.temporada) === normalizeText(temporada)
  );
  if (duplicado) {
    throw new Error(`Ya existe un torneo "${duplicado.nombre}" para la temporada ${duplicado.temporada}.`);
  }

  const debeSerActivo = Boolean(datos.activo) || (todos.length === 0 && !idExistente);
  const timestamp = nowIso();

  return db.transaction('rw', db.torneos, db.syncQueue, async () => {
    if (debeSerActivo) {
      for (const t of todos) {
        if (t.id !== idExistente && t.activo) {
          const updated = { ...t, activo: false, updatedAt: timestamp, syncStatus: 'pendiente' };
          await db.torneos.put(updated);
          await enqueueSyncChange({
            entidad: 'torneos',
            localId: t.id,
            syncId: t.syncId,
            operacion: 'upsert',
            payload: updated,
          });
        }
      }
    }

    if (idExistente) {
      const actual = await db.torneos.get(idExistente);
      if (!actual) {
        throw new Error('No se encontró el torneo que intenta editar.');
      }
      const actualizado = {
        ...actual,
        nombre,
        temporada,
        localidad,
        fechaInicio,
        fechaFin,
        activo: debeSerActivo,
        updatedAt: timestamp,
        syncStatus: 'pendiente',
      };
      await db.torneos.put(actualizado);
      await enqueueSyncChange({
        entidad: 'torneos',
        localId: actualizado.id,
        syncId: actualizado.syncId,
        operacion: 'upsert',
        payload: actualizado,
      });
      return actualizado;
    }

    const nuevo = {
      syncId: generateSyncId(),
      nombre,
      temporada,
      localidad,
      fechaInicio,
      fechaFin,
      activo: debeSerActivo,
      createdAt: timestamp,
      updatedAt: timestamp,
      syncStatus: 'pendiente',
    };
    const newId = await db.torneos.add(nuevo);
    const guardado = { ...nuevo, id: newId };
    await enqueueSyncChange({
      entidad: 'torneos',
      localId: newId,
      syncId: guardado.syncId,
      operacion: 'upsert',
      payload: guardado,
    });
    return guardado;
  });
}

/**
 * Selecciona un torneo existente como torneo activo del sistema.
 */
export async function activarTorneo(torneoId) {
  const objetivo = await db.torneos.get(torneoId);
  if (!objetivo) {
    throw new Error('No se encontró el torneo seleccionado.');
  }

  const todos = await db.torneos.toArray();
  const timestamp = nowIso();

  await db.transaction('rw', db.torneos, db.syncQueue, async () => {
    for (const t of todos) {
      const nuevoEstado = t.id === torneoId;
      if (Boolean(t.activo) !== nuevoEstado) {
        const actualizado = {
          ...t,
          activo: nuevoEstado,
          updatedAt: timestamp,
          syncStatus: 'pendiente',
        };
        await db.torneos.put(actualizado);
        await enqueueSyncChange({
          entidad: 'torneos',
          localId: actualizado.id,
          syncId: actualizado.syncId,
          operacion: 'upsert',
          payload: actualizado,
        });
      }
    }
  });
}

/**
 * Elimina un torneo y todos sus registros dependientes (equipos, listas, partidos y planillas).
 */
export async function eliminarTorneo(torneoId) {
  const torneo = await db.torneos.get(torneoId);
  if (!torneo) return;

  await db.transaction(
    'rw',
    [db.torneos, db.equipos, db.listasBuenaFe, db.partidos, db.planillas, db.syncQueue],
    async () => {
      const equipos = await db.equipos.where('torneoId').equals(torneoId).toArray();
      const listas = await db.listasBuenaFe.where('torneoId').equals(torneoId).toArray();
      const partidos = await db.partidos.where('torneoId').equals(torneoId).toArray();
      const planillas = await db.planillas.where('torneoId').equals(torneoId).toArray();

      for (const pl of planillas) {
        await db.planillas.delete(pl.id);
        await enqueueSyncChange({ entidad: 'planillas', localId: pl.id, syncId: pl.syncId, operacion: 'delete' });
      }
      for (const p of partidos) {
        await db.partidos.delete(p.id);
        await enqueueSyncChange({ entidad: 'partidos', localId: p.id, syncId: p.syncId, operacion: 'delete' });
      }
      for (const l of listas) {
        await db.listasBuenaFe.delete(l.id);
        await enqueueSyncChange({ entidad: 'listasBuenaFe', localId: l.id, syncId: l.syncId, operacion: 'delete' });
      }
      for (const e of equipos) {
        await db.equipos.delete(e.id);
        await enqueueSyncChange({ entidad: 'equipos', localId: e.id, syncId: e.syncId, operacion: 'delete' });
      }

      await db.torneos.delete(torneoId);
      await enqueueSyncChange({
        entidad: 'torneos',
        localId: torneoId,
        syncId: torneo.syncId,
        operacion: 'delete',
      });
    }
  );
}
