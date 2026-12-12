-- Comments on site updates (posts).
--
-- * Only signed-in members can comment (sign-up needs a confirmed email
--   and is rate limited); suspended members can't.
-- * Keeping bots out: a member's first comment waits for a moderator's
--   approval; once one is approved, the rest go up right away. Trusted
--   members and up skip the wait. A comment with a web address from
--   anyone below trusted always waits. Limits: 3 a minute, 20 a day, and
--   no posting the same words twice in a day.
-- * Moderators approve, remove and restore comments, and can turn
--   comments off for one update. Members can delete their own.

alter table posts add column comments_open boolean not null default true;

create table post_comments (
  id            uuid primary key default gen_random_uuid(),
  post_id       uuid not null references posts (id) on delete cascade,
  author_id     uuid not null references profiles (id) on delete cascade,
  body          text not null check (length(body) between 2 and 2000),
  status        text not null default 'held' check (status in ('published', 'held', 'removed')),
  created_at    timestamptz not null default now(),
  moderated_by  uuid references profiles (id) on delete set null,
  moderated_at  timestamptz
);
create index on post_comments (post_id, created_at);
create index on post_comments (status, created_at desc);
create index on post_comments (author_id, created_at desc);

alter table post_comments enable row level security;
-- Everyone reads approved comments on published updates; members see
-- their own waiting ones; moderators see everything. Suspending a member
-- hides all their comments.
create policy "comments readable" on post_comments for select using (
  (status = 'published' and exists (select 1 from posts p where p.id = post_id and p.status = 'published')
                        and not exists (select 1 from profiles a where a.id = author_id and a.banned_at is not null))
  or (author_id = auth.uid() and status = 'held')
  or has_role('moderator')
);

-- A member comments. Returns 'published' or 'held'.
create or replace function add_post_comment(p_post_id uuid, p_body text) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_body text := trim(coalesce(p_body, ''));
  v_status text;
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

  insert into post_comments (post_id, author_id, body, status) values (p_post_id, auth.uid(), v_body, v_status);
  return v_status;
end $$;

-- A member deletes their own comment
create or replace function delete_own_post_comment(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from post_comments where id = p_id and author_id = auth.uid();
  if not found then raise exception 'Comment not found'; end if;
end $$;

-- Moderators: approve (or restore) and remove
create or replace function moderate_post_comment(p_id uuid, p_action text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('moderator') then raise exception 'Only moderators can do this'; end if;
  if p_action not in ('approve', 'remove') then raise exception 'Unknown action'; end if;
  update post_comments
     set status = case when p_action = 'approve' then 'published' else 'removed' end,
         moderated_by = auth.uid(), moderated_at = now()
   where id = p_id;
  if not found then raise exception 'Comment not found'; end if;
end $$;

-- Moderators: turn comments on or off for one update
create or replace function set_post_comments_open(p_post_id uuid, p_open boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('moderator') then raise exception 'Only moderators can do this'; end if;
  update posts set comments_open = p_open where id = p_post_id;
  if not found then raise exception 'Update not found'; end if;
end $$;

revoke execute on function add_post_comment(uuid, text), delete_own_post_comment(uuid), moderate_post_comment(uuid, text),
  set_post_comments_open(uuid, boolean) from public, anon;
grant execute on function add_post_comment(uuid, text), delete_own_post_comment(uuid), moderate_post_comment(uuid, text),
  set_post_comments_open(uuid, boolean) to authenticated;
