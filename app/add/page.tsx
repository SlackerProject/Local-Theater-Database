import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { emptyCredit, emptyFormState, looksLikeFormState } from "@/lib/submission";
import { SiteFooter, SiteHeader } from "@/components/SiteHeader";
import { AddProductionForm } from "./AddProductionForm";

export const metadata: Metadata = { title: "Add a Production" };

export default function AddProductionPage({ searchParams }: PageProps<"/add">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-[1180px] flex-1 flex-col gap-8 px-4 pb-16 pt-8 md:px-8 md:pt-12">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
          <div className="flex flex-col gap-2">
            <h1 className="display text-[40px] md:text-[56px]">Add a Production</h1>
            <p className="m-0 max-w-[640px] italic text-muted">
              One form adds the show, the company, the location, and everyone in it. Anything new gets created as you go.
            </p>
          </div>
          <Link href="/" className="link-quiet inline-flex min-h-11 items-center font-semibold text-muted">
            Cancel
          </Link>
        </div>
        <Suspense fallback={<p className="text-muted">Loading the form…</p>}>
          <FormForSignedInMember searchParams={searchParams} />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}

async function FormForSignedInMember({ searchParams }: Pick<PageProps<"/add">, "searchParams">) {
  const { to, company } = await searchParams;
  const isId = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);
  const addTo = isId(to) ? to : null;
  const forCompany = !addTo && isId(company) ? company : null;
  const user = await getCurrentUser();
  if (!user)
    redirect(`/signin?next=${encodeURIComponent(addTo ? `/add?to=${addTo}` : forCompany ? `/add?company=${forCompany}` : "/add")}`);

  const supabase = await createClient();
  // For performances at a different venue (touring shows)
  const { data: venueRows } = await supabase.from("locations").select("id, name, town").order("name");
  const venues = venueRows ?? [];
  const defaultYear = new Date().toLocaleDateString("en-US", { year: "numeric", timeZone: "America/New_York" });
  // Who publishes straight away: moderators, and team members for their companies
  const { data: myTeams } = await supabase
    .from("company_reps")
    .select("organization_id")
    .eq("user_id", user.id)
    .eq("status", "active");
  const publish = { moderator: hasRole(user, "moderator"), orgs: (myTeams ?? []).map((r) => r.organization_id) };

  // "Add cast, crew, dates or a poster" from a production page: start a
  // fresh form for that production (any saved draft is left alone)
  if (addTo) {
    const { data: p } = await supabase
      .from("productions")
      .select("id, year, title_override, location_id, organization_id, show:shows(title)")
      .eq("id", addTo)
      .maybeSingle();
    if (p?.show) {
      const initial = emptyFormState(defaultYear);
      initial.existingProduction = {
        id: p.id,
        label: `${p.title_override ?? p.show.title} (${p.year})`,
        hasLocation: !!p.location_id,
        orgId: p.organization_id,
      };
      initial.credits = [emptyCredit("crew", "c0"), emptyCredit("cast", "c1")];
      return <AddProductionForm initial={initial} defaultYear={defaultYear} venues={venues} publish={publish} addingTo />;
    }
  }

  // "+ Add a Production" on a company page: the company and its primary
  // venue (else the venue it uses most) are already picked
  if (forCompany) {
    const { data: org } = await supabase
      .from("organizations")
      .select("id, slug, name, town, state, home:locations!organizations_home_location_id_fkey(id, slug, name, street_address, town, state)")
      .eq("id", forCompany)
      .maybeSingle();
    // A saved draft for this same company carries on where it left off
    const { data: draft } = await supabase.from("submission_drafts").select("data").eq("user_id", user.id).maybeSingle();
    const saved = draft && looksLikeFormState(draft.data) ? draft.data : null;
    if (org && saved?.organization?.choice.kind === "existing" && saved.organization.choice.match.id === org.id)
      return <AddProductionForm initial={saved} defaultYear={defaultYear} venues={venues} publish={publish} />;
    if (org) {
      let venue = org.home;
      if (!venue) {
        const { data: used } = await supabase
          .from("productions")
          .select("location:locations(id, slug, name, street_address, town, state)")
          .eq("organization_id", org.id)
          .not("location_id", "is", null);
        const tally = new Map<string, { n: number; loc: NonNullable<NonNullable<typeof used>[number]["location"]> }>();
        for (const r of used ?? []) {
          if (!r.location) continue;
          const t = tally.get(r.location.id) ?? { n: 0, loc: r.location };
          t.n++;
          tally.set(r.location.id, t);
        }
        venue = [...tally.values()].sort((a, b) => b.n - a.n)[0]?.loc ?? null;
      }
      const initial = emptyFormState(defaultYear);
      initial.organization = {
        query: org.name,
        choice: { kind: "existing", match: { id: org.id, slug: org.slug, label: org.name, detail: [org.town, org.state].filter(Boolean).join(", ") } },
        town: "",
        website: "",
        editing: false,
      };
      if (venue)
        initial.location = {
          query: venue.name,
          choice: {
            kind: "existing",
            match: { id: venue.id, slug: venue.slug, label: venue.name, detail: [venue.street_address, venue.town, venue.state].filter(Boolean).join(", ") },
          },
          address: "",
          town: "",
          editing: false,
        };
      return <AddProductionForm initial={initial} defaultYear={defaultYear} venues={venues} publish={publish} fresh />;
    }
  }

  const { data: draft } = await supabase
    .from("submission_drafts")
    .select("data")
    .eq("user_id", user.id)
    .maybeSingle();

  const initial = draft && looksLikeFormState(draft.data) ? draft.data : null;
  return <AddProductionForm initial={initial} defaultYear={defaultYear} venues={venues} publish={publish} />;
}
