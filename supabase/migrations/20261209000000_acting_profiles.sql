-- Acting profiles: what a member can be cast as, so the site can show them
-- auditions with roles that fit. Private: only the member can read or
-- change their own row. (Later steps count matching actors for companies
-- through functions that return numbers only, never who.)
--
-- Actors never state their own gender, only the roles they'd play; and
-- never a birth date, only the ages they can play.
create table acting_profiles (
  user_id       uuid primary key references profiles (id) on delete cascade,
  age_min       smallint check (age_min between 16 and 99),
  age_max       smallint check (age_max between 16 and 99),
  -- Roles they'd play: any of woman, man, nonbinary
  plays         text[] not null default '{}'
                check (plays <@ array['woman', 'man', 'nonbinary']::text[]),
  -- Voice types; 'none' means "I don't sing" and stands alone
  voice_types   text[] not null default '{}'
                check (voice_types <@ array['soprano', 'mezzo', 'alto', 'tenor', 'baritone', 'bass', 'none']::text[])
                check (not ('none' = any (voice_types)) or cardinality(voice_types) = 1),
  -- Optional range in scientific pitch notation, e.g. G3 to C5
  range_low     text check (range_low ~ '^[A-G]#?[1-7]$'),
  range_high    text check (range_high ~ '^[A-G]#?[1-7]$'),
  postal_code   text check (postal_code ~ '^\d{5}$'),
  -- The ZIP code's approximate spot (rounded to about a kilometer)
  latitude      double precision check (latitude between -90 and 90),
  longitude     double precision check (longitude between -180 and 180),
  radius_miles  smallint not null default 25 check (radius_miles in (10, 25, 50, 100)),
  updated_at    timestamptz not null default now(),
  check (age_min is null or age_max is null or age_min <= age_max),
  check ((latitude is null) = (longitude is null))
);

alter table acting_profiles enable row level security;
create policy "own acting profile" on acting_profiles for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function touch_acting_profile() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger acting_profiles_touch before update on acting_profiles
  for each row execute function touch_acting_profile();
