import { RoleLines } from "@/components/RoleLines";
import type { StoredRole } from "@/lib/auditionRoles";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { hasRole, type CurrentUser } from "@/lib/auth";
import { describeChanges, type Revision } from "@/lib/changes";
import { AuditionButtons, AwardButtons, ClaimButtons, DisputeButtons } from "./ModerationButtons";
import { ContributorTag, pointsFor } from "@/components/badges/ContributorMedal";
import { ReviewButtons } from "@/app/company/[slug]/team/TeamControls";
import { repRoleLabel } from "@/lib/companyReps";

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { timeZone: "America/New_York", dateStyle: "medium", timeStyle: "short" });

// One waiting item: the details on the left, the buttons on the right
// (below on phones), so a moderator can go down the list quickly
const item = "grid gap-2 border-t border-rule py-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-start md:gap-6";
const body = "flex min-w-0 flex-col gap-1 text-[15px]";
const lead = "m-0 text-base";
const quote = "m-0 border-l-2 border-rule pl-3 whitespace-pre-line text-[15px] text-muted";

// A section heading with how many are waiting; the id is the jump link
// from the summary at the top of the queue
export function QueueHeading({ id, title, count }: { id: string; title: string; count: number }) {
  return (
    <h2 id={id} className="heading flex scroll-mt-6 items-baseline gap-2">
      {title} <span className="text-base font-semibold text-muted">{count}</span>
    </h2>
  );
}

// ---------------------------------------------------------------------
// "Is this you?" claims
// ---------------------------------------------------------------------
export async function ClaimsSection({ user }: { user: CurrentUser }) {
  const supabase = await createClient();
  const { data: claims } = await supabase
    .from("person_claims")
    .select(
      `id, user_id, evidence_url, evidence_note, created_at, vouched_by,
       person:people(slug, display_name),
       claimant:profiles!person_claims_user_id_fkey(username, display_name),
       voucher:profiles!person_claims_vouched_by_fkey(display_name)`,
    )
    .eq("status", "pending")
    .order("created_at", { ascending: true });
  const claimPoints = await pointsFor((claims ?? []).map((c) => c.user_id));

  // Moderators' queue hides empty sections; trusted editors only see this one
  if (!claims?.length) return hasRole(user, "moderator") ? null : <p className="m-0 text-muted">No claims waiting for review.</p>;

  return (
    <section className="flex flex-col">
      <QueueHeading id="claims" title="Page Claims" count={claims.length} />
      {claims.map((c) => (
        <article key={c.id} className={item}>
          <div className={body}>
          <p className={lead}>
            <strong>
              {c.claimant?.display_name} (@{c.claimant?.username})
            </strong>{" "}
            <ContributorTag points={claimPoints.get(c.user_id)} /> says they’re{" "}
            {c.person ? (
              <Link href={`/person/${c.person.slug}`} className="font-bold">
                {c.person.display_name}
              </Link>
            ) : (
              "a hidden page"
            )}
            .
          </p>
          <span className="text-sm text-muted">Claimed {when(c.created_at)}</span>
          {c.evidence_url ? (
            <p className="m-0 min-w-0">
              Evidence:{" "}
              <a href={c.evidence_url} target="_blank" rel="noopener noreferrer nofollow" className="break-all font-semibold">
                {c.evidence_url}
              </a>
            </p>
          ) : (
            <p className="m-0 text-muted">No evidence link given.</p>
          )}
          {c.evidence_note && <p className={quote}>{c.evidence_note}</p>}
          {c.vouched_by && <p className="m-0">✓ {c.voucher?.display_name ?? "A trusted editor"} knows this person.</p>}
          </div>
          <ClaimButtons
            id={c.id}
            canVerify={hasRole(user, "moderator")}
            isAdmin={hasRole(user, "admin")}
            ownClaim={c.user_id === user.id}
            canVouch={hasRole(user, "trusted")}
            vouched={!!c.vouched_by}
          />
        </article>
      ))}
    </section>
  );
}

