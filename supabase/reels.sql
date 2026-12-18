create table if not exists public.reels (
  id uuid primary key default gen_random_uuid(),
  token text not null unique,
  title text not null,
  client text,
  vimeo_ids text[] not null default '{}',
  allow_download boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.reels enable row level security;
alter table reels add column if not exists nickname text;  -- short name shown in the Reel Builder's sidebar

-- Reel analytics: what happens on a shared /reel/<token> page (views, plays, seconds watched, downloads)
create table if not exists public.reel_events (
  id bigserial primary key,
  reel_id uuid not null references public.reels(id) on delete cascade,
  kind text not null check (kind in ('view','play','watch','download')),
  video_id text,
  visitor text,
  seconds integer,
  country text,
  city text,
  created_at timestamptz not null default now()
);
create index if not exists reel_events_reel on public.reel_events (reel_id, created_at desc);
alter table public.reel_events enable row level security;
