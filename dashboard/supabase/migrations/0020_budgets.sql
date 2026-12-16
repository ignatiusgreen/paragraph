-- Production budgets (prodbudg.paragraphfilms.com). Each budget is one JSON document:
-- project info, schedule, globals, accounts and lines, fees and finance plan.
create table if not exists budgets (
  id uuid primary key default gen_random_uuid(),
  title text not null default 'Untitled budget',
  doc jsonb not null,
  grand_total numeric not null default 0,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by text
);

-- Saved versions ("v.5 SUBMITTED"), so a submitted budget can be kept and restored.
create table if not exists budget_versions (
  id uuid primary key default gen_random_uuid(),
  budget_id uuid not null references budgets(id) on delete cascade,
  label text not null,
  doc jsonb not null,
  grand_total numeric not null default 0,
  created_at timestamptz not null default now(),
  created_by text
);
create index if not exists budget_versions_budget on budget_versions(budget_id, created_at desc);

alter table budgets enable row level security;
alter table budget_versions enable row level security;
drop policy if exists member_all on budgets;
create policy member_all on budgets for all to authenticated using (public.is_member()) with check (public.is_member());
drop policy if exists member_all on budget_versions;
create policy member_all on budget_versions for all to authenticated using (public.is_member()) with check (public.is_member());
