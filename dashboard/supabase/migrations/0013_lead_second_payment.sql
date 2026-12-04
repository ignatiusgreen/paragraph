-- New Biz leads: a second expected payment date (half up front, half on delivery)
alter table leads add column if not exists paid_on_2 date;
