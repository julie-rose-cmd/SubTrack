create table if not exists public.household_ledger_entries (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  schedule_id uuid references public.assessment_schedules(id) on delete set null,
  entry_type text not null check (entry_type in ('Charge', 'Payment', 'Adjustment')),
  description text not null,
  amount numeric(12, 2) not null check (amount > 0),
  period_key text,
  due_date date,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null
);

create unique index if not exists household_ledger_assessment_period_unique
  on public.household_ledger_entries (schedule_id, household_id, period_key)
  where schedule_id is not null and entry_type = 'Charge';
create index if not exists household_ledger_household_created_idx
  on public.household_ledger_entries (household_id, created_at desc);

alter table public.household_ledger_entries enable row level security;
revoke all on public.household_ledger_entries from anon, authenticated;
grant select on public.household_ledger_entries to authenticated;
grant all on public.household_ledger_entries to service_role;
drop policy if exists "Homeowners can read their own ledger entries" on public.household_ledger_entries;
create policy "Homeowners can read their own ledger entries"
  on public.household_ledger_entries
  for select to authenticated
  using (
    exists (
      select 1 from public.households h
      where h.id = household_ledger_entries.household_id
        and h.user_id = (select auth.uid())
    )
  );

create or replace function public.post_assessment_to_households(p_schedule_id uuid, p_actor_id uuid)
returns table (billing_period_key text, posted_households integer, skipped_households integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  schedule_row public.assessment_schedules%rowtype;
  billing_date date;
  current_period text;
  household_count integer;
  posted_count integer;
begin
  select * into schedule_row
  from public.assessment_schedules
  where id = p_schedule_id and is_active
  for update;
  if not found then raise exception 'This assessment schedule is not active.'; end if;

  billing_date := coalesce(schedule_row.due_date, current_date);
  if billing_date > current_date then raise exception 'This assessment is not due yet.'; end if;

  current_period := case schedule_row.billing_period
    when 'Monthly' then to_char(billing_date, 'YYYY-MM')
    when 'Quarterly' then to_char(billing_date, 'YYYY') || '-Q' || extract(quarter from billing_date)::integer::text
    when 'Annual' then to_char(billing_date, 'YYYY')
    else 'once'
  end;

  select count(*) into household_count from public.households;

  with inserted_entries as (
    insert into public.household_ledger_entries (
      household_id, schedule_id, entry_type, description, amount,
      period_key, due_date, created_by
    )
    select h.id, schedule_row.id, 'Charge', schedule_row.title || ': ' || schedule_row.description,
      schedule_row.amount, current_period, billing_date, p_actor_id
    from public.households h
    on conflict (schedule_id, household_id, period_key)
      where schedule_id is not null and entry_type = 'Charge'
      do nothing
    returning household_id, amount
  ), balance_updates as (
    update public.households h
    set balance = h.balance + inserted.amount
    from (
      select household_id, sum(amount) as amount
      from inserted_entries
      group by household_id
    ) inserted
    where h.id = inserted.household_id
    returning h.id
  )
  select count(*) into posted_count from balance_updates;

  if schedule_row.billing_period = 'One-time' then
    update public.assessment_schedules set is_active = false, updated_at = now() where id = schedule_row.id;
  else
    update public.assessment_schedules
    set due_date = case schedule_row.billing_period
      when 'Monthly' then billing_date + interval '1 month'
      when 'Quarterly' then billing_date + interval '3 months'
      when 'Annual' then billing_date + interval '1 year'
    end,
    updated_at = now()
    where id = schedule_row.id;
  end if;

  return query select current_period, posted_count, greatest(0, household_count - posted_count);
end;
$$;

revoke all on function public.post_assessment_to_households(uuid, uuid) from public, anon, authenticated;
grant execute on function public.post_assessment_to_households(uuid, uuid) to service_role;
