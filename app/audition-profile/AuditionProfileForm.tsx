"use client";

import Link from "next/link";
import { useId, useState, useTransition } from "react";
import {
  AGE_MAX,
  AGE_MIN,
  NO_SINGING,
  NOTES,
  PLAYS,
  RADIUS_MILES,
  VOICE_TYPES,
  noteLabel,
  profileProblems,
  type ActingProfile,
} from "@/lib/acting";
import { deleteActingProfile, saveActingProfile } from "./actions";

// A pick-any choice drawn as a pill; ink when chosen
function Chip({ checked, onChange, children }: { checked: boolean; onChange: (on: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="inline-flex min-h-11 cursor-pointer select-none items-center gap-2 rounded-full border-[1.5px] border-field px-4 font-semibold has-[:checked]:border-ink has-[:checked]:bg-ink has-[:checked]:text-white has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="sr-only" />
      {checked && (
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      )}
      {children}
    </label>
  );
}

const legend = "mb-2 p-0 text-[17px] font-bold";
const fieldset = "m-0 flex flex-col border-0 border-t border-rule p-0 pt-5";
const small = "flex flex-col gap-1 text-sm font-semibold";
const group = "m-0 mt-1 flex flex-col border-0 p-0 [&+&]:mt-5";
const sublegend = "mb-2 p-0 text-[15px] font-semibold";

const num = (s: string) => (s.trim() === "" ? null : Number(s));

export function AuditionProfileForm({ initial, exists }: { initial: ActingProfile; exists: boolean }) {
  const [p, setP] = useState(initial);
  const [ages, setAges] = useState({ min: initial.age_min?.toString() ?? "", max: initial.age_max?.toString() ?? "" });
  const [saved, setSaved] = useState(exists);
  const [status, setStatus] = useState<"" | "saved" | "deleted">("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const id = useId();

  const set = (patch: Partial<ActingProfile>) => {
    setP((cur) => ({ ...cur, ...patch }));
    setStatus("");
  };
  const toggle = <T extends string>(list: T[], value: T, on: boolean) => (on ? [...list, value] : list.filter((v) => v !== value));
  const noSinging = p.voice_types.includes(NO_SINGING);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setStatus("");
    const next: ActingProfile = { ...p, age_min: num(ages.min), age_max: num(ages.max), postal_code: p.postal_code?.trim() || null };
    const problems = profileProblems(next);
    if (problems.length) return setError(problems[0]);

    start(async () => {
      // A new ZIP code: find its spot with OpenStreetMap's free search
      // (only the ZIP code is sent), as the theater map does
      if (next.postal_code && (next.postal_code !== initial.postal_code || next.latitude === null)) {
        try {
          const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=us&postalcode=${next.postal_code}`);
          const [hit] = (await res.json()) as { lat: string; lon: string }[];
          if (!hit) return setError(`Couldn’t find ZIP code ${next.postal_code}. Please check it and try again.`);
          next.latitude = Number(hit.lat);
          next.longitude = Number(hit.lon);
        } catch {
          return setError("Couldn’t look that ZIP code up right now. Please try again.");
        }
      }
      if (!next.postal_code) {
        next.latitude = null;
        next.longitude = null;
      }
      const r = await saveActingProfile(next);
      if (r.ok) {
        setP(next);
        setSaved(true);
        setStatus("saved");
      } else setError(r.error);
    });
  }

  function remove() {
    if (!window.confirm("Delete your audition profile? You can set it up again any time.")) return;
    setError("");
    start(async () => {
      const r = await deleteActingProfile();
      if (!r.ok) return setError(r.error);
      setP({ ...initial, age_min: null, age_max: null, plays: [], voice_types: [], range_low: null, range_high: null, postal_code: null, latitude: null, longitude: null, radius_miles: 25 });
      setAges({ min: "", max: "" });
      setSaved(false);
      setStatus("deleted");
    });
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-7">
      <fieldset className={fieldset}>
        <legend className={legend}>Acting Range</legend>
        <fieldset className={group}>
        <legend className={sublegend}>Ages you can play</legend>
        <div className="flex items-end gap-3">
          <label className={small}>
            From
            <input
              type="number"
              inputMode="numeric"
              min={AGE_MIN}
              max={AGE_MAX}
              value={ages.min}
              onChange={(e) => {
                setAges((a) => ({ ...a, min: e.target.value }));
                setStatus("");
              }}
              className="field h-12 w-[96px] px-3"
            />
          </label>
          <span aria-hidden="true" className="pb-3 text-muted">
            –
          </span>
          <label className={small}>
            To
            <input
              type="number"
              inputMode="numeric"
              min={AGE_MIN}
              max={AGE_MAX}
              value={ages.max}
              onChange={(e) => {
                setAges((a) => ({ ...a, max: e.target.value }));
                setStatus("");
              }}
              className="field h-12 w-[96px] px-3"
            />
          </label>
        </div>
        </fieldset>

        <fieldset className={group}>
        <legend className={sublegend}>Roles you’d play</legend>
        <div className="flex flex-wrap gap-2">
          {PLAYS.map((o) => (
            <Chip key={o.value} checked={p.plays.includes(o.value)} onChange={(on) => set({ plays: toggle(p.plays, o.value, on) })}>
              {o.label}
            </Chip>
          ))}
        </div>
        </fieldset>
      </fieldset>

      <fieldset className={fieldset}>
        <legend className={legend}>Vocal Range</legend>
        <fieldset className={group}>
        <legend className={sublegend}>Voice type</legend>
        <div className="flex flex-wrap gap-2">
          {VOICE_TYPES.map((o) => (
            <Chip
              key={o.value}
              checked={p.voice_types.includes(o.value)}
              onChange={(on) => set({ voice_types: toggle(p.voice_types.filter((v) => v !== NO_SINGING), o.value, on) })}
            >
              {o.label}
            </Chip>
          ))}
          <Chip checked={noSinging} onChange={(on) => set({ voice_types: on ? [NO_SINGING] : [] })}>
            I don’t sing
          </Chip>
        </div>
        </fieldset>
        {!noSinging && (
          <fieldset className={group}>
          <legend className={sublegend}>
            Range <span className="font-normal text-muted">(optional)</span>
          </legend>
          <div className="flex items-end gap-3">
            <label className={small}>
              From
              <select value={p.range_low ?? ""} onChange={(e) => set({ range_low: e.target.value || null })} className="field h-12 w-[110px] px-3">
                <option value="">—</option>
                {NOTES.map((n) => (
                  <option key={n} value={n}>
                    {noteLabel(n)}
                  </option>
                ))}
              </select>
            </label>
            <label className={small}>
              To
              <select value={p.range_high ?? ""} onChange={(e) => set({ range_high: e.target.value || null })} className="field h-12 w-[110px] px-3">
                <option value="">—</option>
                {NOTES.map((n) => (
                  <option key={n} value={n}>
                    {noteLabel(n)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          </fieldset>
        )}
      </fieldset>

      <fieldset className={fieldset}>
        <legend className={legend}>Search Range</legend>
        <div className="flex flex-wrap items-end gap-3">
          <label className={small} htmlFor={`${id}-zip`}>
            ZIP code
            <input
              id={`${id}-zip`}
              inputMode="numeric"
              autoComplete="postal-code"
              placeholder="02134"
              value={p.postal_code ?? ""}
              onChange={(e) => set({ postal_code: e.target.value.replace(/\D/g, "").slice(0, 5) })}
              className="field h-12 w-[120px] px-3"
            />
          </label>
          <label className={small}>
            Within
            <select value={p.radius_miles} onChange={(e) => set({ radius_miles: Number(e.target.value) })} className="field h-12 w-[140px] px-3">
              {RADIUS_MILES.map((m) => (
                <option key={m} value={m}>
                  {m} miles
                </option>
              ))}
            </select>
          </label>
        </div>
      </fieldset>

      <div className="flex flex-col gap-3 border-t border-rule pt-6">
        {error && (
          <p role="alert" className="callout m-0 font-semibold">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <button type="submit" disabled={pending} className="btn-primary">
            {pending ? "Saving…" : "Save"}
          </button>
          {status === "saved" && (
            <span role="status" className="font-semibold">
              Saved. <Link href="/auditions">See auditions</Link>
            </span>
          )}
          {status === "deleted" && (
            <span role="status" className="font-semibold">
              Deleted.
            </span>
          )}
          {saved && (
            <button type="button" disabled={pending} onClick={remove} className="btn-text ml-auto text-muted">
              Delete my audition profile
            </button>
          )}
        </div>
      </div>
    </form>
  );
}
