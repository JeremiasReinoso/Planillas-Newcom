import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { CalendarDays, Plus, Pencil, Trash2, FileText, Download, RotateCcw } from 'lucide-react';
import { db } from '@/database/db';
import { NOMBRE_ARCHIVO_EXCEL_OFICIAL } from '@/excel/planillaExcelGenerator';
import {
  construirNombreArchivoPlanillaPdf,
  descargarPlanillaPdfOficial,
  generarPlanillaOficialPdfBytes,
} from '@/pdf/planillaGenerator';
import {
  eliminarPartido,
  guardarPartido,
  registrarPlanillaGenerada,
} from '@/services/partidosService';
import { CATEGORIAS_OFICIALES, ESTADOS_PARTIDO, RAMAS_OFICIALES } from '@/utils/constants';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { AlertBanner } from '@/components/ui/AlertBanner';

const EMPTY_ARRAY = [];

const INITIAL_MATCH_FORM = {
  categoria: CATEGORIAS_OFICIALES[0],
  rama: RAMAS_OFICIALES[0],
  numeroPartido: '',
  zona: '',
  cancha: '',
  fecha: '',
  hora: '',
  ciudad: '',
  equipoAId: '',
  equipoBId: '',
  listaAId: '',
  listaBId: '',
  estado: 'pendiente',
};

