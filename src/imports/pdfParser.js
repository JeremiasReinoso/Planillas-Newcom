import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  extraerFilasSeccion,
  parsearLineasTextoATabla,
} from '@/imports/tabularUtils';

export { extraerFilasSeccion };

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

/**
 * Agrupa elementos de texto de una página PDF en filas y columnas usando sus coordenadas (x, y).
 */
function reconstruirFilasDesdeItems(items, pageWidth = 600) {
  const tokens = (items ?? [])
    .map((item) => {
      const str = String(item?.str ?? '');
      const tx = item?.transform ?? [1, 0, 0, 10, 0, 0];
      const x = Number(tx[4] ?? 0);
      const y = Number(tx[5] ?? 0);
      const height = Math.max(6, Math.abs(Number(tx[3] ?? item?.height ?? 10)));
      const width = Math.max(0, Math.abs(Number(item?.width ?? str.length * height * 0.45)));
      return { str, x, y, width, height };
    })
    .filter((t) => t.str.trim() !== '');

  if (tokens.length === 0) return [];

  // Ordenar de arriba hacia abajo (Y descendente) y luego izquierda a derecha (X ascendente)
  tokens.sort((a, b) => b.y - a.y || a.x - b.x);

  // Agrupar en líneas horizontales
  const lines = [];
  for (const token of tokens) {
    const tol = Math.max(4, token.height * 0.45);
    const existingLine = lines.find((line) => Math.abs(line.y - token.y) <= tol);
    if (existingLine) {
      existingLine.items.push(token);
      existingLine.y = (existingLine.y + token.y) / 2;
    } else {
      lines.push({ y: token.y, items: [token] });
    }
  }

  // Ordenar cada línea de izquierda a derecha y fusionar fragmentos cercanos en celdas
  const rowSpans = lines.map((line) => {
    line.items.sort((a, b) => a.x - b.x);
    const spans = [];

    for (const item of line.items) {
      const text = item.str.replace(/\s+/g, ' ').trim();
      if (!text) continue;
      const last = spans[spans.length - 1];
      const gapThreshold = Math.max(7, item.height * 0.85);

      if (last && item.x - last.xEnd <= gapThreshold) {
        const needsSpace = item.x - last.xEnd > item.height * 0.15;
        last.text = `${last.text}${needsSpace ? ' ' : ''}${text}`.trim();
        last.xEnd = Math.max(last.xEnd, item.x + item.width);
      } else {
        spans.push({
          xStart: item.x,
          xEnd: item.x + item.width,
          text,
        });
      }
    }

    return spans;
  }).filter((spans) => spans.length > 0);

  // Si la mayoría de las líneas tienen solo 1 bloque de texto, usar el parser inteligente de líneas
  const multiSpanCount = rowSpans.filter((s) => s.length >= 2).length;
  if (multiSpanCount < 2) {
    const plainLines = rowSpans.map((spans) => spans.map((s) => s.text).join(' '));
    return parsearLineasTextoATabla(plainLines);
  }

  // Crear cubetas de columnas a partir de filas con múltiples celdas (de mayor a menor cantidad)
  const buckets = [];
  const multiSpanRows = [...rowSpans]
    .filter((s) => s.length >= 2)
    .sort((a, b) => b.length - a.length);

  for (const spans of multiSpanRows) {
    const usedInRow = new Set();

    for (const span of spans) {
      // Ignorar encabezados muy anchos al definir columnas
      if (span.xEnd - span.xStart > pageWidth * 0.65) continue;

      let matchIdx = -1;
      let bestDist = Infinity;

      for (let idx = 0; idx < buckets.length; idx += 1) {
        if (usedInRow.has(idx)) continue;
        const b = buckets[idx];
        const overlaps = span.xStart <= b.maxX + 8 && span.xEnd >= b.minX - 8;
        if (overlaps) {
          const dist = Math.abs((span.xStart + span.xEnd) / 2 - (b.minX + b.maxX) / 2);
          if (dist < bestDist) {
            bestDist = dist;
            matchIdx = idx;
          }
        }
      }

      if (matchIdx >= 0) {
        usedInRow.add(matchIdx);
        buckets[matchIdx].minX = Math.min(buckets[matchIdx].minX, span.xStart);
        buckets[matchIdx].maxX = Math.max(buckets[matchIdx].maxX, span.xEnd);
      } else {
        const newIdx = buckets.length;
        buckets.push({ minX: span.xStart, maxX: span.xEnd });
        usedInRow.add(newIdx);
      }
    }
  }

  buckets.sort((a, b) => a.minX - b.minX);

  if (buckets.length === 0) {
    return rowSpans.map((spans) => spans.map((s) => s.text));
  }

  const matrix = rowSpans.map((spans) => {
    const row = Array(buckets.length).fill('');
    const usedInRow = new Set();

    if (spans.length === 1) {
      row[0] = spans[0].text;
      return row;
    }

    for (const span of spans) {
      let bestCol = -1;
      let bestScore = Infinity;

      for (let idx = 0; idx < buckets.length; idx += 1) {
        if (usedInRow.has(idx)) continue;
        const b = buckets[idx];
        const overlaps = span.xStart <= b.maxX + 10 && span.xEnd >= b.minX - 10;
        const centerDist = Math.abs((span.xStart + span.xEnd) / 2 - (b.minX + b.maxX) / 2);
        const score = overlaps ? centerDist : centerDist + 1000;
        if (score < bestScore) {
          bestScore = score;
          bestCol = idx;
        }
      }

      if (bestCol >= 0) {
        usedInRow.add(bestCol);
        row[bestCol] = row[bestCol] ? `${row[bestCol]} ${span.text}` : span.text;
      }
    }

    return row;
  });

  // Eliminar columnas completamente vacías
  const nonEmptyCols = [];
  for (let c = 0; c < buckets.length; c += 1) {
    if (matrix.some((r) => String(r[c] ?? '').trim() !== '')) {
      nonEmptyCols.push(c);
    }
  }

  return matrix.map((r) => nonEmptyCols.map((c) => r[c] ?? ''));
}

