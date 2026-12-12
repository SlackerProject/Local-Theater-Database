"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { submitCorrection } from "@/app/edit/actions";
import { FieldInputBox, cleanFieldValue } from "@/app/edit/[kind]/[slug]/CorrectionForm";
import { Icon, PENCIL } from "@/app/edit/[kind]/[slug]/ui";
import type { FieldDef, FieldValue, PageTable } from "@/lib/corrections";

// What a panel edits: a few fields of one page, saved straight to the page
// (only shown to people whose changes publish at once: the company's team
// and moderators)
export type PanelEditing = {
  table: PageTable;
  id: string;
  pagePath: string;
  title: string; // "Tickets": names the Edit button and the empty-panel Add button
  fields: FieldDef[];
  values: Record<string, FieldValue | boolean>;
  labels?: Record<string, string>; // picked company or venue names
};

const text = (v: FieldValue | boolean | undefined) => (v === null || v === undefined ? "" : String(v));

// One panel of a page. With `edit`, an Edit button swaps the panel for a
// small form with just its fields; an empty panel shows "+ Add …" instead.
// Without `edit`, an empty panel isn't shown at all.
export function Panel({
  heading,
  headingClass = "m-0 text-[12px] font-bold uppercase tracking-[0.06em] text-muted",
  className = "",
  empty = false,
  edit,
  children,
}: {
  heading?: string;
  headingClass?: string;
  className?: string;
  empty?: boolean;
  edit?: PanelEditing | null;
  children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  if (!edit && empty) return null;

  const title = heading ? <h2 className={headingClass}>{heading}</h2> : null;
  if (!edit) {
    return (
      <section className={className}>
        {title}
        {children}
      </section>
    );
  }

  const editButton = (
    <button
      type="button"
      onClick={() => setOpen(true)}
      aria-label={`Edit ${edit.title}`}
      className="inline-flex min-h-9 cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-[14px] font-semibold text-ink underline-offset-2 hover:underline"
    >
      <Icon d={PENCIL} /> {heading ? "Edit" : `Edit ${edit.title}`}
    </button>
  );

  return (
    <section className={className}>
      {open ? (
        <PanelForm edit={edit} onClose={() => setOpen(false)} />
      ) : empty ? (
        <>
          {title}
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="btn-text self-start text-[15px] font-semibold"
          >
            + Add {edit.title}
          </button>
        </>
      ) : heading ? (
        <>
          <div className="flex items-center justify-between gap-3">
            {title}
            {editButton}
          </div>
          {children}
        </>
      ) : (
        <>
          {children}
          <div>{editButton}</div>
        </>
      )}
    </section>
  );
}

function PanelForm({ edit, onClose }: { edit: PanelEditing; onClose: () => void }) {
  const router = useRouter();
  const [drafts, setDrafts] = useState<Record<string, string>>(() =>
    Object.fromEntries(edit.fields.map((f) => [f.key, text(edit.values[f.key])])),
  );
  const [labels, setLabels] = useState<Record<string, string>>(edit.labels ?? {});
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  function save() {
    const fields: Record<string, FieldValue> = {};
    const found: Record<string, string> = {};
    for (const f of edit.fields) {
      const { value, problem } = cleanFieldValue(f, drafts[f.key]);
      if (problem) found[f.key] = problem;
      else if (f.required && value === null) found[f.key] = "This can’t be left empty.";
      else if (text(value) !== text(edit.values[f.key])) fields[f.key] = value;
    }
    setProblems(found);
    setError("");
    if (Object.keys(found).length) return;
    if (!Object.keys(fields).length) return onClose();
    start(async () => {
      const r = await submitCorrection(edit.table, edit.id, { fields }, "", edit.pagePath);
      if (!r.ok) return setError(r.error);
      if (!r.published) return setError("Your changes were sent to a moderator.");
      router.refresh();
      onClose();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <h2 className="m-0 text-[17px] font-bold">{edit.title}</h2>
      {edit.fields.map((f) => {
        const id = `panel-${f.key}`;
        return (
          <div key={f.key} className="flex min-w-0 flex-col gap-1.5">
            <label htmlFor={id} className="text-[15px] font-semibold">
              {f.label}
            </label>
            <FieldInputBox
              field={f}
              id={id}
              value={drafts[f.key]}
              label={labels[f.key]}
              onValue={(v) => setDrafts((d) => ({ ...d, [f.key]: v }))}
              onLabel={(l) => setLabels((x) => ({ ...x, [f.key]: l }))}
            />
            {problems[f.key] && (
              <span role="alert" className="text-sm font-semibold">
                {problems[f.key]}
              </span>
            )}
          </div>
        );
      })}
      {error && (
        <p role="alert" className="m-0 text-sm font-semibold">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={pending} onClick={save} className="btn-primary min-h-11">
          {pending ? "Saving…" : "Save"}
        </button>
        <button type="button" disabled={pending} onClick={onClose} className="btn-text font-semibold">
          Cancel
        </button>
      </div>
    </div>
  );
}
