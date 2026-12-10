"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { answerInvite, endRole, stillHelping } from "@/app/company-team-actions";
import { dismissNotification } from "@/app/follow-actions";

// The buttons under a company-team notification
export function TeamNoticeActions({
  notificationId,
  kind,
  repId,
  repStatus,
  company,
}: {
  notificationId: string;
  kind: string;
  repId: string;
  repStatus: string;
  company: { slug: string; name: string };
}) {
  const [done, setDone] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, message: string) =>
    start(async () => {
      const r = await fn();
      if (r.ok) setDone(message);
      else setError(r.error ?? "That didn’t work. Please try again.");
    });

  if (done) return <span className="text-sm font-semibold">{done}</span>;
  const companyHref = `/company/${company.slug}`;

  if (kind === "company_rep_invited" && repStatus === "invited")
    return (
      <span className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={pending} onClick={() => run(() => answerInvite(repId, company.slug, true), `You’re on the team for ${company.name}.`)} className="btn-primary min-h-11 px-4 text-[15px]">
          Accept
        </button>
        <button type="button" disabled={pending} onClick={() => run(() => answerInvite(repId, company.slug, false), "Invitation declined.")} className="btn-secondary min-h-11 px-4 text-[15px]">
          No Thanks
        </button>
        {error && <span role="alert" className="text-sm font-semibold text-[#b3261e]">{error}</span>}
      </span>
    );

  if (kind === "company_rep_check" && repStatus === "active")
    return (
      <span className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={pending} onClick={() => run(() => stillHelping(repId, company.slug), "Thanks! See you next year.")} className="btn-primary min-h-11 px-4 text-[15px]">
          Yes, Still Helping
        </button>
        <button type="button" disabled={pending} onClick={() => run(() => endRole(repId, company.slug), `You’ve stepped down from ${company.name}.`)} className="btn-secondary min-h-11 px-4 text-[15px]">
          Step Down
        </button>
        {error && <span role="alert" className="text-sm font-semibold text-[#b3261e]">{error}</span>}
      </span>
    );

  return (
    <span className="flex flex-wrap items-center gap-4">
      <Link href={kind === "company_rep_approved" ? `${companyHref}/home` : companyHref} className="text-[15px] font-semibold">
        {kind === "company_rep_approved" ? "Go to Company Home" : `Go to ${company.name}`}
      </Link>
      <button type="button" disabled={pending} onClick={() => run(() => dismissNotification(notificationId).then((r) => ({ ok: r.ok })), "Dismissed.")} className="btn-text text-sm">
        Dismiss
      </button>
    </span>
  );
}
