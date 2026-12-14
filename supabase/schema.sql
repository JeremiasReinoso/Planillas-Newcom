-- Esquema PostgreSQL + Row Level Security (RLS) para Planillas Newcom
-- Ejecutar en el SQL Editor del proyecto Supabase.

create table if not exists public.torneos (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  sync_id text not null,
  nombre text not null,
  temporada text not null,
  localidad text default '',
  fecha_inicio text default '',
  fecha_fin text default '',
  activo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null,
  unique (user_id, sync_id)
);

create table if not exists public.equipos (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  sync_id text not null,
  torneo_sync_id text not null,
  nombre text not null,
  club text default '',
  categoria text not null,
  rama text not null,
  localidad text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null,
  unique (user_id, sync_id)
);

create table if not exists public.listas_buena_fe (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  sync_id text not null,
  torneo_sync_id text not null,
  equipo_sync_id text not null,
  nombre_archivo text default '',
  fecha_importacion text default '',
  jugadores jsonb not null default '[]'::jsonb,
  cuerpo_tecnico jsonb not null default '[]'::jsonb,
  observaciones text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null,
  unique (user_id, sync_id)
);

create table if not exists public.partidos (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  sync_id text not null,
  torneo_sync_id text not null,
  numero_partido text default '',
  categoria text not null,
  rama text not null,
  zona text default '',
  cancha text default '',
  fecha text default '',
  hora text default '',
  ciudad text default '',
  equipo_a_sync_id text not null,
  equipo_b_sync_id text not null,
  lista_a_sync_id text null,
  lista_b_sync_id text null,
  estado text not null default 'pendiente',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null,
  unique (user_id, sync_id)
);

create table if not exists public.planillas (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  sync_id text not null,
  torneo_sync_id text not null,
  partido_sync_id text not null,
  fecha_generacion text not null,
  formato text not null default 'A4',
  plantilla_usada text not null default 'base',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null,
  unique (user_id, sync_id)
);

-- Índices para sincronización incremental por usuario y fecha
create index if not exists idx_torneos_user_updated on public.torneos (user_id, updated_at);
create index if not exists idx_equipos_user_updated on public.equipos (user_id, updated_at);
create index if not exists idx_listas_user_updated on public.listas_buena_fe (user_id, updated_at);
create index if not exists idx_partidos_user_updated on public.partidos (user_id, updated_at);
create index if not exists idx_planillas_user_updated on public.planillas (user_id, updated_at);

-- Activar Row Level Security en todas las tablas
alter table public.torneos enable row level security;
alter table public.equipos enable row level security;
alter table public.listas_buena_fe enable row level security;
alter table public.partidos enable row level security;
alter table public.planillas enable row level security;

-- Políticas RLS estrictas por usuario autenticado
drop policy if exists "torneos_owner_all" on public.torneos;
create policy "torneos_owner_all" on public.torneos
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "equipos_owner_all" on public.equipos;
create policy "equipos_owner_all" on public.equipos
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "listas_owner_all" on public.listas_buena_fe;
create policy "listas_owner_all" on public.listas_buena_fe
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "partidos_owner_all" on public.partidos;
create policy "partidos_owner_all" on public.partidos
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "planillas_owner_all" on public.planillas;
create policy "planillas_owner_all" on public.planillas
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
