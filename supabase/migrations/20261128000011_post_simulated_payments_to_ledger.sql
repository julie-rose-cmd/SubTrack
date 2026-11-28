alter table public.simulated_payment_intents
  add column if not exists created_by uuid references auth.users(id) on delete set null;

alter table public.simulated_payment_intents
  add column if not exists receipt_number text;

with numbered_intents as (
  select id, row_number() over (order by created_at, id) as sequence_number
  from public.simulated_payment_intents
  where receipt_number is null
)
update public.simulated_payment_intents intent
set receipt_number = 'ST-' || lpad(mod(numbered_intents.sequence_number - 1, 100000000)::text, 8, '0')
from numbered_intents
where intent.id = numbered_intents.id;

create unique index if not exists simulated_payment_intents_receipt_unique
  on public.simulated_payment_intents (receipt_number)
  where receipt_number is not null;

alter table public.simulated_payment_intents
  drop constraint if exists simulated_payment_intents_method_check;

alter table public.simulated_payment_intents
  add constraint simulated_payment_intents_method_check
  check (method in ('Credit card', 'Debit card', 'Credit or debit card', 'Online banking'));

alter table public.household_ledger_entries
  add column if not exists source_simulated_payment_id uuid
  references public.simulated_payment_intents(id) on delete set null;

alter table public.household_ledger_entries
  add column if not exists receipt_number text,
  add column if not exists payment_method text,
  add column if not exists receipt_details jsonb;

create unique index if not exists household_ledger_simulated_payment_unique
  on public.household_ledger_entries (source_simulated_payment_id)
  where source_simulated_payment_id is not null;

create unique index if not exists household_ledger_receipt_number_unique
  on public.household_ledger_entries (receipt_number)
  where receipt_number is not null;

-- Backfill older completed demonstrations once, without allowing the recorded balance below zero.
with ranked_completed as (
  select
    intent.id,
    intent.household_id,
    intent.amount,
    intent.method,
    intent.assessment_names,
    intent.receipt_number,
    intent.created_by,
    coalesce(intent.completed_at, intent.created_at) as payment_time,
    household.balance,
    household.unit,
    household.resident_name,
    sum(intent.amount) over (
      partition by intent.household_id
      order by coalesce(intent.completed_at, intent.created_at), intent.id
      rows between unbounded preceding and current row
    ) as cumulative_amount
  from public.simulated_payment_intents intent
  join public.households household on household.id = intent.household_id
  where intent.status = 'completed'
    and not exists (
      select 1 from public.household_ledger_entries entry
      where entry.source_simulated_payment_id = intent.id
    )
), inserted_entries as (
  insert into public.household_ledger_entries (
    household_id, entry_type, description, amount, period_key,
    created_at, created_by, source_simulated_payment_id,
    receipt_number, payment_method, receipt_details
  )
  select
    ranked.household_id,
    'Payment',
    'Simulated payment · ' || coalesce(ranked.method, 'Card') || ' · ' ||
      array_to_string(array(select jsonb_array_elements_text(ranked.assessment_names)), ', '),
    ranked.amount,
    to_char(ranked.payment_time, 'YYYY-MM'),
    ranked.payment_time,
    ranked.created_by,
    ranked.id,
    ranked.receipt_number,
    coalesce(ranked.method, 'Credit or debit card'),
    jsonb_build_object(
      'receipt', ranked.receipt_number,
      'amount', ranked.amount,
      'method', coalesce(ranked.method, 'Credit or debit card'),
      'assessments', coalesce(ranked.assessment_names, '[]'::jsonb),
      'date', ranked.payment_time,
      'homeowner', ranked.resident_name,
      'household', ranked.unit,
      'status', 'Completed · Simulation'
    )
  from ranked_completed ranked
  where ranked.cumulative_amount <= ranked.balance
  on conflict (source_simulated_payment_id)
    where source_simulated_payment_id is not null
    do nothing
  returning household_id, amount
), balance_updates as (
  update public.households household
  set balance = household.balance - payments.amount
  from (
    select household_id, sum(amount) as amount
    from inserted_entries
    group by household_id
  ) payments
  where household.id = payments.household_id
  returning household.id
)
select count(*) from balance_updates;

create or replace function public.complete_simulated_payment(
  p_token uuid,
  p_method text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  intent_row public.simulated_payment_intents%rowtype;
  payment_entry_id uuid;
  household_row public.households%rowtype;
  completion_time timestamptz := now();
begin
  if p_method is null or p_method not in ('Credit card', 'Debit card', 'Credit or debit card', 'Online banking') then
    raise exception 'Choose a valid simulated payment method.';
  end if;

  select * into intent_row
  from public.simulated_payment_intents
  where token = p_token
  for update;

  if not found then raise exception 'This payment session does not exist.'; end if;

  if intent_row.status = 'completed' then
    select id into payment_entry_id
    from public.household_ledger_entries
    where source_simulated_payment_id = intent_row.id;
    if payment_entry_id is null then raise exception 'The payment was completed without a ledger entry.'; end if;
    return payment_entry_id;
  end if;

  if intent_row.status <> 'pending' or intent_row.expires_at <= completion_time then
    raise exception 'This payment session has expired.';
  end if;

  select * into household_row
  from public.households
  where id = intent_row.household_id
  for update;

  if not found then raise exception 'The household account no longer exists.'; end if;
  if intent_row.amount > household_row.balance then
    raise exception 'The payment amount is greater than the recorded household balance.';
  end if;

  insert into public.household_ledger_entries (
    household_id, entry_type, description, amount, period_key,
    created_by, source_simulated_payment_id, receipt_number,
    payment_method, receipt_details
  ) values (
    intent_row.household_id,
    'Payment',
    'Simulated payment · ' || p_method || ' · ' ||
      array_to_string(array(select jsonb_array_elements_text(intent_row.assessment_names)), ', '),
    intent_row.amount,
    to_char(completion_time, 'YYYY-MM'),
    intent_row.created_by,
    intent_row.id,
    intent_row.receipt_number,
    p_method,
    jsonb_build_object(
      'receipt', intent_row.receipt_number,
      'amount', intent_row.amount,
      'method', p_method,
      'assessments', coalesce(intent_row.assessment_names, '[]'::jsonb),
      'date', completion_time,
      'homeowner', household_row.resident_name,
      'household', household_row.unit,
      'status', 'Completed · Simulation'
    )
  )
  returning id into payment_entry_id;

  update public.households
  set balance = balance - intent_row.amount
  where id = intent_row.household_id;

  update public.simulated_payment_intents
  set status = 'completed', method = p_method, completed_at = completion_time
  where id = intent_row.id;

  return payment_entry_id;
end;
$$;

revoke all on function public.complete_simulated_payment(uuid, text) from public, anon, authenticated;
grant execute on function public.complete_simulated_payment(uuid, text) to service_role;
