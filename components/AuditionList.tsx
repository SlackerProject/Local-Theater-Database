import Link from "next/link";
import { SimplePoster } from "@/components/SimplePoster";
import { CompanyFollowChip } from "@/components/CompanyFollowChip";
import { posterFrame, showColors } from "@/lib/palette";
import { mediaUrl } from "@/lib/media";
import { localDay, localTime } from "@/lib/calendar";

// Productions with auditions ahead, one row each: poster, company (and
// distance), next session, the roles that fit, and a small Follow / Following badge by the company
export type AuditionRow = {
  next: {
    starts_at: string;
    label: string | null;
    place: string | null;
    venue: { name: string; town: string | null } | null;
    production: {
      id: string;
      slug: string;
      year: number;
      title_override: string | null;
      show: { title: string } | null;
      organization: { id: string; name: string; town: string | null } | null;
      poster: { thumb_key: string | null } | null;
    } & Parameters<typeof showColors>[0];
  };
  count: number;
  fits: string[];
  miles: number | null;
  following: boolean;
  full: boolean;
  // The roles they said they're auditioning for (null: not auditioning)
  mine?: string[] | null;
  past?: boolean;
};

export function AuditionList({ rows, signedIn, path, showMiles }: { rows: AuditionRow[]; signedIn: boolean; path: string; showMiles: boolean }) {
  return (
    <ol className="m-0 list-none border-t border-rule p-0">
      {rows.map(({ next: a, count, fits, miles, following, full, mine, past }) => {
        const p = a.production;
        const title = p.title_override ?? p.show!.title;
        const sw = posterFrame(showColors(p));
        const poster = mediaUrl(p.poster?.thumb_key);
        const where = a.venue ? [a.venue.name, a.venue.town].filter(Boolean).join(", ") : a.place;
        return (
          <li key={p.id} className={`relative flex items-center gap-4 border-b border-rule py-3.5 ${past ? "opacity-60" : ""}`}>
            <span aria-hidden="true" className="flex h-[72px] w-[58px] flex-none items-center overflow-hidden rounded-[4px] border" style={{ background: sw.background, borderColor: sw.borderColor }}>
              {poster ? <img src={poster} alt="" className="block h-full w-full object-contain" /> : <SimplePoster title={title} />}
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              {/* The title's link covers the whole row */}
              <span className="flex flex-wrap items-center gap-x-2">
                <Link href={`/production/${p.slug}`} className="link-quiet font-bold after:absolute after:inset-0">
                  {title} ({p.year})
                </Link>
                {full && <span className="tag">All Roles Listed</span>}
              </span>
              {p.organization && (
                <span className="text-sm text-muted">
                  {[p.organization.name, p.organization.town].filter(Boolean).join(", ")}
                  {showMiles && miles !== null && ` · ${Math.round(miles)} mi`}
                  <CompanyFollowChip organizationId={p.organization.id} name={p.organization.name} following={following} signedIn={signedIn} path={path} />
                </span>
              )}
              <span className="text-[15px]">
                <strong>{a.label ?? "Auditions"}:</strong> {localDay(a.starts_at)} · {localTime(a.starts_at)}
                {where && <span className="text-muted"> · {where}</span>}
              </span>
              {count > 1 && <span className="text-sm text-muted">+ {count - 1} more {count === 2 ? "session" : "sessions"}</span>}
              {mine && (
                <span className="text-[15px] font-semibold">
                  <span className="tag mr-1.5">{past ? "Auditioned" : "Auditioning"}</span>
                  {mine.join(", ")}
                </span>
              )}
              {!mine && fits.length > 0 && (
                <span className="text-[15px] font-semibold">
                  <span className="tag mr-1.5">Fits you</span>
                  {fits.length > 4 ? `${fits.slice(0, 4).join(", ")} + ${fits.length - 4} more` : fits.join(", ")}
                </span>
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
