import { db, generateSyncId, nowIso, normalizeText } from '@/database/db';
import { normalizarCuerpoTecnico, validarJugadores } from '@/services/listasService';
import { enqueueSyncChange } from '@/synchronization/queueHelper';

/**
 * Lista los equipos de un torneo (o todos si no se especifica torneoId).
 */
export async function listarEquipos(torneoId = null) {
  const equipos = torneoId
    ? await db.equipos.where('torneoId').equals(Number(torneoId)).toArray()
    : await db.equipos.toArray();

  return equipos.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

/**
 * Valida los datos del equipo y comprueba duplicados en el mismo torneo, categoría y rama.
 */
export async function validarDatosEquipo(datos, idExistente = null) {
  const torneoId = Number(datos.torneoId);
  const nombre = String(datos.nombre ?? '').trim();
  const club = String(datos.club ?? '').trim();
  const categoria = String(datos.categoria ?? '').trim();
  const rama = String(datos.rama ?? '').trim();
  const localidad = String(datos.localidad ?? '').trim();

  if (!torneoId) {
    throw new Error('Debe seleccionar un torneo para registrar el equipo.');
  }
  if (!nombre) {
    throw new Error('El nombre del equipo es obligatorio.');
  }
  if (!categoria) {
    throw new Error('Debe seleccionar una categoría oficial.');
  }
  if (!rama) {
    throw new Error('Debe seleccionar una rama oficial.');
  }

  const delTorneo = await db.equipos.where('torneoId').equals(torneoId).toArray();
  const duplicado = delTorneo.find(
    (e) =>
      e.id !== idExistente &&
      normalizeText(e.nombre) === normalizeText(nombre) &&
      e.categoria === categoria &&
      e.rama === rama
  );

  if (duplicado) {
    throw new Error(
      `Ya existe el equipo "${duplicado.nombre}" en ${categoria} · ${rama} para este torneo.`
    );
  }

  return { torneoId, nombre, club, categoria, rama, localidad };
}

/**
 * Crea o actualiza los datos básicos de un equipo.
 */
export async function guardarEquipo(datos, idExistente = null) {
  const limpios = await validarDatosEquipo(datos, idExistente);
  const timestamp = nowIso();

  return db.transaction('rw', db.equipos, db.syncQueue, async () => {
    if (idExistente) {
      const actual = await db.equipos.get(Number(idExistente));
      if (!actual) {
        throw new Error('No se encontró el equipo que intenta editar.');
      }
      const actualizado = {
        ...actual,
        ...limpios,
        updatedAt: timestamp,
        syncStatus: 'pendiente',
      };
      await db.equipos.put(actualizado);
      await enqueueSyncChange({
        entidad: 'equipos',
        localId: actualizado.id,
        syncId: actualizado.syncId,
        operacion: 'upsert',
        payload: actualizado,
      });
      return actualizado;
    }

    const nuevo = {
      syncId: generateSyncId(),
      ...limpios,
      createdAt: timestamp,
      updatedAt: timestamp,
      syncStatus: 'pendiente',
    };
    const newId = await db.equipos.add(nuevo);
    const guardado = { ...nuevo, id: newId };
    await enqueueSyncChange({
      entidad: 'equipos',
      localId: newId,
      syncId: guardado.syncId,
      operacion: 'upsert',
      payload: guardado,
    });
    return guardado;
  });
}

/**
 * Registra o actualiza un equipo junto con su lista de buena fe en una única operación lógica
 * (transacción atómica en IndexedDB), vinculando cada jugador mediante equipoId y equipoSyncId.
 */
export async function guardarEquipoConLista({
  datosEquipo,
  datosLista = {},
  equipoIdExistente = null,
  permitirListaVacia = false,
}) {
  const limpiosEquipo = await validarDatosEquipo(datosEquipo, equipoIdExistente);

  // Pre-validar jugadores antes de abrir o confirmar la escritura
  const validacionPreliminar = validarJugadores(datosLista.jugadores ?? []);
  if (validacionPreliminar.errores.length > 0) {
    throw new Error(validacionPreliminar.errores[0]);
  }
  if (!permitirListaVacia && validacionPreliminar.jugadores.length === 0) {
    throw new Error(
      'Agregue o importe al menos un jugador en la lista de buena fe para confirmar el registro.'
    );
  }

  const timestamp = nowIso();

  return db.transaction('rw', [db.equipos, db.listasBuenaFe, db.syncQueue], async () => {
    let equipoGuardado;

    if (equipoIdExistente) {
      const actual = await db.equipos.get(Number(equipoIdExistente));
      if (!actual) {
        throw new Error('No se encontró el equipo que intenta editar.');
      }
      equipoGuardado = {
        ...actual,
        ...limpiosEquipo,
        updatedAt: timestamp,
        syncStatus: 'pendiente',
      };
      await db.equipos.put(equipoGuardado);
    } else {
      const nuevoEquipo = {
        syncId: generateSyncId(),
        ...limpiosEquipo,
        createdAt: timestamp,
        updatedAt: timestamp,
        syncStatus: 'pendiente',
      };
      const newEquipoId = await db.equipos.add(nuevoEquipo);
      equipoGuardado = { ...nuevoEquipo, id: newEquipoId };
    }

    await enqueueSyncChange({
      entidad: 'equipos',
      localId: equipoGuardado.id,
      syncId: equipoGuardado.syncId,
      operacion: 'upsert',
      payload: equipoGuardado,
    });

    // Vincular cada jugador y oficial explícitamente al identificador único del equipo
    const { jugadores } = validarJugadores(datosLista.jugadores ?? [], {
      equipoId: equipoGuardado.id,
      equipoSyncId: equipoGuardado.syncId,
    });
    const cuerpoTecnico = normalizarCuerpoTecnico(datosLista.cuerpoTecnico ?? [], {
      equipoId: equipoGuardado.id,
      equipoSyncId: equipoGuardado.syncId,
    });

    const listaPrevia = await db.listasBuenaFe
      .where('equipoId')
      .equals(equipoGuardado.id)
      .first();

    let listaGuardada = null;
    const tieneContenidoLista =
      jugadores.length > 0 ||
      cuerpoTecnico.length > 0 ||
      Boolean(datosLista.archivoAdjunto) ||
      Boolean(listaPrevia);

    if (tieneContenidoLista) {
      if (listaPrevia) {
        listaGuardada = {
          ...listaPrevia,
          torneoId: equipoGuardado.torneoId,
          equipoId: equipoGuardado.id,
          equipoSyncId: equipoGuardado.syncId,
          nombreArchivo: String(
            datosLista.nombreArchivo ?? listaPrevia.nombreArchivo ?? 'Carga manual'
          ).trim(),
          tipoOrigen: String(datosLista.tipoOrigen ?? listaPrevia.tipoOrigen ?? 'manual').trim(),
          archivoAdjunto:
            datosLista.archivoAdjunto !== undefined
              ? datosLista.archivoAdjunto
              : listaPrevia.archivoAdjunto ?? null,
          fechaImportacion: datosLista.fechaImportacion ?? listaPrevia.fechaImportacion ?? timestamp,
          jugadores,
          cuerpoTecnico,
          observaciones: String(
            datosLista.observaciones ?? listaPrevia.observaciones ?? ''
          ).trim(),
          updatedAt: timestamp,
          syncStatus: 'pendiente',
        };
        await db.listasBuenaFe.put(listaGuardada);
      } else {
        const nuevaLista = {
          syncId: generateSyncId(),
          torneoId: equipoGuardado.torneoId,
          equipoId: equipoGuardado.id,
          equipoSyncId: equipoGuardado.syncId,
          nombreArchivo: String(datosLista.nombreArchivo ?? 'Carga manual').trim(),
          tipoOrigen: String(datosLista.tipoOrigen ?? 'manual').trim(),
          archivoAdjunto: datosLista.archivoAdjunto ?? null,
          fechaImportacion: timestamp,
          jugadores,
          cuerpoTecnico,
          observaciones: String(datosLista.observaciones ?? '').trim(),
          createdAt: timestamp,
          updatedAt: timestamp,
          syncStatus: 'pendiente',
        };
        const newListaId = await db.listasBuenaFe.add(nuevaLista);
        listaGuardada = { ...nuevaLista, id: newListaId };
      }

      await enqueueSyncChange({
        entidad: 'listasBuenaFe',
        localId: listaGuardada.id,
        syncId: listaGuardada.syncId,
        operacion: 'upsert',
        payload: listaGuardada,
      });
    }

    return { equipo: equipoGuardado, lista: listaGuardada };
  });
}

/**
 * Elimina un equipo y sus listas asociadas si no participa en partidos registrados.
 */
export async function eliminarEquipo(equipoId) {
  const idNum = Number(equipoId);
  const equipo = await db.equipos.get(idNum);
  if (!equipo) return;

  const partidosRelacionados = await db.partidos
    .where('torneoId')
    .equals(equipo.torneoId)
    .filter((p) => p.equipoAId === idNum || p.equipoBId === idNum)
    .count();

  if (partidosRelacionados > 0) {
    throw new Error(
      `No se puede eliminar "${equipo.nombre}" porque participa en ${partidosRelacionados} partido(s) registrado(s).`
    );
  }

  await db.transaction('rw', [db.equipos, db.listasBuenaFe, db.syncQueue], async () => {
    const listas = await db.listasBuenaFe.where('equipoId').equals(idNum).toArray();
    for (const lista of listas) {
      await db.listasBuenaFe.delete(lista.id);
      await enqueueSyncChange({
        entidad: 'listasBuenaFe',
        localId: lista.id,
        syncId: lista.syncId,
        operacion: 'delete',
      });
    }

    await db.equipos.delete(idNum);
    await enqueueSyncChange({
      entidad: 'equipos',
      localId: idNum,
      syncId: equipo.syncId,
      operacion: 'delete',
    });
  });
}
