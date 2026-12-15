import JSZip from 'jszip';
import { db } from '../database/db.js';

export const NOMBRE_ARCHIVO_EXCEL_OFICIAL = 'PLANILLA DE JUEGO (BLANCO).xlsx';
const CACHE_CLAVE_EXCEL_OFICIAL = 'plantilla_excel_oficial_blanco_v1';

/**
 * Celdas exactas del encabezado a completar en «PLANILLA DE JUEGO (BLANCO).xlsx»:
 * - M6 (M6:O7): valor de CANCHA (exactamente el dato configurado en el partido)
 * - B8 (B8:I9): etiqueta original + valor de RAMA (FEMENINO / MASCULINO / MIXTO)
 * - J8 (J8:AC9): etiqueta original + valor de CATEGORÍA (+40 / +50 / +60 / +68)
 * - AG8 (AG8:AM9): nombre de Equipo A (izquierda de «V S»)
 * - AP8 (AP8:AW9): nombre de Equipo B (derecha de «V S»)
 *
 * IMPORTANTE: AA6 (AA6:AC7, «PARTIDO N°») NO se toca ni se completa automáticamente;
 * permanece completamente vacío para carga manual en la mesa de control.
 */
export const CELDAS_ENCABEZADO_PLANILLA = {
  cancha: 'M6',
  rama: 'B8',
  categoria: 'J8',
  equipoA: 'AG8',
  equipoB: 'AP8',
};

/**
 * Filas exactas del recuadro «EQUIPOS» (parte inferior derecha: BJ27:BW54)
 * en el archivo oficial «PLANILLA DE JUEGO (BLANCO).xlsx».
 * Cada jugador ocupa una franja original de 2 filas (27:28 hasta 53:54 = 14 espacios).
 */
export const FILAS_RECUADRO_EQUIPOS = [
  27, 29, 31, 33, 35, 37, 39, 41, 43, 45, 47, 49, 51, 53,
];

export const MAX_JUGADORES_RECUADRO_EQUIPOS = FILAS_RECUADRO_EQUIPOS.length;

export const COLUMNAS_RECUADRO_EQUIPOS = {
  dorsalA: 'BJ',
  nombreA: 'BK',
  nombreB: 'BQ',
  dorsalB: 'BW',
};

const MIME_XLSX =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

let plantillaOficialMemoria = null;

function esZipValido(bytes) {
  return (
    bytes instanceof Uint8Array &&
    bytes.length > 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  );
}

