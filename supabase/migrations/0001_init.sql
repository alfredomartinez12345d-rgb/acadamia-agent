-- Esquema inicial: escuela de pádel y tenis con agente de WhatsApp.
-- Pensado para varios clubes (multi-tenant): todas las tablas llevan club_id.

create extension if not exists pgcrypto;

create table clubs (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  info text not null default '',
  whatsapp_phone_number_id text unique,
  makeup_valid_days int not null default 30 check (makeup_valid_days > 0),
  created_at timestamptz not null default now()
);

-- Personal del club (coordinación y profesores) que entra al panel.
-- Se usará cuando el panel tenga login con Supabase Auth.
create table staff (
  user_id uuid not null references auth.users (id) on delete cascade,
  club_id uuid not null references clubs (id) on delete cascade,
  role text not null default 'profesor' check (role in ('coordinador', 'profesor')),
  primary key (user_id, club_id)
);

create table groups (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references clubs (id) on delete cascade,
  name text not null,
  sport text not null check (sport in ('padel', 'tenis')),
  level text not null check (level in ('iniciacion', 'intermedio', 'avanzado', 'competicion')),
  audience text not null check (audience in ('adultos', 'infantil')),
  weekday int not null check (weekday between 1 and 7),
  start_time text not null check (start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  duration_min int not null default 60 check (duration_min > 0),
  court text,
  coach_name text,
  capacity int not null check (capacity > 0),
  monthly_price_eur numeric(8, 2),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index groups_club_idx on groups (club_id);

create table students (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references clubs (id) on delete cascade,
  full_name text not null,
  phone text not null check (phone ~ '^[0-9]{8,15}$'),
  guardian_name text,
  sport text not null check (sport in ('padel', 'tenis')),
  level text not null check (level in ('iniciacion', 'intermedio', 'avanzado', 'competicion')),
  notes text,
  created_at timestamptz not null default now()
);
create index students_club_phone_idx on students (club_id, phone);

create table enrollments (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references clubs (id) on delete cascade,
  student_id uuid not null references students (id) on delete cascade,
  group_id uuid not null references groups (id) on delete cascade,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index enrollments_active_uniq on enrollments (student_id, group_id) where active;
create index enrollments_club_idx on enrollments (club_id);

create table cancellations (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references clubs (id) on delete cascade,
  group_id uuid not null references groups (id) on delete cascade,
  date date not null,
  reason text not null,
  created_at timestamptz not null default now(),
  unique (group_id, date)
);
create index cancellations_club_date_idx on cancellations (club_id, date);

create table makeups (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references clubs (id) on delete cascade,
  student_id uuid not null references students (id) on delete cascade,
  origin_group_id uuid not null references groups (id) on delete cascade,
  origin_date date not null,
  expires_on date not null,
  status text not null default 'pendiente' check (status in ('pendiente', 'reservada', 'usada', 'caducada')),
  booked_group_id uuid references groups (id) on delete set null,
  booked_date date,
  created_at timestamptz not null default now(),
  unique (student_id, origin_group_id, origin_date)
);
create index makeups_club_idx on makeups (club_id);

create table waitlist (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references clubs (id) on delete cascade,
  name text not null,
  phone text not null check (phone ~ '^[0-9]{8,15}$'),
  sport text not null check (sport in ('padel', 'tenis')),
  level text not null check (level in ('iniciacion', 'intermedio', 'avanzado', 'competicion')),
  audience text not null check (audience in ('adultos', 'infantil')),
  availability text not null default '',
  preferred_group_id uuid references groups (id) on delete set null,
  notes text,
  status text not null default 'esperando' check (status in ('esperando', 'avisado', 'inscrito', 'descartado')),
  created_at timestamptz not null default now()
);
create index waitlist_club_idx on waitlist (club_id, status);

create table conversations (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references clubs (id) on delete cascade,
  phone text not null,
  contact_name text,
  messages jsonb not null default '[]'::jsonb,
  needs_human boolean not null default false,
  handoff_reason text,
  started_at timestamptz not null default now(),
  last_message_at timestamptz not null default now()
);
create index conversations_club_phone_idx on conversations (club_id, phone, started_at desc);
create index conversations_needs_human_idx on conversations (club_id, needs_human, last_message_at desc);

create table outbox (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references clubs (id) on delete cascade,
  phone text not null,
  kind text not null check (kind in ('cancelacion', 'lista_espera', 'respuesta')),
  text text not null,
  status text not null default 'pendiente' check (status in ('pendiente', 'enviado', 'simulado', 'error')),
  error text,
  created_at timestamptz not null default now()
);
create index outbox_club_idx on outbox (club_id, created_at desc);

-- Seguridad (RGPD): RLS activado en todas las tablas. El servidor usa la
-- service role key, que se salta RLS; nunca la expongas en el navegador.
-- Estas políticas permiten al personal ver solo los datos de su club cuando
-- se añada login al panel.
create or replace function is_staff_of(target_club uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from staff where user_id = auth.uid() and club_id = target_club);
$$;

alter table clubs enable row level security;
alter table staff enable row level security;
alter table groups enable row level security;
alter table students enable row level security;
alter table enrollments enable row level security;
alter table cancellations enable row level security;
alter table makeups enable row level security;
alter table waitlist enable row level security;
alter table conversations enable row level security;
alter table outbox enable row level security;

create policy staff_self on staff for select using (user_id = auth.uid());
create policy club_staff on clubs for select using (is_staff_of(id));
create policy club_staff on groups for all using (is_staff_of(club_id)) with check (is_staff_of(club_id));
create policy club_staff on students for all using (is_staff_of(club_id)) with check (is_staff_of(club_id));
create policy club_staff on enrollments for all using (is_staff_of(club_id)) with check (is_staff_of(club_id));
create policy club_staff on cancellations for all using (is_staff_of(club_id)) with check (is_staff_of(club_id));
create policy club_staff on makeups for all using (is_staff_of(club_id)) with check (is_staff_of(club_id));
create policy club_staff on waitlist for all using (is_staff_of(club_id)) with check (is_staff_of(club_id));
create policy club_staff on conversations for select using (is_staff_of(club_id));
create policy club_staff on outbox for select using (is_staff_of(club_id));
