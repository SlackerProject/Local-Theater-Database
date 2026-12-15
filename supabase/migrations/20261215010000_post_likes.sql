-- Likes on site updates (posts): one per member per update, signed-in
-- members only, never from a suspended account. Everyone sees the count.

create table post_likes (
  post_id     uuid not null references posts (id) on delete cascade,
  user_id     uuid not null references profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index on post_likes (user_id);

alter table post_likes enable row level security;
create policy "likes readable" on post_likes for select using (true);

-- Like or unlike. Returns whether the member now likes it.
create or replace function toggle_post_like(p_post_id uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Please sign in to like updates.'; end if;
  if is_banned() then raise exception 'Your account is suspended.'; end if;
  if not exists (select 1 from posts where id = p_post_id and status = 'published') then
    raise exception 'Update not found';
  end if;
  delete from post_likes where post_id = p_post_id and user_id = auth.uid();
  if found then return false; end if;
  insert into post_likes (post_id, user_id) values (p_post_id, auth.uid());
  return true;
end $$;

revoke execute on function toggle_post_like(uuid) from public, anon;
grant execute on function toggle_post_like(uuid) to authenticated;
