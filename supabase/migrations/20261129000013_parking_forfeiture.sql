create or replace function public.admin_revoke_parking_assignment(p_slot_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  slot_row public.parking_slots%rowtype;
  remaining_slots text[];
begin
  select * into slot_row
  from public.parking_slots
  where id = p_slot_id
  for update;

  if not found then raise exception 'Parking slot was not found.'; end if;
  if slot_row.household_id is null then raise exception 'This slot is not assigned to a household.'; end if;

  perform 1 from public.households where id = slot_row.household_id for update;

  update public.parking_slots
  set household_id = null, updated_at = now()
  where id = slot_row.id;

  select array_agg(slot_code order by slot_code)
  into remaining_slots
  from public.parking_slots
  where household_id = slot_row.household_id and is_active;

  update public.households
  set parking_slot = remaining_slots[1]
  where id = slot_row.household_id;

  return jsonb_build_object(
    'slot_code', slot_row.slot_code,
    'household_id', slot_row.household_id,
    'remaining_slots', coalesce(to_jsonb(remaining_slots), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.admin_revoke_parking_assignment(uuid) from public, anon, authenticated;
grant execute on function public.admin_revoke_parking_assignment(uuid) to service_role;

create or replace function public.forfeit_overdue_parking_assignments(
  p_grace_days integer default 7,
  p_today date default current_date
)
returns table (forfeited_household_id uuid, released_slots integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  household_row record;
  ledger_row record;
  charge_ids uuid[];
  charge_descriptions text[];
  charge_due_dates date[];
  charge_is_parking boolean[];
  charge_remaining numeric[];
  selected_names text[];
  credit numeric;
  applied numeric;
  matches_selected boolean;
  overdue_parking boolean;
  released_count integer;
  i integer;
begin
  if p_grace_days < 0 or p_grace_days > 365 then
    raise exception 'Grace period must be between 0 and 365 days.';
  end if;

  for household_row in
    select distinct slot.household_id as id
    from public.parking_slots slot
    where slot.is_active and slot.household_id is not null
    order by slot.household_id
  loop
    -- Lock slots before the household row, matching the existing assignment
    -- RPC lock order. Payment completion locks the household row, so reading
    -- the ledger after this lock also observes any completed payment.
    perform 1
    from public.parking_slots
    where household_id = household_row.id and is_active
    order by id
    for update;
    perform 1 from public.households where id = household_row.id for update;

    charge_ids := array[]::uuid[];
    charge_descriptions := array[]::text[];
    charge_due_dates := array[]::date[];
    charge_is_parking := array[]::boolean[];
    charge_remaining := array[]::numeric[];

    for ledger_row in
      select entry.*
      from public.household_ledger_entries entry
      where entry.household_id = household_row.id
      order by entry.created_at, entry.id
    loop
      if ledger_row.entry_type = 'Charge' then
        charge_ids := array_append(charge_ids, ledger_row.id);
        charge_descriptions := array_append(charge_descriptions, ledger_row.description);
        charge_due_dates := array_append(charge_due_dates, ledger_row.due_date);
        charge_is_parking := array_append(charge_is_parking,
          ledger_row.source_parking_request_id is not null
          or ledger_row.source_parking_slot_id is not null
          or lower(ledger_row.description) like 'parking monthly fee%');
        charge_remaining := array_append(charge_remaining, ledger_row.amount);
      else
        credit := ledger_row.amount;
        selected_names := array[]::text[];
        if ledger_row.entry_type = 'Payment'
           and jsonb_typeof(ledger_row.receipt_details->'assessments') = 'array' then
          select coalesce(array_agg(selected.assessment), array[]::text[])
          into selected_names
          from jsonb_array_elements_text(ledger_row.receipt_details->'assessments') as selected(assessment);
        end if;

        matches_selected := false;
        if cardinality(selected_names) > 0 then
          for i in 1..coalesce(array_length(charge_remaining, 1), 0) loop
            if charge_descriptions[i] = any(selected_names) and charge_remaining[i] > 0 then
              matches_selected := true;
              exit;
            end if;
          end loop;
        end if;

        for i in 1..coalesce(array_length(charge_remaining, 1), 0) loop
          if credit <= 0 then exit; end if;
          if (not matches_selected or charge_descriptions[i] = any(selected_names))
             and charge_remaining[i] > 0 then
            applied := least(charge_remaining[i], credit);
            charge_remaining[i] := charge_remaining[i] - applied;
            credit := credit - applied;
          end if;
        end loop;
      end if;
    end loop;

    overdue_parking := false;
    for i in 1..coalesce(array_length(charge_remaining, 1), 0) loop
      if charge_is_parking[i]
         and charge_due_dates[i] is not null
         and charge_due_dates[i] <= p_today - p_grace_days
         and charge_remaining[i] > 0.005 then
        overdue_parking := true;
        exit;
      end if;
    end loop;

    if overdue_parking then
      update public.parking_slots
      set household_id = null, updated_at = now()
      where household_id = household_row.id and is_active;
      get diagnostics released_count = row_count;

      if released_count > 0 then
        update public.households set parking_slot = null where id = household_row.id;
        return query select household_row.id, released_count;
      end if;
    end if;
  end loop;
end;
$$;

revoke all on function public.forfeit_overdue_parking_assignments(integer, date) from public, anon, authenticated;
grant execute on function public.forfeit_overdue_parking_assignments(integer, date) to service_role;
