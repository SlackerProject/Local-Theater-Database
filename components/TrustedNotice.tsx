"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { dismissNotification } from "@/app/follow-actions";

// "You reached Silver" in notifications; Got It clears it
export function TrustedNotice({ id, unread }: { id: string; unread: boolean }) {
  const router = useRouter();
  const [gone, setGone] = useState(false);
  const [pending, start] = useTransition();
  return (
    <div className={`flex flex-col gap-2 ${unread ? "" : "text-muted"}`}>
      <span>
        You reached <strong>Silver</strong> and are now a <strong>Trusted Editor</strong>. Your audition details go live
        right away, and you can vouch for people claiming their pages.
      </span>
      {unread && !gone && (
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await dismissNotification(id);
              if (r.ok) {
                setGone(true);
                router.refresh();
              }
            })
          }
          className="btn-text self-start text-[15px]"
        >
          Got It
        </button>
      )}
    </div>
  );
}
