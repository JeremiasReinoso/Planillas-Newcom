import JSZip from 'jszip';
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';

// A4 apaisado (Landscape): 297 mm x 210 mm = 841.89 x 595.28 puntos PDF
const A4_LANDSCAPE_WIDTH = 841.89;
const A4_LANDSCAPE_HEIGHT = 595.28;
const PAGE_MARGIN_X = 12;
const PAGE_MARGIN_Y = 12;
const EMU_PER_PT = 12700;

function decodificarEntidadesXml(texto) {
  if (!texto) return '';
  return texto
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) =>
      String.fromCodePoint(parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function colLettersToNumber(letters) {
  let num = 0;
  for (let i = 0; i < letters.length; i += 1) {
    num = num * 26 + (letters.charCodeAt(i) - 64);
  }
  return num;
}

function parseCellRef(ref) {
  const m = /^([A-Z]+)(\d+)$/.exec(ref);
  if (!m) return null;
  return {
    col: colLettersToNumber(m[1]),
    row: Number(m[2]),
  };
}

/**
 * Fórmula oficial ECMA-376 para ancho de columna Excel (MDW=7px para Arial 10pt a 96 DPI).
 * Verificada al EMU exacto contra los anclajes de drawing1.xml.
 */
function excelColWidthToPt(widthChars) {
  const px = Math.trunc(((256 * widthChars + Math.trunc(128 / 7)) / 256) * 7);
  return px * 0.75;
}

function aplicarTint(channel, tint) {
  if (!tint) return channel;
  if (tint < 0) return Math.max(0, Math.min(1, channel * (1 + tint)));
  return Math.max(0, Math.min(1, channel * (1 - tint) + tint));
}

function resolverColorOoxml(colorTagXml, fallback = [0, 0, 0]) {
  if (!colorTagXml) return fallback;
  const rgbMatch = colorTagXml.match(/\brgb="([0-9A-Fa-f]{6,8})"/);
  const tintMatch = colorTagXml.match(/\btint="([^"]+)"/);
  const tint = tintMatch ? Number(tintMatch[1]) : 0;

  if (rgbMatch) {
    const hex = rgbMatch[1].length === 8 ? rgbMatch[1].slice(2) : rgbMatch[1];
    const r = parseInt(hex.slice(0, 2), 16) / 255;
    const g = parseInt(hex.slice(2, 4), 16) / 255;
    const b = parseInt(hex.slice(4, 6), 16) / 255;
    return [aplicarTint(r, tint), aplicarTint(g, tint), aplicarTint(b, tint)];
  }

  const indexedMatch = colorTagXml.match(/\bindexed="(\d+)"/);
  if (indexedMatch) {
    const idx = Number(indexedMatch[1]);
    if (idx === 9 || idx === 65) return [1, 1, 1];
    if (idx === 8 || idx === 64) return [0, 0, 0];
  }

  const themeMatch = colorTagXml.match(/\btheme="(\d+)"/);
  if (themeMatch) {
    const themeIdx = Number(themeMatch[1]);
    // En Office theme: theme 0 = lt1 (blanco), theme 1 = dk1 (negro)
    const base = themeIdx === 0 ? [1, 1, 1] : [0, 0, 0];
    return [
      aplicarTint(base[0], tint),
      aplicarTint(base[1], tint),
      aplicarTint(base[2], tint),
    ];
  }

  return fallback;
}

function esColorBlanco([r, g, b]) {
  return r > 0.96 && g > 0.96 && b > 0.96;
}

function parseStylesXml(stylesXml) {
  const fontsSection = stylesXml.match(/<fonts[^>]*>([\s\S]*?)<\/fonts>/)?.[1] ?? '';
  const fonts = [...fontsSection.matchAll(/<font\b[^>]*>([\s\S]*?)<\/font>/g)].map(
    (m) => {
      const inner = m[1];
      const sz = Number(inner.match(/<sz\s+val="([^"]+)"/)?.[1] ?? 10);
      const bold = /<b(?:\s*\/>|\s+val="(?:1|true)")/.test(inner);
      const italic = /<i(?:\s*\/>|\s+val="(?:1|true)")/.test(inner);
      const underline = /<u(?:\s*\/>|\s+val="(?!none))/.test(inner);
      const colorTag = inner.match(/<color\b[^>]*\/>/)?.[0] ?? null;
      const color = resolverColorOoxml(colorTag, [0, 0, 0]);
      return { sz, bold, italic, underline, color };
    }
  );

  const fillsSection = stylesXml.match(/<fills[^>]*>([\s\S]*?)<\/fills>/)?.[1] ?? '';
  const fills = [...fillsSection.matchAll(/<fill\b[^>]*>([\s\S]*?)<\/fill>/g)].map(
    (m) => {
      const inner = m[1];
      const pattern = inner.match(/patternType="([^"]+)"/)?.[1] ?? 'none';
      if (pattern !== 'solid') return { solid: false, color: null };
      const fgTag = inner.match(/<fgColor\b[^>]*\/>/)?.[0] ?? null;
      const color = resolverColorOoxml(fgTag, [1, 1, 1]);
      return { solid: !esColorBlanco(color), color };
    }
  );

  const bordersSection =
    stylesXml.match(/<borders[^>]*>([\s\S]*?)<\/borders>/)?.[1] ?? '';
  const parseSide = (xml, side) => {
    const m = xml.match(
      new RegExp(`<${side}\\s+style="([^"]+)"(?:\\/>|>([\\s\\S]*?)<\\/${side}>)`)
    );
    if (!m) return null;
    const style = m[1];
    const colorTag = m[2]?.match(/<color\b[^>]*\/>/)?.[0] ?? null;
    return {
      style,
      color: resolverColorOoxml(colorTag, [0, 0, 0]),
    };
  };
  const borders = [
    ...bordersSection.matchAll(/<border\b[^>]*>([\s\S]*?)<\/border>/g),
  ].map((m) => ({
    left: parseSide(m[1], 'left'),
    right: parseSide(m[1], 'right'),
    top: parseSide(m[1], 'top'),
    bottom: parseSide(m[1], 'bottom'),
  }));

  const xfsSection =
    stylesXml.match(/<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/)?.[1] ?? '';
  const cellXfs = [
    ...xfsSection.matchAll(/<xf\b([^>]*?)(?:\/>|>([\s\S]*?)<\/xf>)/g),
  ].map((m) => {
    const attrs = m[1] ?? '';
    const inner = m[2] ?? '';
    const fontId = Number(attrs.match(/\bfontId="(\d+)"/)?.[1] ?? 0);
    const fillId = Number(attrs.match(/\bfillId="(\d+)"/)?.[1] ?? 0);
    const borderId = Number(attrs.match(/\bborderId="(\d+)"/)?.[1] ?? 0);
    const alignTag = inner.match(/<alignment\b[^>]*\/>/)?.[0] ?? '';
    const horizontal = alignTag.match(/\bhorizontal="([^"]+)"/)?.[1] ?? null;
    const vertical = alignTag.match(/\bvertical="([^"]+)"/)?.[1] ?? 'bottom';
    const wrapText = /\bwrapText="(?:1|true)"/.test(alignTag);
    const shrinkToFit = /\bshrinkToFit="(?:1|true)"/.test(alignTag);
    const textRotation = Number(
      alignTag.match(/\btextRotation="(\d+)"/)?.[1] ?? 0
    );
    return {
      fontId,
      fillId,
      borderId,
      horizontal,
      vertical,
      wrapText,
      shrinkToFit,
      textRotation,
    };
  });

  return { fonts, fills, borders, cellXfs };
}

