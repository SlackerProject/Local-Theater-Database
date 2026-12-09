-- Audition alerts, in the app only (no email):
-- 1. audition_match: auditions were published with a role that fits the
--    member's audition profile, within their distance. Once per production.
-- 2. audition_reminder: the morning before an audition the member saved
--    ("Remind me about auditions").

alter table notifications drop constraint notifications_kind_check;
alter table notifications add constraint notifications_kind_check
  check (kind in ('page_changed', 'cast_announcement', 'company_announcement', 'auditions_announced', 'site_update', 'feedback_reply',
                  'award_nomination', 'award_win', 'audition_match', 'audition_reminder'));

-- Which session a reminder is about (kept if the session is replaced)
alter table notifications add column audition_id uuid references auditions (id) on delete set null;

create unique index notifications_one_audition_match
  on notifications (user_id, production_id) where kind = 'audition_match';
create unique index notifications_one_reminder_per_day
  on notifications (user_id, production_id, ((created_at at time zone 'America/New_York')::date)) where kind = 'audition_reminder';

-- The same rules as lib/matching.ts roleFits
create or replace function role_fits(r audition_roles, a acting_profiles, p_all_genders boolean)
returns boolean language sql immutable set search_path = public as $$
  select not r.young
    -- a role with no details fits nobody
    and (r.age_min is not null or r.age_max is not null or r.gender is not null or cardinality(r.voice_types) > 0)
    and (r.gender is null or r.gender = 'any' or p_all_genders or cardinality(a.plays) = 0 or r.gender = any (a.plays))
    and (a.age_min is null or a.age_max is null
         or (coalesce(r.age_max, 999) >= a.age_min and coalesce(r.age_min, 0) <= a.age_max))
    and (cardinality(array_remove(r.voice_types, 'none')) = 0
         or cardinality(a.voice_types) = 0
         or (not ('none' = any (a.voice_types)) and array_remove(r.voice_types, 'none') && a.voice_types))
$$;

-- Straight-line miles
create or replace function miles_between(lat1 float8, lng1 float8, lat2 float8, lng2 float8)
returns float8 language sql immutable as $$
  select 3958.8 * 2 * asin(sqrt(
    sin(radians(lat2 - lat1) / 2) ^ 2 + cos(radians(lat1)) * cos(radians(lat2)) * sin(radians(lng2 - lng1) / 2) ^ 2))
$$;

-- Where a production's auditions are: the next session's venue, else the
-- production's venue, else the company's home
create or replace function audition_point(p_production uuid, out lat float8, out lng float8)
language sql stable set search_path = public as $$
  select x.latitude, x.longitude from (
    select 1 o, v.latitude, v.longitude, a.starts_at
    from auditions a join locations v on v.id = a.location_id
    where a.production_id = p_production and a.starts_at > now()
    union all
    select 2, l.latitude, l.longitude, null from productions p join locations l on l.id = p.location_id where p.id = p_production
    union all
    select 3, h.latitude, h.longitude, null
    from productions p join organizations o on o.id = p.organization_id join locations h on h.id = o.home_location_id
    where p.id = p_production
  ) x
  where x.latitude is not null and x.longitude is not null
  order by x.o, x.starts_at nulls last
  limit 1
$$;

-- Tell members whose profile fits a role (adults, within their distance),
-- unless they posted it or already saved these auditions
create or replace function notify_audition_matches(p_production uuid, p_except uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_lat float8;
  v_lng float8;
  v_all boolean;
begin
  if not exists (select 1 from auditions where production_id = p_production and starts_at > now()) then return; end if;
  if exists (select 1 from productions where id = p_production and is_hidden) then return; end if;
  select lat, lng into v_lat, v_lng from audition_point(p_production);
  if v_lat is null then return; end if;
  select audition_all_genders into v_all from productions where id = p_production;

  insert into notifications (user_id, kind, production_id)
  select a.user_id, 'audition_match', p_production
  from acting_profiles a
  where a.latitude is not null and a.longitude is not null
    and a.user_id is distinct from p_except
    and miles_between(a.latitude, a.longitude, v_lat, v_lng) <= a.radius_miles
    and exists (select 1 from audition_roles r where r.production_id = p_production and role_fits(r, a, v_all))
    and not exists (select 1 from audition_follows f where f.user_id = a.user_id and f.production_id = p_production)
  on conflict do nothing;
end $$;

-- Publishing audition details: matching actors first, then followers (who
-- don't also get the plain notice when they just got the matching one).
-- Never the member who posted them.
create or replace function apply_auditions(p_proposal_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_prop edit_proposals;
begin
  select * into v_prop from edit_proposals where id = p_proposal_id;
  perform set_audition_details(v_prop.entity_id, v_prop.changes, v_prop.proposed_by);
  perform notify_audition_matches(v_prop.entity_id, v_prop.proposed_by);

  if jsonb_array_length(coalesce(v_prop.changes -> 'sessions', '[]')) > 0 then
    insert into notifications (user_id, kind, production_id)
    select distinct u, 'auditions_announced', v_prop.entity_id
    from (
      select user_id u from audition_follows where production_id = v_prop.entity_id
      union
      select f.user_id from follows f join productions p on p.organization_id = f.organization_id
      where p.id = v_prop.entity_id
    ) x
    where x.u is distinct from v_prop.proposed_by
      and not exists (
      select 1 from notifications n
      where n.user_id = x.u and n.production_id = v_prop.entity_id and n.kind = 'audition_match' and n.created_at = now())
    on conflict do nothing;
  end if;
end $$;

-- Each morning: saved auditions happening tomorrow (Eastern time), one
-- reminder per production per day, about its first session tomorrow
create or replace function send_audition_reminders() returns void
language sql security definer set search_path = public as $$
  insert into notifications (user_id, kind, production_id, audition_id)
  select distinct on (f.user_id, a.production_id) f.user_id, 'audition_reminder', a.production_id, a.id
  from audition_follows f
  join auditions a on a.production_id = f.production_id
  join productions p on p.id = a.production_id and not p.is_hidden
  where (a.starts_at at time zone 'America/New_York')::date = (now() at time zone 'America/New_York')::date + 1
  order by f.user_id, a.production_id, a.starts_at
  on conflict do nothing
$$;
revoke execute on function send_audition_reminders() from public, anon, authenticated;
revoke execute on function notify_audition_matches(uuid, uuid) from public, anon, authenticated;

-- 9 AM Eastern in winter (10 AM in summer)
select cron.schedule('audition-reminders', '0 14 * * *', 'select public.send_audition_reminders()');
