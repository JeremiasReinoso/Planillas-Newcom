import * as XLSX from 'xlsx';
import { db, generateSyncId, nowIso, normalizeText } from '@/database/db';
import { enqueueSyncChange } from '@/synchronization/queueHelper';

/**
 * Normaliza y valida los jugadores de una lista de buena fe antes de persistir,
 * vinculando cada jugador al identificador único de su equipo (equipoId y equipoSyncId).
 */
export function validarJugadores(jugadores, { equipoId = null, equipoSyncId = null } = {}) {
  const errores = [];
  const dorsalesVistos = new Map();
  const nombresVistos = new Map();
  let cantidadCapitanes = 0;

  const limpios = (jugadores ?? [])
    .map((j, index) => {
      const apellidoNombre = String(j.apellidoNombre ?? '').trim();
      const dorsalRaw = String(j.dorsal ?? '').trim();
      const dni = String(j.dni ?? '').trim();
      const esCapitan = Boolean(j.esCapitan);
      const esLibero = Boolean(j.esLibero);

      const filaTieneDatos = Boolean(apellidoNombre || dorsalRaw || dni);
      if (!filaTieneDatos) {
        return null;
      }

      if (!apellidoNombre) {
        errores.push(`Fila ${index + 1}: falta el apellido y nombre del jugador.`);
      } else {
        const keyNombre = normalizeText(apellidoNombre);
        if (nombresVistos.has(keyNombre)) {
          errores.push(`Jugador duplicado en la lista: "${apellidoNombre}".`);
        } else {
          nombresVistos.set(keyNombre, index + 1);
        }
      }

      if (dorsalRaw !== '') {
        if (!/^\d{1,3}$/.test(dorsalRaw)) {
          errores.push(
            `Jugador "${apellidoNombre || index + 1}": el dorsal "${dorsalRaw}" debe ser numérico.`
          );
        } else if (dorsalesVistos.has(dorsalRaw)) {
          errores.push(
            `Dorsal ${dorsalRaw} duplicado (${dorsalesVistos.get(dorsalRaw)} y ${apellidoNombre}).`
          );
        } else {
          dorsalesVistos.set(dorsalRaw, apellidoNombre || `Fila ${index + 1}`);
        }
      }

      if (esCapitan) cantidadCapitanes += 1;

      return {
        id: j.id || generateSyncId(),
        equipoId: equipoId ?? j.equipoId ?? null,
        equipoSyncId: equipoSyncId ?? j.equipoSyncId ?? null,
        apellidoNombre,
        dorsal: dorsalRaw,
        dni,
        esCapitan,
        esLibero,
      };
    })
    .filter(Boolean);

  if (cantidadCapitanes > 1) {
    errores.push('Solo puede haber un capitán designado por lista de buena fe.');
  }

  return { jugadores: limpios, errores };
}

/**
 * Normaliza el cuerpo técnico (DT, AT, PF, M, OTRO) vinculándolo al equipo.
 */
export function normalizarCuerpoTecnico(
  cuerpoTecnico,
  { equipoId = null, equipoSyncId = null } = {}
) {
  return (cuerpoTecnico ?? [])
    .map((item) => ({
      id: item.id || generateSyncId(),
      equipoId: equipoId ?? item.equipoId ?? null,
      equipoSyncId: equipoSyncId ?? item.equipoSyncId ?? null,
      apellidoNombre: String(item.apellidoNombre ?? '').trim(),
      rol: String(item.rol ?? 'DT').trim() || 'DT',
      dni: String(item.dni ?? '').trim(),
    }))
    .filter((item) => item.apellidoNombre);
}

/**
 * Lista las listas de buena fe filtradas opcionalmente por torneo o equipo.
 */
export async function listarListasBuenaFe({ torneoId = null, equipoId = null } = {}) {
  let resultado;
  if (equipoId) {
    resultado = await db.listasBuenaFe.where('equipoId').equals(Number(equipoId)).toArray();
  } else if (torneoId) {
    resultado = await db.listasBuenaFe.where('torneoId').equals(Number(torneoId)).toArray();
  } else {
    resultado = await db.listasBuenaFe.toArray();
  }

  return resultado.sort((a, b) =>
    String(b.updatedAt ?? '').localeCompare(String(a.updatedAt ?? ''))
  );
}

