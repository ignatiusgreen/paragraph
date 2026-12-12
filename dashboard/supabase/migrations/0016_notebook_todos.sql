-- To-dos can be filed under the Notebook list (top-level creative ideas to research)
alter table todos drop constraint if exists todos_category_check;
alter table todos add constraint todos_category_check check (category in ('personal','operations','newbiz','notebook'));
