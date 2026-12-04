-- New Biz leads: when the project would run, when it would pay, and the odds of landing it
alter table leads add column if not exists project_start date;
alter table leads add column if not exists project_end date;
alter table leads add column if not exists paid_on date;
alter table leads add column if not exists probability int check (probability between 0 and 100);

-- Money still to come from current projects that hasn't been invoiced yet
create table if not exists expected_payments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references projects(id) on delete set null,
  label text not null,
  amount numeric(12,2) not null check (amount >= 0),
  expected_on date not null,
  notes text,
  created_at timestamptz not null default now()
);
create index if not exists expected_payments_date on expected_payments (expected_on);
alter table expected_payments enable row level security;
drop policy if exists member_all on expected_payments;
create policy member_all on expected_payments for all to authenticated using (public.is_member()) with check (public.is_member());
