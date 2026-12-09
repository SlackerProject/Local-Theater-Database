import { cleanRoles, type AuditionRole } from "@/lib/auditionRoles";

// Audition details: sessions, a note, labelled links (Sides, Sign-up…), and
// the roles being cast (role breakdown) with the all-genders line.
// Shared by the production page's audition editor and the Add a
// production form. The database checks them again (clean_audition_links,
// submit_auditions).

export type AuditionSession = { date: string; start: string; end: string; label: string; locationId: string };
export type AuditionLink = { label: string; url: string };
export type AuditionDetails = { sessions: AuditionSession[]; note: string; links: AuditionLink[]; roles: AuditionRole[]; allGenders: boolean };

// Suggestions for a session's name; anything else can be typed
export const SESSION_LABELS = ["Auditions", "Dance audition", "Vocal audition", "Callbacks", "Open call"];
// Suggestions for a link's name
export const LINK_LABELS = ["Sides", "Sign-up", "Audition packet", "Character breakdown", "Audition form", "Music cuts"];

export const MAX_LINKS = 8;
const LINK_RE = /^https?:\/\/\S+\.\S+/i;

export const emptySession = (locationId = ""): AuditionSession => ({ date: "", start: "19:00", end: "", label: "", locationId });
export const emptyAuditionDetails = (): AuditionDetails => ({ sessions: [], note: "", links: [], roles: [], allGenders: false });

// Checks and tidies audition details. Returns problems (empty = fine) and
// the cleaned details in the shape the database stores.
export function cleanAuditionDetails(d: AuditionDetails) {
  const problems: string[] = [];
  const sessions = d.sessions.filter((s) => s.date || s.end || s.label.trim() || s.locationId);
  if (sessions.length > 30) problems.push("Up to 30 audition sessions.");
  if (sessions.some((s) => !s.date)) problems.push("Each audition session needs a date.");
  if (sessions.some((s) => s.start && s.end && s.end <= s.start)) problems.push("An audition session ends before it starts.");
  if (sessions.some((s) => s.label.trim().length > 60)) problems.push("Keep each audition session name under 60 characters.");

  const links = d.links
    .map((l) => ({ label: l.label.replace(/\s+/g, " ").trim(), url: l.url.trim() }))
    .filter((l) => l.label || l.url);
  if (links.length > MAX_LINKS) problems.push(`Up to ${MAX_LINKS} audition links.`);
  for (const l of links) {
    if (!l.label) problems.push("Give each audition link a name, like Sides or Sign-up.");
    else if (l.label.length > 40) problems.push(`Keep the link name “${l.label}” under 40 characters.`);
    if (!LINK_RE.test(l.url)) problems.push(`The link for “${l.label || "an audition link"}” should be a web address starting with https://`);
  }

  const roles = cleanRoles(d.roles ?? []);
  problems.push(...roles.problems);

  const note = d.note.trim().slice(0, 2000);
  return {
    problems: [...new Set(problems)],
    clean: {
      sessions: sessions.map((s) => ({ date: s.date, start: s.start, end: s.end, label: s.label.replace(/\s+/g, " ").trim(), location_id: s.locationId })),
      note,
      links,
      roles: roles.clean,
      all_genders: !!d.allGenders,
    },
    empty: !sessions.length && !note && !links.length && !roles.clean.length,
  };
}
