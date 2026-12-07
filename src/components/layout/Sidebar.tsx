import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Trophy,
  Users,
  FileSpreadsheet,
  CalendarDays,
  FileText,
  ClipboardCheck,
  type LucideIcon,
} from 'lucide-react';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  stageTag?: string;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Panel principal', icon: LayoutDashboard },
  { to: '/torneos', label: 'Torneos', icon: Trophy, stageTag: 'E2' },
  { to: '/equipos', label: 'Equipos', icon: Users, stageTag: 'E2' },
  { to: '/listas-buena-fe', label: 'Listas de buena fe', icon: FileSpreadsheet, stageTag: 'E3' },
  { to: '/partidos', label: 'Partidos', icon: CalendarDays, stageTag: 'E4' },
  { to: '/planillas', label: 'Planillas PDF', icon: FileText, stageTag: 'E5' },
];

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

export function Sidebar({ isOpen, onClose }: SidebarProps) {
  return (
    <>
      <div
        className={`sidebar-backdrop ${isOpen ? 'is-open' : ''}`}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className={`sidebar ${isOpen ? 'is-open' : ''}`} aria-label="Navegación principal">
        <div className="sidebar-brand">
          <div className="sidebar-logo" aria-hidden="true">
            <ClipboardCheck size={20} strokeWidth={2.2} />
          </div>
          <div>
            <p className="sidebar-brand-title">Planillas Newcom</p>
            <p className="sidebar-brand-subtitle">Mesa de Control Oficial</p>
          </div>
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
          <span>Arquitectura Local-First · A4 PDF</span>
        </div>
      </aside>
    </>
  );
}