function parseSharedStringsXml(sstXml) {
  return [...sstXml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => {
    const inner = m[1];
    if (inner.includes('<r>')) {
      const runs = [];
      for (const rm of inner.matchAll(/<r>([\s\S]*?)<\/r>/g)) {
        const rInner = rm[1];
        const rPr = rInner.match(/<rPr>([\s\S]*?)<\/rPr>/)?.[1] ?? '';
        const tRaw = rInner.match(/<t[^>]*>([\s\S]*?)<\/t>/)?.[1] ?? '';
        const text = decodificarEntidadesXml(tRaw);
        if (!text) continue;
        const szAttr = rPr.match(/<sz\s+val="([^"]+)"/)?.[1];
        const hasBoldTag = /<b(?:\s*\/>|\s+val="([^"]+)")/.exec(rPr);
        const bold = hasBoldTag
          ? !hasBoldTag[1] || hasBoldTag[1] === '1' || hasBoldTag[1] === 'true'
          : null;
        const colorTag = rPr.match(/<color\b[^>]*\/>/)?.[0] ?? null;
        runs.push({
          text,
          sz: szAttr ? Number(szAttr) : null,
          bold,
          color: colorTag ? resolverColorOoxml(colorTag, [0, 0, 0]) : null,
        });
      }
      return runs;
    }
    const tRaw = inner.match(/<t[^>]*>([\s\S]*?)<\/t>/)?.[1] ?? '';
    const text = decodificarEntidadesXml(tRaw);
    return text ? [{ text, sz: null, bold: null, color: null }] : [];
  });
}

function parsePrintArea(workbookXml) {
  const match = workbookXml.match(
    /<definedName[^>]*name="_xlnm\.Print_Area"[^>]*>([^<]+)<\/definedName>/
  );
  if (match) {
    const area = match[1].split(',')[0];
    const m = /\$([A-Z]+)\$(\d+):\$([A-Z]+)\$(\d+)/.exec(area);
    if (m) {
      return {
        minCol: colLettersToNumber(m[1]),
        minRow: Number(m[2]),
        maxCol: colLettersToNumber(m[3]),
        maxRow: Number(m[4]),
      };
    }
  }
  return { minCol: 1, minRow: 1, maxCol: 76, maxRow: 66 };
}

/**
 * Garantiza que cualquier texto sea codificable en WinAnsi por pdf-lib sin lanzar excepción.
 */
function sanitizarTextoWinAnsi(texto, font) {
  if (!texto) return '';
  try {
    font.encodeText(texto);
    return texto;
  } catch {
    let seguro = '';
    for (const ch of texto) {
      try {
        font.encodeText(ch);
        seguro += ch;
      } catch {
        const base = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        try {
          font.encodeText(base);
          seguro += base;
        } catch {
          seguro += ' ';
        }
      }
    }
    return seguro;
  }
}

const BORDER_WEIGHT_RANK = {
  none: 0,
  dotted: 1,
  dashed: 2,
  hair: 2,
  thin: 3,
  medium: 4,
  double: 4,
  thick: 5,
};

function elegirBordeMasFuerte(a, b) {
  const rankA = a ? BORDER_WEIGHT_RANK[a.style] ?? 3 : 0;
  const rankB = b ? BORDER_WEIGHT_RANK[b.style] ?? 3 : 0;
  if (rankA === 0 && rankB === 0) return null;
  return rankA >= rankB ? a : b;
}

function obtenerPropsLineaBorde(borderSide, scale) {
  if (!borderSide) return null;
  let baseWidth = 0.55;
  let dashArray = undefined;
  if (borderSide.style === 'medium' || borderSide.style === 'double') {
    baseWidth = 1.45;
  } else if (borderSide.style === 'thick') {
    baseWidth = 2.1;
  } else if (borderSide.style === 'dotted') {
    baseWidth = 0.55;
    dashArray = [0.85 * scale, 1.05 * scale];
  } else if (borderSide.style === 'dashed') {
    baseWidth = 0.65;
    dashArray = [2.2 * scale, 1.4 * scale];
  }
  return {
    thickness: Math.max(0.22, baseWidth * scale),
    color: rgb(...borderSide.color),
    dashArray,
    key: `${borderSide.style}:${borderSide.color.join(',')}`,
  };
}

/**
 * Envuelve texto enriquecido (múltiples runs con negrita/tamaño propio) en líneas
 * que caben dentro de maxWidthPt.
 */
function envolverRunsEnLineas(runs, maxWidthPt, getFont, fontScale = 1) {
  const tokens = [];
  for (const run of runs) {
    const parts = run.text.split(/(\s+)/);
    for (const p of parts) {
      if (!p) continue;
      tokens.push({
        text: p,
        isSpace: /^\s+$/.test(p),
        bold: run.bold,
        sz: run.sz * fontScale,
        color: run.color,
      });
    }
  }

  const lines = [];
  let currentLine = [];
  let currentWidth = 0;

  const pushCurrentLine = () => {
    while (currentLine.length > 0 && currentLine[currentLine.length - 1].isSpace) {
      const removed = currentLine.pop();
      currentWidth -= removed.width;
    }
    if (currentLine.length > 0) {
      lines.push({ segments: currentLine, width: currentWidth });
    }
    currentLine = [];
    currentWidth = 0;
  };

  for (const tok of tokens) {
    const font = getFont(tok.bold);
    const safeText = sanitizarTextoWinAnsi(tok.text, font);
    const w = font.widthOfTextAtSize(safeText, tok.sz);

    if (tok.isSpace) {
      if (currentLine.length === 0) continue;
      if (currentWidth + w > maxWidthPt) {
        pushCurrentLine();
        continue;
      }
      currentLine.push({ ...tok, text: safeText, font, width: w });
      currentWidth += w;
      continue;
    }

    if (currentLine.length > 0 && currentWidth + w > maxWidthPt) {
      pushCurrentLine();
    }

    currentLine.push({ ...tok, text: safeText, font, width: w });
    currentWidth += w;
  }

  pushCurrentLine();
  return lines;
}

