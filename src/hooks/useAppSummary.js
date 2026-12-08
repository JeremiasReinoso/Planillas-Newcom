import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/database/db';
import { getSupabaseConfig } from '@/synchronization/supabaseClient';
import { RESUMEN_INICIAL_DASHBOARD } from '@/utils/constants';

/**
 * Consulta reactiva en IndexedDB con el resumen operativo del torneo activo
 * y el estado de la cola de sincronización.
 */
export function useAppSummary() {
  const summary = useLiveQuery(async () => {
    const torneos = await db.torneos.toArray();
    const torneoActivo = torneos.find((t) => Boolean(t.activo)) ?? null;

    const [
      cantidadEquipos,
      cantidadListas,
      cantidadPartidos,
      cantidadPlanillasGeneradas,
      pendientesSincronizacion,
      conflictsRow,
      lastSyncRow,
    ] = await Promise.all([
      torneoActivo ? db.equipos.where('torneoId').equals(torneoActivo.id).count() : 0,
      torneoActivo ? db.listasBuenaFe.where('torneoId').equals(torneoActivo.id).count() : 0,
      torneoActivo ? db.partidos.where('torneoId').equals(torneoActivo.id).count() : 0,
      torneoActivo ? db.planillas.where('torneoId').equals(torneoActivo.id).count() : 0,
      db.syncQueue.count(),
      db.appConfig.get('sync_conflicts'),
      db.appConfig.get('last_sync_at'),
    ]);

    const supabaseCfg = getSupabaseConfig();
    const conflictos = Array.isArray(conflictsRow?.valor) ? conflictsRow.valor : [];

    let estadoSincronizacion = 'sin_configurar';
    if (supabaseCfg.configured) {
      if (conflictos.length > 0) {
        estadoSincronizacion = 'conflicto';
      } else if (pendientesSincronizacion > 0) {
        estadoSincronizacion = 'pendiente';
      } else {
        estadoSincronizacion = 'sincronizado';
      }
    }

    return {
      torneoActivo,
      totalTorneos: torneos.length,
      cantidadEquipos,
      cantidadListas,
      cantidadPartidos,
      cantidadPlanillasGeneradas,
      estadoSincronizacion,
      pendientesSincronizacion,
      cantidadConflictos: conflictos.length,
      lastSyncAt: lastSyncRow?.valor ?? null,
    };
  }, []);

  return summary ?? { ...RESUMEN_INICIAL_DASHBOARD, totalTorneos: 0, cantidadConflictos: 0, lastSyncAt: null };
}
