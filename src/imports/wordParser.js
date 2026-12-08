import mammoth from 'mammoth';
import { parsearLineasTextoATabla } from '@/imports/tabularUtils';

function extraerTablasDeHtml(html) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html || '', 'text/html');
  const tables = Array.from(doc.querySelectorAll('table'));

  const resultTables = tables
    .map((table) => {
      const trs = Array.from(table.querySelectorAll('tr'));
      const rows = trs
        .map((tr) => {
          const cells = Array.from(tr.querySelectorAll('th, td'));
          const row = [];
          cells.forEach((cell) => {
            const text = String(cell.textContent ?? '')
              .replace(/\s+/g, ' ')
              .trim();
            const colspan = Math.max(1, Number(cell.getAttribute('colspan')) || 1);
            row.push(text);
            for (let k = 1; k < colspan; k += 1) {
              row.push('');
            }
          });
          return row;
        })
        .filter((row) => row.some((c) => c !== ''));

      if (rows.length === 0) return [];
      const maxCols = Math.max(...rows.map((r) => r.length), 1);
      return rows.map((r) => {
        const padded = [...r];
        while (padded.length < maxCols) padded.push('');
        return padded;
      });
    })
    .filter((rows) => rows.length > 0);

  const paragraphNodes = Array.from(doc.querySelectorAll('p, li, h1, h2, h3, h4'));
  const paragraphLines = paragraphNodes
    .filter((el) => !el.closest('table'))
    .map((el) => String(el.textContent ?? '').replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  return { resultTables, paragraphLines };
}

function extraerTextoDeRtfBasico(rtfText) {
  const cleaned = rtfText
    .replace(/\\par[d]?/g, '\n')
    .replace(/\\tab/g, '\t')
    .replace(/\\'([0-9a-fA-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\{\\[^{}]*\}/g, '')
    .replace(/\\[a-zA-Z]+-?\d*\s?/g, '')
    .replace(/[{}]/g, '');

  return cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

/**
 * Lee un documento Word (.docx, o .doc si contiene HTML/RTF/DOCX) y extrae sus tablas o líneas.
 */
export async function leerDocumentoWord(file) {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  // Firma ZIP ("PK\x03\x04"): .docx válido (aunque tenga extensión .doc)
  const isZipDocx =
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04;

  // Firma OLE2 binaria de Word 97-2003 (.doc clásico)
  const isLegacyOleDoc =
    bytes.length >= 4 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0;

  if (isLegacyOleDoc) {
    throw new Error(
      'El archivo está en formato Word antiguo (.doc binario). Ábralo en Word, LibreOffice o Google Docs y guárdelo como .docx o PDF para importarlo.'
    );
  }

  const sheets = {};
  const sheetNames = [];

  if (isZipDocx) {
    const [htmlResult, textResult] = await Promise.all([
      mammoth.convertToHtml({ arrayBuffer: buffer }),
      mammoth.extractRawText({ arrayBuffer: buffer }),
    ]);

    const { resultTables, paragraphLines } = extraerTablasDeHtml(htmlResult?.value ?? '');

    resultTables.forEach((rows, idx) => {
      const name = `Tabla ${idx + 1}`;
      sheets[name] = rows;
      sheetNames.push(name);
    });

    const rawLines = String(textResult?.value ?? '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const linesToParse = paragraphLines.length >= 2 ? paragraphLines : rawLines;
    if (linesToParse.length > 0) {
      const textRows = parsearLineasTextoATabla(linesToParse);
      if (textRows.length > 0) {
        const textSheetName =
          sheetNames.length === 0 ? 'Texto del documento' : 'Texto fuera de tablas';
        sheets[textSheetName] = textRows;
        sheetNames.push(textSheetName);
      }
    }
  } else {
    // Algunos sistemas exportan archivos .doc que en realidad son HTML o RTF
    const textDecoder = new TextDecoder('utf-8', { fatal: false });
    const text = textDecoder.decode(bytes);
    const trimmed = text.trimStart();

    if (/^\{\\rtf/i.test(trimmed)) {
      const lines = extraerTextoDeRtfBasico(text);
      const rows = parsearLineasTextoATabla(lines);
      if (rows.length > 0) {
        sheets['Documento RTF'] = rows;
        sheetNames.push('Documento RTF');
      }
    } else if (/<table|<html|<body/i.test(trimmed)) {
      const { resultTables, paragraphLines } = extraerTablasDeHtml(text);
      resultTables.forEach((rows, idx) => {
        const name = `Tabla ${idx + 1}`;
        sheets[name] = rows;
        sheetNames.push(name);
      });
      if (sheetNames.length === 0 && paragraphLines.length > 0) {
        sheets['Texto del documento'] = parsearLineasTextoATabla(paragraphLines);
        sheetNames.push('Texto del documento');
      }
    }
  }

  if (sheetNames.length === 0) {
    throw new Error(
      'No se encontraron tablas ni líneas legibles de jugadores en el documento Word (.docx).'
    );
  }

  return {
    kind: 'tabular',
    fileName: file.name,
    sheetNames,
    sheets,
  };
}
