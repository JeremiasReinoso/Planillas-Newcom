import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Trophy, Check, Pencil, Trash2, Plus, RotateCcw } from 'lucide-react';
import { db } from '@/database/db';
import {
  activarTorneo,
  eliminarTorneo,
  guardarTorneo,
} from '@/services/torneosService';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { AlertBanner } from '@/components/ui/AlertBanner';

const INITIAL_FORM = {
  nombre: '',
  temporada: String(new Date().getFullYear()),
  localidad: '',
  fechaInicio: '',
  fechaFin: '',
  activo: true,
};

export function TorneosPage() {
  const [form, setForm] = useState(INITIAL_FORM);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const torneosConTotales = useLiveQuery(async () => {
    const [torneos, equipos, partidos] = await Promise.all([
      db.torneos.toArray(),
      db.equipos.toArray(),
      db.partidos.toArray(),
    ]);

    return torneos
      .map((t) => ({
        ...t,
        cantidadEquipos: equipos.filter((e) => e.torneoId === t.id).length,
        cantidadPartidos: partidos.filter((p) => p.torneoId === t.id).length,
      }))
      .sort((a, b) => {
        if (Boolean(a.activo) !== Boolean(b.activo)) {
          return a.activo ? -1 : 1;
        }
        return String(b.updatedAt ?? '').localeCompare(String(a.updatedAt ?? ''));
      });
  }, []);

  const handleChange = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const resetForm = () => {
    setForm(INITIAL_FORM);
    setEditingId(null);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setFeedback(null);

    try {
      const saved = await guardarTorneo(form, editingId);
      setFeedback({
        tone: 'success',
        message: editingId
          ? `Torneo "${saved.nombre}" actualizado correctamente.`
          : `Torneo "${saved.nombre}" creado correctamente.`,
      });
      resetForm();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        message: err?.message || 'No se pudo guardar el torneo.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (torneo) => {
    setEditingId(torneo.id);
    setForm({
      nombre: torneo.nombre ?? '',
      temporada: torneo.temporada ?? '',
      localidad: torneo.localidad ?? '',
      fechaInicio: torneo.fechaInicio ?? '',
      fechaFin: torneo.fechaFin ?? '',
      activo: Boolean(torneo.activo),
    });
    setFeedback(null);
  };

  const handleActivate = async (torneo) => {
    setFeedback(null);
    try {
      await activarTorneo(torneo.id);
      setFeedback({
        tone: 'success',
        message: `"${torneo.nombre}" quedó seleccionado como torneo activo.`,
      });
    } catch (err) {
      setFeedback({ tone: 'danger', message: err?.message || 'No se pudo activar el torneo.' });
    }
  };

  const handleDelete = async (torneo) => {
    const detalle =
      torneo.cantidadEquipos > 0 || torneo.cantidadPartidos > 0
        ? ` Se eliminarán también ${torneo.cantidadEquipos} equipo(s) y ${torneo.cantidadPartidos} partido(s) asociados.`
        : '';
    if (!window.confirm(`¿Eliminar el torneo "${torneo.nombre}"?${detalle}`)) {
      return;
    }

    setFeedback(null);
    try {
      await eliminarTorneo(torneo.id);
      if (editingId === torneo.id) {
        resetForm();
      }
      setFeedback({
        tone: 'info',
        message: `Torneo "${torneo.nombre}" eliminado.`,
      });
    } catch (err) {
      setFeedback({ tone: 'danger', message: err?.message || 'No se pudo eliminar el torneo.' });
    }
  };

  const lista = torneosConTotales ?? [];

  return (
    <div className="page-stack">
      <AlertBanner
        tone={feedback?.tone}
        message={feedback?.message}
        onClose={() => setFeedback(null)}
      />

      <div className="two-col-grid">
        <section className="panel" aria-label="Formulario de torneo">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">
                {editingId ? 'Editar torneo' : 'Nuevo torneo'}
              </h2>
              <p className="panel-subtitle">
                Los datos se almacenan localmente en IndexedDB
              </p>
            </div>
            <Trophy size={18} color="var(--color-text-muted)" aria-hidden="true" />
          </div>

          <div className="panel-body">
            <form onSubmit={handleSubmit} className="form-grid">
              <div className="form-field form-field--full">
                <label htmlFor="torneo-nombre" className="form-label">
                  Nombre del torneo *
                </label>
                <input
                  id="torneo-nombre"
                  type="text"
                  className="form-input"
                  value={form.nombre}
                  onChange={(e) => handleChange('nombre', e.target.value)}
                  placeholder="Ej: Liga Patagónica de Newcom"
                  required
                />
              </div>

              <div className="form-field">
                <label htmlFor="torneo-temporada" className="form-label">
                  Temporada *
                </label>
                <input
                  id="torneo-temporada"
                  type="text"
                  className="form-input"
                  value={form.temporada}
                  onChange={(e) => handleChange('temporada', e.target.value)}
                  placeholder="Ej: 2026"
                  required
                />
              </div>

              <div className="form-field">
                <label htmlFor="torneo-localidad" className="form-label">
                  Localidad / Sede
                </label>
                <input
                  id="torneo-localidad"
                  type="text"
                  className="form-input"
                  value={form.localidad}
                  onChange={(e) => handleChange('localidad', e.target.value)}
                  placeholder="Ej: Río Gallegos"
                />
              </div>

              <div className="form-field">
                <label htmlFor="torneo-inicio" className="form-label">
                  Fecha de inicio
                </label>
                <input
                  id="torneo-inicio"
                  type="date"
                  className="form-input"
                  value={form.fechaInicio}
                  onChange={(e) => handleChange('fechaInicio', e.target.value)}
                />
              </div>

              <div className="form-field">
                <label htmlFor="torneo-fin" className="form-label">
                  Fecha de cierre
                </label>
                <input
                  id="torneo-fin"
                  type="date"
                  className="form-input"
                  value={form.fechaFin}
                  onChange={(e) => handleChange('fechaFin', e.target.value)}
                />
              </div>

              <div className="form-field form-field--full">
                <label className="form-checkbox-row">
                  <input
                    type="checkbox"
                    checked={form.activo}
                    onChange={(e) => handleChange('activo', e.target.checked)}
                  />
                  <span>Establecer como torneo activo en el sistema</span>
                </label>
              </div>

              <div className="form-field form-field--full">
                <div className="form-actions">
                  <button type="submit" className="btn btn-primary" disabled={saving}>
                    <Plus size={16} />
                    <span>{editingId ? 'Guardar cambios' : 'Crear torneo'}</span>
                  </button>
                  {editingId ? (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={resetForm}
                    >
                      <RotateCcw size={15} />
                      <span>Cancelar edición</span>
                    </button>
                  ) : null}
                </div>
              </div>
            </form>
          </div>
        </section>

        <section className="panel" aria-label="Listado de torneos">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Torneos registrados ({lista.length})</h2>
              <p className="panel-subtitle">
                Seleccione un torneo activo para operar en equipos, partidos y planillas
              </p>
            </div>
          </div>

          <div className="panel-body">
            {lista.length === 0 ? (
              <div className="empty-state">
                Todavía no hay torneos registrados. Cree el primer torneo desde el formulario.
              </div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Torneo</th>
                      <th>Sede / Fechas</th>
                      <th>Resumen</th>
                      <th>Estado</th>
                      <th>Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lista.map((torneo) => (
                      <tr key={torneo.id} className={torneo.activo ? 'is-selected' : ''}>
                        <td>
                          <strong>{torneo.nombre}</strong>
                          <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
                            Temporada {torneo.temporada}
                          </div>
                        </td>
                        <td>
                          <div>{torneo.localidad || 'Sin sede'}</div>
                          {torneo.fechaInicio || torneo.fechaFin ? (
                            <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
                              {torneo.fechaInicio || '—'} / {torneo.fechaFin || '—'}
                            </div>
                          ) : null}
                        </td>
                        <td className="tabular-nums">
                          <div>{torneo.cantidadEquipos} equipos</div>
                          <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
                            {torneo.cantidadPartidos} partidos
                          </div>
                        </td>
                        <td>
                          {torneo.activo ? (
                            <StatusBadge tone="success" label="Activo" />
                          ) : (
                            <StatusBadge tone="neutral" label="Histórico" />
                          )}
                        </td>
                        <td>
                          <div className="row-actions">
                            {!torneo.activo ? (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => handleActivate(torneo)}
                                title="Seleccionar como torneo activo"
                              >
                                <Check size={14} />
                                <span>Activar</span>
                              </button>
                            ) : null}
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => handleEdit(torneo)}
                              aria-label={`Editar ${torneo.nombre}`}
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => handleDelete(torneo)}
                              aria-label={`Eliminar ${torneo.nombre}`}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
