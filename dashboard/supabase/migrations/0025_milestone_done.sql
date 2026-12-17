-- Milestones can be marked completed from the timeline (diamond pop-up).
alter table timeline_items add column if not exists done boolean not null default false;
