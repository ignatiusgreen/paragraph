-- Budget-only logins: people who can open the production budget portal (prodbudget.paragraphfilms.com) and nothing else.
-- members.role: 'full' (the whole dashboard, as before) or 'budget' (budgets and their versions only).
alter table members add column if not exists role text not null default 'full';
do $$ begin
  alter table members add constraint members_role_check check (role in ('full', 'budget'));
exception when duplicate_object then null; end $$;

-- is_member() keeps guarding every dashboard table, and now means a full member.
create or replace function public.is_member()
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1 from members
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')) and role = 'full'
  );
$$;

-- Anyone on the list, of either kind, may use the budget portal.
create or replace function public.can_budget()
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1 from members
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

drop policy if exists member_all on budgets;
create policy budget_all on budgets for all to authenticated using (can_budget()) with check (can_budget());
drop policy if exists member_all on budget_versions;
create policy budget_all on budget_versions for all to authenticated using (can_budget()) with check (can_budget());

-- Each person can read their own row, so sign-in can tell which kind of login it is.
drop policy if exists member_self on members;
create policy member_self on members for select to authenticated using (lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));
