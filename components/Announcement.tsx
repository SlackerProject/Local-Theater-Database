"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { dismissNotification, setAuditionFollow, wantToSeeFromNotification } from "@/app/follow-actions";
import type { announcement } from "@/lib/announcements";
import { ceremonyHref } from "@/lib/awards";
import { localTime } from "@/lib/calendar";

type A = NonNullable<ReturnType<typeof announcement>>;

// "{Name} was just cast as {Role} in {Show} ({Year}) at {Company}"
export function AnnouncementText({ a, myRoles = [] }: { a: A; myRoles?: string[] }) {
  const show = (
    <Link href={a.production.href} className="font-bold">
      {a.production.label}
    </Link>
  );
  const company = a.company && (
    <Link href={a.company.href} className="font-bold">
      {a.company.label}
    </Link>
  );
  if (a.award && a.person) {
    return (
      <span>
        <Link href={a.person.href} className="font-bold">
          {a.person.label}
        </Link>{" "}
        {a.award.won ? "won" : "was nominated for"} {a.award.name}
        {a.award.ceremony && (
          <>
            , <Link href={ceremonyHref(a.award.ceremonySlug)}>{a.award.ceremony}</Link>
          </>
        )}
        {a.production.label && <> for {show}</>}
      </span>
    );
  }
  if (a.kind === "audition_match") {
    return (
      <span>
        {show}
        {company && <> at {company}</>} has a role that fits you
      </span>
    );
  }
  if (a.kind === "audition_details_missing") {
    return (
      <span>
        Your auditions for {show} are missing role details. Add them so actors who fit can find you, and earn 5
        points for getting the All Roles Listed tag.
      </span>
    );
  }
  if (a.kind === "audition_reminder") {
    return (
      <span>
        Auditions for {show} are tomorrow
        {a.audition && <> at {localTime(a.audition.startsAt)}</>}
        {a.audition?.where && <>, {a.audition.where}</>}
        {myRoles.length > 0 && <>: {myRoles.join(", ")}</>}
      </span>
    );
  }
  if (a.kind === "audition_role_changed") {
    return (
      <span>
        {company ?? "The company"} changed {myRoles.length === 1 ? `${myRoles[0]}, a role` : "a role"} you’re auditioning for in {show}
      </span>
    );
  }
  if (a.kind === "auditions_announced") {
    return (
      <span>
        {company ?? "A company"} posted audition dates for {show}
      </span>
    );
  }
  if (a.kind === "company_announcement" || !a.person) {
    return (
      <span>
        {company ?? "A company you follow"} announced {show}
      </span>
    );
  }
  return (
    <span>
      <Link href={a.person.href} className="font-bold">
        {a.person.label}
      </Link>{" "}
      {a.verb}
      {a.role && <> as {a.role}</>} in {show}
      {company && <> at {company}</>}
    </span>
  );
}

// Want to see (saves the run), I'm Auditioning (while it's
// casting), and Dismiss, right in the notification
export function AnnouncementActions({
  id,
  kind,
  productionId,
  productionHref,
  saved,
  auditions,
}: {
  id: string;
  kind: A["kind"];
  productionId: string;
  productionHref: string;
  saved: boolean;
  auditions: "offer" | "following" | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [done, setDone] = useState<"saved" | "reminded" | "dismissed" | null>(null);
  const [error, setError] = useState("");

  const run = (action: () => Promise<{ ok: boolean; error?: string }>, result: "saved" | "reminded" | "dismissed") =>
    start(async () => {
      setError("");
      const r = await action();
      if (r.ok) {
        setDone(result);
        router.refresh();
      } else setError(r.error ?? "That didn’t work.");
    });

  const remind = async () => {
    const r = await setAuditionFollow(productionId, true, productionHref);
    if (r.ok) await dismissNotification(id);
    return r;
  };

  if (done === "saved") return <span className="text-sm font-semibold">Saved to your calendar.</span>;
  if (done === "reminded")
    return (
      <span className="text-sm">
        <strong>Saved to My Auditions.</strong> Next step:{" "}
        <Link href={`${productionHref}#auditions`} className="font-semibold">
          sign up with the company
        </Link>
        .
      </span>
    );
  if (done === "dismissed") return <span className="text-sm text-muted">Dismissed.</span>;

  const remindButton = auditions === "offer" && (
    <button
      type="button"
      disabled={pending}
      onClick={() => run(remind, "reminded")}
      className={`${kind === "auditions_announced" || kind === "audition_match" ? "btn-primary" : "btn-secondary"} min-h-11 px-4 text-[15px]`}
    >
      Track This Audition
    </button>
  );

  if (kind === "award_nomination" || kind === "award_win") {
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <Link href={productionHref} className="text-[15px] font-semibold">
          See it
        </Link>
        <button type="button" disabled={pending} onClick={() => run(() => dismissNotification(id), "dismissed")} className="btn-text text-[15px]">
          Dismiss
        </button>
        {error && (
          <span role="alert" className="w-full text-sm font-semibold">
            {error}
          </span>
        )}
      </div>
    );
  }

  if (
    kind === "auditions_announced" ||
    kind === "audition_match" ||
    kind === "audition_reminder" ||
    kind === "audition_details_missing" ||
    kind === "audition_role_changed"
  ) {
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {remindButton}
        <Link
          href={kind === "audition_details_missing" ? `${productionHref}#auditions` : productionHref}
          className={kind === "audition_details_missing" ? "btn-primary min-h-11 px-4 text-[15px]" : "text-[15px] font-semibold"}
        >
          {kind === "audition_details_missing" ? "Add Details" : kind === "audition_match" || kind === "audition_role_changed" ? "See the roles" : kind === "audition_reminder" ? "See the details" : "See the dates"}
        </Link>
        <button type="button" disabled={pending} onClick={() => run(() => dismissNotification(id), "dismissed")} className="btn-text text-[15px]">
          Dismiss
        </button>
        {error && (
          <span role="alert" className="w-full text-sm font-semibold">
            {error}
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      {saved ? (
        <span className="text-sm font-semibold">Already on your calendar.</span>
      ) : (
        <button
          type="button"
          disabled={pending}
          onClick={() => run(() => wantToSeeFromNotification(id, productionId), "saved")}
          className="btn-primary min-h-11 px-4 text-[15px]"
        >
          Want to see
        </button>
      )}
      {remindButton}
      <button type="button" disabled={pending} onClick={() => run(() => dismissNotification(id), "dismissed")} className="btn-text text-[15px]">
        Dismiss
      </button>
      {error && (
        <span role="alert" className="w-full text-sm font-semibold">
          {error}
        </span>
      )}
    </div>
  );
}