// ---------------------------------------------------------------------
// "I Help Run This Company" requests
// ---------------------------------------------------------------------
export async function RepRequestsSection({ user }: { user: CurrentUser }) {
  const supabase = await createClient();
  const { data: requests } = await supabase
    .from("company_reps")
    .select(
      `id, user_id, role, note, created_at,
       organization:organizations(slug, name),
       member:profiles!company_reps_user_id_fkey(username, display_name)`,
    )
    .eq("status", "pending")
    .order("created_at", { ascending: true });
  if (!requests?.length) return null;
  const points = await pointsFor(requests.map((r) => r.user_id));
  return (
    <section className="flex flex-col">
      <QueueHeading id="company-team" title="Company Team Requests" count={requests.length} />
      {requests.map((r) => (
        <article key={r.id} className={item}>
          <div className={body}>
            <p className={lead}>
              <strong>
                {r.member?.display_name} (@{r.member?.username})
              </strong>{" "}
              <ContributorTag points={points.get(r.user_id)} /> helps run{" "}
              {r.organization ? (
                <Link href={`/company/${r.organization.slug}/home`} className="font-bold">
                  {r.organization.name}
                </Link>
              ) : (
                "a company"
              )}{" "}
              as {repRoleLabel(r.role)}.
            </p>
            <span className="text-sm text-muted">Asked {when(r.created_at)}</span>
            {r.note && <p className={quote}>{r.note}</p>}
          </div>
          {r.user_id === user.id && !hasRole(user, "admin") ? (
            <span className="text-[15px] text-muted">Your own request: another moderator reviews it.</span>
          ) : (
            <ReviewButtons id={r.id} slug={r.organization?.slug ?? ""} />
          )}
        </article>
      ))}
    </section>
  );
}

// ---------------------------------------------------------------------
// Owners disputing a change to their page
// ---------------------------------------------------------------------
const UNDOABLE = new Set(["credits:insert", "credits:update", "people:update", "media:insert", "media:update"]);

export async function DisputesSection() {
  const supabase = await createClient();
  const { data: disputes } = await supabase
    .from("notifications")
    .select(
      `id, dispute_note, created_at,
       owner:profiles!notifications_user_id_fkey(display_name, username, person_id),
       revision:revisions(id, entity_table, entity_id, action, before, after, changed_by, changed_at)`,
    )
    .eq("status", "disputed")
    .order("created_at", { ascending: true });

  const revisions = (disputes ?? []).map((d) => d.revision).filter((r): r is Revision => !!r);
  const described = await describeChanges(supabase, revisions);
  const personIds = [...new Set((disputes ?? []).map((d) => d.owner?.person_id).filter((x): x is string => !!x))];
  const { data: pages } = personIds.length
    ? await supabase.from("people").select("id, slug").in("id", personIds)
    : { data: [] };
  const pageFor = new Map((pages ?? []).map((p) => [p.id, p.slug]));

  if (!disputes?.length) return null;
  return (
    <section className="flex flex-col">
      <QueueHeading id="disputes" title="Disputed Changes" count={disputes.length} />
      {disputes.map((d) => {
        const change = d.revision ? described.get(d.revision.id) : null;
        const slug = d.owner?.person_id ? pageFor.get(d.owner.person_id) : undefined;
        return (
          <article key={d.id} className={item}>
            <div className={body}>
            <p className={lead}>
              <strong>{d.owner?.display_name}</strong> disputes this change to{" "}
              {slug ? <Link href={`/person/${slug}`}>their page</Link> : "their page"}:
            </p>
            <p className="m-0">
              {change ? `${change.who} ${change.summary}.` : "A change to their page."}
              {change?.link && (
                <>
                  {" "}
                  <Link href={change.link.href}>{change.link.label}</Link>
                </>
              )}
            </p>
            {d.dispute_note ? <p className={quote}>“{d.dispute_note}”</p> : <p className="m-0 text-sm text-muted">No reason given.</p>}
            </div>
            <DisputeButtons id={d.id} canUndo={!!d.revision && UNDOABLE.has(`${d.revision.entity_table}:${d.revision.action}`)} />
          </article>
        );
      })}
    </section>
  );
}

