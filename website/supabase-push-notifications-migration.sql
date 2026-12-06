-- Depo Kereta: Web Push subscriptions and public notification history
-- Run this migration in Supabase SQL Editor before deploying Web Push APIs.
-- Private subscription endpoints and encryption keys are server-only.

create table if not exists public.web_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  preferences jsonb not null default '{"schedule":true,"announcements":true,"maintenance":true}'::jsonb,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create index if not exists web_push_subscriptions_updated_idx
  on public.web_push_subscriptions (last_seen_at desc);

create table if not exists public.push_notification_history (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  url text not null default '/',
  category text not null check (category in ('schedule', 'announcements', 'maintenance')),
  attempted integer not null default 0,
  sent integer not null default 0,
  failed integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists push_notification_history_created_idx
  on public.push_notification_history (created_at desc);

alter table public.web_push_subscriptions enable row level security;
alter table public.push_notification_history enable row level security;

revoke all on public.web_push_subscriptions from public, anon, authenticated;
revoke all on public.push_notification_history from public, anon, authenticated;
grant all on public.web_push_subscriptions to service_role;
grant all on public.push_notification_history to service_role;

-- The browser never receives permission to list push endpoints or encryption keys.
-- Public history is served by /api/push, which selects only safe display fields.


-- Durable queue: website mutations enqueue quickly; Vercel Cron sends notifications separately.
create table if not exists public.push_notification_outbox (
  id uuid primary key default gen_random_uuid(),
  notification_key text not null unique,
  title text not null,
  body text not null,
  url text not null default '/',
  category text not null check (category in ('schedule', 'announcements', 'maintenance')),
  tag text not null,
  status text not null default 'pending' check (status in ('pending', 'processing', 'sent', 'dead_letter')),
  attempts integer not null default 0,
  available_at timestamptz not null default now(),
  locked_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sent_at timestamptz
);

create index if not exists push_notification_outbox_due_idx
  on public.push_notification_outbox (status, available_at, created_at);

alter table public.push_notification_outbox enable row level security;
revoke all on public.push_notification_outbox from public, anon, authenticated;
grant all on public.push_notification_outbox to service_role;

create or replace function public.claim_push_notifications(p_limit integer default 10)
returns setof public.push_notification_outbox
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  update public.push_notification_outbox as item
  set status = 'processing',
      locked_at = now(),
      attempts = item.attempts + 1,
      updated_at = now()
  where item.id in (
    select queued.id
    from public.push_notification_outbox as queued
    where (
      (queued.status = 'pending' and queued.available_at <= now())
      or (queued.status = 'processing' and queued.locked_at < now() - interval '5 minutes')
    )
    order by queued.available_at asc, queued.created_at asc
    limit greatest(1, least(coalesce(p_limit, 10), 20))
    for update skip locked
  )
  returning item.*;
end;
$$;

revoke all on function public.claim_push_notifications(integer) from public, anon, authenticated;
grant execute on function public.claim_push_notifications(integer) to service_role;
