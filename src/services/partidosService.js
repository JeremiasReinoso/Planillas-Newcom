import { db, generateSyncId, nowIso } from '@/database/db';
import { enqueueSyncChange } from '@/synchronization/queueHelper';

/**
 * Lista los partidos de un torneo ordenados por fecha, hora y número de partido.
 */
export async function listarPartidos(torneoId = null) {
  const partidos = torneoId
    ? await db.partidos.where('torneoId').equals(torneoId).toArray()
    : await db.partidos.toArray();

  return partidos.sort((a, b) => {
    const fechaCmp = String(a.fecha ?? '').localeCompare(String(b.fecha ?? ''));
    if (fechaCmp !== 0) return fechaCmp;
    const horaCmp = String(a.hora ?? '').localeCompare(String(b.hora ?? ''));
    if (horaCmp !== 0) return horaCmp;
    return String(a.numeroPartido ?? '').localeCompare(String(b.numeroPartido ?? ''), 'es', {
      numeric: true,
    });
  });
}

/**
 * Guarda o actualiza un partido seleccionado manualmente.
 */
export async function guardarPartido(datos, idExistente = null) {
  const torneoId = Number(datos.torneoId);
  const equipoAId = Number(datos.equipoAId);
  const equipoBId = Number(datos.equipoBId);
  const listaAId = datos.listaAId ? Number(datos.listaAId) : null;
  const listaBId = datos.listaBId ? Number(datos.listaBId) : null;
  const categoria = String(datos.categoria ?? '').trim();
  const rama = String(datos.rama ?? '').trim();

  if (!torneoId) {
    throw new Error('Debe seleccionar un torneo.');
  }
  if (!categoria || !rama) {
    throw new Error('Debe indicar categoría y rama del encuentro.');
  }
  if (!equipoAId || !equipoBId) {
    throw new Error('Debe seleccionar tanto el Equipo A como el Equipo B.');
  }
  if (equipoAId === equipoBId) {
    throw new Error('El Equipo A y el Equipo B no pueden ser el mismo equipo.');
  }

  const timestamp = nowIso();
  const limpio = {
    torneoId,
    numeroPartido: String(datos.numeroPartido ?? '').trim(),
    categoria,
    rama,
    zona: String(datos.zona ?? '').trim(),
    cancha: String(datos.cancha ?? '').trim(),
    fecha: String(datos.fecha ?? '').trim(),
    hora: String(datos.hora ?? '').trim(),
    ciudad: String(datos.ciudad ?? '').trim(),
    equipoAId,
    equipoBId,
    listaAId,
    listaBId,
    estado: String(datos.estado ?? 'pendiente').trim() || 'pendiente',
  };

  return db.transaction('rw', db.partidos, db.syncQueue, async () => {
    if (idExistente) {
      const actual = await db.partidos.get(idExistente);
      if (!actual) {
        throw new Error('No se encontró el partido que intenta editar.');
      }
      const actualizado = {
        ...actual,
        ...limpio,
        updatedAt: timestamp,
        syncStatus: 'pendiente',
      };
      await db.partidos.put(actualizado);
      await enqueueSyncChange({
        entidad: 'partidos',
        localId: actualizado.id,
        syncId: actualizado.syncId,
        operacion: 'upsert',
        payload: actualizado,
      });
      return actualizado;
    }

    const nuevo = {
      syncId: generateSyncId(),
      ...limpio,
      createdAt: timestamp,
      updatedAt: timestamp,
      syncStatus: 'pendiente',
    };
    const newId = await db.partidos.add(nuevo);
    const guardado = { ...nuevo, id: newId };
    await enqueueSyncChange({
      entidad: 'partidos',
      localId: newId,
      syncId: guardado.syncId,
      operacion: 'upsert',
      payload: guardado,
    });
    return guardado;
  });
}

/**
 * Elimina un partido y sus registros de planillas asociadas.
 */
export async function eliminarPartido(partidoId) {
  const partido = await db.partidos.get(partidoId);
  if (!partido) return;

  await db.transaction('rw', [db.partidos, db.planillas, db.syncQueue], async () => {
    const planillas = await db.planillas.where('partidoId').equals(partidoId).toArray();
    for (const pl of planillas) {
      await db.planillas.delete(pl.id);
      await enqueueSyncChange({
        entidad: 'planillas',
        localId: pl.id,
        syncId: pl.syncId,
        operacion: 'delete',
      });
    }

    await db.partidos.delete(partidoId);
    await enqueueSyncChange({
      entidad: 'partidos',
      localId: partidoId,
      syncId: partido.syncId,
      operacion: 'delete',
    });
  });
}

/**
 * Registra en IndexedDB que se generó la planilla PDF para un partido.
 */
export async function registrarPlanillaGenerada({ torneoId, partidoId, formato = 'A4', plantillaUsada = 'base' }) {
  const timestamp = nowIso();

  return db.transaction('rw', [db.planillas, db.partidos, db.syncQueue], async () => {
    const registro = {
      syncId: generateSyncId(),
      torneoId: Number(torneoId),
      partidoId: Number(partidoId),
      fechaGeneracion: timestamp,
      formato,
      plantillaUsada,
      createdAt: timestamp,
      updatedAt: timestamp,
      syncStatus: 'pendiente',
    };

    const newId = await db.planillas.add(registro);
    const guardado = { ...registro, id: newId };
    await enqueueSyncChange({
      entidad: 'planillas',
      localId: newId,
      syncId: guardado.syncId,
      operacion: 'upsert',
      payload: guardado,
    });

    const partido = await db.partidos.get(Number(partidoId));
    if (partido && partido.estado === 'pendiente') {
      const actualizado = {
        ...partido,
        estado: 'planilla_generada',
        updatedAt: timestamp,
        syncStatus: 'pendiente',
      };
      await db.partidos.put(actualizado);
      await enqueueSyncChange({
        entidad: 'partidos',
        localId: actualizado.id,
        syncId: actualizado.syncId,
        operacion: 'upsert',
        payload: actualizado,
      });
    }

    return guardado;
  });
}
