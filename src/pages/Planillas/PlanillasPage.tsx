import { FileText } from 'lucide-react';
import { ModulePlaceholder } from '@/components/ui/ModulePlaceholder';

export function PlanillasPage() {
  return (
    <ModulePlaceholder
      stage="Etapa 5"
      title="Generador de Planillas Oficiales PDF"
      description="Superposición de datos sobre la plantilla oficial A4 usando pdf-lib sin alterar la estructura original."
      icon={<FileText size={24} />}
      scope={[
        'Completar automáticamente datos generales, jugadores, capitán, líbero y oficiales.',
        'Vista previa completa antes de exportar para verificar nombres y dorsales.',
        'Descarga offline con formato PLANILLA_CATEGORIA_EQUIPO_A_EQUIPO_B_PARTIDO.pdf.',
      ]}
    />
  );
}
