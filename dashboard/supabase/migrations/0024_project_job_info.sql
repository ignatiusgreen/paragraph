-- The key info panel at the top of a project page: the job as contracted (Creative Dev, Production and Post are often
-- separate projects with their own SOW and job number).
alter table projects add column if not exists job_name text, add column if not exists job_number text,
  add column if not exists start_on date, add column if not exists finish_on date;
