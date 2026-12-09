import { roleSummary, type StoredRole } from "@/lib/auditionRoles";

// A compact list of roles for the moderation queue: "Roles (5)", then
// "Baker: Man · 30–45 · Tenor" per role, and the all-genders line
export function RoleLines({ roles, allGenders }: { roles?: StoredRole[]; allGenders?: boolean }) {
  if (!roles?.length && !allGenders) return null;
  return (
    <div className="flex flex-col gap-0.5 text-[15px]">
      {!!roles?.length && <strong>Roles ({roles.length})</strong>}
      {roles?.map((r, i) => {
        const summary = roleSummary(r);
        return (
          <span key={i}>
            <strong>{r.name}</strong>
            {r.young && " (young performer)"}
            {summary ? `: ${summary}` : <span className="text-muted">: no details</span>}
            {r.about && <span className="text-muted"> · {r.about}</span>}
          </span>
        );
      })}
      {allGenders && <span>Performers of all gender identities are encouraged to audition.</span>}
    </div>
  );
}
