-- =====================================================================
-- Local Theater Database: a new version of a show, from a production's
-- edit page
--
--   "+ A different version of Pride and Prejudice" on the Show field
--   makes a new show with the same title and type and the version typed
--   in, ready for the production to move to. Moderators, and people who
--   help run the production's company, only (their edits go live at once).
--   If that version already exists, it is returned instead.
-- Runs after 20261216000000_show_versions.sql.
-- =====================================================================

create or replace function new_show_version(p_production_id uuid, p_version text)
returns table (id uuid, slug text, label text)
language plpgsql security definer set search_path = public as $$
declare
  v_show shows;
  v_org uuid;
  v_version text := nullif(left(regexp_replace(regexp_replace(trim(coalesce(p_version, '')), '\s+', ' ', 'g'), '\s*\mversion$', '', 'i'), 60), '');
  v_id uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if v_version is null then raise exception 'Type the version, like Munsil'; end if;
  select s.* into v_show from productions p join shows s on s.id = p.show_id where p.id = p_production_id;
  if v_show.id is null then raise exception 'That production no longer exists'; end if;
  select organization_id into v_org from productions where productions.id = p_production_id;
  if not (has_role('moderator') or is_company_rep(v_org)) then
    raise exception 'Only moderators and the company''s team can add a version here';
  end if;

  select s.id into v_id from shows s where lower(s.title) = lower(v_show.title) and lower(s.version) = lower(v_version) limit 1;
  if v_id is null then
    insert into shows (slug, title, type, version, created_by)
    values (unique_slug('shows', v_show.title || ' ' || v_version), v_show.title, v_show.type, v_version, auth.uid())
    returning shows.id into v_id;
  end if;
  return query select s.id, s.slug, s.title || ' (' || s.version || ' version)' from shows s where s.id = v_id;
end $$;

revoke execute on function new_show_version(uuid, text) from public, anon;
grant execute on function new_show_version(uuid, text) to authenticated;
