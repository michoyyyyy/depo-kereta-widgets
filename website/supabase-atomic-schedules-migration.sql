-- Depo Kereta: atomic schedule replacement
-- Apply this migration in Supabase SQL Editor before deploying the matching API.
-- DELETE + INSERT executes inside one PostgreSQL transaction. On any failure,
-- the previous station timetable is preserved.

create or replace function public.replace_station_schedules(
  p_station_id text,
  p_rows jsonb,
  p_station jsonb
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_station_id is null or p_station_id !~ '^[a-z][a-z0-9]*$' then
    raise exception 'Invalid station id';
  end if;

  if not exists (select 1 from public.stations where id = p_station_id) then
    raise exception 'Station not found';
  end if;

  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'Schedule rows must be a JSON array';
  end if;

  if jsonb_array_length(p_rows) > 10000 then
    raise exception 'Schedule row limit exceeded';
  end if;

  if p_station is not null then
    if jsonb_typeof(p_station) <> 'object' or p_station->>'id' <> p_station_id then
      raise exception 'Station metadata does not match station id';
    end if;

    update public.stations as s
    set
      code = coalesce(nullif(p_station->>'code', ''), s.code),
      name = coalesce(nullif(p_station->>'name', ''), s.name),
      short_name = coalesce(nullif(p_station->>'short_name', ''), s.short_name),
      elevation = coalesce(p_station->>'elevation', s.elevation),
      daop = coalesce(p_station->>'daop', s.daop),
      corridor = coalesce(p_station->>'corridor', s.corridor),
      center_rank = coalesce(nullif(p_station->>'center_rank', '')::integer, s.center_rank),
      metadata = case when p_station ? 'metadata' then coalesce(p_station->'metadata', '{}'::jsonb) else s.metadata end,
      default_banner = case when p_station ? 'default_banner' then coalesce(p_station->'default_banner', '{}'::jsonb) else s.default_banner end,
      is_active = coalesce((p_station->>'is_active')::boolean, s.is_active),
      sort_order = coalesce(nullif(p_station->>'sort_order', '')::integer, s.sort_order),
      last_updated = coalesce(p_station->>'last_updated', s.last_updated),
      updated_at = now()
    where s.id = p_station_id;
  end if;

  delete from public.train_schedules
  where station_id = p_station_id;

  insert into public.train_schedules (
    station_id, sort_order, sort_minutes, is_active, schedule_data, updated_at
  )
  select
    p_station_id,
    coalesce(nullif(item->>'sort_order', '')::integer, ordinality::integer - 1),
    coalesce(nullif(item->>'sort_minutes', '')::integer, 0),
    coalesce((item->>'is_active')::boolean, true),
    case
      when jsonb_typeof(item->'schedule_data') = 'object' then item->'schedule_data'
      else '{}'::jsonb
    end,
    now()
  from jsonb_array_elements(p_rows) with ordinality as entries(item, ordinality);
end;
$$;

revoke all on function public.replace_station_schedules(text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.replace_station_schedules(text, jsonb, jsonb) to service_role;


-- Atomic creation of a new station, its schedules, banner, and admin account.
-- The password is already scrypt-hashed by the server before reaching this function.
create or replace function public.create_station_with_schedules(
  p_station jsonb,
  p_rows jsonb,
  p_banner jsonb,
  p_password_hash text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_station_id text;
begin
  if p_station is null or jsonb_typeof(p_station) <> 'object' then
    raise exception 'Station metadata must be a JSON object';
  end if;

  v_station_id := p_station->>'id';
  if v_station_id is null or v_station_id !~ '^[a-z][a-z0-9]*$' then
    raise exception 'Invalid station id';
  end if;
  if coalesce(p_station->>'code', '') !~ '^[A-Z0-9]{2,5}$' then
    raise exception 'Invalid station code';
  end if;
  if coalesce(p_station->>'name', '') = '' then
    raise exception 'Station name is required';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 10000 then
    raise exception 'Invalid station schedules';
  end if;
  if p_password_hash is null or p_password_hash !~ '^scrypt\$16384\$8\$1\$' then
    raise exception 'Invalid station password hash';
  end if;

  insert into public.stations (
    id, code, name, short_name, elevation, daop, corridor, center_rank,
    metadata, default_banner, is_active, sort_order, last_updated, updated_at
  ) values (
    v_station_id,
    p_station->>'code',
    p_station->>'name',
    p_station->>'short_name',
    p_station->>'elevation',
    p_station->>'daop',
    p_station->>'corridor',
    coalesce(nullif(p_station->>'center_rank', '')::integer, 999),
    coalesce(p_station->'metadata', '{}'::jsonb),
    coalesce(p_station->'default_banner', '{}'::jsonb),
    coalesce((p_station->>'is_active')::boolean, true),
    coalesce(nullif(p_station->>'sort_order', '')::integer, 0),
    p_station->>'last_updated',
    now()
  );

  insert into public.train_schedules (
    station_id, sort_order, sort_minutes, is_active, schedule_data, updated_at
  )
  select
    v_station_id,
    coalesce(nullif(item->>'sort_order', '')::integer, ordinality::integer - 1),
    coalesce(nullif(item->>'sort_minutes', '')::integer, 0),
    coalesce((item->>'is_active')::boolean, true),
    case when jsonb_typeof(item->'schedule_data') = 'object' then item->'schedule_data' else '{}'::jsonb end,
    now()
  from jsonb_array_elements(p_rows) with ordinality as entries(item, ordinality);

  insert into public.station_banners (station_id, banner, updated_at)
  values (v_station_id, coalesce(p_banner, '{}'::jsonb), now())
  on conflict (station_id) do update
    set banner = excluded.banner, updated_at = excluded.updated_at;

  insert into public.station_admin_accounts (station_id, password_hash, updated_at)
  values (v_station_id, p_password_hash, now())
  on conflict (station_id) do update
    set password_hash = excluded.password_hash, updated_at = excluded.updated_at;
end;
$$;

revoke all on function public.create_station_with_schedules(jsonb, jsonb, jsonb, text) from public, anon, authenticated;
grant execute on function public.create_station_with_schedules(jsonb, jsonb, jsonb, text) to service_role;
