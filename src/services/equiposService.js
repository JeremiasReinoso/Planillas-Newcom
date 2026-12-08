import { db, generateSyncId, nowIso, normalizeText } from '@/database/db';
import { enqueueSyncChange } from '@/synchronization/queueHelper';

/**
 * Lista los equipos de un torneo (o todos si no se especifica torneoId).
 */
export async function listarEquipos(torneoId = null) {
  const equipos = torneoId
    ? await db.equipos.where('torneoId').equals(torneoId).toArray()
    : await db.equipos.toArray();

  return equipos.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

/**
 * Crea o actualiza un equipo validando unicidad por torneo + nombre + categoría + rama.
 */
export async function guardarEquipo(datos, idExistente = null) {
  const torneoId = Number(datos.torneoId);
  const nombre = String(datos.nombre ?? '').trim();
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

  const timestamp = nowIso();

  return db.transaction('rw', db.equipos, db.syncQueue, async () => {
    if (idExistente) {
      const actual = await db.equipos.get(idExistente);
      if (!actual) {
        throw new Error('No se encontró el equipo que intenta editar.');
      }
      const actualizado = {
        ...actual,
        torneoId,
        nombre,
        categoria,
        rama,
        localidad,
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
      torneoId,
      nombre,
      categoria,
      rama,
      localidad,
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
 * Elimina un equipo y sus listas asociadas si no participa en partidos registrados.
 */
export async function eliminarEquipo(equipoId) {
  const equipo = await db.equipos.get(equipoId);
  if (!equipo) return;

  const partidosRelacionados = await db.partidos
    .where('torneoId')
    .equals(equipo.torneoId)
    .filter((p) => p.equipoAId === equipoId || p.equipoBId === equipoId)
    .count();

  if (partidosRelacionados > 0) {
    throw new Error(
      `No se puede eliminar "${equipo.nombre}" porque participa en ${partidosRelacionados} partido(s) registrado(s).`
    );
  }

  await db.transaction('rw', [db.equipos, db.listasBuenaFe, db.syncQueue], async () => {
    const listas = await db.listasBuenaFe.where('equipoId').equals(equipoId).toArray();
    for (const lista of listas) {
      await db.listasBuenaFe.delete(lista.id);
      await enqueueSyncChange({
        entidad: 'listasBuenaFe',
        localId: lista.id,
        syncId: lista.syncId,
        operacion: 'delete',
      });
    }

    await db.equipos.delete(equipoId);
    await enqueueSyncChange({
      entidad: 'equipos',
      localId: equipoId,
      syncId: equipo.syncId,
      operacion: 'delete',
    });
  });
}
