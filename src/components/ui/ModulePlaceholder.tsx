import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { StatusBadge } from '@/components/ui/StatusBadge';

interface ModulePlaceholderProps {
  stage: string;
  title: string;
  description: string;
  scope: string[];
  icon: ReactNode;
}

export function ModulePlaceholder({
  stage,
  title,
  description,
  scope,
  icon,
}: ModulePlaceholderProps) {
  return (
    <section className="module-placeholder" aria-labelledby="module-placeholder-title">
      <div className="module-placeholder-icon" aria-hidden="true">
        {icon}
      </div>
      <StatusBadge tone="info" label={`Planificado · ${stage}`} />
      <h2 id="module-placeholder-title" style={{ marginTop: '12px' }}>
        {title}
      </h2>
      <p>{description}</p>
      <ul className="module-scope-list">
        {scope.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      <Link to="/" className="btn btn-secondary">
        <ArrowLeft size={16} />
        <span>Volver al panel principal</span>
      </Link>
    </section>
  );
}
