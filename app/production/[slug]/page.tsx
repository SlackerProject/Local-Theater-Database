import type { AuditionLink } from "@/lib/auditions";
import type { Metadata } from "next";
import Link from "next/link";
import { SITE_NAME } from "@/lib/brand";
import { forwardIfMerged } from "@/lib/merged";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { showColors } from "@/lib/palette";
import { SHOW_TYPES } from "@/lib/submission";
import { SiteFooter, SiteHeader } from "@/components/SiteHeader";
import { PosterTile } from "@/components/PosterTile";
import { PhotoGallery } from "@/components/PhotoGallery";
import { PhotoUploader, PosterUploader } from "@/components/uploads/UploadPanels";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { fittingRoles, type MatchProfile } from "@/lib/matching";
import type { StoredRole } from "@/lib/auditionRoles";
import { PHOTO_LIMIT, mediaUrl } from "@/lib/media";
import { currentTime, googleCalendarUrl, localDate, localDay, localHHMM, localTime, TIME_ZONE } from "@/lib/calendar";
import { Auditions, type AuditionRow } from "./Auditions";
import { siteOrigin } from "@/lib/site";
import { HeroActions, type PerformanceRow } from "./HeroActions";
import { ModeratorDeleteSection } from "@/components/ModeratorDeleteSection";
import { AddThemLink, EditButton, SuggestEdit } from "@/components/SuggestEdit";
import { ViewTracker } from "@/components/ViewTracker";
import { AWARD_SELECT, sortAwards, type AwardRow } from "@/lib/awards";
import { AwardList } from "@/components/AwardList";
import { groupByPerson, type PersonCredits } from "@/lib/credits";
import { CompanyLogo } from "@/components/CompanyLogo";
import { titleWithVersion, versionLabel } from "@/lib/show-version";
import { ShowVersion } from "@/components/ShowVersion";

type CastPerson = { slug: string; display_name: string; headshot: { thumb_key: string | null } | null };

