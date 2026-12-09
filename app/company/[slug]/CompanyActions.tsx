"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { setAuditionFollow, setWatch } from "@/app/follow-actions";

// "Want to see": the same list and calendar as on production pages
export function WantToSee({
  productionId,
  path,
  signedIn,
  saved,
  small = false,
}: {
  productionId: string;
  path: string;
  signedIn: boolean;
  saved: boolean;
  small?: boolean;
}) {
  const size = small ? " min-h-10 px-4 text-sm" : "";
  const [on, setOn] = useState(saved);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  if (!signedIn)
    return (
      <Link href={`/signin?next=${encodeURIComponent(path)}`} className={`btn-secondary${size}`}>
        Want to see
      </Link>
    );
  return (
    <>
      <button
        type="button"
        aria-pressed={on}
        disabled={pending}
        onClick={() => {
          const next = !on;
          setOn(next);
          setError("");
          start(async () => {
            const r = await setWatch(productionId, next ? { status: "want_to_see" } : { status: "none" }, path);
            if (!r.ok) {
              setOn(!next);
              setError(r.error);
            }
          });
        }}
        className={`${on ? "btn-primary" : "btn-secondary"}${size}`}
      >
        {on ? "✓ Want to see" : "Want to see"}
      </button>
      {error && <span className="text-sm font-semibold text-alert">{error}</span>}
    </>
  );
}

// "I'm Auditioning" for a production's auditions; once on, the next step
// (signing up with the company) is one tap away
export function RemindMe({
  productionId,
  productionHref,
  path,
  signedIn,
  following,
}: {
  productionId: string;
  productionHref: string;
  path: string;
  signedIn: boolean;
  following: boolean;
}) {
  const [on, setOn] = useState(following);
  const [pending, start] = useTransition();
  if (!signedIn)
    return (
      <Link href={`/signin?next=${encodeURIComponent(path)}`} className="btn-text text-sm">
        Track This Audition
      </Link>
    );
  return (
    <span className="flex flex-wrap items-baseline gap-x-3">
      <button
        type="button"
        aria-pressed={on}
        disabled={pending}
        onClick={() => {
          const next = !on;
          setOn(next);
          start(async () => {
            const r = await setAuditionFollow(productionId, next, path);
            if (!r.ok) setOn(!next);
          });
        }}
        className="btn-text text-sm"
      >
        {on ? "✓ Tracking" : "Track This Audition"}
      </button>
      {on && (
        <Link href={`${productionHref}#auditions`} className="text-sm font-semibold">
          Next step: sign up ›
        </Link>
      )}
    </span>
  );
}
