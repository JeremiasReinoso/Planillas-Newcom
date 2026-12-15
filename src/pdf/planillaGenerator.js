import {
  NOMBRE_ARCHIVO_EXCEL_OFICIAL,
  generarPlanillaJuegoExcelBytes,
} from '../excel/planillaExcelGenerator.js';
import { convertirPlanillaXlsxAPdfBytes } from './xlsxToPdfConverter.js';

const MIME_PDF = 'application/pdf';

/**
 * Completa los datos del encuentro y las listas de buena fe sobre una copia en memoria
 * de «PLANILLA DE JUEGO (BLANCO).xlsx» (dejando PARTIDO N.º vacío) y convierte el libro
 * resultante directamente a un documento PDF vectorial A4 apaisado de 1 página.
 */
export async function generarPlanillaOficialPdfBytes({
  partido = null,
  listaA = null,
  listaB = null,
  equipoA = null,
  equipoB = null,
  templateBytes = null,
} = {}) {
  const xlsxCompletadoBytes = await generarPlanillaJuegoExcelBytes({
    partido,
    listaA,
    listaB,
    equipoA,
    equipoB,
    templateBytes,
  });

  return convertirPlanillaXlsxAPdfBytes(xlsxCompletadoBytes);
}

/**
 * Construye el nombre de archivo PDF siguiendo el formato oficial:
 * Planilla_[Equipo_A]_[Equipo_B].pdf
 */
export function construirNombreArchivoPlanillaPdf({
  equipoA = null,
  equipoB = null,
} = {}) {
  const limpiarSegmento = (valor, respaldo) => {
    const limpio = String(valor ?? '')
      .replace(/[\\/:*?"<>|]+/g, ' ')
      .trim()
      .replace(/\s+/g, '_');
    return limpio || respaldo;
  };

  const nomA = limpiarSegmento(equipoA?.nombre, 'Equipo_A');
  const nomB = limpiarSegmento(equipoB?.nombre, 'Equipo_B');
  return `Planilla_${nomA}_${nomB}.pdf`;
}

/**
 * Crea un Blob PDF listo para visualizar, descargar o imprimir en el navegador.
 */
export function crearBlobPlanillaPdf(pdfBytes) {
  return new Blob([pdfBytes], { type: MIME_PDF });
}

/**
 * Descarga directamente en el navegador el archivo PDF oficial generado.
 */
export function descargarPlanillaPdfOficial(pdfBytes, nombreArchivo) {
  const blob = crearBlobPlanillaPdf(pdfBytes);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download =
    nombreArchivo ||
    `Planilla_${NOMBRE_ARCHIVO_EXCEL_OFICIAL.replace(/\.xlsx$/i, '')}.pdf`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Abre el PDF oficial en una pestaña del navegador y opcionalmente lanza el diálogo de impresión A4.
 */
export function abrirOImprimirPlanillaPdfOficial(
  pdfBytes,
  { imprimir = false } = {}
) {
  const blob = crearBlobPlanillaPdf(pdfBytes);
  const url = URL.createObjectURL(blob);
  const win = window.open(url, '_blank', 'noopener');

  if (imprimir && win) {
    win.addEventListener('load', () => {
      try {
        win.focus();
        win.print();
      } catch {
        // El visor nativo de PDF del navegador permite imprimir manualmente si bloquea auto-print
      }
    });
  }

  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
