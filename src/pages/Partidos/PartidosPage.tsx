import { CalendarDays } from 'lucide-react';
import { ModulePlaceholder } from '@/components/ui/ModulePlaceholder';

export function PartidosPage() {
  return (
    <ModulePlaceholder
      stage="Etapa 4"
      title="Administración de Partidos"
      description="Selección manual de los encuentros que requieren confección de planilla oficial."
      icon={<CalendarDays size={24} />}
      scope={[
        'Filtrar automáticamente Equipo A y Equipo B por categoría y rama.',
        'Registrar número de partido, zona, cancha, fecha y horario.',
        'Vincular cada equipo con su lista de buena fe vigente.',
      ]}
    />
  );
}
