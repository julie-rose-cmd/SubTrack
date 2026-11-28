create table if not exists public.simulated_payment_intents (
  id uuid primary key default gen_random_uuid(),
  token uuid not null unique default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  amount numeric(12, 2) not null check (amount > 0),
  assessment_names jsonb not null default '[]'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'completed', 'expired')),
  method text check (method in ('Credit card', 'Debit card')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '15 minutes'),
  completed_at timestamptz
);

create index if not exists simulated_payment_intents_expiry_idx
  on public.simulated_payment_intents (expires_at)
  where status = 'pending';

alter table public.simulated_payment_intents enable row level security;
revoke all on public.simulated_payment_intents from anon, authenticated;
grant all on public.simulated_payment_intents to service_role;
