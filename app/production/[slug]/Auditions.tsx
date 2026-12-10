"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { setAuditionFollow, setAuditionRoles, submitAuditions } from "@/app/follow-actions";
import { Chip } from "@/components/Chip";
import { AuditionFields, type LocationOption } from "@/components/AuditionFields";
import { emptySession, type AuditionDetails, type AuditionLink, type AuditionSession } from "@/lib/auditions";
import { fromStored, isComplete, isFullBreakdown, roleSummary, showSings, type StoredRole } from "@/lib/auditionRoles";

export type AuditionRow = {
  id: string;
  label: string | null;
  when: string;
  venue: { slug: string; name: string } | null;
  place: string | null;
  past: boolean;
};
export type { LocationOption };

// A production before its cast is announced: audition dates (or "TBD"),
// its links (Sides, Sign-up…), "I'm Auditioning" (with the roles the member
// is going for), and a form anyone can use to add the details.
export function Auditions({
  productionId,
  path,
  signedIn,
  precast,
  sessions,
  editable,
  locations,
  defaultLocationId,
  note,
  links,
  following: initiallyFollowing,
  pendingMine,
  canPublish,
  roles,
  allGenders,
  showId,
  showType,
  fits = [],
  stats,
  myRoles = [],
  company,
}: {
  productionId: string;
  path: string;
  signedIn: boolean;
  precast: boolean;
  sessions: AuditionRow[];
  editable: AuditionSession[];
  locations: LocationOption[];
  defaultLocationId: string;
  note: string | null;
  links: AuditionLink[];
  following: boolean;
  pendingMine: boolean;
  canPublish: boolean;
  roles: StoredRole[];
  allGenders: boolean;
  showId: string;
  showType: string;
  // Indexes of the roles that fit the member's audition profile
  fits?: number[];
  stats?: { views: number | null; saves: number | null; fits: number | null } | null;
  // The roles the member said they're auditioning for
  myRoles?: string[];
  // Where to sign up when the details have no link
  company?: { slug: string; name: string; website: string | null } | null;
}) {
  const [following, setFollowing] = useState(initiallyFollowing);
  const [picked, setPicked] = useState(myRoles);
  // Showing the role choices (after "I'm Auditioning", or "Change")
  const [choosing, setChoosing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState(pendingMine ? "Your audition details are waiting for a moderator." : "");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const signInHref = `/signin?next=${encodeURIComponent(path)}`;
  const upcoming = sessions.filter((s) => !s.past);
  const sings = showSings(showType);
  const full = isFullBreakdown(roles, sings);
  const incomplete = roles.filter((r) => !isComplete(fromStored(r), sings)).length;
  // What would make these details complete, for members who can add them
  const missing = [
    !upcoming.length && "Audition dates",
    !roles.length && "The roles",
    incomplete > 0 && `Details for ${incomplete} ${incomplete === 1 ? "role" : "roles"}`,
    !links.length && "A sign-up link",
  ].filter((x): x is string => !!x);
  const numbers = [
    stats?.views && `${stats.views.toLocaleString()} views in the last 30 days`,
    stats?.saves && `${stats.saves} auditioning`,
    stats?.fits && `${stats.fits} nearby actors fit these roles`,
  ].filter(Boolean);

  // Pick or drop a role: saves the audition too
  function pickRole(name: string, on: boolean) {
    const before = { picked, following };
    const next = on ? [...picked.filter((x) => x !== name), name] : picked.filter((x) => x !== name);
    setPicked(next);
    setFollowing(true);
    setError("");
    start(async () => {
      const r = await setAuditionRoles(productionId, next, path);
      if (!r.ok) {
        setPicked(before.picked);
        setFollowing(before.following);
        setError(r.error);
      }
    });
  }
  // Roles that fit the member first, then the rest in order
  const pickOrder = [...fits, ...roles.map((_, i) => i).filter((i) => !fits.includes(i))];

  function toggleFollow() {
    const next = !following;
    setFollowing(next);
    if (!next) setPicked([]);
    setChoosing(next);
    setError("");
    start(async () => {
      const r = await setAuditionFollow(productionId, next, path);
      if (!r.ok) {
        setFollowing(!next);
        setError(r.error);
      }
    });
  }

  return (
    <section id="auditions" className="flex scroll-mt-24 flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 className="heading">Auditions</h2>
        <span className="flex flex-wrap gap-2">
          {full && <span className="tag">All Roles Listed</span>}
          {precast && <span className="tag">Casting soon</span>}
        </span>
      </div>
      {numbers.length > 0 && <p className="-mt-1.5 m-0 text-[15px] text-muted">{numbers.join(" · ")}</p>}

      {sessions.length ? (
        <ul className="m-0 flex list-none flex-col border-t border-rule p-0">
          {sessions.map((s) => (
            <li key={s.id} className={`flex flex-wrap items-baseline justify-between gap-x-4 border-b border-rule py-2.5 ${s.past ? "text-muted" : ""}`}>
              <span className="flex flex-col">
                <span className="font-bold">{s.label ?? "Auditions"}</span>
                <span>{s.when}</span>
              </span>
              {s.venue ? (
                <Link href={`/venue/${s.venue.slug}`} className={s.past ? "text-muted" : ""}>
                  {s.venue.name}
                </Link>
              ) : (
                s.place && <span className="text-muted">{s.place}</span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0">
          <strong>Audition dates:</strong> TBD
        </p>
      )}
      {note && <p className="m-0 max-w-[620px] whitespace-pre-line">{note}</p>}
      {links.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {links.map((l, i) => (
            <a key={i} href={l.url} target="_blank" rel="noopener noreferrer nofollow" className="btn-secondary min-h-10 gap-1.5 px-4 text-sm">
              {l.label} <span aria-hidden="true">↗</span>
            </a>
          ))}
        </div>
      )}

      {(roles.length > 0 || allGenders) && !editing && (
        <RolesList roles={roles} allGenders={allGenders} fits={fits} picked={picked} onPick={signedIn && (precast || upcoming.length > 0) ? pickRole : undefined} />
      )}

      {!editing && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {(precast || upcoming.length > 0) &&
            (!signedIn ? (
              <Link href={signInHref} className="btn-primary">
                Track This Audition
              </Link>
            ) : (
              <button
                type="button"
                disabled={pending}
                aria-pressed={following}
                onClick={toggleFollow}
                className={`${following ? "btn-secondary" : "btn-primary"} gap-2`}
              >
                {following && (
                  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                )}
                {following ? "Tracking" : "Track This Audition"}
              </button>
            ))}
          {signedIn ? (
            <button type="button" onClick={() => setEditing(true)} className="btn-text">
              {sessions.length || note || links.length || roles.length ? "Update audition details" : "Add audition details"}
            </button>
          ) : (
            <Link href={signInHref} className="btn-text">
              Sign in to add audition details
            </Link>
          )}
        </div>
      )}
      {following && !editing && roles.length > 0 &&
        (picked.length > 0 && !choosing ? (
          <p className="m-0 text-[15px]">
            You’re auditioning for <strong>{picked.join(", ")}</strong> ·{" "}
            <button type="button" onClick={() => setChoosing(true)} className="btn-text text-[15px]">
              Change
            </button>
          </p>
        ) : (
          <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
            <legend className="mb-1.5 p-0 text-[15px] font-bold">Which roles?</legend>
            <div className="flex flex-wrap items-center gap-2">
              {pickOrder.map((i) => (
                <Chip key={i} small checked={picked.includes(roles[i].name)} onChange={(on) => pickRole(roles[i].name, on)}>
                  {roles[i].name}
                </Chip>
              ))}
              {picked.length > 0 && (
                <button type="button" onClick={() => setChoosing(false)} className="btn-text ml-2 text-[15px]">
                  Done
                </button>
              )}
            </div>
          </fieldset>
        ))}
      {/* Saving isn't signing up: say so, and point to the company's next step */}
      {following && !editing && (
        <div role="status" className="callout flex flex-col gap-2.5">
          <span className="flex flex-col gap-0.5">
            <strong>
              Saved to{" "}
              <Link href="/auditions?view=mine" className="underline">
                My Auditions
              </Link>
            </strong>
            <span className="text-[15px]">Next step: sign up with {company?.name ?? "the company"}.</span>
          </span>
          <div className="flex flex-wrap gap-2">
            {links.length > 0 ? (
              links.map((l, i) => (
                <a key={i} href={l.url} target="_blank" rel="noopener noreferrer nofollow" className="btn-primary min-h-10 gap-1.5 px-4 text-sm">
                  {l.label} <span aria-hidden="true">↗</span>
                </a>
              ))
            ) : company?.website ? (
              <a href={company.website} target="_blank" rel="noopener noreferrer nofollow" className="btn-primary min-h-10 gap-1.5 px-4 text-sm">
                {company.name} Website <span aria-hidden="true">↗</span>
              </a>
            ) : (
              company && (
                <Link href={`/company/${company.slug}`} className="btn-secondary min-h-10 px-4 text-sm">
                  See {company.name}
                </Link>
              )
            )}
          </div>
        </div>
      )}
      {signedIn && !editing && missing.length > 0 && (precast || upcoming.length > 0) && (
        <div className="callout flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <span className="flex flex-col gap-0.5">
            <strong>What’s Missing</strong>
            <span className="text-[15px]">{missing.join(" · ")}</span>
          </span>
          <button type="button" onClick={() => setEditing(true)} className="btn-secondary min-h-11">
            Add Details
          </button>
        </div>
      )}

      {editing && (
        <AuditionForm
          initial={editable}
          locations={locations}
          defaultLocationId={defaultLocationId}
          note={note ?? ""}
          links={links}
          roles={roles}
          allGenders={allGenders}
          showId={showId}
          showType={showType}
          productionId={productionId}
          canPublish={canPublish}
          onCancel={() => setEditing(false)}
          onSubmit={(details) =>
            new Promise<string | null>((resolve) =>
              start(async () => {
                const r = await submitAuditions(productionId, details, path);
                if (r.ok) {
                  setEditing(false);
                  setMessage(r.published ? "Audition details published." : "Thanks! A moderator will review your audition details.");
                  resolve(null);
                } else resolve(r.error);
              }),
            )
          }
        />
      )}
      {message && !editing && (
        <p role="status" className="callout m-0 text-[15px]">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="m-0 font-semibold">
          {error}
        </p>
      )}
    </section>
  );
}

function AuditionForm({
  initial,
  locations,
  defaultLocationId,
  note,
  links,
  roles,
  allGenders,
  showId,
  showType,
  productionId,
  canPublish,
  onCancel,
  onSubmit,
}: {
  initial: AuditionSession[];
  locations: LocationOption[];
  defaultLocationId: string;
  note: string;
  links: AuditionLink[];
  roles: StoredRole[];
  allGenders: boolean;
  showId: string;
  showType: string;
  productionId: string;
  canPublish: boolean;
  onCancel: () => void;
  onSubmit: (details: AuditionDetails) => Promise<string | null>;
}) {
  const [details, setDetails] = useState<AuditionDetails>({
    sessions: initial.length ? initial : [emptySession(defaultLocationId)],
    note,
    links: links.length ? links : [{ label: "", url: "" }],
    roles: roles.map(fromStored),
    allGenders,
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // The gentle check before saving: roles still missing details
  const [checking, setChecking] = useState(false);
  const [focus, setFocus] = useState(0);
  const missing = details.roles.filter((r) => !isComplete(r, showSings(showType))).length;

  async function save(anyway = false) {
    if (missing && !anyway) return setChecking(true);
    setChecking(false);
    setBusy(true);
    setError((await onSubmit(details)) ?? "");
    setBusy(false);
  }

  return (
    <div className="flex flex-col gap-5 border-y border-rule py-5">
      <AuditionFields
        value={details}
        onChange={setDetails}
        locations={locations}
        defaultLocationId={defaultLocationId}
        showId={showId}
        showType={showType}
        productionId={productionId}
        focusIncomplete={focus}
      />
      {checking && missing > 0 && (
        <div role="alert" className="callout flex flex-col gap-3">
          <strong>
            {missing} {missing === 1 ? "role has" : "roles have"} no details yet
          </strong>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setChecking(false);
                setFocus((n) => n + 1);
              }}
              className="btn-primary"
            >
              Add Details
            </button>
            <button type="button" disabled={busy} onClick={() => save(true)} className="btn-secondary">
              Save Anyway
            </button>
          </div>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => save()} className="btn-primary">
          {canPublish ? "Publish audition details" : "Send for review"}
        </button>
        <button type="button" disabled={busy} onClick={onCancel} className="btn-secondary">
          Cancel
        </button>
      </div>
      {error && (
        <p role="alert" className="callout m-0 text-[15px]">
          {error}
        </p>
      )}
    </div>
  );
}

// The roles being cast, as visitors see them
function RolesList({
  roles,
  allGenders,
  fits,
  picked,
  onPick,
}: {
  roles: StoredRole[];
  allGenders: boolean;
  fits: number[];
  picked: string[];
  onPick?: (name: string, on: boolean) => void;
}) {
  return (
    <div className="flex flex-col gap-2 pt-1">
      {roles.length > 0 && (
        // Closed at first; the line says how many roles (and how many fit)
        <details className="group/roles max-w-[720px]">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2.5 [&::-webkit-details-marker]:hidden">
            <svg
              viewBox="0 0 16 16"
              aria-hidden
              className="size-4 shrink-0 fill-none stroke-current transition-transform group-open/roles:rotate-90"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M6 3l5 5-5 5" />
            </svg>
            <span className="subheading m-0">Roles ({roles.length})</span>
            {fits.length > 0 && (
              <span className="tag">
                {fits.length} {fits.length === 1 ? "fits" : "fit"} you
              </span>
            )}
          </summary>
          <ul className="m-0 mt-1 flex list-none flex-col border-t border-rule p-0">
            {roles.map((r, i) => {
              const summary = roleSummary(r);
              return (
                <li key={i} className="flex items-center gap-3 border-b border-rule py-2.5">
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex flex-wrap items-center gap-x-2 font-bold">
                    {r.name}
                    {r.young && <span className="tag">Young performer</span>}
                    {fits.includes(i) && <span className="tag">Fits you</span>}
                  </span>
                  {summary && <span className="text-[15px]">{summary}</span>}
                  {r.about && <span className="text-[15px] text-muted">{r.about}</span>}
                  </span>
                  {onPick && (
                    <button
                      type="button"
                      aria-pressed={picked.includes(r.name)}
                      aria-label={`I’m auditioning for ${r.name}`}
                      onClick={() => onPick(r.name, !picked.includes(r.name))}
                      className={`inline-flex min-h-9 flex-none cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border-[1.5px] px-3 text-sm font-semibold ${picked.includes(r.name) ? "border-ink bg-ink text-white" : "border-field bg-transparent text-ink hover:border-ink"}`}
                    >
                      {picked.includes(r.name) ? "✓ Auditioning" : "Audition"}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </details>
      )}
      {allGenders && <p className="m-0 font-semibold">Performers of all gender identities are encouraged to audition.</p>}
    </div>
  );
}
