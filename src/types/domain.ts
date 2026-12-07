export type CategoriaNewcom = '+40' | '+50' | '+60' | '+68';

export type RamaNewcom = 'Femenino' | 'Masculino' | 'Mixto';

export type EstadoSincronizacion =
  | 'sincronizado'
  | 'pendiente'
  | 'sincronizando'
  | 'sin_configurar'
  | 'error';

export type RolOficial = 'DT' | 'AT' | 'PF' | 'M' | 'OTRO';

export interface Torneo {
  id: string;
  nombre: string;
  temporada: string;
  localidad: string;
  fechaInicio: string;
  fechaFin: string;
  activo: boolean;
  updatedAt: string;
}

export interface Equipo {
  id: string;
  torneoId: string;
  nombre: string;
  categoria: CategoriaNewcom;
  rama: RamaNewcom;
  localidad?: string;
  updatedAt: string;
}

export interface Jugador {
  id: string;
  listaId: string;
  numeroCamiseta: number | null;
  apellidoNombre: string;
  esCapitan: boolean;
  esLibero: boolean;
}

export interface OficialEquipo {
  id: string;
  listaId: string;
  rol: RolOficial;
  apellidoNombre: string;
}

export interface ListaBuenaFe {
  id: string;
  equipoId: string;
  torneoId: string;
  categoria: CategoriaNewcom;
  rama: RamaNewcom;
  archivoOrigen?: string;
  jugadores: Jugador[];
  oficiales: OficialEquipo[];
  updatedAt: string;
}

export interface Partido {
  id: string;
  torneoId: string;
  categoria: CategoriaNewcom;
  rama: RamaNewcom;
  equipoAId: string;
  equipoBId: string;
  numeroPartido: string;
  zona: string;
  cancha: string;
  fecha: string;
  horario: string;
  updatedAt: string;
}

export interface DashboardResumen {
  torneoActivo: Torneo | null;
  cantidadEquipos: number;
  cantidadListas: number;
  cantidadPartidos: number;
  cantidadPlanillasGeneradas: number;
  estadoSincronizacion: EstadoSincronizacion;
  pendientesSincronizacion: number;
}
