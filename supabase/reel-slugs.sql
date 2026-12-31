-- Short reel links: /reel/<slug> (2026-12-31). Applied to prod.
alter table public.reels add column if not exists slug text;
create unique index if not exists reels_slug_key on public.reels (slug);