function limpiarTextoXml(valor) {
  return String(valor ?? '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim();
}

function escaparXml(texto) {
  return texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Normaliza la rama del partido a los valores oficiales en mayúsculas:
 * FEMENINO, MASCULINO o MIXTO.
 */
export function formatearRamaEncabezado(ramaRaw) {
  const limpio = limpiarTextoXml(ramaRaw);
  if (!limpio) return '';
  const upper = limpio.toUpperCase();
  if (upper === 'FEMENINO' || upper === 'FEMENINA') return 'FEMENINO';
  if (upper === 'MASCULINO') return 'MASCULINO';
  if (upper === 'MIXTO' || upper === 'MIXTA') return 'MIXTO';
  return upper;
}

/**
 * Normaliza la categoría del encuentro a los valores oficiales (+40, +50, +60, +68)
 * conservando cualquier valor configurado si fuera distinto.
 */
export function formatearCategoriaEncabezado(categoriaRaw) {
  const limpio = limpiarTextoXml(categoriaRaw);
  if (!limpio) return '';
  const compacto = limpio.replace(/\s+/g, '');
  if (/^\+?(40|50|60|68)$/.test(compacto)) {
    return compacto.startsWith('+') ? compacto : `+${compacto}`;
  }
  return limpio;
}

/**
 * Extrae los campos del encabezado desde el partido programado y sus equipos asignados.
 * - RAMA: FEMENINO / MASCULINO / MIXTO
 * - CATEGORÍA: +40 / +50 / +60 / +68
 * - CANCHA: respeta exactamente el dato configurado en el partido
 * - PARTIDO N.º: permanece siempre vacío (nunca se autocompleta)
 */
export function construirDatosEncabezadoPlanilla({
  partido = null,
  equipoA = null,
  equipoB = null,
} = {}) {
  let rama = '';
  if (partido) {
    rama = formatearRamaEncabezado(partido.rama);
  } else {
    const ramaA = formatearRamaEncabezado(equipoA?.rama);
    const ramaB = formatearRamaEncabezado(equipoB?.rama);
    if (ramaA && (!ramaB || ramaA === ramaB)) {
      rama = ramaA;
    }
  }

  let categoria = '';
  if (partido) {
    categoria = formatearCategoriaEncabezado(partido.categoria);
  } else {
    const catA = formatearCategoriaEncabezado(equipoA?.categoria);
    const catB = formatearCategoriaEncabezado(equipoB?.categoria);
    if (catA && (!catB || catA === catB)) {
      categoria = catA;
    }
  }

  return {
    cancha: partido ? limpiarTextoXml(partido.cancha) : '',
    rama,
    categoria,
    equipoA: equipoA ? limpiarTextoXml(equipoA.nombre) : '',
    equipoB: equipoB ? limpiarTextoXml(equipoB.nombre) : '',
  };
}

/**
 * Recupera la lista de jugadores pertenecientes al equipo desde su lista de buena fe,
 * respetando el orden registrado en Equipos y Jugadores y el límite de 14 filas del recuadro oficial.
 */
export function obtenerJugadoresParaRecuadroEquipos(lista, equipo = null) {
  const equipoId = equipo?.id ? Number(equipo.id) : null;
  const equipoSyncId = equipo?.syncId ? String(equipo.syncId) : null;

  const validos = (lista?.jugadores ?? []).filter((j) => {
    if (!j) return false;
    if (equipoId && j.equipoId && Number(j.equipoId) !== equipoId) {
      if (!equipoSyncId || j.equipoSyncId !== equipoSyncId) {
        return false;
      }
    }
    const nombre = limpiarTextoXml(j.apellidoNombre);
    const dorsal = limpiarTextoXml(j.dorsal);
    return Boolean(nombre || dorsal);
  });

  return {
    jugadores: validos.slice(0, MAX_JUGADORES_RECUADRO_EQUIPOS),
    totalRegistrados: validos.length,
    excedentes: Math.max(0, validos.length - MAX_JUGADORES_RECUADRO_EQUIPOS),
  };
}

/**
 * Construye la distribución exacta de las 14 filas del recuadro «EQUIPOS» (BJ27:BW54)
 * para Equipo A (izquierda: BJ dorsal, BK:BP nombre) y Equipo B (derecha: BQ:BV nombre, BW dorsal).
 */
export function construirFilasRecuadroEquipos({
  listaA = null,
  listaB = null,
  equipoA = null,
  equipoB = null,
} = {}) {
  const infoA = obtenerJugadoresParaRecuadroEquipos(listaA, equipoA);
  const infoB = obtenerJugadoresParaRecuadroEquipos(listaB, equipoB);

  const filas = FILAS_RECUADRO_EQUIPOS.map((filaExcel, idx) => {
    const jugadorA = infoA.jugadores[idx] ?? null;
    const jugadorB = infoB.jugadores[idx] ?? null;

    return {
      orden: idx + 1,
      filaExcel,
      rangoFilaExcel: `${filaExcel}:${filaExcel + 1}`,
      celdaDorsalA: `${COLUMNAS_RECUADRO_EQUIPOS.dorsalA}${filaExcel}`,
      celdaNombreA: `${COLUMNAS_RECUADRO_EQUIPOS.nombreA}${filaExcel}`,
      celdaNombreB: `${COLUMNAS_RECUADRO_EQUIPOS.nombreB}${filaExcel}`,
      celdaDorsalB: `${COLUMNAS_RECUADRO_EQUIPOS.dorsalB}${filaExcel}`,
      dorsalA: jugadorA ? limpiarTextoXml(jugadorA.dorsal) : '',
      nombreA: jugadorA ? limpiarTextoXml(jugadorA.apellidoNombre) : '',
      nombreB: jugadorB ? limpiarTextoXml(jugadorB.apellidoNombre) : '',
      dorsalB: jugadorB ? limpiarTextoXml(jugadorB.dorsal) : '',
    };
  });

  return {
    filas,
    resumenA: infoA,
    resumenB: infoB,
  };
}

/**
 * Carga los bytes originales e intactos de «PLANILLA DE JUEGO (BLANCO).xlsx»
 * desde public/plantillas/ con respaldo local en IndexedDB para operación sin conexión.
 */
export async function cargarPlantillaExcelOficialBytes() {
  if (esZipValido(plantillaOficialMemoria)) {
    return new Uint8Array(plantillaOficialMemoria);
  }

  const baseUrl =
    (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/';
  const url = `${baseUrl}plantillas/${encodeURIComponent(
    NOMBRE_ARCHIVO_EXCEL_OFICIAL
  )}`;

  try {
    const response = await fetch(url);
    if (response.ok) {
      const buffer = await response.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      if (esZipValido(bytes)) {
        plantillaOficialMemoria = bytes;
        try {
          await db.appConfig.put({
            clave: CACHE_CLAVE_EXCEL_OFICIAL,
            nombreArchivo: NOMBRE_ARCHIVO_EXCEL_OFICIAL,
            bytes,
          });
        } catch {
          // Ignorar si IndexedDB no está disponible en entorno de prueba
        }
        return new Uint8Array(bytes);
      }
    }
  } catch {
    // Si no hay red y aún no intervino el Service Worker, recuperar copia local de IndexedDB
  }

  try {
    const cacheado = await db.appConfig.get(CACHE_CLAVE_EXCEL_OFICIAL);
    if (cacheado?.bytes) {
      const bytes =
        cacheado.bytes instanceof Uint8Array
          ? cacheado.bytes
          : new Uint8Array(cacheado.bytes);
      if (esZipValido(bytes)) {
        plantillaOficialMemoria = bytes;
        return new Uint8Array(bytes);
      }
    }
  } catch {
    // Continuar al error descriptivo
  }

  throw new Error(
    `No se pudo cargar el archivo oficial "${NOMBRE_ARCHIVO_EXCEL_OFICIAL}".`
  );
}

/**
 * Completa automáticamente sobre una copia exacta de «PLANILLA DE JUEGO (BLANCO).xlsx»:
 * 1) Encabezado: CANCHA (M6), RAMA (B8), CATEGORÍA (J8) y nombres de EQUIPOS (AG8 y AP8).
 *    El campo PARTIDO N° (AA6) se deja completamente vacío para carga manual en mesa de control.
 * 2) Recuadro inferior derecho «EQUIPOS» (BJ27:BW54): jugadores de ambos equipos.
 * Conserva intactos estilos, bordes, dimensiones, celdas combinadas, formas, logotipos y demás sectores.
 */
export async function generarPlanillaJuegoExcelBytes({
  partido = null,
  listaA = null,
  listaB = null,
  equipoA = null,
  equipoB = null,
  templateBytes = null,
} = {}) {
  const bytesBase = templateBytes
    ? templateBytes instanceof Uint8Array
      ? new Uint8Array(templateBytes)
      : new Uint8Array(templateBytes)
    : await cargarPlantillaExcelOficialBytes();

  if (!esZipValido(bytesBase)) {
    throw new Error(
      `El archivo base "${NOMBRE_ARCHIVO_EXCEL_OFICIAL}" no es un libro Excel (.xlsx) válido.`
    );
  }

  const zip = await JSZip.loadAsync(bytesBase, { createFolders: false });
  const sheetFile = zip.file('xl/worksheets/sheet1.xml');
  const sharedStringsFile = zip.file('xl/sharedStrings.xml');

  if (!sheetFile || !sharedStringsFile) {
    throw new Error(
      `La estructura interna de "${NOMBRE_ARCHIVO_EXCEL_OFICIAL}" no contiene la hoja PLANILLA esperada.`
    );
  }

  let sheetXml = await sheetFile.async('string');
  let sharedStringsXml = await sharedStringsFile.async('string');

  const encabezado = construirDatosEncabezadoPlanilla({
    partido,
    equipoA,
    equipoB,
  });

  const { filas } = construirFilasRecuadroEquipos({
    listaA,
    listaB,
    equipoA,
    equipoB,
  });

  const baseUniqueCount = (sharedStringsXml.match(/<\/si>/g) || []).length;
  const countAttrMatch = sharedStringsXml.match(/\bcount="(\d+)"/);
  let totalRefsCount = countAttrMatch
    ? Number(countAttrMatch[1])
    : baseUniqueCount;

  const nuevosSiXml = [];

  const registrarSharedString = (texto) => {
    const idx = baseUniqueCount + nuevosSiXml.length;
    const requierePreserve = /^\s|\s$|\s{2,}/.test(texto);
    const attrPreserve = requierePreserve ? ' xml:space="preserve"' : '';
    nuevosSiXml.push(`<si><t${attrPreserve}>${escaparXml(texto)}</t></si>`);
    totalRefsCount += 1;
    return idx;
  };

  const registrarSharedStringSiXml = (siXmlCompleto) => {
    const idx = baseUniqueCount + nuevosSiXml.length;
    nuevosSiXml.push(siXmlCompleto);
    totalRefsCount += 1;
    return idx;
  };

  const reemplazarCeldaConservandoEstilo = (
    cellRef,
    construirContenidoCelda
  ) => {
    const patronCelda = new RegExp(
      `<c\\s+r="${cellRef}"([^>]*?)(?:\\/>|>[\\s\\S]*?<\\/c>)`
    );
    const coincidencia = sheetXml.match(patronCelda);
    if (!coincidencia) return;

    const attrsOriginales = coincidencia[1] ?? '';
    const styleMatch = attrsOriginales.match(/\bs="(\d+)"/);
    const styleAttr = styleMatch ? ` s="${styleMatch[1]}"` : '';
    const teniaSharedString = /\bt="s"/.test(attrsOriginales);

    const reemplazo = construirContenidoCelda({ styleAttr, teniaSharedString });
    if (!reemplazo) return;

    if (teniaSharedString) {
      totalRefsCount -= 1;
    }

    sheetXml = sheetXml.replace(patronCelda, reemplazo);
  };

  const escribirCeldaValor = (
    cellRef,
    valor,
    { permitirNumero = false } = {}
  ) => {
    const limpio = limpiarTextoXml(valor);
    if (!limpio) return;

    reemplazarCeldaConservandoEstilo(cellRef, ({ styleAttr }) => {
      const esNumeroPuro =
        permitirNumero &&
        /^\d+$/.test(limpio) &&
        !(limpio.length > 1 && limpio.startsWith('0'));

      if (esNumeroPuro) {
        return `<c r="${cellRef}"${styleAttr}><v>${Number(limpio)}</v></c>`;
      }
      const ssIdx = registrarSharedString(limpio);
      return `<c r="${cellRef}"${styleAttr} t="s"><v>${ssIdx}</v></c>`;
    });
  };

  // 1. Completar campos del ENCABEZADO (CANCHA, RAMA, CATEGORÍA y EQUIPOS).
  //    PARTIDO N° (AA6) NO se escribe nunca: queda vacío para carga manual en mesa de control.
  escribirCeldaValor(CELDAS_ENCABEZADO_PLANILLA.cancha, encabezado.cancha, {
    permitirNumero: true,
  });

  if (encabezado.rama) {
    reemplazarCeldaConservandoEstilo(
      CELDAS_ENCABEZADO_PLANILLA.rama,
      ({ styleAttr }) => {
        const siRamaXml =
          '<si>' +
          '<r><rPr><b/><sz val="12"/><rFont val="Arial"/><family val="2"/></rPr><t xml:space="preserve">RAMA  </t></r>' +
          `<r><rPr><b/><sz val="12"/><rFont val="Arial"/><family val="2"/></rPr><t>${escaparXml(encabezado.rama)}</t></r>` +
          '</si>';
        const ssIdx = registrarSharedStringSiXml(siRamaXml);
        return `<c r="${CELDAS_ENCABEZADO_PLANILLA.rama}"${styleAttr} t="s"><v>${ssIdx}</v></c>`;
      }
    );
  }

  if (encabezado.categoria) {
    escribirCeldaValor(
      CELDAS_ENCABEZADO_PLANILLA.categoria,
      `CATEGORIA.: ${encabezado.categoria}`,
      { permitirNumero: false }
    );
  }

  escribirCeldaValor(CELDAS_ENCABEZADO_PLANILLA.equipoA, encabezado.equipoA, {
    permitirNumero: false,
  });
  escribirCeldaValor(CELDAS_ENCABEZADO_PLANILLA.equipoB, encabezado.equipoB, {
    permitirNumero: false,
  });

  // 2. Completar jugadores en el recuadro inferior derecho «EQUIPOS» (funcionalidad existente intacta)
  for (const fila of filas) {
    escribirCeldaValor(fila.celdaDorsalA, fila.dorsalA, { permitirNumero: true });
    escribirCeldaValor(fila.celdaNombreA, fila.nombreA, { permitirNumero: false });
    escribirCeldaValor(fila.celdaNombreB, fila.nombreB, { permitirNumero: false });
    escribirCeldaValor(fila.celdaDorsalB, fila.dorsalB, { permitirNumero: true });
  }

  if (nuevosSiXml.length > 0) {
    const nuevoUniqueCount = baseUniqueCount + nuevosSiXml.length;
    sharedStringsXml = sharedStringsXml
      .replace(/\bcount="\d+"/, `count="${totalRefsCount}"`)
      .replace(/\buniqueCount="\d+"/, `uniqueCount="${nuevoUniqueCount}"`)
      .replace('</sst>', `${nuevosSiXml.join('')}</sst>`);

    zip.file('xl/sharedStrings.xml', sharedStringsXml, {
      createFolders: false,
    });
  }

  zip.file('xl/worksheets/sheet1.xml', sheetXml, { createFolders: false });

  return zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}

/**
 * Construye el nombre de descarga conservando la referencia a la Planilla de Juego oficial.
 */
export function construirNombreArchivoPlanilla({
  partido = null,
  equipoA = null,
  equipoB = null,
} = {}) {
  const limpiarSegmento = (str) =>
    String(str ?? '')
      .replace(/[\\/:*?"<>|]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const partes = ['PLANILLA DE JUEGO'];
  if (partido?.numeroPartido) {
    partes.push(`P${limpiarSegmento(partido.numeroPartido)}`);
  }
  const nomA = limpiarSegmento(equipoA?.nombre) || 'Equipo A';
  const nomB = limpiarSegmento(equipoB?.nombre) || 'Equipo B';
  partes.push(`${nomA} vs ${nomB}`);

  return `${partes.join(' - ')}.xlsx`;
}

/**
 * Descarga en el navegador el archivo Excel oficial (.xlsx) generado.
 */
export function descargarPlanillaExcelOficial(bytes, nombreArchivo) {
  const blob = new Blob([bytes], { type: MIME_XLSX });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = nombreArchivo || NOMBRE_ARCHIVO_EXCEL_OFICIAL;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
