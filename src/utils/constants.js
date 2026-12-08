export const CATEGORIAS_OFICIALES = ['+40', '+50', '+60', '+68'];

export const RAMAS_OFICIALES = ['Femenino', 'Masculino', 'Mixto'];

export const ROLES_OFICIALES = [
  { codigo: 'DT', etiqueta: 'Director Técnico' },
  { codigo: 'AT', etiqueta: 'Asistente Técnico' },
  { codigo: 'PF', etiqueta: 'Preparador Físico' },
  { codigo: 'M', etiqueta: 'Médico' },
  { codigo: 'OTRO', etiqueta: 'Otro responsable' },
];

export const ESTADOS_PARTIDO = [
  { codigo: 'pendiente', etiqueta: 'Planilla pendiente' },
  { codigo: 'planilla_generada', etiqueta: 'Planilla generada' },
  { codigo: 'finalizado', etiqueta: 'Finalizado' },
];

export const SYNC_STATUS_LABELS = {
  sin_configurar: 'Solo local (sin Supabase)',
  sincronizado: 'Sincronizado',
  pendiente: 'Cambios pendientes',
  conflicto: 'Conflicto detectado',
  error: 'Error de sincronización',
};

export const RESUMEN_INICIAL_DASHBOARD = {
  torneoActivo: null,
  cantidadEquipos: 0,
  cantidadListas: 0,
  cantidadPartidos: 0,
  cantidadPlanillasGeneradas: 0,
  estadoSincronizacion: 'sin_configurar',
  pendientesSincronizacion: 0,
};