/**
 * Convierte un libro Excel (.xlsx) basado en «PLANILLA DE JUEGO (BLANCO).xlsx»
 * directamente a un documento PDF vectorial en tamaño A4 apaisado (1 sola página),
 * respetando fielmente celdas, bordes, tipografías, textos rotados/apilados,
 * formas vectoriales (óvalos, líneas punteadas, cuadros S/R/A/B) y logotipo oficial.
 */
export async function convertirPlanillaXlsxAPdfBytes(xlsxBytes) {
  const zip = await JSZip.loadAsync(xlsxBytes);

  const workbookXml = await zip.file('xl/workbook.xml').async('string');
  const sheetXml = await zip.file('xl/worksheets/sheet1.xml').async('string');
  const stylesXml = await zip.file('xl/styles.xml').async('string');
  const sstFile = zip.file('xl/sharedStrings.xml');
  const sstXml = sstFile ? await sstFile.async('string') : '';

  const printArea = parsePrintArea(workbookXml);
  const { fonts, fills, borders, cellXfs } = parseStylesXml(stylesXml);
  const sharedStrings = sstXml ? parseSharedStringsXml(sstXml) : [];

  const formatPrTag = sheetXml.match(/<sheetFormatPr[^>]*\/>/)?.[0] ?? '';
  const defaultColWidth = Number(
    formatPrTag.match(/defaultColWidth="([^"]+)"/)?.[1] ?? 3.7109375
  );
  const defaultRowHeight = Number(
    formatPrTag.match(/defaultRowHeight="([^"]+)"/)?.[1] ?? 12.75
  );

  // 1. Geometría exacta de columnas
  const colSpecs = [...sheetXml.matchAll(/<col\s+([^>]+?)\/>/g)].map((m) => {
    const a = m[1];
    return {
      min: Number(a.match(/\bmin="(\d+)"/)?.[1] ?? 0),
      max: Number(a.match(/\bmax="(\d+)"/)?.[1] ?? 0),
      width: Number(a.match(/\bwidth="([^"]+)"/)?.[1] ?? defaultColWidth),
      style: Number(a.match(/\bstyle="(\d+)"/)?.[1] ?? 0),
      hidden: /\bhidden="(?:1|true)"/.test(a),
    };
  });

  const maxColNeeded = Math.max(printArea.maxCol, 80);
  const colWidths = new Array(maxColNeeded + 1).fill(0);
  const colDefaultStyle = new Array(maxColNeeded + 1).fill(0);
  const colX = new Array(maxColNeeded + 1).fill(0);

  for (let c = 1; c <= maxColNeeded; c += 1) {
    const spec = colSpecs.find((s) => c >= s.min && c <= s.max);
    colDefaultStyle[c] = spec?.style ?? 0;
    if (spec?.hidden || c < printArea.minCol) {
      colWidths[c] = 0;
    } else {
      colWidths[c] = excelColWidthToPt(spec ? spec.width : defaultColWidth);
    }
    colX[c] = colX[c - 1] + colWidths[c];
  }

  // 2. Geometría exacta de filas y grilla de celdas
  const maxRowNeeded = Math.max(printArea.maxRow, 82);
  const rowHeights = new Array(maxRowNeeded + 1).fill(defaultRowHeight);
  const rowHidden = new Array(maxRowNeeded + 1).fill(false);
  const rowDefaultStyle = new Array(maxRowNeeded + 1).fill(null);
  const cellsGrid = Array.from({ length: maxRowNeeded + 1 }, () => ({}));

  for (const rm of sheetXml.matchAll(/<row\s+r="(\d+)"([^>]*)>([\s\S]*?)<\/row>/g)) {
    const r = Number(rm[1]);
    if (r > maxRowNeeded) continue;
    const attrs = rm[2] ?? '';
    const inner = rm[3] ?? '';
    const hidden = /\bhidden="(?:1|true)"/.test(attrs);
    rowHidden[r] = hidden;
    const htAttr = attrs.match(/\bht="([^"]+)"/)?.[1];
    rowHeights[r] = hidden ? 0 : htAttr ? Number(htAttr) : defaultRowHeight;
    if (/\bcustomFormat="(?:1|true)"/.test(attrs)) {
      const rs = attrs.match(/\bs="(\d+)"/)?.[1];
      if (rs !== undefined) rowDefaultStyle[r] = Number(rs);
    }

    for (const cm of inner.matchAll(
      /<c\s+r="([A-Z]+\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g
    )) {
      const parsedRef = parseCellRef(cm[1]);
      if (!parsedRef || parsedRef.col > maxColNeeded) continue;
      const cAttrs = cm[2] ?? '';
      const cInner = cm[3] ?? '';
      const sAttr = cAttrs.match(/\bs="(\d+)"/)?.[1];
      const tAttr = cAttrs.match(/\bt="([^"]+)"/)?.[1] ?? 'n';
      const vMatch = cInner.match(/<v>([\s\S]*?)<\/v>/);

      let runs = [];
      if (vMatch) {
        if (tAttr === 's') {
          runs = sharedStrings[Number(vMatch[1])] ?? [];
        } else {
          const txt = decodificarEntidadesXml(vMatch[1]);
          if (txt !== '') {
            runs = [{ text: txt, sz: null, bold: null, color: null }];
          }
        }
      }

      cellsGrid[r][parsedRef.col] = {
        sIdx:
          sAttr !== undefined
            ? Number(sAttr)
            : (rowDefaultStyle[r] ?? colDefaultStyle[parsedRef.col] ?? 0),
        type: tAttr,
        runs,
        hasText: runs.some((run) => run.text.length > 0),
      };
    }
  }

  const rowY = new Array(maxRowNeeded + 1).fill(0);
  for (let r = 1; r <= maxRowNeeded; r += 1) {
    const h = r < printArea.minRow ? 0 : rowHeights[r];
    rowY[r] = rowY[r - 1] + h;
  }

  // 3. Celdas combinadas (<mergeCells>)
  const mergeMaster = Array.from({ length: maxRowNeeded + 1 }, () => ({}));
  for (const mm of sheetXml.matchAll(/<mergeCell\s+ref="([A-Z]+\d+):([A-Z]+\d+)"\s*\/>/g)) {
    const a = parseCellRef(mm[1]);
    const b = parseCellRef(mm[2]);
    if (!a || !b) continue;
    const info = {
      r1: Math.min(a.row, b.row),
      c1: Math.min(a.col, b.col),
      r2: Math.max(a.row, b.row),
      c2: Math.max(a.col, b.col),
    };
    for (let r = info.r1; r <= Math.min(info.r2, maxRowNeeded); r += 1) {
      for (let c = info.c1; c <= Math.min(info.c2, maxColNeeded); c += 1) {
        mergeMaster[r][c] = info;
      }
    }
  }

  const totalSheetW = colX[printArea.maxCol] - colX[printArea.minCol - 1];
  const totalSheetH = rowY[printArea.maxRow] - rowY[printArea.minRow - 1];

  // 4. Crear documento PDF A4 apaisado y calcular escala uniforme sin recortes
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle('Planilla Oficial de Juego - Newcom');
  pdfDoc.setCreator('Planillas Newcom');

  const page = pdfDoc.addPage([A4_LANDSCAPE_WIDTH, A4_LANDSCAPE_HEIGHT]);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const getFont = (isBold) => (isBold ? fontBold : fontRegular);

  const availW = A4_LANDSCAPE_WIDTH - PAGE_MARGIN_X * 2;
  const availH = A4_LANDSCAPE_HEIGHT - PAGE_MARGIN_Y * 2;
  const scale = Math.min(availW / totalSheetW, availH / totalSheetH);

  const offsetX = (A4_LANDSCAPE_WIDTH - totalSheetW * scale) / 2;
  const offsetYTop = (A4_LANDSCAPE_HEIGHT - totalSheetH * scale) / 2;

  const toPdfX = (sheetXPt) => offsetX + sheetXPt * scale;
  const toPdfY = (sheetYPt) => A4_LANDSCAPE_HEIGHT - offsetYTop - sheetYPt * scale;

  const getCellStyleIdx = (r, c) =>
    cellsGrid[r]?.[c]?.sIdx ?? rowDefaultStyle[r] ?? colDefaultStyle[c] ?? 0;

  // 5. Fondos de celdas (si existiera algún relleno sólido no blanco)
  for (let r = printArea.minRow; r <= printArea.maxRow; r += 1) {
    if (rowHidden[r] || rowHeights[r] <= 0) continue;
    for (let c = printArea.minCol; c <= printArea.maxCol; c += 1) {
      if (colWidths[c] <= 0) continue;
      const m = mergeMaster[r][c];
      if (m && (m.r1 !== r || m.c1 !== c)) continue;
      const xf = cellXfs[getCellStyleIdx(r, c)];
      const fill = fills[xf?.fillId ?? 0];
      if (!fill?.solid || !fill.color) continue;

      const c2 = m ? Math.min(m.c2, printArea.maxCol) : c;
      const r2 = m ? Math.min(m.r2, printArea.maxRow) : r;
      const x1 = toPdfX(colX[c - 1]);
      const x2 = toPdfX(colX[c2]);
      const yTop = toPdfY(rowY[r - 1]);
      const yBot = toPdfY(rowY[r2]);
      page.drawRectangle({
        x: x1,
        y: yBot,
        width: x2 - x1,
        height: yTop - yBot,
        color: rgb(...fill.color),
      });
    }
  }

  // 6. Bordes horizontales y verticales deduplicados y fusionados en trazos continuos
  const visibleRows = [];
  for (let r = printArea.minRow; r <= printArea.maxRow; r += 1) {
    if (!rowHidden[r] && rowHeights[r] > 0) visibleRows.push(r);
  }
  const visibleCols = [];
  for (let c = printArea.minCol; c <= printArea.maxCol; c += 1) {
    if (colWidths[c] > 0) visibleCols.push(c);
  }

  const sameMerge = (rA, cA, rB, cB) => {
    const mA = mergeMaster[rA]?.[cA];
    const mB = mergeMaster[rB]?.[cB];
    return Boolean(
      mA && mB && mA.r1 === mB.r1 && mA.c1 === mB.c1 && mA.r2 === mB.r2 && mA.c2 === mB.c2
    );
  };

  // Bordes horizontales en cada costura entre filas visibles
  for (let i = 0; i <= visibleRows.length; i += 1) {
    const rAbove = i > 0 ? visibleRows[i - 1] : null;
    const rBelow = i < visibleRows.length ? visibleRows[i] : null;
    const seamSheetY = rBelow ? rowY[rBelow - 1] : rowY[rAbove];
    const pdfY = toPdfY(seamSheetY);

    let runStartX = null;
    let runEndX = null;
    let runProps = null;

    const flushRun = () => {
      if (runProps && runStartX !== null && runEndX !== null) {
        page.drawLine({
          start: { x: runStartX, y: pdfY },
          end: { x: runEndX, y: pdfY },
          thickness: runProps.thickness,
          color: runProps.color,
          dashArray: runProps.dashArray,
        });
      }
      runStartX = null;
      runEndX = null;
      runProps = null;
    };

    for (const c of visibleCols) {
      if (rAbove && rBelow && sameMerge(rAbove, c, rBelow, c)) {
        flushRun();
        continue;
      }
      const bAbove = rAbove
        ? borders[cellXfs[getCellStyleIdx(rAbove, c)]?.borderId ?? 0]?.bottom
        : null;
      const bBelow = rBelow
        ? borders[cellXfs[getCellStyleIdx(rBelow, c)]?.borderId ?? 0]?.top
        : null;
      const winner = elegirBordeMasFuerte(bAbove, bBelow);
      const props = obtenerPropsLineaBorde(winner, scale);

      if (!props) {
        flushRun();
        continue;
      }

      const x1 = toPdfX(colX[c - 1]);
      const x2 = toPdfX(colX[c]);
      if (runProps && runProps.key === props.key && Math.abs(runEndX - x1) < 0.05) {
        runEndX = x2;
      } else {
        flushRun();
        runStartX = x1;
        runEndX = x2;
        runProps = props;
      }
    }
    flushRun();
  }

  // Bordes verticales en cada costura entre columnas visibles
  for (let j = 0; j <= visibleCols.length; j += 1) {
    const cLeft = j > 0 ? visibleCols[j - 1] : null;
    const cRight = j < visibleCols.length ? visibleCols[j] : null;
    const seamSheetX = cRight ? colX[cRight - 1] : colX[cLeft];
    const pdfX = toPdfX(seamSheetX);

    let runStartY = null;
    let runEndY = null;
    let runProps = null;

    const flushRun = () => {
      if (runProps && runStartY !== null && runEndY !== null) {
        page.drawLine({
          start: { x: pdfX, y: runStartY },
          end: { x: pdfX, y: runEndY },
          thickness: runProps.thickness,
          color: runProps.color,
          dashArray: runProps.dashArray,
        });
      }
      runStartY = null;
      runEndY = null;
      runProps = null;
    };

    for (const r of visibleRows) {
      if (cLeft && cRight && sameMerge(r, cLeft, r, cRight)) {
        flushRun();
        continue;
      }
      const bLeft = cLeft
        ? borders[cellXfs[getCellStyleIdx(r, cLeft)]?.borderId ?? 0]?.right
        : null;
      const bRight = cRight
        ? borders[cellXfs[getCellStyleIdx(r, cRight)]?.borderId ?? 0]?.left
        : null;
      const winner = elegirBordeMasFuerte(bLeft, bRight);
      const props = obtenerPropsLineaBorde(winner, scale);

      if (!props) {
        flushRun();
        continue;
      }

      const yTop = toPdfY(rowY[r - 1]);
      const yBot = toPdfY(rowY[r]);
      if (runProps && runProps.key === props.key && Math.abs(runEndY - yTop) < 0.05) {
        runEndY = yBot;
      } else {
        flushRun();
        runStartY = yTop;
        runEndY = yBot;
        runProps = props;
      }
    }
    flushRun();
  }

  // 7. Renderizado de texto de todas las celdas (incluyendo texto enriquecido, rotado y apilado)
  const isCellOccupied = (r, c) => Boolean(cellsGrid[r]?.[c]?.hasText);

  for (const r of visibleRows) {
    for (const c of visibleCols) {
      const m = mergeMaster[r][c];
      if (m && (m.r1 !== r || m.c1 !== c)) continue;

      const cell = cellsGrid[r]?.[c];
      if (!cell || !cell.hasText) continue;

      const xf = cellXfs[cell.sIdx] ?? cellXfs[0];
      const baseFontInfo = fonts[xf?.fontId ?? 0] ?? {
        sz: 10,
        bold: false,
        underline: false,
        color: [0, 0, 0],
      };

      // Resolver propiedades efectivas de cada run
      const resolvedRuns = cell.runs
        .map((run) => ({
          text: run.text,
          sz: (run.sz ?? baseFontInfo.sz) * scale,
          bold: run.bold !== null ? run.bold : baseFontInfo.bold,
          underline: baseFontInfo.underline,
          color: run.color ?? baseFontInfo.color,
        }))
        .filter((run) => !esColorBlanco(run.color));

      if (resolvedRuns.length === 0) continue;

      const c1 = c;
      const c2 = m ? Math.min(m.c2, printArea.maxCol) : c;
      const r1 = r;
      // En el recuadro EQUIPOS, algunas filas de dorsal derecho (BW33, BW35, BW43, BW45, BW49, BW51)
      // ocupan visualmente 2 filas sin borde intermedio igual que BW27:BW28.
      const esDorsalDerechoDosFilas =
        !m &&
        c === 75 &&
        r >= 27 &&
        r <= 53 &&
        r % 2 === 1 &&
        !isCellOccupied(r + 1, c);
      const r2 = m
        ? Math.min(m.r2, printArea.maxRow)
        : esDorsalDerechoDosFilas
          ? Math.min(r + 1, printArea.maxRow)
          : r;

      let boxX1 = toPdfX(colX[c1 - 1]);
      let boxX2 = toPdfX(colX[c2]);
      const boxYTop = toPdfY(rowY[r1 - 1]);
      const boxYBot = toPdfY(rowY[r2]);
      const boxH = boxYTop - boxYBot;

      const hAlign = esDorsalDerechoDosFilas
        ? 'center'
        : (xf.horizontal ?? (cell.type === 'n' ? 'right' : 'left'));
      const vAlign = xf.vertical ?? 'bottom';

      // En Excel las celdas no combinadas sin wrapText desbordan hacia celdas vecinas vacías
      if (!m && !xf.wrapText && xf.textRotation === 0) {
        if (hAlign === 'left') {
          let scan = c2 + 1;
          while (
            scan <= printArea.maxCol &&
            !mergeMaster[r][scan] &&
            !isCellOccupied(r, scan)
          ) {
            boxX2 = toPdfX(colX[scan]);
            scan += 1;
          }
        } else if (hAlign === 'right') {
          let scan = c1 - 1;
          while (
            scan >= printArea.minCol &&
            !mergeMaster[r][scan] &&
            !isCellOccupied(r, scan)
          ) {
            boxX1 = toPdfX(colX[scan - 1]);
            scan -= 1;
          }
        } else if (hAlign === 'center') {
          let leftFree = 0;
          let rightFree = 0;
          let scanL = c1 - 1;
          while (
            scanL >= printArea.minCol &&
            !mergeMaster[r][scanL] &&
            !isCellOccupied(r, scanL)
          ) {
            leftFree += toPdfX(colX[scanL]) - toPdfX(colX[scanL - 1]);
            scanL -= 1;
          }
          let scanR = c2 + 1;
          while (
            scanR <= printArea.maxCol &&
            !mergeMaster[r][scanR] &&
            !isCellOccupied(r, scanR)
          ) {
            rightFree += toPdfX(colX[scanR]) - toPdfX(colX[scanR - 1]);
            scanR += 1;
          }
          const sym = Math.min(leftFree, rightFree);
          boxX1 -= sym;
          boxX2 += sym;
        }
      }

      const boxW = boxX2 - boxX1;
      if (boxW <= 0 || boxH <= 0) continue;

      // Caso A: textRotation === 90 (texto vertical girado 90° antihorario, ej. "FORMACIÓN DEL EQUIPO")
      if (xf.textRotation === 90) {
        const plain = resolvedRuns.map((x) => x.text).join('').trim();
        if (!plain) continue;
        const font = getFont(resolvedRuns[0].bold);
        const safeText = sanitizarTextoWinAnsi(plain, font);
        let fontSize = resolvedRuns[0].sz;
        const textLen = font.widthOfTextAtSize(safeText, fontSize);
        if (textLen > boxH - 2 * scale && textLen > 0) {
          fontSize *= (boxH - 2 * scale) / textLen;
        }
        const finalLen = font.widthOfTextAtSize(safeText, fontSize);
        const xBase = boxX1 + boxW / 2 + fontSize * 0.34;
        const yBase = boxYBot + (boxH - finalLen) / 2;
        page.drawText(safeText, {
          x: xBase,
          y: yBase,
          size: fontSize,
          font,
          color: rgb(...resolvedRuns[0].color),
          rotate: degrees(90),
        });
        continue;
      }

      // Caso B: textRotation === 255 (texto apilado letra por letra verticalmente, ej. "SET 1", "SET 2", "SET 3", "AB")
      if (xf.textRotation === 255) {
        const plain = resolvedRuns.map((x) => x.text).join('').trim();
        if (!plain) continue;
        const chars = [...plain];
        const font = getFont(resolvedRuns[0].bold);
        let fontSize = resolvedRuns[0].sz;
        let stepY = fontSize * 1.12;
        const totalStackH = chars.length * stepY;
        if (totalStackH > boxH - 1.5 * scale && totalStackH > 0) {
          const factor = (boxH - 1.5 * scale) / totalStackH;
          fontSize *= factor;
          stepY *= factor;
        }
        const blockH = chars.length * stepY;
        let startTopY =
          vAlign === 'top'
            ? boxYTop - 1 * scale
            : vAlign === 'bottom'
              ? boxYBot + blockH
              : boxYBot + (boxH + blockH) / 2;

        chars.forEach((ch, idx) => {
          const safeCh = sanitizarTextoWinAnsi(ch, font);
          if (!safeCh.trim()) return;
          const cw = font.widthOfTextAtSize(safeCh, fontSize);
          const cx = boxX1 + (boxW - cw) / 2;
          const cy = startTopY - (idx + 0.82) * stepY;
          page.drawText(safeCh, {
            x: cx,
            y: cy,
            size: fontSize,
            font,
            color: rgb(...resolvedRuns[0].color),
          });
        });
        continue;
      }

      // Caso C: Texto con ajuste de línea (wrapText="1")
      const padX = 1.4 * scale;
      const padY = 1.1 * scale;
      if (xf.wrapText) {
        const maxLineW = Math.max(4, boxW - padX * 2);
        let fontScale = 1;
        let lines = envolverRunsEnLineas(resolvedRuns, maxLineW, getFont, fontScale);
        const baseSz = resolvedRuns[0].sz;
        let lineH = baseSz * 1.16;

        if (lines.length * lineH > boxH - padY && lines.length > 0) {
          fontScale = Math.max(0.68, (boxH - padY) / (lines.length * lineH));
          lines = envolverRunsEnLineas(resolvedRuns, maxLineW, getFont, fontScale);
          lineH = baseSz * fontScale * 1.14;
        }

        const totalBlockH = lines.length * lineH;
        let firstBaselineY;
        if (vAlign === 'top') {
          firstBaselineY = boxYTop - padY - baseSz * fontScale * 0.82;
        } else if (vAlign === 'bottom') {
          firstBaselineY =
            boxYBot + padY + (lines.length - 1) * lineH + baseSz * fontScale * 0.16;
        } else {
          const topOfBlock = boxYBot + (boxH + totalBlockH) / 2;
          firstBaselineY = topOfBlock - baseSz * fontScale * 0.82;
        }

        lines.forEach((line, lineIdx) => {
          const baselineY = firstBaselineY - lineIdx * lineH;
          let curX;
          if (hAlign === 'center') {
            curX = boxX1 + (boxW - line.width) / 2;
          } else if (hAlign === 'right') {
            curX = boxX2 - padX - line.width;
          } else {
            curX = boxX1 + padX;
          }

          for (const seg of line.segments) {
            page.drawText(seg.text, {
              x: curX,
              y: baselineY,
              size: seg.sz,
              font: seg.font,
              color: rgb(...seg.color),
            });
            curX += seg.width;
          }
        });
        continue;
      }

      // Caso D: Texto en una sola línea (simple o multi-run como "RAMA  FEMENINO"), con auto-ajuste si excede la celda
      const preparedSegs = resolvedRuns.map((run) => {
        const font = getFont(run.bold);
        const safeText = sanitizarTextoWinAnsi(run.text, font);
        const width = font.widthOfTextAtSize(safeText, run.sz);
        return { ...run, text: safeText, font, width };
      });

      let totalWidth = preparedSegs.reduce((acc, s) => acc + s.width, 0);
      const maxAvailW = Math.max(4, boxW - padX * 2);
      let fitFactor = 1;
      if (m && totalWidth > maxAvailW && totalWidth > 0) {
        fitFactor = Math.max(0.22, maxAvailW / totalWidth);
        totalWidth *= fitFactor;
      }

      const maxSz = Math.max(...preparedSegs.map((s) => s.sz * fitFactor));
      let baselineY;
      if (vAlign === 'top') {
        baselineY = boxYTop - padY - maxSz * 0.82;
      } else if (vAlign === 'bottom') {
        baselineY = boxYBot + padY + maxSz * 0.14;
      } else {
        baselineY = boxYBot + (boxH - maxSz * 0.72) / 2;
      }

      let curX;
      if (hAlign === 'center') {
        curX = boxX1 + (boxW - totalWidth) / 2;
        // Si una celda no combinada tiene borde izquierdo propio y espacios iniciales de desplazamiento
        // (ej. N56 "                APROBACIÓN"), evitar que la primera letra invada el borde izquierdo.
        if (!m) {
          const cellLeftBorder = borders[xf?.borderId ?? 0]?.left;
          if (cellLeftBorder) {
            const fullPlain = preparedSegs.map((s) => s.text).join('');
            const leadMatch = /^(\s+)/.exec(fullPlain);
            const leadW = leadMatch
              ? preparedSegs[0].font.widthOfTextAtSize(
                  leadMatch[1],
                  preparedSegs[0].sz * fitFactor
                )
              : 0;
            const cellOriginX = toPdfX(colX[c1 - 1]) + padX * 1.5;
            if (curX + leadW < cellOriginX) {
              curX = cellOriginX - leadW;
            }
          }
        }
      } else if (hAlign === 'right') {
        curX = boxX2 - padX - totalWidth;
      } else {
        curX = boxX1 + padX;
      }

      for (const seg of preparedSegs) {
        const sz = seg.sz * fitFactor;
        const w = seg.width * fitFactor;
        page.drawText(seg.text, {
          x: curX,
          y: baselineY,
          size: sz,
          font: seg.font,
          color: rgb(...seg.color),
        });
        if (seg.underline && w > 0) {
          page.drawLine({
            start: { x: curX, y: baselineY - sz * 0.12 },
            end: { x: curX + w, y: baselineY - sz * 0.12 },
            thickness: Math.max(0.35, sz * 0.07),
            color: rgb(...seg.color),
          });
        }
        curX += w;
      }
    }
  }

  // 8. Dibujos vectoriales e imágenes incrustadas (xl/drawings/drawing1.xml + xl/media/image1.png)
  const drawingFile = zip.file('xl/drawings/drawing1.xml');
  if (drawingFile) {
    const drawingXml = await drawingFile.async('string');
    const relsFile = zip.file('xl/drawings/_rels/drawing1.xml.rels');
    const relsXml = relsFile ? await relsFile.async('string') : '';

    const imageByRelId = new Map();
    for (const rm of relsXml.matchAll(
      /<Relationship\b[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"[^>]*\/>/g
    )) {
      const rId = rm[1];
      const target = rm[2].replace(/^\.\.\//, 'xl/');
      const imgEntry = zip.file(target);
      if (imgEntry) {
        const imgBytes = await imgEntry.async('uint8array');
        try {
          const embedded = target.toLowerCase().endsWith('.png')
            ? await pdfDoc.embedPng(imgBytes)
            : await pdfDoc.embedJpg(imgBytes);
          imageByRelId.set(rId, embedded);
        } catch {
          // Ignorar si un recurso de imagen auxiliar no es PNG/JPG estándar
        }
      }
    }

    const resolveAnchorPoint = (anchorBlockXml) => {
      const col0 = Number(anchorBlockXml.match(/<xdr:col>(\d+)<\/xdr:col>/)?.[1] ?? 0);
      const colOff = Number(
        anchorBlockXml.match(/<xdr:colOff>(-?\d+)<\/xdr:colOff>/)?.[1] ?? 0
      );
      const row0 = Number(anchorBlockXml.match(/<xdr:row>(\d+)<\/xdr:row>/)?.[1] ?? 0);
      const rowOff = Number(
        anchorBlockXml.match(/<xdr:rowOff>(-?\d+)<\/xdr:rowOff>/)?.[1] ?? 0
      );

      const safeCol = Math.min(Math.max(0, col0), maxColNeeded);
      const safeRow = Math.min(Math.max(0, row0), maxRowNeeded);
      const effColOff =
        safeCol + 1 <= maxColNeeded && colWidths[safeCol + 1] === 0 ? 0 : colOff / EMU_PER_PT;
      const effRowOff =
        safeRow + 1 <= maxRowNeeded && rowHidden[safeRow + 1] ? 0 : rowOff / EMU_PER_PT;

      return {
        col1Based: col0 + 1,
        row1Based: row0 + 1,
        sheetX: colX[safeCol] + effColOff,
        sheetY: rowY[safeRow] + effRowOff,
      };
    };

    for (const am of drawingXml.matchAll(
      /<xdr:twoCellAnchor[^>]*>([\s\S]*?)<\/xdr:twoCellAnchor>/g
    )) {
      const anchorXml = am[1];
      const fromXml = anchorXml.match(/<xdr:from>([\s\S]*?)<\/xdr:from>/)?.[1];
      const toXml = anchorXml.match(/<xdr:to>([\s\S]*?)<\/xdr:to>/)?.[1];
      if (!fromXml || !toXml) continue;

      const pFrom = resolveAnchorPoint(fromXml);
      const pTo = resolveAnchorPoint(toXml);

      // Excluir objetos fuera del área de impresión ($A$1:$BX$66)
      if (
        pFrom.row1Based > printArea.maxRow ||
        pFrom.col1Based > printArea.maxCol
      ) {
        continue;
      }

      const x1 = toPdfX(pFrom.sheetX);
      const x2 = toPdfX(pTo.sheetX);
      const yTop = toPdfY(pFrom.sheetY);
      const yBot = toPdfY(pTo.sheetY);
      const w = x2 - x1;
      const h = yTop - yBot;

      // 8.a Imagen incrustada (<xdr:pic>)
      if (anchorXml.includes('<xdr:pic>')) {
        const rId = anchorXml.match(/r:embed="([^"]+)"/)?.[1];
        const embeddedImg = rId ? imageByRelId.get(rId) : null;
        if (embeddedImg && w > 0.5 && h > 0.5) {
          page.drawImage(embeddedImg, {
            x: x1,
            y: yBot,
            width: w,
            height: h,
          });
        }
        continue;
      }

      const spPrXml = anchorXml.match(/<xdr:spPr[^>]*>([\s\S]*?)<\/xdr:spPr>/)?.[1] ?? '';
      const spPrSinExt = spPrXml.replace(/<a:extLst>[\s\S]*?<\/a:extLst>/g, '');
      const lnXml = spPrSinExt.match(/<a:ln\b[^>]*?(?:\/>|>[\s\S]*?<\/a:ln>)/)?.[0] ?? '';
      const spPrSinLn = spPrSinExt.replace(/<a:ln\b[^>]*?(?:\/>|>[\s\S]*?<\/a:ln>)/g, '');

      const geom = spPrSinExt.match(/<a:prstGeom\s+prst="([^"]+)"/)?.[1] ?? 'rect';

      const shapeHasNoFill = spPrSinLn.includes('<a:noFill/>');
      const shapeSolidHex = !shapeHasNoFill
        ? spPrSinLn.match(/<a:srgbClr\s+val="([0-9A-Fa-f]{6})"/)?.[1]
        : null;
      const shapeFillColor = shapeSolidHex
        ? rgb(
            parseInt(shapeSolidHex.slice(0, 2), 16) / 255,
            parseInt(shapeSolidHex.slice(2, 4), 16) / 255,
            parseInt(shapeSolidHex.slice(4, 6), 16) / 255
          )
        : undefined;

      const lnHasNoFill = lnXml.includes('<a:noFill/>');
      const isConnector = anchorXml.includes('<xdr:cxnSp');
      const hasStroke = !lnHasNoFill && (Boolean(lnXml) || isConnector);
      const lnWidthEmu = Number(lnXml.match(/\bw="(\d+)"/)?.[1] ?? 9525);
      const strokeWidth = Math.max(0.3, (lnWidthEmu / EMU_PER_PT) * scale);
      const lnHex = lnXml.match(/<a:srgbClr\s+val="([0-9A-Fa-f]{6})"/)?.[1] ?? '000000';
      const strokeColor = rgb(
        parseInt(lnHex.slice(0, 2), 16) / 255,
        parseInt(lnHex.slice(2, 4), 16) / 255,
        parseInt(lnHex.slice(4, 6), 16) / 255
      );
      const isDottedLine = /prstDash\s+val="(?:sysDot|dot|sysDash)"/.test(lnXml);

      // 8.b Líneas y conectores (prst="line")
      if (geom === 'line') {
        if (hasStroke && (Math.abs(w) > 0.2 || Math.abs(h) > 0.2)) {
          page.drawLine({
            start: { x: x1, y: yTop },
            end: { x: x2, y: yBot },
            thickness: strokeWidth,
            color: strokeColor,
            dashArray: isDottedLine ? [0.9 * scale, 1.4 * scale] : undefined,
          });
        }
        continue;
      }

      // 8.c Óvalos / elipses (prst="ellipse")
      if (geom === 'ellipse' && w > 0.3 && h > 0.3) {
        page.drawEllipse({
          x: x1 + w / 2,
          y: yBot + h / 2,
          xScale: w / 2,
          yScale: h / 2,
          color: shapeFillColor,
          borderColor: hasStroke ? strokeColor : undefined,
          borderWidth: hasStroke ? strokeWidth : 0,
        });
      } else if (geom === 'rect' && (shapeFillColor || hasStroke) && w > 0.3 && h > 0.3) {
        page.drawRectangle({
          x: x1,
          y: yBot,
          width: w,
          height: h,
          color: shapeFillColor,
          borderColor: hasStroke ? strokeColor : undefined,
          borderWidth: hasStroke ? strokeWidth : 0,
        });
      }

      // 8.d Cuadros de texto en formas (<xdr:txBody>)
      const txBodyXml = anchorXml.match(/<xdr:txBody>([\s\S]*?)<\/xdr:txBody>/)?.[1];
      if (txBodyXml && w > 0.5 && h > 0.5) {
        const bodyPr = txBodyXml.match(/<a:bodyPr[^>]*\/>/)?.[0] ?? '';
        const vAnchor = bodyPr.match(/\banchor="([^"]+)"/)?.[1] ?? 't';
        const wrapSquare = /\bwrap="square"/.test(bodyPr);
        const lIns =
          (Number(bodyPr.match(/\blIns="(\d+)"/)?.[1] ?? 0) / EMU_PER_PT) * scale;
        const rIns =
          (Number(bodyPr.match(/\brIns="(\d+)"/)?.[1] ?? 0) / EMU_PER_PT) * scale;
        const tIns =
          (Number(bodyPr.match(/\btIns="(\d+)"/)?.[1] ?? 0) / EMU_PER_PT) * scale;

        const effInsL = Math.min(lIns, w * 0.12);
        const effInsR = Math.min(rIns, w * 0.12);
        const maxParaW = Math.max(3, w - effInsL - effInsR);

        const rawParagraphs = [];
        for (const pm of txBodyXml.matchAll(/<a:p>([\s\S]*?)<\/a:p>/g)) {
          const pInner = pm[1];
          const pPr = pInner.match(/<a:pPr[^>]*?(?:\/>|>[\s\S]*?<\/a:pPr>)/)?.[0] ?? '';
          const algn = pPr.match(/\balgn="([^"]+)"/)?.[1] ?? 'l';
          const defSz = Number(pPr.match(/<a:defRPr[^>]*\bsz="(\d+)"/)?.[1] ?? 1000) / 100;

          const pRuns = [];
          for (const rm of pInner.matchAll(/<a:r>([\s\S]*?)<\/a:r>/g)) {
            const rInner = rm[1];
            const rPr = rInner.match(/<a:rPr[^>]*?(?:\/>|>[\s\S]*?<\/a:rPr>)/)?.[0] ?? '';
            const tRaw = rInner.match(/<a:t>([\s\S]*?)<\/a:t>/)?.[1] ?? '';
            const txt = decodificarEntidadesXml(tRaw);
            if (!txt) continue;
            const szPt = (Number(rPr.match(/\bsz="(\d+)"/)?.[1] ?? defSz * 100) / 100) * scale;
            const isBold = /\bb="(?:1|true)"/.test(rPr);
            pRuns.push({ text: txt, sz: szPt, bold: isBold, color: [0, 0, 0] });
          }

          const hasVisibleChars = pRuns.some((r) => r.text.trim().length > 0);
          if (!hasVisibleChars) {
            rawParagraphs.push({ empty: true, algn, sz: defSz * scale, lines: [] });
            continue;
          }

          if (wrapSquare) {
            const wrapped = envolverRunsEnLineas(pRuns, maxParaW, getFont, 1);
            const maxSz = Math.max(...pRuns.map((r) => r.sz));
            rawParagraphs.push({ empty: false, algn, sz: maxSz, lines: wrapped });
          } else {
            const segs = pRuns.map((r) => {
              const font = getFont(r.bold);
              const safeText = sanitizarTextoWinAnsi(r.text, font);
              return {
                ...r,
                text: safeText,
                font,
                width: font.widthOfTextAtSize(safeText, r.sz),
              };
            });
            const lineW = segs.reduce((acc, s) => acc + s.width, 0);
            const maxSz = Math.max(...segs.map((s) => s.sz));
            rawParagraphs.push({
              empty: false,
              algn,
              sz: maxSz,
              lines: [{ segments: segs, width: lineW }],
            });
          }
        }

        // Descartar párrafos vacíos finales (trailing <a:endParaRPr/> de Excel)
        while (rawParagraphs.length > 0 && rawParagraphs[rawParagraphs.length - 1].empty) {
          rawParagraphs.pop();
        }
        // Si está centrado verticalmente, descartar también párrafos vacíos iniciales
        if (vAnchor === 'ctr') {
          while (rawParagraphs.length > 0 && rawParagraphs[0].empty) {
            rawParagraphs.shift();
          }
        }

        const renderLines = [];
        for (const para of rawParagraphs) {
          if (para.empty) {
            renderLines.push({ empty: true, algn: para.algn, sz: para.sz, segments: [], width: 0 });
          } else {
            for (const ln of para.lines) {
              renderLines.push({
                empty: false,
                algn: para.algn,
                sz: para.sz,
                segments: ln.segments,
                width: ln.width,
              });
            }
          }
        }

        if (renderLines.length > 0) {
          const baseSz = renderLines.find((l) => !l.empty)?.sz ?? renderLines[0].sz;
          const lineStep = baseSz * 1.12;
          const totalH = renderLines.length * lineStep;
          let startBaselineY;
          if (vAnchor === 'ctr') {
            startBaselineY =
              yBot +
              (h + (renderLines.length - 1) * lineStep - baseSz * 0.72) / 2;
          } else if (vAnchor === 'b') {
            startBaselineY = yBot + totalH - baseSz * 0.78;
          } else {
            startBaselineY = yTop - Math.min(tIns, h * 0.12) - baseSz * 0.82;
          }

          renderLines.forEach((ln, idx) => {
            if (ln.empty) return;
            const by = startBaselineY - idx * lineStep;
            let cx;
            if (ln.algn === 'ctr') {
              cx = x1 + (w - ln.width) / 2;
            } else if (ln.algn === 'r') {
              cx = x2 - effInsR - ln.width;
            } else {
              cx = x1 + effInsL;
            }
            for (const seg of ln.segments) {
              page.drawText(seg.text, {
                x: cx,
                y: by,
                size: seg.sz,
                font: seg.font,
                color: rgb(0, 0, 0),
              });
              cx += seg.width;
            }
          });
        }
      }
    }
  }

  return pdfDoc.save();
}
