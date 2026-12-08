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

const METADATA_LINE_KEYWORDS = [
  'lista de buena fe',
  'torneo',
  'competencia',
  'federacion',
  'asociacion',
  'categoria',
  'rama',
  'localidad',
  'provincia',
  'club',
  'institucion',
  'equipo',
  'telefono',
  'celular',
  'email',
  'correo',
  'firma',
  'aclaracion',
  'sello',
  'observaciones',
  'fecha de nacimiento',
  'apellido y nombre',
  'nombre y apellido',
  'documento',
  'camiseta',
];

export function esValorAfirmativo(valor) {
  const norm = normalizeText(valor);
  return ['si', 's', 'x', '1', 'true', 'yes', 'cap', 'capitan', 'lib', 'libero', 'c', 'l'].includes(
    norm
  );
}

export function mapearRolTecnico(valor) {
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

export function detectarFilaEncabezado(rows) {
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

export function sugerirMapeoColumnas(headerRow) {
  const mapping = crearMapeoVacio();

  headerRow.forEach((cell, idx) => {
    const norm = normalizeText(cell);
    if (!norm) return;

    if (
      mapping.apellidoNombreCol === -1 &&
      (norm.includes('apellido y nombre') ||
        norm.includes('apellidoynombre') ||
        norm.includes('nombre y apellido') ||
        norm.includes('nombre completo') ||
        norm.includes('jugador'))
    ) {
      mapping.apellidoNombreCol = idx;
      return;
    }

    if (mapping.apellidoCol === -1 && (norm === 'apellido' || norm === 'apellidos')) {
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
        norm.includes('n°') ||
        norm === '#')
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
        norm.includes('tipo') ||
        norm.includes('marca'))
    ) {
      mapping.rolCol = idx;
    }
  });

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
    const dni = mapping.dniCol >= 0 ? String(row[mapping.dniCol] ?? '').replace(/[^\d]/g, '').trim() || String(row[mapping.dniCol] ?? '').trim() : '';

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

/**
 * Extrae una línea de texto libre en un posible jugador u oficial técnico.
 */
function parsearLineaLibre(rawLine) {
  let line = String(rawLine ?? '')
    .replace(/[•·▪●■□◦]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!line || line.length < 3) return null;

  const normLine = normalizeText(line);
  // Ignorar líneas que son encabezados o metadatos del formulario salvo que tengan DNI y nombre
  const tieneDniExplicit = /\b\d{1,2}\.?\d{3}\.?\d{3}\b/.test(line);
  const esRolInicio = /^(dt|at|pf|m|director tecnico|asistente|preparador fisico|medico|delegado)\b/i.test(
    normLine
  );

  if (
    !esRolInicio &&
    !tieneDniExplicit &&
    METADATA_LINE_KEYWORDS.some((kw) => normLine.includes(kw))
  ) {
    return null;
  }

  // Extraer DNI (7-8 dígitos, con o sin puntos)
  let dni = '';
  const dniMatch = line.match(/(?:\bdni\b\s*[:.]?\s*)?(\b\d{1,2}\.\d{3}\.\d{3}\b|\b\d{7,8}\b)/i);
  if (dniMatch) {
    dni = dniMatch[1].replace(/\./g, '');
    line = line.replace(dniMatch[0], ' ');
  }

  // Detectar rol técnico
  let rolTecnico = null;
  const rolePatterns = [
    { regex: /\b(director\s+t[eé]cnico|entrenador|dt)\b/i, rol: 'DT' },
    { regex: /\b(asistente\s+t[eé]cnico|ayudante|at|ae)\b/i, rol: 'AT' },
    { regex: /\b(preparador\s+f[ií]sico|pf)\b/i, rol: 'PF' },
    { regex: /\b(m[eé]dico|m[eé]dica|kines[ií]ologo)\b/i, rol: 'M' },
    { regex: /\b(delegado|responsable)\b/i, rol: 'OTRO' },
  ];

  for (const { regex, rol } of rolePatterns) {
    if (regex.test(line)) {
      rolTecnico = rol;
      line = line.replace(regex, ' ');
      break;
    }
  }

  // Detectar Capitán / Líbero
  let esCapitan = false;
  let esLibero = false;

  if (/\(\s*c\s*\)|\bcapit[aá]n\b|\bcap\.?\b/i.test(line)) {
    esCapitan = true;
    line = line.replace(/\(\s*c\s*\)|\bcapit[aá]n\b|\bcap\.?\b/gi, ' ');
  }
  if (/\(\s*l\s*\)|\bl[ií]bero\b|\blib\.?\b/i.test(line)) {
    esLibero = true;
    line = line.replace(/\(\s*l\s*\)|\bl[ií]bero\b|\blib\.?\b/gi, ' ');
  }

  // Detectar dorsal (explícito o número inicial de 1-3 dígitos)
  let dorsal = '';
  const explicitDorsalMatch = line.match(
    /(?:\b(?:dorsal|camiseta|nro|n[°º]|#)\s*[:.]?\s*)(\d{1,3})\b/i
  );
  if (explicitDorsalMatch) {
    dorsal = explicitDorsalMatch[1];
    line = line.replace(explicitDorsalMatch[0], ' ');
  } else if (!rolTecnico) {
    // Caso "1. 04 PEREZ JUAN" (número de orden + dorsal)
    const orderAndDorsalMatch = line.match(/^\s*\d{1,2}\s*[.)]\s+(\d{1,3})\s*[-–|:\s]\s*(.+)$/);
    if (orderAndDorsalMatch) {
      dorsal = orderAndDorsalMatch[1];
      line = orderAndDorsalMatch[2];
    } else {
      // Caso "04 PEREZ JUAN" o "4 - PEREZ JUAN"
      const leadingNumMatch = line.match(/^\s*(\d{1,3})\s*[.)\-–|:\s]+\s*(.+)$/);
      if (leadingNumMatch) {
        dorsal = leadingNumMatch[1];
        line = leadingNumMatch[2];
      } else {
        // Número suelto de 1-2 dígitos al final
        const trailingNumMatch = line.match(/^(.+?)\s+(\d{1,2})\s*$/);
        if (trailingNumMatch && /[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]{3,}/.test(trailingNumMatch[1])) {
          dorsal = trailingNumMatch[2];
          line = trailingNumMatch[1];
        }
      }
    }
  }

  // Limpiar separadores residuales y validar que quede un nombre con letras
  const nombreLimpio = line
    .replace(/\b(dni|doc|nro|n[°º])\b/gi, ' ')
    .replace(/^[\s\-–|:.,;/()]+|[\s\-–|:.,;/()]+$/g, '')
    .replace(/[|]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  const letras = (nombreLimpio.match(/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/g) ?? []).length;
  if (letras < 3) return null;

  if (rolTecnico) {
    return {
      tipo: 'staff',
      apellidoNombre: nombreLimpio,
      rol: rolTecnico,
      dni,
    };
  }

  return {
    tipo: 'jugador',
    dorsal,
    apellidoNombre: nombreLimpio,
    dni,
    esCapitan,
    esLibero,
  };
}

/**
 * Convierte un arreglo de líneas de texto en una matriz tabular compatible con el mapeador.
 */
export function parsearLineasTextoATabla(lines) {
  const cleanLines = (lines ?? []).map((l) => String(l ?? '').trim()).filter(Boolean);
  if (cleanLines.length === 0) return [];

  // 1. Si hay delimitadores claros consistentes (tab, pipe, punto y coma)
  const delimitedLines = cleanLines.filter((l) => /\t|\||;/.test(l));
  if (delimitedLines.length >= Math.max(2, Math.floor(cleanLines.length * 0.4))) {
    const rows = cleanLines.map((l) =>
      l
        .split(/\t|\||;/)
        .map((c) => c.trim())
    );
    const maxCols = Math.max(...rows.map((r) => r.length), 1);
    return rows.map((r) => {
      const padded = [...r];
      while (padded.length < maxCols) padded.push('');
      return padded;
    });
  }

  // 2. Si hay múltiples líneas separadas por 2+ espacios (texto alineado por columnas)
  const multiSpaceLines = cleanLines.filter((l) => /\S\s{2,}\S/.test(l));
  if (multiSpaceLines.length >= Math.max(3, Math.floor(cleanLines.length * 0.5))) {
    const rows = cleanLines.map((l) =>
      l
        .split(/\s{2,}/)
        .map((c) => c.trim())
        .filter((c) => c !== '')
    );
    const maxCols = Math.max(...rows.map((r) => r.length), 1);
    return rows.map((r) => {
      const padded = [...r];
      while (padded.length < maxCols) padded.push('');
      return padded;
    });
  }

  // 3. Fallback inteligente: extraer campos jugador/staff línea por línea y armar tabla normalizada
  const parsedItems = cleanLines.map(parsearLineaLibre).filter(Boolean);
  if (parsedItems.length === 0) {
    return cleanLines.map((l) => [l]);
  }

  const rows = [['Dorsal', 'Apellido y Nombre', 'DNI', 'Rol / Marca']];
  for (const item of parsedItems) {
    if (item.tipo === 'staff') {
      rows.push(['', item.apellidoNombre, item.dni, item.rol]);
    } else {
      const marca = item.esCapitan ? 'Capitan' : item.esLibero ? 'Libero' : '';
      rows.push([item.dorsal, item.apellidoNombre, item.dni, marca]);
    }
  }
  return rows;
}

/**
 * Parsea texto libre (por ejemplo salida de OCR) a jugadores y cuerpo técnico editables.
 */
export function parsearTextoOcrAPlantel(rawText) {
  const lines = String(rawText ?? '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const jugadores = [];
  const cuerpoTecnico = [];
  const advertencias = [];
  let capitanAsignado = false;

  for (const line of lines) {
    const parsed = parsearLineaLibre(line);
    if (!parsed) continue;

    if (parsed.tipo === 'staff') {
      cuerpoTecnico.push({
        id: generateSyncId(),
        rol: parsed.rol,
        apellidoNombre: parsed.apellidoNombre,
        dni: parsed.dni,
      });
    } else {
      let esCapitan = parsed.esCapitan;
      if (esCapitan && capitanAsignado) {
        esCapitan = false;
        advertencias.push(
          'El OCR detectó más de un posible capitán; verifique la marca de capitán antes de guardar.'
        );
      } else if (esCapitan) {
        capitanAsignado = true;
      }

      jugadores.push({
        id: generateSyncId(),
        dorsal: parsed.dorsal,
        apellidoNombre: parsed.apellidoNombre,
        dni: parsed.dni,
        esCapitan,
        esLibero: parsed.esLibero,
      });
    }
  }

  return {
    rawText: String(rawText ?? ''),
    jugadores,
    cuerpoTecnico,
    advertencias: [...new Set(advertencias)],
  };
}

/**
 * Extrae filas crudas y mapeo sugerido de una tabla/página ya parseada (Word/PDF).
 */
export function extraerFilasSeccion(sections, sectionName) {
  const rows = sections?.[sectionName] ?? [];
  if (rows.length === 0) {
    return {
      rows: [],
      suggestedHeaderIndex: 0,
      suggestedMapping: crearMapeoVacio(),
    };
  }
  const suggestedHeaderIndex = detectarFilaEncabezado(rows);
  const headerRow = rows[suggestedHeaderIndex] ?? [];
  const suggestedMapping = sugerirMapeoColumnas(headerRow);
  return {
    rows,
    suggestedHeaderIndex,
    suggestedMapping,
  };
}
