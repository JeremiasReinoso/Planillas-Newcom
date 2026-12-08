import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

/**
 * Limpia texto para evitar errores de codificación WinAnsi en fuentes estándar de pdf-lib.
 */
function limpiarTextoPdf(valor) {
  return String(valor ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '')
    .trim();
}

function truncarTexto(texto, maxLen) {
  const limpio = limpiarTextoPdf(texto);
  if (!maxLen || limpio.length <= maxLen) return limpio;
  return `${limpio.slice(0, Math.max(1, maxLen - 1))}.`;
}

function obtenerOficialPorRol(cuerpoTecnico, rolCodigo) {
  const item = (cuerpoTecnico ?? []).find((c) => c.rol === rolCodigo);
  return item ? limpiarTextoPdf(item.apellidoNombre) : '';
}

function formatearJugadorParaPlanilla(jugador) {
  const tags = [];
  if (jugador.esCapitan) tags.push('C');
  if (jugador.esLibero) tags.push('L');
  const sufijo = tags.length > 0 ? ` (${tags.join('/')})` : '';
  return `${limpiarTextoPdf(jugador.apellidoNombre)}${sufijo}`;
}

/**
 * Genera el PDF de la planilla oficial en tamaño A4.
 * Si existe plantillaBytes, superpone los datos sin alterar diseño ni dimensiones originales.
 * Si no existe plantillaBytes, genera una planilla A4 fiel a docs/planilla-referencia.csv
 * dejando vacíos todos los casilleros que se completan durante el partido.
 */
export async function generarPlanillaPdf({
  torneo,
  partido,
  equipoA,
  equipoB,
  listaA,
  listaB,
  plantillaBytes = null,
  coordenadas,
}) {
  if (plantillaBytes) {
    return superponerSobrePlantillaOficial({
      torneo,
      partido,
      equipoA,
      equipoB,
      listaA,
      listaB,
      plantillaBytes,
      coordenadas,
    });
  }

  return generarPlanillaBaseA4({
    torneo,
    partido,
    equipoA,
    equipoB,
    listaA,
    listaB,
  });
}

async function superponerSobrePlantillaOficial({
  torneo,
  partido,
  equipoA,
  equipoB,
  listaA,
  listaB,
  plantillaBytes,
  coordenadas,
}) {
  const pdfDoc = await PDFDocument.load(plantillaBytes);
  const pages = pdfDoc.getPages();
  if (pages.length === 0) {
    throw new Error('La plantilla PDF oficial no contiene páginas.');
  }

  const page = pages[0];
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const colorTexto = rgb(0.06, 0.09, 0.16);

  const drawField = (coord, text, { bold = false, maxLen = 40 } = {}) => {
    const limpio = truncarTexto(text, maxLen);
    if (!limpio || !coord) return;
    page.drawText(limpio, {
      x: Number(coord.x ?? 0),
      y: Number(coord.y ?? 0),
      size: Number(coord.size ?? 8.5),
      font: bold ? fontBold : font,
      color: colorTexto,
    });
  };

  const enc = coordenadas?.encabezado ?? {};
  drawField(enc.torneo, torneo?.nombre ?? '', { bold: true, maxLen: 55 });
  drawField(enc.ciudad, partido?.ciudad || torneo?.localidad || '', { maxLen: 28 });
  drawField(enc.fecha, partido?.fecha ?? '', { maxLen: 16 });
  drawField(enc.hora, partido?.hora ?? '', { maxLen: 12 });
  drawField(enc.cancha, partido?.cancha ?? '', { maxLen: 14 });
  drawField(enc.zona, partido?.zona ?? '', { maxLen: 14 });
  drawField(enc.numeroPartido, partido?.numeroPartido ?? '', { bold: true, maxLen: 12 });
  drawField(enc.rama, partido?.rama ?? '', { maxLen: 16 });
  drawField(enc.categoria, partido?.categoria ?? '', { bold: true, maxLen: 16 });
  drawField(enc.equipoA, equipoA?.nombre ?? '', { bold: true, maxLen: 32 });
  drawField(enc.equipoB, equipoB?.nombre ?? '', { bold: true, maxLen: 32 });

  const dibujarBloqueEquipo = (bloqueCoord, equipo, lista) => {
    if (!bloqueCoord) return;
    drawField(bloqueCoord.titulo, equipo?.nombre ?? '', { bold: true, maxLen: 24 });

    const jugadores = (lista?.jugadores ?? []).slice(0, bloqueCoord.maxJugadores ?? 14);
    jugadores.forEach((j, idx) => {
      const y = Number(bloqueCoord.inicioY ?? 0) - idx * Number(bloqueCoord.pasoY ?? 13.5);
      const size = Number(bloqueCoord.size ?? 7.5);
      if (j.dorsal) {
        page.drawText(truncarTexto(j.dorsal, 4), {
          x: Number(bloqueCoord.dorsalX ?? 0),
          y,
          size,
          font: fontBold,
          color: colorTexto,
        });
      }
      page.drawText(truncarTexto(formatearJugadorParaPlanilla(j), 26), {
        x: Number(bloqueCoord.nombreX ?? 0),
        y,
        size,
        font,
        color: colorTexto,
      });
    });

    const staff = lista?.cuerpoTecnico ?? [];
    drawField(bloqueCoord.dt, obtenerOficialPorRol(staff, 'DT'), { maxLen: 24 });
    drawField(bloqueCoord.at, obtenerOficialPorRol(staff, 'AT'), { maxLen: 24 });
    drawField(bloqueCoord.pf, obtenerOficialPorRol(staff, 'PF'), { maxLen: 24 });
    drawField(bloqueCoord.m, obtenerOficialPorRol(staff, 'M'), { maxLen: 24 });
  };

  dibujarBloqueEquipo(coordenadas?.equipoA, equipoA, listaA);
  dibujarBloqueEquipo(coordenadas?.equipoB, equipoB, listaB);

  return pdfDoc.save();
}

