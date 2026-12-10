// "I Help Run This Company": the people who look after a company's page.
// A role passed on as boards change, never ownership.

export const REP_ROLES = [
  { value: "board", label: "Board Member" },
  { value: "producer", label: "Producer" },
  { value: "artistic_director", label: "Artistic Director" },
  { value: "staff", label: "Staff" },
  { value: "volunteer", label: "Volunteer" },
  { value: "other", label: "Other" },
] as const;

export type RepRole = (typeof REP_ROLES)[number]["value"];

export function repRoleLabel(role: string): string {
  return REP_ROLES.find((r) => r.value === role)?.label ?? "Other";
}

export function isRepRole(v: string): v is RepRole {
  return REP_ROLES.some((r) => r.value === v);
}

// Open statuses: someone asked, was invited, or is on the team
export const OPEN_REP_STATUSES = ["pending", "invited", "active"] as const;
