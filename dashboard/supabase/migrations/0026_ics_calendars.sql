-- Extra calendars read from iCal links (e.g. a second work account). Their events carry ext_id and are never pushed to Google.
alter table events add column if not exists ext_id text;
create unique index if not exists events_ext_id on events (ext_id);
