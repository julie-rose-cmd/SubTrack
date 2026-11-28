alter table public.household_ledger_entries
  add column if not exists source_parking_request_id uuid
  references public.parking_requests(id) on delete set null;

create unique index if not exists household_ledger_parking_request_period_unique
  on public.household_ledger_entries (source_parking_request_id, period_key)
  where source_parking_request_id is not null;

-- Backfill the first monthly parking charge for requests already approved.
with inserted_entries as (
  insert into public.household_ledger_entries (
    household_id, source_parking_request_id, entry_type, description,
    amount, period_key, due_date
  )
  select
    request_row.household_id,
    request_row.id,
    'Charge',
    format('Parking monthly fee · %s space(s)', request_row.quantity),
    request_row.total_monthly,
    to_char(coalesce(request_row.updated_at, request_row.created_at)::date, 'YYYY-MM'),
    coalesce(request_row.updated_at, request_row.created_at)::date
  from public.parking_requests request_row
  where request_row.status = 'Approved'
    and request_row.total_monthly > 0
  on conflict (source_parking_request_id, period_key)
    where source_parking_request_id is not null
    do nothing
  returning household_id, amount
)
update public.households h
set balance = h.balance + posted.amount
from (
  select household_id, sum(amount) as amount
  from inserted_entries
  group by household_id
) posted
where h.id = posted.household_id;

drop function if exists public.review_parking_request(uuid, boolean, uuid);
drop function if exists public.review_parking_request(uuid, boolean);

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
  posted_amount numeric(12, 2);
begin
  perform pg_advisory_xact_lock(20261128, 5);

  select * into request_row
  from public.parking_requests
  where id = p_request_id
  for update;
  if not found or request_row.status <> 'Pending' then
    raise exception 'This request is no longer pending.';
  end if;

  if not p_approve then
    update public.parking_requests
    set status = 'Declined', updated_at = now()
    where id = p_request_id;
    return;
  end if;

  select count(*) into available_count
  from public.parking_slots
  where is_active and household_id is null;
  if available_count < request_row.quantity then
    raise exception 'Not enough parking spaces are available.';
  end if;

  select array_agg(chosen.slot_code order by chosen.slot_code)
  into available_slots
  from (
    select slot_code
    from public.parking_slots
    where is_active and household_id is null
    order by slot_code
    limit request_row.quantity
    for update
  ) chosen;

  update public.parking_slots
  set household_id = request_row.household_id, updated_at = now()
  where slot_code = any(available_slots);

  update public.households h
  set parking_slot = (
    select ps.slot_code
    from public.parking_slots ps
    where ps.household_id = h.id
    order by ps.slot_code
    limit 1
  )
  where h.id = request_row.household_id;

  if request_row.total_monthly > 0 then
    insert into public.household_ledger_entries (
      household_id, source_parking_request_id, entry_type, description,
      amount, period_key, due_date, created_by
    )
    values (
      request_row.household_id,
      request_row.id,
      'Charge',
      format('Parking monthly fee · %s space(s)', request_row.quantity),
      request_row.total_monthly,
      to_char(current_date, 'YYYY-MM'),
      current_date,
      p_actor_id
    )
    on conflict (source_parking_request_id, period_key)
      where source_parking_request_id is not null
      do nothing
    returning amount into posted_amount;

    if found then
      update public.households
      set balance = balance + posted_amount
      where id = request_row.household_id;
    end if;
  end if;

  update public.parking_requests
  set status = 'Approved', updated_at = now()
  where id = p_request_id;
end;
$$;

revoke all on function public.review_parking_request(uuid, boolean, uuid) from public, anon, authenticated;
grant execute on function public.review_parking_request(uuid, boolean, uuid) to service_role;
