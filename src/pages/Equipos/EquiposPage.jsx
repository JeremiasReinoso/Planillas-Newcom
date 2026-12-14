import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useSearchParams } from 'react-router-dom';
import {
  ClipboardList,
  PlusCircle,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { db } from '@/database/db';
import { eliminarEquipo } from '@/services/equiposService';
import {
  exportarListaEquipoExcel,
  exportarListasTorneoExcel,
} from '@/services/listasService';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { EquiposRegistradosTab } from './EquiposRegistradosTab';
import { RegistrarEquipoTab } from './RegistrarEquipoTab';
import { JugadoresTab } from './JugadoresTab';
import { ListasBuenaFeTab } from './ListasBuenaFeTab';

const EMPTY_ARRAY = [];
const VALID_TABS = new Set(['equipos', 'registrar', 'jugadores', 'listas']);

export function EquiposPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const paramEquipoId = searchParams.get('equipoId');

  const activeTab = VALID_TABS.has(rawTab)
    ? rawTab
    : paramEquipoId
      ? 'listas'
      : 'equipos';

  const torneos = useLiveQuery(() => db.torneos.toArray(), []) ?? EMPTY_ARRAY;
  const torneoActivo = torneos.find((t) => Boolean(t.activo)) ?? torneos[0] ?? null;

  const [torneoSeleccionadoId, setTorneoSeleccionadoId] = useState('');
  const torneoId = Number(torneoSeleccionadoId || torneoActivo?.id || 0);
  const torneoActual = torneos.find((t) => t.id === torneoId) ?? null;

  const equiposRaw =
    useLiveQuery(
      () => (torneoId ? db.equipos.where('torneoId').equals(torneoId).toArray() : []),
      [torneoId]
    ) ?? EMPTY_ARRAY;

  const equipos = useMemo(
    () => [...equiposRaw].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
    [equiposRaw]
  );

  const listas =
    useLiveQuery(
      () => (torneoId ? db.listasBuenaFe.where('torneoId').equals(torneoId).toArray() : []),
      [torneoId]
    ) ?? EMPTY_ARRAY;

  const listasPorEquipoId = useMemo(() => {
    const map = new Map();
    const sorted = [...listas].sort((a, b) =>
      String(b.updatedAt ?? '').localeCompare(String(a.updatedAt ?? ''))
    );
    for (const l of sorted) {
      if (l.equipoId && !map.has(l.equipoId)) {
        map.set(l.equipoId, l);
      }
    }
    return map;
  }, [listas]);

  const totalJugadores = useMemo(() => {
    let total = 0;
    for (const eq of equipos) {
      total += listasPorEquipoId.get(eq.id)?.jugadores?.length ?? 0;
    }
    return total;
  }, [equipos, listasPorEquipoId]);

  const totalListasConJugadores = useMemo(() => {
    let total = 0;
    for (const eq of equipos) {
      if ((listasPorEquipoId.get(eq.id)?.jugadores?.length ?? 0) > 0) {
        total += 1;
      }
    }
    return total;
  }, [equipos, listasPorEquipoId]);

  const [equipoEnEdicion, setEquipoEnEdicion] = useState(null);
  const [selectedListaEquipoId, setSelectedListaEquipoId] = useState(
    paramEquipoId ? Number(paramEquipoId) : null
  );
  const [feedback, setFeedback] = useState(null);
  const [attachmentPreview, setAttachmentPreview] = useState(null);

  useEffect(() => {
    if (paramEquipoId) {
      setSelectedListaEquipoId(Number(paramEquipoId));
    }
  }, [paramEquipoId]);

  useEffect(() => {
    if (!attachmentPreview) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') setAttachmentPreview(null);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [attachmentPreview]);

  const switchTab = (nextTab, extraParams = {}) => {
    if (nextTab !== 'registrar') {
      setEquipoEnEdicion(null);
    }
    setSearchParams({ tab: nextTab, ...extraParams });
  };

  const handleEditarEquipo = (equipo) => {
    setEquipoEnEdicion(equipo);
    setFeedback(null);
    setSearchParams({ tab: 'registrar' });
  };

  const handleAbrirListaEquipo = (equipoId) => {
    setSelectedListaEquipoId(Number(equipoId));
    setSearchParams({ tab: 'listas', equipoId: String(equipoId) });
  };

  const handleEliminarEquipo = async (equipo) => {
    if (
      !window.confirm(
        `¿Eliminar el equipo "${equipo.nombre}" junto con su lista de buena fe vinculada?`
      )
    ) {
      return;
    }
    setFeedback(null);
    try {
      await eliminarEquipo(equipo.id);
      if (selectedListaEquipoId === equipo.id) {
        setSelectedListaEquipoId(null);
      }
      if (equipoEnEdicion?.id === equipo.id) {
        setEquipoEnEdicion(null);
      }
      setFeedback({
        tone: 'info',
        message: `Equipo "${equipo.nombre}" y su nómina vinculada fueron eliminados.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        message: err?.message || 'No se pudo eliminar el equipo.',
      });
    }
  };

  const handleExportarEquipo = (equipo, lista) => {
    try {
      exportarListaEquipoExcel(equipo, lista, torneoActual);
      setFeedback({
        tone: 'success',
        message: `Lista de "${equipo.nombre}" exportada a Excel (.xlsx).`,
      });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        message: err?.message || 'No se pudo exportar la lista.',
      });
    }
  };

  const handleExportarTodos = () => {
    try {
      exportarListasTorneoExcel(torneoActual, equipos, [...listasPorEquipoId.values()]);
      setFeedback({
        tone: 'success',
        message: 'Todas las listas del torneo fueron exportadas a Excel (.xlsx).',
      });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        message: err?.message || 'No se pudieron exportar las listas.',
      });
    }
  };

  return (
    <div className="page-stack">
      <AlertBanner
        tone={feedback?.tone}
        message={feedback?.message}
        onClose={() => setFeedback(null)}
      />

      {torneos.length === 0 ? (
        <AlertBanner
          tone="warning"
          message="No hay torneos cargados. Cree un torneo en la sección Torneos antes de registrar equipos y listas de buena fe."
        />
      ) : null}

      <div className="module-toolbar" aria-label="Secciones de Equipos y Jugadores">
        <div className="subnav-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'equipos'}
            className={`subnav-tab ${activeTab === 'equipos' ? 'is-active' : ''}`}
            onClick={() => switchTab('equipos')}
          >
            <Users size={16} />
            <span>Equipos registrados</span>
            <span className="subnav-count tabular-nums">{equipos.length}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'registrar'}
            className={`subnav-tab ${activeTab === 'registrar' ? 'is-active' : ''}`}
            onClick={() => {
              setEquipoEnEdicion(null);
              switchTab('registrar');
            }}
          >
            <PlusCircle size={16} />
            <span>{equipoEnEdicion ? 'Editar equipo' : 'Registrar equipo'}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'jugadores'}
            className={`subnav-tab ${activeTab === 'jugadores' ? 'is-active' : ''}`}
            onClick={() => switchTab('jugadores')}
          >
            <UserCheck size={16} />
            <span>Jugadores</span>
            <span className="subnav-count tabular-nums">{totalJugadores}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'listas'}
            className={`subnav-tab ${activeTab === 'listas' ? 'is-active' : ''}`}
            onClick={() => switchTab('listas')}
          >
            <ClipboardList size={16} />
            <span>Listas de buena fe</span>
            <span className="subnav-count tabular-nums">{totalListasConJugadores}</span>
          </button>
        </div>

        <select
          className="form-select"
          style={{ maxWidth: '280px' }}
          value={torneoId || ''}
          onChange={(e) => {
            setTorneoSeleccionadoId(e.target.value);
            setSelectedListaEquipoId(null);
            setEquipoEnEdicion(null);
          }}
          aria-label="Seleccionar torneo"
        >
          {torneos.length === 0 ? <option value="">Sin torneos</option> : null}
          {torneos.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nombre} ({t.temporada}){t.activo ? ' · Activo' : ''}
            </option>
          ))}
        </select>
      </div>

      {activeTab === 'equipos' ? (
        <EquiposRegistradosTab
          equipos={equipos}
          listasPorEquipoId={listasPorEquipoId}
          onIrARegistrar={() => {
            setEquipoEnEdicion(null);
            switchTab('registrar');
          }}
          onEditarEquipo={handleEditarEquipo}
          onEliminarEquipo={handleEliminarEquipo}
          onAbrirListaEquipo={handleAbrirListaEquipo}
          onExportarEquipo={handleExportarEquipo}
          onExportarTodos={handleExportarTodos}
          onVerAdjunto={setAttachmentPreview}
        />
      ) : null}

      {activeTab === 'registrar' ? (
        <RegistrarEquipoTab
          torneoId={torneoId}
          equipoEnEdicion={equipoEnEdicion}
          listaEquipoEnEdicion={
            equipoEnEdicion ? listasPorEquipoId.get(equipoEnEdicion.id) ?? null : null
          }
          onGuardadoExitoso={(equipoGuardado) => {
            setEquipoEnEdicion(null);
            setSelectedListaEquipoId(equipoGuardado.id);
            setSearchParams({ tab: 'equipos' });
          }}
          onCancelarEdicion={() => {
            setEquipoEnEdicion(null);
            switchTab('equipos');
          }}
          onFeedback={setFeedback}
        />
      ) : null}

      {activeTab === 'jugadores' ? (
        <JugadoresTab
          equipos={equipos}
          listasPorEquipoId={listasPorEquipoId}
          onFeedback={setFeedback}
        />
      ) : null}

      {activeTab === 'listas' ? (
        <ListasBuenaFeTab
          torneoId={torneoId}
          equipos={equipos}
          listasPorEquipoId={listasPorEquipoId}
          selectedEquipoId={selectedListaEquipoId}
          onSelectEquipoId={(id) => {
            setSelectedListaEquipoId(id);
            setSearchParams({ tab: 'listas', equipoId: String(id) });
          }}
          onIrARegistrar={() => {
            setEquipoEnEdicion(null);
            switchTab('registrar');
          }}
          onExportarEquipo={handleExportarEquipo}
          onExportarTodos={handleExportarTodos}
          onVerAdjunto={setAttachmentPreview}
          onFeedback={setFeedback}
        />
      ) : null}

      {attachmentPreview ? (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Respaldo adjunto de ${attachmentPreview.equipo}`}
          onClick={() => setAttachmentPreview(null)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="panel-header">
              <div>
                <h3 className="panel-title">Respaldo adjunto · {attachmentPreview.equipo}</h3>
                <p className="panel-subtitle">{attachmentPreview.nombre || 'Imagen adjunta'}</p>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setAttachmentPreview(null)}
                aria-label="Cerrar vista de respaldo"
              >
                <X size={16} />
              </button>
            </div>
            <div className="modal-body">
              <img
                src={attachmentPreview.dataUrl}
                alt={`Lista de buena fe de ${attachmentPreview.equipo}`}
              />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
