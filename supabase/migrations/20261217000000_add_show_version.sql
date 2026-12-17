-- =====================================================================
-- Local Theater Database: a different version, from a production's edit page
--
--   A production filed under the wrong version of its show (Needham's
--   Pride and Prejudice is Munsil's, not Hamill's) is moved on its edit
--   page: Show -> "+ A different version of Pride and Prejudice". This
--   makes that version's show, with the same title and type, and the
--   production then picks it like any other show.
--
--   * Only for people whose edits go live right away (moderators, and the
--     production's company team), so no empty show is left waiting on a
--     review that may never pass
--   * The show already on the site gets its version too, if it has none
--   * A version that is already on the site is reused, not made twice
-- Runs after 20261216000000_show_versions.sql.
-- =====================================================================

create or replace function add_show_version(p_production_id uuid, p_version text, p_other_version text default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_prod productions%rowtype;
  v_show shows%rowtype;
  v_version text := nullif(left(regexp_replace(regexp_replace(trim(coalesce(p_version, '')), '\s+', ' ', 'g'), '\s*\mversion$', '', 'i'), 60), '');
  v_other text := nullif(left(regexp_replace(regexp_replace(trim(coalesce(p_other_version, '')), '\s+', ' ', 'g'), '\s*\mversion$', '', 'i'), 60), '');
  v_id uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into v_prod from productions where id = p_production_id;
  if not found then raise exception 'That production no longer exists'; end if;
  if not (has_role('moderator') or is_company_rep(v_prod.organization_id)) then
    raise exception 'Only moderators and the company''s team can add a version';
  end if;
  if v_version is null then raise exception 'Say which version this is'; end if;

  select * into v_show from shows where id = v_prod.show_id;
  if lower(coalesce(v_show.version, '')) = lower(v_version) then
    raise exception 'This production is already the % version', v_version;
  end if;

  -- The show already on the site, named too
  if v_show.version is null then
    if v_other is null then raise exception 'Say which version is already on the site'; end if;
    if lower(v_other) = lower(v_version) then raise exception 'The two versions need different names'; end if;
    update shows set version = v_other where id = v_show.id;
  end if;

  select id into v_id from shows
   where lower(title) = lower(v_show.title) and lower(version) = lower(v_version)
   limit 1;
  if v_id is null then
    insert into shows (slug, title, type, version, created_by)
    values (unique_slug('shows', v_show.title || ' ' || v_version || ' version'), v_show.title, v_show.type, v_version, auth.uid())
    returning id into v_id;
  end if;
  return v_id;
end $$;

revoke all on function add_show_version(uuid, text, text) from public, anon;
grant execute on function add_show_version(uuid, text, text) to authenticated;
