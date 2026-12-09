"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { setFollow } from "@/app/follow-actions";

// A small badge beside a company's name: "✓ Following", or "+ Follow" to
// follow it from there. Sits above a row-wide link (relative z-10).
export function CompanyFollowChip({
  organizationId,
  name,
  following,
  signedIn,
  path,
}: {
  organizationId: string;
  name: string;
  following: boolean;
  signedIn: boolean;
  path: string;
}) {
  const [on, setOn] = useState(following);
  const [pending, start] = useTransition();
  const cls =
    "relative z-10 ml-2 inline-flex min-h-6 items-center gap-1 whitespace-nowrap rounded-full px-2 align-middle text-[13px] font-semibold leading-none no-underline";

  if (!signedIn) {
    return (
      <Link href={`/signin?next=${encodeURIComponent(path)}`} aria-label={`Follow ${name}`} className={`${cls} border border-field text-ink`}>
        + Follow
      </Link>
    );
  }

  function toggle() {
    const next = !on;
    setOn(next);
    start(async () => {
      const r = await setFollow({ organizationId }, next, path);
      if (!r.ok) setOn(!next);
    });
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={pending}
      aria-pressed={on}
      aria-label={`${on ? "Following" : "Follow"} ${name}`}
      className={`${cls} cursor-pointer border ${on ? "border-soft bg-soft text-ink" : "border-field bg-transparent text-ink hover:border-ink"}`}
    >
      {on && (
        <svg aria-hidden="true" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      )}
      {on ? "Following" : "+ Follow"}
    </button>
  );
}
