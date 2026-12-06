-- Jalankan sekali di Supabase SQL Editor untuk menambahkan penyimpanan password admin stasiun.
-- Tabel ini tidak dapat dibaca oleh anon/authenticated; hanya Vercel API (service key) yang mengaksesnya.
create table if not exists public.station_admin_accounts (
  station_id text primary key references public.stations(id) on delete cascade,
  password_hash text not null,
  updated_at timestamptz not null default now()
);

alter table public.station_admin_accounts enable row level security;
revoke all on public.station_admin_accounts from anon, authenticated;
grant all on public.station_admin_accounts to service_role;
