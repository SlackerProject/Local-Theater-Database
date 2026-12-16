-- =====================================================================
-- Local Theater Database: show versions
--
--   Some titles have more than one stage version: Pride and Prejudice by
--   Kate Hamill or by Jon Jory, The Diary of Anne Frank by Goodrich and
--   Hackett or Wendy Kesselman's. Each is its own show, and shows.version
--   tells them apart ("Hamill", shown as "Hamill version"). Most shows
--   leave it blank.
--
--   * shows.version, editable on the show's edit page
--   * lookup() finds a show by its version too, and lists it with it
--   * a production's show can be changed on its edit page (to move it to
--     the right version); its cast roles move to the new show's roles
--   * Add a Production can give a new show's version, and the version of
--     the show already on the site with the same title, if it has none
-- Runs after 20261215020000_comment_notifications.sql.
-- =====================================================================

alter table shows add column version text check (length(version) between 1 and 60);

-- Mirrors FIELDS in lib/corrections.ts
create or replace function correction_fields(p_table text) returns text[]
language sql immutable as $$
  select case p_table
    when 'productions' then array['show_id', 'year', 'title_override', 'opening_date', 'closing_date', 'description',
                                  'ticket_url', 'organization_id', 'location_id', 'program_id']
    when 'people' then array['display_name', 'bio']
    when 'organizations' then array['name', 'short_name', 'town', 'state', 'website_url', 'founded_year', 'description',
                                    'is_nonprofit', 'home_location_id',
                                    'season_start_month', 'season_end_month', 'musicals_per_season', 'plays_per_season', 'other_per_season',
                                    'ticket_price', 'ticket_prices', 'pass_price', 'pass_shows', 'tickets_url',
                                    'audition_info_url', 'facebook_url', 'instagram_url', 'youtube_url',
                                    'membership_url', 'volunteer_url', 'house_staff_url', 'newsletter_url', 'donate_url']
    when 'shows' then array['title', 'version', 'subtitle', 'type', 'authors', 'premiere_year', 'synopsis']
    when 'locations' then array['name', 'stage_name', 'street_address', 'town', 'state', 'postal_code', 'seating_capacity',
                                'seating_style', 'accessibility', 'description']
  end;
$$;

-- A production moved to another show: its cast and audition roles point at
-- the new show's roles of the same name (added to it when missing)
create or replace function productions_move_roles() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r record;
  v_char uuid;
begin
  for r in
    select distinct sc.id, sc.name
      from show_characters sc
     where sc.show_id = old.show_id
       and (exists (select 1 from credits c where c.production_id = new.id and c.character_id = sc.id)
            or exists (select 1 from audition_roles a where a.production_id = new.id and a.character_id = sc.id))
  loop
    select id into v_char from show_characters where show_id = new.show_id and lower(name) = lower(r.name);
    if v_char is null then
      insert into show_characters (show_id, name, sort_order)
      values (new.show_id, r.name, (select coalesce(max(sort_order), 0) + 1 from show_characters where show_id = new.show_id))
      returning id into v_char;
    end if;
    update credits set character_id = v_char where production_id = new.id and character_id = r.id;
    update audition_roles set character_id = v_char where production_id = new.id and character_id = r.id;
  end loop;
  return new;
end $$;

create trigger productions_move_roles after update of show_id on productions
  for each row when (old.show_id is distinct from new.show_id)
  execute function productions_move_roles();

-- As in 20261015000000_credit_counts.sql, with the version for shows
create or replace function lookup(p_kind text, p_query text, max_results int default 6)
returns table (id uuid, slug text, label text, detail text)
language plpgsql stable set search_path = public as $$
declare
  q text := trim(coalesce(p_query, ''));
  -- Looser than pg_trgm's default 0.6, so typos like "Michal" still find "Michael"
  min_sim constant real := 0.4;
