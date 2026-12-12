"use client";

import { useEffect, useId, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { emptyCredit, type CreditRow, type Match, type ScheduleSlot } from "@/lib/submission";

// What copying a past production brings over: the venue, its weekly
// performance times and its creative team. Never the show, dates or cast.
export type Copied = {
  label: string;
  location: Match | null;
  slots: ScheduleSlot[];
  crew: CreditRow[];
};

type Past = { id: string; label: string };

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function slotText(s: ScheduleSlot) {
  const [hh, mm] = s.time.split(":").map(Number);
  return `${DAYS[s.weekday]} ${hh % 12 === 0 ? 12 : hh % 12}:${String(mm).padStart(2, "0")} ${hh < 12 ? "AM" : "PM"}`;
}

// A performance's weekday and time as the audience sees them (Eastern time)
const local = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
function slotOf(startsAt: string, label: string | null): ScheduleSlot {
  const parts = Object.fromEntries(local.formatToParts(new Date(startsAt)).map((p) => [p.type, p.value]));
  return {
    weekday: DAYS.indexOf(parts.weekday),
    time: `${parts.hour}:${parts.minute}`,
    label: label?.trim().toLowerCase() === "matinee" ? "Matinee" : "",
  };
}

export function CopyFromPast({ orgId, onCopy }: { orgId: string; onCopy: (c: Copied) => void }) {
  const [past, setPast] = useState<Past[] | null>(null);
  const [pick, setPick] = useState("");
  const [busy, setBusy] = useState(false);
  const selectId = useId();

  useEffect(() => {
    let current = true;
    createClient()
      .from("productions")
      .select("id, year, title_override, opening_date, show:shows(title)")
      .eq("organization_id", orgId)
      .order("opening_date", { ascending: false, nullsFirst: false })
      .order("year", { ascending: false })
      .limit(30)
      .then(({ data }) => {
        if (!current) return;
        const rows = (data ?? []).map((p) => ({ id: p.id, label: `${p.title_override ?? p.show?.title ?? "Untitled"} (${p.year})` }));
        setPast(rows);
        // Most recent one that has opened (its details are the settled ones)
        const today = new Date().toISOString().slice(0, 10);
        setPick((data ?? []).find((p) => p.opening_date && p.opening_date <= today)?.id ?? rows[0]?.id ?? "");
      });
    return () => {
      current = false;
    };
  }, [orgId]);

  if (!past?.length) return null;

  async function copy() {
    const chosen = past!.find((p) => p.id === pick);
    if (!chosen) return;
    setBusy(true);
    const supabase = createClient();
    const [{ data: prod }, { data: perfs }, { data: crew }] = await Promise.all([
      supabase
        .from("productions")
        .select("location:locations(id, slug, name, street_address, town, state)")
        .eq("id", chosen.id)
        .maybeSingle(),
      supabase.from("performances").select("starts_at, label, is_cancelled").eq("production_id", chosen.id),
      supabase
        .from("credits")
        .select("role_name, billing_order, person:people(id, slug, display_name, is_hidden)")
        .eq("production_id", chosen.id)
        .eq("kind", "crew")
        .order("billing_order"),
    ]);
    const loc = prod?.location;

    // One slot per weekday and time it played
    const slots = new Map<string, ScheduleSlot>();
    for (const p of perfs ?? []) {
      if (p.is_cancelled) continue;
      const s = slotOf(p.starts_at, p.label);
      const key = `${s.weekday} ${s.time}`;
      if (!slots.has(key) || s.label) slots.set(key, s);
    }
    // Thursday-to-Sunday runs read in week order starting Monday
    const order = (s: ScheduleSlot) => `${(s.weekday + 6) % 7} ${s.time}`;

    const seen = new Set<string>();
    const rows: CreditRow[] = [];
    for (const c of crew ?? []) {
      const person = c.person;
      const role = c.role_name?.trim();
      if (!person || person.is_hidden || !role) continue;
      const key = `${person.id} ${role.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push({
        ...emptyCredit("crew"),
        role,
        person: person.display_name,
        choice: { kind: "existing", match: { id: person.id, slug: person.slug, label: person.display_name, detail: "" } },
      });
    }

    onCopy({
      label: chosen.label,
      location: loc
        ? { id: loc.id, slug: loc.slug, label: loc.name, detail: [loc.street_address, loc.town, loc.state].filter(Boolean).join(", ") }
        : null,
      slots: [...slots.values()].sort((a, b) => order(a).localeCompare(order(b))),
      crew: rows,
    });
    setBusy(false);
  }

  return (
    <section className="callout flex flex-col gap-3" aria-labelledby={`${selectId}-h`}>
      <h2 id={`${selectId}-h`} className="heading">
        Copy From a Past Production
      </h2>
      <div className="flex flex-wrap items-end gap-2.5">
        <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-1">
          <label htmlFor={selectId} className="sr-only">
            Past production
          </label>
          <select
            id={selectId}
            value={pick}
            onChange={(e) => setPick(e.target.value)}
            className="field box-border h-12 w-full min-w-0 px-3"
          >
            {past.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </div>
        <button type="button" className="btn-primary" disabled={busy || !pick} onClick={copy}>
          {busy ? "Copying…" : "Copy"}
        </button>
      </div>
    </section>
  );
}
