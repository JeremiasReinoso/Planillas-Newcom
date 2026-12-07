import type { ReactNode } from 'react';

export type StatusTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

interface StatusBadgeProps {
  tone: StatusTone;
  label: string;
  icon?: ReactNode;
}

export function StatusBadge({ tone, label, icon }: StatusBadgeProps) {
  return (
    <span className={`status-badge status-badge--${tone}`}>
      {icon}
      <span>{label}</span>
    </span>
  );
}
