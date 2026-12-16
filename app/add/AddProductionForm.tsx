"use client";

import { VenueSelect, type VenueOption } from "@/components/VenueSelect";
import Link from "next/link";
import { useEffect, useId, useState, useTransition } from "react";
import {
  SHOW_TYPES,
  buildBundle,
  displayTitle,
  emptyCredit,
  emptyFormState,
  newId,
  personNameKey,
  summarize,
  datedYear,
  type CreditRow,
  type FormState,
  type Match,
  type Performance,
  type ShowType,
} from "@/lib/submission";
import { discardDraft, saveDraft, submitProduction } from "./actions";
import { NewPill, PickedLine, TypeAhead, lookup } from "./TypeAhead";
import { versionLabel } from "@/lib/show-version";
import { PosterField } from "@/components/uploads/UploadPanels";
import { ShareWithCast } from "@/components/ShareWithCast";
import { TownPicker } from "@/components/TownPicker";
import { SERVICE_AREA, SITE_NAME } from "@/lib/brand";
import { readUnderstudy, splitRoles } from "@/lib/credits";
import type { CreditAdd } from "@/lib/corrections";
import { CastEditor, CrewEditor, type CreditEdits, type CreditOps } from "@/app/edit/[kind]/[slug]/CreditsEditor";
import { createClient } from "@/lib/supabase/client";
import { AuditionFields } from "@/components/AuditionFields";
import { emptyAuditionDetails } from "@/lib/auditions";
import { CopyFromPast, slotText, type Copied } from "./CopyFromPast";

// ---------------------------------------------------------------------
// Small presentational pieces shared by the sections
// ---------------------------------------------------------------------
// Section groups: a heading and a rule, not a bordered box (design v2)
const card = "flex flex-col gap-4 border-t border-rule pt-7";
const smallField = "field box-border h-12 w-full min-w-0 px-3";
const largeField = "field box-border h-12 w-full min-w-0 px-3.5";
const linkButton = "btn-text";
const pillDark = "btn-primary";
const pillLight = "btn-secondary";

// "Not in the database yet" panel. With onDone it gets a Done button
// that folds it into a NewSummary line; doneHint explains why Done is disabled.
function NewPanel({
  badge,
  note,
  children,
  onDone,
  doneHint,
}: {
  badge: string;
  note: string;
  children?: React.ReactNode;
  onDone?: () => void;
  doneHint?: string;
}) {
  return (
    <div className="flex flex-col gap-3 border-l-[3px] border-rule py-1 pl-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <NewPill>{badge}</NewPill>
        <span className="text-sm text-muted">{note}</span>
      </div>
      {children}
      {onDone && (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            className={pillLight}
            disabled={!!doneHint}
            onClick={onDone}
          >
            Done
          </button>
          {doneHint && <span className="text-sm text-muted">{doneHint}</span>}
        </div>
      )}
    </div>
  );
}

// A folded NewPanel: "NEW SHOW  Play · The Broadway Musical  Edit details"
function NewSummary({ badge, details, onEdit }: { badge: string; details: string; onEdit: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2.5 text-sm text-muted">
      <NewPill>{badge}</NewPill>
      {details}
      <button type="button" className={linkButton} onClick={onEdit}>
        Edit details
      </button>
    </div>
  );
}

// City or town, picked from Massachusetts' 351 (the state is always MA)
function TownField({ value, onChange }: { value: string; onChange: (town: string) => void }) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-[15px] font-semibold">
        City or town
      </label>
      <TownPicker id={id} value={value} onChange={onChange} className={smallField} />
    </div>
  );
}

// A new show whose title is already on the site: the version tells them
// apart, and the one already listed gets its version too if it has none
function SameTitleVersions({
  title,
  version,
  otherId,
  otherVersion,
  onChange,
}: {
  title: string;
  version: string;
  otherId?: string;
  otherVersion: string;
  onChange: (v: { version?: string; otherId?: string; otherVersion?: string }) => void;
}) {
  const [same, setSame] = useState<{ id: string; label: string; versioned: boolean }[]>([]);
  useEffect(() => {
    let live = true;
    const t = setTimeout(
      () =>
        lookup("shows", title).then((matches) => {
          if (!live) return;
          setSame(
            matches
              .filter((m) => m.label.trim().toLowerCase() === title.trim().toLowerCase())
              .map((m) => ({ id: m.id, label: m.label, versioned: m.detail?.split(" · ").some((d) => d.endsWith(" version")) ?? false })),
          );
        }),
      250,
    );
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [title]);

  // The one show already listed with no version (several: moderators sort it out)
  const unlabeled = same.filter((m) => !m.versioned);
  const other = unlabeled.length === 1 ? unlabeled[0] : null;
  useEffect(() => {
    if ((other?.id ?? undefined) !== otherId) onChange({ otherId: other?.id });
  }, [other?.id, otherId, onChange]);

  if (same.length === 0) return null;
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3">
      <SmallInput
        label="Version"
        placeholder="e.g. Hamill"
        value={version}
        onChange={(v) => onChange({ version: v })}
      />
      {other && (
        <SmallInput
          label={`Version of the “${other.label}” already listed`}
          placeholder="e.g. Munsil"
          value={otherVersion}
          onChange={(v) => onChange({ otherVersion: v })}
        />
      )}
    </div>
  );
}

