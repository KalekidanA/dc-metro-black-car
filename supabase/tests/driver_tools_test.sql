-- Local test for the driver-tools migration (run by scripts/test-db.sh
-- against a throwaway Postgres with a minimal stand-in for Supabase auth).
\set ON_ERROR_STOP on
set client_min_messages = warning;

-- Two users: Kal (driver) and a stranger (signed in, not a driver).
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'kal@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', 'stranger@example.com');
insert into public.drivers (user_id, name) values ('00000000-0000-0000-0000-0000000000a1', 'Kal');

create or replace function pg_temp.expect_error(sql text, needle text) returns void language plpgsql as $$
begin
  execute sql;
  raise exception 'expected an error containing "%", but the statement succeeded: %', needle, sql;
exception when others then
  if position(needle in sqlerrm) = 0 then
    raise exception 'expected error containing "%", got: %', needle, sqlerrm;
  end if;
end $$;

-- ---- act as Kal ----
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);

insert into public.trips (booked_via, booked_at, arranged_by, service_type, trip_area, contract_hours, passenger_count,
                          scheduled_pickup_at, pickup_address, dropoff_address, airport)
values ('phone', '2026-03-01 10:00-05', 'Jane Rider', 'point_to_point', 'va_only', 1, 2,
        '2026-03-02 09:00-05', 'Old Town Alexandria, VA', 'Reagan National Airport (DCA)', 'DCA'),
       ('text', '2026-03-01 11:00-05', 'John Rider', 'point_to_point', 'va_dc', 0, 1,
        '2026-03-02 12:00-05', 'Conrad Washington DC', 'Arlington, VA', null),
       -- booked 00:30 Jan 1 Eastern: the trip-number year follows DC time (2027)
       ('phone', '2027-01-01 00:30-05', 'New Year Rider', 'hourly', 'dc_only', 2, 1,
        '2027-01-02 09:00-05', 'Capitol Hill, DC', 'As directed', null);

do $$
declare nums text[];
begin
  select array_agg(trip_number order by booked_at) into nums from public.trips;
  if nums <> array['AMR-2026-0001', 'AMR-2026-0002', 'AMR-2027-0001'] then
    raise exception 'unexpected trip numbers: %', nums;
  end if;
end $$;

-- client-supplied trip numbers are ignored
insert into public.trips (trip_number, booked_via, booked_at, arranged_by, service_type, trip_area, contract_hours, passenger_count,
                          scheduled_pickup_at, pickup_address)
values ('AMR-2026-9999', 'email', '2026-03-05 10:00-05', 'Spoof', 'point_to_point', 'dc_only', 0, 1, '2026-03-06 10:00-05', 'Georgetown, DC');
do $$ begin
  if not exists (select 1 from public.trips where arranged_by = 'Spoof' and trip_number = 'AMR-2026-0003') then
    raise exception 'client trip_number was not overridden';
  end if;
end $$;

-- VA-only trips need a contract of at least 1 hour
select pg_temp.expect_error($q$
  insert into public.trips (booked_via, arranged_by, service_type, trip_area, contract_hours, passenger_count, scheduled_pickup_at, pickup_address)
  values ('phone', 'X', 'point_to_point', 'va_only', 0, 1, now(), 'Tysons, VA') $q$, 'va_only_contract');

-- a failed insert does not burn a number: next one is 0004
insert into public.trips (booked_via, booked_at, arranged_by, service_type, trip_area, contract_hours, passenger_count, scheduled_pickup_at, pickup_address)
values ('phone', '2026-03-07 10:00-05', 'Next', 'point_to_point', 'dc_only', 0, 1, '2026-03-08 10:00-05', 'Navy Yard, DC');
do $$ begin
  if not exists (select 1 from public.trips where arranged_by = 'Next' and trip_number = 'AMR-2026-0004') then
    raise exception 'numbering skipped after a failed insert';
  end if;
end $$;

-- can't complete until all DFHV items are filled
select pg_temp.expect_error($q$
  update public.trips set status = 'completed', pickup_at = '2026-03-02 09:05-05' where arranged_by = 'Jane Rider' $q$, 'dfhv_complete');
-- hourly trip can't complete while the destination still reads "As directed"
select pg_temp.expect_error($q$
  update public.trips set status = 'completed', pickup_at = '2027-01-02 09:00-05', dropoff_at = '2027-01-02 11:00-05',
    miles = 30, fare_total = 190, payment_method = 'card' where arranged_by = 'New Year Rider' $q$, 'dfhv_complete');

update public.trips
   set status = 'completed', pickup_at = '2026-03-02 09:05-05', dropoff_at = '2026-03-02 09:20-05',
       miles = 5, driving_minutes = 12, fare_total = 95, payment_method = 'card'
 where arranged_by = 'Jane Rider';

-- trip numbers are immutable
select pg_temp.expect_error($q$ update public.trips set trip_number = 'AMR-2026-0100' where arranged_by = 'Jane Rider' $q$, 'cannot be changed');

-- never delete
select pg_temp.expect_error($q$ delete from public.trips where arranged_by = 'Spoof' $q$, 'permission denied');
reset role;
select pg_temp.expect_error($q$ delete from public.trips where arranged_by = 'Spoof' $q$, 'never deleted');
select pg_temp.expect_error($q$ truncate public.trips cascade $q$, 'never deleted');

-- audit rows exist for inserts and updates
do $$ begin
  if (select count(*) from public.trip_audit) < 6 then raise exception 'audit log missing rows'; end if;
end $$;

-- ---- act as a signed-in stranger: sees nothing, can't write ----
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false);
do $$ begin
  if (select count(*) from public.trips) <> 0 then raise exception 'non-driver can read trips'; end if;
end $$;
select pg_temp.expect_error($q$
  insert into public.trips (booked_via, arranged_by, service_type, trip_area, contract_hours, passenger_count, scheduled_pickup_at, pickup_address)
  values ('phone', 'Intruder', 'point_to_point', 'dc_only', 0, 1, now(), 'DC') $q$, 'row-level security');
select pg_temp.expect_error($q$ select public.next_trip_number(2026) $q$, 'permission denied');

-- ---- anonymous: nothing ----
reset role;
set role anon;
select pg_temp.expect_error($q$ select count(*) from public.trips $q$, 'permission denied');
reset role;

select 'ALL DB TESTS PASSED' as result;
