-- Audition details can have several labelled links ("Sides", "Sign-up",
-- "Audition packet"), shown as buttons. They replace the single sign-up
-- link; existing ones become a "Sign-up" link. And audition details can be
-- given when adding a production: they're saved when the submission is
-- approved.

alter table productions
  add column audition_links jsonb not null default '[]' check (jsonb_typeof(audition_links) = 'array');

update productions set audition_links = jsonb_build_array(jsonb_build_object('label', 'Sign-up', 'url', audition_url))
 where nullif(trim(audition_url), '') is not null;

-- Up to 8 links, each a short label and a web address. Returns them tidied.
create or replace function clean_audition_links(p_links jsonb) returns jsonb
language plpgsql immutable set search_path = public as $$
declare
  l jsonb;
  v_label text;
  v_url text;
  v_out jsonb := '[]';
begin
  if p_links is null or jsonb_typeof(p_links) <> 'array' then return '[]'; end if;
  if jsonb_array_length(p_links) > 8 then raise exception 'Up to 8 audition links'; end if;
  for l in select * from jsonb_array_elements(p_links) loop
    v_label := regexp_replace(trim(coalesce(l ->> 'label', '')), '\s+', ' ', 'g');
    v_url := trim(coalesce(l ->> 'url', ''));
    continue when v_label = '' and v_url = '';
    if v_label = '' then raise exception 'Give each audition link a name, like Sides or Sign-up'; end if;
    if length(v_label) > 40 then raise exception 'Keep each link name under 40 characters'; end if;
    if v_url !~* '^https?://\S+\.\S+' or length(v_url) > 500 then
      raise exception 'The link for “%” should be a web address starting with https://', v_label;
    end if;
    v_out := v_out || jsonb_build_object('label', v_label, 'url', v_url);
  end loop;
  return v_out;
end $$;

-- Sessions, details and links for one production (replacing what's there)
create or replace function set_audition_details(p_production uuid, c jsonb, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  s jsonb;
  v_day date;
  v_loc locations;
begin
  delete from auditions where production_id = p_production;
  for s in select * from jsonb_array_elements(coalesce(c -> 'sessions', '[]')) loop
    continue when coalesce(s ->> 'date', '') !~ '^\d{4}-\d{2}-\d{2}$';
    v_day := (s ->> 'date')::date;
    v_loc := null;
    if coalesce(s ->> 'location_id', '') ~ '^[0-9a-f-]{36}$' then
      select * into v_loc from locations where id = (s ->> 'location_id')::uuid;
    end if;
    insert into auditions (production_id, starts_at, ends_at, label, location_id, place, created_by)
    values (p_production,
            (v_day + coalesce(nullif(s ->> 'start', ''), '19:00')::time) at time zone 'America/New_York',
            case when nullif(s ->> 'end', '') is not null
                 then (v_day + (s ->> 'end')::time) at time zone 'America/New_York' end,
            nullif(trim(s ->> 'label'), ''),
            v_loc.id,
            coalesce(v_loc.name, nullif(trim(s ->> 'place'), '')),
            p_user);
  end loop;
  update productions
     set audition_note = nullif(trim(c ->> 'note'), ''),
         -- Older proposals sent one sign-up link
         audition_links = case
           when c ? 'links' then clean_audition_links(c -> 'links')
           when nullif(trim(c ->> 'url'), '') is not null then jsonb_build_array(jsonb_build_object('label', 'Sign-up', 'url', trim(c ->> 'url')))
           else '[]'::jsonb end
   where id = p_production;
end $$;

create or replace function apply_auditions(p_proposal_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_prop edit_proposals;
begin
  select * into v_prop from edit_proposals where id = p_proposal_id;
  perform set_audition_details(v_prop.entity_id, v_prop.changes, v_prop.proposed_by);

  if jsonb_array_length(coalesce(v_prop.changes -> 'sessions', '[]')) > 0 then
    insert into notifications (user_id, kind, production_id)
    select distinct u, 'auditions_announced', v_prop.entity_id
    from (
      select user_id u from audition_follows where production_id = v_prop.entity_id
      union
      select f.user_id from follows f join productions p on p.organization_id = f.organization_id
      where p.id = v_prop.entity_id
    ) x
    on conflict do nothing;
  end if;
end $$;

-- Sending audition details: sessions, details and links
-- The old version (one sign-up link) stays until the site has switched over;
-- a later migration drops it
create or replace function submit_auditions(p_production_id uuid, p_sessions jsonb, p_note text, p_links jsonb, p_comment text default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  s jsonb;
  v_id uuid;
  v_loc uuid;
  v_sessions jsonb := '[]';
  v_links jsonb;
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

  insert into edit_proposals (entity_table, entity_id, changes, note, proposed_by)
  values ('auditions', p_production_id,
          jsonb_build_object('sessions', v_sessions, 'note', left(trim(coalesce(p_note, '')), 2000), 'links', v_links),
          nullif(trim(p_comment), ''), auth.uid())
  returning id into v_id;

  if has_role('trusted') then
    perform apply_auditions(v_id);
    update edit_proposals set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now() where id = v_id;
    return 'published';
  end if;
  return 'pending';
end $$;

revoke execute on function submit_auditions(uuid, jsonb, text, jsonb, text) from public, anon;
grant execute on function submit_auditions(uuid, jsonb, text, jsonb, text) to authenticated;
revoke execute on function set_audition_details(uuid, jsonb, uuid), apply_auditions(uuid) from public, anon, authenticated;

-- A new production's audition details, saved when its submission is approved
create or replace function submission_auditions() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.entity_table = 'production_submission' and new.status = 'approved' and old.status is distinct from 'approved'
     and new.entity_id is not null and new.changes ? 'auditions' then
    perform set_audition_details(new.entity_id, new.changes -> 'auditions', new.proposed_by);
  end if;
  return new;
end $$;

create trigger edit_proposals_submission_auditions after update of status on edit_proposals
  for each row execute function submission_auditions();
