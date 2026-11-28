alter table public.community_settings
  add column if not exists parking_slot_monthly_fee numeric(12, 2) not null default 0 check (parking_slot_monthly_fee >= 0);

create table if not exists public.assessment_schedules (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  amount numeric(12, 2) not null check (amount >= 0),
  billing_period text not null check (billing_period in ('Monthly', 'Quarterly', 'Annual', 'One-time')),
  due_date date,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.assessment_schedules (title, description, amount, billing_period, due_date)
select 'Monthly Association Fee', 'Shared monthly fee for all households.', monthly_association_fee, 'Monthly', null
from public.community_settings
where id = 1
  and not exists (select 1 from public.assessment_schedules where title = 'Monthly Association Fee');

create table if not exists public.parking_requests (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  quantity smallint not null check (quantity between 1 and 20),
  monthly_rate numeric(12, 2) not null check (monthly_rate >= 0),
  total_monthly numeric(12, 2) generated always as (quantity * monthly_rate) stored,
  status text not null default 'Pending' check (status in ('Pending', 'Approved', 'Declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists parking_requests_household_created_idx
  on public.parking_requests (household_id, created_at desc);

alter table public.assessment_schedules enable row level security;
revoke all on public.assessment_schedules from anon, authenticated;
grant select on public.assessment_schedules to authenticated;
grant all on public.assessment_schedules to service_role;
drop policy if exists "Authenticated users can read active assessment schedules" on public.assessment_schedules;
create policy "Authenticated users can read active assessment schedules"
  on public.assessment_schedules for select to authenticated using (is_active);

alter table public.parking_requests enable row level security;
revoke all on public.parking_requests from anon, authenticated;
grant all on public.parking_requests to service_role;

-- A household can hold more than one parking space.
alter table public.parking_slots drop constraint if exists parking_slots_household_id_key;

create or replace function public.assign_parking_slot(
  p_slot_code text,
  p_household_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  selected_slot public.parking_slots%rowtype;
begin
  select * into selected_slot
  from public.parking_slots
  where slot_code = p_slot_code and is_active
  for update;

  if not found then raise exception 'Parking slot is unavailable.'; end if;
  if selected_slot.household_id is not null and selected_slot.household_id is distinct from p_household_id then
    raise exception 'Parking slot is already assigned.';
  end if;
  if p_household_id is not null and not exists (select 1 from public.households where id = p_household_id) then
    raise exception 'Household was not found.';
  end if;

  update public.parking_slots set household_id = p_household_id, updated_at = now() where slot_code = p_slot_code;
  update public.households h
    set parking_slot = (select ps.slot_code from public.parking_slots ps where ps.household_id = h.id order by ps.slot_code limit 1)
    where h.id in (selected_slot.household_id, p_household_id);
end;
$$;

create or replace function public.review_parking_request(p_request_id uuid, p_approve boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  request_row public.parking_requests%rowtype;
  available_slots text[];
  available_count integer;
begin
  perform pg_advisory_xact_lock(20261128, 5);
  select * into request_row from public.parking_requests where id = p_request_id for update;
  if not found or request_row.status <> 'Pending' then raise exception 'This request is no longer pending.'; end if;

  if not p_approve then
    update public.parking_requests set status = 'Declined', updated_at = now() where id = p_request_id;
    return;
  end if;

  select count(*) into available_count from public.parking_slots where is_active and household_id is null;
  if available_count < request_row.quantity then raise exception 'Not enough parking spaces are available.'; end if;
  select array_agg(slot_code order by slot_code) into available_slots
    from (select slot_code from public.parking_slots where is_active and household_id is null order by slot_code limit request_row.quantity for update) slots;

  update public.parking_slots set household_id = request_row.household_id, updated_at = now()
    where slot_code = any(available_slots);
  update public.households h set parking_slot = (
    select ps.slot_code from public.parking_slots ps where ps.household_id = h.id order by ps.slot_code limit 1
  ) where h.id = request_row.household_id;
  update public.parking_requests set status = 'Approved', updated_at = now() where id = p_request_id;
end;
$$;

create or replace function public.submit_parking_request(p_household_id uuid, p_quantity smallint)
returns public.parking_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  free_spaces integer;
  reserved_spaces integer;
  current_rate numeric(12, 2);
  created_request public.parking_requests%rowtype;
begin
  perform pg_advisory_xact_lock(20261128, 5);
  if p_quantity < 1 or p_quantity > 20 then raise exception 'Choose between 1 and 20 parking spaces.'; end if;
  select count(*) into free_spaces from public.parking_slots where is_active and household_id is null;
  select coalesce(sum(quantity), 0) into reserved_spaces from public.parking_requests where status = 'Pending';
  if p_quantity > greatest(0, free_spaces - reserved_spaces) then
    raise exception 'There are not enough unreserved parking spaces available.';
  end if;
  select parking_slot_monthly_fee into current_rate from public.community_settings where id = 1;
  insert into public.parking_requests (household_id, quantity, monthly_rate)
    values (p_household_id, p_quantity, coalesce(current_rate, 0))
    returning * into created_request;
  return created_request;
end;
$$;

revoke all on function public.assign_parking_slot(text, uuid) from public, anon, authenticated;
grant execute on function public.assign_parking_slot(text, uuid) to service_role;
revoke all on function public.review_parking_request(uuid, boolean) from public, anon, authenticated;
grant execute on function public.review_parking_request(uuid, boolean) to service_role;
revoke all on function public.submit_parking_request(uuid, smallint) from public, anon, authenticated;
grant execute on function public.submit_parking_request(uuid, smallint) to service_role;
