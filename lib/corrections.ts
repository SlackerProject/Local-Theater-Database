// Corrections (migration 0013): BoardGameGeek-style edit pages for
// productions, people, companies, shows and venues, and the moderators'
// review of them. Shared by the edit form and the review screen.

export type PageKind = "production" | "person" | "company" | "show" | "venue";
export type PageTable = "productions" | "people" | "organizations" | "shows" | "locations";

export const KINDS: Record<PageKind, { table: PageTable; noun: string }> = {
  production: { table: "productions", noun: "production" },
  person: { table: "people", noun: "person" },
  company: { table: "organizations", noun: "company" },
  show: { table: "shows", noun: "show" },
  venue: { table: "locations", noun: "venue" },
};

export const KIND_FOR_TABLE: Record<PageTable, PageKind> = {
  productions: "production",
  people: "person",
  organizations: "company",
  shows: "show",
  locations: "venue",
};

export type FieldInput = "text" | "longtext" | "number" | "date" | "url" | "state" | "town" | "zip" | "street" | "showType" | "show" | "company" | "venue" | "select";

// options: the choices for a "select" field (filled in by the edit page)
export type FieldDef = {
  key: string;
  label: string;
  input: FieldInput;
  hint?: string;
  required?: boolean;
  options?: { value: string; label: string }[];
  maxLength?: number; // a character limit, with a counter on the form
};

const YES_NO = [
  { value: "true", label: "Yes" },
  { value: "false", label: "No" },
];
// Months for a company's season (stored as 1–12)
export const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MONTHS = MONTH_NAMES.map((m, i) => ({ value: String(i + 1), label: m }));
// Mirrors the locations.seating_style check in the database
export const SEATING_STYLES = ["Proscenium", "Thrust", "Black box", "In the round", "Outdoor", "Cabaret"] as const;

// Mirrors correction_fields() in the database
export const FIELDS: Record<PageTable, FieldDef[]> = {
  productions: [
    { key: "show_id", label: "Show", input: "show", required: true },
    { key: "title_override", label: "Billed as", input: "text", hint: "Only if the poster uses a different title from the show’s." },
    { key: "year", label: "Year", input: "number", required: true },
    { key: "organization_id", label: "Company", input: "company", required: true },
    { key: "location_id", label: "Venue", input: "venue" },
    { key: "opening_date", label: "Opening date", input: "date", hint: "The production’s year is the year it opens." },
    { key: "closing_date", label: "Closing date", input: "date" },
    { key: "ticket_url", label: "Tickets link", input: "url" },
    { key: "description", label: "Description", input: "longtext" },
  ],
  people: [
    { key: "display_name", label: "Name", input: "text", required: true, hint: "As it appears in programs." },
    { key: "bio", label: "Bio", input: "longtext" },
  ],
  organizations: [
    { key: "name", label: "Name", input: "text", required: true },
    { key: "short_name", label: "Short name", input: "text", hint: "e.g. initials people use, like WFL." },
    { key: "town", label: "City or town", input: "town", hint: "A Massachusetts city or town, e.g. Walpole. Villages belong to their town (East Walpole is in Walpole)." },
    { key: "state", label: "State", input: "state" },
    { key: "website_url", label: "Website", input: "url" },
    { key: "founded_year", label: "Founded", input: "number" },
    { key: "is_nonprofit", label: "Nonprofit", input: "select", options: YES_NO },
    { key: "description", label: "About", input: "longtext", maxLength: 280 },
    { key: "home_location_id", label: "Primary venue", input: "venue" },
    { key: "season_start_month", label: "Month season starts", input: "select", options: MONTHS },
    { key: "season_end_month", label: "Month season ends", input: "select", options: MONTHS },
    { key: "musicals_per_season", label: "Musicals each season", input: "number" },
    { key: "plays_per_season", label: "Plays each season", input: "number" },
    { key: "other_per_season", label: "Other shows each season", input: "number" },
    { key: "ticket_price", label: "Typical ticket price ($)", input: "number" },
    { key: "ticket_prices", label: "Ticket prices (one per line)", input: "longtext" },
    { key: "pass_price", label: "Season pass price ($)", input: "number" },
    { key: "pass_shows", label: "Shows in the season pass", input: "number" },
    { key: "tickets_url", label: "Tickets link", input: "url" },
    { key: "audition_info_url", label: "General audition details link", input: "url" },
    { key: "facebook_url", label: "Facebook", input: "url" },
    { key: "instagram_url", label: "Instagram", input: "url" },
    { key: "youtube_url", label: "YouTube", input: "url" },
    { key: "membership_url", label: "Membership link", input: "url" },
    { key: "volunteer_url", label: "Volunteer link", input: "url" },
    { key: "newsletter_url", label: "Newsletter link", input: "url" },
    { key: "donate_url", label: "Support us link", input: "url" },
  ],
  shows: [
    { key: "title", label: "Title", input: "text", required: true },
    { key: "version", label: "Version", input: "text", hint: "e.g. Hamill, when a title has more than one version.", maxLength: 60 },
    { key: "subtitle", label: "Subtitle", input: "text", hint: "e.g. The Broadway Musical" },
    { key: "type", label: "Type", input: "showType", required: true },
    { key: "authors", label: "Written by", input: "text", hint: "e.g. Book by …, Music by …, Lyrics by …" },
    { key: "premiere_year", label: "First produced", input: "number" },
    { key: "synopsis", label: "Synopsis", input: "longtext" },
  ],
  locations: [
    { key: "name", label: "Name", input: "text", required: true },
    { key: "stage_name", label: "Stage name", input: "text" },
    { key: "street_address", label: "Street address", input: "street", hint: "Number and street only, e.g. 2 Scout Road. The town goes below." },
    { key: "town", label: "City or town", input: "town", hint: "A Massachusetts city or town, e.g. Walpole. Villages belong to their town (East Walpole is in Walpole)." },
    { key: "state", label: "State", input: "state" },
    { key: "postal_code", label: "ZIP code", input: "zip", hint: "5 digits, e.g. 02081." },
    { key: "seating_capacity", label: "Seats", input: "number" },
    { key: "seating_style", label: "Seating style", input: "select", options: SEATING_STYLES.map((s) => ({ value: s, label: s })) },
    { key: "accessibility", label: "Accessibility", input: "text" },
    { key: "description", label: "About", input: "longtext" },
  ],
};

