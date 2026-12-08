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