/**
 * Obtiene la lista de buena fe vinculada a un equipo por su identificador único.
 */
export async function obtenerListaDeEquipo(equipoId) {
  if (!equipoId) return null;
  const listas = await listarListasBuenaFe({ equipoId: Number(equipoId) });
  return listas[0] ?? null;
}

/**
 * Guarda o actualiza la lista de buena fe vinculada al identificador único del equipo.
 * Mantiene una relación unívoca por equipoId para evitar listas duplicadas o desvinculadas.
 */
export async function guardarListaBuenaFe(
  datos,
  idExistente = null,
  { permitirVacia = false } = {}
) {
  const equipoId = Number(datos.equipoId);
  if (!equipoId) {
    throw new Error('La lista de buena fe debe estar vinculada al identificador de un equipo.');
  }

  const equipo = await db.equipos.get(equipoId);
  if (!equipo) {
    throw new Error('No existe el equipo seleccionado para vincular la lista de buena fe.');
  }

  const torneoId = Number(datos.torneoId || equipo.torneoId);

  const { jugadores, errores } = validarJugadores(datos.jugadores, {
    equipoId: equipo.id,
    equipoSyncId: equipo.syncId,
  });
  if (errores.length > 0) {
    throw new Error(errores[0]);
  }
  if (!permitirVacia && jugadores.length === 0) {
    throw new Error('La lista de buena fe debe incluir al menos un jugador.');
  }

  const cuerpoTecnico = normalizarCuerpoTecnico(datos.cuerpoTecnico, {
    equipoId: equipo.id,
    equipoSyncId: equipo.syncId,
  });
  const timestamp = nowIso();
  const tipoOrigen = datos.tipoOrigen ? String(datos.tipoOrigen).trim() : undefined;
  const archivoAdjunto =
    datos.archivoAdjunto === undefined ? undefined : datos.archivoAdjunto;

  return db.transaction('rw', db.listasBuenaFe, db.syncQueue, async () => {
    const previaPorEquipo = idExistente
      ? await db.listasBuenaFe.get(Number(idExistente))
      : await db.listasBuenaFe.where('equipoId').equals(equipo.id).first();

    if (previaPorEquipo) {
      const actualizada = {
        ...previaPorEquipo,
        torneoId,
        equipoId: equipo.id,
        equipoSyncId: equipo.syncId,
        nombreArchivo: String(
          datos.nombreArchivo ?? previaPorEquipo.nombreArchivo ?? 'Carga manual'
        ).trim(),
        tipoOrigen: tipoOrigen ?? previaPorEquipo.tipoOrigen ?? 'manual',
        archivoAdjunto:
          archivoAdjunto !== undefined ? archivoAdjunto : previaPorEquipo.archivoAdjunto ?? null,
        fechaImportacion: datos.fechaImportacion ?? previaPorEquipo.fechaImportacion ?? timestamp,
        jugadores,
        cuerpoTecnico,
        observaciones: String(datos.observaciones ?? previaPorEquipo.observaciones ?? '').trim(),
        updatedAt: timestamp,
        syncStatus: 'pendiente',
      };
      await db.listasBuenaFe.put(actualizada);
      await enqueueSyncChange({
        entidad: 'listasBuenaFe',
        localId: actualizada.id,
        syncId: actualizada.syncId,
        operacion: 'upsert',
        payload: actualizada,
      });
      return actualizada;
    }

    const nueva = {
      syncId: generateSyncId(),
      torneoId,
      equipoId: equipo.id,
      equipoSyncId: equipo.syncId,
      nombreArchivo: String(datos.nombreArchivo ?? 'Carga manual').trim(),
      tipoOrigen: tipoOrigen ?? 'manual',
      archivoAdjunto: archivoAdjunto ?? null,
      fechaImportacion: timestamp,
      jugadores,
      cuerpoTecnico,
      observaciones: String(datos.observaciones ?? '').trim(),
      createdAt: timestamp,
      updatedAt: timestamp,
      syncStatus: 'pendiente',
    };
    const newId = await db.listasBuenaFe.add(nueva);
    const guardada = { ...nueva, id: newId };
    await enqueueSyncChange({
      entidad: 'listasBuenaFe',
      localId: newId,
      syncId: guardada.syncId,
      operacion: 'upsert',
      payload: guardada,
    });
    return guardada;
  });
}

/**
 * Agrega un jugador individual a la lista de buena fe del equipo indicado por su ID.
 */