export type FieldValue = string | number | null;

export type CreditAdd = {
  kind: "cast" | "crew";
  role: string;
  person_id?: string;
  person_label?: string; // for the review screen
  new_name?: string;
  adult_confirmed?: boolean;
  // A new person who shares a name with someone already on the site, confirmed
  // as a different person (otherwise they're linked to the existing page)
  distinct?: boolean;
  // Cast: covers the role rather than playing it
  understudy?: boolean;
  // Cast: a young performer (under 18), listed by role only: no person or name
  young?: boolean;
};
// location_id: a listed venue other than the production's ("" = the
// production's own venue; left out = unchanged)
export type PerformanceEdit = { id?: string; date: string; time: string; label: string; cancelled?: boolean; location_id?: string };

// A show's roles (show_characters), cast or not; shared by its productions
export type RoleChanges = { add?: string[]; rename?: { id: string; name: string }[]; remove?: string[] };

export type Changes = {
  fields?: Record<string, FieldValue>;
  credits?: { add?: CreditAdd[]; remove?: string[]; update?: { id: string; role: string }[] };
  performances?: { add?: PerformanceEdit[]; remove?: string[]; update?: (PerformanceEdit & { id: string })[] };
  roles?: RoleChanges;
};

// Older person suggestions stored {"display_name": ...} at the top level
export function normalizeChanges(raw: unknown): Changes {
  const c = (raw ?? {}) as Record<string, unknown>;
  if ("fields" in c || "credits" in c || "performances" in c || "roles" in c) return c as Changes;
  return { fields: c as Record<string, FieldValue> };
}

export function hasChanges(c: Changes) {
  return (
    Object.keys(c.fields ?? {}).length > 0 ||
    !!c.credits?.add?.length ||
    !!c.credits?.remove?.length ||
    !!c.credits?.update?.length ||
    !!c.performances?.add?.length ||
    !!c.performances?.remove?.length ||
    !!c.performances?.update?.length ||
    !!c.roles?.add?.length ||
    !!c.roles?.rename?.length ||
    !!c.roles?.remove?.length
  );
}

// "2026-10-30T23:30:00Z" -> "Fri, Oct 30, 2026, 7:30 PM" (Massachusetts time)
export function performanceText(date: string, time: string) {
  if (!date) return "";
  const [h, m] = (time || "19:30").split(":").map(Number);
  const day = new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
  const clock = new Date(Date.UTC(2000, 0, 1, h, m)).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC" });
  return `${day}, ${clock}`;
}
