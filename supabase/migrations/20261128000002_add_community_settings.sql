create table if not exists public.community_settings (
  id smallint primary key check (id = 1),
  monthly_association_fee numeric(12, 2) not null default 50 check (monthly_association_fee >= 0),
  updated_at timestamptz not null default now()
);

insert into public.community_settings (id, monthly_association_fee)
values (1, 50)
on conflict (id) do nothing;

alter table public.community_settings enable row level security;

revoke all on public.community_settings from anon, authenticated;
grant select on public.community_settings to authenticated;
grant all on public.community_settings to service_role;

drop policy if exists "Authenticated users can read community settings" on public.community_settings;
create policy "Authenticated users can read community settings"
  on public.community_settings
  for select
  to authenticated
  using (true);
