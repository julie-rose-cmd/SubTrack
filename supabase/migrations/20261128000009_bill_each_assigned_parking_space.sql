alter table public.household_ledger_entries
  add column if not exists source_parking_slot_id uuid
  references public.parking_slots(id) on delete set null;

create unique index if not exists household_ledger_parking_slot_period_unique
  on public.household_ledger_entries (source_parking_slot_id, period_key)
  where source_parking_slot_id is not null;

-- Bring current-month charges in line with every currently assigned space.
with request_charges as (
  select request_row.household_id, sum(request_row.quantity)::integer as charged_spaces
  from public.parking_requests request_row
  join public.household_ledger_entries entry
    on entry.source_parking_request_id = request_row.id
   and entry.period_key = to_char(current_date, 'YYYY-MM')
   and entry.entry_type = 'Charge'
  where request_row.status = 'Approved'
  group by request_row.household_id
), slot_charges as (
  select household_id, count(*)::integer as charged_spaces
  from public.household_ledger_entries
  where source_parking_slot_id is not null
    and period_key = to_char(current_date, 'YYYY-MM')
    and entry_type = 'Charge'
  group by household_id
), ranked_slots as (
  select
    slot.id as slot_id,
    slot.household_id,
    slot.slot_code,
    row_number() over (partition by slot.household_id order by slot.slot_code) as slot_number,
    coalesce(request_charges.charged_spaces, 0) + coalesce(slot_charges.charged_spaces, 0) as already_charged_spaces
  from public.parking_slots slot
  left join request_charges on request_charges.household_id = slot.household_id
  left join slot_charges on slot_charges.household_id = slot.household_id
  where slot.is_active and slot.household_id is not null
), inserted_entries as (
  insert into public.household_ledger_entries (
    household_id, source_parking_slot_id, entry_type, description,
    amount, period_key, due_date
  )
  select
    ranked.household_id,
    ranked.slot_id,
    'Charge',
    'Parking monthly fee · ' || ranked.slot_code,
    settings.parking_slot_monthly_fee,
    to_char(current_date, 'YYYY-MM'),
    current_date
  from ranked_slots ranked
  cross join public.community_settings settings
  where settings.id = 1
    and settings.parking_slot_monthly_fee > 0
    and ranked.slot_number > ranked.already_charged_spaces
  on conflict (source_parking_slot_id, period_key)
    where source_parking_slot_id is not null
    do nothing
  returning household_id, amount
), balance_updates as (
  update public.households h
  set balance = h.balance + charges.amount
  from (
    select household_id, sum(amount) as amount
    from inserted_entries
    group by household_id
  ) charges
  where h.id = charges.household_id
  returning h.id
)
select count(*) from balance_updates;

drop function if exists public.assign_parking_slot(text, uuid, uuid);
drop function if exists public.assign_parking_slot(text, uuid);

create function public.assign_parking_slot(
  p_slot_code text,
  p_household_id uuid,
  p_actor_id uuid
)
returns numeric(12, 2)
language plpgsql
security definer
set search_path = public
as $$
declare
  selected_slot public.parking_slots%rowtype;
  current_period text := to_char(current_date, 'YYYY-MM');
  current_rate numeric(12, 2) := 0;
  assigned_spaces integer := 0;
  request_charged_spaces integer := 0;
  slot_charged_spaces integer := 0;
  amount_posted numeric(12, 2) := 0;