function SmallInput({
  label,
  optional,
  value,
  onChange,
  type = "text",
  placeholder,
  list,
}: {
  label: string;
  optional?: boolean;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  placeholder?: string;
  list?: string;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-[15px] font-semibold">
        {label} {optional && <span className="font-normal text-muted">(optional)</span>}
      </label>
      <input
        id={id}
        type={type}
        value={value}
        placeholder={placeholder}
        list={list}
        onChange={(e) => onChange(e.target.value)}
        className={smallField}
      />
    </div>
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// Formatted by hand so server and browser render identical text
function formatPerformance(p: Performance) {
  const [y, m, d] = p.date.split("-").map(Number);
  const [hh, mm] = p.time.split(":").map(Number);
  if (!y || !m || !d || Number.isNaN(hh)) return "Date and time to come";
  const weekday = DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  const hour12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${weekday}, ${MONTHS[m - 1]} ${d}, ${y} · ${hour12}:${String(mm).padStart(2, "0")} ${hh < 12 ? "AM" : "PM"}`;
}

function addDays(date: string, days: number) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

const byDateTime = (a: Performance, b: Performance) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`);

// The optional parts of a new production, listed under "Add Now or Later"
// until opened. A part with something in it (a saved draft) starts open.
const SECTIONS = ["times", "credits", "poster", "auditions"] as const;
type Section = (typeof SECTIONS)[number];
const SECTION_NAMES: Record<Section, string> = {
  times: "Performance Times",
  credits: "Cast and Crew",
  poster: "Poster",
  auditions: "Auditions",
};
function hasContent(s: FormState, k: Section) {
  if (k === "times") return s.performances.length > 0 || !!s.schedule;
  if (k === "credits") return s.credits.some((c) => c.person.trim() || (c.kind === "crew" && c.role.trim()));
  if (k === "poster") return !!s.poster;
  const a = s.auditions;
  return !!a && (a.sessions.length > 0 || !!a.note.trim() || a.links.length > 0 || a.roles.length > 0);
}

// ---------------------------------------------------------------------
// The form
// ---------------------------------------------------------------------
export function AddProductionForm({
  initial,
  defaultYear,
  venues = [],
  addingTo = false,
  fresh = false,
  publish = { moderator: false, orgs: [] },
}: {
  initial: FormState | null;
  defaultYear: string;
  venues?: VenueOption[]; // listed venues, for performances somewhere else
  addingTo?: boolean; // opened from a production page's "Add cast, crew, dates or a poster"
  fresh?: boolean; // opened from a company page's "+ Add a Production" (a saved draft is kept)
  publish?: { moderator: boolean; orgs: string[] }; // who publishes straight away (moderators; team members for these companies)
}) {
  // One row per role (older drafts held several in one Role box)
  const [state, setState] = useState<FormState>(() => {
    const s = initial ?? emptyFormState(defaultYear);
    return { ...s, credits: oneRolePerRow(s.credits) };
  });
  // The location filled in from the company's usual venue, to say so beside it
  const [autoVenue, setAutoVenue] = useState<{ id: string; company: string } | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(
    initial?.resubmissionOf
      ? "Here’s what needs fixing. Make your changes, then submit for review again."
      : initial && !addingTo && !fresh
        ? "Picked up where you left off from your saved draft."
        : null,
  );
  // The new submission's id once sent (drives the "Share with your cast" link)
  const [submitted, setSubmitted] = useState<string | null>(null);
  // Published straight away (its page), or held for a moderator after all
  const [published, setPublished] = useState<{ slug: string } | null>(null);
  const [heldBack, setHeldBack] = useState(false);
  // The form before "Copy From a Past Production", for Undo
  const [beforeCopy, setBeforeCopy] = useState<{ state: FormState; open: Section[]; message: string } | null>(null);
  // The optional sections shown so far ("Add Now or Later" opens the rest)
  const [open, setOpen] = useState<Section[]>(() => {
    const s = initial ?? emptyFormState(defaultYear);
    if (s.existingProduction) return [...SECTIONS];
    return SECTIONS.filter((k) => hasContent(s, k));
  });
  const openSection = (k: Section) => setOpen((o) => (o.includes(k) ? o : [...o, k]));
  const [pending, startTransition] = useTransition();

  const update = (fn: (s: FormState) => FormState) => setState((s) => fn(s));
  const orgId = state.organization.choice.kind === "existing" ? state.organization.choice.match.id : null;
  const publishes =
    publish.moderator ||
    (state.existingProduction
      ? !!state.existingProduction.orgId && publish.orgs.includes(state.existingProduction.orgId)
      : !!orgId && publish.orgs.includes(orgId));

  // ----- Copy From a Past Production -----
  function applyCopy(c: Copied) {
    const parts = [
      c.location && "the venue",
      c.slots.length && `${c.slots.length} performance ${c.slots.length === 1 ? "time" : "times"}`,
      c.crew.length && `${c.crew.length} creative team ${c.crew.length === 1 ? "member" : "members"}`,
    ].filter(Boolean) as string[];
    setBeforeCopy({
      state,
      open,
      message: parts.length
        ? `Copied ${parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0]} from ${c.label}.`
        : `${c.label} had nothing to copy.`,
    });
    update((s) => {
      const crewKeys = new Set(
        s.credits
          .filter((r) => r.kind === "crew" && r.choice.kind === "existing")
          .map((r) => `${r.choice.kind === "existing" ? r.choice.match.id : ""} ${r.role.trim().toLowerCase()}`),
      );
      const crew = c.crew.filter((r) => !crewKeys.has(`${r.choice.kind === "existing" ? r.choice.match.id : ""} ${r.role.toLowerCase()}`));
      // Blank crew rows give way to the copied team
      const kept = s.credits.filter((r) => r.kind === "cast" || r.role.trim() || r.person.trim());
      return {
        ...s,
        ...(c.location && { location: { ...s.location, query: c.location.label, choice: { kind: "existing", match: c.location }, editing: false } }),
        credits: [...kept.filter((r) => r.kind === "crew"), ...crew, ...kept.filter((r) => r.kind === "cast")],
        schedule: c.slots.length ? { from: c.label, slots: c.slots } : undefined,
      };
    });
    if (c.location) setAutoVenue(null);
    if (c.slots.length) openSection("times");
    if (c.crew.length) openSection("credits");
  }

  function undoCopy() {
    if (!beforeCopy) return;
    setState(beforeCopy.state);
    setOpen(beforeCopy.open);
    setBeforeCopy(null);
  }

  // The copied weekly times, on every matching day from opening to closing
  function fillSchedule() {
    const sched = state.schedule;
    if (!sched || !state.openingDate || !state.closingDate || state.closingDate < state.openingDate) return;
    const existing = new Set(state.performances.map((p) => `${p.date} ${p.time}`));
    const added: Performance[] = [];
    for (let d = state.openingDate; d <= state.closingDate && added.length < 200; d = addDays(d, 1)) {
      const [y, m, day] = d.split("-").map(Number);
      const weekday = new Date(Date.UTC(y, m - 1, day)).getUTCDay();
      for (const slot of sched.slots.filter((x) => x.weekday === weekday)) {
        if (existing.has(`${d} ${slot.time}`)) continue;
        added.push({ id: newId(), date: d, time: slot.time, label: slot.label });
      }
    }
    update((s) => ({ ...s, performances: [...s.performances, ...added].sort(byDateTime), schedule: undefined }));
    setNotice(
      added.length
        ? `Added ${added.length} ${added.length === 1 ? "performance" : "performances"}.`
        : "No performance days fall between the opening and closing dates.",
    );
  }
  const summary = summarize(state);
  const title = displayTitle(state);

  // An existing show: list its known roles as "not cast yet" (cast rows
  // without a person). Rows that already name someone stay; empty rows are
  // replaced, and roles already filled aren't repeated.
  async function prefillRoles(show: Match) {
    const { data } = await createClient()
      .from("show_characters")
      .select("name, sort_order")
      .eq("show_id", show.id)
      .order("sort_order")
      .order("name");
    const names = (data ?? []).map((c) => c.name);
    if (!names.length) return;
    const merge = (credits: CreditRow[]) => {
      const keep = credits.filter((c) => c.kind === "crew" || c.person.trim());
      const used = new Set(keep.filter((c) => c.kind === "cast").map((c) => c.role.trim().toLowerCase()));
      return { keep, roles: names.filter((n) => !used.has(n.toLowerCase())) };
    };
    const added = merge(state.credits).roles.length; // for the message; the update below uses the latest rows
    update((s) => {
      const { keep, roles } = merge(s.credits);
      return { ...s, credits: [...keep, ...roles.map((role) => ({ ...emptyCredit("cast"), role }))] };
    });
    if (added && open.includes("credits")) {
      setNotice(
        `Listed ${added} ${added === 1 ? "role" : "roles"} from ${show.label} under Cast. Press “Add person” beside each one you know; the rest stay “not cast yet”.`,
      );
    }
  }

  // A company picked from the list: fill in the venue it uses most, unless
  // a location is already chosen. One less thing to look up.
  async function fillUsualVenue(company: Match) {
    const { data } = await createClient()
      .from("productions")
      .select("location:locations(id, slug, name, street_address, town, state)")
      .eq("organization_id", company.id)
      .not("location_id", "is", null);
    const tally = new Map<string, { n: number; loc: NonNullable<NonNullable<typeof data>[number]["location"]> }>();
    for (const r of data ?? []) {
      if (!r.location) continue;
      const t = tally.get(r.location.id) ?? { n: 0, loc: r.location };
      t.n++;
      tally.set(r.location.id, t);
    }
    const top = [...tally.values()].sort((a, b) => b.n - a.n)[0]?.loc;
    if (!top) return;
    const match: Match = {
      id: top.id,
      slug: top.slug,
      label: top.name,
      detail: [top.street_address, top.town, top.state].filter(Boolean).join(", "),
    };
    // Picking the company doesn't touch the location, so this is still current
    if (state.location.choice.kind !== "none" || state.location.query.trim()) return;
    update((s) =>
      s.location.choice.kind !== "none" || s.location.query.trim()
        ? s
        : { ...s, location: { ...s.location, query: match.label, choice: { kind: "existing", match }, editing: false } },
    );
    setAutoVenue({ id: top.id, company: company.label });
  }

  // ----- performances -----
  const setPerformance = (id: string, patch: Partial<Performance>) =>
    update((s) => ({ ...s, performances: s.performances.map((p) => (p.id === id ? { ...p, ...patch } : p)) }));

  function addPerformance() {
    update((s) => {
      const last = [...s.performances].sort(byDateTime).at(-1);
      const date = last?.date ? addDays(last.date, 1) : s.openingDate || "";
      return {
        ...s,
        performances: [...s.performances, { id: newId(), date, time: last?.time ?? "19:30", label: "", editing: true }],
      };
    });
  }

  function repeatWeekly() {
    const done = state.performances.filter((p) => p.date && p.time).sort(byDateTime);
    if (!done.length) {
      setNotice("Add the first week’s performances, then use Repeat weekly.");
      return;
    }
    const firstWeekEnd = addDays(done[0].date, 6);
    const lastDate = done.at(-1)!.date;
    const week = done.filter((p) => p.date <= firstWeekEnd);
    const until = state.closingDate || addDays(lastDate, 7);
    const existing = new Set(done.map((p) => `${p.date} ${p.time}`));
    const added: Performance[] = [];
    for (let offset = 7; offset <= 7 * 52; offset += 7) {
      const batch = week.map((p) => ({ ...p, date: addDays(p.date, offset) })).filter((p) => p.date <= until);
      if (!batch.length) break;
      for (const p of batch) {
        if (existing.has(`${p.date} ${p.time}`)) continue;
        existing.add(`${p.date} ${p.time}`);
        added.push({
          id: newId(),
          date: p.date,
          time: p.time,
          label: p.label === "Matinee" ? "Matinee" : "",
          ...(p.locationId && { locationId: p.locationId }),
        });
      }
    }
    if (!added.length) {
      setNotice(
        state.closingDate
          ? "Every week up to the closing date is already listed."
          : "Set a closing date to repeat the schedule up to it.",
      );
      return;
    }
    setNotice(`Added ${added.length} ${added.length === 1 ? "performance" : "performances"}.`);
    update((s) => ({ ...s, performances: [...s.performances, ...added].sort(byDateTime) }));
  }

  // ----- submit / draft -----
  function onSubmit() {
    const { problems: found } = buildBundle(state);
    setProblems(found);
    if (found.length) return;
    startTransition(async () => {
      // Started from a link: a draft saved earlier is for something else, so keep it
      const result = await submitProduction(state, addingTo || fresh);
      if (result.ok) {
        setPublished(result.published ?? null);
        setHeldBack(!!result.heldBack);
        setSubmitted(result.submissionId ?? "");
        window.scrollTo({ top: 0 });
      } else {
        setProblems(result.problems);
      }
    });
  }

  function onSaveDraft() {
    startTransition(async () => {
      const result = await saveDraft(state);
      if (result.ok) setNotice(`Draft saved at ${new Date(result.savedAt!).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.`);
      else setProblems(result.problems);
    });
  }

  function startOver() {
    startTransition(async () => {
      await discardDraft();
      setState(emptyFormState(defaultYear));
      setOpen([]);
      setBeforeCopy(null);
      setProblems([]);
      setNotice(null);
      setSubmitted(null);
      setPublished(null);
      setHeldBack(false);
    });
  }

  if (submitted !== null && published) {
    return (
      <div className="flex max-w-[720px] flex-col gap-8">
        <div className="callout flex flex-col gap-4" role="status">
          <h2 className="heading">It’s Live</h2>
          <p className="m-0 text-[28px] font-extrabold leading-[1.1] tracking-[-0.02em]">{title}</p>
          <div className="flex flex-wrap gap-2.5">
            {published.slug && (
              <Link href={`/production/${published.slug}`} className={pillDark}>
                View Production
              </Link>
            )}
            <button type="button" className={pillLight} onClick={startOver}>
              Add Another Production
            </button>
          </div>
        </div>
        {submitted && <ShareWithCast submissionId={submitted} title={title} live />}
      </div>
    );
  }

  if (submitted !== null) {
    return (
      <div className="flex max-w-[720px] flex-col gap-8">
        <div className="callout flex flex-col gap-4" role="status">
          <h2 className="heading">Submitted</h2>
          <p className="m-0 text-[28px] font-extrabold leading-[1.1] tracking-[-0.02em]">{title}</p>
          <p className="m-0 text-muted">
            {heldBack
              ? "We couldn’t publish it right away, so a moderator will review it. Once it’s approved, it goes live."
              : "Thanks! A moderator will review your submission. Once it’s approved, the production and everyone in it go live, and you earn points."}
          </p>
          <div className="flex flex-wrap gap-2.5">
            <button type="button" className={pillDark} onClick={startOver}>
              Add Another Production
            </button>
            <Link href="/submissions" className={pillLight}>
              Your Submissions
            </Link>
          </div>
        </div>
        {submitted && <ShareWithCast submissionId={submitted} title={title} />}
      </div>
    );
  }

  // Resubmitting left-out items: they join this live production
  const live = state.existingProduction;

  const performancesBlock = (
          <div className="flex flex-col gap-2">
            <datalist id="performance-labels">
              <option value="Opening night" />
              <option value="Matinee" />
              <option value="Preview" />
              <option value="Closing" />
            </datalist>
            {state.performances.map((p) =>
              p.editing ? (
                <div key={p.id} className="flex flex-col gap-2.5 border-b border-rule py-3.5">
                  <div className="grid grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-2.5">
                    <SmallInput label="Date" type="date" value={p.date} onChange={(date) => setPerformance(p.id, { date })} />
                    <SmallInput label="Time" type="time" value={p.time} onChange={(time) => setPerformance(p.id, { time })} />
                    <SmallInput label="Label" optional list="performance-labels" placeholder="Matinee" value={p.label} onChange={(label) => setPerformance(p.id, { label })} />
                  </div>
                  {state.multiVenue && (
                    <div className="flex flex-col gap-1">
                      <span className="text-[15px] font-semibold">Venue</span>
                      <VenueSelect
                        value={p.locationId ?? ""}
                        venues={venues}
                        label="Venue for this performance"
                        emptyLabel="Same as the main venue"
                        onChange={(locationId) => setPerformance(p.id, { locationId: locationId || undefined })}
                        className={smallField}
                      />
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2.5">
                    <button
                      type="button"
                      className={pillDark}
                      onClick={() =>
                        update((s) => ({
                          ...s,
                          performances: s.performances.map((x) => (x.id === p.id ? { ...x, editing: false } : x)).sort(byDateTime),
                        }))
                      }
                    >
                      Done
                    </button>
                    <button
                      type="button"
                      className={pillLight}
                      onClick={() => update((s) => ({ ...s, performances: s.performances.filter((x) => x.id !== p.id) }))}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ) : (
                <div key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-rule py-1">
                  <button
                    type="button"
                    onClick={() => setPerformance(p.id, { editing: true })}
                    className="flex-[1_1_180px] cursor-pointer border-0 bg-transparent p-0 text-left text-base text-ink"
                    aria-label={`Edit performance: ${formatPerformance(p)}`}
                  >
                    {formatPerformance(p)}
                  </button>
                  {p.label && (
                    <span className="text-sm font-semibold text-muted">{p.label}</span>
                  )}
                  {state.multiVenue && p.locationId && (
                    <span className="text-sm text-muted">at {venues.find((v) => v.id === p.locationId)?.name ?? "another venue"}</span>
                  )}
                  <button
                    type="button"
                    aria-label="Remove this performance"
                    onClick={() => update((s) => ({ ...s, performances: s.performances.filter((x) => x.id !== p.id) }))}
                    className="flex h-11 w-11 cursor-pointer items-center justify-center border-0 bg-transparent"
                  >
                    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#5E5E5E" strokeWidth="2" strokeLinecap="round">
                      <path d="M6 6l12 12M18 6L6 18" />
                    </svg>
                  </button>
                </div>
              ),
            )}
            {state.performances.length > 0 && (
              <label className="flex min-h-11 cursor-pointer items-start gap-2.5 pt-1 text-[15px]">
                <input
                  type="checkbox"
                  checked={!!state.multiVenue}
                  onChange={(e) =>
                    update((s) => ({
                      ...s,
                      multiVenue: e.target.checked,
                      // Opening the venue choice on every row makes it easy to set
                      performances: s.performances.map((p) => ({ ...p, editing: e.target.checked ? true : p.editing })),
                    }))
                  }
                  className="mt-0.5 h-5 w-5 flex-none accent-ink"
                />
                <span>
                  Some performances are at a different venue{" "}
                  <span className="text-muted">(for example, a touring show)</span>
                </span>
              </label>
            )}
            {state.schedule && (
              <div className="flex flex-col gap-1.5 border-b border-rule pb-3.5">
                <button
                  type="button"
                  className={`${pillDark} self-start`}
                  disabled={!state.openingDate || !state.closingDate}
                  onClick={fillSchedule}
                >
                  Fill In {state.schedule.slots.map(slotText).join(" · ")}
                </button>
                {(!state.openingDate || !state.closingDate) && (
                  <span className="text-[15px] text-muted">Set the opening and closing dates first.</span>
                )}
              </div>
            )}
            <div className="flex flex-wrap gap-x-5 gap-y-1">
              <button type="button" className={linkButton} onClick={addPerformance}>
                + Add a performance
              </button>
              <button type="button" className={linkButton} onClick={repeatWeekly}>
                + Repeat weekly
              </button>
            </div>
          </div>
  );

  return (
    <div className="flex flex-wrap items-start gap-7">
      <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-5">
        {live && (
          <section
            className="callout flex flex-col gap-3"
            aria-labelledby="s-live"
          >
            <h2 id="s-live" className="heading">Adding to a Live Production</h2>
            <p className="m-0 text-[28px] font-extrabold leading-[1.1] tracking-[-0.02em]">{live.label}</p>
            <p className="m-0 text-[15px] text-muted">
              {state.resubmissionOf
                ? "These are the items a moderator didn’t approve last time. Fix what’s needed and submit them again; once approved they’re added to this production."
                : "Add anyone missing from the cast or creative team, more performance dates, or a poster. Fill in only what you know; a moderator reviews it, then it’s added to this production."}
            </p>
          </section>
        )}

        {!live && fresh && orgId && !beforeCopy && <CopyFromPast orgId={orgId} onCopy={applyCopy} />}
        {beforeCopy && (
          <p role="status" className="callout m-0 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>{beforeCopy.message}</span>
            <button type="button" className={linkButton} onClick={undoCopy}>
              Undo
            </button>
          </p>
        )}

        {/* 1 · The show */}
        {!live && (
        <section className={card} aria-labelledby="s-show">
          <h2 id="s-show" className="heading">1 · The Show</h2>
          <div className="flex flex-col gap-1.5">
            <TypeAhead
              kind="shows"
              noun="show"
              label="Show title"
              query={state.show.query}
              choice={state.show.choice}
              onQueryChange={(query) =>
                update((s) => ({ ...s, show: { ...s.show, query, choice: { kind: "none" }, editing: true } }))
              }
              onPick={(match) => {
                // A different show: its roles replace any listed for the last one
                update((s) => ({
                  ...s,
                  show: { ...s.show, query: match.label, choice: { kind: "existing", match } },
                  ...(s.auditions && { auditions: { ...s.auditions, roles: [] } }),
                }));
                void prefillRoles(match);
              }}
              onAddNew={() => update((s) => ({ ...s, show: { ...s.show, choice: { kind: "new" } } }))}
              onLeaveUnresolved={(matches) => {
                if (!matches.length) update((s) => ({ ...s, show: { ...s.show, choice: { kind: "new" } } }));
              }}
            />
            {state.show.choice.kind === "existing" && (
              <PickedLine
                match={state.show.choice.match}
                onChange={() => update((s) => ({ ...s, show: { ...s.show, choice: { kind: "none" } } }))}
              />
            )}
            {state.show.choice.kind === "new" && state.show.editing === false && (
              <NewSummary
                badge="New show"
                details={[versionLabel(state.show.version), SHOW_TYPES.find((t) => t.value === state.show.type)?.label ?? "", state.show.subtitle]
                  .filter((x) => x.trim())
                  .join(" · ")}
                onEdit={() => update((s) => ({ ...s, show: { ...s.show, editing: true } }))}
              />
            )}
            {state.show.choice.kind === "new" && state.show.editing !== false && (
              <NewPanel
                badge="New show"
                note="Not in the database yet. A few details:"
                onDone={() => update((s) => ({ ...s, show: { ...s.show, editing: false } }))}
                doneHint={state.show.type ? undefined : "Choose a type first."}
              >
                <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3">
                  <div className="flex min-w-0 flex-col gap-1">
                    <label htmlFor="f-show-type" className="text-[15px] font-semibold">Type</label>
                    <select
                      id="f-show-type"
                      value={state.show.type}
                      onChange={(e) => update((s) => ({ ...s, show: { ...s.show, type: e.target.value as ShowType } }))}
                      className={smallField}
                    >
                      <option value="">Choose…</option>
                      {SHOW_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>{t.label}</option>
                      ))}
                    </select>
                  </div>
                  <SmallInput
                    label="Subtitle"
                    optional
                    placeholder="e.g. The Broadway Musical"
                    value={state.show.subtitle}
                    onChange={(subtitle) => update((s) => ({ ...s, show: { ...s.show, subtitle } }))}
                  />
                </div>
                <SmallInput
                  label="Authors"
                  optional
                  placeholder="e.g. Book by Allan Knee · Music by Jason Howland"
                  value={state.show.authors ?? ""}
                  onChange={(authors) => update((s) => ({ ...s, show: { ...s.show, authors } }))}
                />
                <SameTitleVersions
                  title={state.show.query}
                  version={state.show.version ?? ""}
                  otherId={state.show.otherId}
                  otherVersion={state.show.otherVersion ?? ""}
                  onChange={(v) => update((s) => ({ ...s, show: { ...s.show, ...v } }))}
                />
              </NewPanel>
            )}
          </div>
        </section>
        )}

        {/* 2 · Company and location */}
        {!live?.hasLocation && (
        <section className={card} aria-labelledby="s-org">
          <h2 id="s-org" className="heading">{live ? "Location" : "2 · Company and Location"}</h2>
          {!live && (
          <div className="flex flex-col gap-1.5">
            <TypeAhead
              kind="organizations"
              noun="company"
              label="Theater company"
              query={state.organization.query}
              choice={state.organization.choice}
              onQueryChange={(query) =>
                update((s) => ({ ...s, organization: { ...s.organization, query, choice: { kind: "none" }, editing: true } }))
              }
              onPick={(match) => {
                update((s) => ({ ...s, organization: { ...s.organization, query: match.label, choice: { kind: "existing", match } } }));
                void fillUsualVenue(match);
              }}
              onAddNew={() => update((s) => ({ ...s, organization: { ...s.organization, choice: { kind: "new" } } }))}
              onLeaveUnresolved={(matches) => {
                if (!matches.length) update((s) => ({ ...s, organization: { ...s.organization, choice: { kind: "new" } } }));
              }}
            />
            {state.organization.choice.kind === "existing" && (
              <PickedLine
                match={state.organization.choice.match}
                onChange={() => update((s) => ({ ...s, organization: { ...s.organization, choice: { kind: "none" } } }))}
              />
            )}
            {state.organization.choice.kind === "new" && state.organization.editing === false && (
              <NewSummary
                badge="New company"
                details={[state.organization.town, state.organization.website.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "")]
                  .filter((x) => x.trim())
                  .join(" · ")}
                onEdit={() => update((s) => ({ ...s, organization: { ...s.organization, editing: true } }))}
              />
            )}
            {state.organization.choice.kind === "new" && state.organization.editing !== false && (
              <NewPanel
                badge="New company"
                note="Not in the database yet. A few details:"
                onDone={() => update((s) => ({ ...s, organization: { ...s.organization, editing: false } }))}
              >
                <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3">
                  <TownField
                    value={state.organization.town}
                    onChange={(town) => update((s) => ({ ...s, organization: { ...s.organization, town } }))}
                  />
                  <SmallInput
                    label="Website"
                    optional
                    type="url"
                    placeholder="https://"
                    value={state.organization.website}
                    onChange={(website) => update((s) => ({ ...s, organization: { ...s.organization, website } }))}
                  />
                </div>
                <div className="callout flex flex-col gap-2 text-[15px]">
                  <span>
                    <strong>{SITE_NAME} covers {SERVICE_AREA} for now.</strong> Please only add companies that perform there,
                    so the site stays local. Companies elsewhere in Massachusetts or in neighboring states will be declined.
                  </span>
                  <label className="flex cursor-pointer items-start gap-2.5 font-semibold">
                    <input
                      type="checkbox"
                      checked={!!state.organization.inArea}
                      onChange={(e) => update((s) => ({ ...s, organization: { ...s.organization, inArea: e.target.checked } }))}
                      className="mt-0.5 h-5 w-5 flex-none accent-ink"
                    />
                    This company performs in {SERVICE_AREA}.
                  </label>
                </div>
              </NewPanel>
            )}
          </div>
          )}

          <div className="flex flex-col gap-1.5">
            <TypeAhead
              kind="locations"
              noun="location"
              label="Location"
              query={state.location.query}
              choice={state.location.choice}
              onQueryChange={(query) =>
                update((s) => ({ ...s, location: { ...s.location, query, choice: { kind: "none" }, editing: true } }))
              }
              onPick={(match) =>
                update((s) => ({ ...s, location: { ...s.location, query: match.label, choice: { kind: "existing", match } } }))
              }
              onAddNew={() =>
                update((s) => ({
                  ...s,
                  location: { ...s.location, choice: { kind: "new" }, editing: true, town: s.location.town || s.organization.town },
                }))
              }
              onLeaveUnresolved={(matches) => {
                if (!matches.length)
                  update((s) => ({
                    ...s,
                    location: { ...s.location, choice: { kind: "new" }, editing: true, town: s.location.town || s.organization.town },
                  }));
              }}
            />
            {state.location.choice.kind === "existing" && (
              <PickedLine
                match={state.location.choice.match}
                onChange={() => update((s) => ({ ...s, location: { ...s.location, choice: { kind: "none" } } }))}
              />
            )}
            {state.location.choice.kind === "existing" && autoVenue?.id === state.location.choice.match.id && (
              <p className="m-0 text-sm text-muted">
                Filled in because {autoVenue.company} usually performs here. Change it if this production is somewhere else.
              </p>
            )}
            {state.location.choice.kind === "new" &&
              (state.location.editing ? (
                <NewPanel
                  badge="New location"
                  note="Not in the database yet. Where is it?"
                  onDone={() => update((s) => ({ ...s, location: { ...s.location, editing: false } }))}
                >
                  <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3">
                    <SmallInput
                      label="Street address"
                      optional
                      placeholder="Number and street, e.g. 2 Scout Road"
                      value={state.location.address}
                      onChange={(address) => update((s) => ({ ...s, location: { ...s.location, address } }))}
                    />
                    <TownField
                      value={state.location.town}
                      onChange={(town) => update((s) => ({ ...s, location: { ...s.location, town } }))}
                    />
                  </div>
                </NewPanel>
              ) : (
                <NewSummary
                  badge="New location"
                  details={[state.location.address, state.location.town, "MA"].filter((x) => x.trim()).join(", ")}
                  onEdit={() => update((s) => ({ ...s, location: { ...s.location, editing: true } }))}
                />
              ))}
          </div>
        </section>
        )}

        {!live && !fresh && orgId && !beforeCopy && <CopyFromPast orgId={orgId} onCopy={applyCopy} />}

        {/* 3 · When */}
        <section className={card} aria-labelledby="s-when">
          <h2 id="s-when" className="heading">{live ? "Performances" : "3 · When"}</h2>
          {!live && (
          <>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-3">
            <div className="flex min-w-0 flex-col gap-1">
              <label htmlFor="f-open" className="font-semibold">Opening</label>
              <input
                id="f-open"
                type="date"
                value={state.openingDate}
                onChange={(e) => update((s) => ({ ...s, openingDate: e.target.value }))}
                className={largeField}
              />
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <label htmlFor="f-close" className="font-semibold">Closing</label>
              <input
                id="f-close"
                type="date"
                value={state.closingDate}
                min={state.openingDate || undefined}
                onChange={(e) => update((s) => ({ ...s, closingDate: e.target.value }))}
                className={largeField}
              />
            </div>
            {/* The year comes from the dates; only asked for when there are none */}
            {!datedYear(state) && (
              <div className="flex min-w-0 flex-col gap-1">
                <label htmlFor="f-year" className="font-semibold">
                  Year <span className="font-normal text-muted">(if you don’t know the dates)</span>
                </label>
                <input
                  id="f-year"
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  value={state.year}
                  onChange={(e) => update((s) => ({ ...s, year: e.target.value.replace(/\D/g, "") }))}
                  className={largeField}
                />
              </div>
            )}
          </div>
          <p className="m-0 text-sm text-muted" aria-live="polite">
            This production will appear as <strong className="text-ink">{title}</strong>.
          </p>
          <SmallInput
            label="Tickets link"
            optional
            type="url"
            placeholder="https://company.org/tickets"
            value={state.ticketUrl ?? ""}
            onChange={(ticketUrl) => update((s) => ({ ...s, ticketUrl }))}
          />
          </>
          )}

          {live && performancesBlock}
        </section>

        {/* Performance times (new productions: an optional section) */}
        {!live && open.includes("times") && (
          <section className={card} aria-labelledby="s-times">
            <h2 id="s-times" className="heading">Performance Times</h2>
            {performancesBlock}
          </section>
        )}

        {/* Auditions (optional, new productions only): dates, details and links */}
        {!live && open.includes("auditions") && (
          <section className={card} aria-labelledby="s-auditions">
            <h2 id="s-auditions" className="heading">Auditions</h2>
            <AuditionFields
              value={state.auditions ?? emptyAuditionDetails()}
              onChange={(auditions) => update((s) => ({ ...s, auditions }))}
              locations={venues}
              defaultLocationId={state.location.choice.kind === "existing" ? state.location.choice.match.id : ""}
              showId={state.show.choice.kind === "existing" ? state.show.choice.match.id : null}
              autoSeed={false}
              showType={state.show.choice.kind === "existing" ? undefined : state.show.type || null}
            />
          </section>
        )}

        {/* Cast and crew: the same lists as a production's edit page */}
        {(live || open.includes("credits")) && (
          <section className={card} aria-labelledby="s-credits">
            <h2 id="s-credits" className="heading">Cast and Crew</h2>
            <FormCredits state={state} update={update} />
          </section>
        )}
        {/* Poster */}
        {(live ? !!state.poster : open.includes("poster")) && (
          <section className={card} aria-labelledby="s-poster">
            <div className="flex flex-col gap-1">
              <h2 id="s-poster" className="heading">Poster</h2>
              <p className="m-0 text-[15px] text-muted">
                The poster’s colors become the production page’s colors. Photos can be added on the production page once
                it’s live.
              </p>
            </div>
            <PosterField value={state.poster ?? null} onChange={(poster) => update((s) => ({ ...s, poster }))} />
          </section>
        )}

        {/* The rest, one tap each, now or after it's live */}
        {!live && open.length < SECTIONS.length && (
          <section className={card} aria-labelledby="s-more">
            <h2 id="s-more" className="heading">Add Now or Later</h2>
            <ul className="m-0 flex list-none flex-col p-0">
              {SECTIONS.filter((k) => !open.includes(k)).map((k) => {
                const roles = k === "credits" ? state.credits.filter((c) => c.kind === "cast" && c.role.trim()).length : 0;
                return (
                  <li key={k} className="border-b border-rule">
                    <button
                      type="button"
                      onClick={() => openSection(k)}
                      className="flex min-h-14 w-full cursor-pointer items-center gap-3 border-0 bg-transparent px-0 text-left text-ink"
                    >
                      <span aria-hidden="true" className="text-[22px] font-semibold leading-none">+</span>
                      <span className="text-[17px] font-semibold">{SECTION_NAMES[k]}</span>
                      {roles > 0 && (
                        <span className="text-[15px] text-muted">
                          {roles} {roles === 1 ? "role" : "roles"} listed
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>

      {/* Your submission */}
      <aside
        aria-labelledby="s-summary"
        className="flex min-w-0 flex-[1_1_300px] flex-col gap-4 border-t-2 border-ink pt-4 lg:sticky lg:top-6"
      >
        <h2 id="s-summary" className="subheading">{publishes ? "My Production" : "My Submission"}</h2>
        <p className="m-0 text-[28px] font-extrabold leading-[1.1] tracking-[-0.02em]">{title}</p>
        <dl className="m-0 flex flex-col">
          <SummaryRow term="Show" value={summary.show} />
          <SummaryRow term="Production" value={summary.production} />
          <SummaryRow term="Company" value={summary.company} />
          <SummaryRow term="Location" value={summary.location} />
          <SummaryRow term="People" value={summary.people} />
          <SummaryRow term="Credits" value={String(summary.credits)} />
          <SummaryRow term="Performances" value={String(summary.performances)} />
          <SummaryRow term="Poster" value={summary.poster} last />
        </dl>
        <p className="m-0 text-sm text-muted">
          {publishes
            ? "This goes live as soon as you publish it."
            : "A moderator reviews new submissions before they go live. You’ll earn points when it’s approved."}
        </p>
        {problems.length > 0 && (
          <div role="alert" className="callout flex flex-col gap-1.5 text-[15px]">
            <strong>Almost there:</strong>
            <ul className="m-0 flex flex-col gap-1 pl-5">
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
        )}
        {notice && (
          <p role="status" className="m-0 text-sm text-muted">
            {notice}
          </p>
        )}
        <button
          type="button"
          disabled={pending}
          onClick={onSubmit}
          className="btn-primary w-full"
        >
          {pending ? "Working…" : publishes ? "Publish" : "Submit for Review"}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={onSaveDraft}
          className="btn-secondary w-full"
        >
          Save Draft
        </button>
        {(initial || notice?.startsWith("Draft saved")) && (
          <button type="button" disabled={pending} onClick={startOver} className={`${linkButton} self-center text-sm`}>
            Discard draft and start over
          </button>
        )}
      </aside>
    </div>
  );
}

function SummaryRow({ term, value, last }: { term: string; value: string; last?: boolean }) {
  const isNew = value === "New" || value === "Added";
  return (
    <div className={`flex justify-between gap-3 py-2.5 ${last ? "" : "border-b border-rule"}`}>
      <dt>{term}</dt>
      <dd className={`m-0 text-right ${isNew ? "font-semibold" : "text-muted"}`}>{value}</dd>
    </div>
  );
}

// ---------------------------------------------------------------------
// Cast and crew: the edit page's lists (one line per person, roles as
// tags, roles not cast yet), kept in the form as one row per role
// ---------------------------------------------------------------------

// Older drafts held several roles in one row ("Mrs. Jefferson, Bohemian"
// or "Understudy - Joanne"); the lists work with one row per role
function oneRolePerRow(rows: CreditRow[]): CreditRow[] {
  return rows.flatMap((r) => {
    if (r.kind === "crew") return r.person.trim() ? [r] : [];
    const read = readUnderstudy(r.role);
    const roles = splitRoles(read.text);
    // A young performer keeps no name, whatever an old draft held
    if (r.young) {
      return roles.map((role, i) => ({ ...emptyCredit("cast", i ? `${r.id}-${i}` : r.id), role, young: true, ...((!!r.understudy || read.understudy) && { understudy: true }) }));
    }
    if (!r.person.trim()) return roles.map((role) => ({ ...emptyCredit("cast"), role }));
    const understudy = !!r.understudy || read.understudy;
    if (roles.length <= 1) return [{ ...r, role: roles[0] ?? r.role.trim(), ...(understudy && { understudy: true }) }];
    return roles.map((role, i) => ({ ...r, id: i ? `${r.id}-${i}` : r.id, role, ...(understudy && { understudy: true }) }));
  });
}

const personKeyOf = (r: CreditRow) =>
  r.choice.kind === "existing" ? `id:${r.choice.match.id}` : `new:${personNameKey(r.person)}`;

function FormCredits({ state, update }: { state: FormState; update: (fn: (s: FormState) => FormState) => void }) {
  // Rows with someone in them (or a young performer, who has no name)
  const named = state.credits.filter((c) => c.person.trim() || (c.young && c.kind === "cast"));
  const notCast = state.credits.filter((c) => c.kind === "cast" && !c.young && !c.person.trim() && c.role.trim());

  const added: CreditAdd[] = named.map((r) =>
    r.young
      ? { kind: "cast" as const, role: r.role, young: true, ...(r.understudy && { understudy: true }) }
      : {
          kind: r.kind,
          role: r.role,
          ...(r.choice.kind === "existing"
            ? { person_id: r.choice.match.id, person_label: r.choice.match.label }
            : { new_name: r.person.trim(), adult_confirmed: r.adultConfirmed }),
          ...(r.understudy && { understudy: true }),
          ...(r.distinct && { distinct: true }),
        },
  );

  const edits: CreditEdits = { removed: new Set(), added, addedRoles: notCast.map((r) => r.role), renamedRoles: {}, removedRoles: new Set() };

  const ops: CreditOps = {
    setRemoved: () => undefined, // nothing is live yet
    addCredits: (adds) =>
      update((s) => {
        const rows = [...s.credits];
        for (const a of adds) {
          // A young performer: the role only, never a name
          if (a.young) {
            rows.push({ ...emptyCredit("cast"), role: a.role, young: true, ...(a.understudy && { understudy: true }) });
            continue;
          }
          const row: CreditRow = {
            ...emptyCredit(a.kind),
            role: a.role,
            person: a.person_label ?? a.new_name ?? "",
            choice: a.person_id ? { kind: "existing", match: { id: a.person_id, slug: "", label: a.person_label ?? "", detail: "" } } : { kind: "new" },
            adultConfirmed: a.person_id ? false : !!a.adult_confirmed,
            ...(a.understudy && { understudy: true }),
            ...(a.distinct && { distinct: true }),
          };
          // The same person in the same role once
          const dupe = rows.some(
            (r) =>
              r.person.trim() && personKeyOf(r) === personKeyOf(row) && r.kind === row.kind && !!r.understudy === !!row.understudy &&
              r.role.toLowerCase() === row.role.toLowerCase(),
          );
          if (!dupe) rows.push(row);
        }
        return { ...s, credits: rows };
      }),
    removeAdded: (indexes) => {
      const ids = new Set(indexes.map((i) => named[i]?.id));
      update((s) => ({ ...s, credits: s.credits.filter((c) => !ids.has(c.id)) }));
    },
    addRoles: (names) =>
      update((s) => {
        const have = new Set(s.credits.filter((c) => c.kind === "cast").map((c) => c.role.trim().toLowerCase()));
        const fresh = names.filter((n) => !have.has(n.toLowerCase()));
        return { ...s, credits: [...s.credits, ...fresh.map((role) => ({ ...emptyCredit("cast"), role }))] };
      }),
    removeAddedRole: (i) => {
      const id = notCast[i]?.id;
      update((s) => ({ ...s, credits: s.credits.filter((c) => c.id !== id) }));
    },
    renameRole: () => undefined,
    toggleRemoveRole: () => undefined,
  };

  return (
    <div className="flex flex-col gap-8">
      <CastEditor fresh showTitle={state.show.query.trim() || "this show"} credits={[]} roles={[]} edits={edits} ops={ops} />
      <CrewEditor fresh credits={[]} edits={edits} ops={ops} />
    </div>
  );
}
