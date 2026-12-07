import type { ReactNode } from 'react';

interface MetricTileProps {
  label: string;
  value: number | string;
  hint: string;
  icon: ReactNode;
}

export function MetricTile({ label, value, hint, icon }: MetricTileProps) {
  return (
    <article className="metric-tile">
      <div className="metric-header">
        <span className="metric-label">{label}</span>
        <div className="metric-icon" aria-hidden="true">
          {icon}
        </div>
      </div>
      <div className="metric-value tabular-nums">{value}</div>
      <p className="metric-hint">{hint}</p>
    </article>
  );
}