export async function agregarJugadorAEquipo(equipoId, datosJugador) {
  const equipo = await db.equipos.get(Number(equipoId));
  if (!equipo) {
    throw new Error('Seleccione un equipo válido para registrar al jugador.');
  }

  const listaActual = await obtenerListaDeEquipo(equipo.id);
  const actuales = listaActual?.jugadores ? [...listaActual.jugadores] : [];

  const nuevo = {
    id: generateSyncId(),
    equipoId: equipo.id,
    equipoSyncId: equipo.syncId,
    apellidoNombre: String(datosJugador.apellidoNombre ?? '').trim(),
    dorsal: String(datosJugador.dorsal ?? '').replace(/[^\d]/g, ''),
    dni: String(datosJugador.dni ?? '').trim(),
    esCapitan: Boolean(datosJugador.esCapitan),
    esLibero: Boolean(datosJugador.esLibero),
  };

  const siguientes = nuevo.esCapitan
    ? [...actuales.map((j) => ({ ...j, esCapitan: false })), nuevo]
    : [...actuales, nuevo];

  return guardarListaBuenaFe(
    {
      torneoId: equipo.torneoId,
      equipoId: equipo.id,
      jugadores: siguientes,
      cuerpoTecnico: listaActual?.cuerpoTecnico ?? [],
    },
    listaActual?.id ?? null
  );
}

/**
 * Actualiza los datos de un jugador dentro del equipo al que pertenece.
 */
export async function actualizarJugadorDeEquipo(equipoId, jugadorId, cambios) {
  const equipo = await db.equipos.get(Number(equipoId));
  if (!equipo) {
    throw new Error('No se encontró el equipo vinculado al jugador.');
  }

  const listaActual = await obtenerListaDeEquipo(equipo.id);
  if (!listaActual) {
    throw new Error('No se encontró la lista de buena fe del equipo.');
  }

  const quiereSerCapitan = Boolean(cambios.esCapitan);
  const siguientes = (listaActual.jugadores ?? []).map((j) => {
    if (j.id === jugadorId) {
      return {
        ...j,
        ...cambios,
        dorsal: String(cambios.dorsal ?? j.dorsal ?? '').replace(/[^\d]/g, ''),
        apellidoNombre: String(cambios.apellidoNombre ?? j.apellidoNombre ?? '').trim(),
        dni: String(cambios.dni ?? j.dni ?? '').trim(),
        esCapitan: quiereSerCapitan,
        esLibero: Boolean(cambios.esLibero ?? j.esLibero),
        equipoId: equipo.id,
        equipoSyncId: equipo.syncId,
      };
    }
    return quiereSerCapitan ? { ...j, esCapitan: false } : j;
  });

  return guardarListaBuenaFe(
    {
      torneoId: equipo.torneoId,
      equipoId: equipo.id,
      jugadores: siguientes,
      cuerpoTecnico: listaActual.cuerpoTecnico ?? [],
    },
    listaActual.id
  );
}

/**
 * Elimina un jugador de la lista de buena fe del equipo correspondiente.
 */
export async function eliminarJugadorDeEquipo(equipoId, jugadorId) {
  const equipo = await db.equipos.get(Number(equipoId));
  if (!equipo) {
    throw new Error('No se encontró el equipo vinculado al jugador.');
  }

  const listaActual = await obtenerListaDeEquipo(equipo.id);
  if (!listaActual) return null;

  const siguientes = (listaActual.jugadores ?? []).filter((j) => j.id !== jugadorId);

  return guardarListaBuenaFe(
    {
      torneoId: equipo.torneoId,
      equipoId: equipo.id,
      jugadores: siguientes,
      cuerpoTecnico: listaActual.cuerpoTecnico ?? [],
    },
    listaActual.id,
    { permitirVacia: true }
  );
}

/**
 * Elimina una lista de buena fe si no está vinculada activamente a un partido.
 */
