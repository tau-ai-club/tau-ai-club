"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { ShieldCheck } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { viewerIsAdmin } from "./admin-nav-action";
import { LinkedinNavBadge } from "./linkedin-nav-badge";

/**
 * The header is cached HTML, the same for everyone, so it can't know who is signed in.
 * After a member logs in, the server sets a non-HttpOnly `tau_member=1` hint cookie, and
 * these islands show the members' links. This is a UI hint, NOT access control: the
 * members' pages check membership on the server and RLS checks it in the database.
 * The server render (and any guest) gets the guest version. No padlocks here: the person
 * who sees these links can open them (the guest preview with locks is the auth-off header).
 */
const subscribe = () => () => {};
const isMember = () => /(?:^|;\s*)tau_member=1(?:;|$)/.test(document.cookie);
const useMemberHint = () => useSyncExternalStore(subscribe, isMember, () => false);

export function MemberSectionLinks({
  toolbox,
  lessons,
  members,
  initiatives,
  admin,
  className,
  linkClassName,
}: {
  /** "ארגז הכלים / Toolbox" (DECISIONS 04.12): public, so every viewer sees it; the rest wait for the member hint. */
  toolbox: string;
  lessons: string;
  /** "חברים / Members": the members directory (DECISIONS 25.11); the page itself checks membership. */
  members: string;
  initiatives: string;
  /** Label of the admins' own link (DECISIONS 25.11); shown only after the server says so. */
  admin: string;
  className: string;
  linkClassName: string;
}) {
  const member = useMemberHint();
  return (
    <ul className={className} data-testid="member-section-links">
      <li>
        {/* No prefetch: the page asks the database, and a prefetch from every page isn't worth it. */}
        <Link href="/toolbox" prefetch={false} className={linkClassName} data-testid="nav-toolbox">
          {toolbox}
        </Link>
      </li>
      {member && <MemberLinks lessons={lessons} members={members} initiatives={initiatives} admin={admin} linkClassName={linkClassName} />}
    </ul>
  );
}

function MemberLinks({ lessons, members, initiatives, admin, linkClassName }: { lessons: string; members: string; initiatives: string; admin: string; linkClassName: string }) {
  return (
    <>
      <li>
        <Link href="/learn" className={linkClassName}>
          {lessons}
        </Link>
      </li>
      <li>
        {/* No prefetch: for a guest with a stale hint, prefetching /members (a redirect to log-in)
            left the header's /me prefetches hanging (seen in the m3 run); a click loads it. */}
        <Link href="/members" prefetch={false} className={linkClassName} data-testid="nav-members">
          {members}
          {/* "n new on LinkedIn" (DECISIONS 03.12): asked from the server, for the caller only. */}
          <LinkedinNavBadge />
        </Link>
      </li>
      <li>
        <Link href="/initiatives" className={linkClassName}>
          {initiatives}
        </Link>
      </li>
      <AdminNavItem label={admin} className={linkClassName} />
    </>
  );
}

/**
 * "ניהול / Admin", for anyone with admin access (DECISIONS 25.11). Since the one management area
 * (DECISIONS 01.12) it is also the way to the founders' board: there is no separate founders link. The member hint only decides whether to
 * ask; the server answers from the database whether this viewer is an admin. Members, guests,
 * a forged hint cookie, an error or no answer: no link. The header stays mounted across
 * client-side navigation, so this asks once per page load.
 */
function AdminNavItem({ label, className }: { label: string; className: string }) {
  const [admin, setAdmin] = useState(false);
  useEffect(() => {
    let live = true;
    viewerIsAdmin()
      .then((yes) => {
        if (live) setAdmin(yes === true);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  if (!admin) return null;
  return (
    <li>
      <Link href="/admin" className={className} data-testid="nav-admin">
        <ShieldCheck aria-hidden className="size-4 text-brand-purple-soft" />
        {label}
      </Link>
    </li>
  );
}

/**
 * "Member log in" for guests, "My area" after a member logs in. Used in the header and, with its
 * own test ids, in the home hero and the bottom band (so the header's ids stay unique on the page).
 */
export function MemberAction({
  login,
  myArea,
  className,
  memberClassName,
  loginTestId = "nav-login",
  myAreaTestId = "nav-my-area",
}: {
  login: string;
  myArea: string;
  /** Guest link classes (and the member link's, unless memberClassName is set). */
  className: string;
  memberClassName?: string;
  loginTestId?: string;
  myAreaTestId?: string;
}) {
  const member = useMemberHint();
  return member ? (
    <Link href="/me" className={memberClassName ?? className} data-testid={myAreaTestId}>
      {myArea}
    </Link>
  ) : (
    <Link href="/login" className={className} data-testid={loginTestId}>
      {login}
    </Link>
  );
}
