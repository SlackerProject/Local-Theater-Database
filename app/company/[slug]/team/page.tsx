import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { repRoleLabel } from "@/lib/companyReps";
import { SiteFooter, SiteHeader } from "@/components/SiteHeader";
import { InviteForm, InviteAnswer, PendingRequest, RequestForm, ReviewButtons, TeamRowAction } from "./TeamControls";

export const metadata: Metadata = { title: "Company Team" };

export default function CompanyTeamPage({ params }: PageProps<"/company/[slug]/team">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-[760px] flex-1 flex-col gap-8 px-4 pb-16 pt-8 md:px-8 md:pt-12">
        <Suspense fallback={<p className="text-muted">Loading…</p>}>
          <Team params={params} />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}

const sinceMonth = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "America/New_York" }) : null;

async function Team({ params }: Pick<PageProps<"/company/[slug]/team">, "params">) {
  const { slug } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/signin?next=${encodeURIComponent(`/company/${slug}/team`)}`);

  const supabase = await createClient();
  const { data: org } = await supabase.from("organizations").select("id, slug, name").eq("slug", slug).maybeSingle();
  if (!org) notFound();

  const { data: rows } = await supabase
    .from("company_reps")
    .select(
      `id, user_id, role, status, note, decided_at, created_at,
       member:profiles!company_reps_user_id_fkey(username, display_name),
       inviter:profiles!company_reps_invited_by_fkey(display_name)`,
    )
    .eq("organization_id", org.id)
    .in("status", ["pending", "invited", "active"])
    .order("created_at");
  const all = rows ?? [];
  const mine = all.find((r) => r.user_id === user.id);
  const isModerator = hasRole(user, "moderator");
  const onTeam = mine?.status === "active";

  const back = (
    <Link href={`/company/${org.slug}`} className="link-quiet self-start text-[15px] font-semibold text-muted">
      ‹ {org.name}
    </Link>
  );

  // Not on the team: ask, see the request, or answer an invitation
  if (!onTeam && !isModerator) {
    return (
      <>
        {back}
        <h1 className="display text-[34px] md:text-[48px]">I Help Run {org.name}</h1>
        {mine?.status === "invited" ? (
          <InviteAnswer
            id={mine.id}
            slug={org.slug}
            text={`${mine.inviter?.display_name ?? "A teammate"} invited you to help run ${org.name} as ${repRoleLabel(mine.role)}.`}
          />
        ) : mine?.status === "pending" ? (
          <PendingRequest id={mine.id} slug={org.slug} role={repRoleLabel(mine.role)} />
        ) : (
          <RequestForm orgId={org.id} slug={org.slug} />
        )}
      </>
    );
  }

  const team = all.filter((r) => r.status === "active" || r.status === "invited");
  const waiting = all.filter((r) => r.status === "pending");

  return (
    <>
      {back}
      <h1 className="display text-[34px] md:text-[48px]">Company Team</h1>

      <section className="flex flex-col gap-3">
        <h2 className="heading border-b border-rule pb-2">Who Helps Run {org.name}</h2>
        {team.length === 0 ? (
          <p className="m-0 text-muted">No one yet.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col p-0">
            {team.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-rule py-3">
                <span className="flex min-w-0 flex-col">
                  <span className="flex flex-wrap items-center gap-2">
                    <Link href={`/u/${r.member?.username}`} className="font-bold">
                      {r.member?.display_name}
                    </Link>
                    {r.user_id === user.id && <span className="tag">You</span>}
                    {r.status === "invited" && <span className="tag">Invited</span>}
                  </span>
                  <span className="text-[15px] text-muted">
                    {[repRoleLabel(r.role), r.status === "active" && sinceMonth(r.decided_at) && `since ${sinceMonth(r.decided_at)}`]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <TeamRowAction
                  id={r.id}
                  slug={org.slug}
                  kind={r.user_id === user.id ? "step-down" : r.status === "invited" ? "cancel-invite" : "remove"}
                  name={r.member?.display_name ?? "them"}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <InviteForm orgId={org.id} slug={org.slug} />

      {waiting.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="heading border-b border-rule pb-2">Asked to Join</h2>
          <ul className="m-0 flex list-none flex-col p-0">
            {waiting.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-rule py-3">
                <span className="flex min-w-0 flex-col">
                  <Link href={`/u/${r.member?.username}`} className="font-bold">
                    {r.member?.display_name}
                  </Link>
                  <span className="text-[15px] text-muted">{repRoleLabel(r.role)}</span>
                  {r.note && <span className="text-[15px] italic">“{r.note}”</span>}
                </span>
                {isModerator && r.user_id !== user.id ? (
                  <ReviewButtons id={r.id} slug={org.slug} />
                ) : (
                  <span className="text-[15px] text-muted">Waiting for a moderator</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
