-- Branded now runs through three phases (Creative Development, Production, Post Production) with new stages.
-- Move Branded projects off the old stages onto the matching phase's kickoff (finishing → color). Applied to production 2026-12-16.
update projects set stage = case stage
  when 'in_production' then 'pr_kickoff'
  when 'post_production' then 'post_kickoff'
  when 'finishing' then 'color'
  else stage end
where kind = 'client' and stage in ('in_production', 'post_production', 'finishing');
