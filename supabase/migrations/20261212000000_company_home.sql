-- Company Home: the numbers for a company's team (and moderators)
create or replace function company_home_stats(
  p_org uuid,
  out page_views integer,      -- the company page and its productions, last 30 days
  out followers integer,
  out want_to_see integer,     -- members saving its upcoming shows
  out tracking integer         -- members tracking its auditions
) returns record
language plpgsql stable security definer set search_path = public as $$
begin
  if not (is_company_rep(p_org) or has_role('moderator')) then
    raise exception 'Only the company''s team can see these numbers';
  end if;
  select count(distinct visitor_hash) into page_views from page_views v
   where v.day >= current_date - 30
     and ((v.entity_table = 'organizations' and v.entity_id = p_org)
       or (v.entity_table = 'productions' and v.entity_id in (select id from productions where organization_id = p_org)));
  select count(*) into followers from follows where organization_id = p_org;
  select count(*) into want_to_see from watch_list w
    join productions p on p.id = w.production_id
   where p.organization_id = p_org and w.status = 'want_to_see'
     and coalesce(p.closing_date, p.opening_date, make_date(p.year, 12, 31)) >= current_date;
  select count(*) into tracking from audition_follows f
    join productions p on p.id = f.production_id
   where p.organization_id = p_org
     and exists (select 1 from auditions a where a.production_id = p.id and a.starts_at >= now() - interval '1 day');
end $$;
revoke execute on function company_home_stats(uuid) from public, anon;
grant execute on function company_home_stats(uuid) to authenticated;
