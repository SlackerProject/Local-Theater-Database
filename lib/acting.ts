// Shared words and values for acting profiles (and, later, audition role
// breakdowns), so actors and companies pick from the same lists.

// Roles a member would play. Actors never state their own gender.
export const PLAYS = [
  { value: "woman", label: "Women" },
  { value: "man", label: "Men" },
  { value: "nonbinary", label: "Non-binary roles" },
] as const;
export type Plays = (typeof PLAYS)[number]["value"];

export const VOICE_TYPES = [
  { value: "soprano", label: "Soprano" },
  { value: "mezzo", label: "Mezzo-soprano" },
  { value: "alto", label: "Alto" },
  { value: "tenor", label: "Tenor" },
  { value: "baritone", label: "Baritone" },
  { value: "bass", label: "Bass" },
] as const;
export const NO_SINGING = "none";
export type VoiceType = (typeof VOICE_TYPES)[number]["value"] | typeof NO_SINGING;

export const RADIUS_MILES = [10, 25, 50, 100] as const;

export const AGE_MIN = 16;
export const AGE_MAX = 99;

// Notes from C2 to C7, stored as "F#3" and shown as "F♯3"
const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
export const NOTES: string[] = [];
for (let octave = 2; octave <= 6; octave++) for (const n of NAMES) NOTES.push(`${n}${octave}`);
NOTES.push("C7");
export const noteLabel = (n: string) => n.replace("#", "♯");
export const noteIndex = (n: string) => NOTES.indexOf(n);

export type ActingProfile = {
  age_min: number | null;
  age_max: number | null;
  plays: Plays[];
  voice_types: VoiceType[];
  range_low: string | null;
  range_high: string | null;
  postal_code: string | null;
  latitude: number | null;
  longitude: number | null;
  radius_miles: number;
};

export const EMPTY_PROFILE: ActingProfile = {
  age_min: null,
  age_max: null,
  plays: [],
  voice_types: [],
  range_low: null,
  range_high: null,
  postal_code: null,
  latitude: null,
  longitude: null,
  radius_miles: 25,
};

// Problems a member can fix, in plain words; empty when it's fine to save
export function profileProblems(p: ActingProfile): string[] {
  const out: string[] = [];
  const age = (n: number | null) => n === null || (Number.isInteger(n) && n >= AGE_MIN && n <= AGE_MAX);
  if (!age(p.age_min) || !age(p.age_max)) out.push(`Ages can be from ${AGE_MIN} to ${AGE_MAX}.`);
  else if (p.age_min !== null && p.age_max !== null && p.age_min > p.age_max) out.push("The first age should be the younger one.");
  if (p.voice_types.includes(NO_SINGING) && p.voice_types.length > 1) out.push("Choose voice types or “I don’t sing,” not both.");
  if ((p.range_low && noteIndex(p.range_low) < 0) || (p.range_high && noteIndex(p.range_high) < 0)) out.push("Please pick the range from the lists.");
  else if (p.range_low && p.range_high && noteIndex(p.range_low) > noteIndex(p.range_high)) out.push("The low note should be below the high note.");
  if (p.postal_code && !/^\d{5}$/.test(p.postal_code)) out.push("Please enter a 5-digit ZIP code, like 02134.");
  if (!RADIUS_MILES.includes(p.radius_miles as (typeof RADIUS_MILES)[number])) out.push("Please pick a distance from the list.");
  return out;
}
