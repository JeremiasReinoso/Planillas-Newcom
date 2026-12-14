import { useEffect, useState } from 'react';
import {
  ClipboardList,
  Download,
  Eye,
  Plus,
  Trash2,
} from 'lucide-react';
import { eliminarListaBuenaFe, guardarListaBuenaFe } from '@/services/listasService';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { ORIGIN_LABELS, RosterLoaderEditor } from './RosterLoaderEditor';

export function ListasBuenaFeTab({
  torneoId,
  equipos,
  listasPorEquipoId,
  selectedEquipoId,
  onSelectEquipoId,
  onIrARegistrar,
  onExportarEquipo,
  onExportarTodos,
  onVerAdjunto,
  onFeedback,
}) {
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!selectedEquipoId && equipos.length > 0) {
      onSelectEquipoId(equipos[0].id);
    }
  }, [selectedEquipoId, equipos, onSelectEquipoId]);

  const equipoSeleccionado =
    equipos.find((e) => e.id === Number(selectedEquipoId)) ?? null;
  const listaSeleccionada = equipoSeleccionado
    ? listasPorEquipoId.get(equipoSeleccionado.id) ?? null
    : null;

  const handleSaveListaEquipo = async (datosLista) => {
    if (!equipoSeleccionado) return;
    setSaving(true);
    try {
      const saved = await guardarListaBuenaFe(
        {
          torneoId,
          equipoId: equipoSeleccionado.id,
          ...datosLista,
        },
        listaSeleccionada?.id ?? null
      );
      onFeedback({
        tone: 'success',
        message: `Lista de buena fe de "${equipoSeleccionado.nombre}" guardada (${saved.jugadores.length} jugadores y ${saved.cuerpoTecnico.length} oficiales).`,
      });
    } catch (err) {
      onFeedback({
        tone: 'danger',
        message: err?.message || 'No se pudo guardar la lista de buena fe.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteLista = async (eq, lista) => {
    if (!lista) return;
    if (
      !window.confirm(
        `¿Vaciar/eliminar la lista de buena fe cargada para el equipo "${eq.nombre}"?`
      )
    ) {
      return;
    }

    try {
      await eliminarListaBuenaFe(lista.id);
      onFeedback({
        tone: 'info',
        message: `Lista de buena fe de "${eq.nombre}" eliminada.`,
      });
    } catch (err) {
      onFeedback({
        tone: 'danger',
        message: err?.message || 'No se pudo eliminar la lista.',
      });
    }
  };

  if (equipos.length === 0) {
    return (
      <section className="panel">
        <div className="panel-body empty-state">
          <ClipboardList size={24} style={{ marginBottom: '8px' }} />
          <div>No hay equipos registrados en este torneo.</div>
          <div style={{ marginTop: '12px' }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={onIrARegistrar}>
              <Plus size={15} />
              <span>Registrar primer equipo con su lista</span>
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <div className="page-stack">
      <section className="panel" aria-label="Resumen de listas de buena fe por equipo">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Listas de buena fe vinculadas ({equipos.length} equipos)</h2>
            <p className="panel-subtitle">
              Seleccione un equipo para consultar, importar, editar o exportar su nómina oficial
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onExportarTodos}
          >
            <Download size={14} />
            <span>Exportar todas (.xlsx)</span>
          </button>
        </div>

        <div className="panel-body table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Equipo</th>
                <th>División</th>
                <th>Origen de la lista</th>
                <th>Jugadores</th>
                <th>Oficiales</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {equipos.map((eq) => {
                const lista = listasPorEquipoId.get(eq.id) ?? null;
                const isSelected = eq.id === equipoSeleccionado?.id;
                const badge = lista ? ORIGIN_LABELS[lista.tipoOrigen] ?? null : null;

                return (
                  <tr
                    key={eq.id}
                    className={isSelected ? 'is-selected' : ''}
                    onClick={() => onSelectEquipoId(eq.id)}
                    style={{ cursor: 'pointer' }}
                  >
                    <td>
                      <strong>{eq.nombre}</strong>
                      <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                        ID #{eq.id}
                        {eq.club ? ` · ${eq.club}` : ''}
                      </div>
                    </td>
                    <td>
                      <StatusBadge tone="info" label={`${eq.categoria} · ${eq.rama}`} />
                    </td>
                    <td>
                      {lista ? (
                        <div className="row-actions">
                          {badge ? <StatusBadge tone={badge.tone} label={badge.label} /> : null}
                          <span>{lista.nombreArchivo || 'Carga manual'}</span>
                        </div>
                      ) : (
                        <StatusBadge tone="warning" label="Pendiente de carga" />
                      )}
                    </td>
                    <td className="tabular-nums">{lista?.jugadores?.length ?? 0}</td>
                    <td className="tabular-nums">{lista?.cuerpoTecnico?.length ?? 0}</td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <div className="row-actions">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => onSelectEquipoId(eq.id)}
                        >
                          Consultar / Editar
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
                            title="Ver respaldo en papel / foto"
                          >
                            <Eye size={14} />
                          </button>
                        ) : null}

                        {lista && (lista.jugadores?.length ?? 0) > 0 ? (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => onExportarEquipo(eq, lista)}
                            title="Exportar lista a Excel (.xlsx)"
                          >
                            <Download size={14} />
                          </button>
                        ) : null}

                        {lista ? (
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => handleDeleteLista(eq, lista)}
                            aria-label={`Eliminar lista de ${eq.nombre}`}
                          >
                            <Trash2 size={14} />
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {equipoSeleccionado ? (
        <section className="panel" aria-label={`Nómina de ${equipoSeleccionado.nombre}`}>
          <div className="panel-header">
            <div>
              <h3 className="panel-title">
                Lista de buena fe · {equipoSeleccionado.nombre} ({equipoSeleccionado.categoria} ·{' '}
                {equipoSeleccionado.rama})
              </h3>
              <p className="panel-subtitle">
                ID Equipo #{equipoSeleccionado.id}
                {equipoSeleccionado.club ? ` · Club: ${equipoSeleccionado.club}` : ''} · Importe un
                archivo o edite los jugadores directamente
              </p>
            </div>
            <div className="row-actions">
              {listaSeleccionada?.archivoAdjunto?.dataUrl ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() =>
                    onVerAdjunto({
                      equipo: equipoSeleccionado.nombre,
                      ...listaSeleccionada.archivoAdjunto,
                    })
                  }
                >
                  <Eye size={14} />
                  <span>Ver respaldo adjunto</span>
                </button>
              ) : null}
              {listaSeleccionada && (listaSeleccionada.jugadores?.length ?? 0) > 0 ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => onExportarEquipo(equipoSeleccionado, listaSeleccionada)}
                >
                  <Download size={14} />
                  <span>Exportar Excel (.xlsx)</span>
                </button>
              ) : null}
            </div>
          </div>

          <div className="panel-body">
            <RosterLoaderEditor
              equipoKey={`team-${equipoSeleccionado.id}-${listaSeleccionada?.updatedAt ?? 'empty'}`}
              initialJugadores={listaSeleccionada?.jugadores ?? null}
              initialCuerpoTecnico={listaSeleccionada?.cuerpoTecnico ?? null}
              initialNombreArchivo={listaSeleccionada?.nombreArchivo ?? 'Carga manual'}
              initialTipoOrigen={listaSeleccionada?.tipoOrigen ?? 'manual'}
              initialArchivoAdjunto={listaSeleccionada?.archivoAdjunto ?? null}
              confirmLabel={`Guardar lista de ${equipoSeleccionado.nombre}`}
              saving={saving}
              permitirListaVacia={false}
              onConfirm={handleSaveListaEquipo}
            />
          </div>
        </section>
      ) : null}
    </div>
  );
}
