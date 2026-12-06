-- Depo Kereta Operations Center: incident/feedback inbox and immutable audit history.
-- Run this migration once in Supabase SQL Editor using the project owner account.

create extension if not exists pgcrypto;

create table if not exists public.support_reports (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('incident', 'feedback', 'maintenance', 'other')),
  title varchar(120) not null,
  description text not null,
  station_id text null references public.stations(id) on delete set null,
  contact varchar(160) null,
  status text not null default 'open' check (status in ('open', 'triaged', 'resolved', 'rejected')),
  admin_note varchar(2000) null,
  source text not null default 'native_app',
  ip_hash text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint support_reports_title_length check (char_length(title) between 5 and 120),
  constraint support_reports_description_length check (char_length(description) between 15 and 3000)
);

create index if not exists support_reports_status_created_idx
  on public.support_reports (status, created_at desc);
create index if not exists support_reports_station_created_idx
  on public.support_reports (station_id, created_at desc);

create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_role text not null,
  actor_station_id text null,
  action varchar(80) not null,
  entity varchar(60) not null,
  entity_id varchar(120) null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists admin_audit_logs_created_idx
  on public.admin_audit_logs (created_at desc);
create index if not exists admin_audit_logs_entity_idx
  on public.admin_audit_logs (entity, entity_id, created_at desc);

alter table public.support_reports enable row level security;
alter table public.admin_audit_logs enable row level security;

-- No anon/authenticated policies are created. All reads/writes flow through
-- the Vercel server using SUPABASE_SECRET_KEY after role validation.
revoke all on public.support_reports from anon, authenticated;
revoke all on public.admin_audit_logs from anon, authenticated;
grant select, insert, update, delete on public.support_reports to service_role;
grant select, insert on public.admin_audit_logs to service_role;
