import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { titleWithVersion } from "@/lib/show-version";
import { createClient } from "@/lib/supabase/server";
import {
  FIELDS,
  KINDS,
  type FieldValue,
  type PageKind,
} from "@/lib/corrections";
import { localDate, localHHMM } from "@/lib/calendar";
import { SiteFooter, SiteHeader } from "@/components/SiteHeader";
import {
  CorrectionForm,
  type CreditLine,
  type PerformanceLine,
  type RoleLine,
} from "./CorrectionForm";
import type { VenueOption } from "@/components/VenueSelect";
import { mediaUrl } from "@/lib/media";
import { PosterUploader } from "@/components/uploads/UploadPanels";
import { SameAsLink } from "./SameAsLink";

export const metadata: Metadata = { title: "Correction" };

export default function EditPage({ params, searchParams }: PageProps<"/edit/[kind]/[slug]">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-[980px] flex-1 flex-col gap-6 px-4 pb-16 pt-8 md:px-8 md:pt-10">
        <Suspense fallback={<p className="text-muted">Loading…</p>}>
          <Edit params={params} searchParams={searchParams} />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}

async function Edit({
  params,
  searchParams,
}: Pick<PageProps<"/edit/[kind]/[slug]">, "params" | "searchParams">) {
  const { kind, slug } = await params;
  // ?field=description opens that field, ready to fix (from Company Home)
  const { field: fieldParam } = await searchParams;
  if (!(kind in KINDS)) notFound();
  const pageKind = kind as PageKind;
  const { table } = KINDS[pageKind];
  const pagePath = `/${pageKind}/${slug}`;

  const user = await getCurrentUser();
  if (!user)
    redirect(`/signin?next=${encodeURIComponent(`/edit/${pageKind}/${slug}${typeof fieldParam === "string" ? `?field=${fieldParam}` : ""}`)}`);
  const supabase = await createClient();

  const fields = FIELDS[table];
  const focusField = typeof fieldParam === "string" && fields.some((f) => f.key === fieldParam) ? fieldParam : undefined;
  const columns = ["id", ...fields.map((f) => f.key)].join(", ");
  const { data: row } = await supabase
    .from(table)
    .select(columns)
    .eq("slug", slug)
    .maybeSingle();
  if (!row) notFound();
  const record = row as unknown as Record<string, FieldValue> & { id: string };

  const current: Record<string, FieldValue> = {};
  for (const f of fields) current[f.key] = record[f.key] ?? null;
  const labels: Record<string, string> = {};
  const locked: Record<string, string> = {};
  let name = String(record.display_name ?? record.name ?? record.title ?? slug);
  let credits: CreditLine[] | undefined;
  let performances: PerformanceLine[] | undefined;
  let venues: VenueOption[] = [];
  // The poster, changed through the uploader (reviewed separately)
  let poster: { thumb: string | null; ground: string | null } | undefined;
  // Productions and shows edit the show's roles
  // Moderators and the company's team can add a different version of the show
  let showVersions: { productionId: string; title: string; version: string | null } | undefined;
  let roleShow: { id: string; title: string } | null =
    table === "shows" ? { id: record.id, title: name } : null;

  // The company whose team can publish this page directly
  let teamOrg: string | null = table === "organizations" ? record.id : null;

  if (table === "organizations") {
    const { data: o } = await supabase
      .from("organizations")
      .select("home:locations!organizations_home_location_id_fkey(name)")
      .eq("id", record.id)
      .maybeSingle();
    if (o?.home) labels.home_location_id = o.home.name;
  }

  if (table === "productions") {
    const { data: p } = await supabase
      .from("productions")
      .select(
        `year, title_override, show:shows(id, title, version), organization:organizations(id, name), location:locations(name),
         poster:media!productions_poster_fk(thumb_key, palette),
         credits(id, kind, role_name, billing_order, is_understudy, is_young_performer, person:people(id, display_name), character:show_characters(id, name)),
         performances(id, starts_at, label, is_cancelled, location_id)`,
      )
      .eq("id", record.id)
      .single();
    name = `${p?.title_override ?? titleWithVersion(p?.show?.title ?? "", p?.show?.version)} (${p?.year})`;
    poster = {
      thumb: mediaUrl(p?.poster?.thumb_key),
      ground:
        (p?.poster?.palette as { ground?: string } | null)?.ground ?? null,
    };
    if (p?.show) roleShow = { id: p.show.id, title: p.show.title };
    if (p?.show) labels.show_id = titleWithVersion(p.show.title, p.show.version);
    if (p?.show) showVersions = { productionId: record.id, title: p.show.title, version: p.show.version };
    if (p?.organization) labels.organization_id = p.organization.name;
    teamOrg = p?.organization?.id ?? null;
    if (p?.location) labels.location_id = p.location.name;
    credits = (p?.credits ?? [])
      .sort((a, b) => a.billing_order - b.billing_order)
      .map((c) => ({
        id: c.id,
        kind: c.kind,
        person: c.is_young_performer
          ? "Young performer"
          : (c.person?.display_name ?? "Unknown"),
        role: c.character?.name ?? c.role_name ?? "",
        characterId: c.character?.id ?? null,
        personId: c.person?.id ?? "",
        understudy: c.is_understudy,
        young: c.is_young_performer,
      }));
    performances = (p?.performances ?? [])
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
      .map((pf) => ({
        id: pf.id,
        date: localDate(pf.starts_at),
        time: localHHMM(pf.starts_at),
        label: pf.label ?? "",
        cancelled: pf.is_cancelled,
        locationId: pf.location_id ?? "",
      }));
    // For performances at a different venue (touring shows)
    const { data: venueRows } = await supabase
      .from("locations")
      .select("id, name, town")
      .order("name");
    venues = venueRows ?? [];
  }

  if (table === "people") {
    const { data: pe } = await supabase
      .from("people")
      .select("verified_owner_id")
      .eq("id", record.id)
      .single();
    if (pe?.verified_owner_id === user.id) {
      return (
        <section className="flex flex-col gap-3">
          <h1 className="heading">This Is Your Page</h1>
          <p className="m-0">
            Edit your bio, links and credits with the controls on{" "}
            <Link href={pagePath}>your page</Link>. Name changes go through
            “Suggest a name change” there.
          </p>
        </section>
      );
    }
    if (pe?.verified_owner_id)
      locked.bio = "Verified people write their own bio.";
  }

  let roles: RoleLine[] | undefined;
  if (roleShow) {
    const { data: chars } = await supabase
      .from("show_characters")
      .select("id, name, sort_order, credits(count)")
      .eq("show_id", roleShow.id)
      .order("sort_order")
      .order("name");
    roles = (chars ?? []).map((ch) => ({
      id: ch.id,
      name: ch.name,
      inUse: (ch.credits?.[0]?.count ?? 0) > 0,
    }));
  }

  const isModerator = hasRole(user, "moderator");
  const onTeam = !isModerator && !!teamOrg && (await supabase.rpc("is_company_rep", { p_org: teamOrg })).data === true;
  const publishesNow = isModerator || onTeam;

  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="m-0 text-[26px] font-extrabold leading-tight md:text-[30px]">
          Correction for{" "}
          <Link href={pagePath} className="link-quiet underline">
            {name}
          </Link>
        </h1>
        <p className="m-0 max-w-[760px] text-[15px]">
          {publishesNow ? (
            <>
              Make your changes, then click <strong>Save Changes</strong>.{" "}
              {isModerator ? "As a moderator" : "You help run this company, so"} your changes go live right away.
            </>
          ) : (
            <>
              Make your changes, then click <strong>Submit Changes</strong>.
              A moderator reviews every change before it goes live. Use the{" "}
              <strong>Notes to moderator</strong> box to say where the
              information comes from (a program, the company’s website, a cast
              list).
            </>
          )}
        </p>
        <SameAsLink
          table={table}
          id={record.id}
          name={name}
          pagePath={pagePath}
        />
      </div>
      {poster && (
        <section aria-labelledby="poster-h" className="flex flex-col gap-3">
          <div className="border-b-2 border-ink pb-2">
            <h2 id="poster-h" className="heading">
              Poster
            </h2>
          </div>
          <div className="flex flex-wrap items-start gap-5">
            {poster.thumb ? (
              <div
                className="flex aspect-[2/3] w-[120px] flex-none items-center overflow-hidden rounded-[4px] border border-rule"
                style={{ background: poster.ground ?? "#F5F5F4" }}
              >
                <img
                  src={poster.thumb}
                  alt={`Current poster for ${name}`}
                  className="h-full w-full object-contain"
                />
              </div>
            ) : (
              <div className="flex aspect-[2/3] w-[120px] flex-none items-center justify-center rounded-[4px] border border-dashed border-[#CFCFCF] text-center text-sm text-muted">
                No poster yet
              </div>
            )}
            <div className="flex min-w-[220px] flex-1 flex-col gap-2">
              <p className="m-0 text-[15px] text-muted">
                {poster.thumb
                  ? "Wrong or out-of-date poster? Upload the right one. A moderator approves it, then it replaces this one."
                  : "Add the production’s poster. A moderator approves it, then it appears on the page."}{" "}
                This is separate from{" "}
                <strong className="text-ink">Submit Changes</strong> below.
              </p>
              <PosterUploader
                productionId={record.id}
                hasPoster={!!poster.thumb}
              />
            </div>
          </div>
        </section>
      )}
      <CorrectionForm
        table={table}
        id={record.id}
        pagePath={pagePath}
        fields={fields.filter(
          (f) =>
            !(
              table === "productions" &&
              f.key === "year" &&
              record.opening_date
            ),
        )}
        current={current}
        labels={labels}
        locked={locked}
        credits={credits}
        performances={performances}
        venues={venues}
        roles={roles}
        showTitle={roleShow?.title}
        isModerator={isModerator}
        publishesNow={publishesNow}
        showVersions={publishesNow ? showVersions : undefined}
        focusField={focusField}
      />
    </>
  );
}
