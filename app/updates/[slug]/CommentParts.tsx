"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addComment, deleteOwnComment, moderateComment, setCommentsOpen } from "../actions";

const small =
  "inline-flex min-h-10 cursor-pointer items-center rounded-md border border-[#CFCFCF] bg-page px-3 text-sm font-semibold hover:border-ink disabled:opacity-50";

// Write a comment. The hidden "website" box is a trap only bots fill in.
export function CommentForm({ postId }: { postId: string }) {
  const router = useRouter();
  const boxId = useId();
  const [body, setBody] = useState("");
  const [website, setWebsite] = useState("");
  const openedAt = useRef(0);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();

  useEffect(() => {
    openedAt.current = Date.now();
  }, []);

  const post = () =>
    start(async () => {
      setError("");
      setNote("");
      if (body.trim().length < 2) return setError("Write a comment first.");
      const r = await addComment(postId, body, { website, openedAt: openedAt.current });
      if (!r.ok) return setError(r.error);
      setBody("");
      setNote(r.status === "held" ? "Thanks! Your comment will appear once it’s approved." : "Posted!");
      router.refresh();
    });

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={boxId} className="text-sm font-semibold">
        Add a comment
      </label>
      <textarea
        id={boxId}
        rows={4}
        maxLength={2000}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        className="field w-full p-3 text-[16px]"
      />
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>
          Website
          <input type="text" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={pending} onClick={post} className="btn-primary min-h-11 px-5 text-[15px]">
          {pending ? "Posting…" : "Post comment"}
        </button>
        {error && (
          <span role="alert" className="text-sm font-semibold">
            {error}
          </span>
        )}
        {note && (
          <span role="status" className="text-sm font-semibold">
            {note}
          </span>
        )}
      </div>
    </div>
  );
}

// Under a comment: moderators approve, remove or restore; the writer deletes
export function CommentActions({ id, status, isMod, mine }: { id: string; status: string; isMod: boolean; mine: boolean }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  const run = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>) =>
    start(async () => {
      setError("");
      const r = await fn();
      if (r.ok) router.refresh();
      else setError(r.error);
    });

  return (
    <div className="flex flex-wrap items-center gap-2">
      {isMod && status !== "published" && (
        <button type="button" disabled={pending} onClick={() => run(() => moderateComment(id, "approve"))} className={small}>
          {status === "held" ? "Approve" : "Restore"}
        </button>
      )}
      {isMod && status !== "removed" && (
        <button type="button" disabled={pending} onClick={() => run(() => moderateComment(id, "remove"))} className={small}>
          Remove
        </button>
      )}
      {mine && !isMod && (
        <button
          type="button"
          disabled={pending}
          onClick={() => confirm("Delete your comment?") && run(() => deleteOwnComment(id))}
          className="btn-text text-[15px]"
        >
          Delete
        </button>
      )}
      {error && (
        <span role="alert" className="text-sm font-semibold">
          {error}
        </span>
      )}
    </div>
  );
}

// Moderators: turn comments on or off for this update
export function CommentsSwitch({ postId, open }: { postId: string; open: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await setCommentsOpen(postId, !open);
          if (r.ok) router.refresh();
        })
      }
      className={small}
    >
      {open ? "Turn off comments" : "Turn on comments"}
    </button>
  );
}
