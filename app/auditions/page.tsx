import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth";
import { currentTime } from "@/lib/calendar";
import { AuditionList } from "@/components/AuditionList";
import { SiteFooter, SiteHeader } from "@/components/SiteHeader";
import { fittingRoles, milesBetween, type MatchProfile } from "@/lib/matching";
import { isFullBreakdown, showSings, type StoredRole } from "@/lib/auditionRoles";

export const metadata: Metadata = { title: "Auditions" };

const VIEWS = [
  { value: "for-you", label: "For You" },
  { value: "following", label: "Following" },
  { value: "all", label: "All" },
] as const;
type View = (typeof VIEWS)[number]["value"];

// Audition finder: For You (roles that fit the member's audition profile,
// within their distance), Following (companies they follow) and All
export default function AuditionsPage({ searchParams }: PageProps<"/auditions">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-[880px] flex-1 flex-col gap-7 px-4 pb-16 pt-8 md:px-8 md:pt-12">
        <h1 className="display text-[40px] md:text-[56px]">Auditions</h1>
        <Suspense fallback={<p className="text-muted">Loading…</p>}>
          <Finder searchParams={searchParams} />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}

type Coords = { latitude: number | null; longitude: number | null } | null | undefined;
const point = (...places: Coords[]) => {
  const c = places.find((x) => x?.latitude != null && x?.longitude != null);
  return c ? { lat: c.latitude!, lng: c.longitude! } : null;
};

async function Finder({ searchParams }: Pick<PageProps<"/auditions">, "searchParams">) {
  await connection();
  const { view: asked } = await searchParams;
  const user = await getCurrentUser();
  const supabase = await createClient();
  const now = currentTime().toISOString();

  const [{ data }, { data: profile }, { data: follows }] = await Promise.all([
    supabase
      .from("auditions")
      .select(
        `id, starts_at, ends_at, label, place, venue:locations(name, town, latitude, longitude),
         production:productions!inner(id, slug, year, title_override, is_hidden, audition_all_genders,
           color_ground, color_ground_2, color_ink, color_soft, color_accent, color_edge,
           location:locations(latitude, longitude),
           audition_roles(name, young, age_min, age_max, gender, voice_types, range_low, range_high, about, sort_order),
           show:shows(title, type),
           organization:organizations(id, name, town, home:locations!organizations_home_location_id_fkey(latitude, longitude)),
           poster:media!productions_poster_fk(thumb_key))`,
      )
      .gte("starts_at", now)
      .eq("production.is_hidden", false)
      .order("starts_at")
      .limit(500),
    user
      ? supabase
          .from("acting_profiles")
          .select("age_min, age_max, plays, voice_types, latitude, longitude, radius_miles")
          .eq("user_id", user.id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    user
      ? supabase.from("follows").select("organization_id").eq("user_id", user.id).not("organization_id", "is", null)
      : Promise.resolve({ data: [] as { organization_id: string | null }[] }),
  ]);
  const me = profile as MatchProfile | null;
  const followed = new Set((follows ?? []).map((f) => f.organization_id));
  const home = me?.latitude != null && me.longitude != null ? { lat: me.latitude, lng: me.longitude } : null;

  // One entry per production, at its next session
  type Entry = {
    next: NonNullable<typeof data>[number];
    count: number;
    roles: StoredRole[];
    fits: string[];
    miles: number | null;
    following: boolean;
    full: boolean;
  };
  const byProduction = new Map<string, Entry>();
  for (const a of data ?? []) {
    const p = a.production;
    if (!p?.show) continue;
    const entry = byProduction.get(p.id);
    if (entry) {
      entry.count++;
      continue;
    }
    const roles = [...(p.audition_roles ?? [])].sort((x, y) => x.sort_order - y.sort_order) as StoredRole[];
    const where = point(a.venue, p.location, p.organization?.home);
    byProduction.set(p.id, {
      next: a,
      count: 1,
      roles,
      fits: me ? fittingRoles(roles, me, p.audition_all_genders).map((i) => roles[i].name) : [],
      miles: home && where ? milesBetween(home, where) : null,
      following: !!p.organization && followed.has(p.organization.id),
      full: isFullBreakdown(roles, showSings(p.show.type)),
    });
  }
  // Full Breakdowns first, then soonest first (the order they arrived in)
  const rows = [...byProduction.values()].sort((a, b) => Number(b.full) - Number(a.full));
  const near = (r: Entry) => !home || (r.miles !== null && r.miles <= (me?.radius_miles ?? 25));
  const hasBreakdown = (r: Entry) => r.roles.some((x) => x.age_min != null || x.age_max != null || x.gender || x.voice_types.length);

  const forYou = me ? rows.filter((r) => near(r) && r.fits.length) : [];
  const nearbyNoRoles = me ? rows.filter((r) => near(r) && !hasBreakdown(r)) : [];
  const following = rows.filter((r) => r.following);

  const view: View = VIEWS.some((v) => v.value === asked) ? (asked as View) : me ? "for-you" : "all";
  const path = view === "all" && !me ? "/auditions" : `/auditions?view=${view}`;
  const listProps = { signedIn: !!user, path, showMiles: !!home };

  return (
    <>
      {user && (
        <nav aria-label="Audition views" className="-mt-2 flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-rule">
          {VIEWS.map((v) => {
            const n = v.value === "for-you" ? (me ? forYou.length : null) : v.value === "following" ? following.length : rows.length;
            const active = v.value === view;
            return (
              <Link
                key={v.value}
                href={`/auditions?view=${v.value}`}
                aria-current={active ? "page" : undefined}
                className={`link-quiet -mb-px flex min-h-11 items-center gap-1.5 border-b-[3px] font-bold ${active ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink"}`}
              >
                {v.label}
                {n !== null && <span className="font-semibold text-muted">({n})</span>}
              </Link>
            );
          })}
          {me && (
            <Link href="/audition-profile" className="ml-auto py-2 text-sm font-semibold">
              Edit My Audition Profile
            </Link>
          )}
        </nav>
      )}

      {!me && (view === "for-you" || !user) && (
        <Link href="/audition-profile" className="link-quiet callout flex items-center justify-between gap-4 font-semibold">
          <span>Set up your audition profile to see auditions that fit you.</span>
          <span aria-hidden="true">→</span>
        </Link>
      )}

      {view === "for-you" && me && (
        <>
          {forYou.length ? (
            <AuditionList rows={forYou} {...listProps} />
          ) : (
            <p className="m-0 text-muted">No listed roles fit your audition profile right now.</p>
          )}
          {nearbyNoRoles.length > 0 && (
            <section className="flex flex-col gap-2 pt-4">
              <h2 className="heading text-[22px]">Nearby, Roles Not Listed</h2>
              <AuditionList rows={nearbyNoRoles} {...listProps} />
            </section>
          )}
        </>
      )}

      {view === "following" &&
        (following.length ? (
          <AuditionList rows={following} {...listProps} />
        ) : (
          <p className="m-0 text-muted">No auditions from companies you follow right now.</p>
        ))}

      {view === "all" &&
        (rows.length ? (
          <AuditionList rows={rows} {...listProps} />
        ) : (
          <p className="m-0 text-muted">
            No auditions are listed right now. When a company posts audition dates on a production’s page, they’ll appear here.
          </p>
        ))}
    </>
  );
}