/**
 * Renderiza páginas de un PDF como imágenes JPEG para previsualización u OCR.
 */
export async function renderizarPaginasPdfComoImagenes(file, maxPages = 5) {
  const buffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
  const totalPages = Math.min(pdf.numPages, maxPages);
  const images = [];

  for (let pageNum = 1; pageNum <= totalPages; pageNum += 1) {
    const page = await pdf.getPage(pageNum);
    const viewport = page.getViewport({ scale: 2.0 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');

    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport }).promise;
      images.push({
        pageNumber: pageNum,
        dataUrl: canvas.toDataURL('image/jpeg', 0.85),
        width: canvas.width,
        height: canvas.height,
      });
    }
  }

  return {
    totalPages: pdf.numPages,
    images,
  };
}

/**
 * Analiza un PDF digital en tablas por página; si no tiene texto seleccionable,
 * lo convierte en páginas de imagen listas para transcripción / OCR.
 */
export async function leerDocumentoPdf(file) {
  const buffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;

  if (!pdf.numPages) {
    throw new Error('El archivo PDF no contiene páginas legibles.');
  }

  const sheets = {};
  const sheetNames = [];
  let totalTextChars = 0;
  const allRows = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
    const page = await pdf.getPage(pageNum);
    const viewport = page.getViewport({ scale: 1 });
    const textContent = await page.getTextContent();
    const items = textContent?.items ?? [];

    const pageTextLen = items.reduce((acc, it) => acc + String(it?.str ?? '').trim().length, 0);
    totalTextChars += pageTextLen;

    const rows = reconstruirFilasDesdeItems(items, viewport.width);
    if (rows.length > 0) {
      const name = `Página ${pageNum}`;
      sheets[name] = rows;
      sheetNames.push(name);
      rows.forEach((r) => allRows.push(r));
    }
  }

  // Si es un PDF escaneado (sin texto seleccionable suficiente), renderizar páginas para OCR / vista visual
  if (totalTextChars < 20 || sheetNames.length === 0) {
    const { images } = await renderizarPaginasPdfComoImagenes(file, 5);
    if (images.length === 0) {
      throw new Error('No se pudo extraer texto ni renderizar las páginas del PDF.');
    }
    return {
      kind: 'scanned-pdf',
      fileName: file.name,
      pageCount: pdf.numPages,
      images,
    };
  }

  if (sheetNames.length > 1 && allRows.length > 0) {
    const maxCols = Math.max(...allRows.map((r) => r.length), 1);
    const normalizedAll = allRows.map((r) => {
      const copy = [...r];
      while (copy.length < maxCols) copy.push('');
      return copy;
    });
    const mergedName = 'Todas las páginas';
    sheets[mergedName] = normalizedAll;
    sheetNames.unshift(mergedName);
  }

  return {
    kind: 'tabular',
    fileName: file.name,
    pageCount: pdf.numPages,
    sheetNames,
    sheets,
  };
}
