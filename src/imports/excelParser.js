import * as XLSX from 'xlsx';
import { generateSyncId, normalizeText } from '@/database/db';

const HEADER_KEYWORDS = [
  'apellido',
  'nombre',
  'jugador',
  'jugadora',
  'dni',
  'documento',
  'dorsal',
  'camiseta',
  'numero',
  'nro',
  'n°',
  'capitan',
  'libero',
  'rol',
  'cargo',
  'funcion',
];

function esValorAfirmativo(valor) {
  const norm = normalizeText(valor);
  return ['si', 's', 'x', '1', 'true', 'yes', 'cap', 'capitan', 'lib', 'libero', 'c', 'l'].includes(
    norm
  );
}

function mapearRolTecnico(valor) {
  const norm = normalizeText(valor);
  if (!norm) return null;
  if (
    norm === 'dt' ||
    norm.includes('director tecnico') ||
    norm === 'tecnico' ||
    norm.includes('entrenador')
  ) {
    return 'DT';
  }
  if (
    norm === 'at' ||
    norm.includes('asistente') ||
    norm.includes('ayudante') ||
    norm === 'ae'
  ) {
    return 'AT';
  }
  if (norm === 'pf' || norm.includes('preparador fisico')) {
    return 'PF';
  }
  if (norm === 'm' || norm.includes('medico') || norm.includes('medica')) {
    return 'M';
  }
  if (norm.includes('delegado') || norm.includes('responsable') || norm === 'otro') {
    return 'OTRO';
  }
  return null;
}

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

export function crearMapeoVacio() {
  return {
    apellidoNombreCol: -1,
    apellidoCol: -1,
    nombreCol: -1,
    dorsalCol: -1,
    dniCol: -1,
    rolCol: -1,
    capitanCol: -1,
    liberoCol: -1,
  };
}

