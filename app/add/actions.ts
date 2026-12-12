"use server";

import { after } from "next/server";
import { fillVenuePins } from "@/lib/geocode";
import { createClient } from "@/lib/supabase/server";
import { buildBundle, checkBundle, looksLikeFormState, type FormState } from "@/lib/submission";
import type { Json } from "@/lib/database.types";

// published: the production went live at once (a company team member or a
// moderator). heldBack: it could have, but publishing failed, so it waits for
// a moderator instead.
export type ActionResult =
  | { ok: true; savedAt?: string; submissionId?: string; published?: { slug: string }; heldBack?: boolean }
  | { ok: false; problems: string[] };

const MAX_BYTES = 200_000;

async function signedInClient() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return { supabase, userId: data.user?.id ?? null };
}

export async function submitProduction(state: FormState, keepDraft = false): Promise<ActionResult> {
  if (!looksLikeFormState(state) || JSON.stringify(state).length > MAX_BYTES) {
    return { ok: false, problems: ["Something went wrong reading the form. Please reload and try again."] };
  }
  const { supabase, userId } = await signedInClient();
  if (!userId) return { ok: false, problems: ["Your session ended. Sign in again, then submit."] };

  // Rebuild the bundle here rather than trusting one sent from the browser
  const { problems, bundle } = buildBundle(state);
  if (!bundle) return { ok: false, problems };

  const { data, error } = await supabase
    .from("edit_proposals")
    .insert({
      entity_table: "production_submission",
      changes: bundle as unknown as NonNullable<Json>,
      proposed_by: userId,
    })
    .select("id")
    .single();
  if (error) return { ok: false, problems: [`We couldn’t save your submission: ${error.message}`] };

  if (!keepDraft) await supabase.from("submission_drafts").delete().eq("user_id", userId);

  // Team members publish their own company's productions straight away;
  // publish_submission() checks that and returns null for everyone else
  const { data: canPublish } = await supabase.rpc("submission_publish_ok", { b: bundle as unknown as Json });
  if (!canPublish || checkBundle(bundle).length) return { ok: true, submissionId: data.id };
  const { data: productionId, error: publishError } = await supabase.rpc("publish_submission", { p_proposal_id: data.id });
  if (publishError || !productionId) return { ok: true, submissionId: data.id, heldBack: true };
  after(() => fillVenuePins(supabase)); // a new venue gets its map pin
  const { data: production } = await supabase.from("productions").select("slug").eq("id", productionId).single();
  return { ok: true, submissionId: data.id, published: { slug: production?.slug ?? "" } };
}

export async function saveDraft(state: FormState): Promise<ActionResult> {
  if (!looksLikeFormState(state) || JSON.stringify(state).length > MAX_BYTES) {
    return { ok: false, problems: ["This draft is too large to save."] };
  }
  const { supabase, userId } = await signedInClient();
  if (!userId) return { ok: false, problems: ["Your session ended. Sign in again to save."] };

  const { data, error } = await supabase
    .from("submission_drafts")
    .upsert({ user_id: userId, data: state as unknown as NonNullable<Json> })
    .select("updated_at")
    .single();
  if (error) return { ok: false, problems: [`We couldn’t save your draft: ${error.message}`] };
  return { ok: true, savedAt: data.updated_at };
}

export async function discardDraft(): Promise<ActionResult> {
  const { supabase, userId } = await signedInClient();
  if (!userId) return { ok: false, problems: ["Your session ended."] };
  await supabase.from("submission_drafts").delete().eq("user_id", userId);
  return { ok: true };
}
