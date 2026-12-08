import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { FileSpreadsheet, Upload, Check, Trash2, AlertTriangle } from 'lucide-react';
import { db } from '@/database/db';
import {
  construirVistaPreviaImportacion,
  crearMapeoVacio,
  extraerFilasHoja,
  leerLibroExcel,
} from '@/imports/excelParser';
import { guardarEquipo } from '@/services/equiposService';
import { eliminarListaBuenaFe, guardarListaBuenaFe } from '@/services/listasService';
import { CATEGORIAS_OFICIALES, RAMAS_OFICIALES } from '@/utils/constants';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { AlertBanner } from '@/components/ui/AlertBanner';

export function ListasBuenaFePage() {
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

  const [excelState, setExcelState] = useState({
    fileName: '',
    sheetNames: [],
    workbook: null,
    selectedSheet: '',
    rows: [],
    headerRowIndex: 0,
    mapping: crearMapeoVacio(),
  });

  const [destinoEquipo, setDestinoEquipo] = useState({
    modo: 'nuevo',
    equipoExistenteId: '',
    nombreEquipo: '',
    categoria: CATEGORIAS_OFICIALES[0],
    rama: RAMAS_OFICIALES[0],
    localidad: '',
  });

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const headerRow = excelState.rows[excelState.headerRowIndex] ?? [];

  const columnOptions = useMemo(
    () =>
      headerRow.map((cell, idx) => ({
        idx,
        label: cell ? `Col ${idx + 1}: ${cell}` : `Col ${idx + 1} (sin título)`,
      })),
    [headerRow]
  );

  const preview = useMemo(() => {
    if (!excelState.workbook || excelState.rows.length === 0) {
      return null;
    }
    return construirVistaPreviaImportacion({
      rows: excelState.rows,
      headerRowIndex: excelState.headerRowIndex,
      mapping: excelState.mapping,
    });
  }, [excelState.workbook, excelState.rows, excelState.headerRowIndex, excelState.mapping]);

  const handleFileChange = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setFeedback(null);
    try {
      const { fileName, sheetNames, workbook } = await leerLibroExcel(file);
      if (sheetNames.length === 0) {
        throw new Error('El archivo Excel no contiene hojas legibles.');
      }

      const firstSheet = sheetNames[0];
      const { rows, suggestedHeaderIndex, suggestedMapping } = extraerFilasHoja(
        workbook,
        firstSheet
      );

      setExcelState({
        fileName,
        sheetNames,
        workbook,
        selectedSheet: firstSheet,
        rows,
        headerRowIndex: suggestedHeaderIndex,
        mapping: suggestedMapping,
      });

      const baseName = fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      setDestinoEquipo((prev) => ({
        ...prev,
        nombreEquipo: prev.nombreEquipo || baseName,
      }));
    } catch (err) {
      setFeedback({
        tone: 'danger',
        message: err?.message || 'No se pudo analizar el archivo Excel.',
      });
    }
  };

  const handleSheetChange = (sheetName) => {
    if (!excelState.workbook) return;
    const { rows, suggestedHeaderIndex, suggestedMapping } = extraerFilasHoja(
      excelState.workbook,
      sheetName
    );
    setExcelState((prev) => ({
      ...prev,
      selectedSheet: sheetName,
      rows,
      headerRowIndex: suggestedHeaderIndex,
      mapping: suggestedMapping,
    }));
  };

  const handleHeaderRowChange = (newIndex) => {
    const idx = Math.max(0, Number(newIndex) || 0);
    const { suggestedMapping } = excelState.workbook
      ? extraerFilasHoja(excelState.workbook, excelState.selectedSheet)
      : { suggestedMapping: excelState.mapping };

    setExcelState((prev) => ({
      ...prev,
      headerRowIndex: idx,
      mapping: prev.rows[idx] ? suggestedMapping : prev.mapping,
    }));
  };

  const handleMappingChange = (field, value) => {
    setExcelState((prev) => ({
      ...prev,
      mapping: {
        ...prev.mapping,
        [field]: Number(value),
      },
    }));
  };

  const handleConfirmImport = async () => {
    if (!torneoId) {
      setFeedback({
        tone: 'danger',
        message: 'Primero debe crear o seleccionar un torneo activo.',
      });
      return;
    }
    if (!preview || preview.errores.length > 0) {
      setFeedback({
        tone: 'danger',
        message: preview?.errores[0] || 'Corrija los errores de la vista previa antes de guardar.',
      });
      return;
    }

    setSaving(true);
    setFeedback(null);

    try {
      let equipoIdFinal = Number(destinoEquipo.equipoExistenteId);

      if (destinoEquipo.modo === 'nuevo') {
        const equipoCreado = await guardarEquipo({
          torneoId,
          nombre: destinoEquipo.nombreEquipo,
          categoria: destinoEquipo.categoria,
          rama: destinoEquipo.rama,
          localidad: destinoEquipo.localidad,
        });
        equipoIdFinal = equipoCreado.id;
      } else if (!equipoIdFinal) {
        throw new Error('Debe seleccionar un equipo existente.');
      }

      await guardarListaBuenaFe({
        torneoId,
        equipoId: equipoIdFinal,
        nombreArchivo: excelState.fileName,
        jugadores: preview.jugadores,
        cuerpoTecnico: preview.cuerpoTecnico,
      });

      setFeedback({
        tone: 'success',
        message: `Lista de buena fe guardada con ${preview.jugadores.length} jugador(es) y ${preview.cuerpoTecnico.length} oficial(es).`,
      });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        message: err?.message || 'No se pudo guardar la lista importada.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteLista = async (lista) => {
    if (!window.confirm(`¿Eliminar la lista "${lista.nombreArchivo}"?`)) return;
    setFeedback(null);
    try {
      await eliminarListaBuenaFe(lista.id);
      setFeedback({ tone: 'info', message: 'Lista de buena fe eliminada.' });
    } catch (err) {
      setFeedback({ tone: 'danger', message: err?.message || 'No se pudo eliminar la lista.' });
    }
  };

  const equipoPorId = useMemo(() => {
    const map = new Map();
    equipos.forEach((e) => map.set(e.id, e));
    return map;
  }, [equipos]);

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
          message="No hay torneos cargados. Cree un torneo primero para poder asociar listas de buena fe."
        />
      ) : null}

      <section className="panel" aria-label="Importador Excel de listas de buena fe">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Importador flexible desde Excel (SheetJS)</h2>
            <p className="panel-subtitle">
              Analiza hojas .xlsx, .xls o .csv, permite mapear columnas y valida antes de guardar
            </p>
          </div>
          <FileSpreadsheet size={18} color="var(--color-text-muted)" aria-hidden="true" />
        </div>

        <div className="panel-body page-stack">
          <div className="form-grid form-grid--3">
            <div className="form-field">
              <label htmlFor="import-torneo" className="form-label">
                Torneo destino
              </label>
              <select
                id="import-torneo"
                className="form-select"
                value={torneoId || ''}
                onChange={(e) => setTorneoSeleccionadoId(e.target.value)}
              >
                {torneos.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nombre} ({t.temporada}){t.activo ? ' · Activo' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="import-file" className="form-label">
                Archivo Excel (.xlsx, .xls, .csv)
              </label>
              <input
                id="import-file"
                type="file"
                accept=".xlsx,.xls,.csv"
                className="form-input"
                onChange={handleFileChange}
              />
            </div>

            <div className="form-field">
              <label htmlFor="import-sheet" className="form-label">
                Hoja del libro
              </label>
              <select
                id="import-sheet"
                className="form-select"
                value={excelState.selectedSheet}
                onChange={(e) => handleSheetChange(e.target.value)}
                disabled={excelState.sheetNames.length === 0}
              >
                {excelState.sheetNames.length === 0 ? (
                  <option value="">Cargue un archivo primero</option>
                ) : (
                  excelState.sheetNames.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          {excelState.rows.length > 0 ? (
            <>
              <div className="form-grid form-grid--3">
                <div className="form-field">
                  <label htmlFor="header-row-select" className="form-label">
                    Fila de encabezados
                  </label>
                  <select
                    id="header-row-select"
                    className="form-select"
                    value={excelState.headerRowIndex}
                    onChange={(e) => handleHeaderRowChange(e.target.value)}
                  >
                    {excelState.rows.slice(0, 20).map((row, idx) => (
                      <option key={idx} value={idx}>
                        Fila {idx + 1}: {row.filter(Boolean).slice(0, 4).join(' | ') || '(vacía)'}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label htmlFor="map-apellido-nombre" className="form-label">
                    Columna Apellido y Nombre
                  </label>
                  <select
                    id="map-apellido-nombre"
                    className="form-select"
                    value={excelState.mapping.apellidoNombreCol}
                    onChange={(e) => handleMappingChange('apellidoNombreCol', e.target.value)}
                  >
                    <option value={-1}>No usar (o usar columnas separadas)</option>
                    {columnOptions.map((c) => (
                      <option key={c.idx} value={c.idx}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label htmlFor="map-dorsal" className="form-label">
                    Columna Dorsal / Camiseta
                  </label>
                  <select
                    id="map-dorsal"
                    className="form-select"
                    value={excelState.mapping.dorsalCol}
                    onChange={(e) => handleMappingChange('dorsalCol', e.target.value)}
                  >
                    <option value={-1}>Sin columna de dorsal</option>
                    {columnOptions.map((c) => (
                      <option key={c.idx} value={c.idx}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label htmlFor="map-apellido" className="form-label">
                    Columna Apellido (si está separado)
                  </label>
                  <select
                    id="map-apellido"
                    className="form-select"
                    value={excelState.mapping.apellidoCol}
                    onChange={(e) => handleMappingChange('apellidoCol', e.target.value)}
                  >
                    <option value={-1}>No aplica</option>
                    {columnOptions.map((c) => (
                      <option key={c.idx} value={c.idx}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label htmlFor="map-nombre" className="form-label">
                    Columna Nombre (si está separado)
                  </label>
                  <select
                    id="map-nombre"
                    className="form-select"
                    value={excelState.mapping.nombreCol}
                    onChange={(e) => handleMappingChange('nombreCol', e.target.value)}
                  >
                    <option value={-1}>No aplica</option>
                    {columnOptions.map((c) => (
                      <option key={c.idx} value={c.idx}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label htmlFor="map-dni" className="form-label">
                    Columna DNI / Documento
                  </label>
                  <select
                    id="map-dni"
                    className="form-select"
                    value={excelState.mapping.dniCol}
                    onChange={(e) => handleMappingChange('dniCol', e.target.value)}
                  >
                    <option value={-1}>Sin columna DNI</option>
                    {columnOptions.map((c) => (
                      <option key={c.idx} value={c.idx}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label htmlFor="map-rol" className="form-label">
                    Columna Rol (DT / AT / PF / M)
                  </label>
                  <select
                    id="map-rol"
                    className="form-select"
                    value={excelState.mapping.rolCol}
                    onChange={(e) => handleMappingChange('rolCol', e.target.value)}
                  >
                    <option value={-1}>Sin columna de rol</option>
                    {columnOptions.map((c) => (
                      <option key={c.idx} value={c.idx}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label htmlFor="map-capitan" className="form-label">
                    Columna Capitán
                  </label>
                  <select
                    id="map-capitan"
                    className="form-select"
                    value={excelState.mapping.capitanCol}
                    onChange={(e) => handleMappingChange('capitanCol', e.target.value)}
                  >
                    <option value={-1}>Sin columna de capitán</option>
                    {columnOptions.map((c) => (
                      <option key={c.idx} value={c.idx}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label htmlFor="map-libero" className="form-label">
                    Columna Líbero
                  </label>
                  <select
                    id="map-libero"
                    className="form-select"
                    value={excelState.mapping.liberoCol}
                    onChange={(e) => handleMappingChange('liberoCol', e.target.value)}
                  >
                    <option value={-1}>Sin columna de líbero</option>
                    {columnOptions.map((c) => (
                      <option key={c.idx} value={c.idx}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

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
                      onChange={(e) =>
                        setDestinoEquipo((prev) => ({ ...prev, modo: e.target.value }))
                      }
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
                        onChange={(e) =>
                          setDestinoEquipo((prev) => ({
                            ...prev,
                            equipoExistenteId: e.target.value,
                          }))
                        }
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
                          onChange={(e) =>
                            setDestinoEquipo((prev) => ({
                              ...prev,
                              nombreEquipo: e.target.value,
                            }))
                          }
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
                          onChange={(e) =>
                            setDestinoEquipo((prev) => ({
                              ...prev,
                              categoria: e.target.value,
                            }))
                          }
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
                          onChange={(e) =>
                            setDestinoEquipo((prev) => ({ ...prev, rama: e.target.value }))
                          }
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
                          onChange={(e) =>
                            setDestinoEquipo((prev) => ({
                              ...prev,
                              localidad: e.target.value,
                            }))
                          }
                        />
                      </div>
                    </>
                  )}
                </div>
              </div>

              {preview ? (
                <div className="page-stack">
                  {preview.errores.map((err) => (
                    <AlertBanner key={err} tone="danger" message={err} />
                  ))}
                  {preview.advertencias.map((adv) => (
                    <AlertBanner key={adv} tone="warning" message={adv} />
                  ))}

                  <div className="two-col-grid">
                    <div className="panel">
                      <div className="panel-header">
                        <div>
                          <h3 className="panel-title">
                            Vista previa de jugadores ({preview.jugadores.length})
                          </h3>
                          <p className="panel-subtitle">
                            Verifique dorsales, capitán y líbero antes de confirmar
                          </p>
                        </div>
                      </div>
                      <div className="panel-body table-wrap">
                        <table className="data-table">
                          <thead>
                            <tr>
                              <th>Dorsal</th>
                              <th>Apellido y Nombre</th>
                              <th>DNI</th>
                              <th>Marca</th>
                            </tr>
                          </thead>
                          <tbody>
                            {preview.jugadores.map((j) => (
                              <tr key={j.id}>
                                <td className="tabular-nums">{j.dorsal || '—'}</td>
                                <td>{j.apellidoNombre}</td>
                                <td className="tabular-nums">{j.dni || '—'}</td>
                                <td>
                                  <div className="row-actions">
                                    {j.esCapitan ? <StatusBadge tone="info" label="Capitán" /> : null}
                                    {j.esLibero ? <StatusBadge tone="warning" label="Líbero" /> : null}
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <div className="panel">
                      <div className="panel-header">
                        <div>
                          <h3 className="panel-title">
                            Cuerpo técnico detectado ({preview.cuerpoTecnico.length})
                          </h3>
                          <p className="panel-subtitle">DT, AT, PF, Médico u otros responsables</p>
                        </div>
                      </div>
                      <div className="panel-body">
                        {preview.cuerpoTecnico.length === 0 ? (
                          <div className="empty-state">
                            No se detectaron oficiales técnicos en esta hoja (puede agregarlos luego desde Equipos).
                          </div>
                        ) : (
                          <div className="table-wrap">
                            <table className="data-table">
                              <thead>
                                <tr>
                                  <th>Rol</th>
                                  <th>Apellido y Nombre</th>
                                  <th>DNI</th>
                                </tr>
                              </thead>
                              <tbody>
                                {preview.cuerpoTecnico.map((ct) => (
                                  <tr key={ct.id}>
                                    <td>
                                      <StatusBadge tone="neutral" label={ct.rol} />
                                    </td>
                                    <td>{ct.apellidoNombre}</td>
                                    <td className="tabular-nums">{ct.dni || '—'}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}

                        <div className="form-actions" style={{ marginTop: '18px' }}>
                          <button
                            type="button"
                            className="btn btn-primary"
                            onClick={handleConfirmImport}
                            disabled={saving || preview.errores.length > 0}
                          >
                            <Check size={16} />
                            <span>Confirmar e importar lista</span>
                          </button>
                          {preview.errores.length > 0 ? (
                            <span style={{ fontSize: '0.82rem', color: 'var(--color-danger)' }}>
                              <AlertTriangle size={14} style={{ verticalAlign: 'middle' }} /> Corrija los errores para guardar
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}
            </>
          ) : (
            <div className="empty-state">
              <Upload size={22} style={{ marginBottom: '8px' }} />
              <div>Seleccione un archivo Excel (.xlsx, .xls o .csv) para previsualizar y mapear sus columnas.</div>
            </div>
          )}
        </div>
      </section>

      <section className="panel" aria-label="Listas importadas">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Listas de buena fe guardadas ({listas.length})</h2>
            <p className="panel-subtitle">Disponibles para editar en Equipos y vincular en Partidos</p>
          </div>
        </div>
        <div className="panel-body">
          {listas.length === 0 ? (
            <div className="empty-state">No hay listas de buena fe registradas en este torneo.</div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Equipo</th>
                    <th>Categoría / Rama</th>
                    <th>Origen</th>
                    <th>Jugadores</th>
                    <th>Oficiales</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {listas.map((lista) => {
                    const eq = equipoPorId.get(lista.equipoId);
                    return (
                      <tr key={lista.id}>
                        <td>
                          <strong>{eq?.nombre ?? 'Equipo no encontrado'}</strong>
                        </td>
                        <td>{eq ? `${eq.categoria} · ${eq.rama}` : '—'}</td>
                        <td>{lista.nombreArchivo || 'Carga manual'}</td>
                        <td className="tabular-nums">{lista.jugadores?.length ?? 0}</td>
                        <td className="tabular-nums">{lista.cuerpoTecnico?.length ?? 0}</td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => handleDeleteLista(lista)}
                            aria-label={`Eliminar lista de ${eq?.nombre ?? 'equipo'}`}
                          >
                            <Trash2 size={14} />
                          </button>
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
