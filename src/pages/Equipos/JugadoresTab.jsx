import { useMemo, useState } from 'react';
import { Check, Pencil, Trash2, UserPlus, X } from 'lucide-react';
import {
  actualizarJugadorDeEquipo,
  agregarJugadorAEquipo,
  eliminarJugadorDeEquipo,
} from '@/services/listasService';
import { CATEGORIAS_OFICIALES, RAMAS_OFICIALES } from '@/utils/constants';
import { StatusBadge } from '@/components/ui/StatusBadge';

const INITIAL_NEW_PLAYER = {
  equipoId: '',
  dorsal: '',
  apellidoNombre: '',
  dni: '',
  esCapitan: false,
  esLibero: false,
};

export function JugadoresTab({ equipos, listasPorEquipoId, onFeedback }) {
  const [filtroEquipoId, setFiltroEquipoId] = useState('');
  const [filtroCategoria, setFiltroCategoria] = useState('');
  const [filtroRama, setFiltroRama] = useState('');
  const [filtroMarca, setFiltroMarca] = useState('');
  const [busqueda, setBusqueda] = useState('');

  const [showAddForm, setShowAddForm] = useState(false);
  const [newPlayer, setNewPlayer] = useState(INITIAL_NEW_PLAYER);
  const [editingKey, setEditingKey] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [busy, setBusy] = useState(false);

  const jugadoresPlanos = useMemo(() => {
    const resultado = [];
    for (const eq of equipos) {
      const lista = listasPorEquipoId.get(eq.id);
      if (!lista?.jugadores) continue;
      for (const j of lista.jugadores) {
        resultado.push({
          ...j,
          equipoId: eq.id,
          equipoNombre: eq.nombre,
          equipoClub: eq.club || '',
          categoria: eq.categoria,
          rama: eq.rama,
        });
      }
    }
    return resultado.sort((a, b) => {
      const cmpEq = a.equipoNombre.localeCompare(b.equipoNombre, 'es');
      if (cmpEq !== 0) return cmpEq;
      return String(a.dorsal ?? '').localeCompare(String(b.dorsal ?? ''), 'es', {
        numeric: true,
      });
    });
  }, [equipos, listasPorEquipoId]);

  const jugadoresFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return jugadoresPlanos
      .filter((j) => !filtroEquipoId || j.equipoId === Number(filtroEquipoId))
      .filter((j) => !filtroCategoria || j.categoria === filtroCategoria)
      .filter((j) => !filtroRama || j.rama === filtroRama)
      .filter((j) => {
        if (filtroMarca === 'capitan') return Boolean(j.esCapitan);
        if (filtroMarca === 'libero') return Boolean(j.esLibero);
        return true;
      })
      .filter(
        (j) =>
          !q ||
          j.apellidoNombre.toLowerCase().includes(q) ||
          String(j.dni ?? '').toLowerCase().includes(q) ||
          String(j.dorsal ?? '').toLowerCase().includes(q) ||
          j.equipoNombre.toLowerCase().includes(q)
      );
  }, [jugadoresPlanos, filtroEquipoId, filtroCategoria, filtroRama, filtroMarca, busqueda]);

  const handleAddPlayer = async (event) => {
    event.preventDefault();
    const targetEquipoId = Number(newPlayer.equipoId || filtroEquipoId);
    if (!targetEquipoId) {
      onFeedback({
        tone: 'danger',
        message: 'Seleccione el equipo al que pertenece el jugador.',
      });
      return;
    }

    setBusy(true);
    try {
      await agregarJugadorAEquipo(targetEquipoId, newPlayer);
      const eq = equipos.find((e) => e.id === targetEquipoId);
      onFeedback({
        tone: 'success',
        message: `Jugador "${newPlayer.apellidoNombre}" agregado a ${eq?.nombre ?? 'equipo'}.`,
      });
      setNewPlayer((prev) => ({
        ...INITIAL_NEW_PLAYER,
        equipoId: String(targetEquipoId),
      }));
      setShowAddForm(false);
    } catch (err) {
      onFeedback({
        tone: 'danger',
        message: err?.message || 'No se pudo agregar el jugador.',
      });
    } finally {
      setBusy(false);
    }
  };

  const startEdit = (jugador) => {
    setEditingKey(`${jugador.equipoId}:${jugador.id}`);
    setEditForm({
      dorsal: jugador.dorsal ?? '',
      apellidoNombre: jugador.apellidoNombre ?? '',
      dni: jugador.dni ?? '',
      esCapitan: Boolean(jugador.esCapitan),
      esLibero: Boolean(jugador.esLibero),
    });
  };

  const cancelEdit = () => {
    setEditingKey(null);
    setEditForm(null);
  };

  const saveEdit = async (jugador) => {
    if (!editForm) return;
    setBusy(true);
    try {
      await actualizarJugadorDeEquipo(jugador.equipoId, jugador.id, editForm);
      onFeedback({
        tone: 'success',
        message: `Datos de "${editForm.apellidoNombre}" actualizados en ${jugador.equipoNombre}.`,
      });
      cancelEdit();
    } catch (err) {
      onFeedback({
        tone: 'danger',
        message: err?.message || 'No se pudo actualizar el jugador.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (jugador) => {
    if (
      !window.confirm(
        `¿Eliminar a "${jugador.apellidoNombre}" de la lista de buena fe de "${jugador.equipoNombre}"?`
      )
    ) {
      return;
    }

    setBusy(true);
    try {
      await eliminarJugadorDeEquipo(jugador.equipoId, jugador.id);
      onFeedback({
        tone: 'info',
        message: `Jugador "${jugador.apellidoNombre}" eliminado de ${jugador.equipoNombre}.`,
      });
    } catch (err) {
      onFeedback({
        tone: 'danger',
        message: err?.message || 'No se pudo eliminar el jugador.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page-stack">
      <section className="panel" aria-label="Padrón de jugadores por equipo">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              Jugadores registrados ({jugadoresFiltrados.length} de {jugadoresPlanos.length})
            </h2>
            <p className="panel-subtitle">
              Cada jugador está vinculado al identificador único de su equipo correspondiente
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => {
              setNewPlayer((prev) => ({
                ...prev,
                equipoId: prev.equipoId || filtroEquipoId || String(equipos[0]?.id ?? ''),
              }));
              setShowAddForm((v) => !v);
            }}
            disabled={equipos.length === 0}
          >
            <UserPlus size={15} />
            <span>{showAddForm ? 'Cerrar alta rápida' : 'Agregar jugador'}</span>
          </button>
        </div>

        <div className="panel-body page-stack">
          {showAddForm ? (
            <form
              onSubmit={handleAddPlayer}
              className="panel"
              style={{ backgroundColor: '#fbfcfd', padding: '16px' }}
            >
              <div className="form-grid form-grid--3">
                <div className="form-field">
                  <label className="form-label">Equipo destino *</label>
                  <select
                    className="form-select"
                    value={newPlayer.equipoId}
                    onChange={(e) =>
                      setNewPlayer((p) => ({ ...p, equipoId: e.target.value }))
                    }
                    required
                  >
                    <option value="">Seleccionar equipo...</option>
                    {equipos.map((eq) => (
                      <option key={eq.id} value={eq.id}>
                        {eq.nombre} ({eq.categoria} · {eq.rama})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label className="form-label">Apellido y Nombre *</label>
                  <input
                    type="text"
                    className="form-input"
                    value={newPlayer.apellidoNombre}
                    onChange={(e) =>
                      setNewPlayer((p) => ({ ...p, apellidoNombre: e.target.value }))
                    }
                    placeholder="Apellido y nombre"
                    required
                  />
                </div>

                <div className="form-field">
                  <label className="form-label">Dorsal / Camiseta</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    className="form-input tabular-nums"
                    value={newPlayer.dorsal}
                    onChange={(e) =>
                      setNewPlayer((p) => ({
                        ...p,
                        dorsal: e.target.value.replace(/[^\d]/g, ''),
                      }))
                    }
                    placeholder="Ej: 10"
                  />
                </div>

                <div className="form-field">
                  <label className="form-label">DNI / Documento</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    className="form-input tabular-nums"
                    value={newPlayer.dni}
                    onChange={(e) => setNewPlayer((p) => ({ ...p, dni: e.target.value }))}
                    placeholder="Opcional"
                  />
                </div>

                <div className="form-field" style={{ justifyContent: 'flex-end' }}>
                  <div className="row-actions" style={{ paddingBottom: '8px' }}>
                    <label className="form-checkbox-row">
                      <input
                        type="checkbox"
                        checked={newPlayer.esCapitan}
                        onChange={(e) =>
                          setNewPlayer((p) => ({ ...p, esCapitan: e.target.checked }))
                        }
                      />
                      <span>Capitán</span>
                    </label>
                    <label className="form-checkbox-row" style={{ marginLeft: '10px' }}>
                      <input
                        type="checkbox"
                        checked={newPlayer.esLibero}
                        onChange={(e) =>
                          setNewPlayer((p) => ({ ...p, esLibero: e.target.checked }))
                        }
                      />
                      <span>Líbero</span>
                    </label>
                  </div>
                </div>

                <div className="form-field" style={{ justifyContent: 'flex-end' }}>
                  <div className="form-actions">
                    <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
                      <Check size={14} />
                      <span>Guardar jugador</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setShowAddForm(false)}
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              </div>
            </form>
          ) : null}

          <div className="filter-bar">
            <select
              className="form-select"
              style={{ maxWidth: '240px' }}
              value={filtroEquipoId}
              onChange={(e) => setFiltroEquipoId(e.target.value)}
              aria-label="Filtrar por equipo"
            >
              <option value="">Todos los equipos ({equipos.length})</option>
              {equipos.map((eq) => (
                <option key={eq.id} value={eq.id}>
                  {eq.nombre} ({eq.categoria} · {eq.rama})
                </option>
              ))}
            </select>

            <select
              className="form-select"
              style={{ maxWidth: '165px' }}
              value={filtroCategoria}
              onChange={(e) => setFiltroCategoria(e.target.value)}
              aria-label="Filtrar por categoría"
            >
              <option value="">Categorías: Todas</option>
              {CATEGORIAS_OFICIALES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              className="form-select"
              style={{ maxWidth: '165px' }}
              value={filtroRama}
              onChange={(e) => setFiltroRama(e.target.value)}
              aria-label="Filtrar por rama"
            >
              <option value="">Ramas: Todas</option>
              {RAMAS_OFICIALES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>

            <select
              className="form-select"
              style={{ maxWidth: '165px' }}
              value={filtroMarca}
              onChange={(e) => setFiltroMarca(e.target.value)}
              aria-label="Filtrar por función"
            >
              <option value="">Todos los roles</option>
              <option value="capitan">Solo capitanes</option>
              <option value="libero">Solo líberos</option>
            </select>

            <input
              type="search"
              className="form-input"
              style={{ maxWidth: '240px' }}
              placeholder="Buscar nombre, DNI o dorsal..."
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
            />
          </div>

          {jugadoresFiltrados.length === 0 ? (
            <div className="empty-state">
              {equipos.length === 0
                ? 'Registre primero un equipo y su lista de buena fe para consultar jugadores.'
                : 'No se encontraron jugadores con los filtros seleccionados.'}
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th style={{ width: '80px' }}>Dorsal</th>
                    <th>Apellido y Nombre</th>
                    <th style={{ width: '130px' }}>DNI</th>
                    <th>Marca</th>
                    <th>Equipo vinculado</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {jugadoresFiltrados.map((j) => {
                    const rowKey = `${j.equipoId}:${j.id}`;
                    const isEditing = editingKey === rowKey;

                    return (
                      <tr key={rowKey}>
                        <td className="tabular-nums">
                          {isEditing ? (
                            <input
                              type="text"
                              inputMode="numeric"
                              className="form-input form-input--compact tabular-nums"
                              value={editForm.dorsal}
                              onChange={(e) =>
                                setEditForm((p) => ({
                                  ...p,
                                  dorsal: e.target.value.replace(/[^\d]/g, ''),
                                }))
                              }
                            />
                          ) : (
                            <strong>{j.dorsal || '—'}</strong>
                          )}
                        </td>
                        <td>
                          {isEditing ? (
                            <input
                              type="text"
                              className="form-input form-input--compact"
                              value={editForm.apellidoNombre}
                              onChange={(e) =>
                                setEditForm((p) => ({ ...p, apellidoNombre: e.target.value }))
                              }
                            />
                          ) : (
                            <strong>{j.apellidoNombre}</strong>
                          )}
                        </td>
                        <td className="tabular-nums">
                          {isEditing ? (
                            <input
                              type="text"
                              className="form-input form-input--compact tabular-nums"
                              value={editForm.dni}
                              onChange={(e) =>
                                setEditForm((p) => ({ ...p, dni: e.target.value }))
                              }
                            />
                          ) : (
                            j.dni || '—'
                          )}
                        </td>
                        <td>
                          {isEditing ? (
                            <div className="row-actions">
                              <label className="form-checkbox-row" style={{ fontSize: '0.8rem' }}>
                                <input
                                  type="checkbox"
                                  checked={editForm.esCapitan}
                                  onChange={(e) =>
                                    setEditForm((p) => ({ ...p, esCapitan: e.target.checked }))
                                  }
                                />
                                <span>Cap</span>
                              </label>
                              <label className="form-checkbox-row" style={{ fontSize: '0.8rem' }}>
                                <input
                                  type="checkbox"
                                  checked={editForm.esLibero}
                                  onChange={(e) =>
                                    setEditForm((p) => ({ ...p, esLibero: e.target.checked }))
                                  }
                                />
                                <span>Líb</span>
                              </label>
                            </div>
                          ) : (
                            <div className="row-actions">
                              {j.esCapitan ? <StatusBadge tone="info" label="Capitán" /> : null}
                              {j.esLibero ? <StatusBadge tone="warning" label="Líbero" /> : null}
                              {!j.esCapitan && !j.esLibero ? (
                                <span style={{ color: 'var(--color-text-muted)' }}>—</span>
                              ) : null}
                            </div>
                          )}
                        </td>
                        <td>
                          <div>
                            <strong>{j.equipoNombre}</strong>
                            <span
                              style={{
                                marginLeft: '6px',
                                fontSize: '0.76rem',
                                color: 'var(--color-text-muted)',
                              }}
                            >
                              (ID #{j.equipoId})
                            </span>
                          </div>
                          <div style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)' }}>
                            {j.categoria} · {j.rama}
                            {j.equipoClub ? ` · ${j.equipoClub}` : ''}
                          </div>
                        </td>
                        <td>
                          {isEditing ? (
                            <div className="row-actions">
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => saveEdit(j)}
                                disabled={busy}
                                title="Guardar cambios"
                              >
                                <Check size={14} />
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={cancelEdit}
                                title="Cancelar"
                              >
                                <X size={14} />
                              </button>
                            </div>
                          ) : (
                            <div className="row-actions">
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => startEdit(j)}
                                aria-label={`Editar ${j.apellidoNombre}`}
                              >
                                <Pencil size={14} />
                              </button>
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                onClick={() => handleDelete(j)}
                                aria-label={`Eliminar ${j.apellidoNombre}`}
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          )}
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
    </div>
  );
}
