-- =====================================================================
-- Announcements only for shows still ahead: companies too, and undated shows
--
-- "{Company} announced {Show}" now follows the same rule as "just cast":
-- adding a company's past productions no longer alerts its followers.
--
-- A production with no dates counts as ahead through its own year. Before,
-- only a later year counted, so an undated show for this year sent nothing.
-- =====================================================================

-- Still ahead: it closes today or later, or has a performance to come.
-- With no dates at all, this year or a later one counts.
create or replace function production_is_upcoming(p_production uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from productions p
    cross join (select (now() at time zone 'America/New_York')::date as today) d
    where p.id = p_production
      and (coalesce(p.closing_date, p.opening_date) >= d.today
           or exists (select 1 from performances pf
                       where pf.production_id = p.id and not pf.is_cancelled and pf.starts_at >= now())
           or (p.closing_date is null and p.opening_date is null
               and not exists (select 1 from performances pf where pf.production_id = p.id)
               and p.year >= extract(year from d.today))));
$$;

create or replace function drop_past_announcement() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not production_is_upcoming(new.production_id) then
    delete from notifications where id = new.id;
  end if;
  return null;
end $$;

drop trigger if exists notifications_cast_upcoming_only on notifications;
drop trigger if exists notifications_upcoming_only on notifications;
create constraint trigger notifications_upcoming_only
  after insert on notifications
  deferrable initially deferred
  for each row when (new.kind in ('cast_announcement', 'company_announcement'))
  execute function drop_past_announcement();
drop function if exists drop_past_cast_announcement();

revoke execute on function production_is_upcoming(uuid), drop_past_announcement() from public, anon, authenticated;
