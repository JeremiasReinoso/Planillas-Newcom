import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useSearchParams } from 'react-router-dom';
import {
  FileText,
  Download,
  Printer,
  Upload,
  SlidersHorizontal,
  RotateCcw,
  RefreshCw,
} from 'lucide-react';
import { db } from '@/database/db';
import {
  DEFAULT_COORDENADAS_PLANTILLA,
  guardarCoordenadasPlantilla,
  guardarPlantillaOficialPdf,
  obtenerPlantillaOficial,
  restablecerPlantillaOficial,
} from '@/pdf/planillaCoordinates';
import { generarPlanillaPdf } from '@/pdf/planillaGenerator';
import { registrarPlanillaGenerada } from '@/services/partidosService';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { AlertBanner } from '@/components/ui/AlertBanner';

const EMPTY_ARRAY = [];

export function PlanillasPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const paramPartidoId = searchParams.get('partidoId') ?? '';

  const torneos = useLiveQuery(() => db.torneos.toArray(), []) ?? EMPTY_ARRAY;
  const torneoActivo = torneos.find((t) => Boolean(t.activo)) ?? torneos[0] ?? null;

  const [torneoSeleccionadoId, setTorneoSeleccionadoId] = useState('');
  const torneoId = Number(torneoSeleccionadoId || torneoActivo?.id || 0);
  const torneoActual = torneos.find((t) => t.id === torneoId) ?? null;

  const partidos =
    useLiveQuery(
      () => (torneoId ? db.partidos.where('torneoId').equals(torneoId).toArray() : []),
      [torneoId]
    ) ?? EMPTY_ARRAY;

  const equipos =
    useLiveQuery(
      () => (torneoId ? db.equipos.where('torneoId').equals(torneoId).toArray() : []),
      [torneoId]
    ) ?? EMPTY_ARRAY;

  const listas =
    useLiveQuery(
      () => (torneoId ? db.listasBuenaFe.where('torneoId').equals(torneoId).toArray() : []),
      [torneoId]
    ) ?? EMPTY_ARRAY;

  const [partidoId, setPartidoId] = useState(paramPartidoId);
  const [plantillaInfo, setPlantillaInfo] = useState({
    bytes: null,
    source: 'base',
    nombreArchivo: 'Plantilla base A4 (referencia oficial)',
    coordenadas: DEFAULT_COORDENADAS_PLANTILLA,
  });

  const [showCalibracion, setShowCalibracion] = useState(false);
  const [coordsText, setCoordsText] = useState(
    JSON.stringify(DEFAULT_COORDENADAS_PLANTILLA, null, 2)
  );
  const [pdfUrl, setPdfUrl] = useState('');
  const [pdfBytes, setPdfBytes] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const iframeRef = useRef(null);

  useEffect(() => {
    if (paramPartidoId) {
      setPartidoId(paramPartidoId);
    } else if (!partidoId && partidos.length > 0) {
      setPartidoId(String(partidos[0].id));
    }
  }, [paramPartidoId, partidos, partidoId]);

  const cargarEstadoPlantilla = async () => {
    const info = await obtenerPlantillaOficial();
    setPlantillaInfo(info);
    setCoordsText(JSON.stringify(info.coordenadas, null, 2));
  };

  useEffect(() => {
    cargarEstadoPlantilla();
  }, []);

  useEffect(() => {
    return () => {
      if (pdfUrl) URL.revokeObjectURL(pdfUrl);
    };
  }, [pdfUrl]);

  const equipoPorId = useMemo(() => {
    const map = new Map();
    equipos.forEach((e) => map.set(e.id, e));
    return map;
  }, [equipos]);

  const listaPorEquipoId = useMemo(() => {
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

  const listaPorId = useMemo(() => {
    const map = new Map();
    listas.forEach((l) => map.set(l.id, l));
    return map;
  }, [listas]);

  const partidoActual = partidos.find((p) => p.id === Number(partidoId)) ?? null;
  const equipoA = partidoActual ? equipoPorId.get(partidoActual.equipoAId) ?? null : null;
  const equipoB = partidoActual ? equipoPorId.get(partidoActual.equipoBId) ?? null : null;

  const listaA = partidoActual
    ? listaPorEquipoId.get(partidoActual.equipoAId) ??
      (partidoActual.listaAId ? listaPorId.get(partidoActual.listaAId) : null) ??
      null
    : null;

  const listaB = partidoActual
    ? listaPorEquipoId.get(partidoActual.equipoBId) ??
      (partidoActual.listaBId ? listaPorId.get(partidoActual.listaBId) : null) ??
      null
    : null;

  const generarVistaPrevia = async ({ registrar = false } = {}) => {
    if (!partidoActual) {
      setFeedback({ tone: 'warning', message: 'Seleccione un partido para generar la planilla.' });
      return null;
    }

    setGenerating(true);
    setFeedback(null);
    try {
      const bytes = await generarPlanillaPdf({
        torneo: torneoActual,
        partido: partidoActual,
        equipoA,
        equipoB,
        listaA,
        listaB,
        plantillaBytes: plantillaInfo.bytes,
        coordenadas: plantillaInfo.coordenadas,
      });

      const blob = new Blob([bytes], { type: 'application/pdf' });
      const nextUrl = URL.createObjectURL(blob);
      setPdfUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return nextUrl;
      });
      setPdfBytes(bytes);

      if (registrar) {
        await registrarPlanillaGenerada({
          torneoId,
          partidoId: partidoActual.id,
          formato: 'A4',
          plantillaUsada: plantillaInfo.source,
        });
      }

      return bytes;
    } catch (err) {
      setFeedback({
        tone: 'danger',
        message: err?.message || 'Ocurrió un error al generar el PDF con pdf-lib.',
      });
      return null;
    } finally {
      setGenerating(false);
    }
  };

  useEffect(() => {
    if (partidoActual) {
      generarVistaPrevia({ registrar: false });
    } else {
      setPdfUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return '';
      });
      setPdfBytes(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    partidoActual?.id,
    listaA?.updatedAt,
    listaB?.updatedAt,
    plantillaInfo.bytes,
    plantillaInfo.coordenadas,
  ]);

  const handleDescargar = async () => {
    const bytes = pdfBytes ?? (await generarVistaPrevia({ registrar: false }));
    if (!bytes || !partidoActual) return;

    await registrarPlanillaGenerada({
      torneoId,
      partidoId: partidoActual.id,
      formato: 'A4',
      plantillaUsada: plantillaInfo.source,
    });

    const blob = new Blob([bytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const nombre = [
      'planilla',
      partidoActual.numeroPartido ? `P${partidoActual.numeroPartido}` : '',
      equipoA?.nombre || 'EqA',
      'vs',
      equipoB?.nombre || 'EqB',
    ]
      .filter(Boolean)
      .join('-')
      .replace(/\s+/g, '_')
      .toLowerCase();

    const link = document.createElement('a');
    link.href = url;
    link.download = `${nombre}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    setFeedback({
      tone: 'success',
      message: 'Planilla PDF A4 descargada y registrada en el historial del torneo.',
    });
  };

  const handleImprimir = async () => {
    if (!pdfUrl) {
      await generarVistaPrevia({ registrar: false });
    }
    await registrarPlanillaGenerada({
      torneoId,
      partidoId: partidoActual.id,
      formato: 'A4',
      plantillaUsada: plantillaInfo.source,
    });
    if (iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.focus();
      iframeRef.current.contentWindow.print();
    }
  };

  const handleUploadPlantilla = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setFeedback(null);
    try {
      await guardarPlantillaOficialPdf(file);
      await cargarEstadoPlantilla();
      setFeedback({
        tone: 'success',
        message: `Plantilla oficial "${file.name}" cargada localmente en IndexedDB.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        message: err?.message || 'No se pudo cargar la plantilla PDF.',
      });
    }
  };

  const handleGuardarCoordenadas = async () => {
    setFeedback(null);
    try {
      const parsed = JSON.parse(coordsText);
      await guardarCoordenadasPlantilla(parsed);
      await cargarEstadoPlantilla();
      setFeedback({
        tone: 'success',
        message: 'Coordenadas de superposición guardadas y aplicadas.',
      });
    } catch {
      setFeedback({
        tone: 'danger',
        message: 'El JSON de coordenadas tiene un error de sintaxis.',
      });
    }
  };

  const handleRestablecerPlantilla = async () => {
    await restablecerPlantillaOficial({ soloCoordenadas: false });
    await cargarEstadoPlantilla();
    setFeedback({
      tone: 'info',
      message: 'Se restableció la plantilla a la configuración base.',
    });
  };

  return (
    <div className="page-stack">
      <AlertBanner
        tone={feedback?.tone}
        message={feedback?.message}
        onClose={() => setFeedback(null)}
      />

      <section className="panel" aria-label="Configuración de planilla y selección de partido">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Confección de planillas oficiales PDF (A4)</h2>
            <p className="panel-subtitle">
              Completa datos previos al encuentro y deja vacíos los casilleros de juego en vivo
            </p>
          </div>
          <StatusBadge
            tone={plantillaInfo.source === 'base' ? 'info' : 'success'}
            label={
              plantillaInfo.source === 'base'
                ? 'Formato base A4'
                : `Plantilla oficial (${plantillaInfo.nombreArchivo})`
            }
          />
        </div>

        <div className="panel-body page-stack">
          <div className="form-grid form-grid--3">
            <div className="form-field">
              <label htmlFor="planilla-torneo" className="form-label">
                Torneo
              </label>
              <select
                id="planilla-torneo"
                className="form-select"
                value={torneoId || ''}
                onChange={(e) => {
                  setTorneoSeleccionadoId(e.target.value);
                  setPartidoId('');
                }}
              >
                {torneos.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nombre} ({t.temporada}){t.activo ? ' · Activo' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field" style={{ gridColumn: 'span 2' }}>
              <label htmlFor="planilla-partido" className="form-label">
                Partido seleccionado
              </label>
              <select
                id="planilla-partido"
                className="form-select"
                value={partidoId}
                onChange={(e) => {
                  setPartidoId(e.target.value);
                  if (e.target.value) {
                    setSearchParams({ partidoId: e.target.value });
                  } else {
                    setSearchParams({});
                  }
                }}
              >
                <option value="">
                  {partidos.length === 0
                    ? 'No hay partidos en este torneo'
                    : 'Seleccionar partido...'}
                </option>
                {partidos.map((p) => {
                  const a = equipoPorId.get(p.equipoAId)?.nombre ?? 'Eq A';
                  const b = equipoPorId.get(p.equipoBId)?.nombre ?? 'Eq B';
                  return (
                    <option key={p.id} value={p.id}>
                      {p.numeroPartido ? `P${p.numeroPartido} · ` : ''}
                      {a} vs {b} ({p.categoria} · {p.rama}
                      {p.fecha ? ` · ${p.fecha}` : ''})
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          <div className="form-actions">
            <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
              <Upload size={14} />
              <span>Cargar plantilla PDF oficial (.pdf)</span>
              <input
                type="file"
                accept="application/pdf,.pdf"
                onChange={handleUploadPlantilla}
                style={{ display: 'none' }}
              />
            </label>

            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setShowCalibracion((v) => !v)}
            >
              <SlidersHorizontal size={14} />
              <span>{showCalibracion ? 'Ocultar coordenadas' : 'Calibrar coordenadas'}</span>
            </button>

            {plantillaInfo.source === 'indexeddb' ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleRestablecerPlantilla}
              >
                <RotateCcw size={14} />
                <span>Quitar plantilla subida</span>
              </button>
            ) : null}

            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => generarVistaPrevia({ registrar: false })}
              disabled={!partidoActual || generating}
            >
              <RefreshCw size={14} />
              <span>Actualizar vista previa</span>
            </button>

            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleDescargar}
              disabled={!partidoActual || generating}
            >
              <Download size={14} />
              <span>Descargar PDF A4</span>
            </button>

            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleImprimir}
              disabled={!partidoActual || !pdfUrl || generating}
            >
              <Printer size={14} />
              <span>Imprimir</span>
            </button>
          </div>

          {showCalibracion ? (
            <div className="panel" style={{ backgroundColor: '#fbfcfd' }}>
              <div className="panel-header">
                <div>
                  <h3 className="panel-title">Calibración de coordenadas PDF (puntos A4)</h3>
                  <p className="panel-subtitle">
                    Ajuste las posiciones X/Y de superposición cuando utilice una plantilla oficial externa
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={handleGuardarCoordenadas}
                >
                  Guardar coordenadas
                </button>
              </div>
              <div className="panel-body">
                <textarea
                  className="form-textarea code-block"
                  rows={12}
                  value={coordsText}
                  onChange={(e) => setCoordsText(e.target.value)}
                />
              </div>
            </div>
          ) : null}
        </div>
      </section>

      {partidoActual ? (
        <div className="two-col-grid">
          <section className="panel" aria-label="Verificación previa de datos">
            <div className="panel-header">
              <div>
                <h3 className="panel-title">Verificación previa de la planilla</h3>
                <p className="panel-subtitle">
                  Corrija nóminas o datos del partido antes de imprimir si detecta faltantes
                </p>
              </div>
              <FileText size={18} color="var(--color-text-muted)" aria-hidden="true" />
            </div>
            <div className="panel-body page-stack">
              <table className="system-status-table">
                <tbody>
                  <tr>
                    <th>Encuentro</th>
                    <td>
                      {equipoA?.nombre ?? '—'} vs {equipoB?.nombre ?? '—'}
                    </td>
                  </tr>
                  <tr>
                    <th>División</th>
                    <td>
                      {partidoActual.categoria} · {partidoActual.rama}
                    </td>
                  </tr>
                  <tr>
                    <th>Cancha / Zona</th>
                    <td>
                      {partidoActual.cancha || '—'} / {partidoActual.zona || '—'}
                    </td>
                  </tr>
                  <tr>
                    <th>Fecha / Hora</th>
                    <td>
                      {partidoActual.fecha || '—'} {partidoActual.hora || ''}
                    </td>
                  </tr>
                  <tr>
                    <th>Plantel {equipoA?.nombre ?? 'A'}</th>
                    <td className="tabular-nums">
                      {listaA ? `${listaA.jugadores?.length ?? 0} jugadores` : 'Sin lista vinculada'}
                    </td>
                  </tr>
                  <tr>
                    <th>Plantel {equipoB?.nombre ?? 'B'}</th>
                    <td className="tabular-nums">
                      {listaB ? `${listaB.jugadores?.length ?? 0} jugadores` : 'Sin lista vinculada'}
                    </td>
                  </tr>
                </tbody>
              </table>

              {!listaA || !listaB || (listaA.jugadores?.length ?? 0) === 0 || (listaB.jugadores?.length ?? 0) === 0 ? (
                <AlertBanner
                  tone="warning"
                  message="Uno o ambos equipos no tienen jugadores cargados en su lista de buena fe. Puede completarlos desde Equipos y jugadores."
                />
              ) : null}

              <div className="two-col-grid--equal" style={{ display: 'grid', gap: '12px' }}>
                {[
                  { label: 'Equipo A', eq: equipoA, lista: listaA },
                  { label: 'Equipo B', eq: equipoB, lista: listaB },
                ].map(({ label, eq, lista }) => (
                  <div
                    key={label}
                    style={{
                      border: '1px solid var(--color-border)',
                      borderRadius: 'var(--radius-sm)',
                      padding: '10px 12px',
                      backgroundColor: '#fbfcfd',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: '6px',
                        gap: '8px',
                      }}
                    >
                      <strong style={{ fontSize: '0.84rem' }}>
                        {eq?.nombre ?? label} ({lista?.jugadores?.length ?? 0})
                      </strong>
                      {eq ? (
                        <Link
                          to={`/equipos?tab=listas&equipoId=${eq.id}`}
                          style={{
                            fontSize: '0.76rem',
                            color: 'var(--color-accent)',
                            fontWeight: 600,
                          }}
                        >
                          Editar nómina
                        </Link>
                      ) : null}
                    </div>
                    {(lista?.jugadores?.length ?? 0) === 0 ? (
                      <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
                        Sin jugadores registrados
                      </div>
                    ) : (
                      <div
                        style={{
                          maxHeight: '160px',
                          overflowY: 'auto',
                          fontSize: '0.78rem',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '3px',
                        }}
                      >
                        {lista.jugadores.map((j) => (
                          <div key={j.id} className="tabular-nums">
                            <strong>{j.dorsal ? `#${j.dorsal}` : '—'}</strong> · {j.apellidoNombre}
                            {j.esCapitan ? ' (C)' : ''}
                            {j.esLibero ? ' (L)' : ''}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="form-actions">
                <Link to="/partidos" className="btn btn-secondary btn-sm">
                  Editar partido
                </Link>
                <Link to="/equipos?tab=listas" className="btn btn-secondary btn-sm">
                  Equipos y listas de buena fe
                </Link>
              </div>
            </div>
          </section>

          <section className="panel" aria-label="Vista previa PDF A4">
            <div className="panel-header">
              <div>
                <h3 className="panel-title">Vista previa del documento A4</h3>
                <p className="panel-subtitle">Generada en el navegador con pdf-lib</p>
              </div>
            </div>
            <div className="panel-body">
              {pdfUrl ? (
                <iframe
                  ref={iframeRef}
                  src={pdfUrl}
                  title="Vista previa planilla PDF"
                  className="pdf-preview-frame"
                />
              ) : (
                <div className="empty-state">Generando documento PDF...</div>
              )}
            </div>
          </section>
        </div>
      ) : (
        <div className="panel">
          <div className="empty-state">
            Seleccione o cree un partido en el módulo <Link to="/partidos" style={{ color: 'var(--color-accent)', fontWeight: 600 }}>Partidos</Link> para confeccionar su planilla oficial PDF.
          </div>
        </div>
      )}
    </div>
  );
}
