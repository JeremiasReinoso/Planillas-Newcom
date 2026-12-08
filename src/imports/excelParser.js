import * as XLSX from 'xlsx';
import {
  construirVistaPreviaImportacion,
  crearMapeoVacio,
  detectarFilaEncabezado,
  sugerirMapeoColumnas,
} from '@/imports/tabularUtils';

export { construirVistaPreviaImportacion, crearMapeoVacio, detectarFilaEncabezado, sugerirMapeoColumnas };

/**
 * Lee un archivo Excel (.xlsx, .xls, .csv) con SheetJS sin modificar su contenido.
 */
export async function leerLibroExcel(file) {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  return {
    fileName: file.name,
    sheetNames: workbook.SheetNames ?? [],
    workbook,
  };
}

/**
 * Extrae las filas crudas de una hoja y sugiere fila de encabezado y mapeo de columnas.
 */
export function extraerFilasHoja(workbook, sheetName) {
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) {
    return {
      rows: [],
      suggestedHeaderIndex: 0,
      suggestedMapping: crearMapeoVacio(),
    };
  }

  const rawRows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
  const rows = rawRows.map((row) =>
    Array.isArray(row) ? row.map((cell) => String(cell ?? '').trim()) : []
  );

  const suggestedHeaderIndex = detectarFilaEncabezado(rows);
  const headerRow = rows[suggestedHeaderIndex] ?? [];
  const suggestedMapping = sugerirMapeoColumnas(headerRow);

  return {
    rows,
    suggestedHeaderIndex,
    suggestedMapping,
  };
}
