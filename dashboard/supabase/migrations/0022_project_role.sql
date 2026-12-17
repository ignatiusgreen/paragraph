-- Branded projects: is Paragraph producing, or is jG only directing? Decides which milestones Production and Post get.
alter table projects add column if not exists our_role text check (our_role in ('producing', 'directing'));
