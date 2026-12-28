-- Three small tidy-ups:
--   * Change history: moderators read all of it; members read only the
--     changes they were notified about.
--   * Changes by Trusted Editors go through the site's own functions, as the
--     site already does, so the tables themselves are written by moderators.
--   * Visits from search engines and other crawlers aren't counted.

-- ---------------------------------------------------------------------
-- Change history
-- ---------------------------------------------------------------------
drop policy "revisions readable by all" on revisions;
create policy "moderators read revisions" on revisions
  for select using (has_role('moderator'));
create policy "members read changes they were told about" on revisions
  for select to authenticated
  using (exists (select 1 from notifications n where n.revision_id = revisions.id and n.user_id = auth.uid()));
create index if not exists notifications_revision_id_idx on notifications (revision_id) where revision_id is not null;

-- ---------------------------------------------------------------------
-- Young performers: a role's history doesn't point at a person either
-- ---------------------------------------------------------------------
create or replace function forget_credit_people(p_credit_ids uuid[]) returns void
language sql security definer set search_path = public as $$
  update revisions set before = before - 'person_id', after = after - 'person_id'
   where entity_table = 'credits' and entity_id = any(p_credit_ids);
$$;
revoke execute on function forget_credit_people(uuid[]) from public, anon, authenticated;

-- As before, and the roles' history forgets who it was
create or replace function convert_to_young_performer(p_credit_ids uuid[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_people uuid[];
  v_person uuid;
  v_name text;
  v_quoted text;
  v_keys text[] := '{}';
  v_removed int := 0;
begin
  if not has_role('moderator') then raise exception 'Only moderators can do this'; end if;
  if coalesce(array_length(p_credit_ids, 1), 0) = 0 then raise exception 'Choose a credit'; end if;
  if exists (select 1 from credits where id = any(p_credit_ids) and (kind <> 'cast' or person_id is null)) then
    raise exception 'Only named cast credits can be converted';
  end if;
  select array_agg(distinct person_id) into v_people from credits where id = any(p_credit_ids);
  if v_people is null then raise exception 'Credit not found'; end if;

  -- Awards for these roles stay with the role
  update award_entries set person_id = null where credit_id = any(p_credit_ids);
  update credits set person_id = null, is_young_performer = true where id = any(p_credit_ids);
  perform forget_credit_people(p_credit_ids);

  foreach v_person in array v_people loop
    continue when exists (select 1 from credits where person_id = v_person)
               or exists (select 1 from people where id = v_person and verified_owner_id is not null);
    select display_name into v_name from people where id = v_person;
    v_quoted := to_jsonb(v_name)::text;
    select v_keys || coalesce(array_agg(k) filter (where k is not null), '{}') into v_keys
      from media m, unnest(array[m.storage_key, m.thumb_key]) k
     where m.person_id = v_person;
    delete from page_views where entity_table = 'people' and entity_id = v_person;
    delete from hotlist_snapshots where entity_table = 'people' and entity_id = v_person;
    -- Photos, follows, claims and notifications go with the person
    delete from people where id = v_person;
    delete from revisions where entity_table = 'people' and entity_id = v_person;
    -- No trace of the name in stored submissions and corrections
    update edit_proposals set changes = replace(changes::text, v_quoted, '"(young performer)"')::jsonb
     where strpos(changes::text, v_quoted) > 0;
    update edit_proposals set approved_changes = replace(approved_changes::text, v_quoted, '"(young performer)"')::jsonb
     where strpos(approved_changes::text, v_quoted) > 0;
    update edit_proposals set left_out = replace(left_out::text, v_quoted, '"(young performer)"')::jsonb
     where strpos(left_out::text, v_quoted) > 0;
    v_removed := v_removed + 1;
  end loop;

  insert into deletions (entity_table, entity_id, label, snapshot, deleted_by)
  values ('credits', p_credit_ids[1], 'Converted to young performer',
          jsonb_build_object('credits', to_jsonb(p_credit_ids), 'people_removed', v_removed), auth.uid());
  return jsonb_build_object('people_removed', v_removed, 'storage_keys', to_jsonb(v_keys));
end $$;

-- Roles already converted
select forget_credit_people(array(select id from credits where is_young_performer));

-- ---------------------------------------------------------------------
-- Direct writes are for moderators
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['credits', 'locations', 'organization_locations', 'organizations', 'people',
                           'performances', 'productions', 'show_characters', 'shows'] loop
    execute format('drop policy %I on %I', t || ' writable by trusted', t);
    execute format('create policy %I on %I for all using (has_role(''moderator'')) with check (has_role(''moderator''))',
                   t || ' writable by moderators', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Visits: crawlers say so in their browser name ("compatible; Googlebot/2.1")
-- ---------------------------------------------------------------------
create or replace function record_view(p_table text, p_id uuid, p_visitor_hash text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_table not in ('people', 'productions', 'shows') or coalesce(p_visitor_hash, '') !~ '^[0-9a-f]{64}$' then
    return;
  end if;
  if coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'user-agent', '')
       ~* '(compatible;|bot[/;)]|crawler|spider|webindexer|externalagent|externalhit|googleother|headless)' then
    return;
  end if;
  insert into page_views (entity_table, entity_id, visitor_hash)
  values (p_table, p_id, p_visitor_hash)
  on conflict do nothing;
end $$;
