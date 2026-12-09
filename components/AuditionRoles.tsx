"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Chip } from "@/components/Chip";
import { NO_SINGING, NOTES, VOICE_TYPES, noteLabel, type VoiceType } from "@/lib/acting";
import {
  ABOUT_MAX,
  ADULT_AGE_PICKS,
  ANY_AGE,
  isAnyAge,
  MAX_ROLES,
  ROLE_GENDERS,
  YOUNG_AGE_PICKS,
  cleanRoles,
  emptyRole,
  showSings,
  isComplete,
  roleSummary,
  suggestedRoles,
  type AuditionRole,
} from "@/lib/auditionRoles";

const small = "flex flex-col gap-1 text-sm font-semibold";
const groupLabel = "mb-1.5 p-0 text-sm font-semibold";

// One-tap ages: a pick sets the range to it; a pick beside the current
// range stretches it (30s then 40s = 30–49); tapping the only pick clears.
function agePick(r: AuditionRole, pick: { min: number; max: number }): Pick<AuditionRole, "ageMin" | "ageMax"> {
  const min = Number(r.ageMin);
  const max = Number(r.ageMax);
  if (!r.ageMin || !r.ageMax) return { ageMin: String(pick.min), ageMax: String(pick.max) };
  if (min === pick.min && max === pick.max) return { ageMin: "", ageMax: "" };
  if (pick.min === max + 1) return { ageMin: r.ageMin, ageMax: String(pick.max) };
  if (pick.max === min - 1) return { ageMin: String(pick.min), ageMax: r.ageMax };
  if (pick.min === min && pick.max < max) return { ageMin: String(pick.max + 1), ageMax: r.ageMax };
  if (pick.max === max && pick.min > min) return { ageMin: r.ageMin, ageMax: String(pick.min - 1) };
  return { ageMin: String(pick.min), ageMax: String(pick.max) };
}
const pickOn = (r: AuditionRole, pick: { min: number; max: number }) =>
  !!r.ageMin && !!r.ageMax && Number(r.ageMin) <= pick.min && Number(r.ageMax) >= pick.max;

