"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { signOut } from "@/app/auth-actions";

type User = {
  displayName: string;
  username: string;
  canModerate: boolean;
  canWriteUpdates: boolean; // moderators and the admin
  unread: number;
  waiting: number; // decisions waiting in the review queue (moderators)
  pageSlug: string | null;
} | null;

// Red count of decisions waiting for a moderator
function WaitingCount({ count, className = "" }: { count: number; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex h-[19px] min-w-[19px] items-center justify-center rounded-full bg-alert px-[5px] text-[11.5px] font-bold leading-none text-white ${className}`}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

const waitingLabel = (n: number) => `${n} ${n === 1 ? "decision" : "decisions"} waiting`;

// Across the top on desktop: the main ways in
const BROWSE = [
  { href: "/shows", label: "Shows" },
  { href: "/people", label: "People" },
  { href: "/companies", label: "Companies" },
  { href: "/auditions", label: "Auditions" },
];
// In the account menu and the phone menu, to keep the top of the page
// clean; the footer links them for everyone
const EXPLORE = [
  { href: "/map", label: "Theater Map" },
  { href: "/hotlist", label: "Hotlist" },
];

// The account menu, in groups: what's yours, then (for moderators) the
// moderation tools. "Add a production" is a button above them all and
// Settings sits with Sign out at the bottom.
function accountGroups(user: NonNullable<User>) {
  return [
    {
      title: "You",
      links: [
        ...(user.pageSlug ? [{ href: `/person/${user.pageSlug}`, label: "Your Public Page" }] : []),
        { href: "/audition-profile", label: "Your Audition Profile" },
        { href: "/following", label: "Shows & Follows" },
        { href: `/u/${user.username}`, label: "Your LTD Page" },
        { href: "/submissions", label: "Your Submissions" },
      ],
    },
    {
      title: "Explore",
      links: [{ href: "/calendar", label: "Your Calendar" }, { href: "/notifications", label: "Your Notifications" }, ...EXPLORE],
    },
    ...(user.canModerate
      ? [
          {
            title: "Moderation",
            links: [
              { href: "/moderate", label: "Moderate" },
              ...(user.canWriteUpdates ? [{ href: "/updates/new", label: "Write an Update" }] : []),
            ],
          },
        ]
      : []),
  ];
}

// The account menu's contents, shared by the desktop dropdown and the phone menu
function AccountMenuItems({ user, onPick, menu }: { user: NonNullable<User>; onPick: () => void; menu: boolean }) {
  const role = menu ? "menuitem" : undefined;
  return (
    <>
      <div className="px-3 pb-1.5 pt-1">
        <Link href="/add" role={role} onClick={onPick} className="btn-primary min-h-11 w-full gap-1.5 text-[15px]">
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
            <path d="M12 5v14M5 12h14" />
          </svg>
          Add a Production
        </Link>
      </div>
      {accountGroups(user).map((g) => (
        <div key={g.title} className="flex flex-col border-t border-rule py-1">
          <span className="px-4 pb-0.5 pt-1.5 text-[12px] font-bold uppercase tracking-[0.06em] text-muted">{g.title}</span>
          {g.links.map((l) => (
            <Link key={l.href} href={l.href} role={role} className={menuItem} onClick={onPick}>
              {l.label}
              {l.href === "/notifications" && user.unread > 0 && (
                <>
                  <span aria-hidden="true" className="ml-2 rounded bg-ink px-1.5 text-[13px] font-bold text-white">
                    {user.unread}
                  </span>
                  <span className="sr-only">, {user.unread} new</span>
                </>
              )}
              {l.href === "/moderate" && user.waiting > 0 && (
                <>
                  <WaitingCount count={user.waiting} className="ml-2" />
                  <span className="sr-only">, {waitingLabel(user.waiting)}</span>
                </>
              )}
            </Link>
          ))}
        </div>
      ))}
      <div className="flex flex-col border-t border-rule pt-1">
        <Link href="/settings" role={role} className={menuItem} onClick={onPick}>
          Settings
        </Link>
        <form action={signOut}>
          <button type="submit" role={role} className={`${menuItem} w-full cursor-pointer border-0 bg-transparent text-left text-base`}>
            Sign Out
          </button>
        </form>
      </div>
    </>
  );
}

function initial(name: string) {
  return (name.trim()[0] ?? "?").toUpperCase();
}

const iconLink = "link-quiet relative flex h-11 w-11 items-center justify-center rounded-lg hover:bg-soft";

// The current page gets a 2px ink bar under its icon
function ActiveBar() {
  return <span aria-hidden="true" className="absolute inset-x-2.5 bottom-0.5 h-0.5 bg-ink" />;
}

// The theater map, for everyone
function MapLink({ active }: { active: boolean }) {
  return (
    <Link href="/map" aria-label="Theater map" title="Theater map" aria-current={active ? "page" : undefined} className={iconLink}>
      <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 21s-6.5-6.2-6.5-11.2a6.5 6.5 0 0 1 13 0C18.5 14.8 12 21 12 21z" />
        <circle cx="12" cy="9.8" r="2.3" />
      </svg>
      {active && <ActiveBar />}
    </Link>
  );
}

function CalendarLink({ active }: { active: boolean }) {
  return (
    <Link href="/calendar" aria-label="Your calendar" aria-current={active ? "page" : undefined} className={iconLink}>
      <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
        <path d="M3.5 10h17M8 3v4M16 3v4" />
      </svg>
      {active && <ActiveBar />}
    </Link>
  );
}

function Bell({ count, active }: { count: number; active: boolean }) {
  return (
    <Link
      href="/notifications"
      aria-label={count ? `Notifications, ${count} new` : "Notifications"}
      aria-current={active ? "page" : undefined}
      className={iconLink}
    >
      <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" />
        <path d="M10 20.5a2 2 0 0 0 4 0" />
      </svg>
      {count > 0 && (
        <span aria-hidden="true" className="absolute right-[9px] top-[9px] h-[9px] w-[9px] rounded-full bg-ink shadow-[0_0_0_2px_#fff]" />
      )}
      {active && <ActiveBar />}
    </Link>
  );
}

// Closes a click-opened menu on Escape or a click outside it
function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);
  return ref;
}

const menuItem = "link-quiet flex min-h-11 items-center px-4 font-semibold";

// Desktop only: the main ways in, on their own row under the search, so
// the search keeps its width. The current section is underlined.
export function BrowseNav() {
  return <BrowseLinks path={usePathname()} />;
}

// The same links before the current page is known (no underline)
export function BrowseNavFallback() {
  return <BrowseLinks path="" />;
}

function BrowseLinks({ path }: { path: string }) {
  return (
    <nav aria-label="Main" className="hidden items-center gap-7 text-[15px] font-semibold xl:flex">
      {BROWSE.map((l) => {
        const active = path === l.href || path.startsWith(`${l.href}/`);
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className="relative inline-flex min-h-10 items-center whitespace-nowrap no-underline hover:underline"
          >
            {l.label}
            {active && <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 bg-ink" />}
          </Link>
        );
      })}
    </nav>
  );
}

export function HeaderNav({ user }: { user: User }) {
  const [account, setAccount] = useState(false);
  const [mobile, setMobile] = useState(false);
  const accountRef = useDismiss(account, () => setAccount(false));
  const mobileRef = useDismiss(mobile, () => setMobile(false));
  const path = usePathname();

  return (
    <>
      {/* Desktop: the map pin, then Sign in, or the calendar, bell and account menu (Shows, People… are on the row below, BrowseNav) */}
      <nav aria-label="Your account" className="ml-auto hidden flex-none items-center gap-6 text-[15px] font-semibold xl:flex">
        {user ? (
          <span className="flex items-center gap-1">
            <MapLink active={path === "/map"} />
            <CalendarLink active={path === "/calendar"} />
            <Bell count={user.unread} active={path === "/notifications"} />
            <div ref={accountRef} className="relative">
              <button
                type="button"
                aria-label={user.waiting ? `Your account, ${waitingLabel(user.waiting)}` : "Your account"}
                aria-expanded={account}
                aria-haspopup="menu"
                onClick={() => setAccount((v) => !v)}
                className="relative flex h-11 w-11 cursor-pointer items-center justify-center border-0 bg-transparent"
              >
                <span aria-hidden="true" className="flex h-[34px] w-[34px] items-center justify-center rounded-full bg-[#2B2B2B] text-sm font-bold text-white">
                  {initial(user.displayName)}
                </span>
                {user.waiting > 0 && <WaitingCount count={user.waiting} className="absolute -right-0.5 top-0 shadow-[0_0_0_2px_#fff]" />}
              </button>
              {account && (
                <div role="menu" className="absolute right-0 top-full z-20 mt-2 flex w-64 flex-col rounded-lg border border-rule bg-page py-1.5 shadow-[0_10px_30px_rgba(0,0,0,0.12)]">
                  <span className="px-4 pb-1.5 pt-1 text-sm font-normal text-muted">Signed in as {user.displayName}</span>
                  <AccountMenuItems user={user} menu onPick={() => setAccount(false)} />
                </div>
              )}
            </div>
          </span>
        ) : (
          <span className="flex items-center gap-2">
            <MapLink active={path === "/map"} />
            <Link href="/signin" className="link-quiet inline-flex min-h-11 items-center whitespace-nowrap px-3.5">
              Sign in
            </Link>
            <Link href="/signup" className="btn-primary min-h-11 whitespace-nowrap px-[18px] text-[15px]">
              Create a free account
            </Link>
          </span>
        )}
      </nav>

      {/* Phones: the map pin, calendar and bell (signed in), then a 44px menu button; links live in the menu */}
      <div ref={mobileRef} className="ml-auto flex items-center xl:hidden">
        <MapLink active={path === "/map"} />
        {user ? (
          <>
            <CalendarLink active={path === "/calendar"} />
            <Bell count={user.unread} active={path === "/notifications"} />
          </>
        ) : (
          <Link href="/signin" className="link-quiet inline-flex min-h-11 items-center whitespace-nowrap px-2 text-[15px] font-semibold">
            Sign in
          </Link>
        )}
        <button
          type="button"
          aria-label={user?.waiting ? `Menu, ${waitingLabel(user.waiting)}` : "Menu"}
          aria-expanded={mobile}
          onClick={() => setMobile((v) => !v)}
          className="relative flex h-11 w-11 cursor-pointer items-center justify-center border-0 bg-transparent"
        >
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#141414" strokeWidth="2" strokeLinecap="round">
            {mobile ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
          </svg>
          {!!user?.waiting && !mobile && <WaitingCount count={user.waiting} className="absolute -right-0.5 top-0 shadow-[0_0_0_2px_#fff]" />}
        </button>
        {mobile && (
          <nav aria-label="Main" className="absolute inset-x-0 top-full z-20 flex flex-col border-b border-rule bg-page pb-3 shadow-[0_10px_30px_rgba(0,0,0,0.08)]">
            {/* Signed in, the map and Hotlist are in the account part below */}
            {[...BROWSE, ...(user ? [] : EXPLORE)].map((l) => (
              <Link key={l.href} href={l.href} className={menuItem} onClick={() => setMobile(false)}>
                {l.label}
              </Link>
            ))}
            <div className="mx-4 my-1.5 border-t border-rule" />
            {user ? (
              <>
                <span className="px-4 pb-1 text-sm text-muted">Signed in as {user.displayName}</span>
                <AccountMenuItems user={user} menu={false} onPick={() => setMobile(false)} />
              </>
            ) : (
              <>
                <Link href="/signin" className={menuItem} onClick={() => setMobile(false)}>
                  Sign In
                </Link>
                <Link href="/signup" className={menuItem} onClick={() => setMobile(false)}>
                  Create a Free Account
                </Link>
              </>
            )}
          </nav>
        )}
      </div>
    </>
  );
}