/**
 * Genera una planilla A4 completa siguiendo la estructura de docs/planilla-referencia.csv
 * cuando todavía no se cargó el archivo PDF oficial externo.
 */
async function generarPlanillaBaseA4({ torneo, partido, equipoA, equipoB, listaA, listaB }) {
  const pdfDoc = await PDFDocument.create();
  // A4 vertical: 595.28 x 841.89 pt
  const page = pdfDoc.addPage([595.28, 841.89]);
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const ink = rgb(0.06, 0.09, 0.16);
  const muted = rgb(0.35, 0.42, 0.52);
  const line = rgb(0.2, 0.25, 0.33);
  const lightLine = rgb(0.75, 0.79, 0.84);
  const headerBg = rgb(0.93, 0.95, 0.97);

  const drawBox = (x, y, w, h, { fill = null, border = line, borderWidth = 0.7 } = {}) => {
    page.drawRectangle({
      x,
      y,
      width: w,
      height: h,
      color: fill ?? undefined,
      borderColor: border,
      borderWidth,
    });
  };

  const drawLabelValue = (x, y, label, value, valueOffset = 46, maxLen = 28) => {
    page.drawText(limpiarTextoPdf(label), { x, y, size: 7.5, font: fontBold, color: muted });
    if (value) {
      page.drawText(truncarTexto(value, maxLen), {
        x: x + valueOffset,
        y,
        size: 8.5,
        font: fontBold,
        color: ink,
      });
    }
  };

  // Marco exterior A4
  const margin = 24;
  const fullW = 595.28 - margin * 2;
  drawBox(margin, margin, fullW, 841.89 - margin * 2, { borderWidth: 1.1 });

  // Encabezado oficial
  drawBox(margin, 782, fullW, 36, { fill: headerBg });
  page.drawText('N E W C O M   ·   PLANILLA OFICIAL DE PARTIDO', {
    x: margin + 12,
    y: 801,
    size: 11,
    font: fontBold,
    color: ink,
  });
  page.drawText(
    truncarTexto(
      torneo ? `${torneo.nombre} (${torneo.temporada})` : 'Torneo sin especificar',
      65
    ),
    { x: margin + 12, y: 788, size: 8.5, font, color: muted }
  );

  // Datos generales del encuentro
  drawBox(margin, 720, fullW, 62);
  drawLabelValue(margin + 10, 766, 'CIUDAD:', partido?.ciudad || torneo?.localidad || '', 42, 26);
  drawLabelValue(margin + 215, 766, 'FECHA:', partido?.fecha ?? '', 38, 16);
  drawLabelValue(margin + 365, 766, 'HORA:', partido?.hora ?? '', 34, 12);

  drawLabelValue(margin + 10, 748, 'CANCHA:', partido?.cancha ?? '', 44, 14);
  drawLabelValue(margin + 145, 748, 'ZONA:', partido?.zona ?? '', 34, 14);
  drawLabelValue(margin + 265, 748, 'PARTIDO N°:', partido?.numeroPartido ?? '', 58, 12);
  drawLabelValue(margin + 385, 748, 'RAMA:', partido?.rama ?? '', 34, 14);

  drawLabelValue(margin + 10, 729, 'CATEGORÍA:', partido?.categoria ?? '', 56, 14);
  drawLabelValue(
    margin + 145,
    729,
    'EQUIPOS:',
    `${equipoA?.nombre ?? 'Equipo A'}  VS  ${equipoB?.nombre ?? 'Equipo B'}`,
    48,
    56
  );

  // Columna izquierda (sets, tanteadores vacíos, sanciones, resultado, aprobaciones)
  const leftX = margin;
  const leftW = 345;
  const rightX = margin + leftW;
  const rightW = fullW - leftW;

  const drawSetBlock = (yTop, title) => {
    const h = 114;
    drawBox(leftX, yTop - h, leftW, h);
    drawBox(leftX, yTop - 16, leftW, 16, { fill: headerBg });
    page.drawText(title, { x: leftX + 8, y: yTop - 11.5, size: 8, font: fontBold, color: ink });
    page.drawText('INICIO:  ____ : ____      FIN:  ____ : ____      PUNTOS:  ____  /  ____', {
      x: leftX + 74,
      y: yTop - 11.5,
      size: 7,
      font,
      color: muted,
    });

    // Dos sub-bloques A y B dentro del set (formación inicial y tanteador vacío)
    const halfW = leftW / 2;
    page.drawLine({
      start: { x: leftX + halfW, y: yTop - 16 },
      end: { x: leftX + halfW, y: yTop - h },
      thickness: 0.6,
      color: line,
    });

    [0, 1].forEach((side) => {
      const sx = leftX + side * halfW;
      const teamName = side === 0 ? equipoA?.nombre ?? 'Equipo A' : equipoB?.nombre ?? 'Equipo B';
      page.drawText(truncarTexto(`EQ: ${teamName}`, 26), {
        x: sx + 6,
        y: yTop - 27,
        size: 7,
        font: fontBold,
        color: ink,
      });
      page.drawText('I     II     III    IV     V     VI', {
        x: sx + 8,
        y: yTop - 40,
        size: 6.8,
        font: fontBold,
        color: muted,
      });
      // Casilleros vacíos de rotación y tanteador 1..18
      drawBox(sx + 6, yTop - 62, halfW - 12, 18, { border: lightLine });
      page.drawText('Tanteador:  1  2  3  4  5  6  7  8  9  10', {
        x: sx + 6,
        y: yTop - 75,
        size: 6.3,
        font,
        color: muted,
      });
      page.drawText('                   11 12 13 14 15 16 17 18', {
        x: sx + 6,
        y: yTop - 86,
        size: 6.3,
        font,
        color: muted,
      });
      page.drawText('T° 1: ____ : ____    T° 2: ____ : ____', {
        x: sx + 6,
        y: yTop - 103,
        size: 6.5,
        font,
        color: muted,
      });
    });
  };

  drawSetBlock(720, 'SET 1');
  drawSetBlock(606, 'SET 2');
  drawSetBlock(492, 'SET 3 (Decisivo)');

  // Bloque Sanciones y Observaciones (vacío para completar en partido)
  drawBox(leftX, 270, leftW, 108);
  drawBox(leftX, 362, leftW, 16, { fill: headerBg });
  page.drawText('SANCIONES Y OBSERVACIONES (Completar durante el partido)', {
    x: leftX + 8,
    y: 366.5,
    size: 7.5,
    font: fontBold,
    color: ink,
  });
  page.drawText('Am  |  C (Castigo)  |  E (Expuls.)  |  D (Desc.)  |  Eq  |  Set  |  Tanteador', {
    x: leftX + 8,
    y: 350,
    size: 6.8,
    font: fontBold,
    color: muted,
  });
  for (let r = 0; r < 4; r += 1) {
    const ry = 334 - r * 16;
    page.drawLine({
      start: { x: leftX + 6, y: ry },
      end: { x: leftX + leftW - 6, y: ry },
      thickness: 0.4,
      color: lightLine,
    });
  }

  // Bloque Resultado Final y Aprobación (vacío para completar en partido)
  drawBox(leftX, 152, leftW, 118);
  drawBox(leftX, 254, leftW, 16, { fill: headerBg });
  page.drawText('RESULTADO FINAL', { x: leftX + 8, y: 258.5, size: 7.5, font: fontBold, color: ink });
  page.drawText('SET 1 (____ min)     SET 2 (____ min)     SET 3 (____ min)', {
    x: leftX + 8,
    y: 238,
    size: 7,
    font,
    color: muted,
  });
  page.drawText('Puntos Eq A: ____   Puntos Eq B: ____   Ganador: ______________________', {
    x: leftX + 8,
    y: 218,
    size: 7.2,
    font,
    color: ink,
  });

  // Aprobación / Árbitros
  drawBox(leftX, margin, leftW, 128);
  drawBox(leftX, 136, leftW, 16, { fill: headerBg });
  page.drawText('APROBACIÓN Y AUTORIDADES DEL ENCUENTRO', {
    x: leftX + 8,
    y: 140.5,
    size: 7.5,
    font: fontBold,
    color: ink,
  });
  const autoridades = ['1° Árbitro:', '2° Árbitro:', 'Anotador:', 'Jueces de línea:'];
  autoridades.forEach((label, idx) => {
    const ay = 120 - idx * 20;
    page.drawText(label, { x: leftX + 8, y: ay, size: 7.2, font: fontBold, color: muted });
    page.drawLine({
      start: { x: leftX + 75, y: ay - 2 },
      end: { x: leftX + 235, y: ay - 2 },
      thickness: 0.5,
      color: lightLine,
    });
    page.drawText('Firma:', { x: leftX + 245, y: ay, size: 7, font, color: muted });
    page.drawLine({
      start: { x: leftX + 275, y: ay - 2 },
      end: { x: leftX + leftW - 8, y: ay - 2 },
      thickness: 0.5,
      color: lightLine,
    });
  });

  // Columna derecha: Nóminas oficiales Equipo A y Equipo B (pre-cargadas)
  const drawTeamRosterPanel = (yTop, h, tag, equipo, lista) => {
    drawBox(rightX, yTop - h, rightW, h);
    drawBox(rightX, yTop - 18, rightW, 18, { fill: headerBg });
    page.drawText(truncarTexto(`${tag}: ${equipo?.nombre ?? 'Sin equipo'}`, 34), {
      x: rightX + 8,
      y: yTop - 12,
      size: 8,
      font: fontBold,
      color: ink,
    });

    page.drawText('N°', { x: rightX + 8, y: yTop - 30, size: 7, font: fontBold, color: muted });
    page.drawText('JUGADORES (NÓMINA OFICIAL)', {
      x: rightX + 30,
      y: yTop - 30,
      size: 7,
      font: fontBold,
      color: muted,
    });

    const jugadores = lista?.jugadores ?? [];
    for (let i = 0; i < 14; i += 1) {
      const rowY = yTop - 44 - i * 14.5;
      const jugador = jugadores[i];

      page.drawLine({
        start: { x: rightX + 4, y: rowY - 3 },
        end: { x: rightX + rightW - 4, y: rowY - 3 },
        thickness: 0.35,
        color: lightLine,
      });

      if (jugador) {
        if (jugador.dorsal) {
          page.drawText(truncarTexto(jugador.dorsal, 4), {
            x: rightX + 8,
            y: rowY,
            size: 7.5,
            font: fontBold,
            color: ink,
          });
        }
        page.drawText(truncarTexto(formatearJugadorParaPlanilla(jugador), 29), {
          x: rightX + 30,
          y: rowY,
          size: 7.5,
          font,
          color: ink,
        });
      } else {
        page.drawText(String(i + 1), {
          x: rightX + 8,
          y: rowY,
          size: 6.5,
          font,
          color: lightLine,
        });
      }
    }

    // Oficiales (DT, AT, PF, M)
    const staffYBase = yTop - 256;
    page.drawText('OFICIALES / CUERPO TÉCNICO', {
      x: rightX + 8,
      y: staffYBase + 8,
      size: 7,
      font: fontBold,
      color: muted,
    });
    const staff = lista?.cuerpoTecnico ?? [];
    ['DT', 'AT', 'PF', 'M'].forEach((rol, idx) => {
      const sy = staffYBase - 8 - idx * 14;
      const nombre = obtenerOficialPorRol(staff, rol);
      page.drawText(`${rol}:`, { x: rightX + 8, y: sy, size: 7.2, font: fontBold, color: muted });
      if (nombre) {
        page.drawText(truncarTexto(nombre, 27), {
          x: rightX + 30,
          y: sy,
          size: 7.5,
          font,
          color: ink,
        });
      }
    });

    // Firmas Capitán y Técnico al pie del bloque
    const signY = yTop - h + 12;
    page.drawText('Firma Capitán: ____________   Técnico: ____________', {
      x: rightX + 8,
      y: signY,
      size: 6.5,
      font,
      color: muted,
    });
  };

  drawTeamRosterPanel(720, 348, 'EQUIPO A', equipoA, listaA);
  drawTeamRosterPanel(372, 348, 'EQUIPO B', equipoB, listaB);

  return pdfDoc.save();
}
