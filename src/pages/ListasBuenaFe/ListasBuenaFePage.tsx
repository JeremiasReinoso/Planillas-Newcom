import { FileSpreadsheet } from 'lucide-react';
import { ModulePlaceholder } from '@/components/ui/ModulePlaceholder';

export function ListasBuenaFePage() {
  return (
    <ModulePlaceholder
      stage="Etapa 3"
      title="Importación de Listas de Buena Fe"
      description="Importador flexible con SheetJS Community Edition para analizar archivos Excel con estructuras variables."
      icon={<FileSpreadsheet size={24} />}
      scope={[
        'Seleccionar hoja del libro Excel y mapear encabezados a campos del sistema.',
        'Detectar jugadores duplicados, validar números de camiseta y responsables (DT, AT, otros oficiales).',
        'Mostrar vista previa editable antes de confirmar y guardar para reutilizar en todos los partidos.',
      ]}
    />
  );
}
