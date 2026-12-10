-- "I Help Run This Company": company representatives. A role that's
-- passed on as boards change: several per company, invite a teammate,
-- step down, and a yearly "still helping run it?" check. Moderators
-- approve requests. Representatives' changes to the company and its
-- productions go live directly.

create table company_reps (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id) on delete cascade,
  user_id uuid not null references profiles (id) on delete cascade,
  role text not null check (role in ('board', 'producer', 'artistic_director', 'staff', 'volunteer', 'other')),
  note text check (length(note) <= 500),
  status text not null default 'pending' check (status in ('pending', 'invited', 'active', 'declined', 'ended')),
  invited_by uuid references profiles (id) on delete set null,
  decided_by uuid references profiles (id) on delete set null,
  decided_at timestamptz,
  confirmed_at timestamptz,
  ended_by uuid references profiles (id) on delete set null,
  ended_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index company_reps_one_open on company_reps (organization_id, user_id)
  where status in ('pending', 'invited', 'active');
create index company_reps_user on company_reps (user_id) where status in ('pending', 'invited', 'active');

-- Is the signed-in member an active representative of this company?
create or replace function is_company_rep(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_org is not null and exists (
    select 1 from company_reps where organization_id = p_org and user_id = auth.uid() and status = 'active') and not is_banned()
$$;

alter table company_reps enable row level security;
create policy "company reps readable" on company_reps for select
  using (user_id = auth.uid() or has_role('moderator') or is_company_rep(organization_id));

-- Notifications about it
alter table notifications add column company_rep_id uuid references company_reps (id) on delete cascade;
alter table notifications drop constraint notifications_kind_check;
alter table notifications add constraint notifications_kind_check
  check (kind in ('page_changed', 'cast_announcement', 'company_announcement', 'auditions_announced', 'site_update', 'feedback_reply',
                  'award_nomination', 'award_win', 'audition_match', 'audition_reminder', 'audition_details_missing',
                  'audition_role_changed', 'company_rep_approved', 'company_rep_declined', 'company_rep_invited', 'company_rep_check'));
create index notifications_company_rep on notifications (company_rep_id) where company_rep_id is not null;

-- Answered or out of date: its notices are done with
create or replace function close_company_rep_notices(p_rep uuid) returns void
language sql security definer set search_path = public as $$
  update notifications set status = 'read' where company_rep_id = p_rep and status = 'unread';
$$;

-- Ask to help run a company
create or replace function request_company_rep(p_org uuid, p_role text, p_note text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if is_banned() then raise exception 'Your account can''t do that right now'; end if;
  if not exists (select 1 from organizations where id = p_org) then raise exception 'That company no longer exists'; end if;
  if exists (select 1 from company_reps where organization_id = p_org and user_id = auth.uid() and status in ('pending', 'invited', 'active')) then
    raise exception 'You already have a request or role for this company';
  end if;
  insert into company_reps (organization_id, user_id, role, note)
  values (p_org, auth.uid(), p_role, nullif(trim(left(p_note, 500)), ''))
  returning id into v_id;
  return v_id;
end $$;

-- Moderators approve or decline (not their own, unless admin)
create or replace function review_company_rep(p_id uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v company_reps;
begin
  if not has_role('moderator') then raise exception 'Only moderators can review requests'; end if;
  select * into v from company_reps where id = p_id for update;
  if not found or v.status <> 'pending' then raise exception 'Request not found or already reviewed'; end if;
  if v.user_id = auth.uid() and not has_role('admin') then
    raise exception 'You can''t approve your own request. Another moderator needs to review it.';
  end if;
  update company_reps
     set status = case when p_approve then 'active' else 'declined' end,
         decided_by = auth.uid(), decided_at = now(), confirmed_at = case when p_approve then now() end
   where id = p_id;
  insert into notifications (user_id, kind, company_rep_id)
  values (v.user_id, case when p_approve then 'company_rep_approved' else 'company_rep_declined' end, p_id);
end $$;

-- A representative (or moderator) invites a teammate; they accept or not
create or replace function invite_company_rep(p_org uuid, p_user uuid, p_role text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not (is_company_rep(p_org) or has_role('moderator')) then raise exception 'Only people who help run this company can invite teammates'; end if;
  if not exists (select 1 from profiles where id = p_user and banned_at is null) then raise exception 'That member can''t be invited'; end if;
  if exists (select 1 from company_reps where organization_id = p_org and user_id = p_user and status in ('pending', 'invited', 'active')) then
    raise exception 'They''re already on the team or invited';
  end if;
  insert into company_reps (organization_id, user_id, role, status, invited_by)
  values (p_org, p_user, p_role, 'invited', auth.uid())
  returning id into v_id;
  insert into notifications (user_id, kind, company_rep_id) values (p_user, 'company_rep_invited', v_id);
  return v_id;
end $$;

create or replace function answer_company_rep_invite(p_id uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v company_reps;
begin
  select * into v from company_reps where id = p_id and user_id = auth.uid() for update;
  if not found or v.status <> 'invited' then raise exception 'That invitation is no longer open'; end if;
  update company_reps
     set status = case when p_accept then 'active' else 'declined' end,
         decided_by = v.invited_by, decided_at = now(), confirmed_at = case when p_accept then now() end
   where id = p_id;
  perform close_company_rep_notices(p_id);
end $$;

-- Step down, cancel a request or invitation, or take someone off the
-- team (another representative, or a moderator)
create or replace function end_company_rep(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v company_reps;
begin
  select * into v from company_reps where id = p_id for update;
  if not found or v.status not in ('pending', 'invited', 'active') then raise exception 'That role has already ended'; end if;
  if not (v.user_id = auth.uid() or is_company_rep(v.organization_id) or has_role('moderator')) then
    raise exception 'You can''t change this team';
  end if;
  update company_reps
     set status = case when v.status = 'active' then 'ended' else 'declined' end,
         ended_by = auth.uid(), ended_at = now()
   where id = p_id;
  perform close_company_rep_notices(p_id);
end $$;

-- "Still helping run it?" Yes
create or replace function confirm_company_rep(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update company_reps set confirmed_at = now() where id = p_id and user_id = auth.uid() and status = 'active';
  if not found then raise exception 'That role has already ended'; end if;
  perform close_company_rep_notices(p_id);
end $$;

-- Once a year after joining or last saying yes
create or replace function send_company_rep_checks() returns void
language sql security definer set search_path = public as $$
  insert into notifications (user_id, kind, company_rep_id)
  select r.user_id, 'company_rep_check', r.id
    from company_reps r
   where r.status = 'active'
     and coalesce(r.confirmed_at, r.decided_at, r.created_at) < now() - interval '1 year'
     and not exists (select 1 from notifications n where n.company_rep_id = r.id and n.kind = 'company_rep_check' and n.status = 'unread');
$$;
select cron.schedule('company-rep-checks', '0 16 * * *', 'select public.send_company_rep_checks()');

revoke execute on function close_company_rep_notices(uuid), send_company_rep_checks() from public, anon, authenticated;
revoke execute on function request_company_rep(uuid, text, text), review_company_rep(uuid, boolean), invite_company_rep(uuid, uuid, text),
  answer_company_rep_invite(uuid, boolean), end_company_rep(uuid), confirm_company_rep(uuid) from public, anon;
grant execute on function request_company_rep(uuid, text, text), review_company_rep(uuid, boolean), invite_company_rep(uuid, uuid, text),
  answer_company_rep_invite(uuid, boolean), end_company_rep(uuid), confirm_company_rep(uuid), is_company_rep(uuid) to authenticated;

-- Representatives publish directly: company and production corrections
CREATE OR REPLACE FUNCTION public.submit_correction(p_table text, p_id uuid, p_changes jsonb, p_note text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  c jsonb := correction_changes(coalesce(p_changes, '{}'));
  k text;
  v jsonb;
  v_exists boolean;
  v_count int;
  v_id uuid;
  v_show uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if p_table not in ('productions', 'people', 'organizations', 'shows', 'locations') then
    raise exception 'That page can''t be corrected here';
  end if;
  execute format('select exists (select 1 from %I where id = $1)', p_table) into v_exists using p_id;
  if not v_exists then raise exception 'That page no longer exists'; end if;

  for k in select jsonb_object_keys(coalesce(c -> 'fields', '{}')) loop
    if not k = any(correction_fields(p_table)) then raise exception 'Unknown field: %', k; end if;
  end loop;
  if p_table = 'people' and (c -> 'fields') ? 'bio' and exists (
    select 1 from people where id = p_id and verified_owner_id is not null and verified_owner_id <> auth.uid()
  ) then
    raise exception 'This person manages their own bio';
  end if;
  if p_table <> 'productions' and (c ? 'credits' or c ? 'performances') then
    raise exception 'Cast, crew and dates belong to productions';
  end if;
  if p_table not in ('productions', 'shows') and c ? 'roles' then
    raise exception 'Roles belong to shows';
  end if;
  for v in select * from jsonb_array_elements(coalesce(c -> 'credits' -> 'add', '[]')) loop
    if v ->> 'kind' not in ('cast', 'crew') or nullif(trim(v ->> 'role'), '') is null then
      raise exception 'Each person added needs a role';
    end if;
    if coalesce((v ->> 'young')::boolean, false) then
      if v ->> 'kind' <> 'cast' or nullif(v ->> 'person_id', '') is not null or nullif(trim(v ->> 'new_name'), '') is not null then
        raise exception 'A young performer is listed by role only, with no name';
      end if;
    elsif nullif(v ->> 'person_id', '') is null then
      if nullif(trim(v ->> 'new_name'), '') is null then raise exception 'Each person added needs a name'; end if;
      if coalesce((v ->> 'adult_confirmed')::boolean, false) is not true then
        raise exception 'Confirm that everyone new is 18 or older';
      end if;
    end if;
  end loop;
  for v in select * from jsonb_array_elements(coalesce(c -> 'performances' -> 'add', '[]') || coalesce(c -> 'performances' -> 'update', '[]')) loop
    if coalesce(v ->> 'date', '') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Each performance needs a date'; end if;
  end loop;

  -- Roles: names of 1 to 100 characters; renamed and removed roles must be this show's
  if c ? 'roles' then
    v_show := case when p_table = 'shows' then p_id else (select show_id from productions where id = p_id) end;
    for v in select * from jsonb_array_elements(coalesce(c -> 'roles' -> 'add', '[]')) loop
      if length(trim(coalesce(v #>> '{}', ''))) not between 1 and 100 then raise exception 'Each role needs a name (up to 100 characters)'; end if;
    end loop;
    for v in select * from jsonb_array_elements(coalesce(c -> 'roles' -> 'rename', '[]')) loop
      if length(trim(coalesce(v ->> 'name', ''))) not between 1 and 100 then raise exception 'Each role needs a name (up to 100 characters)'; end if;
      if not exists (select 1 from show_characters where id::text = v ->> 'id' and show_id = v_show) then
        raise exception 'That role isn''t part of this show';
      end if;
    end loop;
    for v in select * from jsonb_array_elements(coalesce(c -> 'roles' -> 'remove', '[]')) loop
      if not exists (select 1 from show_characters where id::text = v #>> '{}' and show_id = v_show) then
        raise exception 'That role isn''t part of this show';
      end if;
    end loop;
  end if;

  select coalesce((select count(*) from jsonb_object_keys(coalesce(c -> 'fields', '{}'))), 0)
       + coalesce(jsonb_array_length(c -> 'credits' -> 'add'), 0) + coalesce(jsonb_array_length(c -> 'credits' -> 'remove'), 0)
       + coalesce(jsonb_array_length(c -> 'credits' -> 'update'), 0) + coalesce(jsonb_array_length(c -> 'performances' -> 'add'), 0)
       + coalesce(jsonb_array_length(c -> 'performances' -> 'remove'), 0) + coalesce(jsonb_array_length(c -> 'performances' -> 'update'), 0)
       + coalesce(jsonb_array_length(c -> 'roles' -> 'add'), 0) + coalesce(jsonb_array_length(c -> 'roles' -> 'rename'), 0)
       + coalesce(jsonb_array_length(c -> 'roles' -> 'remove'), 0)
    into v_count;
  if v_count = 0 and nullif(trim(p_note), '') is null then raise exception 'Nothing has changed yet'; end if;

  insert into edit_proposals (entity_table, entity_id, changes, note, proposed_by)
  values (p_table, p_id, c, nullif(trim(left(p_note, 2000)), ''), auth.uid())
  returning id into v_id;

  -- Moderators, and the people who help run the company, publish directly
  if v_count > 0 and (
       has_role('moderator')
       or (p_table = 'organizations' and is_company_rep(p_id))
       or (p_table = 'productions' and is_company_rep((select organization_id from productions where id = p_id)))
     ) then
    perform apply_correction(v_id, null);
    update edit_proposals set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now() where id = v_id;
    return 'published';
  end if;
  return 'pending';
end $function$;

-- ... and audition details for their company's productions
CREATE OR REPLACE FUNCTION public.submit_auditions(p_production_id uuid, p_sessions jsonb, p_note text, p_links jsonb, p_comment text DEFAULT NULL::text, p_roles jsonb DEFAULT NULL::jsonb, p_all_genders boolean DEFAULT NULL::boolean)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  s jsonb;
  v_id uuid;
  v_loc uuid;
  v_sessions jsonb := '[]';
  v_links jsonb;
  v_changes jsonb;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if not exists (select 1 from productions where id = p_production_id) then raise exception 'Production not found'; end if;
  if jsonb_typeof(coalesce(p_sessions, '[]')) <> 'array' or jsonb_array_length(coalesce(p_sessions, '[]')) > 30 then
    raise exception 'Up to 30 audition sessions';
  end if;
  for s in select * from jsonb_array_elements(coalesce(p_sessions, '[]')) loop
    if coalesce(s ->> 'date', '') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Each session needs a date'; end if;
    if coalesce(s ->> 'start', '') !~ '^(\d{2}:\d{2})?$' or coalesce(s ->> 'end', '') !~ '^(\d{2}:\d{2})?$' then
      raise exception 'Times look wrong';
    end if;
    if nullif(s ->> 'end', '') is not null and nullif(s ->> 'start', '') is not null and (s ->> 'end') <= (s ->> 'start') then
      raise exception 'An end time is before its start time';
    end if;
    if length(trim(coalesce(s ->> 'label', ''))) > 60 then
      raise exception 'Keep each session label under 60 characters';
    end if;
    v_loc := null;
    if nullif(s ->> 'location_id', '') is not null then
      if (s ->> 'location_id') !~ '^[0-9a-f-]{36}$' then raise exception 'Choose a location from the list'; end if;
      select id into v_loc from locations where id = (s ->> 'location_id')::uuid;
      if v_loc is null then raise exception 'Choose a location from the list'; end if;
    end if;
    v_sessions := v_sessions || jsonb_build_object(
      'date', s ->> 'date', 'start', coalesce(s ->> 'start', ''), 'end', coalesce(s ->> 'end', ''),
      'label', regexp_replace(trim(coalesce(s ->> 'label', '')), '\s+', ' ', 'g'),
      'location_id', coalesce(v_loc::text, ''));
  end loop;
  v_links := clean_audition_links(p_links);

  v_changes := jsonb_build_object('sessions', v_sessions, 'note', left(trim(coalesce(p_note, '')), 2000), 'links', v_links);
  if p_roles is not null then v_changes := v_changes || jsonb_build_object('roles', clean_audition_roles(p_roles)); end if;
  if p_all_genders is not null then v_changes := v_changes || jsonb_build_object('all_genders', p_all_genders); end if;

  insert into edit_proposals (entity_table, entity_id, changes, note, proposed_by)
  values ('auditions', p_production_id, v_changes, nullif(trim(p_comment), ''), auth.uid())
  returning id into v_id;

  if has_role('trusted') or is_company_rep((select organization_id from productions where id = p_production_id)) then
    perform apply_auditions(v_id);
    update edit_proposals set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now() where id = v_id;
    return 'published';
  end if;
  return 'pending';
end $function$;

-- Moderators' waiting count includes team requests
CREATE OR REPLACE FUNCTION public.moderation_pending_count()
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case when not has_role('moderator') then 0 else (
      (select count(*) from edit_proposals where status = 'pending'
         and entity_table in ('production_submission', 'auditions', 'award_entries',
                              'productions', 'people', 'organizations', 'shows', 'locations'))
    + (select count(*) from media where status = 'pending')
    + (select count(*) from person_claims where status = 'pending')
    + (select count(*) from notifications where status = 'disputed')
    + (select count(*) from company_reps where status = 'pending')
  )::int end;
$function$;