export async function eliminarListaBuenaFe(listaId) {
  const lista = await db.listasBuenaFe.get(Number(listaId));
  if (!lista) return;

  const enPartidos = await db.partidos
    .where('torneoId')
    .equals(lista.torneoId)
    .filter(
      (p) =>
        p.listaAId === lista.id ||
        p.listaBId === lista.id ||
        p.equipoAId === lista.equipoId ||
        p.equipoBId === lista.equipoId
    )
    .count();

  if (enPartidos > 0) {
    throw new Error(
      'No se puede eliminar la lista porque el equipo participa en partidos registrados.'
    );
  }

  await db.transaction('rw', [db.listasBuenaFe, db.syncQueue], async () => {
    await db.listasBuenaFe.delete(lista.id);
    await enqueueSyncChange({
      entidad: 'listasBuenaFe',
      localId: lista.id,
      syncId: lista.syncId,
      operacion: 'delete',
    });
  });
}

function construirHojaEquipoAoa(equipo, lista, torneo = null) {
  const aoa = [
    ['LISTA DE BUENA FE - PLANILLAS NEWCOM'],
    ['Torneo', torneo ? `${torneo.nombre} (${torneo.temporada})` : '—'],
    ['Equipo', equipo?.nombre ?? '—', 'ID Equipo', equipo?.id ?? '—'],
    ['Club / Institución', equipo?.club || '—', 'Localidad', equipo?.localidad || '—'],
    ['Categoría', equipo?.categoria ?? '—', 'Rama', equipo?.rama ?? '—'],
    [],
    ['Dorsal', 'Apellido y Nombre', 'DNI', 'Capitán', 'Líbero', 'Rol'],
  ];

  for (const j of lista?.jugadores ?? []) {
    aoa.push([
      j.dorsal || '',
      j.apellidoNombre || '',
      j.dni || '',
      j.esCapitan ? 'Sí' : '',
      j.esLibero ? 'Sí' : '',
      'Jugador',
    ]);
  }

  for (const ct of lista?.cuerpoTecnico ?? []) {
    aoa.push(['', ct.apellidoNombre || '', ct.dni || '', '', '', ct.rol || 'DT']);
  }

  return aoa;
}

/**
 * Exporta la lista de buena fe de un equipo en formato Excel (.xlsx).
 */
export function exportarListaEquipoExcel(equipo, lista, torneo = null) {
  if (!equipo) {
    throw new Error('Seleccione un equipo para exportar su lista de buena fe.');
  }

  const wb = XLSX.utils.book_new();
  const aoa = construirHojaEquipoAoa(equipo, lista, torneo);
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [{ wch: 10 }, { wch: 32 }, { wch: 16 }, { wch: 12 }, { wch: 12 }, { wch: 14 }];

  const nombreHoja = String(equipo.nombre || 'Lista')
    .replace(/[\\/?*[\]:]/g, ' ')
    .trim()
    .slice(0, 31) || 'Lista';

  XLSX.utils.book_append_sheet(wb, ws, nombreHoja);

  const slug = String(equipo.nombre || 'equipo')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, '_')
    .replace(/^_+|_+$/g, '');

  XLSX.writeFile(wb, `lista_buena_fe_${slug || equipo.id}.xlsx`);
}

/**
 * Exporta todas las listas de buena fe del torneo en un único libro Excel (.xlsx), una hoja por equipo.
 */
export function exportarListasTorneoExcel(torneo, equipos, listas) {
  if (!equipos || equipos.length === 0) {
    throw new Error('No hay equipos registrados para exportar.');
  }

  const wb = XLSX.utils.book_new();
  const nombresUsados = new Set();

  equipos.forEach((eq, idx) => {
    const lista = (listas ?? []).find((l) => l.equipoId === eq.id) ?? null;
    const aoa = construirHojaEquipoAoa(eq, lista, torneo);
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [{ wch: 10 }, { wch: 32 }, { wch: 16 }, { wch: 12 }, { wch: 12 }, { wch: 14 }];

    let sheetName = String(`${eq.nombre} ${eq.categoria}`)
      .replace(/[\\/?*[\]:]/g, ' ')
      .trim()
      .slice(0, 28) || `Equipo_${idx + 1}`;

    if (nombresUsados.has(sheetName.toLowerCase())) {
      sheetName = `${sheetName.slice(0, 25)}_${idx + 1}`;
    }
    nombresUsados.add(sheetName.toLowerCase());

    XLSX.utils.book_append_sheet(wb, ws, sheetName);
  });

  const slugTorneo = String(torneo?.nombre || 'torneo')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, '_')
    .replace(/^_+|_+$/g, '');

  XLSX.writeFile(wb, `listas_buena_fe_${slugTorneo}.xlsx`);
}
