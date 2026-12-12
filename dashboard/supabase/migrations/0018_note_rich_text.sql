-- Notebook: the formatted version of a note's text (bold, italic, underline, strikethrough, colour).
-- The plain text stays in `body`, for search, the Google Doc and the assistant API.
alter table notes add column if not exists body_html text;
