import { useState } from 'react';
import {
  Contrast,
  Plus,
  RotateCcw,
  RotateCw,
  ScanText,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { generateSyncId } from '@/database/db';
import { ROLES_OFICIALES } from '@/utils/constants';
import { AlertBanner } from '@/components/ui/AlertBanner';

export function VisualPaperImportPanel({
  images,
  activeImageIndex,
  onSelectImageIndex,
  onRotateImage,
  jugadores,
  cuerpoTecnico,
  onChangeJugadores,
  onChangeCuerpoTecnico,
  ocrRunning,
  ocrProgress,
  ocrRawText,
  ocrWarnings,
  onRunOcr,
  saveAttachment,
  onToggleSaveAttachment,
  validationErrors,
  validationWarnings,
}) {
  const [zoomPct, setZoomPct] = useState(100);
  const [highContrast, setHighContrast] = useState(false);

  const currentImage = images?.[activeImageIndex] ?? null;

  const updateJugador = (id, field, value) => {
    onChangeJugadores((prev) =>
      prev.map((j) => {
        if (field === 'esCapitan' && value === true) {
          return j.id === id ? { ...j, esCapitan: true } : { ...j, esCapitan: false };
        }
        return j.id === id ? { ...j, [field]: value } : j;
      })
    );
  };

  const addJugador = () => {
    onChangeJugadores((prev) => [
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

  const removeJugador = (id) => {
    onChangeJugadores((prev) => prev.filter((j) => j.id !== id));
  };

  const addStaff = () => {
    onChangeCuerpoTecnico((prev) => [
      ...prev,
      { id: generateSyncId(), rol: 'DT', apellidoNombre: '', dni: '' },
    ]);
  };

  const updateStaff = (id, field, value) => {
    onChangeCuerpoTecnico((prev) =>
      prev.map((ct) => (ct.id === id ? { ...ct, [field]: value } : ct))
    );
  };

  const removeStaff = (id) => {
    onChangeCuerpoTecnico((prev) => prev.filter((ct) => ct.id !== id));
  };

  const filledCount = jugadores.filter((j) => j.apellidoNombre || j.dorsal || j.dni).length;

  return (
    <div className="page-stack">
      {ocrWarnings?.map((adv) => (
        <AlertBanner key={adv} tone="warning" message={adv} />
      ))}
      {validationErrors?.map((err) => (
        <AlertBanner key={err} tone="danger" message={err} />
      ))}
      {validationWarnings?.map((adv) => (
        <AlertBanner key={adv} tone="warning" message={adv} />
      ))}

      <div className={currentImage ? 'two-col-grid' : 'page-stack'}>
        {currentImage ? (
          <div className="panel">
            <div className="panel-header">
              <div>
                <h3 className="panel-title">Lista adjunta / papel</h3>
                <p className="panel-subtitle">
                  {images.length > 1
                    ? `Página o foto ${activeImageIndex + 1} de ${images.length}`
                    : 'Podés rotar, ampliar y ejecutar lectura automática OCR'}
                </p>
              </div>
              {images.length > 1 ? (
                <select
                  className="form-select form-select--compact"
                  style={{ width: 'auto' }}
                  value={activeImageIndex}
                  onChange={(e) => onSelectImageIndex(Number(e.target.value))}
                  aria-label="Seleccionar página o foto"
                >
                  {images.map((img, idx) => (
                    <option key={idx} value={idx}>
                      {img.pageNumber ? `Página ${img.pageNumber}` : `Foto ${idx + 1}`}
                    </option>
                  ))}
                </select>
              ) : null}
            </div>

            <div className="panel-body">
              <div className="paper-toolbar">
                <div className="row-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => onRotateImage(-90)}
                    disabled={ocrRunning}
                    title="Rotar 90° a la izquierda"
                  >
                    <RotateCcw size={14} />
                    <span>90°</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => onRotateImage(90)}
                    disabled={ocrRunning}
                    title="Rotar 90° a la derecha"
                  >
                    <RotateCw size={14} />
                    <span>90°</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setHighContrast((prev) => !prev)}
                    aria-pressed={highContrast}
                    title="Mejorar contraste para lectura"
                  >
                    <Contrast size={14} />
                    <span>{highContrast ? 'Contraste: Sí' : 'Contraste'}</span>
                  </button>
                </div>

                <div className="row-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setZoomPct((z) => Math.max(60, z - 20))}
                    aria-label="Alejar imagen"
                  >
                    <ZoomOut size={14} />
                  </button>
                  <span
                    className="tabular-nums"
                    style={{ fontSize: '0.8rem', minWidth: '42px', textAlign: 'center' }}
                  >
                    {zoomPct}%
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setZoomPct((z) => Math.min(220, z + 20))}
                    aria-label="Acercar imagen"
                  >
                    <ZoomIn size={14} />
                  </button>
                </div>
              </div>

              <div className="paper-viewer-frame">
                <img
                  src={currentImage.dataUrl}
                  alt="Vista previa de lista de buena fe adjunta"
                  className={`paper-viewer-img ${highContrast ? 'is-high-contrast' : ''}`}
                  style={{ width: `${zoomPct}%`, maxWidth: 'none' }}
                />
              </div>

              <div className="form-actions" style={{ marginTop: '14px' }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => onRunOcr(highContrast)}
                  disabled={ocrRunning}
                >
                  <ScanText size={15} />
                  <span>
                    {ocrRunning ? 'Leyendo texto (OCR)...' : 'Leer texto automáticamente (OCR)'}
                  </span>
                </button>
              </div>

              {ocrRunning ? (
                <div style={{ marginTop: '10px' }}>
                  <div style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)' }}>
                    {ocrProgress?.label || 'Procesando imagen...'}
                    {typeof ocrProgress?.progress === 'number' ? ` (${ocrProgress.progress}%)` : ''}
                  </div>
                  <div className="ocr-progress-track">
                    <div
                      className="ocr-progress-fill"
                      style={{ width: `${ocrProgress?.progress ?? 20}%` }}
                    />
                  </div>
                </div>
              ) : null}

              {ocrRawText ? (
                <details style={{ marginTop: '12px' }}>
                  <summary
                    style={{
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      color: 'var(--color-text-secondary)',
                      cursor: 'pointer',
                    }}
                  >
                    Ver texto crudo detectado por OCR
                  </summary>
                  <div className="ocr-raw-text">{ocrRawText}</div>
                </details>
              ) : null}

              <div style={{ marginTop: '14px' }}>
                <label className="form-checkbox-row">
                  <input
                    type="checkbox"
                    checked={saveAttachment}
                    onChange={(e) => onToggleSaveAttachment(e.target.checked)}
                  />
                  <span>Adjuntar copia de esta imagen como respaldo en la lista del equipo</span>
                </label>
              </div>
            </div>
          </div>
        ) : null}

        <div className="page-stack">
          <div className="panel">
            <div className="panel-header">
              <div>
                <h3 className="panel-title">Nómina de jugadores ({filledCount})</h3>
                <p className="panel-subtitle">
                  Agregue, edite o elimine jugadores antes de guardar la lista del equipo
                </p>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={addJugador}>
                <Plus size={14} />
                <span>Agregar jugador</span>
              </button>
            </div>
            <div className="panel-body table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th style={{ width: '78px' }}>Dorsal</th>
                    <th>Apellido y Nombre *</th>
                    <th style={{ width: '130px' }}>DNI</th>
                    <th style={{ width: '54px' }}>Cap</th>
                    <th style={{ width: '54px' }}>Líb</th>
                    <th style={{ width: '48px' }}></th>
                  </tr>
                </thead>
                <tbody>
                  {jugadores.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="empty-state">
                        Sin jugadores cargados todavía. Use &ldquo;Agregar jugador&rdquo; o importe
                        desde un archivo arriba.
                      </td>
                    </tr>
                  ) : (
                    jugadores.map((j) => (
                      <tr key={j.id}>
                        <td>
                          <input
                            type="text"
                            inputMode="numeric"
                            className="form-input form-input--compact tabular-nums"
                            value={j.dorsal}
                            onChange={(e) =>
                              updateJugador(j.id, 'dorsal', e.target.value.replace(/[^\d]/g, ''))
                            }
                            placeholder="N°"
                            aria-label="Dorsal"
                          />
                        </td>
                        <td>
                          <input
                            type="text"
                            className="form-input form-input--compact"
                            value={j.apellidoNombre}
                            onChange={(e) =>
                              updateJugador(j.id, 'apellidoNombre', e.target.value)
                            }
                            placeholder="Apellido y Nombre"
                            aria-label="Apellido y Nombre"
                          />
                        </td>
                        <td>
                          <input
                            type="text"
                            inputMode="numeric"
                            className="form-input form-input--compact tabular-nums"
                            value={j.dni}
                            onChange={(e) => updateJugador(j.id, 'dni', e.target.value)}
                            placeholder="DNI"
                            aria-label="DNI"
                          />
                        </td>
                        <td>
                          <input
                            type="checkbox"
                            checked={Boolean(j.esCapitan)}
                            onChange={(e) => updateJugador(j.id, 'esCapitan', e.target.checked)}
                            aria-label="Es capitán"
                          />
                        </td>
                        <td>
                          <input
                            type="checkbox"
                            checked={Boolean(j.esLibero)}
                            onChange={(e) => updateJugador(j.id, 'esLibero', e.target.checked)}
                            aria-label="Es líbero"
                          />
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => removeJugador(j.id)}
                            aria-label="Eliminar jugador"
                          >
                            <Trash2 size={13} />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="panel">
            <div className="panel-header">
              <div>
                <h3 className="panel-title">Cuerpo técnico y responsables ({cuerpoTecnico.length})</h3>
                <p className="panel-subtitle">DT, AT, PF, Médico u otros oficiales</p>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={addStaff}>
                <Plus size={14} />
                <span>Agregar oficial</span>
              </button>
            </div>
            <div className="panel-body">
              {cuerpoTecnico.length === 0 ? (
                <div className="empty-state" style={{ padding: '14px' }}>
                  Sin oficiales técnicos cargados (opcional).
                </div>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th style={{ width: '150px' }}>Rol</th>
                        <th>Apellido y Nombre</th>
                        <th style={{ width: '130px' }}>DNI</th>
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
                              onChange={(e) => updateStaff(ct.id, 'rol', e.target.value)}
                              aria-label="Rol técnico"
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
                                updateStaff(ct.id, 'apellidoNombre', e.target.value)
                              }
                              placeholder="Apellido y Nombre"
                              aria-label="Nombre del oficial"
                            />
                          </td>
                          <td>
                            <input
                              type="text"
                              className="form-input form-input--compact tabular-nums"
                              value={ct.dni}
                              onChange={(e) => updateStaff(ct.id, 'dni', e.target.value)}
                              placeholder="DNI"
                              aria-label="DNI del oficial"
                            />
                          </td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => removeStaff(ct.id)}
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
          </div>
        </div>
      </div>
    </div>
  );
}
