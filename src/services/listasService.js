import { db, generateSyncId, nowIso, normalizeText } from '@/database/db';
import { enqueueSyncChange } from '@/synchronization/queueHelper';

/**
 * Normaliza y valida los jugadores de una lista de buena fe antes de persistir.
 */
export function validarJugadores(jugadores) {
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
          errores.push(`Jugador "${apellidoNombre || index + 1}": el dorsal "${dorsalRaw}" debe ser numérico.`);
        } else if (dorsalesVistos.has(dorsalRaw)) {
          errores.push(`Dorsal ${dorsalRaw} duplicado (${dorsalesVistos.get(dorsalRaw)} y ${apellidoNombre}).`);
        } else {
          dorsalesVistos.set(dorsalRaw, apellidoNombre || `Fila ${index + 1}`);
        }
      }

      if (esCapitan) cantidadCapitanes += 1;

      return {
        id: j.id || generateSyncId(),
        apellidoNombre,
        dorsal: dorsalRaw,
        dni,
        esCapitan,
        esLibero,
      };
    })
    .filter((j) => j.apellidoNombre || j.dorsal || j.dni);

  if (cantidadCapitanes > 1) {
    errores.push('Solo puede haber un capitán designado por lista de buena fe.');
  }

  return { jugadores: limpios, errores };
}

/**
 * Normaliza el cuerpo técnico (DT, AT, PF, M, OTRO).
 */
export function normalizarCuerpoTecnico(cuerpoTecnico) {
  return (cuerpoTecnico ?? [])
    .map((item) => ({
      id: item.id || generateSyncId(),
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
    resultado = await db.listasBuenaFe.where('equipoId').equals(equipoId).toArray();
  } else if (torneoId) {
    resultado = await db.listasBuenaFe.where('torneoId').equals(torneoId).toArray();
  } else {
    resultado = await db.listasBuenaFe.toArray();
  }

  return resultado.sort((a, b) =>
    String(b.updatedAt ?? '').localeCompare(String(a.updatedAt ?? ''))
  );
}

/**
 * Guarda o actualiza una lista de buena fe asociada a un equipo.
 */
export async function guardarListaBuenaFe(datos, idExistente = null) {
  const torneoId = Number(datos.torneoId);
  const equipoId = Number(datos.equipoId);

  if (!torneoId || !equipoId) {
    throw new Error('La lista de buena fe debe estar asociada a un torneo y un equipo.');
  }

  const { jugadores, errores } = validarJugadores(datos.jugadores);
  if (errores.length > 0) {
    throw new Error(errores[0]);
  }
  if (jugadores.length === 0) {
    throw new Error('La lista de buena fe debe incluir al menos un jugador.');
  }

  const cuerpoTecnico = normalizarCuerpoTecnico(datos.cuerpoTecnico);
  const timestamp = nowIso();
  const tipoOrigen = datos.tipoOrigen ? String(datos.tipoOrigen).trim() : undefined;
  const archivoAdjunto =
    datos.archivoAdjunto === undefined ? undefined : datos.archivoAdjunto;

  return db.transaction('rw', db.listasBuenaFe, db.syncQueue, async () => {
    if (idExistente) {
      const actual = await db.listasBuenaFe.get(idExistente);
      if (!actual) {
        throw new Error('No se encontró la lista de buena fe a actualizar.');
      }
      const actualizada = {
        ...actual,
        torneoId,
        equipoId,
        nombreArchivo: String(datos.nombreArchivo ?? actual.nombreArchivo ?? 'Carga manual').trim(),
        tipoOrigen: tipoOrigen ?? actual.tipoOrigen ?? 'manual',
        archivoAdjunto: archivoAdjunto !== undefined ? archivoAdjunto : actual.archivoAdjunto ?? null,
        fechaImportacion: datos.fechaImportacion ?? actual.fechaImportacion ?? timestamp,
        jugadores,
        cuerpoTecnico,
        observaciones: String(datos.observaciones ?? '').trim(),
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
      equipoId,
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
 * Elimina una lista de buena fe si no está vinculada activamente a un partido.
 */
export async function eliminarListaBuenaFe(listaId) {
  const lista = await db.listasBuenaFe.get(listaId);
  if (!lista) return;

  const enPartidos = await db.partidos
    .where('torneoId')
    .equals(lista.torneoId)
    .filter((p) => p.listaAId === listaId || p.listaBId === listaId)
    .count();

  if (enPartidos > 0) {
    throw new Error('No se puede eliminar la lista porque está vinculada a partidos existentes.');
  }

  await db.transaction('rw', [db.listasBuenaFe, db.syncQueue], async () => {
    await db.listasBuenaFe.delete(listaId);
    await enqueueSyncChange({
      entidad: 'listasBuenaFe',
      localId: listaId,
      syncId: lista.syncId,
      operacion: 'delete',
    });
  });
}
