import { useEffect } from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Trophy,
  Users,
  FileSpreadsheet,
  CalendarDays,
  FileText,
  ClipboardCheck,
  X,
} from 'lucide-react';

const NAV_ITEMS = [
  { to: '/', label: 'Panel principal', icon: LayoutDashboard },
  { to: '/torneos', label: 'Torneos', icon: Trophy, stageTag: 'E2' },
  { to: '/listas-buena-fe', label: 'Listas de buena fe', icon: FileSpreadsheet, stageTag: 'E3' },
  { to: '/equipos', label: 'Equipos y jugadores', icon: Users, stageTag: 'E4' },
  { to: '/partidos', label: 'Partidos', icon: CalendarDays, stageTag: 'E5' },
  { to: '/planillas', label: 'Planillas PDF', icon: FileText, stageTag: 'E6' },
];

export function Sidebar({ isOpen, onClose }) {
  useEffect(() => {
    if (!isOpen) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  return (
    <>
      <div
        className={`sidebar-backdrop ${isOpen ? 'is-open' : ''}`}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className={`sidebar ${isOpen ? 'is-open' : ''}`} aria-label="Navegación principal">
        <div className="sidebar-brand">
          <div className="sidebar-brand-main">
            <div className="sidebar-logo" aria-hidden="true">
              <ClipboardCheck size={20} strokeWidth={2.2} />
            </div>
            <div>
              <p className="sidebar-brand-title">Planillas Newcom</p>
              <p className="sidebar-brand-subtitle">Mesa de Control Oficial</p>
            </div>
          </div>
          <button
            type="button"
            className="sidebar-close-btn"
            onClick={onClose}
            aria-label="Cerrar menú de navegación"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="sidebar-nav">
          <div className="sidebar-section-label">Módulos</div>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={onClose}
                className={({ isActive }) => `sidebar-link ${isActive ? 'is-active' : ''}`}
              >
                <span className="sidebar-link-main">
                  <Icon size={18} strokeWidth={2} />
                  <span>{item.label}</span>
                </span>
                {item.stageTag ? <span className="sidebar-stage-tag">{item.stageTag}</span> : null}
              </NavLink>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <strong>Etapa 1 · Base del sistema</strong>
          <span>JavaScript ES6+ · Local-First · A4 PDF</span>
        </div>
      </aside>
    </>
  );
}
