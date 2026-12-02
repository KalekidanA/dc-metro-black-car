-- ============================================================================
-- Driver tools: trips (DFHV trip manifest), drivers, settings.
-- Rules: docs/PROJECT_CONTEXT.md. Trips are NEVER deleted (keep >= 3 years);
-- trip numbers AMR-YYYY-0001 are sequential per year and never reused.
-- Fares are computed in lib/fare.ts (code), never by an AI.
-- ============================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Drivers: only signed-in users listed here can read or write trips.
-- Add Kal after his first sign-in:
--   insert into public.drivers (user_id, name)
--   select id, 'Kal' from auth.users where email = '<his email>';
-- ---------------------------------------------------------------------------
create table public.drivers (
  user_id    uuid primary key references auth.users (id),
  name       text not null,
  created_at timestamptz not null default now()
);

create or replace function public.is_driver()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.drivers where user_id = auth.uid());
$$;

-- ---------------------------------------------------------------------------
-- Trip numbers: one counter row per year, incremented atomically.
-- A failed insert rolls the counter back with it, so numbers stay
-- sequential; trips can't be deleted, so a number is never reused.
-- ---------------------------------------------------------------------------
create table public.trip_counters (
  year        int primary key,
  last_number int not null check (last_number > 0)
);

create or replace function public.next_trip_number(p_year int)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  n int;
begin
  insert into public.trip_counters (year, last_number)
  values (p_year, 1)
  on conflict (year) do update set last_number = public.trip_counters.last_number + 1
  returning last_number into n;
  return 'AMR-' || p_year || '-' || case when n < 10000 then lpad(n::text, 4, '0') else n::text end;
end;
$$;

-- ---------------------------------------------------------------------------
-- Trips = the DFHV trip manifest. The 8 DFHV items:
--   1 operator/company name   (operator)
--   2 pickup & drop-off date, time and location
--                             (pickup_at, pickup_address, dropoff_at, dropoff_address)
--   3 mileage                 (miles)
--   4 total fare              (fare_total)
--   5 payment method          (payment_method)
--   6 vehicle plate           (plate)
--   7 number of passengers    (passenger_count)
--   8 unique trip number      (trip_number)
-- A trip can't be marked completed until all 8 are filled (constraint
-- dfhv_complete below; the app checks the same list in lib/manifest.ts).
-- ---------------------------------------------------------------------------
create table public.trips (
  id                   uuid primary key default gen_random_uuid(),
  trip_number          text not null unique,
  status               text not null default 'confirmed'
                         check (status in ('requested', 'confirmed', 'declined', 'in_progress', 'completed', 'cancelled', 'no_show')),
  booked_via           text not null check (booked_via in ('phone', 'text', 'email', 'website', 'app', 'other')),
  booked_at            timestamptz not null default now(),
  arranged_by          text not null check (length(trim(arranged_by)) > 0), -- passenger name
  passenger_phone      text,
  passenger_email      text,
  service_type         text not null check (service_type in ('point_to_point', 'hourly')),
  trip_area            text not null check (trip_area in ('va_only', 'va_dc', 'dc_only')),
  contract_hours       numeric(4, 2) not null default 0 check (contract_hours >= 0),
  booked_hours         numeric(4, 2) check (booked_hours is null or booked_hours > 0),
  reserved_wait        boolean not null default false,
  airport              text check (airport in ('DCA', 'IAD')),
  passenger_count      int not null check (passenger_count between 1 and 4),

  scheduled_pickup_at  timestamptz not null,
  pickup_address       text not null check (length(trim(pickup_address)) > 0),
  dropoff_address      text,            -- may be 'As directed' during an hourly trip
  pickup_at            timestamptz,     -- actual (Start trip)
  dropoff_at           timestamptz,     -- actual (End trip)

  quoted_miles         numeric(7, 1),
  quoted_minutes       int,
  quoted_fare          numeric(9, 2),
  miles                numeric(7, 1) check (miles is null or miles >= 0),   -- final, editable
  gps_miles            numeric(7, 1) check (gps_miles is null or gps_miles >= 0),
  driving_minutes      int check (driving_minutes is null or driving_minutes >= 0),
  wait_minutes         int not null default 0 check (wait_minutes >= 0),
  overtime_minutes     int not null default 0 check (overtime_minutes >= 0),

  fare                 jsonb,           -- breakdown from lib/fare.ts
  fare_total           numeric(9, 2) check (fare_total is null or fare_total >= 0), -- incl. fees, tolls, wait; excl. tip
  tolls                numeric(8, 2) not null default 0 check (tolls >= 0),
  tip                  numeric(8, 2) not null default 0 check (tip >= 0),
  payment_method       text check (payment_method in ('card', 'cash', 'zelle', 'invoice', 'app', 'other')),
  plate                text not null default 'AMRYAH' check (length(trim(plate)) > 0),
  operator             text not null default 'Amariah LLC (DC Metro Black Car)' check (length(trim(operator)) > 0),
  notes                text,
  receipt_sent_at      timestamptz,

  created_by           uuid default auth.uid(),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),

  -- Virginia-only point-to-point trips are a contract of at least 1 hour.
  constraint va_only_contract check (trip_area <> 'va_only' or contract_hours >= 1),
  constraint dropoff_after_pickup check (dropoff_at is null or pickup_at is null or dropoff_at >= pickup_at),
  constraint dfhv_complete check (
    status <> 'completed' or (
      pickup_at is not null
      and dropoff_at is not null
      and dropoff_address is not null
      and length(trim(dropoff_address)) > 0
      and lower(trim(dropoff_address)) <> 'as directed'
      and miles is not null
      and fare_total is not null
      and payment_method is not null
    )
  )
);

