import Dexie from 'dexie';

/**
 * Base de datos local IndexedDB para operación Local-First.
 * Almacena torneos, equipos, listas de buena fe, partidos,
 * registro de planillas generadas, plantillas PDF y cola de sincronización.
 */
export const db = new Dexie('PlanillasNewcomDB');

db.version(1).stores({
  torneos: '++id, syncId, nombre, temporada, activo, updatedAt, syncStatus',
  equipos: '++id, syncId, torneoId, nombre, categoria, rama, [torneoId+categoria+rama], updatedAt, syncStatus',
  listasBuenaFe: '++id, syncId, torneoId, equipoId, fechaImportacion, updatedAt, syncStatus',
  partidos: '++id, syncId, torneoId, categoria, rama, equipoAId, equipoBId, fecha, updatedAt, syncStatus',
  planillas: '++id, syncId, torneoId, partidoId, fechaGeneracion, updatedAt, syncStatus',
  plantillasPdf: '++id, &clave, updatedAt',
  syncQueue: '++id, entidad, localId, syncId, operacion, createdAt',
  appConfig: '&clave',
});

db.version(2).stores({
  torneos: '++id, syncId, nombre, temporada, activo, updatedAt, syncStatus',
  equipos: '++id, syncId, torneoId, nombre, club, categoria, rama, [torneoId+categoria+rama], updatedAt, syncStatus',
  listasBuenaFe: '++id, syncId, torneoId, equipoId, equipoSyncId, fechaImportacion, updatedAt, syncStatus',
  partidos: '++id, syncId, torneoId, categoria, rama, equipoAId, equipoBId, fecha, updatedAt, syncStatus',
  planillas: '++id, syncId, torneoId, partidoId, fechaGeneracion, updatedAt, syncStatus',
  plantillasPdf: '++id, &clave, updatedAt',
  syncQueue: '++id, entidad, localId, syncId, operacion, createdAt',
  appConfig: '&clave',
});

/**
 * Genera un identificador único estable para sincronización multidispositivo.
 */
