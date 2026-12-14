import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, RotateCcw } from 'lucide-react';
import { guardarEquipoConLista, validarDatosEquipo } from '@/services/equiposService';
import { CATEGORIAS_OFICIALES, RAMAS_OFICIALES } from '@/utils/constants';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { RosterLoaderEditor } from './RosterLoaderEditor';

const INITIAL_TEAM_FORM = {
  nombre: '',
  club: '',
  categoria: CATEGORIAS_OFICIALES[0],
  rama: RAMAS_OFICIALES[0],
  localidad: '',
};

export function RegistrarEquipoTab({
  torneoId,
  equipoEnEdicion = null,
  listaEquipoEnEdicion = null,
  onGuardadoExitoso,
  onCancelarEdicion,
  onFeedback,
}) {
  const [step, setStep] = useState(1);
  const [teamForm, setTeamForm] = useState(INITIAL_TEAM_FORM);
  const [validatingStep1, setValidatingStep1] = useState(false);
  const [saving, setSaving] = useState(false);
  const [resetCounter, setResetCounter] = useState(0);

  useEffect(() => {
    if (equipoEnEdicion) {
      setTeamForm({
        nombre: equipoEnEdicion.nombre ?? '',
        club: equipoEnEdicion.club ?? '',
        categoria: equipoEnEdicion.categoria ?? CATEGORIAS_OFICIALES[0],
        rama: equipoEnEdicion.rama ?? RAMAS_OFICIALES[0],
        localidad: equipoEnEdicion.localidad ?? '',
      });
      setStep(1);
    } else {
      setTeamForm(INITIAL_TEAM_FORM);
      setStep(1);
    }
  }, [equipoEnEdicion]);

  const handleStep1Submit = async (event) => {
    event.preventDefault();
    if (!torneoId) {
      onFeedback({
        tone: 'danger',
        message: 'Primero debe crear o seleccionar un torneo activo.',
      });
      return;
    }

    setValidatingStep1(true);
    try {
      await validarDatosEquipo({ ...teamForm, torneoId }, equipoEnEdicion?.id ?? null);
      setStep(2);
    } catch (err) {
      onFeedback({
        tone: 'danger',
        message: err?.message || 'Verifique los datos del equipo.',
      });
    } finally {
      setValidatingStep1(false);
    }
  };

  const handleConfirmAll = async (datosLista) => {
    if (!torneoId) {
      onFeedback({
        tone: 'danger',
        message: 'Primero debe crear o seleccionar un torneo activo.',
      });
      return;
    }

    setSaving(true);
    try {
      const { equipo, lista } = await guardarEquipoConLista({
        datosEquipo: { ...teamForm, torneoId },
        datosLista,
        equipoIdExistente: equipoEnEdicion?.id ?? null,
        permitirListaVacia: false,
      });

      const cantJug = lista?.jugadores?.length ?? 0;
      onFeedback({
        tone: 'success',
        message: equipoEnEdicion
          ? `Equipo "${equipo.nombre}" y su lista de buena fe (${cantJug} jugadores) actualizados.`
          : `Equipo "${equipo.nombre}" registrado junto con su lista de buena fe (${cantJug} jugadores).`,
      });

      setTeamForm(INITIAL_TEAM_FORM);
      setStep(1);
      setResetCounter((c) => c + 1);
      onGuardadoExitoso(equipo);
    } catch (err) {
      onFeedback({
        tone: 'danger',
        message: err?.message || 'No se pudo completar el registro del equipo y su lista.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="panel" aria-label="Registro unificado de equipo y lista de buena fe">
      <div className="panel-header">
        <div>
          <h2 className="panel-title">
            {equipoEnEdicion
              ? `Editar equipo: ${equipoEnEdicion.nombre}`
              : 'Registrar nuevo equipo y su lista de buena fe'}
          </h2>
          <p className="panel-subtitle">
            Complete los datos del equipo y cargue o importe su nómina en una única operación
          </p>
        </div>
        {equipoEnEdicion ? (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onCancelarEdicion}
          >
            <RotateCcw size={14} />
            <span>Cancelar edición</span>
          </button>
        ) : null}
      </div>

      <div className="panel-body page-stack">
        <div className="stepper-bar" role="tablist" aria-label="Pasos de registro">
          <div className={`stepper-item ${step === 1 ? 'is-active' : 'is-done'}`}>
            <span className="stepper-num">1</span>
            <span>Datos del equipo</span>
          </div>
          <div className={`stepper-item ${step === 2 ? 'is-active' : ''}`}>
            <span className="stepper-num">2</span>
            <span>Lista de buena fe y confirmación</span>
          </div>
        </div>

        {step === 1 ? (
          <form onSubmit={handleStep1Submit} className="form-grid form-grid--3">
            <div className="form-field">
              <label htmlFor="reg-equipo-nombre" className="form-label">
                Nombre del equipo *
              </label>
              <input
                id="reg-equipo-nombre"
                type="text"
                className="form-input"
                value={teamForm.nombre}
                onChange={(e) => setTeamForm((p) => ({ ...p, nombre: e.target.value }))}
                placeholder="Ej: Los Cóndores"
                required
              />
            </div>

            <div className="form-field">
              <label htmlFor="reg-equipo-club" className="form-label">
                Club o institución
              </label>
              <input
                id="reg-equipo-club"
                type="text"
                className="form-input"
                value={teamForm.club}
                onChange={(e) => setTeamForm((p) => ({ ...p, club: e.target.value }))}
                placeholder="Ej: Club Social y Deportivo Sur"
              />
            </div>

            <div className="form-field">
              <label htmlFor="reg-equipo-loc" className="form-label">
                Localidad (si corresponde)
              </label>
              <input
                id="reg-equipo-loc"
                type="text"
                className="form-input"
                value={teamForm.localidad}
                onChange={(e) => setTeamForm((p) => ({ ...p, localidad: e.target.value }))}
                placeholder="Ej: Río Gallegos"
              />
            </div>

            <div className="form-field">
              <label htmlFor="reg-equipo-cat" className="form-label">
                Categoría *
              </label>
              <select
                id="reg-equipo-cat"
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
              <label htmlFor="reg-equipo-rama" className="form-label">
                Rama *
              </label>
              <select
                id="reg-equipo-rama"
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

            <div className="form-field" style={{ justifyContent: 'flex-end' }}>
              <div className="form-actions">
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={!torneoId || validatingStep1}
                >
                  <span>Continuar a Lista de buena fe</span>
                  <ArrowRight size={16} />
                </button>
              </div>
            </div>
          </form>
        ) : (
          <div className="page-stack">
            <div className="team-summary-strip">
              <div className="row-actions">
                <strong style={{ fontSize: '0.96rem' }}>{teamForm.nombre}</strong>
                {teamForm.club ? (
                  <span style={{ color: 'var(--color-text-secondary)', fontSize: '0.86rem' }}>
                    · {teamForm.club}
                  </span>
                ) : null}
                <StatusBadge tone="info" label={`${teamForm.categoria} · ${teamForm.rama}`} />
                {teamForm.localidad ? (
                  <span style={{ color: 'var(--color-text-muted)', fontSize: '0.84rem' }}>
                    ({teamForm.localidad})
                  </span>
                ) : null}
              </div>

              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setStep(1)}
                disabled={saving}
              >
                <ArrowLeft size={14} />
                <span>Modificar datos del equipo</span>
              </button>
            </div>

            <RosterLoaderEditor
              equipoKey={equipoEnEdicion ? `edit-${equipoEnEdicion.id}` : `new-${resetCounter}`}
              initialJugadores={listaEquipoEnEdicion?.jugadores ?? null}
              initialCuerpoTecnico={listaEquipoEnEdicion?.cuerpoTecnico ?? null}
              initialNombreArchivo={listaEquipoEnEdicion?.nombreArchivo ?? 'Carga manual'}
              initialTipoOrigen={listaEquipoEnEdicion?.tipoOrigen ?? 'manual'}
              initialArchivoAdjunto={listaEquipoEnEdicion?.archivoAdjunto ?? null}
              confirmLabel={
                equipoEnEdicion
                  ? 'Guardar equipo y lista de buena fe'
                  : 'Confirmar registro de equipo y lista de buena fe'
              }
              secondaryAction={
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setStep(1)}
                  disabled={saving}
                >
                  <ArrowLeft size={15} />
                  <span>Volver al Paso 1</span>
                </button>
              }
              saving={saving}
              permitirListaVacia={false}
              onConfirm={handleConfirmAll}
            />
          </div>
        )}
      </div>
    </section>
  );
}