// The details of one role, opened in place
function RoleEditor({
  role,
  sings,
  onChange,
  onRemove,
  onDone,
}: {
  role: AuditionRole;
  sings: boolean;
  onChange: (r: AuditionRole) => void;
  onRemove: () => void;
  onDone: () => void;
}) {
  const id = useId();
  const set = (patch: Partial<AuditionRole>) => onChange({ ...role, ...patch });
  const noSinging = role.voices.includes(NO_SINGING);
  const picks = role.young ? YOUNG_AGE_PICKS : ADULT_AGE_PICKS;
  const anyRange = role.young ? ANY_AGE.young : ANY_AGE.adult;
  const anyAge = isAnyAge(role.young, role.ageMin ? Number(role.ageMin) : null, role.ageMax ? Number(role.ageMax) : null);
  const toggleVoice = (v: VoiceType, on: boolean) =>
    set({ voices: on ? [...role.voices.filter((x) => x !== NO_SINGING), v] : role.voices.filter((x) => x !== v) });

  return (
    <div className="flex flex-col gap-4 border-l-[3px] border-ink bg-soft px-4 py-4">
      <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
        <label className={`${small} min-w-[200px] flex-1`}>
          Role
          <input value={role.name} maxLength={80} onChange={(e) => set({ name: e.target.value })} className="field h-12 w-full max-w-[360px] px-3" />
        </label>
        <label className="flex min-h-12 cursor-pointer items-center gap-2.5 font-semibold">
          <input
            type="checkbox"
            checked={role.young}
            onChange={(e) => set({ young: e.target.checked, ageMin: "", ageMax: "" })}
            className="h-5 w-5 accent-ink"
          />
          Young performer role
        </label>
      </div>

      <fieldset className="m-0 border-0 p-0">
        <legend className={groupLabel}>Age</legend>
        <div className="flex flex-wrap gap-2">
          {picks.map((p) => (
            <Chip key={p.label} small checked={!anyAge && pickOn(role, p)} onChange={() => set(anyAge ? { ageMin: String(p.min), ageMax: String(p.max) } : agePick(role, p))}>
              {p.label}
            </Chip>
          ))}
          <Chip
            small
            checked={anyAge}
            onChange={(on) => set(on ? { ageMin: String(anyRange.min), ageMax: String(anyRange.max) } : { ageMin: "", ageMax: "" })}
          >
            Any Age
          </Chip>
        </div>
        <div className="mt-2.5 flex items-end gap-2">
          <label className={small}>
            From
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={99}
              value={role.ageMin}
              onChange={(e) => set({ ageMin: e.target.value })}
              className="field h-11 w-[80px] px-3"
            />
          </label>
          <span aria-hidden="true" className="pb-2.5 text-muted">
            –
          </span>
          <label className={small}>
            To
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={99}
              value={role.ageMax}
              onChange={(e) => set({ ageMax: e.target.value })}
              className="field h-11 w-[80px] px-3"
            />
          </label>
        </div>
      </fieldset>

      <fieldset className="m-0 border-0 p-0">
        <legend className={groupLabel}>Character is</legend>
        <div className="flex flex-wrap gap-2">
          {ROLE_GENDERS.map((g) => (
            <Chip key={g.value} small type="radio" name={`${id}-gender`} checked={role.gender === g.value} onChange={() => set({ gender: g.value })}>
              {g.label}
            </Chip>
          ))}
        </div>
      </fieldset>

      {sings && (
      <fieldset className="m-0 border-0 p-0">
        <legend className={groupLabel}>Voice</legend>
        <div className="flex flex-wrap gap-2">
          {VOICE_TYPES.map((v) => (
            <Chip key={v.value} small checked={role.voices.includes(v.value)} onChange={(on) => toggleVoice(v.value, on)}>
              {v.label}
            </Chip>
          ))}
          <Chip small checked={noSinging} onChange={(on) => set({ voices: on ? [NO_SINGING] : [] })}>
            Non-singing
          </Chip>
        </div>
        {!noSinging && (
          <div className="mt-2.5 flex items-end gap-2">
            <label className={small}>
              <span>
                Range <span className="font-normal text-muted">(optional)</span>
              </span>
              <select value={role.rangeLow} onChange={(e) => set({ rangeLow: e.target.value })} aria-label="Range from" className="field h-11 w-[96px] px-2.5">
                <option value="">—</option>
                {NOTES.map((n) => (
                  <option key={n} value={n}>
                    {noteLabel(n)}
                  </option>
                ))}
              </select>
            </label>
            <span aria-hidden="true" className="pb-2.5 text-muted">
              –
            </span>
            <select value={role.rangeHigh} onChange={(e) => set({ rangeHigh: e.target.value })} aria-label="Range to" className="field h-11 w-[96px] px-2.5">
              <option value="">—</option>
              {NOTES.map((n) => (
                <option key={n} value={n}>
                  {noteLabel(n)}
                </option>
              ))}
            </select>
          </div>
        )}
      </fieldset>
      )}

      <label className={small}>
        <span>
          About the role <span className="font-normal text-muted">(optional)</span>
        </span>
        <input
          value={role.about}
          maxLength={ABOUT_MAX}
          placeholder={sings ? "Comic timing; strong belt" : "Comic timing; British accent"}
          onChange={(e) => set({ about: e.target.value })}
          className="field h-12 w-full max-w-[560px] px-3"
        />
      </label>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <button type="button" onClick={onDone} className="btn-secondary min-h-11">
          Done
        </button>
        <button type="button" onClick={onRemove} className="btn-text">
          Remove role
        </button>
      </div>
    </div>
  );
}

