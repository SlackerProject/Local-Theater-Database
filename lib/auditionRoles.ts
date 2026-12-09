// Role breakdowns for auditions: the roles a production is casting. Shared
// by the audition form (production page and Add a production), the
// production page's Roles list and the moderation queue. The database
// checks them again (clean_audition_roles).

import { NO_SINGING, VOICE_TYPES, noteIndex, noteLabel, type VoiceType } from "@/lib/acting";

// Who the character is (one choice). Matches the acting profile's
// "Roles you'd play", plus Any gender.
export const ROLE_GENDERS = [
  { value: "woman", label: "Woman" },
  { value: "man", label: "Man" },
  { value: "nonbinary", label: "Non-binary" },
  { value: "any", label: "Any gender" },
] as const;
export type RoleGender = (typeof ROLE_GENDERS)[number]["value"];

// One-tap ages. Adult roles start at 16; young performer roles have their own.
export const ADULT_AGE_PICKS = [
  { label: "Teens", min: 16, max: 19 },
  { label: "20s", min: 20, max: 29 },
  { label: "30s", min: 30, max: 39 },
  { label: "40s", min: 40, max: 49 },
  { label: "50s", min: 50, max: 59 },
  { label: "60s", min: 60, max: 69 },
  { label: "70+", min: 70, max: 99 },
];
export const YOUNG_AGE_PICKS = [
  { label: "6–9", min: 6, max: 9 },
  { label: "10–12", min: 10, max: 12 },
  { label: "13–15", min: 13, max: 15 },
  { label: "16–17", min: 16, max: 17 },
];

// "Any Age": every adult age, or every young performer age
export const ANY_AGE = { adult: { min: 16, max: 99 }, young: { min: 6, max: 17 } };
export const isAnyAge = (young: boolean, min: number | null, max: number | null) => {
  const any = young ? ANY_AGE.young : ANY_AGE.adult;
  return min === any.min && max === any.max;
};

export const MAX_ROLES = 80;
export const ABOUT_MAX = 200;

// A role as the form holds it (ages as typed)
export type AuditionRole = {
  name: string;
  young: boolean;
  ageMin: string;
  ageMax: string;
  gender: RoleGender | "";
  voices: VoiceType[];
  rangeLow: string;
  rangeHigh: string;
  about: string;
};

// A role as the database stores and returns it
export type StoredRole = {
  name: string;
  young: boolean;
  age_min: number | null;
  age_max: number | null;
  gender: string | null;
  voice_types: string[];
  range_low: string | null;
  range_high: string | null;
  about: string | null;
};

export const emptyRole = (name = ""): AuditionRole => ({
  name,
  young: false,
  ageMin: "",
  ageMax: "",
  gender: "",
  voices: [],
  rangeLow: "",
  rangeHigh: "",
  about: "",
});

export const fromStored = (r: StoredRole): AuditionRole => ({
  name: r.name,
  young: r.young,
  ageMin: r.age_min?.toString() ?? "",
  ageMax: r.age_max?.toString() ?? "",
  gender: (ROLE_GENDERS.some((g) => g.value === r.gender) ? r.gender : "") as RoleGender | "",
  voices: r.voice_types.filter((v): v is VoiceType => v === NO_SINGING || VOICE_TYPES.some((t) => t.value === v)),
  rangeLow: r.range_low ?? "",
  rangeHigh: r.range_high ?? "",
  about: r.about ?? "",
});

// Complete = enough to match actors: ages, who the character is, and voice
// (or Non-singing) when the show sings. Range and About are extras.
export const isComplete = (r: AuditionRole, sings = true) => !!(r.ageMin && r.ageMax && r.gender && (!sings || r.voices.length));

// Plays have no singing roles, so no voice to ask about
export const showSings = (type: string | null | undefined) => type !== "play";

// A Full Breakdown: at least one role, and every role described (the same
// rule as full_breakdown() in the database)
export const isFullBreakdown = (roles: StoredRole[], sings: boolean) =>
  roles.length > 0 && roles.every((r) => r.age_min != null && r.age_max != null && !!r.gender && (!sings || r.voice_types.length > 0));

const ageText = (min: number | null, max: number | null) =>
  min !== null && max !== null ? (max >= 99 ? `${min}+` : min === max ? `${min}` : `${min}–${max}`) : min !== null ? `${min}+` : max !== null ? `up to ${max}` : "";

