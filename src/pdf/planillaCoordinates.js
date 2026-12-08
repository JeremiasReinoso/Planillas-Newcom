import { db, nowIso } from '@/database/db';

export const PLANTILLA_CLAVE_OFICIAL = 'oficial';

/**
 * Coordenadas por defecto en puntos PDF (A4: 595.28 x 841.89, origen inferior izquierdo)
 * para superposición sobre plantilla oficial PDF.
 * Ajustables desde el panel de calibración en PlanillasPage.
 */
export const DEFAULT_COORDENADAS_PLANTILLA = {
  encabezado: {
    torneo: { x: 140, y: 808, size: 9 },
    ciudad: { x: 96, y: 786, size: 8.5 },
    fecha: { x: 300, y: 786, size: 8.5 },
    hora: { x: 425, y: 786, size: 8.5 },
    cancha: { x: 96, y: 766, size: 8.5 },
    zona: { x: 196, y: 766, size: 8.5 },
    numeroPartido: { x: 308, y: 766, size: 8.5 },
    rama: { x: 96, y: 746, size: 8.5 },
    categoria: { x: 225, y: 746, size: 8.5 },
    equipoA: { x: 370, y: 766, size: 9 },
    equipoB: { x: 370, y: 746, size: 9 },
  },
  equipoA: {
    titulo: { x: 472, y: 718, size: 8.5 },
    inicioY: 696,
    pasoY: 13.5,
    dorsalX: 462,
    nombreX: 484,
    size: 7.5,
    maxJugadores: 14,
    dt: { x: 484, y: 492, size: 7.5 },
    at: { x: 484, y: 478, size: 7.5 },
    pf: { x: 484, y: 464, size: 7.5 },
    m: { x: 484, y: 450, size: 7.5 },
  },
  equipoB: {
    titulo: { x: 472, y: 416, size: 8.5 },
    inicioY: 394,
    pasoY: 13.5,
    dorsalX: 462,
    nombreX: 484,
    size: 7.5,
    maxJugadores: 14,
    dt: { x: 484, y: 190, size: 7.5 },
    at: { x: 484, y: 176, size: 7.5 },
    pf: { x: 484, y: 162, size: 7.5 },
    m: { x: 484, y: 148, size: 7.5 },
  },
};

function clonarCoordenadasDefault() {
  return JSON.parse(JSON.stringify(DEFAULT_COORDENADAS_PLANTILLA));
}

/**
 * Verifica si un Uint8Array comienza con la firma mágica "%PDF-".
 */
function esPdfValido(bytes) {
  if (!bytes || bytes.length < 5) return false;
  return (
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  );
}

/**
 * Obtiene la plantilla PDF oficial (desde IndexedDB o desde public/plantillas/planilla-oficial.pdf)
 * junto con las coordenadas configuradas.
 */
export async function obtenerPlantillaOficial() {
  const guardada = await db.plantillasPdf.where('clave').equals(PLANTILLA_CLAVE_OFICIAL).first();

  if (guardada && guardada.bytes) {
    const bytes =
      guardada.bytes instanceof Uint8Array
        ? guardada.bytes
        : new Uint8Array(guardada.bytes);

    if (esPdfValido(bytes)) {
      return {
        bytes,
        source: 'indexeddb',
        nombreArchivo: guardada.nombreArchivo || 'plantilla-oficial.pdf',
        coordenadas: guardada.coordenadas ?? clonarCoordenadasDefault(),
      };
    }
  }

  try {
    const baseUrl = import.meta.env.BASE_URL || '/';
    const url = `${baseUrl}plantillas/planilla-oficial.pdf`;
    const response = await fetch(url);
    if (response.ok) {
      const buffer = await response.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      if (esPdfValido(bytes)) {
        return {
          bytes,
          source: 'public',
          nombreArchivo: 'planilla-oficial.pdf',
          coordenadas: guardada?.coordenadas ?? clonarCoordenadasDefault(),
        };
      }
    }
  } catch {
    // Sin plantilla estática en public/plantillas/; se usará plantilla base A4.
  }

  return {
    bytes: null,
    source: 'base',
    nombreArchivo: 'Plantilla base A4 (referencia oficial)',
    coordenadas: guardada?.coordenadas ?? clonarCoordenadasDefault(),
  };
}

/**
 * Guarda una plantilla oficial PDF cargada por el usuario en IndexedDB.
 */
export async function guardarPlantillaOficialPdf(file) {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  if (!esPdfValido(bytes)) {
    throw new Error('El archivo seleccionado no es un documento PDF válido.');
  }

  const existente = await db.plantillasPdf.where('clave').equals(PLANTILLA_CLAVE_OFICIAL).first();
  const record = {
    ...(existente ?? {}),
    clave: PLANTILLA_CLAVE_OFICIAL,
    nombreArchivo: file.name,
    bytes,
    coordenadas: existente?.coordenadas ?? clonarCoordenadasDefault(),
    updatedAt: nowIso(),
  };

  await db.plantillasPdf.put(record);
  return record;
}

/**
 * Guarda coordenadas personalizadas de superposición en IndexedDB.
 */
export async function guardarCoordenadasPlantilla(coordenadas) {
  const existente = await db.plantillasPdf.where('clave').equals(PLANTILLA_CLAVE_OFICIAL).first();
  const record = {
    ...(existente ?? {}),
    clave: PLANTILLA_CLAVE_OFICIAL,
    nombreArchivo: existente?.nombreArchivo ?? null,
    bytes: existente?.bytes ?? null,
    coordenadas,
    updatedAt: nowIso(),
  };
  await db.plantillasPdf.put(record);
  return record;
}

/**
 * Elimina la plantilla PDF cargada en IndexedDB (y opcionalmente reinicia coordenadas).
 */
export async function restablecerPlantillaOficial({ soloCoordenadas = false } = {}) {
  const existente = await db.plantillasPdf.where('clave').equals(PLANTILLA_CLAVE_OFICIAL).first();
  if (!existente) return;

  if (soloCoordenadas) {
    await db.plantillasPdf.put({
      ...existente,
      coordenadas: clonarCoordenadasDefault(),
      updatedAt: nowIso(),
    });
    return;
  }

  await db.plantillasPdf.delete(existente.id);
}
