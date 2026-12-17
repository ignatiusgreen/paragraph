-- A project can link the agency's workback sheet (Google Sheets or Excel in Drive). The dashboard rereads it when it
-- changes and moves the timeline to match; rows it added itself are marked source = 'workback'.
alter table projects add column if not exists workback_url text, add column if not exists workback_modified text,
  add column if not exists workback_checked_at timestamptz, add column if not exists workback_status text;
alter table timeline_items add column if not exists source text;
