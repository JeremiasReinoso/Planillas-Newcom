import { AlertCircle, CheckCircle2, Info, AlertTriangle, X } from 'lucide-react';

const ICON_BY_TONE = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  danger: AlertCircle,
};

export function AlertBanner({ tone = 'info', message, onClose = null }) {
  if (!message) return null;
  const Icon = ICON_BY_TONE[tone] ?? Info;

  return (
    <div className={`alert alert--${tone}`} role="status">
      <div className="alert-content">
        <Icon size={18} style={{ flexShrink: 0, marginTop: '1px' }} />
        <span>{message}</span>
      </div>
      {onClose ? (
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={onClose}
          aria-label="Cerrar aviso"
        >
          <X size={14} />
        </button>
      ) : null}
    </div>
  );
}
