-- New Biz leads: which section the work would belong to, so an awarded lead becomes a project there
alter table leads add column if not exists kind text check (kind in ('client','documentary','narrative','architecture','venture'));
-- and the project an awarded lead turned into
alter table leads add column if not exists project_id uuid references projects(id) on delete set null;
