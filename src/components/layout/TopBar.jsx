import { Link } from 'react-router-dom';
import { Menu, Wifi, WifiOff, RefreshCw } from 'lucide-react';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useAppSummary } from '@/hooks/useAppSummary';

export function TopBar({ title, subtitle, onOpenMenu }) {
  const { isOnline } = useNetworkStatus();
  const summary = useAppSummary();

  let syncLabel = 'Sync: Solo local';
  let syncTone = 'info';

  if (summary.estadoSincronizacion === 'sincronizado') {
    syncLabel = 'Sync: Al día';
    syncTone = 'success';
  } else if (summary.estadoSincronizacion === 'pendiente') {
    syncLabel = `Sync: ${summary.pendientesSincronizacion} pend.`;
    syncTone = 'warning';
  } else if (summary.estadoSincronizacion === 'conflicto') {
    syncLabel = `Sync: ${summary.cantidadConflictos} conflicto(s)`;
    syncTone = 'danger';
  }

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          type="button"
          className="topbar-menu-btn"
          onClick={onOpenMenu}
          aria-label="Abrir menú de navegación"
        >
          <Menu size={20} />
        </button>
        <div className="topbar-title-group">
          <h1 className="topbar-title">{title}</h1>
          <p className="topbar-subtitle">{subtitle}</p>
        </div>
      </div>

      <div className="topbar-status-group" aria-label="Estado operativo">
        <StatusBadge
          tone={isOnline ? 'success' : 'neutral'}
          label={isOnline ? 'En línea' : 'Sin conexión'}
          icon={isOnline ? <Wifi size={14} /> : <WifiOff size={14} />}
        />
        <Link to="/sincronizacion" aria-label="Ir a sincronización y respaldos">
          <StatusBadge
            tone={syncTone}
            label={syncLabel}
            icon={<RefreshCw size={14} />}
          />
        </Link>
      </div>
    </header>
  );
}
