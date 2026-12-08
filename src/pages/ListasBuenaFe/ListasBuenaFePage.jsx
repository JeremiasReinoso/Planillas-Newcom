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
        'Seleccionar hoja del libro Excel e identificar columnas de equipo, jugadores y dorsales.',
        'Reconocer capitán, líbero, DT, AT y otros responsables sin inventar datos ausentes.',
        'Validar duplicados y mostrar vista previa antes de confirmar y guardar.',
      ]}
    />
  );
}
