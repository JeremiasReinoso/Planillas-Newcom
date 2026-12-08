export function StatusBadge({ tone = 'neutral', label, icon = null }) {
  return (
    <span className={`status-badge status-badge--${tone}`}>
      {icon}
      <span>{label}</span>
    </span>
  );
}
