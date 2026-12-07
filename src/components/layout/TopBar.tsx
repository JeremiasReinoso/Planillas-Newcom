import { Menu, Wifi, WifiOff, RefreshCw } from 'lucide-react';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';

interface TopBarProps {
  title: string;
  subtitle: string;
  onOpenMenu: () => void;
}

export function TopBar({ title, subtitle, onOpenMenu }: TopBarProps) {
  const { isOnline } = useNetworkStatus();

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
        <StatusBadge
          tone="info"
          label="Sync: Local (Etapa 6)"
          icon={<RefreshCw size={14} />}
        />
      </div>
    </header>
  );
}
