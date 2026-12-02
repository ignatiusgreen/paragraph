-- Files attached to a project. The files themselves live in a per-project Google Drive folder; this is the list.
create table if not exists project_files (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  name text not null,
  drive_file_id text not null unique,
  url text not null,
  mime text,
  size bigint,
  created_at timestamptz not null default now()
);
create index if not exists project_files_project on project_files (project_id);
alter table project_files enable row level security;
drop policy if exists member_all on project_files;
create policy member_all on project_files for all to authenticated using (public.is_member()) with check (public.is_member());
alter table projects add column if not exists files_folder_id text;
