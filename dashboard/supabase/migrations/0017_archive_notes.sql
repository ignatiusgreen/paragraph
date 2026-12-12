-- Notebook: notes can be archived (kept, but moved to a list at the bottom of the page)
alter table notes add column if not exists archived boolean not null default false;
