import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Download,
  ExternalLink,
  FileText,
  Printer,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { db } from '@/database/db';
import {
  MAX_JUGADORES_RECUADRO_EQUIPOS,
  NOMBRE_ARCHIVO_EXCEL_OFICIAL,
  cargarPlantillaExcelOficialBytes,
  construirDatosEncabezadoPlanilla,
  construirFilasRecuadroEquipos,
} from '@/excel/planillaExcelGenerator';
import {
  abrirOImprimirPlanillaPdfOficial,
  construirNombreArchivoPlanillaPdf,
  crearBlobPlanillaPdf,
  descargarPlanillaPdfOficial,
  generarPlanillaOficialPdfBytes,
} from '@/pdf/planillaGenerator';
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

  const partidos =
    useLiveQuery(
      () => (torneoId ? db.partidos.where('torneoId').equals(torneoId).toArray() : []),
      [torneoId]
    ) ?? EMPTY_ARRAY;

  const equiposRaw =
    useLiveQuery(
      () => (torneoId ? db.equipos.where('torneoId').equals(torneoId).toArray() : []),
      [torneoId]
    ) ?? EMPTY_ARRAY;

  const equipos = useMemo(
    () => [...equiposRaw].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
    [equiposRaw]
  );

  // Consultar todas las listas locales para garantizar recuperación por equipoId, equipoSyncId o listaId
  const todasLasListas =
    useLiveQuery(() => db.listasBuenaFe.toArray(), []) ?? EMPTY_ARRAY;

  const [modoSeleccion, setModoSeleccion] = useState('partido');
  const [partidoId, setPartidoId] = useState(paramPartidoId);
  const [equipoADirectoId, setEquipoADirectoId] = useState('');
  const [equipoBDirectoId, setEquipoBDirectoId] = useState('');

  const [plantillaLista, setPlantillaLista] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    let activo = true;
    cargarPlantillaExcelOficialBytes()
      .then(() => {
        if (activo) setPlantillaLista(true);
      })
      .catch((err) => {
        if (activo) {
          setPlantillaLista(false);
          setFeedback({
            tone: 'danger',
            message:
              err?.message ||
              `No se encontró el archivo oficial "${NOMBRE_ARCHIVO_EXCEL_OFICIAL}".`,
          });
        }
      });
    return () => {
      activo = false;
    };
  }, []);

  useEffect(() => {
    if (paramPartidoId) {
      setModoSeleccion('partido');
      setPartidoId(paramPartidoId);
    } else if (partidos.length > 0 && !partidoId) {
      setPartidoId(String(partidos[0].id));
    } else if (partidos.length === 0 && equipos.length >= 2 && modoSeleccion === 'partido') {
      setModoSeleccion('equipos');
    }
  }, [paramPartidoId, partidos, partidoId, equipos.length, modoSeleccion]);

  useEffect(() => {
    if (modoSeleccion === 'equipos' && equipos.length > 0) {
      if (!equipoADirectoId || !equipos.some((e) => String(e.id) === String(equipoADirectoId))) {
        setEquipoADirectoId(String(equipos[0]?.id ?? ''));
      }
      if (!equipoBDirectoId || !equipos.some((e) => String(e.id) === String(equipoBDirectoId))) {
        const segundo = equipos[1] ?? equipos[0];
        setEquipoBDirectoId(segundo ? String(segundo.id) : '');
      }
    }
  }, [modoSeleccion, equipos, equipoADirectoId, equipoBDirectoId]);

  const equipoPorId = useMemo(() => {
    const map = new Map();
    equipos.forEach((e) => map.set(Number(e.id), e));
    return map;
  }, [equipos]);

  const { listaPorEquipoId, listaPorEquipoSyncId, listaPorId } = useMemo(() => {
    const porEqId = new Map();
    const porEqSyncId = new Map();
    const porId = new Map();

    const ordenadas = [...todasLasListas].sort((a, b) =>
      String(b.updatedAt ?? '').localeCompare(String(a.updatedAt ?? ''))
    );

    for (const l of ordenadas) {
      porId.set(Number(l.id), l);
      if (l.equipoId && !porEqId.has(Number(l.equipoId))) {
        porEqId.set(Number(l.equipoId), l);
      }
      if (l.equipoSyncId && !porEqSyncId.has(String(l.equipoSyncId))) {
        porEqSyncId.set(String(l.equipoSyncId), l);
      }
    }

    return {
      listaPorEquipoId: porEqId,
      listaPorEquipoSyncId: porEqSyncId,
      listaPorId: porId,
    };
  }, [todasLasListas]);

  const resolverListaDeEquipo = (equipo, fallbackListaId = null) => {
    if (!equipo && !fallbackListaId) return null;
    if (equipo?.id && listaPorEquipoId.has(Number(equipo.id))) {
      return listaPorEquipoId.get(Number(equipo.id));
    }
    if (equipo?.syncId && listaPorEquipoSyncId.has(String(equipo.syncId))) {
      return listaPorEquipoSyncId.get(String(equipo.syncId));
    }
    if (fallbackListaId && listaPorId.has(Number(fallbackListaId))) {
      return listaPorId.get(Number(fallbackListaId));
    }
    return null;
  };

  const partidoActual =
    modoSeleccion === 'partido'
      ? partidos.find((p) => Number(p.id) === Number(partidoId)) ?? null
      : null;

  const equipoA =
    modoSeleccion === 'partido'
      ? partidoActual
        ? equipoPorId.get(Number(partidoActual.equipoAId)) ?? null
        : null
      : equipoADirectoId
        ? equipoPorId.get(Number(equipoADirectoId)) ?? null
        : null;

  const equipoB =
    modoSeleccion === 'partido'
      ? partidoActual
        ? equipoPorId.get(Number(partidoActual.equipoBId)) ?? null
        : null
      : equipoBDirectoId
        ? equipoPorId.get(Number(equipoBDirectoId)) ?? null
        : null;

  const listaA = resolverListaDeEquipo(equipoA, partidoActual?.listaAId);
  const listaB = resolverListaDeEquipo(equipoB, partidoActual?.listaBId);

  const encabezadoPlanilla = useMemo(
    () =>
      construirDatosEncabezadoPlanilla({
        partido: partidoActual,
        equipoA,
        equipoB,
      }),
    [partidoActual, equipoA, equipoB]
  );

  const distribucionEquipos = useMemo(
    () =>
      construirFilasRecuadroEquipos({
        listaA,
        listaB,
        equipoA,
        equipoB,
      }),
    [listaA, listaB, equipoA, equipoB]
  );

  const equiposValidosParaGenerar = Boolean(
    equipoA && equipoB && equipoA.id !== equipoB.id
  );

  const [pdfPreviewUrl, setPdfPreviewUrl] = useState('');

  useEffect(() => {
    if (!plantillaLista || !equiposValidosParaGenerar) {
      setPdfPreviewUrl('');
      return undefined;
    }

    let cancelado = false;
    let objectUrl = '';

    generarPlanillaOficialPdfBytes({
      partido: partidoActual,
      listaA,
      listaB,
      equipoA,
      equipoB,
    })
      .then((bytes) => {
        if (cancelado) return;
        objectUrl = URL.createObjectURL(crearBlobPlanillaPdf(bytes));
        setPdfPreviewUrl(objectUrl);
      })
      .catch(() => {
        if (!cancelado) setPdfPreviewUrl('');
      });

    return () => {
      cancelado = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [plantillaLista, equiposValidosParaGenerar, partidoActual, listaA, listaB, equipoA, equipoB]);

  const handleAccionPdfOficial = async (accion = 'descargar') => {
    if (!equipoA || !equipoB) {
      setFeedback({
        tone: 'warning',
        message: 'Seleccione el partido o ambos equipos (Equipo A y Equipo B) antes de generar el PDF oficial.',
      });
      return;
    }

    if (equipoA.id === equipoB.id) {
      setFeedback({
        tone: 'danger',
        message: 'El Equipo A y el Equipo B deben ser equipos distintos.',
      });
      return;
    }

    setGenerating(true);
    setFeedback(null);
    try {
      const pdfBytes = await generarPlanillaOficialPdfBytes({
        partido: partidoActual,
        listaA,
        listaB,
        equipoA,
        equipoB,
      });

      const nombreDescarga = construirNombreArchivoPlanillaPdf({
        equipoA,
        equipoB,
      });

      if (accion === 'imprimir') {
        abrirOImprimirPlanillaPdfOficial(pdfBytes, { imprimir: true });
      } else if (accion === 'visualizar') {
        abrirOImprimirPlanillaPdfOficial(pdfBytes, { imprimir: false });
      } else {
        descargarPlanillaPdfOficial(pdfBytes, nombreDescarga);
      }

      if (accion === 'descargar' && partidoActual && torneoId) {
        await registrarPlanillaGenerada({
          torneoId,
          partidoId: partidoActual.id,
          formato: 'PDF',
          plantillaUsada: NOMBRE_ARCHIVO_EXCEL_OFICIAL,
        });
      }

      if (accion === 'descargar') {
        setFeedback({
          tone: 'success',
          message: `PDF oficial "${nombreDescarga}" generado en tamaño A4 conservando fielmente el diseño de "${NOMBRE_ARCHIVO_EXCEL_OFICIAL}" (PARTIDO N.º vacío para carga manual).`,
        });
      }
    } catch (err) {
      setFeedback({
        tone: 'danger',
        message:
          err?.message ||
          'Ocurrió un error al generar el PDF oficial de la planilla.',
      });
    } finally {
      setGenerating(false);
    }
  };

  const haySeleccionActiva =
    modoSeleccion === 'partido' ? Boolean(partidoActual) : Boolean(equipoA || equipoB);

  return (
    <div className="page-stack">
      <AlertBanner
        tone={feedback?.tone}
        message={feedback?.message}
        onClose={() => setFeedback(null)}
      />

      <section className="panel" aria-label="Generación de planilla oficial de juego en PDF">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Planilla oficial de juego (PDF A4)</h2>
            <p className="panel-subtitle">
              Genera directamente el PDF oficial A4 a partir de «{NOMBRE_ARCHIVO_EXCEL_OFICIAL}» completando equipos, jugadores, rama, categoría y cancha (PARTIDO N.º vacío)
            </p>
          </div>
          <StatusBadge
            tone={plantillaLista ? 'success' : 'warning'}
            label={
              plantillaLista
                ? `Plantilla oficial activa (${NOMBRE_ARCHIVO_EXCEL_OFICIAL} → PDF A4)`
                : 'Verificando plantilla oficial...'
            }
          />
        </div>

        <div className="panel-body page-stack">
          <div className="subnav-tabs" role="tablist" aria-label="Modo de selección de equipos">
            <button
              type="button"
              role="tab"
              aria-selected={modoSeleccion === 'partido'}
              className={`subnav-tab ${modoSeleccion === 'partido' ? 'is-active' : ''}`}
              onClick={() => setModoSeleccion('partido')}
            >
              <span>Por partido registrado</span>
              <span className="subnav-count">{partidos.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={modoSeleccion === 'equipos'}
              className={`subnav-tab ${modoSeleccion === 'equipos' ? 'is-active' : ''}`}
              onClick={() => {
                setModoSeleccion('equipos');
                setSearchParams({});
              }}
            >
              <Users size={15} />
              <span>Selección directa (Equipo A y Equipo B)</span>
            </button>
          </div>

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
                  setEquipoADirectoId('');
                  setEquipoBDirectoId('');
                }}
              >
                {torneos.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nombre} ({t.temporada}){t.activo ? ' · Activo' : ''}
                  </option>
                ))}
              </select>
            </div>

            {modoSeleccion === 'partido' ? (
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
                    const a = equipoPorId.get(Number(p.equipoAId))?.nombre ?? 'Equipo A';
                    const b = equipoPorId.get(Number(p.equipoBId))?.nombre ?? 'Equipo B';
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
            ) : (
              <>
                <div className="form-field">
                  <label htmlFor="planilla-equipo-a" className="form-label">
                    Equipo A (columna izquierda de EQUIPOS)
                  </label>
                  <select
                    id="planilla-equipo-a"
                    className="form-select"
                    value={equipoADirectoId}
                    onChange={(e) => setEquipoADirectoId(e.target.value)}
                  >
                    <option value="">Seleccionar Equipo A...</option>
                    {equipos.map((eq) => (
                      <option key={eq.id} value={eq.id}>
                        {eq.nombre} ({eq.categoria} · {eq.rama})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label htmlFor="planilla-equipo-b" className="form-label">
                    Equipo B (columna derecha de EQUIPOS)
                  </label>
                  <select
                    id="planilla-equipo-b"
                    className="form-select"
                    value={equipoBDirectoId}
                    onChange={(e) => setEquipoBDirectoId(e.target.value)}
                  >
                    <option value="">Seleccionar Equipo B...</option>
                    {equipos.map((eq) => (
                      <option key={eq.id} value={eq.id}>
                        {eq.nombre} ({eq.categoria} · {eq.rama})
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}
          </div>

          {modoSeleccion === 'equipos' &&
          equipoA &&
          equipoB &&
          equipoA.id === equipoB.id ? (
            <AlertBanner
              tone="warning"
              message="Seleccione dos equipos diferentes para Equipo A y Equipo B."
            />
          ) : null}

          <div className="form-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => handleAccionPdfOficial('descargar')}
              disabled={!equiposValidosParaGenerar || generating || !plantillaLista}
            >
              <Download size={16} />
              <span>{generating ? 'Generando PDF oficial...' : 'PDF oficial'}</span>
            </button>

            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => handleAccionPdfOficial('visualizar')}
              disabled={!equiposValidosParaGenerar || generating || !plantillaLista}
            >
              <ExternalLink size={15} />
              <span>Visualizar PDF</span>
            </button>

            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => handleAccionPdfOficial('imprimir')}
              disabled={!equiposValidosParaGenerar || generating || !plantillaLista}
            >
              <Printer size={15} />
              <span>Imprimir A4</span>
            </button>

            <Link to="/equipos?tab=listas" className="btn btn-secondary btn-sm">
              Equipos y listas de buena fe
            </Link>

            <Link to="/partidos" className="btn btn-secondary btn-sm">
              Administrar partidos
            </Link>
          </div>
        </div>
      </section>

      {haySeleccionActiva ? (
        <>
          {pdfPreviewUrl ? (
            <section className="panel" aria-label="Vista previa del PDF oficial A4">
              <div className="panel-header">
                <div>
                  <h3 className="panel-title">Vista previa del documento PDF oficial (A4)</h3>
                  <p className="panel-subtitle">
                    {construirNombreArchivoPlanillaPdf({ equipoA, equipoB })} · Listo para visualizar, descargar e imprimir
                  </p>
                </div>
                <StatusBadge tone="success" label="A4 · 1 página · Diseño oficial" />
              </div>
              <div className="panel-body">
                <iframe
                  src={pdfPreviewUrl}
                  title="Vista previa PDF oficial A4"
                  style={{
                    width: '100%',
                    height: '540px',
                    border: '1px solid var(--color-border)',
                    borderRadius: 'var(--radius-sm)',
                    backgroundColor: '#f8fafc',
                  }}
                />
              </div>
            </section>
          ) : null}

          <div className="two-col-grid">
          <section className="panel" aria-label="Listas de buena fe recuperadas">
            <div className="panel-header">
              <div>
                <h3 className="panel-title">Jugadores recuperados para «EQUIPOS»</h3>
                <p className="panel-subtitle">
                  Datos tomados directamente de las listas de buena fe registradas en Equipos y jugadores
                </p>
              </div>
              <FileText size={18} color="var(--color-text-muted)" aria-hidden="true" />
            </div>

            <div className="panel-body page-stack">
              <div className="team-summary-strip">
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem' }}>
                  <ShieldCheck size={16} color="#0284c7" />
                  <span>
                    <strong>Integridad del documento oficial:</strong> conserva intactos bordes, dimensiones y diseño de «{NOMBRE_ARCHIVO_EXCEL_OFICIAL}», dejando PARTIDO N.º vacío para la mesa de control.
                  </span>
                </div>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
                  gap: '8px',
                  fontSize: '0.79rem',
                }}
                aria-label="Datos de encabezado a completar en la planilla oficial"
              >
                <div className="equipos-preview-legend-card">
                  <span>
                    <strong>Rama:</strong> {encabezadoPlanilla.rama || '—'}
                  </span>
                </div>
                <div className="equipos-preview-legend-card">
                  <span>
                    <strong>Categoría:</strong> {encabezadoPlanilla.categoria || '—'}
                  </span>
                </div>
                <div className="equipos-preview-legend-card">
                  <span>
                    <strong>Cancha:</strong> {encabezadoPlanilla.cancha || '—'}
                  </span>
                </div>
                <div className="equipos-preview-legend-card">
                  <span>
                    <strong>Partido N.º:</strong> <em>Vacío (manual)</em>
                  </span>
                </div>
              </div>

              {distribucionEquipos.resumenA.totalRegistrados === 0 ||
              distribucionEquipos.resumenB.totalRegistrados === 0 ? (
                <AlertBanner
                  tone="warning"
                  message="Uno o ambos equipos aún no tienen jugadores en su lista de buena fe. Puede cargarlos desde Equipos y jugadores."
                />
              ) : null}

              {distribucionEquipos.resumenA.excedentes > 0 ||
              distribucionEquipos.resumenB.excedentes > 0 ? (
                <AlertBanner
                  tone="info"
                  message={`El recuadro original «EQUIPOS» posee ${MAX_JUGADORES_RECUADRO_EQUIPOS} filas por equipo (BJ27:BW54). Se colocan los primeros ${MAX_JUGADORES_RECUADRO_EQUIPOS} jugadores sin agregar filas ni alterar el diseño original.`}
                />
              ) : null}

              <div className="two-col-grid--equal" style={{ display: 'grid', gap: '12px' }}>
                {[
                  {
                    titulo: 'Equipo A (Izquierda · BJ / BK:BP)',
                    eq: equipoA,
                    resumen: distribucionEquipos.resumenA,
                  },
                  {
                    titulo: 'Equipo B (Derecha · BQ:BV / BW)',
                    eq: equipoB,
                    resumen: distribucionEquipos.resumenB,
                  },
                ].map(({ titulo, eq, resumen }) => (
                  <div
                    key={titulo}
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
                      <div>
                        <div style={{ fontSize: '0.73rem', color: 'var(--color-text-muted)' }}>
                          {titulo}
                        </div>
                        <strong style={{ fontSize: '0.86rem' }}>
                          {eq?.nombre ?? 'Sin seleccionar'} ({resumen.jugadores.length}/
                          {MAX_JUGADORES_RECUADRO_EQUIPOS})
                        </strong>
                      </div>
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

                    {resumen.jugadores.length === 0 ? (
                      <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
                        Sin jugadores registrados en lista de buena fe
                      </div>
                    ) : (
                      <div
                        style={{
                          maxHeight: '260px',
                          overflowY: 'auto',
                          fontSize: '0.79rem',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '3px',
                        }}
                      >
                        {resumen.jugadores.map((j, idx) => (
                          <div key={j.id || idx} className="tabular-nums">
                            <strong>{j.dorsal ? `#${j.dorsal}` : '—'}</strong> · {j.apellidoNombre}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section className="panel" aria-label="Vista previa del recuadro EQUIPOS">
            <div className="panel-header">
              <div>
                <h3 className="panel-title">Recuadro «EQUIPOS» (sector inferior derecho)</h3>
                <p className="panel-subtitle">
                  Distribución exacta en celdas BJ27:BW54 sobre «{NOMBRE_ARCHIVO_EXCEL_OFICIAL}»
                </p>
              </div>
              <StatusBadge tone="info" label="Diseño original intacto" />
            </div>

            <div className="panel-body">
              <div className="equipos-preview-legend" aria-label="Referencia de columnas">
                <div className="equipos-preview-legend-card">
                  <span>
                    <strong>Equipo A:</strong> {equipoA?.nombre ?? '—'}
                  </span>
                  <span className="tabular-nums" style={{ color: 'var(--color-text-muted)' }}>
                    BJ · BK:BP
                  </span>
                </div>
                <div className="equipos-preview-legend-card">
                  <span>
                    <strong>Equipo B:</strong> {equipoB?.nombre ?? '—'}
                  </span>
                  <span className="tabular-nums" style={{ color: 'var(--color-text-muted)' }}>
                    BQ:BV · BW
                  </span>
                </div>
              </div>

              <div className="equipos-official-box" aria-label="Simulación fiel del recuadro EQUIPOS del Excel oficial">
                <div className="equipos-official-header">
                  <span className="equipos-official-side-tag">
                    <span className="equipos-official-oval" aria-hidden="true" />
                    <span>A o B</span>
                  </span>
                  <span style={{ letterSpacing: '0.18em' }}>E Q U I P O S</span>
                  <span className="equipos-official-side-tag">
                    <span>A o B</span>
                    <span className="equipos-official-oval" aria-hidden="true" />
                  </span>
                </div>

                <table className="equipos-official-table">
                  <tbody>
                    {distribucionEquipos.filas.map((fila) => (
                      <tr key={fila.filaExcel} title={`Filas Excel ${fila.rangoFilaExcel}`}>
                        <td className="col-dorsal" title={fila.celdaDorsalA}>
                          {fila.dorsalA}
                        </td>
                        <td className="col-nombre" title={`${fila.celdaNombreA}:BP${fila.filaExcel + 1}`}>
                          {fila.nombreA}
                        </td>
                        <td className="col-nombre" title={`${fila.celdaNombreB}:BV${fila.filaExcel + 1}`}>
                          {fila.nombreB}
                        </td>
                        <td className="col-dorsal" title={fila.celdaDorsalB}>
                          {fila.dorsalB}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div
                  className="equipos-official-untouched"
                  title="Apartados conservados vacíos exactamente como en el archivo original"
                >
                  <div className="equipos-official-banner">LIBERO</div>
                  <table className="equipos-official-table">
                    <tbody>
                      <tr>
                        <td className="col-dorsal" />
                        <td className="col-nombre" />
                        <td className="col-nombre" />
                        <td className="col-dorsal" />
                      </tr>
                      <tr>
                        <td className="col-dorsal" />
                        <td className="col-nombre" />
                        <td className="col-nombre" />
                        <td className="col-dorsal" />
                      </tr>
                    </tbody>
                  </table>

                  <div className="equipos-official-banner">OFICIALES</div>
                  {['DT', 'AT', 'T', 'M'].map((rol) => (
                    <div key={rol} className="equipos-official-staff-row">
                      <div />
                      <div className="equipos-official-staff-role">{rol}</div>
                      <div />
                    </div>
                  ))}

                  <div className="equipos-official-banner">FIRMAS</div>
                  <div className="equipos-official-signatures">
                    <div>Capitan</div>
                    <div>Capitan</div>
                    <div style={{ borderBottom: 'none' }}>Tecnico</div>
                    <div style={{ borderBottom: 'none' }}>Tecnico</div>
                  </div>
                </div>
              </div>
            </div>
          </section>
          </div>
        </>
      ) : (
        <div className="panel">
          <div className="empty-state">
            Seleccione un partido registrado en{' '}
            <Link to="/partidos" style={{ color: 'var(--color-accent)', fontWeight: 600 }}>
              Partidos
            </Link>{' '}
            o elija directamente Equipo A y Equipo B para generar el PDF oficial de la planilla.
          </div>
        </div>
      )}
    </div>
  );
}
