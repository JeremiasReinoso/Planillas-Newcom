import { db, nowIso } from '@/database/db';

/**
 * Registra una mutación local en la cola de sincronización remota.
 * Compacta múltiples actualizaciones pendientes sobre la misma entidad/syncId.
 */
export async function enqueueSyncChange({ entidad, localId, syncId, operacion, payload }) {
  if (!syncId) return;

  const existing = await db.syncQueue
    .where('entidad')
    .equals(entidad)
    .filter((item) => item.syncId === syncId)
    .toArray();

  if (existing.length > 0) {
    const ids = existing.map((item) => item.id);
    await db.syncQueue.bulkDelete(ids);
  }

  await db.syncQueue.add({
    entidad,
    localId: localId ?? null,
    syncId,
    operacion,
    payload: payload ?? null,
    createdAt: nowIso(),
    intentos: 0,
    ultimoError: null,
  });
}
