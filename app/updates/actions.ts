"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

// Site updates. The database functions check that the caller is the admin.

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

export async function savePost(id: string | null, title: string, summary: string, body: string): Promise<Result<{ id: string; slug: string }>> {
  const supabase = await createClient();
  // A null id makes a new post (the generated types don't know null is allowed)
  const { data: slug, error } = await supabase.rpc("save_post", { p_id: id as string, p_title: title, p_summary: summary, p_body: body });
  if (error || !slug) return { ok: false, error: error?.message ?? "Couldn’t save." };
  const { data: post } = await supabase.from("posts").select("id").eq("slug", slug).single();
  revalidatePath("/updates");
  revalidatePath(`/updates/${slug}`);
  revalidatePath("/");
  return { ok: true, id: post?.id ?? id ?? "", slug };
}

export async function publishPost(id: string): Promise<Result<{ notified: number }>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("publish_post", { p_id: id });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/updates", "layout");
  revalidatePath("/");
  return { ok: true, notified: data ?? 0 };
}

export async function unpublishPost(id: string): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("unpublish_post", { p_id: id });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/updates", "layout");
  revalidatePath("/");
  return { ok: true };
}

// Opening a post clears its "New update" notification
export async function markUpdateRead(postId: string): Promise<void> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return;
  await supabase.rpc("mark_update_read", { p_post_id: postId });
}

// Comments. The database checks who may do what, holds first comments for
// approval and limits how fast anyone can post.

export async function addComment(
  postId: string,
  body: string,
  trap: { website: string; openedAt: number },
): Promise<Result<{ status: "published" | "held" }>> {
  // Bots fill every field and post at once; people don't
  if (trap.website) return { ok: true, status: "held" };
  if (Date.now() - trap.openedAt < 3000) return { ok: false, error: "Please take a moment before posting." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("add_post_comment", { p_post_id: postId, p_body: body });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/updates", "layout");
  return { ok: true, status: data === "published" ? "published" : "held" };
}

export async function deleteOwnComment(id: string): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_own_post_comment", { p_id: id });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/updates", "layout");
  return { ok: true };
}

export async function moderateComment(id: string, action: "approve" | "remove"): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("moderate_post_comment", { p_id: id, p_action: action });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/updates", "layout");
  revalidatePath("/moderate/comments");
  return { ok: true };
}

export async function setCommentsOpen(postId: string, open: boolean): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_post_comments_open", { p_post_id: postId, p_open: open });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/updates", "layout");
  return { ok: true };
}

// Like or unlike an update
export async function togglePostLike(postId: string): Promise<Result<{ liked: boolean }>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("toggle_post_like", { p_post_id: postId });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/updates", "layout");
  return { ok: true, liked: !!data };
}
