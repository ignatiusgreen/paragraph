-- Share single budgets with budget-only logins. Full members see every budget, as before.
-- A budget-only login sees only budgets shared with them: view only, or view and edit.
create table if not exists budget_shares (
  budget_id uuid not null references budgets(id) on delete cascade,
  email text not null,
  can_edit boolean not null default false,
  created_at timestamptz not null default now(),
  created_by text,
  primary key (budget_id, email)
);
alter table budget_shares enable row level security;

-- 'full' (a full member), 'edit', 'view', or null (no access). Security definer, so policies don't loop.
create or replace function public.budget_access(bid uuid)
returns text language sql stable security definer set search_path to 'public' as $$
  select case
    when is_member() then 'full'
    else (select case when s.can_edit then 'edit' else 'view' end from budget_shares s
          where s.budget_id = bid and s.email = lower(coalesce(auth.jwt() ->> 'email', '')) limit 1)
  end;
$$;

drop policy if exists share_full on budget_shares;
create policy share_full on budget_shares for all to authenticated using (is_member()) with check (is_member());
drop policy if exists share_self on budget_shares;
create policy share_self on budget_shares for select to authenticated using (email = lower(coalesce(auth.jwt() ->> 'email', '')));

drop policy if exists budget_all on budgets;
drop policy if exists budget_full on budgets;
create policy budget_full on budgets for all to authenticated using (is_member()) with check (is_member());
drop policy if exists budget_shared_read on budgets;
create policy budget_shared_read on budgets for select to authenticated using (budget_access(id) in ('edit', 'view'));
drop policy if exists budget_shared_edit on budgets;
create policy budget_shared_edit on budgets for update to authenticated using (budget_access(id) = 'edit') with check (budget_access(id) = 'edit' and archived = false);

drop policy if exists budget_all on budget_versions;
drop policy if exists version_full on budget_versions;
create policy version_full on budget_versions for all to authenticated using (is_member()) with check (is_member());
drop policy if exists version_shared_read on budget_versions;
create policy version_shared_read on budget_versions for select to authenticated using (budget_access(budget_id) in ('edit', 'view'));
drop policy if exists version_shared_add on budget_versions;
create policy version_shared_add on budget_versions for insert to authenticated with check (budget_access(budget_id) = 'edit');

-- can_budget() is no longer used by any policy.
drop function if exists public.can_budget();
