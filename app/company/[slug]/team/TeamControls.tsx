"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Chip } from "@/components/Chip";
import { REP_ROLES } from "@/lib/companyReps";
import { answerInvite, endRole, findMembers, inviteTeammate, requestToHelpRun, reviewRepRequest } from "@/app/company-team-actions";

type Result = { ok: true } | { ok: false; error: string };

// Runs an action, shows its error, and refreshes the page when it worked
function useAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const go = (fn: () => Promise<Result>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) setError(r.error);
      else {
        after?.();
        router.refresh();
      }
    });
  return { pending, error, go };
}

function ErrorLine({ error }: { error: string | null }) {
  return error ? (
    <p role="alert" className="m-0 font-semibold text-[#b3261e]">
      {error}
    </p>
  ) : null;
}

function RolePicker({ value, onChange, name }: { value: string; onChange: (v: string) => void; name: string }) {
  return (
    <div className="flex flex-wrap gap-2">
      {REP_ROLES.map((r) => (
        <Chip key={r.value} type="radio" name={name} small checked={value === r.value} onChange={() => onChange(r.value)}>
          {r.label}
        </Chip>
      ))}
    </div>
  );
}

// ----- not on the team yet -----

export function RequestForm({ orgId, slug }: { orgId: string; slug: string }) {
  const [role, setRole] = useState("");
  const [note, setNote] = useState("");
  const { pending, error, go } = useAction();
  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        go(() => requestToHelpRun(orgId, slug, role, note));
      }}
    >
      <p className="m-0 text-[17px]">Once a moderator approves, your changes to this company and its shows go live right away.</p>
      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="mb-2 p-0 font-bold">My role</legend>
        <RolePicker value={role} onChange={setRole} name="role" />
      </fieldset>
      <label className="flex flex-col gap-2">
        <span className="font-bold">
          Note for the moderator <span className="font-normal text-muted">(optional)</span>
        </span>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={3} className="field" />
      </label>
      <ErrorLine error={error} />
      <button type="submit" disabled={pending || !role} className="btn-primary self-start">
        {pending ? "Sending…" : "Send Request"}
      </button>
    </form>
  );
}

export function PendingRequest({ id, slug, role }: { id: string; slug: string; role: string }) {
  const { pending, error, go } = useAction();
  return (
    <div role="status" className="callout flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <span className="flex flex-col gap-0.5">
        <strong>Request sent</strong>
        <span className="text-[15px]">{role} · a moderator will review it</span>
      </span>
      <button type="button" disabled={pending} onClick={() => go(() => endRole(id, slug))} className="btn-text text-[15px]">
        Cancel Request
      </button>
      <ErrorLine error={error} />
    </div>
  );
}

export function InviteAnswer({ id, slug, text }: { id: string; slug: string; text: string }) {
  const { pending, error, go } = useAction();
  return (
    <div className="callout flex flex-col gap-3">
      <strong>{text}</strong>
      <div className="flex flex-wrap gap-3">
        <button type="button" disabled={pending} onClick={() => go(() => answerInvite(id, slug, true))} className="btn-primary">
          Accept
        </button>
        <button type="button" disabled={pending} onClick={() => go(() => answerInvite(id, slug, false))} className="btn-secondary">
          No Thanks
        </button>
      </div>
      <ErrorLine error={error} />
    </div>
  );
}

// ----- on the team (or a moderator) -----

// Step down / Remove / Cancel invitation, each asked once more inline
export function TeamRowAction({ id, slug, kind, name }: { id: string; slug: string; kind: "step-down" | "remove" | "cancel-invite"; name: string }) {
  const [asking, setAsking] = useState(false);
  const { pending, error, go } = useAction();
  const label = kind === "step-down" ? "Step Down" : kind === "remove" ? "Remove" : "Cancel Invitation";
  const question = kind === "step-down" ? "Step down from the team?" : kind === "remove" ? `Take ${name} off the team?` : `Cancel ${name}’s invitation?`;
  if (!asking)
    return (
      <button type="button" onClick={() => setAsking(true)} className="btn-text text-[15px]">
        {label}
      </button>
    );
  return (
    <span className="flex flex-wrap items-center gap-3">
      <span className="text-[15px] font-semibold">{question}</span>
      <button type="button" disabled={pending} onClick={() => go(() => endRole(id, slug))} className="btn-secondary min-h-10 px-4 text-[15px]">
        {pending ? "…" : `Yes, ${label}`}
      </button>
      <button type="button" disabled={pending} onClick={() => setAsking(false)} className="btn-text text-[15px]">
        Keep
      </button>
      <ErrorLine error={error} />
    </span>
  );
}

