import Link from "next/link";
import type { StrengthGroup } from "@/lib/companyStrength";

// A few to-dos at a time; the rest, and what's done, one tap away
const SHOWN = 5;

const Chevron = ({ className }: { className: string }) => (
  <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" className={`transition-transform ${className}`}>
    <path d="M9 6l6 6-6 6" />
  </svg>
);

const summary = "inline-flex min-h-11 cursor-pointer list-none items-center gap-2 font-semibold [&::-webkit-details-marker]:hidden";

export function PageStrength({ groups }: { groups: StrengthGroup[] }) {
  const items = groups.flatMap((g) => g.items);
  const done = items.filter((i) => i.done).length;
  const pct = items.length ? Math.round((done / items.length) * 100) : 100;

  // To-dos in order (the soonest show first), split after the first SHOWN
  let left = SHOWN;
  const first: StrengthGroup[] = [];
  const rest: StrengthGroup[] = [];
  for (const g of groups) {
    const missing = g.items.filter((i) => !i.done);
    const now = missing.slice(0, Math.max(left, 0));
    left -= now.length;
    if (now.length) first.push({ ...g, items: now });
    if (missing.length > now.length) rest.push({ ...g, items: missing.slice(now.length) });
  }
  const restCount = rest.reduce((n, g) => n + g.items.length, 0);
  const finished = groups.map((g) => ({ ...g, items: g.items.filter((i) => i.done) })).filter((g) => g.items.length > 0);

  return (
    <section aria-labelledby="strength-h" className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 border-b border-rule pb-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <h2 id="strength-h" className="heading">
            Page Strength
          </h2>
          <span className="text-[15px] font-semibold">
            {done} of {items.length} done
          </span>
        </div>
        <div role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Page strength" className="h-2.5 w-full overflow-hidden rounded-full bg-soft">
          <div className="h-full rounded-full bg-ink" style={{ width: `${pct}%` }} />
        </div>
      </div>

      {first.length === 0 ? <p className="m-0 font-semibold">✓ Everything’s filled in.</p> : <ToDoGroups groups={first} />}

      {restCount > 0 && (
        <details className="group/rest">
          <summary className={summary}>
            <Chevron className="group-open/rest:rotate-90" />
            {restCount} more to add
          </summary>
          <div className="flex flex-col gap-4 pt-2">
            <ToDoGroups groups={rest} />
          </div>
        </details>
      )}

      {finished.length > 0 && (
        <details className="group/done">
          <summary className={summary}>
            <Chevron className="group-open/done:rotate-90" />
            Done ({done})
          </summary>
          <div className="flex flex-col gap-3 pt-1">
            {finished.map((g) => (
              <div key={g.title} className="flex flex-col">
                <h3 className="m-0 pb-1 text-[15px] font-bold text-muted">{g.title}</h3>
                <ul className="m-0 flex list-none flex-col p-0">
                  {g.items.map((i) => (
                    <li key={i.label} className="flex min-h-11 items-center justify-between gap-4 border-b border-rule py-1 text-muted">
                      <span>✓ {i.label}</span>
                      <Link href={i.href} className="text-[15px] font-semibold">
                        Change
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </details>
      )}
    </section>
  );
}

function ToDoGroups({ groups }: { groups: StrengthGroup[] }) {
  return (
    <>
      {groups.map((g) => (
        <div key={g.title} className="flex flex-col">
          <h3 className="m-0 pb-1 text-[15px] font-bold">
            {g.href ? (
              <Link href={g.href} className="link-quiet">
                {g.title}
              </Link>
            ) : (
              g.title
            )}
          </h3>
          <ul className="m-0 flex list-none flex-col p-0">
            {g.items.map((i) => (
              <li key={i.label} className="flex min-h-12 items-center justify-between gap-4 border-b border-rule py-1.5">
                <span>{i.label}</span>
                <Link href={i.href} className="btn-secondary min-h-10 px-4 text-[15px]">
                  Add
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </>
  );
}
