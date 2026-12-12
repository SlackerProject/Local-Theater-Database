-- Company team members publish productions for their own company directly.
--
-- A production sent from Add a Production still lands in edit_proposals
-- first (so it keeps its history and points). publish_submission() then
-- approves it at once when the sender may publish it:
--   * a moderator, or
--   * an active team member (is_company_rep) of the company it's for:
--     a new production for that existing company, or an addition to one
--     of that company's productions.
-- Anything else returns null and waits for a moderator, as before.
--
-- approve_submission() only lets moderators approve. Rather than copy that
-- long function, its opening check is patched to also accept the one
-- submission publish_submission() is publishing (a transaction-local
-- setting only SQL can set). A later migration that redefines
-- approve_submission() must keep that line.

create or replace function submission_publish_ok(b jsonb)
returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and not is_banned() and (
    has_role('moderator')
    or case
      when coalesce(b -> 'production' ->> 'id', '') ~* '^[0-9a-f-]{36}$' then exists (
        select 1 from productions p
        where p.id = (b -> 'production' ->> 'id')::uuid
          and p.organization_id is not null
          and is_company_rep(p.organization_id))
      when coalesce(b -> 'organization' ->> 'id', '') ~* '^[0-9a-f-]{36}$' then
        is_company_rep((b -> 'organization' ->> 'id')::uuid)
      else false
    end)
$$;

create or replace function publish_submission(p_proposal_id uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_prop edit_proposals;
  v_prod uuid;
begin
  select * into v_prop from edit_proposals where id = p_proposal_id;
  if not found
     or v_prop.entity_table <> 'production_submission'
     or v_prop.status <> 'pending'
     or v_prop.proposed_by is distinct from auth.uid()
     or not submission_publish_ok(v_prop.changes) then
    return null;
  end if;

  perform set_config('ltd.publishing', p_proposal_id::text, true);
  v_prod := approve_submission_checked(p_proposal_id, null, null, null);
  perform set_config('ltd.publishing', '', true);
  return v_prod;
end $$;

revoke execute on function submission_publish_ok(jsonb) from public, anon;
revoke execute on function publish_submission(uuid) from public, anon;
grant execute on function submission_publish_ok(jsonb) to authenticated;
grant execute on function publish_submission(uuid) to authenticated;

do $$
declare
  d   text;
  old text := 'if not has_role(''moderator'') then';
begin
  d := pg_get_functiondef('approve_submission(uuid,jsonb,jsonb,text)'::regprocedure);
  if position(old in d) = 0 then
    raise exception 'approve_submission(): moderator check not found';
  end if;
  d := replace(d, old,
    'if not has_role(''moderator'')'
    || ' and current_setting(''ltd.publishing'', true) is distinct from p_proposal_id::text then');
  execute d;
end $$;