function detectarFilaEncabezado(rows) {
  const limit = Math.min(rows.length, 25);
  let bestIdx = 0;
  let bestScore = -1;

  for (let i = 0; i < limit; i += 1) {
    const row = rows[i];
    if (!row || row.length === 0) continue;

    let score = 0;
    for (const cell of row) {
      const norm = normalizeText(cell);
      if (!norm) continue;
      if (HEADER_KEYWORDS.some((kw) => norm.includes(kw))) {
        score += 1;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  return bestScore > 0 ? bestIdx : 0;
}

function sugerirMapeoColumnas(headerRow) {
  const mapping = crearMapeoVacio();

  headerRow.forEach((cell, idx) => {
    const norm = normalizeText(cell);
    if (!norm) return;

    if (
      mapping.apellidoNombreCol === -1 &&
      (norm.includes('apellido y nombre') ||
        norm.includes('apellidoynombre') ||
        norm.includes('nombre completo') ||
        norm.includes('jugador'))
    ) {
      mapping.apellidoNombreCol = idx;
      return;
    }

    if (mapping.apellidoCol === -1 && norm === 'apellido') {
      mapping.apellidoCol = idx;
      return;
    }

    if (mapping.nombreCol === -1 && (norm === 'nombre' || norm === 'nombres')) {
      mapping.nombreCol = idx;
      return;
    }

    if (
      mapping.dorsalCol === -1 &&
      (norm.includes('dorsal') ||
        norm.includes('camiseta') ||
        norm === 'nro' ||
        norm === 'numero' ||
        norm === 'n' ||
        norm.includes('n°'))
    ) {
      mapping.dorsalCol = idx;
      return;
    }

    if (
      mapping.dniCol === -1 &&
      (norm.includes('dni') || norm.includes('documento') || norm === 'doc')
    ) {
      mapping.dniCol = idx;
      return;
    }

    if (
      mapping.capitanCol === -1 &&
      (norm.includes('capitan') || norm === 'cap')
    ) {
      mapping.capitanCol = idx;
      return;
    }

    if (
      mapping.liberoCol === -1 &&
      (norm.includes('libero') || norm === 'lib')
    ) {
      mapping.liberoCol = idx;
      return;
    }

    if (
      mapping.rolCol === -1 &&
      (norm.includes('rol') ||
        norm.includes('cargo') ||
        norm.includes('funcion') ||
        norm.includes('tipo'))
    ) {
      mapping.rolCol = idx;
    }
  });

  // Fallback si solo existe una columna "Nombre" y no hay "Apellido"
  if (mapping.apellidoNombreCol === -1 && mapping.nombreCol !== -1 && mapping.apellidoCol === -1) {
    mapping.apellidoNombreCol = mapping.nombreCol;
    mapping.nombreCol = -1;
  }

  return mapping;
}

/**
 * Construye la vista previa validada a partir del mapeo seleccionado por el usuario.
 */
export function construirVistaPreviaImportacion({ rows, headerRowIndex, mapping }) {
  const jugadores = [];
  const cuerpoTecnico = [];
  const errores = [];
  const advertencias = [];

  const tieneNombreCombinado = mapping.apellidoNombreCol >= 0;
  const tieneNombreSeparado = mapping.apellidoCol >= 0 || mapping.nombreCol >= 0;

  if (!tieneNombreCombinado && !tieneNombreSeparado) {
    return {
      jugadores,
      cuerpoTecnico,
      errores: ['Debe mapear al menos una columna de Apellido y Nombre (o Apellido / Nombre).'],
      advertencias,
      totalFilasLeidas: 0,
    };
  }

  const dorsalesVistos = new Map();
  const nombresVistos = new Set();
  const dnisVistos = new Map();
  let capitanesCount = 0;
  let totalFilasLeidas = 0;

  for (let i = headerRowIndex + 1; i < rows.length; i += 1) {
    const row = rows[i] ?? [];
    const tieneContenido = row.some((cell) => String(cell ?? '').trim() !== '');
    if (!tieneContenido) continue;

    let apellidoNombre = '';
    if (tieneNombreCombinado) {
      apellidoNombre = String(row[mapping.apellidoNombreCol] ?? '').trim();
    } else {
      const ap = mapping.apellidoCol >= 0 ? String(row[mapping.apellidoCol] ?? '').trim() : '';
      const nom = mapping.nombreCol >= 0 ? String(row[mapping.nombreCol] ?? '').trim() : '';
      apellidoNombre = [ap, nom].filter(Boolean).join(' ');
    }

    if (!apellidoNombre) continue;
    totalFilasLeidas += 1;

    const rolValor = mapping.rolCol >= 0 ? String(row[mapping.rolCol] ?? '').trim() : '';
    const rolTecnico = mapearRolTecnico(rolValor);
    const dni = mapping.dniCol >= 0 ? String(row[mapping.dniCol] ?? '').trim() : '';

    if (rolTecnico) {
      cuerpoTecnico.push({
        id: generateSyncId(),
        apellidoNombre,
        rol: rolTecnico,
        dni,
      });
      continue;
    }

    const dorsalRaw =
      mapping.dorsalCol >= 0 ? String(row[mapping.dorsalCol] ?? '').replace(/[^\d]/g, '') : '';

    const capValor = mapping.capitanCol >= 0 ? row[mapping.capitanCol] : '';
    const libValor = mapping.liberoCol >= 0 ? row[mapping.liberoCol] : '';
    const rolNorm = normalizeText(rolValor);

    const esCapitan =
      esValorAfirmativo(capValor) ||
      rolNorm === 'c' ||
      rolNorm.includes('capitan') ||
      /\(c\)$/i.test(apellidoNombre);

    const esLibero =
      esValorAfirmativo(libValor) ||
      rolNorm === 'l' ||
      rolNorm.includes('libero') ||
      /\(l\)$/i.test(apellidoNombre);

    const nombreLimpio = apellidoNombre.replace(/\s*\((c|l)\)\s*$/i, '').trim();
    const normNombre = normalizeText(nombreLimpio);

    if (nombresVistos.has(normNombre)) {
      errores.push(`Fila ${i + 1}: jugador duplicado "${nombreLimpio}".`);
    } else {
      nombresVistos.add(normNombre);
    }

    if (dorsalRaw) {
      if (dorsalesVistos.has(dorsalRaw)) {
        errores.push(
          `Fila ${i + 1}: dorsal ${dorsalRaw} duplicado (${dorsalesVistos.get(dorsalRaw)} y ${nombreLimpio}).`
        );
      } else {
        dorsalesVistos.set(dorsalRaw, nombreLimpio);
      }
    }

    if (dni) {
      if (dnisVistos.has(dni)) {
        advertencias.push(
          `Fila ${i + 1}: DNI ${dni} repetido entre "${dnisVistos.get(dni)}" y "${nombreLimpio}".`
        );
      } else {
        dnisVistos.set(dni, nombreLimpio);
      }
    }

    if (esCapitan) {
      capitanesCount += 1;
    }

    jugadores.push({
      id: generateSyncId(),
      apellidoNombre: nombreLimpio,
      dorsal: dorsalRaw,
      dni,
      esCapitan,
      esLibero,
    });
  }

  if (capitanesCount > 1) {
    errores.push(`Se detectaron ${capitanesCount} capitanes; debe quedar como máximo uno.`);
  }
  if (jugadores.length === 0) {
    errores.push('No se encontraron jugadores válidos después de la fila de encabezado.');
  }
  if (jugadores.length > 14) {
    advertencias.push(
      `La lista contiene ${jugadores.length} jugadores; la planilla oficial estándar contempla hasta 14 casilleros.`
    );
  }

  return {
    jugadores,
    cuerpoTecnico,
    errores,
    advertencias,
    totalFilasLeidas,
  };
}
