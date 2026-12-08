import { CalendarDays } from 'lucide-react';
import { ModulePlaceholder } from '@/components/ui/ModulePlaceholder';

export function PartidosPage() {
  return (
    <ModulePlaceholder
      stage="Etapa 5"
      title="Selección Manual de Partidos"
      description="Carga manual de los encuentros que requieren confección de planilla oficial (sin generación automática de fixtures)."
      icon={<CalendarDays size={24} />}
      scope={[
        'Seleccionar torneo, categoría, rama, Equipo A y Equipo B.',
        'Registrar número de partido, zona, cancha, fecha y horario.',
        'Vincular cada equipo con su lista de buena fe vigente.',
      ]}
    />
  );
}
