import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { Users, Plus, Pencil, Trash2, Save, FileSpreadsheet, UserPlus } from 'lucide-react';
import { db, generateSyncId } from '@/database/db';
import { eliminarEquipo, guardarEquipo } from '@/services/equiposService';
import { guardarListaBuenaFe } from '@/services/listasService';
import { CATEGORIAS_OFICIALES, RAMAS_OFICIALES, ROLES_OFICIALES } from '@/utils/constants';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { AlertBanner } from '@/components/ui/AlertBanner';

const INITIAL_TEAM_FORM = {
  nombre: '',
  categoria: CATEGORIAS_OFICIALES[0],
  rama: RAMAS_OFICIALES[0],
  localidad: '',
};

export function EquiposPage() {
  const torneos = useLiveQuery(() => db.torneos.toArray(), []) ?? [];
  const torneoActivo = torneos.find((t) => Boolean(t.activo)) ?? torneos[0] ?? null;

  const [torneoSeleccionadoId, setTorneoSeleccionadoId] = useState('');
  const torneoId = Number(torneoSeleccionadoId || torneoActivo?.id || 0);

  const equipos =
    useLiveQuery(
      () => (torneoId ? db.equipos.where('torneoId').equals(torneoId).toArray() : []),
      [torneoId]
    ) ?? [];

  const listas =
    useLiveQuery(
      () => (torneoId ? db.listasBuenaFe.where('torneoId').equals(torneoId).toArray() : []),
      [torneoId]
    ) ?? [];

  const [filtroCategoria, setFiltroCategoria] = useState('');
  const [filtroRama, setFiltroRama] = useState('');
  const [busqueda, setBusqueda] = useState('');

  const [teamForm, setTeamForm] = useState(INITIAL_TEAM_FORM);
  const [editingTeamId, setEditingTeamId] = useState(null);
  const [selectedTeamId, setSelectedTeamId] = useState(null);

  const [editingListaId, setEditingListaId] = useState(null);
  const [jugadores, setJugadores] = useState([]);
  const [cuerpoTecnico, setCuerpoTecnico] = useState([]);
  const [feedback, setFeedback] = useState(null);
  const [saving, setSaving] = useState(false);

  const equiposFiltrados = useMemo(() => {
    return equipos
      .filter((e) => (!filtroCategoria || e.categoria === filtroCategoria))
      .filter((e) => (!filtroRama || e.rama === filtroRama))
      .filter((e) =>
        !busqueda.trim() || e.nombre.toLowerCase().includes(busqueda.trim().toLowerCase())
      )
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }, [equipos, filtroCategoria, filtroRama, busqueda]);

  const selectedTeam = equipos.find((e) => e.id === selectedTeamId) ?? null;

  const listasDelEquipo = useMemo(
    () => listas.filter((l) => l.equipoId === selectedTeamId),
    [listas, selectedTeamId]
  );

  useEffect(() => {
    if (!selectedTeamId) {
      setEditingListaId(null);
      setJugadores([]);
      setCuerpoTecnico([]);
      return;
    }
    const latest = listas.find((l) => l.equipoId === selectedTeamId) ?? null;
    setEditingListaId(latest?.id ?? null);
    setJugadores(latest?.jugadores ? JSON.parse(JSON.stringify(latest.jugadores)) : []);
    setCuerpoTecnico(
      latest?.cuerpoTecnico ? JSON.parse(JSON.stringify(latest.cuerpoTecnico)) : []
    );
  }, [selectedTeamId, listas]);

  const handleSaveTeam = async (event) => {
    event.preventDefault();
    if (!torneoId) {
      setFeedback({ tone: 'danger', message: 'Cree o seleccione un torneo primero.' });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const saved = await guardarEquipo({ ...teamForm, torneoId }, editingTeamId);
      setFeedback({
        tone: 'success',
        message: editingTeamId
          ? `Equipo "${saved.nombre}" actualizado.`
          : `Equipo "${saved.nombre}" registrado.`,
      });
      setTeamForm(INITIAL_TEAM_FORM);
      setEditingTeamId(null);
      setSelectedTeamId(saved.id);
    } catch (err) {
      setFeedback({ tone: 'danger', message: err?.message || 'No se pudo guardar el equipo.' });
    } finally {
      setSaving(false);
    }
  };

  const handleEditTeam = (equipo) => {
    setEditingTeamId(equipo.id);
    setTeamForm({
      nombre: equipo.nombre ?? '',
      categoria: equipo.categoria ?? CATEGORIAS_OFICIALES[0],
      rama: equipo.rama ?? RAMAS_OFICIALES[0],
      localidad: equipo.localidad ?? '',
    });
  };

  const handleDeleteTeam = async (equipo) => {
    if (!window.confirm(`¿Eliminar el equipo "${equipo.nombre}" y sus listas asociadas?`)) return;
    setFeedback(null);
    try {
      await eliminarEquipo(equipo.id);
      if (selectedTeamId === equipo.id) setSelectedTeamId(null);
      if (editingTeamId === equipo.id) {
        setEditingTeamId(null);
        setTeamForm(INITIAL_TEAM_FORM);
      }
      setFeedback({ tone: 'info', message: `Equipo "${equipo.nombre}" eliminado.` });
    } catch (err) {
      setFeedback({ tone: 'danger', message: err?.message || 'No se pudo eliminar el equipo.' });
    }
  };

  const addJugadorRow = () => {
    setJugadores((prev) => [
      ...prev,
      {
        id: generateSyncId(),
        dorsal: '',
        apellidoNombre: '',
        dni: '',
        esCapitan: false,
        esLibero: false,
      },
    ]);
  };

  const updateJugadorRow = (id, field, value) => {
    setJugadores((prev) =>
      prev.map((j) => {
        if (field === 'esCapitan' && value === true) {
          return j.id === id ? { ...j, esCapitan: true } : { ...j, esCapitan: false };
        }
        return j.id === id ? { ...j, [field]: value } : j;
      })
    );
  };

  const removeJugadorRow = (id) => {
    setJugadores((prev) => prev.filter((j) => j.id !== id));
  };

  const addStaffRow = () => {
    setCuerpoTecnico((prev) => [
      ...prev,
      { id: generateSyncId(), rol: 'DT', apellidoNombre: '', dni: '' },
    ]);
  };

  const updateStaffRow = (id, field, value) => {
    setCuerpoTecnico((prev) => prev.map((ct) => (ct.id === id ? { ...ct, [field]: value } : ct)));
  };

  const removeStaffRow = (id) => {
    setCuerpoTecnico((prev) => prev.filter((ct) => ct.id !== id));
  };

  const handleSaveRoster = async () => {
    if (!selectedTeam) return;
    setSaving(true);
    setFeedback(null);
    try {
      const saved = await guardarListaBuenaFe(
        {
          torneoId,
          equipoId: selectedTeam.id,
          nombreArchivo: editingListaId ? undefined : 'Carga manual',
          jugadores,
          cuerpoTecnico,
        },
        editingListaId
      );
      setEditingListaId(saved.id);
      setFeedback({
        tone: 'success',
        message: `Nómina de "${selectedTeam.nombre}" guardada (${saved.jugadores.length} jugadores).`,
      });
    } catch (err) {
      setFeedback({ tone: 'danger', message: err?.message || 'No se pudo guardar la nómina.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="page-stack">
      <AlertBanner
        tone={feedback?.tone}
        message={feedback?.message}
        onClose={() => setFeedback(null)}
      />

      <section className="panel" aria-label="Filtros y registro de equipos">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Equipos por torneo, categoría y rama</h2>
            <p className="panel-subtitle">
              Evita duplicados en la misma categoría y rama; cada equipo conserva su lista de buena fe
            </p>
          </div>
          <Link to="/listas-buena-fe" className="btn btn-secondary btn-sm">
            <FileSpreadsheet size={15} />
            <span>Importar lista (Excel / PDF / Word / Foto)</span>
          </Link>
        </div>
        <div className="panel-body page-stack">
          <div className="filter-bar">
            <select
              className="form-select"
              style={{ maxWidth: '280px' }}
              value={torneoId || ''}
              onChange={(e) => {
                setTorneoSeleccionadoId(e.target.value);
                setSelectedTeamId(null);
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

            <select
              className="form-select"
              style={{ maxWidth: '170px' }}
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
              style={{ maxWidth: '170px' }}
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
              style={{ maxWidth: '240px' }}
              placeholder="Buscar equipo..."
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
            />
          </div>

          <form onSubmit={handleSaveTeam} className="form-grid form-grid--3">
            <div className="form-field">
              <label htmlFor="equipo-nombre" className="form-label">
                Nombre del equipo *
              </label>
              <input
                id="equipo-nombre"
                type="text"
                className="form-input"
                value={teamForm.nombre}
                onChange={(e) => setTeamForm((p) => ({ ...p, nombre: e.target.value }))}
                placeholder="Ej: Club Deportivo Sur"
                required
              />
            </div>

            <div className="form-field">
              <label htmlFor="equipo-cat" className="form-label">
                Categoría *
              </label>
              <select
                id="equipo-cat"
                className="form-select"
                value={teamForm.categoria}
                onChange={(e) => setTeamForm((p) => ({ ...p, categoria: e.target.value }))}
              >
                {CATEGORIAS_OFICIALES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="equipo-rama" className="form-label">
                Rama *
              </label>
              <select
                id="equipo-rama"
                className="form-select"
                value={teamForm.rama}
                onChange={(e) => setTeamForm((p) => ({ ...p, rama: e.target.value }))}
              >
                {RAMAS_OFICIALES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="equipo-loc" className="form-label">
                Localidad
              </label>
              <input
                id="equipo-loc"
                type="text"
                className="form-input"
                value={teamForm.localidad}
                onChange={(e) => setTeamForm((p) => ({ ...p, localidad: e.target.value }))}
                placeholder="Opcional"
              />
            </div>

            <div className="form-field" style={{ justifyContent: 'flex-end' }}>
              <div className="form-actions">
                <button type="submit" className="btn btn-primary" disabled={saving || !torneoId}>
                  <Plus size={16} />
                  <span>{editingTeamId ? 'Guardar equipo' : 'Registrar equipo'}</span>
                </button>
                {editingTeamId ? (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      setEditingTeamId(null);
                      setTeamForm(INITIAL_TEAM_FORM);
                    }}
                  >
                    Cancelar
                  </button>
                ) : null}
              </div>
            </div>
          </form>
        </div>
      </section>

      <div className="two-col-grid">
        <section className="panel" aria-label="Listado de equipos">
          <div className="panel-header">
            <div>
              <h3 className="panel-title">Equipos ({equiposFiltrados.length})</h3>
              <p className="panel-subtitle">Haga clic en un equipo para editar su plantel</p>
            </div>
            <Users size={18} color="var(--color-text-muted)" aria-hidden="true" />
          </div>
          <div className="panel-body">
            {equiposFiltrados.length === 0 ? (
              <div className="empty-state">No hay equipos que coincidan con el filtro actual.</div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Equipo</th>
                      <th>División</th>
                      <th>Plantel</th>
                      <th>Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {equiposFiltrados.map((eq) => {
                      const listaEq = listas.find((l) => l.equipoId === eq.id);
                      const isSelected = eq.id === selectedTeamId;
                      return (
                        <tr
                          key={eq.id}
                          className={isSelected ? 'is-selected' : ''}
                          onClick={() => setSelectedTeamId(eq.id)}
                          style={{ cursor: 'pointer' }}
                        >
                          <td>
                            <strong>{eq.nombre}</strong>
                            {eq.localidad ? (
                              <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
                                {eq.localidad}
                              </div>
                            ) : null}
                          </td>
                          <td>
                            <StatusBadge tone="info" label={`${eq.categoria} · ${eq.rama}`} />
                          </td>
                          <td className="tabular-nums">
                            {listaEq ? `${listaEq.jugadores?.length ?? 0} jug.` : 'Sin lista'}
                          </td>
                          <td onClick={(e) => e.stopPropagation()}>
                            <div className="row-actions">
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => handleEditTeam(eq)}
                                aria-label={`Editar ${eq.nombre}`}
                              >
                                <Pencil size={14} />
                              </button>
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                onClick={() => handleDeleteTeam(eq)}
                                aria-label={`Eliminar ${eq.nombre}`}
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

        <section className="panel" aria-label="Editor de plantel y cuerpo técnico">
          <div className="panel-header">
            <div>
              <h3 className="panel-title">
                {selectedTeam
                  ? `Plantel de ${selectedTeam.nombre} (${selectedTeam.categoria} · ${selectedTeam.rama})`
                  : 'Editor de lista de buena fe'}
              </h3>
              <p className="panel-subtitle">
                {selectedTeam
                  ? 'Edite jugadores, dorsales, capitán, líbero y cuerpo técnico'
                  : 'Seleccione un equipo de la tabla izquierda'}
              </p>
            </div>
            {selectedTeam ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={handleSaveRoster}
                disabled={saving}
              >
                <Save size={15} />
                <span>Guardar plantel</span>
              </button>
            ) : null}
          </div>

          <div className="panel-body page-stack">
            {!selectedTeam ? (
              <div className="empty-state">
                Seleccione un equipo para gestionar sus jugadores y cuerpo técnico.
              </div>
            ) : (
              <>
                {listasDelEquipo.length > 1 ? (
                  <div className="form-field">
                    <label htmlFor="select-lista-equipo" className="form-label">
                      Versión de lista de buena fe
                    </label>
                    <select
                      id="select-lista-equipo"
                      className="form-select"
                      value={editingListaId ?? ''}
                      onChange={(e) => {
                        const l = listasDelEquipo.find(
                          (item) => item.id === Number(e.target.value)
                        );
                        setEditingListaId(l?.id ?? null);
                        setJugadores(l?.jugadores ? JSON.parse(JSON.stringify(l.jugadores)) : []);
                        setCuerpoTecnico(
                          l?.cuerpoTecnico ? JSON.parse(JSON.stringify(l.cuerpoTecnico)) : []
                        );
                      }}
                    >
                      {listasDelEquipo.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.nombreArchivo || 'Lista'} ({l.jugadores?.length ?? 0} jug.)
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}

                <div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: '10px',
                    }}
                  >
                    <strong style={{ fontSize: '0.9rem' }}>
                      Jugadores ({jugadores.length})
                    </strong>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={addJugadorRow}
                    >
                      <UserPlus size={14} />
                      <span>Agregar jugador</span>
                    </button>
                  </div>

                  {jugadores.length === 0 ? (
                    <div className="empty-state">
                      Sin jugadores cargados. Agregue filas manualmente o importe desde Excel.
                    </div>
                  ) : (
                    <div className="table-wrap">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th style={{ width: '74px' }}>Dorsal</th>
                            <th>Apellido y Nombre *</th>
                            <th style={{ width: '115px' }}>DNI</th>
                            <th style={{ width: '58px' }}>Cap.</th>
                            <th style={{ width: '58px' }}>Líb.</th>
                            <th style={{ width: '48px' }}></th>
                          </tr>
                        </thead>
                        <tbody>
                          {jugadores.map((j) => (
                            <tr key={j.id}>
                              <td>
                                <input
                                  type="text"
                                  className="form-input form-input--compact tabular-nums"
                                  value={j.dorsal}
                                  onChange={(e) =>
                                    updateJugadorRow(
                                      j.id,
                                      'dorsal',
                                      e.target.value.replace(/[^\d]/g, '')
                                    )
                                  }
                                  placeholder="N°"
                                />
                              </td>
                              <td>
                                <input
                                  type="text"
                                  className="form-input form-input--compact"
                                  value={j.apellidoNombre}
                                  onChange={(e) =>
                                    updateJugadorRow(j.id, 'apellidoNombre', e.target.value)
                                  }
                                  placeholder="Apellido y nombre"
                                />
                              </td>
                              <td>
                                <input
                                  type="text"
                                  className="form-input form-input--compact tabular-nums"
                                  value={j.dni}
                                  onChange={(e) => updateJugadorRow(j.id, 'dni', e.target.value)}
                                  placeholder="DNI"
                                />
                              </td>
                              <td>
                                <input
                                  type="checkbox"
                                  checked={Boolean(j.esCapitan)}
                                  onChange={(e) =>
                                    updateJugadorRow(j.id, 'esCapitan', e.target.checked)
                                  }
                                  aria-label="Capitán"
                                />
                              </td>
                              <td>
                                <input
                                  type="checkbox"
                                  checked={Boolean(j.esLibero)}
                                  onChange={(e) =>
                                    updateJugadorRow(j.id, 'esLibero', e.target.checked)
                                  }
                                  aria-label="Líbero"
                                />
                              </td>
                              <td>
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  onClick={() => removeJugadorRow(j.id)}
                                  aria-label="Quitar jugador"
                                >
                                  <Trash2 size={13} />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: '10px',
                    }}
                  >
                    <strong style={{ fontSize: '0.9rem' }}>
                      Cuerpo técnico y responsables ({cuerpoTecnico.length})
                    </strong>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={addStaffRow}>
                      <Plus size={14} />
                      <span>Agregar oficial</span>
                    </button>
                  </div>

                  {cuerpoTecnico.length === 0 ? (
                    <div className="empty-state">Sin oficiales técnicos registrados.</div>
                  ) : (
                    <div className="table-wrap">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th style={{ width: '150px' }}>Rol</th>
                            <th>Apellido y Nombre</th>
                            <th style={{ width: '120px' }}>DNI</th>
                            <th style={{ width: '48px' }}></th>
                          </tr>
                        </thead>
                        <tbody>
                          {cuerpoTecnico.map((ct) => (
                            <tr key={ct.id}>
                              <td>
                                <select
                                  className="form-select form-select--compact"
                                  value={ct.rol}
                                  onChange={(e) => updateStaffRow(ct.id, 'rol', e.target.value)}
                                >
                                  {ROLES_OFICIALES.map((r) => (
                                    <option key={r.codigo} value={r.codigo}>
                                      {r.codigo} · {r.etiqueta}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td>
                                <input
                                  type="text"
                                  className="form-input form-input--compact"
                                  value={ct.apellidoNombre}
                                  onChange={(e) =>
                                    updateStaffRow(ct.id, 'apellidoNombre', e.target.value)
                                  }
                                  placeholder="Apellido y nombre"
                                />
                              </td>
                              <td>
                                <input
                                  type="text"
                                  className="form-input form-input--compact tabular-nums"
                                  value={ct.dni}
                                  onChange={(e) => updateStaffRow(ct.id, 'dni', e.target.value)}
                                  placeholder="DNI"
                                />
                              </td>
                              <td>
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  onClick={() => removeStaffRow(ct.id)}
                                  aria-label="Quitar oficial"
                                >
                                  <Trash2 size={13} />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
