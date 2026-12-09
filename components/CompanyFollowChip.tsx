"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { setFollow } from "@/app/follow-actions";

// A small Follow / ✓ Following toggle for a company, beside a list row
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
    "inline-flex min-h-9 flex-none items-center gap-1.5 whitespace-nowrap rounded-full border-[1.5px] px-3 text-sm font-semibold no-underline";

  if (!signedIn) {
    return (
      <Link href={`/signin?next=${encodeURIComponent(path)}`} aria-label={`Follow ${name}`} className={`${cls} border-field text-ink`}>
        Follow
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
      className={`${cls} cursor-pointer ${on ? "border-ink bg-ink text-white" : "border-field bg-transparent text-ink"}`}
    >
      {on && (
        <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      )}
      {on ? "Following" : "Follow"}
    </button>
  );
}
