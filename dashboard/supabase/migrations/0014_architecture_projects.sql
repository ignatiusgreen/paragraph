-- A fourth kind of project: Architecture
alter table projects drop constraint if exists projects_kind_check;
alter table projects add constraint projects_kind_check check (kind in ('client','documentary','narrative','architecture'));
