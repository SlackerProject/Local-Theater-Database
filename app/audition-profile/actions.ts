"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { NO_SINGING, PLAYS, VOICE_TYPES, profileProblems, type ActingProfile, type VoiceType } from "@/lib/acting";

type Result = { ok: true } | { ok: false; error: string };

// Save the member's own audition profile (the database only lets them touch
// their own row). The ZIP code's spot is looked up in the browser and
// rounded there, so only the rounded spot arrives here.
export async function saveActingProfile(input: ActingProfile): Promise<Result> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { ok: false, error: "Please sign in again." };

  const plays = PLAYS.map((p) => p.value).filter((v) => input.plays.includes(v));
  const voices = [...VOICE_TYPES.map((v) => v.value as VoiceType), NO_SINGING as VoiceType].filter((v) => input.voice_types.includes(v));
  const noSinging = voices.includes(NO_SINGING);
  const zip = input.postal_code?.trim() || null;
  const hasSpot = !!zip && Number.isFinite(input.latitude) && Number.isFinite(input.longitude);
  const row: ActingProfile = {
    age_min: input.age_min,
    age_max: input.age_max,
    plays,
    voice_types: noSinging ? [NO_SINGING] : voices,
    range_low: noSinging ? null : input.range_low || null,
    range_high: noSinging ? null : input.range_high || null,
    postal_code: zip,
    latitude: hasSpot ? Math.round(input.latitude! * 100) / 100 : null,
    longitude: hasSpot ? Math.round(input.longitude! * 100) / 100 : null,
    radius_miles: input.radius_miles,
  };
  const problems = profileProblems(row);
  if (problems.length) return { ok: false, error: problems[0] };
  if (zip && !hasSpot) return { ok: false, error: "Couldn’t find that ZIP code. Please check it and try again." };

  const { error } = await supabase.from("acting_profiles").upsert({ user_id: data.user.id, ...row });
  if (error) return { ok: false, error: "That didn’t save. Please try again." };
  revalidatePath("/audition-profile");
  revalidatePath("/auditions");
  return { ok: true };
}

export async function deleteActingProfile(): Promise<Result> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { ok: false, error: "Please sign in again." };
  const { error } = await supabase.from("acting_profiles").delete().eq("user_id", data.user.id);
  if (error) return { ok: false, error: "That didn’t work. Please try again." };
  revalidatePath("/audition-profile");
  revalidatePath("/auditions");
  return { ok: true };
}