export function generateSyncId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `sync-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Devuelve la marca temporal actual en formato ISO 8601.
 */
export function nowIso() {
  return new Date().toISOString();
}

/**
 * Normaliza cadenas para comparación insensible a mayúsculas, acentos y espacios múltiples.
 */
export function normalizeText(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

/**
 * Verifica y migra sin pérdida de datos las listas de buena fe y jugadores existentes,
 * garantizando que cada lista y cada jugador estén vinculados al identificador único
 * de su equipo (equipoId y equipoSyncId) sin duplicar jugadores.
 */
export async function reconciliarVinculosEquiposListas() {
  await db.transaction(
    'rw',
    [db.equipos, db.listasBuenaFe, db.partidos],
    async () => {
      const equipos = await db.equipos.toArray();
      const listas = await db.listasBuenaFe.toArray();
      if (equipos.length === 0 && listas.length === 0) return;

      const equipoPorId = new Map();
      const equipoPorSyncId = new Map();

      for (const eq of equipos) {
        let changed = false;
        const syncId = eq.syncId || generateSyncId();
        if (!eq.syncId) changed = true;
        const club = typeof eq.club === 'string' ? eq.club : '';
        if (eq.club === undefined) changed = true;

        const actualizado = changed ? { ...eq, syncId, club } : eq;
        if (changed) {
          await db.equipos.put(actualizado);
        }
        equipoPorId.set(actualizado.id, actualizado);
        equipoPorSyncId.set(actualizado.syncId, actualizado);
      }

      // Agrupar listas por equipo válido (o recuperar huérfanas)
      const listasPorEquipoId = new Map();

      for (const lista of listas) {
        let equipo = equipoPorId.get(Number(lista.equipoId)) ?? null;
        if (!equipo && lista.equipoSyncId) {
          equipo = equipoPorSyncId.get(lista.equipoSyncId) ?? null;
        }
        if (!equipo && lista.nombreArchivo) {
          const baseArchivo = normalizeText(String(lista.nombreArchivo).replace(/\.[^.]+$/, ''));
          equipo =
            equipos.find(
              (e) =>
                e.torneoId === lista.torneoId &&
                baseArchivo &&
                normalizeText(e.nombre) === baseArchivo
            ) ?? null;
        }

        // Si existía una lista huérfana sin equipo, creamos un equipo contenedor para no perder datos
        if (!equipo && lista.torneoId) {
          const timestamp = nowIso();
          const nuevoSyncId = generateSyncId();
          const nombreRecuperado =
            String(lista.nombreArchivo ?? '')
              .replace(/\.[^.]+$/, '')
              .trim() || `Equipo recuperado #${lista.id}`;
          const nuevoEquipo = {
            syncId: nuevoSyncId,
            torneoId: lista.torneoId,
            nombre: nombreRecuperado,
            club: '',
            categoria: '+40',
            rama: 'Mixto',
            localidad: '',
            createdAt: timestamp,
            updatedAt: timestamp,
            syncStatus: 'pendiente',
          };
          const nuevoId = await db.equipos.add(nuevoEquipo);
          equipo = { ...nuevoEquipo, id: nuevoId };
          equipoPorId.set(nuevoId, equipo);
          equipoPorSyncId.set(nuevoSyncId, equipo);
        }

        if (!equipo) continue;

        const grupo = listasPorEquipoId.get(equipo.id) ?? [];
        grupo.push({ lista, equipo });
        listasPorEquipoId.set(equipo.id, grupo);
      }

      // Consolidar y sellar equipoId + equipoSyncId en cada jugador sin duplicar
      for (const [equipoId, grupo] of listasPorEquipoId.entries()) {
        const ordenadas = grupo
          .map((g) => g.lista)
          .sort((a, b) => String(b.updatedAt ?? '').localeCompare(String(a.updatedAt ?? '')));

        const principal = ordenadas[0];
        const equipo = equipoPorId.get(equipoId);

        const jugadoresUnicos = [];
        const vistosNombre = new Set();
        const vistosDni = new Set();

        const agregarJugadoresSinDuplicar = (arr) => {
          for (const j of arr ?? []) {
            const nombre = String(j.apellidoNombre ?? '').trim();
            const dni = String(j.dni ?? '').trim();
            if (!nombre && !dni && !j.dorsal) continue;

            const normNombre = nombre ? normalizeText(nombre) : '';
            if (normNombre && vistosNombre.has(normNombre)) continue;
            if (dni && vistosDni.has(dni)) continue;

            if (normNombre) vistosNombre.add(normNombre);
            if (dni) vistosDni.add(dni);

            jugadoresUnicos.push({
              ...j,
              id: j.id || generateSyncId(),
              equipoId: equipo.id,
              equipoSyncId: equipo.syncId,
            });
          }
        };

        agregarJugadoresSinDuplicar(principal.jugadores);
        for (let i = 1; i < ordenadas.length; i += 1) {
          agregarJugadoresSinDuplicar(ordenadas[i].jugadores);
        }

        // Asegurar máximo un capitán tras consolidación
        let capitanAsignado = false;
        const jugadoresNormalizados = jugadoresUnicos.map((j) => {
          if (j.esCapitan) {
            if (capitanAsignado) return { ...j, esCapitan: false };
            capitanAsignado = true;
          }
          return j;
        });

        // Consolidar cuerpo técnico sin duplicar rol + nombre
        const staffUnico = [];
        const vistosStaff = new Set();
        for (const l of ordenadas) {
          for (const ct of l.cuerpoTecnico ?? []) {
            const nombre = String(ct.apellidoNombre ?? '').trim();
            if (!nombre) continue;
            const key = `${ct.rol ?? 'DT'}::${normalizeText(nombre)}`;
            if (vistosStaff.has(key)) continue;
            vistosStaff.add(key);
            staffUnico.push({
              ...ct,
              id: ct.id || generateSyncId(),
              equipoId: equipo.id,
              equipoSyncId: equipo.syncId,
            });
          }
        }

        const necesitaActualizarPrincipal =
          principal.equipoId !== equipo.id ||
          principal.equipoSyncId !== equipo.syncId ||
          ordenadas.length > 1 ||
          (principal.jugadores ?? []).some(
            (j) => j.equipoId !== equipo.id || j.equipoSyncId !== equipo.syncId
          );

        if (necesitaActualizarPrincipal) {
          await db.listasBuenaFe.put({
            ...principal,
            torneoId: equipo.torneoId,
            equipoId: equipo.id,
            equipoSyncId: equipo.syncId,
            jugadores: jugadoresNormalizados,
            cuerpoTecnico: staffUnico,
          });
        }

        // Si había listas duplicadas del mismo equipo, redirigir partidos y eliminar duplicadas
        if (ordenadas.length > 1) {
          const idsSecundarias = new Set(ordenadas.slice(1).map((l) => l.id));
          const partidosTorneo = await db.partidos
            .where('torneoId')
            .equals(equipo.torneoId)
            .toArray();

          for (const p of partidosTorneo) {
            let mod = false;
            const nextP = { ...p };
            if (idsSecundarias.has(p.listaAId)) {
              nextP.listaAId = principal.id;
              mod = true;
            }
            if (idsSecundarias.has(p.listaBId)) {
              nextP.listaBId = principal.id;
              mod = true;
            }
            if (mod) {
              await db.partidos.put(nextP);
            }
          }

          await db.listasBuenaFe.bulkDelete([...idsSecundarias]);
        }
      }
    }
  );
}
