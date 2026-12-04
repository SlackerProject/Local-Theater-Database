-- A new production's audition details come from the version the moderator
-- approved (approved_changes), or the one sent if approved as sent.
create or replace function submission_auditions() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  b jsonb := coalesce(new.approved_changes, new.changes);
begin
  if new.entity_table = 'production_submission' and new.status = 'approved' and old.status is distinct from 'approved'
     and new.entity_id is not null and b ? 'auditions' then
    perform set_audition_details(new.entity_id, b -> 'auditions', new.proposed_by);
  end if;
  return new;
end $$;
