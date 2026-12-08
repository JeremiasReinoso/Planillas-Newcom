import { Trophy } from 'lucide-react';
import { ModulePlaceholder } from '@/components/ui/ModulePlaceholder';

export function TorneosPage() {
  return (
    <ModulePlaceholder
      stage="Etapa 2"
      title="Administración de Torneos"
      description="Este módulo gestionará el ciclo de vida de cada torneo en almacenamiento local IndexedDB con Dexie.js."
      icon={<Trophy size={24} />}
      scope={[
        'Crear y editar torneos con nombre, temporada, localidad y fechas.',
        'Seleccionar el torneo activo para operar desde el panel principal.',
        'Consultar el historial de torneos anteriores sin perder información.',
      ]}
    />
  );
}