// The roles being cast: listed from the show (and its last breakdown),
// one line each, opened in place to add details. `focusIncomplete`
// changes when the form asks to show the first role still missing details.
export function AuditionRoles({
  roles,
  allGenders,
  onChange,
  showId,
  productionId,
  focusIncomplete = 0,
  autoSeed = true,
  showType,
}: {
  roles: AuditionRole[];
  allGenders: boolean;
  onChange: (patch: { roles?: AuditionRole[]; allGenders?: boolean }) => void;
  showId?: string | null;
  productionId?: string;
  focusIncomplete?: number;
  // false: list the show's roles only when asked (the optional Auditions
  // section of Add a production)
  autoSeed?: boolean;
  // The show's type ("play" asks no voice); looked up when not given
  showType?: string | null;
}) {
  const [wantSeed, setWantSeed] = useState(autoSeed);
  const [lookedUp, setLookedUp] = useState<{ showId: string; type: string | null } | null>(null);
  const type = showType !== undefined ? showType : lookedUp && lookedUp.showId === showId ? lookedUp.type : null;
  const sings = showSings(type);
  const complete = (r: AuditionRole) => isComplete(r, sings);

  useEffect(() => {
    if (showType !== undefined || !showId) return;
    let live = true;
    import("@/lib/supabase/client")
      .then(({ createClient }) => createClient().from("shows").select("type").eq("id", showId).maybeSingle())
      .then(({ data }) => {
        if (live) setLookedUp({ showId, type: data?.type ?? null });
      });
    return () => {
      live = false;
    };
  }, [showType, showId]);
  const [open, setOpen] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const rowRefs = useRef<(HTMLLIElement | null)[]>([]);
  const seededFor = useRef<string | null>(null);

  // Start from the show's roles when there are none yet
  useEffect(() => {
    if (!wantSeed || !showId || roles.length || seededFor.current === showId) return;
    seededFor.current = showId;
    setLoading(true);
    // The database helper loads only now, to keep it off the page's first load
    import("@/lib/supabase/client")
      .then(({ createClient }) => suggestedRoles(createClient(), showId, productionId))
      .then((list) => {
        if (list.length) onChange({ roles: list });
      })
      .finally(() => setLoading(false));
  }, [wantSeed, showId, productionId, roles.length, onChange]);

  // "Add Details" from the check before saving: open the first role
  // missing details, then bring it into view
  const [seenFocus, setSeenFocus] = useState(focusIncomplete);
  const [scrollTo, setScrollTo] = useState<number | null>(null);
  if (focusIncomplete !== seenFocus) {
    setSeenFocus(focusIncomplete);
    const i = roles.findIndex((r) => !complete(r));
    if (i >= 0) {
      setOpen(i);
      setScrollTo(i);
    }
  }
  useEffect(() => {
    if (scrollTo === null) return;
    const frame = requestAnimationFrame(() => {
      rowRefs.current[scrollTo]?.scrollIntoView({ behavior: "smooth", block: "center" });
      setScrollTo(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [scrollTo]);

  const setRole = (i: number, r: AuditionRole) => onChange({ roles: roles.map((x, j) => (j === i ? r : x)) });
  const remove = (i: number) => {
    onChange({ roles: roles.filter((_, j) => j !== i) });
    setOpen(null);
  };
  const add = (name = "") => {
    onChange({ roles: [...roles, emptyRole(name)] });
    setOpen(roles.length);
  };

  const done = roles.filter(complete).length;
  const hasEnsemble = roles.some((r) => r.name.trim().toLowerCase() === "ensemble");

  return (
    <fieldset className="m-0 flex flex-col gap-3 border-0 p-0">
      <legend className="mb-1 flex w-full flex-wrap items-baseline justify-between gap-x-4 p-0">
        <span className="text-[15px] font-bold">Roles</span>
      </legend>

      {roles.length > 0 && (
        <div className="flex max-w-[620px] items-center gap-3" aria-live="polite">
          <span className="whitespace-nowrap text-[15px] font-semibold">
            {done} of {roles.length} complete
          </span>
          <span aria-hidden="true" className="h-1.5 flex-1 overflow-hidden rounded-full bg-rule">
            <span className="block h-full rounded-full bg-ink transition-[width]" style={{ width: `${(done / roles.length) * 100}%` }} />
          </span>
        </div>
      )}
      {loading && <p className="m-0 text-muted">Loading the show’s roles…</p>}

      {roles.length > 0 && (
        <ul className="m-0 flex max-w-[720px] list-none flex-col border-t border-rule p-0">
          {roles.map((r, i) => {
            const isDone = complete(r);
            const summary = roleSummary(cleanRoles([r]).clean[0]);
            return (
              <li
                key={i}
                ref={(el) => {
                  rowRefs.current[i] = el;
                }}
                className="border-b border-rule"
              >
                {open === i ? (
                  <div className="py-2">
                    <RoleEditor role={r} sings={sings} onChange={(next) => setRole(i, next)} onRemove={() => remove(i)} onDone={() => setOpen(null)} />
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setOpen(i)}
                    aria-expanded={false}
                    className="flex min-h-14 w-full cursor-pointer items-center gap-3 border-0 bg-transparent px-1 py-2 text-left text-base text-ink hover:bg-soft"
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="flex flex-wrap items-center gap-x-2 font-bold">
                        {r.name || "New role"}
                        {r.young && <span className="tag">Young performer</span>}
                      </span>
                      {summary && <span className="text-[15px] text-muted">{summary}</span>}
                    </span>
                    {isDone ? (
                      <span className="flex items-center gap-1 text-sm font-semibold text-muted">
                        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M5 12.5l4.5 4.5L19 7.5" />
                        </svg>
                        <span className="sr-only">Complete</span>
                      </span>
                    ) : (
                      <span className="whitespace-nowrap text-sm font-bold text-alert">Add details</span>
                    )}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {roles.length < MAX_ROLES && (
        <div className="flex flex-wrap gap-x-5">
          {!wantSeed && showId && !roles.length && (
            <button type="button" onClick={() => setWantSeed(true)} className="btn-text">
              List the Show’s Roles
            </button>
          )}
          <button type="button" onClick={() => add()} className="btn-text">
            + Add a role
          </button>
          {!hasEnsemble && (
            <button type="button" onClick={() => add("Ensemble")} className="btn-text">
              + Ensemble
            </button>
          )}
        </div>
      )}

      <label className="flex cursor-pointer items-start gap-3 pt-1">
        <input type="checkbox" checked={allGenders} onChange={(e) => onChange({ allGenders: e.target.checked })} className="mt-0.5 h-5 w-5 flex-none accent-ink" />
        <span className="font-semibold">Performers of all gender identities are encouraged to audition.</span>
      </label>
    </fieldset>
  );
}
