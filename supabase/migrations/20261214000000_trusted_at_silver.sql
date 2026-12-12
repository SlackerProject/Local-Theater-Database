-- Members become trusted editors when they reach Silver (100 points).
--
-- * Points come from point_events; reaching 100 turns a 'member' into
--   'trusted' and sends a 'became_trusted' notification.
-- * Never for a suspended member.
-- * The admin stays in charge: setting someone back to member on the
--   Members page sets auto_trust_blocked, so points never promote them
--   again (choosing Trusted or higher clears it).

alter table profiles add column auto_trust_blocked boolean not null default false;

alter table notifications drop constraint notifications_kind_check;
alter table notifications add constraint notifications_kind_check
  check (kind in ('page_changed', 'cast_announcement', 'company_announcement', 'auditions_announced', 'site_update', 'feedback_reply',
                  'award_nomination', 'award_win', 'audition_match', 'audition_reminder', 'audition_details_missing',
                  'audition_role_changed', 'company_rep_approved', 'company_rep_declined', 'company_rep_invited', 'company_rep_check',
                  'became_trusted'));

create or replace function auto_trust(p_user uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update profiles set role = 'trusted'
   where id = p_user
     and role = 'member'
     and banned_at is null
     and not auto_trust_blocked
     and (select coalesce(sum(amount), 0) from point_events where user_id = p_user) >= 100;
  if not found then return false; end if;
  insert into notifications (user_id, kind) values (p_user, 'became_trusted');
  return true;
end $$;
revoke execute on function auto_trust(uuid) from public, anon, authenticated;

create or replace function point_events_auto_trust() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.amount > 0 then perform auto_trust(new.user_id); end if;
  return null;
end $$;

create trigger point_events_auto_trust after insert on point_events
  for each row execute function point_events_auto_trust();

-- The admin's choice sticks
create or replace function set_member_role(p_user uuid, p_role user_role) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin') then raise exception 'Only the admin can change roles'; end if;
  if p_user = auth.uid() then raise exception 'You can''t change your own role'; end if;
  if p_role = 'admin' then raise exception 'The admin role can''t be given from the site'; end if;
  if exists (select 1 from profiles where id = p_user and role = 'admin') then
    raise exception 'Another admin''s role can''t be changed here';
  end if;
  update profiles set role = p_role, auto_trust_blocked = (p_role = 'member') where id = p_user;
  if not found then raise exception 'Member not found'; end if;
end $$;

-- Members already at Silver
select auto_trust(id) from profiles where role = 'member';
