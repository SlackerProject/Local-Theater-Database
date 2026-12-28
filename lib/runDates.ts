// A short run, for poster captions: "Nov 6–21", "Nov 28 – Dec 21", "Nov 6"
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const parts = (d: string) => ({ month: MONTHS[Number(d.slice(5, 7)) - 1], day: Number(d.slice(8, 10)) });

export function shortRun(opening: string | null, closing: string | null): string {
  const first = opening ?? closing;
  if (!first) return "";
  const a = parts(first);
  if (!opening || !closing || opening === closing) return `${a.month} ${a.day}`;
  const b = parts(closing);
  if (a.month === b.month && opening.slice(0, 4) === closing.slice(0, 4)) return `${a.month} ${a.day}–${b.day}`;
  return `${a.month} ${a.day} – ${b.month} ${b.day}`;
}

// The run is behind us: past its closing date or, without one, its last
// performance or opening date. With no dates at all, a show counts as still
// ahead until its listed year is over. (today: "2026-12-28")
export function runIsOver(p: { year: number; opening_date: string | null; closing_date: string | null }, performanceDates: string[], today: string) {
  const last = p.closing_date ?? [...performanceDates].sort().at(-1) ?? p.opening_date;
  return last ? last < today : p.year < Number(today.slice(0, 4));
}
