"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isRepRole } from "@/lib/companyReps";

type Result = { ok: true } | { ok: false; error: string };

async function run(fn: () => PromiseLike<{ error: { message: string } | null }>, paths: string[]): Promise<Result> {
  const { error } = await fn();
  if (error) return { ok: false, error: error.message };
  for (const p of paths) revalidatePath(p);
  return { ok: true };
}

const pagesFor = (slug: string) => [`/company/${slug}`, `/company/${slug}/home`, "/notifications", "/moderate"];

export async function requestToHelpRun(orgId: string, slug: string, role: string, note: string): Promise<Result> {
  if (!isRepRole(role)) return { ok: false, error: "Pick your role." };
  const supabase = await createClient();
  return run(() => supabase.rpc("request_company_rep", { p_org: orgId, p_role: role, p_note: note.slice(0, 500) }), pagesFor(slug));
}

export async function inviteTeammate(orgId: string, slug: string, userId: string, role: string): Promise<Result> {
  if (!isRepRole(role)) return { ok: false, error: "Pick their role." };
  const supabase = await createClient();
  return run(() => supabase.rpc("invite_company_rep", { p_org: orgId, p_user: userId, p_role: role }), pagesFor(slug));
}

export async function answerInvite(id: string, slug: string, accept: boolean): Promise<Result> {
  const supabase = await createClient();
  return run(() => supabase.rpc("answer_company_rep_invite", { p_id: id, p_accept: accept }), pagesFor(slug));
}

// Step down, cancel a request or invitation, or take someone off the team
export async function endRole(id: string, slug: string): Promise<Result> {
  const supabase = await createClient();
  return run(() => supabase.rpc("end_company_rep", { p_id: id }), pagesFor(slug));
}

// "Still helping run it?" Yes
export async function stillHelping(id: string, slug: string): Promise<Result> {
  const supabase = await createClient();
  return run(() => supabase.rpc("confirm_company_rep", { p_id: id }), pagesFor(slug));
}

export async function reviewRepRequest(id: string, slug: string, approve: boolean): Promise<Result> {
  const supabase = await createClient();
  return run(() => supabase.rpc("review_company_rep", { p_id: id, p_approve: approve }), pagesFor(slug));
}

// Members to invite, by name or username
export async function findMembers(q: string): Promise<{ id: string; username: string; name: string }[]> {
  const term = q.trim().replace(/[%_,()]/g, " ").trim();
  if (term.length < 2) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from("profiles")
    .select("id, username, display_name")
    .is("banned_at", null)
    .or(`display_name.ilike.%${term}%,username.ilike.%${term}%`)
    .order("display_name")
    .limit(8);
  return (data ?? []).map((p) => ({ id: p.id, username: p.username, name: p.display_name }));
}
