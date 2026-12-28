-- =====================================================================
-- "Someone you follow was just cast" only for shows still ahead
--
-- Filling in an old credit used to tell the person's followers they were
-- "just cast". Now cast (and crew) announcements are kept only when the
-- production is upcoming or still running.
--
-- One check on the notifications table covers every way a credit is added
-- (a new submission, an edit, a bulk upload). It runs when the approval
-- finishes, because an edit saves its new credits before its new dates.
-- =====================================================================

-- Still ahead: it closes today or later, or has a performance to come.
-- With no dates at all, only a later year counts (as on company pages).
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
               and p.year > extract(year from d.today))));
$$;

create or replace function drop_past_cast_announcement() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not production_is_upcoming(new.production_id) then
    delete from notifications where id = new.id;
  end if;
  return null;
end $$;

drop trigger if exists notifications_cast_upcoming_only on notifications;
create constraint trigger notifications_cast_upcoming_only
  after insert on notifications
  deferrable initially deferred
  for each row when (new.kind = 'cast_announcement')
  execute function drop_past_cast_announcement();

revoke execute on function production_is_upcoming(uuid), drop_past_cast_announcement() from public, anon, authenticated;