// Young performers: the role only, with no name, link or picture
function YoungPerformers({
  credits,
}: {
  credits: { id: string; role_name: string | null; is_understudy: boolean; character: { name: string } | null }[];
}) {
  return (
    <ul className="m-0 grid list-none grid-cols-1 gap-x-10 p-0 md:grid-cols-2">
      {credits.map((c) => (
        <li key={c.id} className="flex min-h-[66px] items-center border-b border-rule py-2.5">
          <span>
            {c.is_understudy && "Understudy for "}
            <span className="font-bold">{c.character?.name ?? c.role_name}</span>
            <span className="text-muted"> · Young performer</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

// The cast, one entry per person: every role they play, then any they understudy
function CastGrid({ people }: { people: PersonCredits<CastPerson>[] }) {
  return (
    <ul className="m-0 grid list-none grid-cols-1 gap-x-10 p-0 md:grid-cols-2">
      {people.map(({ person, roles, covers }) => (
        <li key={person.slug}>
          <Link href={`/person/${person.slug}`} className="link-quiet flex items-start gap-3 border-b border-rule py-2.5">
            {person.headshot?.thumb_key ? (
              <img src={mediaUrl(person.headshot.thumb_key)!} alt="" loading="lazy" className="h-11 w-11 flex-none rounded-full bg-soft object-cover" />
            ) : (
              <span aria-hidden="true" className="flex h-11 w-11 flex-none items-center justify-center rounded-full bg-soft font-bold text-muted">
                {person.display_name.charAt(0).toUpperCase()}
              </span>
            )}
            <span className="flex min-w-0 flex-col">
              <span className="font-bold">{person.display_name}</span>
              {roles.length > 0 && <span className="text-sm text-muted">{roles.join(", ")}</span>}
              {covers.length > 0 && (
                <span className="text-sm text-muted">
                  <span className="font-semibold text-ink">Understudy</span> for {covers.join(", ")}
                </span>
              )}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

// Browser tab and shared links: "Show (Year) · Company · Local Theater
// Database", with the poster as the preview picture
export async function generateMetadata({ params }: PageProps<"/production/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const supabase = await createClient();
  const { data: p } = await supabase
    .from("productions")
    .select("year, title_override, opening_date, closing_date, show:shows(title, version), organization:organizations(name), location:locations(town), poster:media!productions_poster_fk(storage_key, width, height)")
    .eq("slug", slug)
    .maybeSingle();
  if (!p || !p.show) return { title: "Production" };
  const show = `${p.title_override ?? titleWithVersion(p.show.title, p.show.version)} (${p.year})`;
  const title = [show, p.organization?.name].filter(Boolean).join(" · ");
  const dates = dateRange(p.opening_date, p.closing_date);
  const description = [p.organization?.name && `${p.organization.name} presents ${p.title_override ?? p.show.title}`, p.location?.town, dates].filter(Boolean).join(" · ") + ".";
  const poster = mediaUrl(p.poster?.storage_key);
  const images = poster ? [{ url: poster, width: p.poster?.width ?? undefined, height: p.poster?.height ?? undefined, alt: `Poster for ${show}` }] : undefined;
  return {
    title,
    description,
    openGraph: { type: "website", siteName: SITE_NAME, url: `/production/${slug}`, title, description, images },
    twitter: { card: poster ? "summary_large_image" : "summary", title, description, images: poster ? [poster] : undefined },
  };
}

export default function ProductionPage({ params }: PageProps<"/production/[slug]">) {
  return (
    <>
      <SiteHeader />
      <Suspense fallback={<p className="mx-auto w-full max-w-[1180px] px-4 py-12 text-muted md:px-8">Loading…</p>}>
        <Production params={params} />
      </Suspense>
      <SiteFooter />
    </>
  );
}

function formatDate(date: string, withYear = true) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(withYear && { year: "numeric" }),
    timeZone: "UTC",
  });
}

function dateRange(opening: string | null, closing: string | null) {
  if (opening && closing && opening !== closing) {
    const sameYear = opening.slice(0, 4) === closing.slice(0, 4);
    return `${formatDate(opening, !sameYear)} – ${formatDate(closing)}`;
  }
  return opening ? formatDate(opening) : closing ? formatDate(closing) : null;
}

async function Production({ params }: Pick<PageProps<"/production/[slug]">, "params">) {
  const { slug } = await params;
  const supabase = await createClient();
  const { data: p } = await supabase
    .from("productions")
    .select(
      `id, slug, year, title_override, opening_date, closing_date, description, audition_note, audition_links, audition_all_genders, ticket_url,
       auditions(id, starts_at, ends_at, label, place, location_id, venue:locations(slug, name)),
       audition_roles(name, young, age_min, age_max, gender, voice_types, range_low, range_high, about, sort_order),
       color_ground, color_ground_2, color_ink, color_soft, color_accent,
       poster:media!productions_poster_fk(thumb_key, storage_key, width, height),
       show:shows(id, slug, title, version, subtitle, type, authors),
       organization:organizations(id, slug, name, website_url, logo:media!organizations_logo_fk(thumb_key)),
       location:locations(id, slug, name, stage_name, street_address, town, state),
       performances(id, starts_at, label, is_cancelled, location_id, venue:locations(name, street_address, town, state)),
       credits(id, kind, role_name, billing_order, is_understudy, is_young_performer,
               person:people(slug, display_name, headshot:media!people_headshot_fk(thumb_key)),
               character:show_characters(name))`,
    )
    .eq("slug", slug)
    .maybeSingle();

  if (!p || !p.show) return forwardIfMerged("productions", slug);

  const [{ data: others }, { data: photoRows }, user] = await Promise.all([
    supabase
      .from("productions")
      .select("id, slug, year, color_ground, poster:media!productions_poster_fk(thumb_key), organization:organizations(name)")
      .eq("show_id", p.show.id)
      .neq("id", p.id)
      .order("year", { ascending: false })
      .limit(8),
    supabase
      .from("media")
      .select("id, storage_key, thumb_key, photographer_credit, caption, status, uploaded_by")
      .eq("production_id", p.id)
      .eq("kind", "production_photo")
      .neq("status", "rejected")
      .order("created_at", { ascending: true }),
    getCurrentUser(),
  ]);
  const { data: awardRows } = await supabase.from("award_entries").select(AWARD_SELECT).eq("production_id", p.id);
  const awards = sortAwards((awardRows ?? []) as unknown as AwardRow[]);
  const [{ data: watch }, { data: auditionFollow }, { data: myAuditionProposal }, { data: actingProfile }] = user
    ? await Promise.all([
        supabase.from("watch_list").select("status, performance_id").eq("user_id", user.id).eq("production_id", p.id).maybeSingle(),
        supabase.from("audition_follows").select("production_id, roles").eq("user_id", user.id).eq("production_id", p.id).maybeSingle(),
        supabase
          .from("edit_proposals")
          .select("id")
          .eq("entity_table", "auditions")
          .eq("entity_id", p.id)
          .eq("proposed_by", user.id)
          .eq("status", "pending")
          .limit(1)
          .maybeSingle(),
        supabase
          .from("acting_profiles")
          .select("age_min, age_max, plays, voice_types, latitude, longitude, radius_miles")
          .eq("user_id", user.id)
          .maybeSingle(),
      ])
    : [{ data: null }, { data: null }, { data: null }, { data: null }];
  const approvedPhotos = (photoRows ?? []).filter((m) => m.status === "approved");
  const myPending = (photoRows ?? []).filter((m) => m.status === "pending" && m.uploaded_by === user?.id).length;
  // Others' pending photos aren't visible here, so this can overcount the room left; the database has the final say
  const remaining = PHOTO_LIMIT - (photoRows ?? []).length;
  const signInHref = `/signin?next=${encodeURIComponent(`/production/${p.slug}`)}`;

  const c = showColors(p);
  const title = p.title_override ?? p.show.title;
  // Young performers have no person: they show as their role only
  const credits = (p.credits ?? []).filter((x) => x.person || x.is_young_performer).sort((a, b) => a.billing_order - b.billing_order);
  const cast = credits.filter((x) => x.kind === "cast");
  const youngCast = cast.filter((x) => x.is_young_performer);
  // Creative team in the positions' order (Director first); positions not
  // on the list come last, then billing order
  const { data: positionRows } = await supabase.from("crew_positions").select("name, rank");
  const rankOf = new Map((positionRows ?? []).map((r) => [r.name.toLowerCase(), r.rank]));
  const crewRank = (role: string | null) => rankOf.get((role ?? "").trim().toLowerCase()) ?? 10000;
  const crew = credits
    .filter((x) => x.kind === "crew")
    .sort((a, b) => crewRank(a.role_name) - crewRank(b.role_name) || a.billing_order - b.billing_order);
  // One entry per person, with every role they play (and cover)
  const castPeople = groupByPerson(
    cast.map((x) => ({ person: x.person, role: x.character?.name ?? x.role_name ?? "", understudy: x.is_understudy, order: x.billing_order })),
    (pe) => pe.slug,
  );
  const castPlaying = castPeople.filter((g) => g.roles.length > 0);
  const understudiesOnly = castPeople.filter((g) => g.roles.length === 0);
  const crewPeople = groupByPerson(
    crew.map((x, i) => ({ person: x.person, role: x.role_name ?? "", order: i })),
    (pe) => pe.slug,
  );
  const typeLabel = SHOW_TYPES.find((t) => t.value === p.show!.type)?.label;
  const about = [versionLabel(p.show.version), p.show.subtitle ?? typeLabel, p.show.authors].filter(Boolean).join(" · ");
  const dates = dateRange(p.opening_date, p.closing_date);
  const path = `/production/${p.slug}`;
  const origin = await siteOrigin();
  const now = currentTime().getTime();
  const venueAddress = p.location ? [p.location.street_address, p.location.town, p.location.state].filter(Boolean).join(", ") : null;
  // Shown under the title: street and town (the state goes without saying)
  const shortAddress = p.location ? [p.location.street_address, p.location.town].filter(Boolean).join(", ") : "";
  const performances: PerformanceRow[] = [...(p.performances ?? [])]
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
    .map((pf) => {
      // A performance somewhere other than the production's venue
      const elsewhere = pf.venue && pf.location_id !== p.location?.id ? pf.venue : null;
      const venueName = elsewhere?.name ?? p.location?.name;
      const address = elsewhere ? [elsewhere.street_address, elsewhere.town, elsewhere.state].filter(Boolean).join(", ") : venueAddress;
      return {
      id: pf.id,
      when: new Date(pf.starts_at).toLocaleString("en-US", {
        timeZone: TIME_ZONE,
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      }),
      day: localDay(pf.starts_at),
      time: localTime(pf.starts_at),
      label: pf.label,
      venue: elsewhere ? [elsewhere.name, elsewhere.town].filter(Boolean).join(", ") : null,
      cancelled: pf.is_cancelled,
      past: new Date(pf.starts_at).getTime() < now,
      google: googleCalendarUrl({
        id: pf.id,
        startsAt: pf.starts_at,
        title: `${title} (${p.year})`,
        company: p.organization?.name,
        label: pf.label,
        venue: venueName,
        address,
        url: origin + path,
      }),
      ics: `/calendar/performance/${pf.id}`,
      };
    });
  // The run has closed once its closing date (or, without one, its last
  // performance) is behind us
  const today = localDate(new Date(now));
  const closed = p.closing_date
    ? p.closing_date < today
    : performances.length > 0 && performances.every((pf) => pf.past);

  // Pre-cast until any cast is credited; auditions show while pre-cast or
  // while sessions are still ahead
  const precast = cast.length === 0 && !closed;
  const auditionSessions = [...(p.auditions ?? [])].sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const auditionRows: AuditionRow[] = auditionSessions.map((a) => ({
    id: a.id,
    label: a.label,
    when: `${localDay(a.starts_at)} · ${localTime(a.starts_at)}${a.ends_at ? ` – ${localTime(a.ends_at)}` : ""}`,
    venue: a.venue,
    place: a.place,
    past: new Date(a.starts_at).getTime() < now,
  }));
  const auditionRoles = [...(p.audition_roles ?? [])].sort((a, b) => a.sort_order - b.sort_order) as StoredRole[];
  const showAuditions = precast || auditionRows.some((a) => !a.past);
  // Views, saves and nearby actors who fit (each empty when under 3)
  // People who help run the company publish audition details directly
  const onTeam =
    !!user && !!p.organization && !hasRole(user, "trusted") && (await supabase.rpc("is_company_rep", { p_org: p.organization.id })).data === true;
  const { data: auditionStats } = showAuditions ? await supabase.rpc("audition_stats", { p_production: p.id }).maybeSingle() : { data: null };
  // Before anyone's cast, the show's roles stand in for the cast list
  const { data: roleRows } = cast.length
    ? { data: [] }
    : await supabase.from("show_characters").select("id, name").eq("show_id", p.show.id).order("sort_order").order("name");
  const showRoles = roleRows ?? [];
  // The "Where" choices in the audition form (members only)
  const { data: locationRows } =
    showAuditions && user ? await supabase.from("locations").select("id, name, town").order("name") : { data: [] };
  const auditionLocations = locationRows ?? [];

  // Section heading rule takes the show's accent (ink when there's no poster)
  const sectionRule = { borderBottom: `2px solid ${c.accent}` };

  return (
    <>
      {/* Hero: the poster supplies the color */}
      <section
        style={{ background: `linear-gradient(180deg, ${c.ground} 0%, ${c.ground2} 100%)`, color: c.ink }}
        className={c.hasPalette ? "" : "border-b border-rule"}
      >
        <div className="mx-auto flex max-w-[1180px] flex-col items-start gap-[22px] px-4 pb-7 pt-6 md:flex-row md:items-end md:gap-12 md:px-8 md:py-12">
          <div className="w-[190px] flex-none md:w-[270px]">
            {p.poster ? (
              // A poster-shaped frame: any image, wide or tall, sits centered in it
              <div className="flex aspect-[2/3] w-full items-center justify-center">
                <img
                  src={mediaUrl(p.poster.thumb_key ?? p.poster.storage_key)!}
                  alt={`${title} poster`}
                  width={p.poster.width ?? undefined}
                  height={p.poster.height ?? undefined}
                  className="block h-auto max-h-full w-auto max-w-full rounded-[4px] shadow-[0_18px_40px_rgba(40,20,10,0.25)]"
                />
              </div>
            ) : (
              <PosterTile title={title} year={p.year} company={p.organization?.name} />
            )}
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {p.organization ? (
                <Link href={`/company/${p.organization.slug}`} className="flex items-center gap-2.5 font-semibold underline" style={{ color: c.ink }}>
                  {p.organization.logo?.thumb_key && <CompanyLogo thumbKey={p.organization.logo.thumb_key} name={p.organization.name} size={40} />}
                  {p.organization.name}
                </Link>
              ) : (
                <span />
              )}
              <EditButton kind="production" slug={p.slug} signedIn={!!user} color={c.ink} />
            </div>
            <h1 className="display text-[42px] md:text-[72px]">
              {title} <span className="font-normal" style={{ color: c.accent }}>({p.year})</span>
            </h1>
            {about && (
              <p className="m-0 text-[17px]" style={{ color: c.soft }}>
                {about}
              </p>
            )}
            {(dates || p.location) && (
              <p className="m-0 text-[17px]" style={{ color: c.soft }}>
                {dates}
                {dates && p.location && " · "}
                {p.location && (
                  <Link href={`/venue/${p.location.slug}`} style={{ color: c.ink }}>
                    {p.location.name}
                  </Link>
                )}
                {p.location?.stage_name && ` · ${p.location.stage_name}`}
                {/* The address: where it is, and directions there */}
                {shortAddress && (
                  <>
                    {" · "}
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${p.location!.name}, ${venueAddress}`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Directions"
                      style={{ color: c.soft }}
                    >
                      {shortAddress}
                    </a>
                  </>
                )}
              </p>
            )}
            {/* Tickets while it's on: the ticket link, or the company's website */}
            {!closed && (p.ticket_url || p.organization?.website_url || user) && (
              <p className="m-0 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                {(p.ticket_url || p.organization?.website_url) && (
                  <a
                    href={(p.ticket_url || p.organization!.website_url)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[17px] font-semibold"
                    style={{ color: c.ink }}
                  >
                    {p.ticket_url ? "Get tickets" : "Tickets & info on the company’s website"} ↗
                  </a>
                )}
                {/* Members can fill in a missing tickets link */}
                {!p.ticket_url && user && (
                  <Link href={`/edit/production/${p.slug}`} className="text-[15px]" style={{ color: c.soft }}>
                    Add the ticket link
                  </Link>
                )}
              </p>
            )}
            {p.description && <p className="m-0 max-w-[620px]">{p.description}</p>}
            <HeroActions
              productionId={p.id}
              path={path}
              signedIn={!!user}
              status={watch?.status ?? null}
              goingId={watch?.performance_id ?? null}
              performances={performances}
              closed={closed}
              ink={c.ink}
              ground={c.ground}
            />
            {user ? (
              <PosterUploader productionId={p.id} hasPoster={!!p.poster} ink={c.ink} />
            ) : (
              !p.poster && (
                <Link href={signInHref} className="self-start text-[15px] font-semibold underline" style={{ color: c.ink }}>
                  Sign in to add a poster
                </Link>
              )
            )}
          </div>
        </div>
      </section>

      <main className="mx-auto flex w-full max-w-[1180px] flex-1 flex-wrap items-start gap-12 px-4 pb-16 pt-7 md:px-8 md:pt-11">
        <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-10">
          {showAuditions && (
            <Auditions
              productionId={p.id}
              path={path}
              signedIn={!!user}
              precast={precast}
              sessions={auditionRows}
              editable={auditionSessions.map((a) => ({
                date: localDate(a.starts_at),
                start: localHHMM(a.starts_at),
                end: a.ends_at ? localHHMM(a.ends_at) : "",
                label: a.label ?? "",
                locationId: a.location_id ?? "",
              }))}
              locations={auditionLocations}
              defaultLocationId={p.location?.id ?? ""}
              note={p.audition_note}
              links={(p.audition_links as AuditionLink[] | null) ?? []}
              following={!!auditionFollow}
              myRoles={auditionFollow?.roles ?? []}
              company={p.organization ? { slug: p.organization.slug, name: p.organization.name, website: p.organization.website_url } : null}
              pendingMine={!!myAuditionProposal}
              canPublish={hasRole(user, "trusted") || onTeam}
              roles={auditionRoles}
              fits={actingProfile ? fittingRoles(auditionRoles, actingProfile as MatchProfile) : []}
              allGenders={p.audition_all_genders}
              showId={p.show.id}
              showType={p.show.type}
              stats={auditionStats}
            />
          )}
          <section className="flex flex-col gap-3.5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4">
              <h2 className="heading">Photos</h2>
              {approvedPhotos.length > 0 && (
                <span className="text-sm text-muted">
                  {approvedPhotos.length} {approvedPhotos.length === 1 ? "photo" : "photos"}
                </span>
              )}
            </div>
            {approvedPhotos.length ? (
              <PhotoGallery
                title={title}
                photos={approvedPhotos.map((m) => ({
                  id: m.id,
                  full: mediaUrl(m.storage_key)!,
                  thumb: mediaUrl(m.thumb_key ?? m.storage_key)!,
                  credit: m.photographer_credit,
                  caption: m.caption,
                }))}
              />
            ) : (
              <p className="m-0 text-muted">Production photos will appear here once someone uploads them.</p>
            )}
            {myPending > 0 && (
              <p className="m-0 text-sm text-muted">
                You have {myPending} {myPending === 1 ? "photo" : "photos"} waiting for a moderator.
              </p>
            )}
            {user ? (
              <PhotoUploader productionId={p.id} remaining={remaining} />
            ) : (
              <Link href={signInHref} className="self-start font-semibold">
                Sign in to upload photos
              </Link>
            )}
          </section>

          <section className="flex flex-col">
            <div className="pb-1.5" style={sectionRule}>
              <h2 className="heading">Cast</h2>
            </div>
            {cast.length === 0 ? (
              <>
                {showRoles.length > 0 && (
                  <ul className="m-0 grid list-none grid-cols-1 gap-x-10 p-0 md:grid-cols-2">
                    {showRoles.map((r) => (
                      <li key={r.id} className="flex items-center gap-3 border-b border-rule py-2.5">
                        <span aria-hidden="true" className="h-11 w-11 flex-none rounded-full border border-dashed border-[#A8A8A8]" />
                        <span className="flex min-w-0 flex-col">
                          <span className="font-bold">{r.name}</span>
                          <span className="text-sm text-muted">{closed ? "Not listed" : "Not cast yet"}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="m-0 pt-3 text-muted">
                  {showRoles.length ? "Names will appear here once the cast is added." : "The cast will appear here once it’s added."}{" "}
                  <AddThemLink slug={p.slug} signedIn={!!user} section="cast">
                    Know who’s in the cast? Add them.
                  </AddThemLink>
                </p>
              </>
            ) : (
              <>
                {castPlaying.length === 0 && understudiesOnly.length === 0 ? (
                  // Every cast credit is a young performer
                  <p className="m-0 pt-3 text-muted">This production featured young performers, who aren’t listed here.</p>
                ) : (
                  <>
                    <CastGrid people={castPlaying} />
                    {youngCast.length > 0 && <YoungPerformers credits={youngCast} />}
                  </>
                )}
                {understudiesOnly.length > 0 && (
                  <>
                    <h3 className="subheading mt-6">Understudies</h3>
                    <CastGrid people={understudiesOnly} />
                  </>
                )}
              </>
            )}
          </section>

          <section className="flex flex-col">
            <div className="pb-1.5" style={sectionRule}>
              <h2 className="heading">Creative Team</h2>
            </div>
            {crew.length === 0 ? (
              <p className="m-0 pt-3 text-muted">
                The creative team will appear here once it’s added.{" "}
                <AddThemLink slug={p.slug} signedIn={!!user} section="crew">
                  Know who’s on the creative team? Add them.
                </AddThemLink>
              </p>
            ) : (
              crewPeople.map((g) => (
                <div key={g.person.slug} className="flex justify-between gap-4 border-b border-rule py-3">
                  <span className="text-muted">{g.roles.join(", ")}</span>
                  <Link href={`/person/${g.person.slug}`} className="flex-none text-right font-bold">
                    {g.person.display_name}
                  </Link>
                </div>
              ))
            )}
          </section>

          <SuggestEdit kind="production" slug={p.slug} signedIn={!!user} />
          <ViewTracker table="productions" id={p.id} />
          <ModeratorDeleteSection table="productions" id={p.id} name={`${title} (${p.year})`} afterDelete="/shows" />
        </div>

        <aside className="flex min-w-0 flex-[1_1_280px] flex-col gap-8">
          <section className="flex flex-col gap-3">
            <h2 className="subheading">
              Other Productions of <Link href={`/show/${p.show.slug}`}>{p.show.title}</Link> <ShowVersion version={p.show.version} />
            </h2>
            {others?.length ? (
              <div className="grid grid-cols-2 gap-3.5">
                {others.map((o) => (
                  <PosterTile
                    key={o.id}
                    href={`/production/${o.slug}`}
                    title={p.show!.title}
                    ground={o.color_ground}
                    posterUrl={mediaUrl(o.poster?.thumb_key)}
                    caption={
                      <span className="text-[13px]">
                        <strong>{o.year}</strong> · {o.organization?.name}
                      </span>
                    }
                  />
                ))}
              </div>
            ) : (
              <p className="m-0 text-[15px] text-muted">Other productions of this show will appear here as they’re added.</p>
            )}
          </section>
          <section className="flex flex-col gap-1.5">
            <h2 className="subheading">Awards</h2>
            {awards.length ? (
              <AwardList rows={awards} />
            ) : (
              <p className="m-0 text-[15px] text-muted">None recorded yet.</p>
            )}
          </section>
        </aside>
      </main>
    </>
  );
}
