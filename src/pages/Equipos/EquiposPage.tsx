import { Users } from 'lucide-react';
import { ModulePlaceholder } from '@/components/ui/ModulePlaceholder';

export function EquiposPage() {
  return (
    <ModulePlaceholder
      stage="Etapa 2"
      title="Administración de Equipos"
      description="Permitirá registrar equipos y vincularlos a categorías (+40, +50, +60, +68) y ramas (Femenino, Masculino, Mixto)."
      icon={<Users size={24} />}
      scope={[
        'Registrar y editar equipos evitando duplicados dentro del mismo torneo y categoría.',
        'Consultar jugadores, capitanes, líberos y responsables asociados.',
        'Acceso directo a la importación de listas de buena fe.',
      ]}
    />
  );
}
