// Which audition roles fit an actor's audition profile.
//
// A role fits when everything it states agrees with the profile:
// - never a young performer role (adults only)
// - the character's gender is one the actor plays, or "Any gender" (an
//   audition that encourages all gender identities doesn't change this:
//   nearly every audition says so, and actors pick the roles they want)
// - its ages overlap the ages the actor plays
// - its voice: a non-singing role fits everyone; a singing role fits an
//   actor with one of its voice types (and never one who doesn't sing)
// A role with no details at all fits nobody: there is nothing to go on.
import { NO_SINGING, type ActingProfile } from "@/lib/acting";
import type { StoredRole } from "@/lib/auditionRoles";

export type MatchProfile = Pick<ActingProfile, "age_min" | "age_max" | "plays" | "voice_types" | "latitude" | "longitude" | "radius_miles">;

const hasDetails = (r: StoredRole) => r.age_min != null || r.age_max != null || !!r.gender || r.voice_types.length > 0;

export function roleFits(r: StoredRole, p: MatchProfile): boolean {
  if (r.young || !hasDetails(r)) return false;

  if (r.gender && r.gender !== "any" && p.plays.length && !(p.plays as string[]).includes(r.gender)) return false;

  if (p.age_min != null && p.age_max != null) {
    const lo = r.age_min ?? 0;
    const hi = r.age_max ?? 999;
    if (hi < p.age_min || lo > p.age_max) return false;
  }

  const singing = r.voice_types.filter((v) => v !== NO_SINGING);
  if (singing.length && p.voice_types.length) {
    if (p.voice_types.includes(NO_SINGING)) return false;
    if (!singing.some((v) => (p.voice_types as string[]).includes(v))) return false;
  }
  return true;
}

// Indexes of the roles that fit
export const fittingRoles = (roles: StoredRole[], p: MatchProfile) => roles.flatMap((r, i) => (roleFits(r, p) ? [i] : []));

// Straight-line miles between two points
export function milesBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(h));
}
