-- Instagram posting from New Biz: a queue of stories and feed posts published on a weekly cadence.
-- status: inbox (from Dropbox, waiting for approval) · used / skipped (inbox items dealt with) · queued · posting · posted · failed
create table if not exists ig_posts (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'story' check (kind in ('story', 'feed')),
  status text not null default 'queued' check (status in ('inbox', 'used', 'skipped', 'queued', 'posting', 'posted', 'failed')),
  caption text,
  -- Rendered JPEGs ready for Instagram: [{ "url": "...", "w": 1080, "h": 1920 }]
  frames jsonb not null default '[]',
  position double precision not null default 0,
  scheduled_at timestamptz,
  posted_at timestamptz,
  ig_media_ids text[] not null default '{}',
  error text,
  -- Where it came from: upload · link · dropbox (source_ref = the Dropbox path or the link)
  source text not null default 'upload',
  source_ref text,
  created_at timestamptz not null default now()
);
create index if not exists ig_posts_status on ig_posts (status, scheduled_at);
create unique index if not exists ig_posts_dropbox on ig_posts (source_ref) where source = 'dropbox';

alter table ig_posts enable row level security;
drop policy if exists member_all on ig_posts;
create policy member_all on ig_posts for all to authenticated using (public.is_member()) with check (public.is_member());

-- A 15-minute timer: Vercel's free cron only runs daily, so the database calls the posting route.
-- The route checks the x-cron-key header against settings.ig_cron_key.
create extension if not exists pg_cron;
create extension if not exists pg_net;
insert into settings (key, value) values ('ig_cron_key', to_jsonb(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')))
  on conflict (key) do nothing;
select cron.unschedule('instagram-posting') where exists (select 1 from cron.job where jobname = 'instagram-posting');
select cron.schedule('instagram-posting', '*/15 * * * *', $$
  select net.http_get(
    url := 'https://dash.paragraphfilms.com/api/cron/instagram',
    headers := jsonb_build_object('x-cron-key', (select value #>> '{}' from public.settings where key = 'ig_cron_key')),
    timeout_milliseconds := 60000
  );
$$);
