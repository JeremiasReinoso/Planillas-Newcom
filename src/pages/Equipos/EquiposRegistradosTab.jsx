import { useMemo, useState } from 'react';
import {
  ClipboardList,
  Download,
  Eye,
  Pencil,
  Plus,
  Trash2,
  Users,
} from 'lucide-react';
import { CATEGORIAS_OFICIALES, RAMAS_OFICIALES } from '@/utils/constants';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { ORIGIN_LABELS } from './RosterLoaderEditor';

export function EquiposRegistradosTab({
  equipos,
  listasPorEquipoId,
  onIrARegistrar,
  onEditarEquipo,
  onEliminarEquipo,
  onAbrirListaEquipo,
  onExportarEquipo,
  onExportarTodos,
  onVerAdjunto,
}) {
  const [filtroCategoria, setFiltroCategoria] = useState('');
  const [filtroRama, setFiltroRama] = useState('');
  const [busqueda, setBusqueda] = useState('');

  const equiposFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return equipos
      .filter((e) => !filtroCategoria || e.categoria === filtroCategoria)
      .filter((e) => !filtroRama || e.rama === filtroRama)
      .filter(
        (e) =>
          !q ||
          e.nombre.toLowerCase().includes(q) ||
          String(e.club ?? '').toLowerCase().includes(q) ||
          String(e.localidad ?? '').toLowerCase().includes(q)
      )
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }, [equipos, filtroCategoria, filtroRama, busqueda]);

  return (
    <section className="panel" aria-label="Equipos registrados">
      <div className="panel-header">
        <div>
          <h2 className="panel-title">Equipos registrados ({equiposFiltrados.length})</h2>
          <p className="panel-subtitle">
            Cada equipo está vinculado por su identificador único a su lista de buena fe y jugadores
          </p>
        </div>
        <div className="row-actions">
          {equipos.length > 0 ? (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onExportarTodos}
            >
              <Download size={14} />
              <span>Exportar todas (.xlsx)</span>
            </button>
          ) : null}
          <button type="button" className="btn btn-primary btn-sm" onClick={onIrARegistrar}>
            <Plus size={15} />
            <span>Registrar equipo</span>
          </button>
        </div>
      </div>

      <div className="panel-body page-stack">
        <div className="filter-bar">
          <select
            className="form-select"
            style={{ maxWidth: '185px' }}
            value={filtroCategoria}
            onChange={(e) => setFiltroCategoria(e.target.value)}
            aria-label="Filtrar por categoría"
          >
            <option value="">Todas las categorías</option>
            {CATEGORIAS_OFICIALES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            className="form-select"
            style={{ maxWidth: '175px' }}
            value={filtroRama}
            onChange={(e) => setFiltroRama(e.target.value)}
            aria-label="Filtrar por rama"
          >
            <option value="">Todas las ramas</option>
            {RAMAS_OFICIALES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>

          <input
            type="search"
            className="form-input"
            style={{ maxWidth: '280px' }}
            placeholder="Buscar equipo, club o localidad..."
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
          />
        </div>

        {equiposFiltrados.length === 0 ? (
          <div className="empty-state">
            <Users size={22} style={{ marginBottom: '6px' }} />
            <div>
              {equipos.length === 0
                ? 'Todavía no hay equipos registrados en este torneo. Use "Registrar equipo" para cargar un equipo junto con su lista de buena fe.'
                : 'Ningún equipo coincide con los filtros aplicados.'}
            </div>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Equipo</th>
                  <th>Club / Institución</th>
                  <th>División</th>
                  <th>Lista de buena fe</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {equiposFiltrados.map((eq) => {
                  const lista = listasPorEquipoId.get(eq.id) ?? null;
                  const cantJugadores = lista?.jugadores?.length ?? 0;
                  const cantStaff = lista?.cuerpoTecnico?.length ?? 0;
                  const capitan = (lista?.jugadores ?? []).find((j) => j.esCapitan);
                  const origenBadge = lista ? ORIGIN_LABELS[lista.tipoOrigen] ?? null : null;

                  return (
                    <tr key={eq.id}>
                      <td>
                        <strong>{eq.nombre}</strong>
                        <div style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)' }}>
                          ID #{eq.id}
                          {eq.localidad ? ` · ${eq.localidad}` : ''}
                        </div>
                      </td>
                      <td>{eq.club || '—'}</td>
                      <td>
                        <StatusBadge tone="info" label={`${eq.categoria} · ${eq.rama}`} />
                      </td>
                      <td>
                        {cantJugadores > 0 ? (
                          <div>
                            <div className="row-actions">
                              <strong className="tabular-nums">{cantJugadores} jugadores</strong>
                              {cantStaff > 0 ? (
                                <span
                                  className="tabular-nums"
                                  style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}
                                >
                                  · {cantStaff} ofic.
                                </span>
                              ) : null}
                              {origenBadge ? (
                                <StatusBadge tone={origenBadge.tone} label={origenBadge.label} />
                              ) : null}
                            </div>
                            {capitan ? (
                              <div style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)' }}>
                                Capitán: {capitan.apellidoNombre}
                              </div>
                            ) : null}
                          </div>
                        ) : (
                          <StatusBadge tone="warning" label="Sin jugadores cargados" />
                        )}
                      </td>
                      <td>
                        <div className="row-actions">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => onAbrirListaEquipo(eq.id)}
                            title="Consultar o editar lista de buena fe"
                          >
                            <ClipboardList size={14} />
                            <span>Nómina</span>
                          </button>

                          {lista?.archivoAdjunto?.dataUrl ? (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() =>
                                onVerAdjunto({
                                  equipo: eq.nombre,
                                  ...lista.archivoAdjunto,
                                })
                              }
                              title="Ver lista adjunta en papel/imagen"
                            >
                              <Eye size={14} />
                            </button>
                          ) : null}

                          {cantJugadores > 0 ? (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => onExportarEquipo(eq, lista)}
                              title="Exportar lista a Excel (.xlsx)"
                            >
                              <Download size={14} />
                            </button>
                          ) : null}

                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => onEditarEquipo(eq)}
                            aria-label={`Editar ${eq.nombre}`}
                            title="Editar datos y lista del equipo"
                          >
                            <Pencil size={14} />
                          </button>

                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => onEliminarEquipo(eq)}
                            aria-label={`Eliminar ${eq.nombre}`}
                            title="Eliminar equipo"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
