-- Role breakdowns for auditions: the roles a production is casting, each
-- with the ages, who the character is, voice and a short line about it.
-- They travel with the rest of the audition details (submit_auditions,
-- the Add a production bundle) and are saved by set_audition_details().
-- Young performer roles are listed but never matched to actors.

create table audition_roles (
  id            uuid primary key default gen_random_uuid(),
  production_id uuid not null references productions (id) on delete cascade,
  -- The show's character this role is, matched by name when saved
  character_id  uuid references show_characters (id) on delete set null,
  name          text not null check (length(name) between 1 and 80),
  sort_order    smallint not null default 0,
  young         boolean not null default false,
  age_min       smallint check (age_min between 1 and 99),
  age_max       smallint check (age_max between 1 and 99),
  -- Who the character is: woman, man, nonbinary or any (any gender)
  gender        text check (gender in ('woman', 'man', 'nonbinary', 'any')),
  -- Voice types; 'none' means a non-singing role and stands alone
  voice_types   text[] not null default '{}'
                check (voice_types <@ array['soprano', 'mezzo', 'alto', 'tenor', 'baritone', 'bass', 'none']::text[])
                check (not ('none' = any (voice_types)) or cardinality(voice_types) = 1),
  range_low     text check (range_low ~ '^[A-G]#?[1-7]$'),
  range_high    text check (range_high ~ '^[A-G]#?[1-7]$'),
  about         text check (length(about) <= 200),
  created_at    timestamptz not null default now(),
  check (age_min is null or age_max is null or age_min <= age_max)
);
create index on audition_roles (production_id, sort_order);
create index on audition_roles (character_id);
alter table audition_roles enable row level security;
create policy "audition roles are public" on audition_roles for select using (true);

-- "Performers of all gender identities are encouraged to audition."
alter table productions add column audition_all_genders boolean not null default false;

-- Checks and tidies a list of roles; raises a plain-words error for
-- anything a member must fix. Returns the cleaned list.
create or replace function clean_audition_roles(p_roles jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  r jsonb;
  v_out jsonb := '[]';
  v_name text;
  v_young boolean;
  v_min int;
  v_max int;
  v_gender text;
  v_voices text[];
  v_low text;
  v_high text;
  v_about text;
begin
  if p_roles is null or jsonb_typeof(p_roles) <> 'array' then return '[]'; end if;
  if jsonb_array_length(p_roles) > 80 then raise exception 'Up to 80 roles'; end if;
  for r in select * from jsonb_array_elements(p_roles) loop
    if jsonb_typeof(r) <> 'object' then raise exception 'Roles look wrong'; end if;
    v_name := regexp_replace(trim(coalesce(r ->> 'name', '')), '\s+', ' ', 'g');
    if v_name = '' then raise exception 'Each role needs a name'; end if;
    if length(v_name) > 80 then raise exception 'Keep role names under 80 characters'; end if;
    v_young := coalesce((r ->> 'young')::boolean, false);
    v_min := nullif(r ->> 'age_min', '')::int;
    v_max := nullif(r ->> 'age_max', '')::int;
    if (v_min is not null and v_min not between 1 and 99) or (v_max is not null and v_max not between 1 and 99) then
      raise exception 'Ages for %: from 1 to 99', v_name;
    end if;
    if not v_young and ((v_min is not null and v_min < 16) or (v_max is not null and v_max < 16)) then
      raise exception 'Mark % as a young performer role, or use ages 16 and up', v_name;
    end if;
    if v_min is not null and v_max is not null and v_min > v_max then
      raise exception 'Ages for %: the first age should be the younger one', v_name;
    end if;
    v_gender := nullif(r ->> 'gender', '');
    if v_gender is not null and v_gender not in ('woman', 'man', 'nonbinary', 'any') then
      raise exception 'Choose who % is from the list', v_name;
    end if;
    select coalesce(array_agg(distinct v), '{}') into v_voices
      from jsonb_array_elements_text(case when jsonb_typeof(r -> 'voice_types') = 'array' then r -> 'voice_types' else '[]' end) v;
    if not v_voices <@ array['soprano', 'mezzo', 'alto', 'tenor', 'baritone', 'bass', 'none'] then
      raise exception 'Choose voice types for % from the list', v_name;
    end if;
    if 'none' = any (v_voices) then v_voices := array['none']; end if;
    v_low := nullif(r ->> 'range_low', '');
    v_high := nullif(r ->> 'range_high', '');
    if 'none' = any (v_voices) then v_low := null; v_high := null; end if;
    if (v_low is not null and v_low !~ '^[A-G]#?[1-7]$') or (v_high is not null and v_high !~ '^[A-G]#?[1-7]$') then
      raise exception 'Choose the range for % from the lists', v_name;
    end if;
    v_about := nullif(regexp_replace(trim(coalesce(r ->> 'about', '')), '\s+', ' ', 'g'), '');
    if length(v_about) > 200 then raise exception 'Keep the line about % under 200 characters', v_name; end if;
    v_out := v_out || jsonb_build_object(
      'name', v_name, 'young', v_young, 'age_min', v_min, 'age_max', v_max, 'gender', v_gender,
      'voice_types', to_jsonb(v_voices), 'range_low', v_low, 'range_high', v_high, 'about', v_about);
  end loop;
  return v_out;
end $$;

-- Saving audition details now also saves roles and the all-genders line.
-- Older proposals without roles leave the current roles alone.
create or replace function set_audition_details(p_production uuid, c jsonb, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  s jsonb;
  v_day date;
  v_loc locations;
  v_show uuid;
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
           else '[]'::jsonb end,
         audition_all_genders = case when c ? 'all_genders' then coalesce((c ->> 'all_genders')::boolean, false)
                                     else audition_all_genders end
   where id = p_production;

  if c ? 'roles' then
    select show_id into v_show from productions where id = p_production;
    delete from audition_roles where production_id = p_production;
    insert into audition_roles (production_id, character_id, name, sort_order, young, age_min, age_max, gender,
                                voice_types, range_low, range_high, about)
    select p_production,
           (select sc.id from show_characters sc where sc.show_id = v_show and lower(sc.name) = lower(r ->> 'name')
             order by sc.sort_order limit 1),
           r ->> 'name', (n - 1)::smallint, (r ->> 'young')::boolean,
           (r ->> 'age_min')::smallint, (r ->> 'age_max')::smallint, r ->> 'gender',
           array(select jsonb_array_elements_text(r -> 'voice_types')),
           r ->> 'range_low', r ->> 'range_high', r ->> 'about'
      from jsonb_array_elements(clean_audition_roles(c -> 'roles')) with ordinality as x(r, n);
  end if;
end $$;

-- Sending audition details, now with roles and the all-genders line
drop function submit_auditions(uuid, jsonb, text, jsonb, text);
create function submit_auditions(p_production_id uuid, p_sessions jsonb, p_note text, p_links jsonb,
                                 p_comment text default null, p_roles jsonb default null, p_all_genders boolean default null)
returns text language plpgsql security definer set search_path = public as $$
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

  if has_role('trusted') then
    perform apply_auditions(v_id);
    update edit_proposals set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now() where id = v_id;
    return 'published';
  end if;
  return 'pending';
end $$;

revoke execute on function submit_auditions(uuid, jsonb, text, jsonb, text, jsonb, boolean) from public, anon;
grant execute on function submit_auditions(uuid, jsonb, text, jsonb, text, jsonb, boolean) to authenticated;
revoke execute on function set_audition_details(uuid, jsonb, uuid) from public, anon, authenticated;
