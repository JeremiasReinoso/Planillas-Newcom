import { CATEGORIAS_OFICIALES, RAMAS_OFICIALES } from '@/utils/constants';

export function EquipoDestinoCard({ destinoEquipo, onChange, equipos }) {
  const updateField = (field, value) => {
    onChange((prev) => ({ ...prev, [field]: value }));
  };

  return (
    <div className="panel" style={{ backgroundColor: '#fbfcfd' }}>
      <div className="panel-header">
        <div>
          <h3 className="panel-title">Equipo destino de esta lista</h3>
          <p className="panel-subtitle">
            Vincule a un equipo existente o cree uno nuevo en el torneo seleccionado
          </p>
        </div>
      </div>
      <div className="panel-body form-grid form-grid--3">
        <div className="form-field">
          <label htmlFor="destino-modo" className="form-label">
            Modo de asignación
          </label>
          <select
            id="destino-modo"
            className="form-select"
            value={destinoEquipo.modo}
            onChange={(e) => updateField('modo', e.target.value)}
          >
            <option value="nuevo">Crear equipo nuevo</option>
            <option value="existente" disabled={equipos.length === 0}>
              Asociar a equipo existente ({equipos.length})
            </option>
          </select>
        </div>

        {destinoEquipo.modo === 'existente' ? (
          <div className="form-field" style={{ gridColumn: 'span 2' }}>
            <label htmlFor="destino-equipo-id" className="form-label">
              Equipo existente
            </label>
            <select
              id="destino-equipo-id"
              className="form-select"
              value={destinoEquipo.equipoExistenteId}
              onChange={(e) => updateField('equipoExistenteId', e.target.value)}
            >
              <option value="">Seleccionar equipo...</option>
              {equipos.map((eq) => (
                <option key={eq.id} value={eq.id}>
                  {eq.nombre} · {eq.categoria} · {eq.rama}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <>
            <div className="form-field">
              <label htmlFor="destino-nombre" className="form-label">
                Nombre del equipo *
              </label>
              <input
                id="destino-nombre"
                type="text"
                className="form-input"
                value={destinoEquipo.nombreEquipo}
                onChange={(e) => updateField('nombreEquipo', e.target.value)}
                placeholder="Ej: Los Cóndores"
              />
            </div>

            <div className="form-field">
              <label htmlFor="destino-categoria" className="form-label">
                Categoría *
              </label>
              <select
                id="destino-categoria"
                className="form-select"
                value={destinoEquipo.categoria}
                onChange={(e) => updateField('categoria', e.target.value)}
              >
                {CATEGORIAS_OFICIALES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="destino-rama" className="form-label">
                Rama *
              </label>
              <select
                id="destino-rama"
                className="form-select"
                value={destinoEquipo.rama}
                onChange={(e) => updateField('rama', e.target.value)}
              >
                {RAMAS_OFICIALES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="destino-localidad" className="form-label">
                Localidad (opcional)
              </label>
              <input
                id="destino-localidad"
                type="text"
                className="form-input"
                value={destinoEquipo.localidad}
                onChange={(e) => updateField('localidad', e.target.value)}
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
