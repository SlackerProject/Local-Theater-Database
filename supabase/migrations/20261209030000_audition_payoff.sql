-- The payoff for companies that post good audition details:
-- 1. audition_stats(): views (last 30 days), saves, and how many nearby
--    actors fit a role. Shown to everyone; any number under 3 comes back
--    empty, so small counts never leave the database.
-- 2. full_breakdown(): every role described (ages, who the character is,
--    and voice unless the show is a play). Lists show these first.
-- 3. audition_details_missing: one reminder, ever, per production, to the
--    member who posted the auditions, a day after they were published.
-- 4. A 5-point Full Breakdown bonus (see the end of this file).

-- Same rule as lib/auditionRoles.ts isComplete
create or replace function role_complete(r audition_roles, p_sings boolean)
returns boolean language sql immutable as $$
  select r.age_min is not null and r.age_max is not null and r.gender is not null
     and (not p_sings or cardinality(r.voice_types) > 0)
$$;

create or replace function full_breakdown(p_production uuid)
returns boolean language sql stable set search_path = public as $$
  select exists (select 1 from audition_roles where production_id = p_production)
     and not exists (
       select 1 from audition_roles r
       join productions p on p.id = r.production_id
       join shows s on s.id = p.show_id
       where r.production_id = p_production and not role_complete(r, s.type <> 'play'))
$$;

create or replace function audition_stats(p_production uuid, out views int, out saves int, out fits int)
language plpgsql stable security definer set search_path = public as $$
declare
  v_lat float8;
  v_lng float8;
  v_all boolean;
begin
  select count(distinct visitor_hash) into views from page_views
   where entity_table = 'productions' and entity_id = p_production and day >= current_date - 30;
  select count(*) into saves from audition_follows where production_id = p_production;
  select lat, lng into v_lat, v_lng from audition_point(p_production);
  select audition_all_genders into v_all from productions where id = p_production;
  if v_lat is null then
    fits := 0;
  else
    select count(*) into fits from acting_profiles a
     where a.latitude is not null and a.longitude is not null
       and miles_between(a.latitude, a.longitude, v_lat, v_lng) <= a.radius_miles
       and exists (select 1 from audition_roles r where r.production_id = p_production and role_fits(r, a, coalesce(v_all, false)));
  end if;
  if views < 3 then views := null; end if;
  if saves < 3 then saves := null; end if;
  if fits < 3 then fits := null; end if;
end $$;
grant execute on function audition_stats(uuid), full_breakdown(uuid) to anon, authenticated;

alter table notifications drop constraint notifications_kind_check;
alter table notifications add constraint notifications_kind_check
  check (kind in ('page_changed', 'cast_announcement', 'company_announcement', 'auditions_announced', 'site_update', 'feedback_reply',
                  'award_nomination', 'award_win', 'audition_match', 'audition_reminder', 'audition_details_missing'));
create unique index notifications_one_details_missing
  on notifications (user_id, production_id) where kind = 'audition_details_missing';

-- Each morning: auditions still ahead, published at least a day ago, whose
-- roles aren't all described. Goes to whoever published the latest details.
create or replace function send_breakdown_reminders() returns void
language sql security definer set search_path = public as $$
  insert into notifications (user_id, kind, production_id)
  select x.proposed_by, 'audition_details_missing', x.entity_id
  from (
    select distinct on (e.entity_id) e.entity_id, e.proposed_by, e.reviewed_at
    from edit_proposals e
    where e.entity_table = 'auditions' and e.status = 'approved'
    order by e.entity_id, e.reviewed_at desc
  ) x
  join productions p on p.id = x.entity_id and not p.is_hidden
  where x.reviewed_at <= now() - interval '1 day'
    and exists (select 1 from auditions a where a.production_id = x.entity_id and a.starts_at > now())
    and not full_breakdown(x.entity_id)
  on conflict do nothing
$$;
revoke execute on function send_breakdown_reminders() from public, anon, authenticated;

-- 10 AM Eastern in winter (11 AM in summer)
select cron.schedule('breakdown-reminders', '0 15 * * *', 'select public.send_breakdown_reminders()');

-- ---------------------------------------------------------------------
-- Contribution points: audition details already earn 2 (edit_approved).
-- Completing a Full Breakdown earns a 5-point bonus, once per production,
-- for the member whose approved details completed it.
-- ---------------------------------------------------------------------
alter table point_events drop constraint point_events_reason_check;
alter table point_events add constraint point_events_reason_check check (reason in (
  'production_approved', 'poster_approved', 'photo_approved', 'correction_approved', 'edit_approved', 'adjustment', 'full_breakdown'));

create or replace function apply_auditions(p_proposal_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_prop edit_proposals;
begin
  select * into v_prop from edit_proposals where id = p_proposal_id;
  perform set_audition_details(v_prop.entity_id, v_prop.changes, v_prop.proposed_by);
  perform notify_audition_matches(v_prop.entity_id, v_prop.proposed_by);

  -- The Full Breakdown bonus, the first time this production has one
  if full_breakdown(v_prop.entity_id) and not exists (
    select 1 from point_events pe join edit_proposals ep on ep.id = pe.ref_id
    where pe.reason = 'full_breakdown' and ep.entity_id = v_prop.entity_id
  ) then
    insert into point_events (user_id, amount, reason, ref_id)
    values (v_prop.proposed_by, 5, 'full_breakdown', v_prop.id) on conflict do nothing;
  end if;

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

-- Productions that already have a Full Breakdown: the bonus goes to whoever
-- published the latest details
insert into point_events (user_id, amount, reason, ref_id, created_at)
select distinct on (e.entity_id) e.proposed_by, 5, 'full_breakdown', e.id, e.reviewed_at
from edit_proposals e
where e.entity_table = 'auditions' and e.status = 'approved' and full_breakdown(e.entity_id)
order by e.entity_id, e.reviewed_at desc
on conflict do nothing;

-- The LTD page's recent contributions: the bonus links to its production
create or replace function recent_contributions_all(p_user uuid, p_limit integer default 10)
returns table(amount numeric, reason text, earned_at timestamptz, kind text, entity_table text, entity_id uuid, media_kind text,
              production_id uuid, person_id uuid, credits integer, draft_title text)
language sql stable security definer set search_path = public as $$
  select pe.amount, pe.reason, pe.created_at,
         case when ep.id is not null then 'proposal' when m.id is not null then 'media' else 'adjustment' end,
         ep.entity_table, ep.entity_id, m.kind::text, m.production_id, m.person_id,
         case when ep.entity_table = 'production_submission'
                   and jsonb_typeof(coalesce(ep.approved_changes, ep.changes) -> 'credits') = 'array'
              then jsonb_array_length(coalesce(ep.approved_changes, ep.changes) -> 'credits') else 0 end,
         coalesce(ep.changes -> 'production' ->> 'display_title', '')
  from point_events pe
  left join edit_proposals ep on ep.id = pe.ref_id and pe.reason in ('production_approved', 'correction_approved', 'edit_approved', 'full_breakdown')
  left join media m on m.id = pe.ref_id and pe.reason in ('poster_approved', 'photo_approved')
  where pe.user_id = p_user
  order by pe.created_at desc
  limit least(p_limit, 50);
$$;
