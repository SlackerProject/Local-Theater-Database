-- "I'm Auditioning": the saved audition (audition_follows) can carry the
-- roles the member is going for, by name (roles are replaced, not edited,
-- when a company updates its breakdown). No new kind of follow.
alter table audition_follows
  add column roles text[] not null default '{}'
  check (cardinality(roles) <= 20);

-- When a company changes or removes a role someone picked: one notice
alter table notifications drop constraint notifications_kind_check;
alter table notifications add constraint notifications_kind_check
  check (kind in ('page_changed', 'cast_announcement', 'company_announcement', 'auditions_announced', 'site_update', 'feedback_reply',
                  'award_nomination', 'award_win', 'audition_match', 'audition_reminder', 'audition_details_missing',
                  'audition_role_changed'));
create unique index notifications_one_unread_role_changed
  on notifications (user_id, production_id) where kind = 'audition_role_changed' and status = 'unread';

-- A role as matching sees it, to tell whether it changed
create or replace function role_shape(r audition_roles) returns jsonb language sql immutable as $$
  select jsonb_build_object('young', r.young, 'min', r.age_min, 'max', r.age_max, 'gender', r.gender, 'voices', to_jsonb(r.voice_types))
$$;

create or replace function apply_auditions(p_proposal_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_prop edit_proposals;
  v_before jsonb;
begin
  select * into v_prop from edit_proposals where id = p_proposal_id;
  select coalesce(jsonb_object_agg(lower(r.name), role_shape(r)), '{}') into v_before
    from audition_roles r where r.production_id = v_prop.entity_id;

  perform set_audition_details(v_prop.entity_id, v_prop.changes, v_prop.proposed_by);
  perform notify_audition_matches(v_prop.entity_id, v_prop.proposed_by);

  -- Members auditioning for a role that was changed or removed
  if v_prop.changes ? 'roles' then
    insert into notifications (user_id, kind, production_id)
    select f.user_id, 'audition_role_changed', v_prop.entity_id
    from audition_follows f
    where f.production_id = v_prop.entity_id
      and f.user_id is distinct from v_prop.proposed_by
      and exists (
        select 1 from unnest(f.roles) picked
        where v_before -> lower(picked) is distinct from (
          select role_shape(r) from audition_roles r
          where r.production_id = v_prop.entity_id and lower(r.name) = lower(picked) limit 1))
    on conflict do nothing;
  end if;

  -- The Full Breakdown bonus, the first time this production has one
  if full_breakdown(v_prop.entity_id) and not exists (
    select 1 from point_events pe join edit_proposals ep on ep.id = pe.ref_id
    where pe.reason = 'full_breakdown' and ep.entity_id = v_prop.entity_id
  ) then
    insert into point_events (user_id, amount, reason, ref_id)
    values (v_prop.proposed_by, 5, 'full_breakdown', v_prop.id) on conflict do nothing;
  end if;

  -- Followers and those auditioning: the plain notice, unless they just got
  -- a more specific one; never the member who posted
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
        where n.user_id = x.u and n.production_id = v_prop.entity_id
          and n.kind in ('audition_match', 'audition_role_changed') and n.created_at = now())
    on conflict do nothing;
  end if;
end $$;
