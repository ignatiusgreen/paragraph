-- Branded now runs through three phases (Creative Development, Production, Post Production) with new stages.
-- Move Branded projects off the old stages onto the nearest new one.
update projects set stage = case stage
  when 'in_production' then 'shooting'
  when 'post_production' then 'rough_cut'
  when 'finishing' then 'color'
  else stage end
where kind = 'client' and stage in ('in_production', 'post_production', 'finishing');
