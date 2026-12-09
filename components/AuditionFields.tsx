"use client";

import { useEffect, useRef } from "react";
import { AuditionRoles } from "@/components/AuditionRoles";
import { LINK_LABELS, MAX_LINKS, SESSION_LABELS, emptySession, type AuditionDetails, type AuditionSession } from "@/lib/auditions";

export type LocationOption = { id: string; name: string; town?: string | null };

// "Where": the site's locations, grouped by town
function LocationSelect({ value, locations, onChange }: { value: string; locations: LocationOption[]; onChange: (id: string) => void }) {
  const towns = [...new Set(locations.map((l) => l.town ?? "Other"))].sort((a, b) => a.localeCompare(b));
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className="field h-12 w-full px-3">
      <option value="">Not given</option>
      {towns.map((town) => (
        <optgroup key={town} label={town}>
          {locations
            .filter((l) => (l.town ?? "Other") === town)
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
        </optgroup>
      ))}
    </select>
  );
}

// Audition sessions, details and links (Sides, Sign-up…), for the
// production page's editor and the Add a production form
export function AuditionFields({
  value,
  onChange,
  locations,
  defaultLocationId = "",
  showId,
  productionId,
  focusIncomplete,
  autoSeed = true,
  showType,
}: {
  value: AuditionDetails;
  onChange: (next: AuditionDetails) => void;
  locations: LocationOption[];
  defaultLocationId?: string;
  // The show, to start the roles from its character list
  showId?: string | null;
  productionId?: string;
  focusIncomplete?: number;
  autoSeed?: boolean;
  showType?: string | null;
}) {
  const set = (patch: Partial<AuditionDetails>) => onChange({ ...value, ...patch });
  // The roles list may answer after a moment (loading the show's roles), so
  // it changes the latest details, not the ones from when it started
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  });
  const setSession = (i: number, patch: Partial<AuditionSession>) =>
    set({ sessions: value.sessions.map((row, j) => (j === i ? { ...row, ...patch } : row)) });
  const setLink = (i: number, patch: Partial<AuditionDetails["links"][number]>) =>
    set({ links: value.links.map((row, j) => (j === i ? { ...row, ...patch } : row)) });

  return (
    <div className="flex flex-col gap-4">
      <datalist id="audition-session-labels">
        {SESSION_LABELS.map((l) => (
          <option key={l} value={l} />
        ))}
      </datalist>
      <datalist id="audition-link-labels">
        {LINK_LABELS.map((l) => (
          <option key={l} value={l} />
        ))}
      </datalist>

      <fieldset className="m-0 flex flex-col gap-3 border-0 p-0">
        <legend className="mb-1 text-[15px] font-bold">Audition dates</legend>
        {value.sessions.map((row, i) => (
          <div key={i} className="flex flex-wrap items-end gap-3 border-l-[3px] border-rule pl-4">
            <label className="flex w-full flex-col gap-1 text-sm font-semibold">
              Session
              <input
                type="text"
                list="audition-session-labels"
                value={row.label}
                maxLength={60}
                placeholder="Auditions"
                onChange={(e) => setSession(i, { label: e.target.value })}
                className="field h-12 max-w-[320px] px-3"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm font-semibold">
              Date
              <input type="date" value={row.date} onChange={(e) => setSession(i, { date: e.target.value })} className="field h-12 w-[170px] px-3" />
            </label>
            <label className="flex flex-col gap-1 text-sm font-semibold">
              Starts
              <input type="time" value={row.start} onChange={(e) => setSession(i, { start: e.target.value })} className="field h-12 w-[150px] px-3" />
            </label>
            <label className="flex flex-col gap-1 text-sm font-semibold">
              Ends
              <input type="time" value={row.end} onChange={(e) => setSession(i, { end: e.target.value })} className="field h-12 w-[150px] px-3" />
            </label>
            <label className="flex min-w-[200px] flex-1 flex-col gap-1 text-sm font-semibold">
              Where
              <LocationSelect value={row.locationId} locations={locations} onChange={(locationId) => setSession(i, { locationId })} />
            </label>
            <button type="button" onClick={() => set({ sessions: value.sessions.filter((_, j) => j !== i) })} className="btn-text min-h-12">
              Remove
            </button>
          </div>
        ))}
        <button
          type="button"
          // A new session starts at the same place as the one before it
          onClick={() => set({ sessions: [...value.sessions, emptySession(value.sessions.at(-1)?.locationId ?? defaultLocationId)] })}
          className="btn-text self-start"
        >
          + Add a session
        </button>
      </fieldset>

      <AuditionRoles
        roles={value.roles}
        allGenders={value.allGenders}
        onChange={(patch) => onChange({ ...latest.current, ...patch })}
        showId={showId}
        productionId={productionId}
        focusIncomplete={focusIncomplete}
        autoSeed={autoSeed}
        showType={showType}
      />

      <label className="flex flex-col gap-1 text-sm font-semibold">
        Details
        <textarea value={value.note} maxLength={2000} rows={3} onChange={(e) => set({ note: e.target.value })} className="field max-w-[620px] p-3 text-base" />
      </label>

      <fieldset className="m-0 flex flex-col gap-3 border-0 p-0">
        <legend className="mb-1 text-[15px] font-bold">Links</legend>
        {value.links.map((link, i) => (
          <div key={i} className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-sm font-semibold">
              Name
              <input
                type="text"
                list="audition-link-labels"
                value={link.label}
                maxLength={40}
                placeholder="Sides"
                onChange={(e) => setLink(i, { label: e.target.value })}
                className="field h-12 w-[200px] px-3"
              />
            </label>
            <label className="flex min-w-[220px] flex-1 flex-col gap-1 text-sm font-semibold">
              Link
              <input
                type="url"
                value={link.url}
                placeholder="https://"
                onChange={(e) => setLink(i, { url: e.target.value })}
                className="field h-12 w-full max-w-[460px] px-3"
              />
            </label>
            <button type="button" onClick={() => set({ links: value.links.filter((_, j) => j !== i) })} className="btn-text min-h-12">
              Remove
            </button>
          </div>
        ))}
        {value.links.length < MAX_LINKS && (
          <button type="button" onClick={() => set({ links: [...value.links, { label: "", url: "" }] })} className="btn-text self-start">
            + Add a link
          </button>
        )}
      </fieldset>
    </div>
  );
}