begin
  if length(q) < 2 then
    return;
  end if;

  if p_kind = 'shows' then
    return query
      select s.id, s.slug, s.title,
             concat_ws(' · ', s.version || ' version', s.subtitle, initcap(s.type::text))
      from shows s
      where s.title ilike '%' || q || '%' or word_similarity(q, s.title) >= min_sim
         or s.version ilike '%' || q || '%'
         or (s.title || ' ' || coalesce(s.version, '')) ilike '%' || q || '%'
         or word_similarity(q, s.title || ' ' || coalesce(s.version, '')) >= min_sim
      order by lower(s.title) = lower(q) desc, s.title ilike q || '%' desc,
               word_similarity(q, s.title || ' ' || coalesce(s.version, '')) desc, s.title, s.version nulls first
      limit max_results;

  elsif p_kind = 'organizations' then
    return query
      select o.id, o.slug, o.name, concat_ws(', ', o.town, o.state)
      from organizations o
      where o.name ilike '%' || q || '%' or word_similarity(q, o.name) >= min_sim
         or o.short_name ilike '%' || q || '%'
      order by lower(o.name) = lower(q) desc, o.name ilike q || '%' desc,
               word_similarity(q, o.name) desc, o.name
      limit max_results;

  elsif p_kind = 'locations' then
    return query
      select l.id, l.slug, l.name,
             concat_ws(', ', l.street_address, l.town, l.state)
      from locations l
      where l.name ilike '%' || q || '%' or word_similarity(q, l.name) >= min_sim
      order by lower(l.name) = lower(q) desc, l.name ilike q || '%' desc,
               word_similarity(q, l.name) desc, l.name
      limit max_results;

  elsif p_kind = 'people' then
    return query
      select pe.id, pe.slug, pe.display_name,
             case when cr.n = 0 then 'No credits yet'
                  else cr.n || case when cr.n = 1 then ' credit' else ' credits' end
                       || coalesce(', most recently at ' || cr.org, '')
             end
      from people pe
      cross join lateral (
        -- One per production, however many roles they had in it
        select count(distinct c.production_id)::int as n,
               (select o.name
                  from credits c2
                  join productions p2 on p2.id = c2.production_id
                  join organizations o on o.id = p2.organization_id
                 where c2.person_id = pe.id
                 order by p2.year desc, p2.opening_date desc nulls last
                 limit 1) as org
        from credits c where c.person_id = pe.id
      ) cr
      where not pe.is_hidden
        and (pe.display_name ilike '%' || q || '%' or word_similarity(q, pe.display_name) >= min_sim)
      order by lower(pe.display_name) = lower(q) desc, pe.display_name ilike q || '%' desc,
               word_similarity(q, pe.display_name) desc, pe.display_name
      limit max_results;

  else
    raise exception 'lookup: unknown kind %', p_kind;
  end if;
end $$;

-- As in 20261114000000_ticket_links.sql, plus versions: a new show's
-- (show.new.version) and, for the show with the same title already on the
-- site, show.new.other_id with show.new.other_version (only if it has none)
create or replace function approve_submission_checked(
  p_proposal_id uuid,
  p_bundle      jsonb default null,
  p_left_out    jsonb default null,
  p_note        text  default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v jsonb;
  v_prod uuid;
  v_show uuid;
  v_role text;
  v_version text;
begin
  for v in select * from jsonb_array_elements(coalesce(p_bundle -> 'people', '[]')) loop
    if coalesce((v -> 'new' ->> 'distinct')::boolean, false) then
      perform allow_distinct_person(v -> 'new' ->> 'display_name');
    end if;
  end loop;
  v_prod := approve_submission(p_proposal_id, p_bundle, p_left_out, p_note);

  -- The tickets link, if one came with it (and none is set yet)
  if coalesce(p_bundle -> 'production' ->> 'ticket_url', '') ~* '^https?://[^ ]+$' then
    update productions set ticket_url = left(trim(p_bundle -> 'production' ->> 'ticket_url'), 500)
     where id = v_prod and ticket_url is null;
  end if;

  select show_id into v_show from productions where id = v_prod;

  -- Versions, for a new show
  if p_bundle -> 'show' ? 'new' then
    v_version := nullif(left(regexp_replace(trim(p_bundle -> 'show' -> 'new' ->> 'version'), '\s+', ' ', 'g'), 60), '');
    if v_version is not null then
      update shows set version = v_version where id = v_show and version is null;
    end if;
    v_version := nullif(left(regexp_replace(trim(p_bundle -> 'show' -> 'new' ->> 'other_version'), '\s+', ' ', 'g'), 60), '');
    if v_version is not null and coalesce(p_bundle -> 'show' -> 'new' ->> 'other_id', '') ~ '^[0-9a-f-]{36}$' then
      update shows set version = v_version
       where id = (p_bundle -> 'show' -> 'new' ->> 'other_id')::uuid and id <> v_show and version is null;
    end if;
  end if;

  -- Roles not cast yet join the show's role list
  for v in select * from jsonb_array_elements(case when jsonb_typeof(p_bundle -> 'roles') = 'array' then p_bundle -> 'roles' else '[]' end) loop
    v_role := nullif(left(regexp_replace(trim(v #>> '{}'), '\s+', ' ', 'g'), 100), '');
    continue when v_role is null
      or exists (select 1 from show_characters where show_id = v_show and lower(name) = lower(v_role));
    insert into show_characters (show_id, name, sort_order)
    values (v_show, v_role, (select coalesce(max(sort_order), 0) + 1 from show_characters where show_id = v_show));
  end loop;

  return v_prod;
end $$;