// ---------------------------------------------------------------------
// Audition dates sent in by members (trusted editors publish directly)
// ---------------------------------------------------------------------
type AuditionChanges = {
  sessions?: { date: string; start: string; end: string; label?: string; location_id?: string; place?: string }[];
  note?: string;
  url?: string; // older proposals: one sign-up link
  links?: { label: string; url: string }[];
  roles?: StoredRole[];
  all_genders?: boolean;
};

const sessionText = (s: { date: string; start: string; end: string }) => {
  const day = new Date(`${s.date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  const t = (hhmm: string) => new Date(`2000-01-01T${hhmm}:00Z`).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC" });
  return `${day}${s.start ? ` · ${t(s.start)}` : ""}${s.end ? ` – ${t(s.end)}` : ""}`;
};

export async function AuditionsSection() {
  const supabase = await createClient();
  const { data: proposals } = await supabase
    .from("edit_proposals")
    .select("id, entity_id, changes, created_at, proposed_by, proposer:profiles!edit_proposals_proposed_by_fkey(username, display_name)")
    .eq("entity_table", "auditions")
    .eq("status", "pending")
    .order("created_at", { ascending: true });

  const ids = [...new Set((proposals ?? []).map((p) => p.entity_id).filter((x): x is string => !!x))];
  const { data: prods } = ids.length
    ? await supabase.from("productions").select("id, slug, year, title_override, show:shows(title)").in("id", ids)
    : { data: [] };
  const prodFor = new Map((prods ?? []).map((p) => [p.id, p]));
  const points = await pointsFor((proposals ?? []).map((p) => p.proposed_by));
  const locationIds = [
    ...new Set((proposals ?? []).flatMap((p) => ((p.changes ?? {}) as AuditionChanges).sessions?.map((s) => s.location_id ?? "") ?? []).filter(Boolean)),
  ];
  const { data: locs } = locationIds.length
    ? await supabase.from("locations").select("id, name, town").in("id", locationIds)
    : { data: [] };
  const locationName = new Map((locs ?? []).map((l) => [l.id, l.town ? `${l.name}, ${l.town}` : l.name]));

  if (!proposals?.length) return null;
  return (
    <section className="flex flex-col">
      <QueueHeading id="auditions" title="Audition Details" count={proposals.length} />
      {proposals.map((p) => {
        const prod = p.entity_id ? prodFor.get(p.entity_id) : undefined;
        const c = (p.changes ?? {}) as AuditionChanges;
        return (
          <article key={p.id} className={item}>
            <div className={body}>
            <p className={lead}>
              <strong>{p.proposer?.display_name}</strong> <ContributorTag points={points.get(p.proposed_by)} /> sent audition
              details for{" "}
              {prod ? (
                <Link href={`/production/${prod.slug}`} className="font-bold">
                  {prod.title_override ?? prod.show?.title} ({prod.year})
                </Link>
              ) : (
                "a production"
              )}
              .
            </p>
            <span className="text-sm text-muted">Sent {when(p.created_at)}. Publishing replaces the current audition details.</span>
            {c.sessions?.length ? (
              <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
                {c.sessions.map((s, i) => (
                  <li key={i}>
                    <strong>{s.label || "Auditions"}:</strong> {sessionText(s)}
                    {(s.location_id ? locationName.get(s.location_id) : s.place) && (
                      <span className="text-muted"> · {s.location_id ? locationName.get(s.location_id) : s.place}</span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="m-0">No dates (the page will say “Audition dates: TBD”).</p>
            )}
            {c.note && <p className={quote}>{c.note}</p>}
            {(c.links ?? (c.url ? [{ label: "Sign-up", url: c.url }] : [])).map((l, i) => (
              <span key={i} className="break-all">
                <strong>{l.label}:</strong>{" "}
                <a href={l.url} target="_blank" rel="noopener noreferrer nofollow">
                  {l.url}
                </a>
              </span>
            ))}
            <RoleLines roles={c.roles} allGenders={c.all_genders} />
            </div>
            <AuditionButtons id={p.id} />
          </article>
        );
      })}
    </section>
  );
}


// ---------------------------------------------------------------------
// Award entries from trusted editors (moderators' entries publish at once)
// ---------------------------------------------------------------------
type AwardChanges = {
  body_id?: string;
  new_body?: string;
  year?: string;
  category_id?: string;
  new_category?: string;
  production_id?: string;
  credit_id?: string;
  result?: "nominated" | "won";
};

export async function AwardsSection() {
  const supabase = await createClient();
  const { data: proposals } = await supabase
    .from("edit_proposals")
    .select("id, changes, note, created_at, proposed_by, proposer:profiles!edit_proposals_proposed_by_fkey(username, display_name)")
    .eq("entity_table", "award_entries")
    .eq("status", "pending")
    .order("created_at", { ascending: true });
  if (!proposals?.length) return null;

  const all = proposals.map((p) => (p.changes ?? {}) as AwardChanges);
  const pick = (k: keyof AwardChanges) => [...new Set(all.map((c) => c[k]).filter((x): x is string => !!x))];
  const [{ data: bodies }, { data: cats }, { data: prods }, { data: credits }] = await Promise.all([
    supabase.from("award_bodies").select("id, name").in("id", pick("body_id").length ? pick("body_id") : ["00000000-0000-0000-0000-000000000000"]),
    supabase.from("award_categories").select("id, name").in("id", pick("category_id").length ? pick("category_id") : ["00000000-0000-0000-0000-000000000000"]),
    supabase.from("productions").select("id, slug, year, title_override, show:shows(title)").in("id", pick("production_id").length ? pick("production_id") : ["00000000-0000-0000-0000-000000000000"]),
    supabase.from("credits").select("id, role_name, is_young_performer, person:people(display_name), character:show_characters(name)").in("id", pick("credit_id").length ? pick("credit_id") : ["00000000-0000-0000-0000-000000000000"]),
  ]);
  const points = await pointsFor(proposals.map((p) => p.proposed_by));

  return (
    <section className="flex flex-col">
      <QueueHeading id="awards" title="Awards" count={proposals.length} />
      {proposals.map((p) => {
        const c = (p.changes ?? {}) as AwardChanges;
        const body = c.body_id ? bodies?.find((b) => b.id === c.body_id)?.name : `${c.new_body} (new)`;
        const cat = c.category_id ? cats?.find((x) => x.id === c.category_id)?.name : `${c.new_category} (new category)`;
        const prod = prods?.find((x) => x.id === c.production_id);
        const credit = credits?.find((x) => x.id === c.credit_id);
        return (
          <article key={p.id} className={item}>
            <div className={body}>
            <p className={lead}>
              <strong>{p.proposer?.display_name}</strong> <ContributorTag points={points.get(p.proposed_by)} /> added an award{" "}
              <span className="text-sm text-muted">· {when(p.created_at)}</span>
            </p>
            <p className="m-0">
              <strong>{c.result === "won" ? "Won" : "Nominated"}</strong>, {cat}, {body} awards {c.year}
              {prod && (
                <>
                  {" · "}
                  <Link href={`/production/${prod.slug}`}>
                    {prod.title_override ?? prod.show?.title} ({prod.year})
                  </Link>
                </>
              )}
              {credit && ` · ${credit.is_young_performer ? "Young performer" : credit.person?.display_name} (${credit.character?.name ?? credit.role_name})`}
            </p>
            {p.note && <p className={quote}>{p.note}</p>}
            </div>
            <AwardButtons id={p.id} />
          </article>
        );
      })}
    </section>
  );
}
