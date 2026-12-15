"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { togglePostLike } from "../actions";

const shape =
  "inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-[15px] font-semibold disabled:opacity-60";

function Heart({ filled }: { filled: boolean }) {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2">
      <path d="M12 21s-7.5-4.6-10-9.3C.4 8.4 2.3 4.5 6 4.5c2.2 0 3.5 1.2 4.3 2.4l1.7 2 1.7-2C14.5 5.7 15.8 4.5 18 4.5c3.7 0 5.6 3.9 4 7.2C19.5 16.4 12 21 12 21z" />
    </svg>
  );
}

// Like an update. Signed-out visitors see the count and a way to sign in.
export function LikeButton({ postId, slug, count, liked, signedIn }: { postId: string; slug: string; count: number; liked: boolean; signedIn: boolean }) {
  const [state, setState] = useState({ liked, count });
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const label = state.count > 0 ? state.count.toLocaleString() : null;

  if (!signedIn)
    return (
      <Link href={`/signin?next=${encodeURIComponent(`/updates/${slug}`)}`} className={`${shape} link-quiet self-start border-[#CFCFCF]`}>
        <Heart filled={false} />
        Like{label && <span className="text-muted">{label}</span>}
      </Link>
    );

  const toggle = () =>
    start(async () => {
      setError("");
      const before = state;
      setState({ liked: !before.liked, count: before.count + (before.liked ? -1 : 1) });
      const r = await togglePostLike(postId);
      if (!r.ok) {
        setState(before);
        setError(r.error);
      } else setState({ liked: r.liked, count: before.count + (r.liked === before.liked ? 0 : r.liked ? 1 : -1) });
    });

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        aria-pressed={state.liked}
        disabled={pending}
        onClick={toggle}
        className={`${shape} cursor-pointer ${state.liked ? "border-ink bg-ink text-white" : "border-[#CFCFCF] bg-page hover:border-ink"}`}
      >
        <Heart filled={state.liked} />
        {state.liked ? "Liked" : "Like"}
        {label && <span className={state.liked ? "text-white/80" : "text-muted"}>{label}</span>}
      </button>
      {error && (
        <span role="alert" className="text-sm font-semibold">
          {error}
        </span>
      )}
    </div>
  );
}