export function PartidosPage() {
  const torneos = useLiveQuery(() => db.torneos.toArray(), []) ?? EMPTY_ARRAY;
  const torneoActivo = torneos.find((t) => Boolean(t.activo)) ?? torneos[0] ?? null;

  const [torneoSeleccionadoId, setTorneoSeleccionadoId] = useState('');
  const torneoId = Number(torneoSeleccionadoId || torneoActivo?.id || 0);

  const equipos =
    useLiveQuery(
      () => (torneoId ? db.equipos.where('torneoId').equals(torneoId).toArray() : []),
      [torneoId]
    ) ?? EMPTY_ARRAY;

  const listas =
    useLiveQuery(() => db.listasBuenaFe.toArray(), []) ?? EMPTY_ARRAY;

  const partidos =
    useLiveQuery(
      () => (torneoId ? db.partidos.where('torneoId').equals(torneoId).toArray() : []),
      [torneoId]
    ) ?? EMPTY_ARRAY;

  const [form, setForm] = useState(INITIAL_MATCH_FORM);
  const [filtrarPorDivision, setFiltrarPorDivision] = useState(true);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const equiposDisponibles = useMemo(() => {
    const base = filtrarPorDivision
      ? equipos.filter((e) => e.categoria === form.categoria && e.rama === form.rama)
      : equipos;
    return [...base].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }, [equipos, filtrarPorDivision, form.categoria, form.rama]);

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

  const listaAutoA = form.equipoAId ? listasPorEquipoId.get(Number(form.equipoAId)) ?? null : null;
  const listaAutoB = form.equipoBId ? listasPorEquipoId.get(Number(form.equipoBId)) ?? null : null;

  const equipoPorId = useMemo(() => {
    const map = new Map();
    equipos.forEach((e) => map.set(e.id, e));
    return map;
  }, [equipos]);

  const handleSelectEquipo = (side, value) => {
    const eqId = Number(value);
    const listaVinculada = eqId ? listasPorEquipoId.get(eqId) ?? null : null;
    const defaultListaId = listaVinculada?.id ? String(listaVinculada.id) : '';

    if (side === 'A') {
      setForm((prev) => ({ ...prev, equipoAId: value, listaAId: defaultListaId }));
    } else {
      setForm((prev) => ({ ...prev, equipoBId: value, listaBId: defaultListaId }));
    }
  };

  const resetForm = () => {
    setForm(INITIAL_MATCH_FORM);
    setEditingId(null);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!torneoId) {
      setFeedback({ tone: 'danger', message: 'Cree o seleccione un torneo primero.' });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const torneoObj = torneos.find((t) => t.id === torneoId);
      const saved = await guardarPartido(
        {
          ...form,
          listaAId: listaAutoA?.id ?? (form.listaAId || null),
          listaBId: listaAutoB?.id ?? (form.listaBId || null),
          ciudad: form.ciudad || torneoObj?.localidad || '',
          torneoId,
        },
        editingId
      );
      setFeedback({
        tone: 'success',
        message: editingId
          ? 'Partido actualizado correctamente.'
          : `Partido ${saved.numeroPartido ? `N° ${saved.numeroPartido} ` : ''}registrado correctamente.`,
      });
      resetForm();
    } catch (err) {
      setFeedback({ tone: 'danger', message: err?.message || 'No se pudo guardar el partido.' });
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (partido) => {
    setEditingId(partido.id);
    setForm({
      categoria: partido.categoria ?? CATEGORIAS_OFICIALES[0],
      rama: partido.rama ?? RAMAS_OFICIALES[0],
      numeroPartido: partido.numeroPartido ?? '',
      zona: partido.zona ?? '',
      cancha: partido.cancha ?? '',
      fecha: partido.fecha ?? '',
      hora: partido.hora ?? '',
      ciudad: partido.ciudad ?? '',
      equipoAId: partido.equipoAId ? String(partido.equipoAId) : '',
      equipoBId: partido.equipoBId ? String(partido.equipoBId) : '',
      listaAId: partido.listaAId ? String(partido.listaAId) : '',
      listaBId: partido.listaBId ? String(partido.listaBId) : '',
      estado: partido.estado ?? 'pendiente',
    });
    setFeedback(null);
  };

  const handleDelete = async (partido) => {
    if (!window.confirm('¿Eliminar este partido y su historial de planillas generadas?')) return;
    setFeedback(null);
    try {
      await eliminarPartido(partido.id);
      if (editingId === partido.id) resetForm();
      setFeedback({ tone: 'info', message: 'Partido eliminado.' });
    } catch (err) {
      setFeedback({ tone: 'danger', message: err?.message || 'No se pudo eliminar el partido.' });
    }
  };

  const handleDescargarPlanillaDirecta = async (partido) => {
    setFeedback(null);
    try {
      const eqA = equipoPorId.get(partido.equipoAId) ?? null;
      const eqB = equipoPorId.get(partido.equipoBId) ?? null;
      const listaA =
        listasPorEquipoId.get(partido.equipoAId) ??
        listas.find((l) => l.id === partido.listaAId) ??
        null;
      const listaB =
        listasPorEquipoId.get(partido.equipoBId) ??
        listas.find((l) => l.id === partido.listaBId) ??
        null;

      const pdfBytes = await generarPlanillaOficialPdfBytes({
        partido,
        listaA,
        listaB,
        equipoA: eqA,
        equipoB: eqB,
      });

      const nombreArchivo = construirNombreArchivoPlanillaPdf({
        equipoA: eqA,
        equipoB: eqB,
      });

      descargarPlanillaPdfOficial(pdfBytes, nombreArchivo);

      await registrarPlanillaGenerada({
        torneoId: partido.torneoId,
        partidoId: partido.id,
        formato: 'PDF',
        plantillaUsada: NOMBRE_ARCHIVO_EXCEL_OFICIAL,
      });

      setFeedback({
        tone: 'success',
        message: `Planilla oficial en PDF "${nombreArchivo}" descargada correctamente.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        message: err?.message || 'No se pudo generar el PDF oficial de la planilla.',
      });
    }
  };

  const partidosOrdenados = useMemo(
    () =>
      [...partidos].sort((a, b) => {
        const fechaCmp = String(a.fecha ?? '').localeCompare(String(b.fecha ?? ''));
        if (fechaCmp !== 0) return fechaCmp;
        return String(a.numeroPartido ?? '').localeCompare(String(b.numeroPartido ?? ''), 'es', {
          numeric: true,
        });
      }),
    [partidos]
  );

  return (
    <div className="page-stack">
      <AlertBanner
        tone={feedback?.tone}
        message={feedback?.message}
        onClose={() => setFeedback(null)}
      />

      <section className="panel" aria-label="Selección manual de partidos">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              {editingId ? 'Editar partido' : 'Seleccionar encuentro manualmente'}
            </h2>
            <p className="panel-subtitle">
              Carga directa de partidos y vinculación con listas de buena fe (sin generación automática de fixtures)
            </p>
          </div>
          <CalendarDays size={18} color="var(--color-text-muted)" aria-hidden="true" />
        </div>

        <div className="panel-body">
          <form onSubmit={handleSubmit} className="form-grid form-grid--3">
            <div className="form-field">
              <label htmlFor="partido-torneo" className="form-label">
                Torneo
              </label>
              <select
                id="partido-torneo"
                className="form-select"
                value={torneoId || ''}
                onChange={(e) => {
                  setTorneoSeleccionadoId(e.target.value);
                  resetForm();
                }}
              >
                {torneos.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nombre} ({t.temporada}){t.activo ? ' · Activo' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="partido-categoria" className="form-label">
                Categoría *
              </label>
              <select
                id="partido-categoria"
                className="form-select"
                value={form.categoria}
                onChange={(e) => setForm((p) => ({ ...p, categoria: e.target.value }))}
              >
                {CATEGORIAS_OFICIALES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="partido-rama" className="form-label">
                Rama *
              </label>
              <select
                id="partido-rama"
                className="form-select"
                value={form.rama}
                onChange={(e) => setForm((p) => ({ ...p, rama: e.target.value }))}
              >
                {RAMAS_OFICIALES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field form-field--full">
              <label className="form-checkbox-row">
                <input
                  type="checkbox"
                  checked={filtrarPorDivision}
                  onChange={(e) => setFiltrarPorDivision(e.target.checked)}
                />
                <span>Filtrar equipos únicamente por la categoría y rama seleccionadas</span>
              </label>
            </div>

            <div className="form-field">
              <label htmlFor="partido-eq-a" className="form-label">
                Equipo A *
              </label>
              <select
                id="partido-eq-a"
                className="form-select"
                value={form.equipoAId}
                onChange={(e) => handleSelectEquipo('A', e.target.value)}
                required
              >
                <option value="">Seleccionar Equipo A...</option>
                {equiposDisponibles.map((eq) => (
                  <option key={eq.id} value={eq.id}>
                    {eq.nombre} ({eq.categoria} · {eq.rama})
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label className="form-label">Nómina Equipo A (automática)</label>
              <div
                style={{
                  padding: '8px 12px',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--color-border)',
                  backgroundColor: '#f8fafc',
                  fontSize: '0.84rem',
                }}
              >
                {!form.equipoAId ? (
                  <span style={{ color: 'var(--color-text-muted)' }}>
                    Se recuperará al elegir Equipo A
                  </span>
                ) : listaAutoA && (listaAutoA.jugadores?.length ?? 0) > 0 ? (
                  <details>
                    <summary style={{ cursor: 'pointer', fontWeight: 600, color: '#065f46' }}>
                      {listaAutoA.jugadores.length} jugadores vinculados
                    </summary>
                    <div
                      style={{
                        marginTop: '6px',
                        maxHeight: '110px',
                        overflowY: 'auto',
                        fontSize: '0.78rem',
                        color: 'var(--color-text-secondary)',
                      }}
                    >
                      {listaAutoA.jugadores.map((j) => (
                        <div key={j.id}>
                          {j.dorsal ? `#${j.dorsal} ` : ''}
                          {j.apellidoNombre}
                          {j.esCapitan ? ' (C)' : ''}
                          {j.esLibero ? ' (L)' : ''}
                        </div>
                      ))}
                    </div>
                  </details>
                ) : (
                  <span>
                    Sin jugadores ·{' '}
                    <Link
                      to={`/equipos?tab=listas&equipoId=${form.equipoAId}`}
                      style={{ color: 'var(--color-accent)', fontWeight: 600 }}
                    >
                      Cargar nómina
                    </Link>
                  </span>
                )}
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="partido-nro" className="form-label">
                Partido N°
              </label>
              <input
                id="partido-nro"
                type="text"
                className="form-input"
                value={form.numeroPartido}
                onChange={(e) => setForm((p) => ({ ...p, numeroPartido: e.target.value }))}
                placeholder="Ej: 12"
              />
            </div>

            <div className="form-field">
              <label htmlFor="partido-eq-b" className="form-label">
                Equipo B *
              </label>
              <select
                id="partido-eq-b"
                className="form-select"
                value={form.equipoBId}
                onChange={(e) => handleSelectEquipo('B', e.target.value)}
                required
              >
                <option value="">Seleccionar Equipo B...</option>
                {equiposDisponibles.map((eq) => (
                  <option key={eq.id} value={eq.id}>
                    {eq.nombre} ({eq.categoria} · {eq.rama})
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label className="form-label">Nómina Equipo B (automática)</label>
              <div
                style={{
                  padding: '8px 12px',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--color-border)',
                  backgroundColor: '#f8fafc',
                  fontSize: '0.84rem',
                }}
              >
                {!form.equipoBId ? (
                  <span style={{ color: 'var(--color-text-muted)' }}>
                    Se recuperará al elegir Equipo B
                  </span>
                ) : listaAutoB && (listaAutoB.jugadores?.length ?? 0) > 0 ? (
                  <details>
                    <summary style={{ cursor: 'pointer', fontWeight: 600, color: '#065f46' }}>
                      {listaAutoB.jugadores.length} jugadores vinculados
                    </summary>
                    <div
                      style={{
                        marginTop: '6px',
                        maxHeight: '110px',
                        overflowY: 'auto',
                        fontSize: '0.78rem',
                        color: 'var(--color-text-secondary)',
                      }}
                    >
                      {listaAutoB.jugadores.map((j) => (
                        <div key={j.id}>
                          {j.dorsal ? `#${j.dorsal} ` : ''}
                          {j.apellidoNombre}
                          {j.esCapitan ? ' (C)' : ''}
                          {j.esLibero ? ' (L)' : ''}
                        </div>
                      ))}
                    </div>
                  </details>
                ) : (
                  <span>
                    Sin jugadores ·{' '}
                    <Link
                      to={`/equipos?tab=listas&equipoId=${form.equipoBId}`}
                      style={{ color: 'var(--color-accent)', fontWeight: 600 }}
                    >
                      Cargar nómina
                    </Link>
                  </span>
                )}
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="partido-zona" className="form-label">
                Zona
              </label>
              <input
                id="partido-zona"
                type="text"
                className="form-input"
                value={form.zona}
                onChange={(e) => setForm((p) => ({ ...p, zona: e.target.value }))}
                placeholder="Ej: Zona A"
              />
            </div>

            <div className="form-field">
              <label htmlFor="partido-cancha" className="form-label">
                Cancha
              </label>
              <input
                id="partido-cancha"
                type="text"
                className="form-input"
                value={form.cancha}
                onChange={(e) => setForm((p) => ({ ...p, cancha: e.target.value }))}
                placeholder="Ej: Cancha 1"
              />
            </div>

            <div className="form-field">
              <label htmlFor="partido-fecha" className="form-label">
                Fecha
              </label>
              <input
                id="partido-fecha"
                type="date"
                className="form-input"
                value={form.fecha}
                onChange={(e) => setForm((p) => ({ ...p, fecha: e.target.value }))}
              />
            </div>

            <div className="form-field">
              <label htmlFor="partido-hora" className="form-label">
                Hora
              </label>
              <input
                id="partido-hora"
                type="time"
                className="form-input"
                value={form.hora}
                onChange={(e) => setForm((p) => ({ ...p, hora: e.target.value }))}
              />
            </div>

            <div className="form-field">
              <label htmlFor="partido-ciudad" className="form-label">
                Ciudad (opcional, toma sede del torneo)
              </label>
              <input
                id="partido-ciudad"
                type="text"
                className="form-input"
                value={form.ciudad}
                onChange={(e) => setForm((p) => ({ ...p, ciudad: e.target.value }))}
                placeholder={torneoActivo?.localidad || 'Ej: Río Gallegos'}
              />
            </div>

            <div className="form-field">
              <label htmlFor="partido-estado" className="form-label">
                Estado
              </label>
              <select
                id="partido-estado"
                className="form-select"
                value={form.estado}
                onChange={(e) => setForm((p) => ({ ...p, estado: e.target.value }))}
              >
                {ESTADOS_PARTIDO.map((est) => (
                  <option key={est.codigo} value={est.codigo}>
                    {est.etiqueta}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field form-field--full">
              <div className="form-actions">
                <button type="submit" className="btn btn-primary" disabled={saving || !torneoId}>
                  <Plus size={16} />
                  <span>{editingId ? 'Guardar cambios' : 'Registrar partido'}</span>
                </button>
                {editingId ? (
                  <button type="button" className="btn btn-secondary" onClick={resetForm}>
                    <RotateCcw size={15} />
                    <span>Cancelar edición</span>
                  </button>
                ) : null}
              </div>
            </div>
          </form>
        </div>
      </section>

      <section className="panel" aria-label="Partidos registrados">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Partidos del torneo ({partidosOrdenados.length})</h2>
            <p className="panel-subtitle">
              Genere y descargue directamente el PDF oficial A4 conservando fielmente el diseño de «{NOMBRE_ARCHIVO_EXCEL_OFICIAL}»
            </p>
          </div>
        </div>

        <div className="panel-body">
          {partidosOrdenados.length === 0 ? (
            <div className="empty-state">
              Todavía no hay partidos cargados en este torneo.
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>N°</th>
                    <th>Encuentro</th>
                    <th>División</th>
                    <th>Programación</th>
                    <th>Estado</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {partidosOrdenados.map((p) => {
                    const eqA = equipoPorId.get(p.equipoAId);
                    const eqB = equipoPorId.get(p.equipoBId);
                    const estadoInfo =
                      ESTADOS_PARTIDO.find((e) => e.codigo === p.estado) ?? ESTADOS_PARTIDO[0];

                    return (
                      <tr key={p.id}>
                        <td className="tabular-nums">
                          <strong>{p.numeroPartido || '—'}</strong>
                        </td>
                        <td>
                          <strong>{eqA?.nombre ?? 'Equipo A'}</strong>
                          <span style={{ margin: '0 6px', color: 'var(--color-text-muted)' }}>
                            vs
                          </span>
                          <strong>{eqB?.nombre ?? 'Equipo B'}</strong>
                          {p.zona ? (
                            <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
                              {p.zona}
                            </div>
                          ) : null}
                        </td>
                        <td>
                          <StatusBadge tone="info" label={`${p.categoria} · ${p.rama}`} />
                        </td>
                        <td>
                          <div>{p.fecha || 'Sin fecha'} {p.hora ? `· ${p.hora}` : ''}</div>
                          <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
                            {p.cancha || 'Sin cancha'}
                          </div>
                        </td>
                        <td>
                          <StatusBadge
                            tone={p.estado === 'planilla_generada' ? 'success' : 'neutral'}
                            label={estadoInfo.etiqueta}
                          />
                        </td>
                        <td>
                          <div className="row-actions">
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => handleDescargarPlanillaDirecta(p)}
                              title="Descargar PDF oficial A4 de la planilla de juego"
                            >
                              <Download size={14} />
                              <span>PDF oficial</span>
                            </button>
                            <Link
                              to={`/planillas?partidoId=${p.id}`}
                              className="btn btn-secondary btn-sm"
                            >
                              <FileText size={14} />
                              <span>Vista previa PDF</span>
                            </Link>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => handleEdit(p)}
                              aria-label="Editar partido"
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => handleDelete(p)}
                              aria-label="Eliminar partido"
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
    </div>
  );
}
