import Link from "next/link";
import { hasRole, type CurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { CommentActions, CommentForm, CommentsSwitch } from "./CommentParts";

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { timeZone: "America/New_York", dateStyle: "medium", timeStyle: "short" });

type Post = { id: string; slug: string; created_by: string | null; comments_open: boolean };

// The comments under an update. Everyone reads approved ones; members
// comment; moderators also see waiting and removed ones and act on them.
export async function Comments({ post, user }: { post: Post; user: CurrentUser | null }) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("post_comments")
    .select("id, body, status, created_at, author_id, author:profiles!post_comments_author_id_fkey(username, display_name)")
    .eq("post_id", post.id)
    .order("created_at");
  return <CommentsView post={post} user={user} comments={data ?? []} />;
}

export type CommentRow = {
  id: string;
  body: string;
  status: string;
  created_at: string;
  author_id: string;
  author: { username: string; display_name: string } | null;
};

export function CommentsView({ post, user, comments }: { post: Post; user: CurrentUser | null; comments: CommentRow[] }) {
  const isMod = hasRole(user, "moderator");
  const shown = comments.filter((c) => c.status === "published").length;

  return (
    <section aria-labelledby="comments" className="flex flex-col gap-4 border-t border-rule pt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="comments" className="m-0 text-[24px] font-extrabold tracking-[-0.01em]">
          Comments{shown > 0 && <span className="text-muted"> {shown}</span>}
        </h2>
        {isMod && <CommentsSwitch postId={post.id} open={post.comments_open} />}
      </div>

      {comments.length > 0 && (
        <ol className="m-0 flex list-none flex-col gap-3 p-0">
          {comments.map((c) => {
            const mine = user?.id === c.author_id;
            return (
              <li
                key={c.id}
                className={`flex flex-col gap-1.5 rounded-md border px-4 py-3 ${
                  c.status === "held" ? "border-dashed border-[#CFCFCF]" : "border-rule"
                } ${c.status === "removed" ? "opacity-60" : ""}`}
              >
                <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm text-muted">
                  {c.author ? (
                    <Link href={`/u/${c.author.username}`} className="font-bold text-ink">
                      {c.author.display_name}
                    </Link>
                  ) : (
                    <strong className="text-ink">A member</strong>
                  )}
                  {c.author_id === post.created_by && <span className="tag">Author</span>}
                  <span>{when(c.created_at)}</span>
                  {c.status === "held" && <span className="tag">Waiting for approval</span>}
                  {c.status === "removed" && <span className="tag">Removed</span>}
                </span>
                <p className="m-0 whitespace-pre-line break-words text-[16px]">{c.body}</p>
                {(isMod || mine) && <CommentActions id={c.id} status={c.status} isMod={isMod} mine={mine} />}
              </li>
            );
          })}
        </ol>
      )}

      {!post.comments_open ? (
        <p className="m-0 text-muted">Comments are closed.</p>
      ) : user ? (
        <CommentForm postId={post.id} />
      ) : (
        <p className="m-0">
          <Link href={`/signin?next=${encodeURIComponent(`/updates/${post.slug}#comments`)}`} className="font-semibold">
            Sign in to comment
          </Link>
        </p>
      )}
    </section>
  );
}
