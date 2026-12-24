-- Optional Supabase PostgreSQL + Realtime schema for WakeRace
-- Use this if you want to host the database/realtime channels on Supabase instead of the self-hosted SQLite Rust server.

create extension if not exists "pgcrypto";

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  display_name text not null,
  elo integer not null default 1000,
  streak integer not null default 0,
  wins integer not null default 0,
  losses integer not null default 0,
  vacation_passes integer not null default 2,
  created_at timestamptz not null default now()
);

create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite_code text unique not null,
  owner_id uuid not null references public.profiles(id),
  weekly_pot_points integer not null default 0,
  weekend_free_votes jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.room_members (
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member',
  joined_at timestamptz not null default now(),
  primary key (room_id, user_id)
);

create table if not exists public.shared_alarms (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  title text not null,
  hour smallint not null,
  minute smallint not null,
  repeat_days jsonb not null default '[1,2,3,4,5]'::jsonb,
  timezone_mode text not null default 'local_time',
  enabled boolean not null default true,
  sound text not null default 'cyber_pulse',
  fade_in_secs integer not null default 15,
  lock_window_minutes integer not null default 30,
  race_timeout_minutes integer not null default 15,
  wake_up_check_minutes integer,
  missions jsonb not null,
  loser_rule jsonb not null default '{"type":"smart_group_size"}'::jsonb,
  punishments jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.races (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  alarm_id uuid not null references public.shared_alarms(id) on delete cascade,
  started_at timestamptz not null default now(),
  deadline_at timestamptz not null,
  finished_at timestamptz,
  loser_rule jsonb not null,
  participants jsonb not null default '[]'::jsonb
);

create table if not exists public.punishments (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  race_id uuid not null references public.races(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  config jsonb not null,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  resolved_at timestamptz
);

create table if not exists public.room_messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  username text not null,
  kind text not null default 'chat',
  body text not null,
  created_at timestamptz not null default now()
);

-- Enable Realtime broadcasts for live races, punishments & room chat
alter publication supabase_realtime add table public.races;
alter publication supabase_realtime add table public.punishments;
alter publication supabase_realtime add table public.room_messages;

-- Basic RLS policies
alter table public.rooms enable row level security;
alter table public.room_members enable row level security;
alter table public.shared_alarms enable row level security;
alter table public.races enable row level security;
alter table public.punishments enable row level security;
alter table public.room_messages enable row level security;

create policy "Members read rooms" on public.rooms for select
  using (exists (select 1 from public.room_members m where m.room_id = id and m.user_id = auth.uid()));
create policy "Members read alarms" on public.shared_alarms for select
  using (exists (select 1 from public.room_members m where m.room_id = room_id and m.user_id = auth.uid()));
create policy "Members read races" on public.races for select
  using (exists (select 1 from public.room_members m where m.room_id = room_id and m.user_id = auth.uid()));
create policy "Users manage own punishments" on public.punishments for all
  using (auth.uid() = user_id);
