import { FileText } from 'lucide-react';
import { ModulePlaceholder } from '@/components/ui/ModulePlaceholder';

export function PlanillasPage() {
  return (
    <ModulePlaceholder
      stage="Etapa 6"
      title="Generador de Planillas Oficiales PDF"
      description="Superposición exacta de datos sobre la plantilla oficial proporcionada usando pdf-lib sin modificar su diseño, dimensiones ni posiciones."
      icon={<FileText size={24} />}
      scope={[
        'Completar automáticamente datos generales, equipos, jugadores, dorsales, capitán, DT, AT y líbero.',
        'Dejar vacíos los campos que deben completarse durante el partido.',
        'Ofrecer vista previa, corrección de información, generación PDF, descarga e impresión.',
      ]}
    />
  );
}