begin
  select * into selected_slot
  from public.parking_slots
  where slot_code = p_slot_code and is_active
  for update;

  if not found then raise exception 'Parking slot is unavailable.'; end if;
  if p_household_id is not null and not exists (
    select 1 from public.households where id = p_household_id
  ) then
    raise exception 'Household was not found.';
  end if;

  update public.parking_slots
  set household_id = p_household_id, updated_at = now()
  where slot_code = p_slot_code;

  update public.households h
  set parking_slot = (
    select ps.slot_code from public.parking_slots ps
    where ps.household_id = h.id and ps.is_active
    order by ps.slot_code limit 1
  )
  where h.id in (selected_slot.household_id, p_household_id);

  if p_household_id is not null and selected_slot.household_id is distinct from p_household_id then
    select parking_slot_monthly_fee into current_rate
    from public.community_settings where id = 1;

    select count(*) into assigned_spaces
    from public.parking_slots
    where household_id = p_household_id and is_active;

    select coalesce(sum(request_row.quantity), 0)::integer into request_charged_spaces
    from public.parking_requests request_row
    where request_row.household_id = p_household_id
      and request_row.status = 'Approved'
      and exists (
        select 1 from public.household_ledger_entries entry
        where entry.source_parking_request_id = request_row.id
          and entry.period_key = current_period
          and entry.entry_type = 'Charge'
      );

    select count(*) into slot_charged_spaces
    from public.household_ledger_entries
    where household_id = p_household_id
      and source_parking_slot_id is not null
      and period_key = current_period
      and entry_type = 'Charge';

    if current_rate > 0 and assigned_spaces > request_charged_spaces + slot_charged_spaces then
      insert into public.household_ledger_entries (
        household_id, source_parking_slot_id, entry_type, description,
        amount, period_key, due_date, created_by
      )
      values (
        p_household_id, selected_slot.id, 'Charge', 'Parking monthly fee · ' || selected_slot.slot_code,
        current_rate, current_period, current_date, p_actor_id
      )
      on conflict (source_parking_slot_id, period_key)
        where source_parking_slot_id is not null
        do nothing
      returning amount into amount_posted;

      if found then
        update public.households
        set balance = balance + amount_posted
        where id = p_household_id;
      else
        amount_posted := 0;
      end if;
    end if;
  end if;

  return amount_posted;
end;
$$;

drop function if exists public.review_parking_request(uuid, boolean, uuid);

create function public.review_parking_request(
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
  request_row public.parking_requests%rowtype;
  available_slots text[];
  available_count integer;
  assigned_count integer;
  posted_amount numeric(12, 2);
  current_period text := to_char(current_date, 'YYYY-MM');
begin
  perform pg_advisory_xact_lock(20261128, 5);
  select * into request_row from public.parking_requests where id = p_request_id for update;
  if not found or request_row.status <> 'Pending' then
    raise exception 'This request is no longer pending.';
  end if;

  if not p_approve then
    update public.parking_requests set status = 'Declined', updated_at = now() where id = p_request_id;
    return;
  end if;

  select count(*) into available_count
  from public.parking_slots where is_active and household_id is null;
  if available_count < request_row.quantity then
    raise exception 'Not enough parking spaces are available.';
  end if;

  select array_agg(chosen.slot_code order by chosen.slot_code)
  into available_slots
  from (
    select slot_code from public.parking_slots
    where is_active and household_id is null
    order by slot_code limit request_row.quantity for update
  ) chosen;
  assigned_count := coalesce(array_length(available_slots, 1), 0);
  if assigned_count <> request_row.quantity then
    raise exception 'Could not assign all requested parking spaces.';
  end if;

  update public.parking_slots
  set household_id = request_row.household_id, updated_at = now()
  where slot_code = any(available_slots);

  update public.households h
  set parking_slot = (
    select ps.slot_code from public.parking_slots ps
    where ps.household_id = h.id and ps.is_active
    order by ps.slot_code limit 1
  )
  where h.id = request_row.household_id;

  if request_row.monthly_rate > 0 then
    insert into public.household_ledger_entries (
      household_id, source_parking_request_id, entry_type, description,
      amount, period_key, due_date, created_by
    )
    values (
      request_row.household_id, request_row.id, 'Charge',
      format('Parking monthly fee · %s space(s)', assigned_count),
      assigned_count * request_row.monthly_rate, current_period, current_date, p_actor_id
    )
    on conflict (source_parking_request_id, period_key)
      where source_parking_request_id is not null
      do nothing
    returning amount into posted_amount;

    if found then
      update public.households set balance = balance + posted_amount where id = request_row.household_id;
    end if;
  end if;

  update public.parking_requests set status = 'Approved', updated_at = now() where id = p_request_id;
end;
$$;

revoke all on function public.assign_parking_slot(text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.assign_parking_slot(text, uuid, uuid) to service_role;
revoke all on function public.review_parking_request(uuid, boolean, uuid) from public, anon, authenticated;
grant execute on function public.review_parking_request(uuid, boolean, uuid) to service_role;
