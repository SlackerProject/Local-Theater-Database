// Shows with more than one stage version (Pride and Prejudice by Hamill or
// by Munsil) are told apart by shows.version, shown as "Hamill version".

// What someone typed, tidied: "Hamill version" and "Hamill" are the same
export function cleanVersion(raw: string | null | undefined): string {
  return (raw ?? "").trim().replace(/\s+/g, " ").replace(/\s*\bversion$/i, "").trim();
}

// "Hamill version", or "" when the show has none
export function versionLabel(version: string | null | undefined): string {
  const v = cleanVersion(version);
  return v ? `${v} version` : "";
}

// The title with its version, for plain text: "Pride and Prejudice (Hamill version)"
export function titleWithVersion(title: string, version: string | null | undefined): string {
  const v = versionLabel(version);
  return v ? `${title} (${v})` : title;
}

// A picked show from a search, with its version: lookup() puts
// "Hamill version" in the details
export function matchWithVersion(m: { label: string; detail?: string | null }): string {
  const v = m.detail?.split(" · ").find((d) => d.endsWith(" version"));
  return v ? `${m.label} (${v})` : m.label;
}

// A search result's details split into its version ("Hamill version", shown
// beside the title) and the rest
export function splitVersion(detail: string | null | undefined): { version: string; rest: string } {
  const parts = (detail ?? "").split(" · ").filter(Boolean);
  const version = parts.find((d) => d.endsWith(" version")) ?? "";
  return { version, rest: parts.filter((d) => d !== version).join(" · ") };
}
