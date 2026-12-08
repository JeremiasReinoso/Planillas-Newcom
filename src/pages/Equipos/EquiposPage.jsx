import { Users } from 'lucide-react';
import { ModulePlaceholder } from '@/components/ui/ModulePlaceholder';

export function EquiposPage() {
  return (
    <ModulePlaceholder
      stage="Etapa 4"
      title="Administración de Equipos y Jugadores"
      description="Permitirá gestionar equipos, responsables, jugadores y listas de buena fe por categoría (+40, +50, +60, +68) y rama (Femenino, Masculino, Mixto)."
      icon={<Users size={24} />}
      scope={[
        'Registrar, editar y consultar equipos evitando duplicados dentro del mismo torneo y categoría.',
        'Administrar nómina de jugadores, números de camiseta, capitán, líbero y cuerpo técnico (DT, AT, responsables).',
        'Mantener las listas de buena fe vinculadas y listas para reutilizar en partidos.',
      ]}
    />
  );
}
