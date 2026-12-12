-- "Fits you" follows only the roles an actor chose in their audition
-- profile. An audition that encourages performers of all gender identities
-- no longer makes every role fit everyone (nearly every audition says so).
-- p_all_genders stays in the signature so callers don't change.
create or replace function role_fits(r audition_roles, a acting_profiles, p_all_genders boolean)
returns boolean language sql immutable set search_path = public as $$
  select not r.young
    -- a role with no details fits nobody
    and (r.age_min is not null or r.age_max is not null or r.gender is not null or cardinality(r.voice_types) > 0)
    and (r.gender is null or r.gender = 'any' or cardinality(a.plays) = 0 or r.gender = any (a.plays))
    and (a.age_min is null or a.age_max is null
         or (coalesce(r.age_max, 999) >= a.age_min and coalesce(r.age_min, 0) <= a.age_max))
    and (cardinality(array_remove(r.voice_types, 'none')) = 0
         or cardinality(a.voice_types) = 0
         or (not ('none' = any (a.voice_types)) and array_remove(r.voice_types, 'none') && a.voice_types))
$$;
