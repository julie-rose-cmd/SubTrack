create table if not exists public.parking_release_requests (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  parking_slot_id uuid not null references public.parking_slots(id) on delete cascade,
  status text not null default 'Pending' check (status in ('Pending', 'Approved', 'Declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  reviewed_by uuid references auth.users(id) on delete set null
);

create unique index if not exists parking_release_requests_one_pending_per_slot
  on public.parking_release_requests (parking_slot_id)
  where status = 'Pending';
create index if not exists parking_release_requests_household_created_idx
  on public.parking_release_requests (household_id, created_at desc);

alter table public.parking_release_requests enable row level security;
revoke all on public.parking_release_requests from anon, authenticated;
grant all on public.parking_release_requests to service_role;

create or replace function public.request_parking_release(
  p_household_id uuid,
  p_slot_code text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  selected_slot public.parking_slots%rowtype;
  request_id uuid;
begin
  select * into selected_slot
  from public.parking_slots
  where slot_code = upper(trim(p_slot_code))
    and household_id = p_household_id
    and is_active
  for update;

  if not found then raise exception 'This space is not assigned to your household.'; end if;

  insert into public.parking_release_requests (household_id, parking_slot_id)
  values (p_household_id, selected_slot.id)
  returning id into request_id;

  return request_id;
exception
  when unique_violation then
    raise exception 'A release request for this space is already pending.';
end;
$$;

create or replace function public.review_parking_release(
  p_request_id uuid,
  p_approve boolean,
  p_actor_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  request_row public.parking_release_requests%rowtype;
  slot_row public.parking_slots%rowtype;
begin
  select * into request_row
  from public.parking_release_requests
  where id = p_request_id
  for update;

  if not found or request_row.status <> 'Pending' then
    raise exception 'This release request is no longer pending.';
  end if;

  if p_approve then
    select * into slot_row
    from public.parking_slots
    where id = request_row.parking_slot_id
    for update;

    if not found or slot_row.household_id is distinct from request_row.household_id then
      raise exception 'The parking assignment changed before this request was reviewed.';
    end if;

    update public.parking_slots
    set household_id = null, updated_at = now()
    where id = slot_row.id;

    update public.households household
    set parking_slot = (
      select remaining.slot_code
      from public.parking_slots remaining
      where remaining.household_id = household.id and remaining.is_active
      order by remaining.slot_code
      limit 1
    )
    where household.id = request_row.household_id;
  end if;

  update public.parking_release_requests
  set status = case when p_approve then 'Approved' else 'Declined' end,
      reviewed_by = p_actor_id,
      updated_at = now()
  where id = request_row.id;
end;
$$;

revoke all on function public.request_parking_release(uuid, text) from public, anon, authenticated;
grant execute on function public.request_parking_release(uuid, text) to service_role;
revoke all on function public.review_parking_release(uuid, boolean, uuid) from public, anon, authenticated;
grant execute on function public.review_parking_release(uuid, boolean, uuid) to service_role;
