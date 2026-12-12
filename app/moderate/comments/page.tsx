import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { SiteFooter, SiteHeader } from "@/components/SiteHeader";
import { ModerationNav } from "../ModerationNav";
import { CommentActions } from "@/app/updates/[slug]/CommentParts";

export const metadata: Metadata = { title: "Comments · Moderation" };

export default function CommentsPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-[1180px] flex-1 flex-col gap-6 px-4 pb-16 pt-8 md:px-8 md:pt-12">
        <h1 className="display text-[40px] md:text-[56px]">Moderation</h1>
        <Suspense fallback={<p className="text-muted">Loading…</p>}>
          <ModerationNav current="/moderate/comments" />
          <CommentList />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { timeZone: "America/New_York", dateStyle: "medium", timeStyle: "short" });

// Comments on updates: the ones waiting for approval, then the latest
async function CommentList() {
  const user = await getCurrentUser();
  if (!user) redirect("/signin?next=/moderate/comments");
  if (!hasRole(user, "moderator")) return <p className="text-muted">Only moderators and the admin can see this.</p>;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("post_comments")
    .select(
      "id, body, status, created_at, author:profiles!post_comments_author_id_fkey(username, display_name), post:posts!post_comments_post_id_fkey(slug, title)",
    )
    .order("created_at", { ascending: false })
    .limit(150);
  const comments = data ?? [];
  const waiting = comments.filter((c) => c.status === "held");
  const recent = comments.filter((c) => c.status !== "held").slice(0, 100);

  const list = (rows: typeof comments) => (
    <ol className="m-0 flex list-none flex-col gap-3 p-0">
      {rows.map((c) => (
        <li key={c.id} className={`flex flex-col gap-1.5 border-t border-rule pt-3 ${c.status === "removed" ? "opacity-60" : ""}`}>
          <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm text-muted">
            {c.author && (
              <Link href={`/moderate/members?q=${encodeURIComponent(c.author.username)}`} className="font-bold text-ink">
                {c.author.display_name} (@{c.author.username})
              </Link>
            )}
            <span>on</span>
            {c.post && (
              <Link href={`/updates/${c.post.slug}#comments`} className="font-semibold">
                {c.post.title}
              </Link>
            )}
            <span>· {when(c.created_at)}</span>
            {c.status === "removed" && <span className="tag">Removed</span>}
          </span>
          <p className="m-0 max-w-[720px] whitespace-pre-line break-words">{c.body}</p>
          <CommentActions id={c.id} status={c.status} isMod mine={false} />
        </li>
      ))}
    </ol>
  );

  return (
    <>
      {error && <p className="callout m-0">Couldn’t load comments: {error.message}</p>}
      <section className="flex flex-col gap-3">
        <h2 className="m-0 text-[22px] font-extrabold">Waiting for approval</h2>
        {waiting.length ? list(waiting) : <p className="m-0 text-muted">Nothing waiting.</p>}
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="m-0 text-[22px] font-extrabold">Recent comments</h2>
        {recent.length ? list(recent) : <p className="m-0 text-muted">No comments yet.</p>}
      </section>
    </>
  );
}
