"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { lookup, type LookupKind } from "@/app/add/TypeAhead";
import { SHOW_TYPES, type Match } from "@/lib/submission";
import { cleanVersion, matchWithVersion, splitVersion, titleWithVersion } from "@/lib/show-version";
import {
  hasChanges,
  performanceText,
  type Changes,
  type CreditAdd,
  type FieldDef,
  type FieldValue,
  type PageTable,
  type PerformanceEdit,
} from "@/lib/corrections";
import { addShowVersion, submitCorrection } from "@/app/edit/actions";
import { TownPicker } from "@/components/TownPicker";
import { maTown } from "@/lib/ma-towns";
import { CastEditor, CrewEditor, type CreditEdits, type CreditLine, type CreditOps, type RoleLine } from "./CreditsEditor";
import { CROSS, Icon, PENCIL, PLUS, UNDO, changedRow, input, small } from "./ui";
import { OpenEditorsProvider, useOpenEditor, useOpenEditors } from "./OpenEditors";
import { VenueSelect, type VenueOption } from "@/components/VenueSelect";

export type { CreditLine, RoleLine };
// A production's show, for "+ A different version of …" (moderators and the company's team)
export type ShowVersions = { productionId: string; title: string; version: string | null };
// locationId: "" = the production's own venue
export type PerformanceLine = { id: string; date: string; time: string; label: string; cancelled: boolean; locationId: string };

// Plain and clear over stylish: bordered tables with a label column for
// the details, role | person lists for the cast and crew, and buttons
// that say what they do.
const th = "w-[34%] max-w-[220px] border-b border-[#CFCFCF] bg-soft p-3 text-left align-top font-bold md:w-[210px]";
const td = "border-b border-[#CFCFCF] p-3 align-top";

function SectionHeading({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <div className="border-b-2 border-ink pb-2">
      <h2 id={id} className="heading">
        {children}
      </h2>
    </div>
  );
}

