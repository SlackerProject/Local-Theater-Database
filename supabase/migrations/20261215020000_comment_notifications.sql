-- The admin gets a notification whenever someone comments on an update
-- (not for their own comments). Opening the update clears them; deleting
-- the comment removes its notification.

alter table notifications drop constraint notifications_kind_check;
alter table notifications add constraint notifications_kind_check
  check (kind in ('page_changed', 'cast_announcement', 'company_announcement', 'auditions_announced', 'site_update', 'feedback_reply',
                  'award_nomination', 'award_win', 'audition_match', 'audition_reminder', 'audition_details_missing',
                  'audition_role_changed', 'company_rep_approved', 'company_rep_declined', 'company_rep_invited', 'company_rep_check',
                  'became_trusted', 'update_comment'));
alter table notifications add column comment_id uuid references post_comments (id) on delete cascade;
create index on notifications (comment_id) where comment_id is not null;

create or replace function add_post_comment(p_post_id uuid, p_body text) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_body text := trim(coalesce(p_body, ''));
  v_status text;
  v_id uuid;
begin
  if auth.uid() is null then raise exception 'Please sign in to comment.'; end if;
  if is_banned() then raise exception 'Your account is suspended.'; end if;
  if not exists (select 1 from posts where id = p_post_id and status = 'published' and comments_open) then
    raise exception 'Comments are closed on this update.';
  end if;
  if length(v_body) < 2 then raise exception 'Write a comment first.'; end if;
  if length(v_body) > 2000 then raise exception 'Comments can be up to 2,000 characters.'; end if;
  if (select count(*) from post_comments where author_id = auth.uid() and created_at > now() - interval '1 minute') >= 3 then
    raise exception 'Please wait a minute before commenting again.';
  end if;
  if (select count(*) from post_comments where author_id = auth.uid() and created_at > now() - interval '1 day') >= 20 then
    raise exception 'That’s the most comments for one day. Please come back tomorrow.';
  end if;
  if exists (select 1 from post_comments where author_id = auth.uid() and lower(body) = lower(v_body)
                                              and created_at > now() - interval '1 day') then
    raise exception 'You already posted that comment.';
  end if;

  if has_role('trusted') then
    v_status := 'published';
  elsif v_body ~* '(https?://|www\.|\m[a-z0-9-]+\.(com|net|org|io|co|info|biz|xyz|ru|top|shop|site|online)\M)' then
    v_status := 'held';
  elsif exists (select 1 from post_comments where author_id = auth.uid() and status = 'published') then
    v_status := 'published';
  else
    v_status := 'held';
  end if;

  insert into post_comments (post_id, author_id, body, status) values (p_post_id, auth.uid(), v_body, v_status)
  returning id into v_id;
  -- Tell the admin (never the person commenting)
  insert into notifications (user_id, kind, post_id, comment_id)
  select p.id, 'update_comment', p_post_id, v_id
  from profiles p
  where p.role = 'admin' and p.banned_at is null and p.id <> auth.uid();
  return v_status;
end $$;

-- Reading the post clears its "New update" and new-comment notifications
create or replace function mark_update_read(p_post_id uuid) returns void
language sql security definer set search_path = public as $$
  update notifications set status = 'read'
   where user_id = auth.uid() and post_id = p_post_id and kind in ('site_update', 'update_comment') and status = 'unread';
$$;
