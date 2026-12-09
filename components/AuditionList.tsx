import Link from "next/link";
import { SimplePoster } from "@/components/SimplePoster";
import { CompanyFollowChip } from "@/components/CompanyFollowChip";
import { posterFrame, showColors } from "@/lib/palette";
import { mediaUrl } from "@/lib/media";
import { localDay, localTime } from "@/lib/calendar";

// Productions with auditions ahead, one row each: poster, company (and
// distance), next session, the roles that fit, and a Follow toggle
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
};

export function AuditionList({ rows, signedIn, path, showMiles }: { rows: AuditionRow[]; signedIn: boolean; path: string; showMiles: boolean }) {
  return (
    <ol className="m-0 list-none border-t border-rule p-0">
      {rows.map(({ next: a, count, fits, miles, following }) => {
        const p = a.production;
        const title = p.title_override ?? p.show!.title;
        const sw = posterFrame(showColors(p));
        const poster = mediaUrl(p.poster?.thumb_key);
        const where = a.venue ? [a.venue.name, a.venue.town].filter(Boolean).join(", ") : a.place;
        return (
          <li key={p.id} className="flex flex-col border-b border-rule sm:flex-row sm:items-center sm:gap-3">
            <Link href={`/production/${p.slug}`} className="link-quiet flex min-w-0 flex-1 items-center gap-4 py-3.5">
              <span aria-hidden="true" className="flex h-[72px] w-[58px] flex-none items-center overflow-hidden rounded-[4px] border" style={{ background: sw.background, borderColor: sw.borderColor }}>
                {poster ? <img src={poster} alt="" className="block h-full w-full object-contain" /> : <SimplePoster title={title} />}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="font-bold">
                  {title} ({p.year})
                </span>
                {p.organization && (
                  <span className="text-sm text-muted">
                    {[p.organization.name, p.organization.town].filter(Boolean).join(", ")}
                    {showMiles && miles !== null && ` · ${Math.round(miles)} mi`}
                  </span>
                )}
                <span className="text-[15px]">
                  <strong>{a.label ?? "Auditions"}:</strong> {localDay(a.starts_at)} · {localTime(a.starts_at)}
                  {where && <span className="text-muted"> · {where}</span>}
                </span>
                {count > 1 && <span className="text-sm text-muted">+ {count - 1} more {count === 2 ? "session" : "sessions"}</span>}
                {fits.length > 0 && (
                  <span className="text-[15px] font-semibold">
                    <span className="tag mr-1.5">Fits you</span>
                    {fits.length > 4 ? `${fits.slice(0, 4).join(", ")} + ${fits.length - 4} more` : fits.join(", ")}
                  </span>
                )}
              </span>
            </Link>
            {p.organization && (
              <span className="-mt-1 pb-3.5 pl-[74px] sm:m-0 sm:p-0">
                <CompanyFollowChip organizationId={p.organization.id} name={p.organization.name} following={following} signedIn={signedIn} path={path} />
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