create index trips_scheduled_idx on public.trips (scheduled_pickup_at desc);
create index trips_pickup_idx on public.trips (pickup_at desc);
create index trips_status_idx on public.trips (status);

-- Assign the trip number (year in Washington, DC time); ignore any client value.
create or replace function public.trips_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.trip_number := public.next_trip_number(
    extract(year from (coalesce(new.booked_at, now()) at time zone 'America/New_York'))::int
  );
  return new;
end;
$$;

create trigger trips_assign_number
  before insert on public.trips
  for each row execute function public.trips_before_insert();

-- Trip numbers, operator and creation data never change; keep updated_at current.
create or replace function public.trips_before_update()
returns trigger
language plpgsql
as $$
begin
  if new.trip_number <> old.trip_number then
    raise exception 'trip_number cannot be changed';
  end if;
  new.created_at := old.created_at;
  new.created_by := old.created_by;
  new.updated_at := now();
  return new;
end;
$$;

create trigger trips_guard_update
  before update on public.trips
  for each row execute function public.trips_before_update();

-- Never delete trips (DFHV records are kept >= 3 years). Cancel instead.
create or replace function public.trips_no_delete()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Trips are never deleted (records are kept at least 3 years). Set status to cancelled instead.';
end;
$$;

create trigger trips_block_delete
  before delete on public.trips
  for each row execute function public.trips_no_delete();

create trigger trips_block_truncate
  before truncate on public.trips
  for each statement execute function public.trips_no_delete();

-- Audit log: every change to a trip, so manifest edits are traceable.
create table public.trip_audit (
  id         bigint generated always as identity primary key,
  trip_id    uuid not null references public.trips (id),
  changed_by uuid,
  changed_at timestamptz not null default now(),
  old_row    jsonb,
  new_row    jsonb not null
);

create or replace function public.trips_audit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.trip_audit (trip_id, changed_by, old_row, new_row)
  values (new.id, auth.uid(), case when tg_op = 'UPDATE' then to_jsonb(old) end, to_jsonb(new));
  return new;
end;
$$;

create trigger trips_audit_log
  after insert or update on public.trips
  for each row execute function public.trips_audit();

create trigger trip_audit_block_delete
  before delete on public.trip_audit
  for each row execute function public.trips_no_delete();

-- ---------------------------------------------------------------------------
-- Settings (e.g. IRS mileage rate for /driver/earnings).
-- ---------------------------------------------------------------------------
create table public.settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

insert into public.settings (key, value) values ('irs_mileage_rate', '0.725'::jsonb);

-- ---------------------------------------------------------------------------
-- Row-level security: drivers only. No delete policies anywhere.
-- ---------------------------------------------------------------------------
alter table public.drivers       enable row level security;
alter table public.trip_counters enable row level security;
alter table public.trips         enable row level security;
alter table public.trip_audit    enable row level security;
alter table public.settings      enable row level security;

create policy "drivers read own row" on public.drivers
  for select to authenticated using (user_id = auth.uid());

create policy "drivers read trips"   on public.trips for select to authenticated using (public.is_driver());
create policy "drivers add trips"    on public.trips for insert to authenticated with check (public.is_driver());
create policy "drivers update trips" on public.trips for update to authenticated using (public.is_driver()) with check (public.is_driver());

create policy "drivers read audit" on public.trip_audit for select to authenticated using (public.is_driver());

create policy "drivers read settings"   on public.settings for select to authenticated using (public.is_driver());
create policy "drivers update settings" on public.settings for update to authenticated using (public.is_driver()) with check (public.is_driver());

revoke delete, truncate on public.trips, public.trip_audit from anon, authenticated;
revoke all on public.trip_counters from anon, authenticated;
revoke execute on function public.next_trip_number(int) from public, anon, authenticated;
