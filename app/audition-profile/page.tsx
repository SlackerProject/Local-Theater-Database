import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { SiteFooter, SiteHeader } from "@/components/SiteHeader";
import { EMPTY_PROFILE, type ActingProfile } from "@/lib/acting";
import { AuditionProfileForm } from "./AuditionProfileForm";

export const metadata: Metadata = { title: "Your Audition Profile" };

export default function AuditionProfilePage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-[760px] flex-1 flex-col gap-6 px-4 pb-16 pt-8 md:px-8 md:pt-12">
        <div className="flex flex-col gap-2">
          <h1 className="display text-[40px] md:text-[56px]">Your Audition Profile</h1>
          <p className="m-0 flex items-center gap-1.5 text-muted">
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="5" y="11" width="14" height="9.5" rx="2" />
              <path d="M8 11V8a4 4 0 0 1 8 0v3" />
            </svg>
            Private. Only you can see this.
          </p>
        </div>
        <Suspense fallback={<p className="text-muted">Loading…</p>}>
          <Profile />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}

async function Profile() {
  const user = await getCurrentUser();
  if (!user) redirect("/signin?next=/audition-profile");
  const supabase = await createClient();
  const { data } = await supabase
    .from("acting_profiles")
    .select("age_min, age_max, plays, voice_types, range_low, range_high, postal_code, latitude, longitude, radius_miles")
    .eq("user_id", user.id)
    .maybeSingle();
  return <AuditionProfileForm initial={(data as ActingProfile | null) ?? EMPTY_PROFILE} exists={!!data} />;
}
