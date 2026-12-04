-- The site now sends audition links; the old one-link version goes.
drop function if exists submit_auditions(uuid, jsonb, text, text, text);

-- Tickets links sent with new productions were dropped when a moderator
-- approved them (the review screen left them out; fixed). Put back the link
-- each submitter sent, only where the production still has none.
update productions p
   set ticket_url = left(trim(ep.changes -> 'production' ->> 'ticket_url'), 500)
  from edit_proposals ep
 where ep.entity_table = 'production_submission' and ep.status = 'approved' and ep.entity_id = p.id
   and p.ticket_url is null
   and coalesce(ep.changes -> 'production' ->> 'ticket_url', '') ~* '^https?://\S+\.\S+';