export function InviteForm({ orgId, slug }: { orgId: string; slug: string }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<{ id: string; username: string; name: string }[]>([]);
  // The search the current results are for (so "no one found" never flickers)
  const [searched, setSearched] = useState("");
  const [picked, setPicked] = useState<{ id: string; name: string } | null>(null);
  const [role, setRole] = useState("");
  const [sent, setSent] = useState<string | null>(null);
  const { pending, error, go } = useAction();

  useEffect(() => {
    if (picked || q.trim().length < 2) return;
    let stale = false;
    const t = setTimeout(async () => {
      const found = await findMembers(q);
      if (!stale) {
        setHits(found);
        setSearched(q);
      }
    }, 250);
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [q, picked]);

  return (
    <section className="flex flex-col gap-4">
      <h2 className="heading border-b border-rule pb-2">Invite a Teammate</h2>
      {sent && (
        <p role="status" className="m-0 font-semibold">
          Invitation sent to {sent}.
        </p>
      )}
      {!picked ? (
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-2">
            <span className="font-bold">Name or username</span>
            <input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setSent(null);
                if (e.target.value.trim().length < 2) setHits([]);
              }}
              className="field max-w-[420px]"
              autoComplete="off"
            />
          </label>
          {hits.length > 0 && (
            <ul className="m-0 flex max-w-[420px] list-none flex-col rounded-md border border-rule p-0">
              {hits.map((h) => (
                <li key={h.id} className="border-b border-rule last:border-b-0">
                  <button
                    type="button"
                    onClick={() => {
                      setPicked({ id: h.id, name: h.name });
                      setHits([]);
                    }}
                    className="flex min-h-11 w-full items-center gap-2 px-3 text-left hover:bg-soft"
                  >
                    <strong>{h.name}</strong> <span className="text-muted">@{h.username}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {q.trim().length >= 2 && searched === q && hits.length === 0 && <p className="m-0 text-[15px] text-muted">They need an LTD account first.</p>}
        </div>
      ) : (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            go(
              () => inviteTeammate(orgId, slug, picked.id, role),
              () => {
                setSent(picked.name);
                setPicked(null);
                setQ("");
                setRole("");
              },
            );
          }}
        >
          <p className="m-0">
            Inviting <strong>{picked.name}</strong> ·{" "}
            <button type="button" onClick={() => setPicked(null)} className="btn-text">
              Change
            </button>
          </p>
          <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
            <legend className="mb-2 p-0 font-bold">Their role</legend>
            <RolePicker value={role} onChange={setRole} name="invite-role" />
          </fieldset>
          <ErrorLine error={error} />
          <button type="submit" disabled={pending || !role} className="btn-primary self-start">
            {pending ? "Sending…" : "Send Invitation"}
          </button>
        </form>
      )}
    </section>
  );
}

export function ReviewButtons({ id, slug }: { id: string; slug: string }) {
  const { pending, error, go } = useAction();
  return (
    <span className="flex flex-wrap items-center gap-3">
      <button type="button" disabled={pending} onClick={() => go(() => reviewRepRequest(id, slug, true))} className="btn-primary min-h-10 px-4 text-[15px]">
        Approve
      </button>
      <button type="button" disabled={pending} onClick={() => go(() => reviewRepRequest(id, slug, false))} className="btn-secondary min-h-10 px-4 text-[15px]">
        Decline
      </button>
      <ErrorLine error={error} />
    </span>
  );
}
