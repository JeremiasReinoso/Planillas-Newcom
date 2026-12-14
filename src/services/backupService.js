import { db, generateSyncId, nowIso, reconciliarVinculosEquiposListas } from '@/database/db';
import { enqueueSyncChange } from '@/synchronization/queueHelper';

const BACKUP_VERSION = 1;

/**
 * Genera un objeto serializable con toda la base operativa local.
 */
export async function generarRespaldoDatos() {
  const [torneos, equipos, listasBuenaFe, partidos, planillas] = await Promise.all([
    db.torneos.toArray(),
    db.equipos.toArray(),
    db.listasBuenaFe.toArray(),
    db.partidos.toArray(),
    db.planillas.toArray(),
  ]);

  return {
    app: 'Planillas-Newcom',
    version: BACKUP_VERSION,
    exportedAt: nowIso(),
    data: {
      torneos,
      equipos,
      listasBuenaFe,
      partidos,
      planillas,
    },
  };
}

/**
 * Descarga un archivo JSON con el respaldo completo del sistema.
 */
export async function descargarRespaldoJson() {
  const respaldo = await generarRespaldoDatos();
  const contenido = JSON.stringify(respaldo, null, 2);
  const blob = new Blob([contenido], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  const fecha = new Date().toISOString().slice(0, 10);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = `planillas-newcom-respaldo-${fecha}.json`;
  document.body.appendChild(enlace);
  enlace.click();
  document.body.removeChild(enlace);
  URL.revokeObjectURL(url);

  return respaldo;
}

/**
 * Importa un respaldo JSON validando integridad relacional por IDs locales o syncId.
 */
export async function importarRespaldoJson(jsonText, { modo = 'combinar' } = {}) {
  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('El archivo seleccionado no contiene JSON válido.');
  }

  const data = parsed?.data;
  if (
    !data ||
    !Array.isArray(data.torneos) ||
    !Array.isArray(data.equipos) ||
    !Array.isArray(data.listasBuenaFe) ||
    !Array.isArray(data.partidos)
  ) {
    throw new Error('El archivo JSON no corresponde a un respaldo válido de Planillas Newcom.');
  }

  const resumen = {
    torneos: 0,
    equipos: 0,
    listasBuenaFe: 0,
    partidos: 0,
    planillas: 0,
  };

  await db.transaction(
    'rw',
    [db.torneos, db.equipos, db.listasBuenaFe, db.partidos, db.planillas, db.syncQueue],
    async () => {
      if (modo === 'reemplazar') {
        await Promise.all([
          db.torneos.clear(),
          db.equipos.clear(),
          db.listasBuenaFe.clear(),
          db.partidos.clear(),
          db.planillas.clear(),
          db.syncQueue.clear(),
        ]);
      }

      const torneoIdMap = new Map();
      const equipoIdMap = new Map();
      const listaIdMap = new Map();
      const partidoIdMap = new Map();

      const existingTorneos = await db.torneos.toArray();
      const existingEquipos = await db.equipos.toArray();
      const existingListas = await db.listasBuenaFe.toArray();
      const existingPartidos = await db.partidos.toArray();
      const existingPlanillas = await db.planillas.toArray();

      const findBySyncId = (arr, syncId) => arr.find((item) => syncId && item.syncId === syncId);

      // 1. Torneos
      for (const raw of data.torneos) {
        const syncId = raw.syncId || generateSyncId();
        const match = findBySyncId(existingTorneos, syncId);
        const record = {
          ...raw,
          syncId,
          syncStatus: 'pendiente',
          updatedAt: raw.updatedAt || nowIso(),
        };
        delete record.id;

        let localId;
        if (match) {
          await db.torneos.put({ ...record, id: match.id });
          localId = match.id;
        } else {
          localId = await db.torneos.add(record);
        }
        torneoIdMap.set(raw.id, localId);
        await enqueueSyncChange({
          entidad: 'torneos',
          localId,
          syncId,
          operacion: 'upsert',
          payload: { ...record, id: localId },
        });
        resumen.torneos += 1;
      }

      // 2. Equipos
      for (const raw of data.equipos) {
        const syncId = raw.syncId || generateSyncId();
        const match = findBySyncId(existingEquipos, syncId);
        const mappedTorneoId = torneoIdMap.get(raw.torneoId) ?? raw.torneoId;
        const record = {
          ...raw,
          syncId,
          torneoId: mappedTorneoId,
          syncStatus: 'pendiente',
          updatedAt: raw.updatedAt || nowIso(),
        };
        delete record.id;

        let localId;
        if (match) {
          await db.equipos.put({ ...record, id: match.id });
          localId = match.id;
        } else {
          localId = await db.equipos.add(record);
        }
        equipoIdMap.set(raw.id, localId);
        await enqueueSyncChange({
          entidad: 'equipos',
          localId,
          syncId,
          operacion: 'upsert',
          payload: { ...record, id: localId },
        });
        resumen.equipos += 1;
      }

      // 3. Listas de Buena Fe
      for (const raw of data.listasBuenaFe) {
        const syncId = raw.syncId || generateSyncId();
        const match = findBySyncId(existingListas, syncId);
        const record = {
          ...raw,
          syncId,
          torneoId: torneoIdMap.get(raw.torneoId) ?? raw.torneoId,
          equipoId: equipoIdMap.get(raw.equipoId) ?? raw.equipoId,
          syncStatus: 'pendiente',
          updatedAt: raw.updatedAt || nowIso(),
        };
        delete record.id;

        let localId;
        if (match) {
          await db.listasBuenaFe.put({ ...record, id: match.id });
          localId = match.id;
        } else {
          localId = await db.listasBuenaFe.add(record);
        }
        listaIdMap.set(raw.id, localId);
        await enqueueSyncChange({
          entidad: 'listasBuenaFe',
          localId,
          syncId,
          operacion: 'upsert',
          payload: { ...record, id: localId },
        });
        resumen.listasBuenaFe += 1;
      }

      // 4. Partidos
      for (const raw of data.partidos) {
        const syncId = raw.syncId || generateSyncId();
        const match = findBySyncId(existingPartidos, syncId);
        const record = {
          ...raw,
          syncId,
          torneoId: torneoIdMap.get(raw.torneoId) ?? raw.torneoId,
          equipoAId: equipoIdMap.get(raw.equipoAId) ?? raw.equipoAId,
          equipoBId: equipoIdMap.get(raw.equipoBId) ?? raw.equipoBId,
          listaAId: raw.listaAId ? listaIdMap.get(raw.listaAId) ?? raw.listaAId : null,
          listaBId: raw.listaBId ? listaIdMap.get(raw.listaBId) ?? raw.listaBId : null,
          syncStatus: 'pendiente',
          updatedAt: raw.updatedAt || nowIso(),
        };
        delete record.id;

        let localId;
        if (match) {
          await db.partidos.put({ ...record, id: match.id });
          localId = match.id;
        } else {
          localId = await db.partidos.add(record);
        }
        partidoIdMap.set(raw.id, localId);
        await enqueueSyncChange({
          entidad: 'partidos',
          localId,
          syncId,
          operacion: 'upsert',
          payload: { ...record, id: localId },
        });
        resumen.partidos += 1;
      }

      // 5. Planillas
      for (const raw of data.planillas ?? []) {
        const syncId = raw.syncId || generateSyncId();
        const match = findBySyncId(existingPlanillas, syncId);
        const record = {
          ...raw,
          syncId,
          torneoId: torneoIdMap.get(raw.torneoId) ?? raw.torneoId,
          partidoId: partidoIdMap.get(raw.partidoId) ?? raw.partidoId,
          syncStatus: 'pendiente',
          updatedAt: raw.updatedAt || nowIso(),
        };
        delete record.id;

        let localId;
        if (match) {
          await db.planillas.put({ ...record, id: match.id });
          localId = match.id;
        } else {
          localId = await db.planillas.add(record);
        }
        await enqueueSyncChange({
          entidad: 'planillas',
          localId,
          syncId,
          operacion: 'upsert',
          payload: { ...record, id: localId },
        });
        resumen.planillas += 1;
      }
    }
  );

  await reconciliarVinculosEquiposListas();
  return resumen;
}