// "Man · 30–45 · Tenor, Baritone · C3–A4"
export function roleSummary(r: StoredRole) {
  const gender = ROLE_GENDERS.find((g) => g.value === r.gender)?.label ?? "";
  const voices = r.voice_types.includes(NO_SINGING)
    ? "Non-singing"
    : r.voice_types.map((v) => VOICE_TYPES.find((t) => t.value === v)?.label ?? v).join(", ");
  const range = r.range_low && r.range_high ? `${noteLabel(r.range_low)}–${noteLabel(r.range_high)}` : "";
  const age = isAnyAge(r.young, r.age_min, r.age_max) ? "Any age" : ageText(r.age_min, r.age_max);
  return [gender, age, voices, range].filter(Boolean).join(" · ");
}

const num = (s: string) => (s.trim() === "" ? null : Number(s));

// Checks and tidies the roles. Returns problems (empty = fine) and the
// roles in the shape the database stores.
export function cleanRoles(roles: AuditionRole[]): { problems: string[]; clean: StoredRole[] } {
  const problems: string[] = [];
  if (roles.length > MAX_ROLES) problems.push(`Up to ${MAX_ROLES} roles.`);
  const clean = roles.map((r) => {
    const name = r.name.replace(/\s+/g, " ").trim();
    const label = name || "a role";
    if (!name) problems.push("Give each role a name.");
    else if (name.length > 80) problems.push(`Keep the role name “${name.slice(0, 30)}…” under 80 characters.`);
    const min = num(r.ageMin);
    const max = num(r.ageMax);
    const bad = (n: number | null) => n !== null && (!Number.isInteger(n) || n < 1 || n > 99);
    if (bad(min) || bad(max)) problems.push(`Ages for ${label} can be from 1 to 99.`);
    else if (!r.young && ((min !== null && min < 16) || (max !== null && max < 16)))
      problems.push(`Mark ${label} as a young performer role, or use ages 16 and up.`);
    else if (min !== null && max !== null && min > max) problems.push(`Ages for ${label}: the first age should be the younger one.`);
    const noSinging = r.voices.includes(NO_SINGING);
    const low = noSinging ? null : r.rangeLow || null;
    const high = noSinging ? null : r.rangeHigh || null;
    if (low && high && noteIndex(low) > noteIndex(high)) problems.push(`Range for ${label}: the low note should be below the high note.`);
    const about = r.about.replace(/\s+/g, " ").trim();
    if (about.length > ABOUT_MAX) problems.push(`Keep the line about ${label} under ${ABOUT_MAX} characters.`);
    return {
      name,
      young: r.young,
      age_min: min,
      age_max: max,
      gender: r.gender || null,
      voice_types: noSinging ? [NO_SINGING] : r.voices,
      range_low: low,
      range_high: high,
      about: about || null,
    };
  });
  return { problems: [...new Set(problems)], clean };
}

const ROLE_COLUMNS = "name, young, age_min, age_max, gender, voice_types, range_low, range_high, about";

type Client = {
  from: (table: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
};

// The starting roles for a show: its character list, each filled in from
// the show's most recent breakdown (by any company), plus that
// breakdown's extra roles such as Ensemble. Works with the browser's or
// the server's Supabase client (both tables are public).
export async function suggestedRoles(supabase: Client, showId: string, exceptProductionId?: string): Promise<AuditionRole[]> {
  const [{ data: chars }, { data: latest }] = await Promise.all([
    supabase.from("show_characters").select("name, sort_order").eq("show_id", showId).order("sort_order").order("name"),
    supabase
      .from("audition_roles")
      .select("production_id, created_at, production:productions!inner(show_id)")
      .eq("production.show_id", showId)
      .neq("production_id", exceptProductionId ?? "00000000-0000-0000-0000-000000000000")
      .order("created_at", { ascending: false })
      .limit(1),
  ]);
  let previous: StoredRole[] = [];
  const last = (latest as { production_id: string }[] | null)?.[0];
  if (last) {
    const { data } = await supabase.from("audition_roles").select(ROLE_COLUMNS).eq("production_id", last.production_id).order("sort_order");
    previous = (data as StoredRole[] | null) ?? [];
  }
  const byName = new Map(previous.map((r) => [r.name.toLowerCase(), r]));
  const names = ((chars as { name: string }[] | null) ?? []).map((c) => c.name);
  const fromChars = names.map((n) => {
    const p = byName.get(n.toLowerCase());
    return p ? { ...fromStored(p), name: n } : emptyRole(n);
  });
  const known = new Set(names.map((n) => n.toLowerCase()));
  const extras = previous.filter((r) => !known.has(r.name.toLowerCase())).map(fromStored);
  return [...fromChars, ...extras];
}

export { ROLE_COLUMNS };
