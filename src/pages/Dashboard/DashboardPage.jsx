import { Link } from 'react-router-dom';
import {
  Users,
  FileSpreadsheet,
  CalendarDays,
  FileText,
  Trophy,
  Wifi,
  WifiOff,
  HardDrive,
  ArrowRight,
  Cloud,
} from 'lucide-react';
import { MetricTile } from '@/components/ui/MetricTile';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useAppSummary } from '@/hooks/useAppSummary';
import {
  CATEGORIAS_OFICIALES,
  RAMAS_OFICIALES,
  SYNC_STATUS_LABELS,
} from '@/utils/constants';

const FLUJO_OPERATIVO = [
  {
    step: 1,
    title: 'Crear o seleccionar el torneo activo',
    description: 'Registrar nombre, temporada, localidad y fechas de competencia.',
    to: '/torneos',
    cta: 'Ir a Torneos',
  },
  {
    step: 2,
    title: 'Importar listas de buena fe (Excel, PDF, Word o foto)',
    description:
      'Cargar cada equipo desde planilla digital o foto en papel con validación de jugadores, dorsales, capitán, líbero y cuerpo técnico.',
    to: '/listas-buena-fe',
    cta: 'Ir a Listas',
  },
  {
    step: 3,
    title: 'Administrar equipos y seleccionar partidos',
    description:
      'Verificar planteles y asignar categoría, rama, Equipo A, Equipo B, zona, cancha, fecha y horario.',
    to: '/partidos',
    cta: 'Ir a Partidos',
  },
  {
    step: 4,
    title: 'Verificar vista previa y descargar planilla A4',
    description:
      'Generar el PDF oficial sin alterar el formato original, incluso sin conexión a Internet.',
    to: '/planillas',
    cta: 'Ir a Planillas',
  },
];

export function DashboardPage() {
  const { isOnline } = useNetworkStatus();
  const resumen = useAppSummary();

  const syncTone =
    resumen.estadoSincronizacion === 'sincronizado'
      ? 'success'
      : resumen.estadoSincronizacion === 'conflicto'
        ? 'warning'
        : 'neutral';

  return (
    <>
      <section className="active-tournament-banner" aria-label="Torneo activo">
        <div>
          <p className="banner-eyebrow">Torneo activo</p>
          <h2 className="banner-title">
            {resumen.torneoActivo ? resumen.torneoActivo.nombre : 'Sin torneo activo seleccionado'}
          </h2>
          <p className="banner-description">
            {resumen.torneoActivo
              ? `${resumen.torneoActivo.localidad || 'Sede sin definir'} · Temporada ${resumen.torneoActivo.temporada}`
              : 'Cree o seleccione un torneo en el módulo Torneos para comenzar a cargar equipos, listas y planillas.'}
          </p>
        </div>

        <div className="banner-actions">
          <Link to="/torneos" className="btn btn-primary">
            <Trophy size={16} />
            <span>Administrar torneos</span>
          </Link>
          <Link to="/planillas" className="btn btn-secondary">
            <FileText size={16} />
            <span>Generar planillas</span>
          </Link>
        </div>
      </section>

      <section className="metrics-grid" aria-label="Indicadores del torneo">
        <MetricTile
          label="Equipos registrados"
          value={resumen.cantidadEquipos}
          hint="Asociados al torneo, categoría y rama"
          icon={<Users size={18} />}
        />
        <MetricTile
          label="Listas de buena fe"
          value={resumen.cantidadListas}
          hint="Importadas y reutilizables en partidos"
          icon={<FileSpreadsheet size={18} />}
        />
        <MetricTile
          label="Partidos"
          value={resumen.cantidadPartidos}
          hint="Encuentros seleccionados para planilla"
          icon={<CalendarDays size={18} />}
        />
        <MetricTile
          label="Planillas generadas"
          value={resumen.cantidadPlanillasGeneradas}
          hint="Documentos PDF listos para imprimir"
          icon={<FileText size={18} />}
        />
      </section>

      <section className="dashboard-split" aria-label="Operación y estado técnico">
        <div className="panel">
          <div className="panel-header">
            <div>
              <h3 className="panel-title">Flujo de confección de planillas</h3>
              <p className="panel-subtitle">Secuencia operativa para mesa de control</p>
            </div>
            <StatusBadge tone="success" label="Operativo · Local-First" />
          </div>
          <div className="panel-body">
            <ol className="workflow-list">
              {FLUJO_OPERATIVO.map((item) => (
                <li key={item.step} className="workflow-item">
                  <div className="workflow-item-left">
                    <span className="workflow-step-num" aria-hidden="true">
                      {item.step}
                    </span>
                    <div>
                      <h4 className="workflow-item-title">{item.title}</h4>
                      <p className="workflow-item-desc">{item.description}</p>
                    </div>
                  </div>
                  <Link to={item.to} className="btn btn-secondary workflow-cta">
                    <span>{item.cta}</span>
                    <ArrowRight size={14} />
                  </Link>
                </li>
              ))}
            </ol>
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <div>
              <h3 className="panel-title">Estado de conexión y sincronización</h3>
              <p className="panel-subtitle">Arquitectura Local-First (IndexedDB + Supabase)</p>
            </div>
            <HardDrive size={18} color="var(--color-text-muted)" aria-hidden="true" />
          </div>
          <div className="panel-body">
            <table className="system-status-table">
              <tbody>
                <tr>
                  <th scope="row">Conexión de red</th>
                  <td>
                    <StatusBadge
                      tone={isOnline ? 'success' : 'neutral'}
                      label={isOnline ? 'En línea' : 'Sin conexión (Offline)'}
                      icon={isOnline ? <Wifi size={14} /> : <WifiOff size={14} />}
                    />
                  </td>
                </tr>
                <tr>
                  <th scope="row">Estado de sincronización</th>
                  <td>
                    <StatusBadge
                      tone={syncTone}
                      label={
                        SYNC_STATUS_LABELS[resumen.estadoSincronizacion] ??
                        resumen.estadoSincronizacion
                      }
                    />
                  </td>
                </tr>
                <tr>
                  <th scope="row">Cambios en cola local</th>
                  <td className="tabular-nums">{resumen.pendientesSincronizacion}</td>
                </tr>
                <tr>
                  <th scope="row">Almacenamiento local</th>
                  <td>IndexedDB / Dexie.js (Activo)</td>
                </tr>
                <tr>
                  <th scope="row">Motor PDF oficial</th>
                  <td>pdf-lib · Formato A4 (Activo)</td>
                </tr>
              </tbody>
            </table>

            <div className="form-actions" style={{ marginTop: '14px' }}>
              <Link to="/sincronizacion" className="btn btn-secondary btn-sm">
                <Cloud size={14} />
                <span>Sincronización y respaldos JSON</span>
              </Link>
            </div>

            <div className="categories-block">
              <span className="metric-label">Categorías y ramas oficiales</span>
              <div className="category-chips">
                {CATEGORIAS_OFICIALES.map((cat) => (
                  <span key={cat} className="category-chip">
                    {cat}
                  </span>
                ))}
                {RAMAS_OFICIALES.map((rama) => (
                  <span key={rama} className="category-chip category-chip--branch">
                    {rama}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