export function CorrectionForm({
  table,
  id,
  pagePath,
  fields,
  current,
  labels,
  locked,
  credits,
  performances,
  venues = [],
  roles,
  showTitle,
  isModerator,
  publishesNow = isModerator,
  showVersions,
  focusField,
}: {
  table: PageTable;
  id: string;
  pagePath: string;
  fields: FieldDef[];
  current: Record<string, FieldValue>;
  labels: Record<string, string>;
  locked: Record<string, string>;
  credits?: CreditLine[];
  performances?: PerformanceLine[];
  venues?: VenueOption[];
  roles?: RoleLine[];
  showTitle?: string;
  isModerator: boolean;
  publishesNow?: boolean; // moderators, and people who help run the company
  showVersions?: ShowVersions;
  focusField?: string; // open this field ready to edit
}) {
  // Only what has changed is kept
  const [edits, setEdits] = useState<Record<string, FieldValue>>({});
  const [editLabels, setEditLabels] = useState<Record<string, string>>({});
  const [removedCredits, setRemovedCredits] = useState<Set<string>>(new Set());
  const [addedCredits, setAddedCredits] = useState<CreditAdd[]>([]);
  const [removedPerfs, setRemovedPerfs] = useState<Set<string>>(new Set());
  const [perfChanges, setPerfChanges] = useState<Record<string, PerformanceEdit & { id: string }>>({});
  const [addedPerfs, setAddedPerfs] = useState<PerformanceEdit[]>([]);
  // "Some performances are at a different venue" (on when any already are)
  const [multiVenue, setMultiVenue] = useState(() => !!performances?.some((l) => l.locationId));

  // Turning it off puts every performance back at the main venue
  function setVenues(on: boolean) {
    setMultiVenue(on);
    if (on || !performances) return;
    setAddedPerfs((list) => list.map((p) => ({ ...p, location_id: undefined })));
    setPerfChanges((c) => {
      const next = { ...c };
      for (const l of performances) {
        const now = next[l.id];
        if (now) {
          const { location_id: _drop, ...rest } = now;
          void _drop;
          if (l.locationId) next[l.id] = { ...rest, location_id: "" };
          else next[l.id] = rest;
        } else if (l.locationId) {
          next[l.id] = { id: l.id, date: l.date, time: l.time, label: l.label, cancelled: l.cancelled, location_id: "" };
        }
      }
      return next;
    });
  }
  const [addedRoles, setAddedRoles] = useState<string[]>([]);
  const [renamedRoles, setRenamedRoles] = useState<Record<string, string>>({});
  const [removedRoles, setRemovedRoles] = useState<Set<string>>(new Set());
  const [note, setNote] = useState("");
  const [result, setResult] = useState<"published" | "pending" | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  const changes: Changes = {
    ...(Object.keys(edits).length && { fields: edits }),
    ...(table === "productions" && {
      credits: {
        add: addedCredits,
        // A changed role is a removed tag plus an added one
        remove: [...removedCredits],
      },
      performances: { add: addedPerfs, remove: [...removedPerfs], update: Object.values(perfChanges) },
    }),
    ...(roles && {
      roles: {
        add: addedRoles,
        rename: Object.entries(renamedRoles).map(([rid, name]) => ({ id: rid, name })),
        remove: [...removedRoles],
      },
    }),
  };
  const changed = hasChanges(changes);
  const { registry, unfinished, finishAll } = useOpenEditors();
  const latest = useRef(changes);
  useLayoutEffect(() => {
    latest.current = changes;
  });

  // The cast and crew lists edit these through ops
  const toggle = (set: React.Dispatch<React.SetStateAction<Set<string>>>, key: string) =>
    set((s) => {
      const next = new Set(s);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const creditEdits: CreditEdits = {
    removed: removedCredits,
    added: addedCredits,
    addedRoles,
    renamedRoles,
    removedRoles,
  };
  const ops: CreditOps = {
    setRemoved: (ids, removed) =>
      setRemovedCredits((s) => {
        const next = new Set(s);
        for (const cid of ids) {
          if (removed) next.add(cid);
          else next.delete(cid);
        }
        return next;
      }),
    // A role someone already has (and isn't losing) isn't added again
    addCredits: (a) =>
      setAddedCredits((list) => [
        ...list,
        ...a.filter(
          (x) =>
            !(credits ?? []).some(
              (c) =>
                !removedCredits.has(c.id) &&
                x.person_id === c.personId &&
                c.kind === x.kind &&
                c.understudy === !!x.understudy &&
                c.role.toLowerCase() === x.role.toLowerCase(),
            ),
        ),
      ]),
    removeAdded: (indexes) => setAddedCredits((list) => list.filter((_, j) => !indexes.includes(j))),
    addRoles: (names) =>
      setAddedRoles((list) => {
        // Not twice, and not a role the show already has
        const taken = new Set(
          [...(roles ?? []).filter((r) => !removedRoles.has(r.id)).map((r) => renamedRoles[r.id] ?? r.name), ...list].map((n) => n.toLowerCase()),
        );
        const fresh: string[] = [];
        for (const n of names) {
          if (!taken.has(n.toLowerCase())) {
            taken.add(n.toLowerCase());
            fresh.push(n);
          }
        }
        return [...list, ...fresh];
      }),
    removeAddedRole: (i) => setAddedRoles((list) => list.filter((_, j) => j !== i)),
    renameRole: (rid, name, original) =>
      setRenamedRoles((r) => {
        const next = { ...r };
        if (!name || name === original) delete next[rid];
        else next[rid] = name;
        return next;
      }),
    toggleRemoveRole: (rid) => toggle(setRemovedRoles, rid),
  };

  function submit() {
    setError("");
    // Boxes still open count too, as if Done had been pressed
    if (!finishAll()) {
      setError("Finish or cancel the change you still have open.");
      document.querySelector("[data-problem]")?.scrollIntoView({ block: "center" });
      return;
    }
    const ready = latest.current;
    if (!hasChanges(ready) && !note.trim()) {
      setError("Nothing has changed yet. Change something above, or write a note for the moderator.");
      return;
    }
    start(async () => {
      const r = await submitCorrection(table, id, ready, note, pagePath);
      if (r.ok) {
        setResult(r.published ? "published" : "pending");
        window.scrollTo({ top: 0 });
      } else setError(r.error);
    });
  }

  if (result) {
    return (
      <div role="status" className="callout flex flex-col gap-3">
        <strong className="text-lg">{result === "published" ? "Changes saved." : "Thanks! Your changes were sent."}</strong>
        <span>
          {result === "published"
            ? "They’re live on the page now."
            : "A moderator will review it. You’ll see it on the page once it’s approved, and you’ll earn points."}
        </span>
        <Link href={pagePath} className="btn-primary self-start">
          Back to the page
        </Link>
      </div>
    );
  }

  return (
    <OpenEditorsProvider value={registry}>
      <div className="flex flex-col gap-10">
        {/* Details */}
        {fields.length > 0 && (
          <section aria-labelledby="details-h" className="flex flex-col gap-3">
            <SectionHeading id="details-h">Details</SectionHeading>
            <table className="w-full border-collapse border border-[#CFCFCF] text-[15px]">
              <tbody>
                {fields.map((f) => (
                  <FieldRow
                    key={f.key}
                    field={f}
                    autoOpen={f.key === focusField}
                    value={f.key in edits ? edits[f.key] : current[f.key]}
                    display={f.key in editLabels ? editLabels[f.key] : labels[f.key]}
                    original={current[f.key]}
                    originalDisplay={labels[f.key]}
                    changed={f.key in edits}
                    locked={locked[f.key]}
                    showVersions={f.input === "show" ? showVersions : undefined}
                    onChange={(v, label) => {
                      const same = (v ?? "") === (current[f.key] ?? "");
                      setEdits((e) => {
                        const next = { ...e };
                        if (same) delete next[f.key];
                        else next[f.key] = v;
                        return next;
                      });
                      if (label !== undefined) setEditLabels((l) => ({ ...l, [f.key]: label }));
                    }}
                    onUndo={() =>
                      setEdits((e) => {
                        const next = { ...e };
                        delete next[f.key];
                        return next;
                      })
                    }
                  />
                ))}
              </tbody>
            </table>
          </section>
        )}

        {/* Cast: the show's roles and who plays them (a show's page lists just the roles) */}
        {roles && (
          <CastEditor
            showTitle={showTitle ?? "this show"}
            credits={credits ?? []}
            roles={roles}
            rolesOnly={!credits}
            canConvert={isModerator && !!credits}
            edits={creditEdits}
            ops={ops}
          />
        )}

        {credits && <CrewEditor credits={credits} edits={creditEdits} ops={ops} />}

        {performances && (
          <section aria-labelledby="performances-h" className="flex flex-col gap-3">
            <SectionHeading id="performances-h">Performances</SectionHeading>
            <label className="flex min-h-11 cursor-pointer items-start gap-2.5 text-[15px]">
              <input type="checkbox" checked={multiVenue} onChange={(e) => setVenues(e.target.checked)} className="mt-0.5 h-5 w-5 flex-none accent-ink" />
              <span>
                Some performances are at a different venue <span className="text-muted">(for example, a touring show)</span>
              </span>
            </label>
            <table className="w-full border-collapse border border-[#CFCFCF] text-[15px]">
              <tbody>
                <PerformancesRow
                  lines={performances}
                  removed={removedPerfs}
                  changes={perfChanges}
                  added={addedPerfs}
                  venues={multiVenue ? venues : null}
                  onToggleRemove={(pid) => toggle(setRemovedPerfs, pid)}
                  onChange={(p, original) =>
                    setPerfChanges((c) => {
                      const next = { ...c };
                      const same =
                        p.date === original.date &&
                        p.time === original.time &&
                        p.label === original.label &&
                        !!p.cancelled === original.cancelled &&
                        (p.location_id ?? original.locationId) === original.locationId;
                      if (same) delete next[p.id];
                      else next[p.id] = p;
                      return next;
                    })
                  }
                  onAdd={(p) => setAddedPerfs((list) => [...list, p])}
                  onRemoveAdded={(i) => setAddedPerfs((list) => list.filter((_, j) => j !== i))}
                />
              </tbody>
            </table>
          </section>
        )}

        <section aria-labelledby="note-h" className="flex flex-col gap-3">
          <SectionHeading id="note-h">Notes to Moderator</SectionHeading>
          <label htmlFor="note" className="text-[15px] text-muted">
            Where does this come from? A program, a website link, a cast list…
          </label>
          <textarea id="note" rows={4} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} className="field w-full max-w-[620px] p-3" />
        </section>

        {/* Save stays in reach while scrolling */}
        <div className="sticky bottom-0 z-10 -mx-4 flex flex-col gap-2 border-t border-[#CFCFCF] bg-page px-4 py-3 shadow-[0_-6px_18px_rgba(0,0,0,0.06)] md:-mx-8 md:px-8">
          {error && (
            <p role="alert" className="callout m-0 font-semibold">
              {error}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" disabled={pending} onClick={submit} className="btn-primary min-h-11">
              {pending ? "Sending…" : publishesNow ? "Save Changes" : "Submit Changes"}
            </button>
            <Link href={pagePath} className="font-semibold">
              Cancel
            </Link>
            <span className="text-sm text-muted" aria-live="polite">
              {changed ? "Changes are highlighted in yellow." : unfinished ? "" : "No changes yet."}
            </span>
          </div>
        </div>
      </div>
    </OpenEditorsProvider>
  );
}

// ---------------------------------------------------------------------
// One field: shows the value with an Edit button; while editing, an input
// ---------------------------------------------------------------------
function show(value: FieldValue, display?: string) {
  if (display) return display;
  if (value === null || value === "") return null;
  const v = String(value);
  // Dates read as "Fri, Oct 30, 2026"
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) {
    return new Date(`${v}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  }
  return v;
}

function FieldRow({
  field,
  autoOpen = false,
  value,
  display,
  original,
  originalDisplay,
  changed,
  locked,
  showVersions,
  onChange,
  onUndo,
}: {
  field: FieldDef;
  autoOpen?: boolean;
  value: FieldValue;
  display?: string;
  original: FieldValue;
  originalDisplay?: string;
  changed: boolean;
  locked?: string;
  showVersions?: ShowVersions;
  onChange: (v: FieldValue, label?: string) => void;
  onUndo: () => void;
}) {
  const [editing, setEditing] = useState(autoOpen && !locked);
  const [draft, setDraft] = useState<string>(value === null ? "" : String(value));
  const [draftLabel, setDraftLabel] = useState<string | undefined>(display);
  const [problem, setProblem] = useState("");
  const shown = show(
    value,
    field.input === "showType"
      ? SHOW_TYPES.find((t) => t.value === value)?.label
      : field.input === "select" && value !== null
        ? (field.options?.find((o) => o.value === String(value))?.label ?? display)
        : display,
  );
  const inputId = `f-${field.key}`;
  // Opened from a "Fix" link: bring the field into view and put the cursor in it
  useEffect(() => {
    if (!autoOpen) return;
    const el = document.getElementById(inputId);
    el?.scrollIntoView({ block: "center" });
    el?.focus({ preventScroll: true });
  }, [autoOpen, inputId]);

  function done(): boolean {
    const { value: v, problem: found } = cleanFieldValue(field, draft);
    setProblem(found);
    if (found) return false;
    if (field.required && v === null) return false;
    onChange(v, field.input === "company" || field.input === "venue" || field.input === "show" ? draftLabel : undefined);
    setEditing(false);
    return true;
  }
  useOpenEditor(editing && draft !== (value === null ? "" : String(value)), done);

  return (
    <tr className={changed ? changedRow : ""}>
      <th scope="row" className={th}>
        <label htmlFor={editing ? inputId : undefined}>{field.label}</label>
        {field.hint && <span className="mt-1 block text-sm font-normal text-muted">{field.hint}</span>}
      </th>
      <td className={td}>
        {locked ? (
          <span>
            {shown ?? <span className="text-muted">—</span>} <span className="text-sm text-muted">({locked})</span>
          </span>
        ) : editing ? (
          <div className="flex flex-col gap-2">
            <FieldInputBox field={field} id={inputId} value={draft} label={draftLabel} onValue={setDraft} onLabel={setDraftLabel} showVersions={showVersions} />
            {field.required && !draft.trim() && <span data-problem className="text-sm font-semibold">This can’t be left empty.</span>}
            {problem && (
              <span role="alert" data-problem className="text-sm font-semibold">
                {problem}
              </span>
            )}
            <div className="flex gap-2">
              <button type="button" onClick={done} className={small}>
                Done
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraft(value === null ? "" : String(value));
                  setDraftLabel(display);
                  setEditing(false);
                }}
                className={small}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-start gap-x-3 gap-y-1.5">
            <button
              type="button"
              onClick={() => {
                setDraft(value === null ? "" : String(value));
                setDraftLabel(display);
                setEditing(true);
              }}
              aria-label={`Edit ${field.label}`}
              className={small}
            >
              <Icon d={PENCIL} /> Edit
            </button>
            <span className={`min-w-0 flex-1 whitespace-pre-line pt-1.5 ${changed ? "font-bold" : ""}`}>
              {shown ?? <span className="font-normal text-muted">— (empty)</span>}
            </span>
            {changed && (
              <span className="flex w-full flex-wrap items-center gap-2 text-sm">
                <span className="text-muted">
                  Was: {show(original, field.input === "showType" ? SHOW_TYPES.find((t) => t.value === original)?.label : originalDisplay) ?? "empty"}
                </span>
                <button type="button" onClick={onUndo} className={small}>
                  <Icon d={UNDO} /> Undo
                </button>
              </span>
            )}
          </div>
        )}
      </td>
    </tr>
  );
}

// A typed value tidied for saving, or a problem to show beside the box.
// Multi-line boxes keep their line breaks (one ticket price per line,
// paragraphs in an About); everything else is one tidy line.
export function cleanFieldValue(field: FieldDef, draft: string): { value: FieldValue; problem: string } {
  const raw =
    field.input === "longtext"
      ? draft
          .split("\n")
          .map((l) => l.trim().replace(/\s+/g, " "))
          .join("\n")
          .replace(/\n{3,}/g, "\n\n")
          .trim()
      : draft.trim().replace(/\s+/g, " ");
  let v: FieldValue = raw === "" ? null : raw;
  if (field.input === "number" && raw !== "") v = Number(raw);
  if (field.key === "version") v = cleanVersion(raw) || null;
  if (field.input === "state") v = "MA";
  if (field.input === "town" && raw) {
    const town = maTown(raw);
    if (!town)
      return {
        value: null,
        problem: "That isn’t a Massachusetts city or town. Check the spelling; villages belong to their town (East Walpole is in Walpole).",
      };
    v = town;
  }
  if (field.input === "zip" && raw && !/^\d{5}(-\d{4})?$/.test(raw)) return { value: null, problem: "The ZIP code should be 5 digits, like 02081." };
  return { value: v, problem: "" };
}

export function FieldInputBox({
  field,
  id,
  value,
  label,
  onValue,
  onLabel,
  showVersions,
}: {
  field: FieldDef;
  id: string;
  value: string;
  label?: string;
  onValue: (v: string) => void;
  onLabel: (l: string) => void;
  showVersions?: ShowVersions;
}) {
  switch (field.input) {
    case "longtext":
      return field.maxLength ? (
        <span className="flex w-full max-w-[620px] flex-col gap-1">
          <textarea id={id} rows={4} maxLength={field.maxLength} value={value} onChange={(e) => onValue(e.target.value)} className="field w-full p-3" />
          <span className={`self-end text-sm ${value.length >= field.maxLength ? "font-semibold text-ink" : "text-muted"}`}>
            {value.length}/{field.maxLength}
          </span>
        </span>
      ) : (
        <textarea id={id} rows={5} value={value} onChange={(e) => onValue(e.target.value)} className="field w-full max-w-[620px] p-3" />
      );
    case "number":
      return <input id={id} type="number" inputMode="numeric" value={value} onChange={(e) => onValue(e.target.value)} className={`${input} max-w-[160px]`} />;
    case "date":
      return <input id={id} type="date" value={value} onChange={(e) => onValue(e.target.value)} className={`${input} max-w-[200px]`} />;
    case "url":
      return <input id={id} type="url" placeholder="https://" value={value} onChange={(e) => onValue(e.target.value)} className={input} />;
    case "state":
      // Massachusetts only, for now
      return (
        <select id={id} value="MA" onChange={() => onValue("MA")} className={`${input} max-w-[110px]`}>
          <option value="MA">MA</option>
        </select>
      );
    case "town":
      return <TownPicker id={id} value={value} onChange={onValue} className={`${input} max-w-[300px]`} />;
    case "zip":
      return (
        <input id={id} inputMode="numeric" maxLength={10} placeholder="02081" value={value} onChange={(e) => onValue(e.target.value)} className={`${input} max-w-[140px]`} />
      );
    case "street":
      return <input id={id} placeholder="e.g. 2 Scout Road" value={value} onChange={(e) => onValue(e.target.value)} className={input} />;
    case "showType":
      return (
        <select id={id} value={value} onChange={(e) => onValue(e.target.value)} className={`${input} max-w-[240px]`}>
          {SHOW_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
      );
    case "select":
      return (
        <select id={id} value={value} onChange={(e) => onValue(e.target.value)} className={`${input} max-w-[320px]`}>
          <option value="">None</option>
          {(field.options ?? []).map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      );
    case "show":
      return (
        <div className="flex flex-col gap-3">
          <Picker
            id={id}
            kind="shows"
            noun="show"
            current={label}
            onPick={(m) => {
              onValue(m.id);
              onLabel(matchWithVersion(m));
            }}
          />
          {showVersions && (
            <NewVersion
              show={showVersions}
              onMade={(newId, version) => {
                onValue(newId);
                onLabel(titleWithVersion(showVersions.title, version));
              }}
            />
          )}
        </div>
      );
    case "company":
    case "venue":
      return (
        <Picker
          id={id}
          kind={field.input === "company" ? "organizations" : "locations"}
          noun={field.input}
          current={label}
          onPick={(m) => {
            onValue(m.id);
            onLabel(m.label);
          }}
          onClear={field.required ? undefined : () => { onValue(""); onLabel(""); }}
        />
      );
    default:
      return <input id={id} value={value} onChange={(e) => onValue(e.target.value)} className={input} />;
  }
}

// Show -> "+ A different version of Pride and Prejudice": names this
// production's version (and the one already on the site, if it has none)
// and makes that show, ready to save like any other pick
function NewVersion({ show, onMade }: { show: ShowVersions; onMade: (id: string, version: string) => void }) {
  const [open, setOpen] = useState(false);
  const [version, setVersion] = useState("");
  const [other, setOther] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const needsOther = !cleanVersion(show.version);
  useOpenEditor(open && !!(version.trim() || other.trim()), () => {
    setError("Press “Use this version” first, or Cancel.");
    return false;
  });

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={`${small} self-start`}>
        + A different version of {show.title}
      </button>
    );
  }

  function make() {
    const v = cleanVersion(version);
    const o = cleanVersion(other);
    if (!v) return setError("Say which version this production is.");
    if (needsOther && !o) return setError(`Say which version the ${show.title} already on the site is.`);
    if (needsOther && v.toLowerCase() === o.toLowerCase()) return setError("The two versions need different names.");
    setError("");
    start(async () => {
      const r = await addShowVersion(show.productionId, v, needsOther ? o : "");
      if (!r.ok) return setError(r.error);
      onMade(r.id, v);
      setOpen(false);
      setVersion("");
      setOther("");
    });
  }

  return (
    <div className="flex max-w-[460px] flex-col gap-3 border border-[#CFCFCF] p-3">
      <label className="flex flex-col gap-1 text-sm font-semibold">
        Which version is this production?
        <input value={version} onChange={(e) => setVersion(e.target.value)} placeholder="e.g. Munsil" maxLength={60} className={input} autoFocus />
      </label>
      {needsOther && (
        <label className="flex flex-col gap-1 text-sm font-semibold">
          And the {show.title} already on the site?
          <input value={other} onChange={(e) => setOther(e.target.value)} placeholder="e.g. Hamill" maxLength={60} className={input} />
        </label>
      )}
      {error && (
        <span role="alert" data-problem className="text-sm font-semibold">
          {error}
        </span>
      )}
      <div className="flex gap-2">
        <button type="button" disabled={pending} onClick={make} className={small}>
          {pending ? "Adding…" : "Use this version"}
        </button>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            setError("");
          }}
          className={small}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

// Search existing companies, venues or people and pick one
function Picker({
  id,
  kind,
  noun,
  current,
  onPick,
  onClear,
  placeholder,
}: {
  id: string;
  kind: LookupKind;
  noun: string;
  current?: string;
  onPick: (m: Match) => void;
  onClear?: () => void;
  placeholder?: string;
}) {
  const [q, setQ] = useState("");
  const [matches, setMatches] = useState<Match[]>([]);
  const [problem, setProblem] = useState("");
  // Typed but not picked: nothing would be kept
  useOpenEditor(!!q.trim(), () => {
    setProblem(`Pick the ${noun} from the list, or clear the box.`);
    return false;
  });
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => lookup(kind, q).then((m) => live && setMatches(m)), 200);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [kind, q]);

  return (
    <div className="flex flex-col gap-2">
      {current && (
        <span className="text-sm">
          Chosen: <strong>{current}</strong>
          {onClear && (
            <button type="button" onClick={onClear} className={`${small} ml-2`}>
              Clear
            </button>
          )}
        </span>
      )}
      <input id={id} value={q} onChange={(e) => { setQ(e.target.value); setProblem(""); }} placeholder={placeholder ?? `Search for a ${noun}`} className={input} />
      {matches.length > 0 && (
        <ul className="m-0 flex max-w-[460px] list-none flex-col border border-[#CFCFCF] p-0">
          {matches.map((m) => (
            <li key={m.id} className="border-b border-[#CFCFCF] last:border-b-0">
              <button
                type="button"
                onClick={() => {
                  onPick(m);
                  setQ("");
                  setMatches([]);
                }}
                className="flex w-full cursor-pointer flex-col border-0 bg-page px-3 py-2 text-left hover:bg-soft"
              >
                <span className="font-semibold">
                  {m.label}
                  {splitVersion(m.detail).version && <span className="font-normal"> ({splitVersion(m.detail).version})</span>}
                </span>
                {splitVersion(m.detail).rest && <span className="text-sm text-muted">{splitVersion(m.detail).rest}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {q.trim().length >= 2 && matches.length === 0 && <span className="text-sm text-muted">No {noun} matches “{q.trim()}”.</span>}
      {problem && (
        <span role="alert" data-problem className="text-sm font-semibold">
          {problem}
        </span>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------
// Performance dates
// ---------------------------------------------------------------------
function PerformancesRow({
  lines,
  removed,
  changes,
  added,
  venues,
  onToggleRemove,
  onChange,
  onAdd,
  onRemoveAdded,
}: {
  lines: PerformanceLine[];
  removed: Set<string>;
  changes: Record<string, PerformanceEdit & { id: string }>;
  added: PerformanceEdit[];
  venues: VenueOption[] | null; // set when performances can be at different venues
  onToggleRemove: (id: string) => void;
  onChange: (p: PerformanceEdit & { id: string }, original: PerformanceLine) => void;
  onAdd: (p: PerformanceEdit) => void;
  onRemoveAdded: (i: number) => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const any = added.length > 0 || removed.size > 0 || Object.keys(changes).length > 0;
  const venueName = (id: string | undefined) => (id ? ` · at ${venues?.find((v) => v.id === id)?.name ?? "another venue"}` : "");

  return (
    <tr id="performances" className={any ? changedRow : ""}>
      <th scope="row" className={th}>
        Performances
        <span className="mt-1 block text-sm font-normal text-muted">Massachusetts time.</span>
      </th>
      <td className={td}>
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {lines.map((l) => {
            const gone = removed.has(l.id);
            const now: PerformanceEdit = changes[l.id] ?? { ...l, location_id: l.locationId };
            const nowVenue = now.location_id ?? l.locationId;
            if (editing === l.id) {
              return (
                <li key={l.id}>
                  <PerformanceEditor
                    initial={{ ...now, location_id: nowVenue }}
                    venues={venues}
                    onDone={(p) => {
                      onChange({ ...p, id: l.id }, l);
                      setEditing(null);
                    }}
                    onCancel={() => setEditing(null)}
                    allowCancelled
                  />
                </li>
              );
            }
            return (
              <li key={l.id} className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => onToggleRemove(l.id)} className={small}>
                  <Icon d={gone ? UNDO : CROSS} /> {gone ? "Undo" : "Remove"}
                </button>
                <span className={`${gone ? "text-muted line-through" : ""} ${l.id in changes ? "font-bold" : ""}`}>
                  {performanceText(now.date, now.time)}
                  {now.label && ` · ${now.label}`}
                  {now.cancelled && " · Cancelled"}
                  {venueName(nowVenue)}
                </span>
                {l.id in changes && (
                  <span className="text-sm text-muted">
                    was {performanceText(l.date, l.time)}
                    {l.label && ` · ${l.label}`}
                    {venueName(l.locationId)}
                  </span>
                )}
                {gone ? (
                  <span className="text-sm font-semibold">Will be removed</span>
                ) : (
                  <button type="button" onClick={() => setEditing(l.id)} className={small}>
                    <Icon d={PENCIL} /> Edit
                  </button>
                )}
              </li>
            );
          })}
          {added.map((p, i) => (
            <li key={`new-${i}`} className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => onRemoveAdded(i)} className={small}>
                <Icon d={CROSS} /> Remove
              </button>
              <span className="tag">Adding</span>
              <span className="font-bold">
                {performanceText(p.date, p.time)}
                {p.label && ` · ${p.label}`}
                {venueName(p.location_id)}
              </span>
            </li>
          ))}
          {lines.length === 0 && added.length === 0 && <li className="text-muted">No dates listed yet.</li>}
        </ul>
        <div className="mt-3">
          {adding ? (
            <PerformanceEditor
              initial={{ date: "", time: "19:30", label: "", ...(venues && { location_id: "" }) }}
              venues={venues}
              onDone={(p) => {
                onAdd(p);
                setAdding(false);
              }}
              onCancel={() => setAdding(false)}
            />
          ) : (
            <button type="button" onClick={() => setAdding(true)} className={small}>
              <Icon d={PLUS} /> Add a performance
            </button>
          )}
        </div>
      </td>
    </tr>
  );
}

function PerformanceEditor({
  initial,
  onDone,
  onCancel,
  venues,
  allowCancelled = false,
}: {
  venues: VenueOption[] | null;
  initial: PerformanceEdit;
  onDone: (p: PerformanceEdit) => void;
  onCancel: () => void;
  allowCancelled?: boolean;
}) {
  const [p, setP] = useState<PerformanceEdit>(initial);
  const [first] = useState(initial);
  const [problem, setProblem] = useState("");
  function done(): boolean {
    if (!p.date) {
      setProblem("Choose a date.");
      return false;
    }
    onDone(p);
    return true;
  }
  const typed = (["date", "time", "label"] as const).some((k) => p[k] !== first[k]);
  useOpenEditor(typed || !!p.cancelled !== !!first.cancelled || (p.location_id ?? "") !== (first.location_id ?? ""), done);
  return (
    <div className="flex max-w-[620px] flex-col gap-3 border border-[#CFCFCF] bg-page p-3">
      <div className="flex flex-wrap gap-3">
        <label className="flex flex-col gap-1 text-sm font-bold">
          Date
          <input type="date" value={p.date} onChange={(e) => setP({ ...p, date: e.target.value })} className={`${input} w-[180px]`} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-bold">
          Curtain
          <input type="time" value={p.time} onChange={(e) => setP({ ...p, time: e.target.value })} className={`${input} w-[150px]`} />
        </label>
        <label className="flex min-w-[180px] flex-1 flex-col gap-1 text-sm font-bold">
          Label <span className="font-normal text-muted">(optional)</span>
          <input value={p.label} placeholder="e.g. Opening night" onChange={(e) => setP({ ...p, label: e.target.value })} className={input} />
        </label>
      </div>
      {venues && (
        <div className="flex max-w-[420px] flex-col gap-1 text-sm font-bold">
          Venue
          <VenueSelect
            value={p.location_id ?? ""}
            venues={venues}
            label="Venue for this performance"
            emptyLabel="Same as the main venue"
            onChange={(location_id) => setP({ ...p, location_id })}
            className={`${input} font-normal`}
          />
        </div>
      )}
      {allowCancelled && (
        <label className="flex cursor-pointer items-center gap-2.5 text-[15px]">
          <input type="checkbox" checked={!!p.cancelled} onChange={(e) => setP({ ...p, cancelled: e.target.checked })} className="h-5 w-5 accent-ink" />
          This performance was cancelled
        </label>
      )}
      {problem && <span data-problem className="text-sm font-semibold">{problem}</span>}
      <div className="flex gap-2">
        <button type="button" onClick={done} className={small}>
          Done
        </button>
        <button type="button" onClick={onCancel} className={small}>
          Cancel
        </button>
      </div>
    </div>
  );
}
