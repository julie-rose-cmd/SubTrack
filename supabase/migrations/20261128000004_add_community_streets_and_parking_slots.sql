create table if not exists public.community_streets (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.community_streets (name)
select distinct trim(building)
from public.households
where nullif(trim(building), '') is not null
on conflict (name) do nothing;

create table if not exists public.parking_slots (
  id uuid primary key default gen_random_uuid(),
  slot_code text not null unique,
  household_id uuid unique references public.households (id) on delete set null,
  is_active boolean not null default true,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

insert into public.parking_slots (slot_code, household_id)
select household.parking_slot, household.id
from public.households as household
where nullif(trim(household.parking_slot), '') is not null
  and (
    select count(*)
    from public.households as duplicate
    where duplicate.parking_slot = household.parking_slot
  ) = 1
on conflict (slot_code) do nothing;

alter table public.community_streets enable row level security;
alter table public.parking_slots enable row level security;

revoke all on public.community_streets from anon, authenticated;
revoke all on public.parking_slots from anon, authenticated;
grant all on public.community_streets to service_role;
grant all on public.parking_slots to service_role;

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

  if not found then
    raise exception 'Parking slot is unavailable.';
  end if;

  if selected_slot.household_id is not null
     and selected_slot.household_id is distinct from p_household_id then
    raise exception 'Parking slot is already assigned.';
  end if;

  if p_household_id is not null then
    perform 1 from public.households where id = p_household_id for update;
    if not found then
      raise exception 'Household was not found.';
    end if;

    if exists (
      select 1 from public.parking_slots
      where household_id = p_household_id and slot_code <> p_slot_code
    ) then
      raise exception 'This household already has a parking slot.';
    end if;
  end if;

  update public.households
  set parking_slot = null
  where parking_slot = p_slot_code
     or id = selected_slot.household_id
     or id = p_household_id;

  update public.parking_slots
  set household_id = null, updated_at = now()
  where slot_code = p_slot_code or household_id = p_household_id;

  update public.parking_slots
  set household_id = p_household_id, updated_at = now()
  where slot_code = p_slot_code;

  if p_household_id is not null then
    update public.households
    set parking_slot = p_slot_code
    where id = p_household_id;
  end if;
end;
$$;

revoke all on function public.assign_parking_slot(text, uuid) from public, anon, authenticated;
grant execute on function public.assign_parking_slot(text, uuid) to service_role;
