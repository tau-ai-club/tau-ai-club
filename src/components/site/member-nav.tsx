"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { PixelIcon } from "@/components/home/pixel-icon";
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
export const useMemberHint = () => useSyncExternalStore(subscribe, isMember, () => false);

export function MemberSectionLinks({
  meetups,
  shared,
  admin,
  className,
  linkClassName,
}: {
  /** "מפגשים / Meetups" (the lessons pages): members only, shown after the member hint. */
  meetups: string;
  /** "אזור שיתופי / Shared area" (DECISIONS 06.12, layout A): the one other header tab. Everyone sees it; the hub and
   *  its Toolbox are public, the other sections check membership on the server. */
  shared: string;
  /** Label of the admins' own link (DECISIONS 25.11); shown only after the server says so. */
  admin: string;
  className: string;
  linkClassName: string;
}) {
  const member = useMemberHint();
  return (
    <ul className={className} data-testid="member-section-links">
      {member && (
        <li>
          <Link href="/learn" className={linkClassName}>
            {meetups}
          </Link>
        </li>
      )}
      <li>
        {/* No prefetch: the hub asks the database for the viewer's counts, and a prefetch from every page isn't worth it. */}
        <Link href="/shared" prefetch={false} className={linkClassName} data-testid="nav-shared">
          {shared}
          {/* A dot (not the long label) when there are new people on LinkedIn (DECISIONS 03.12); the count sits on the "חברים" tab. */}
          {member && <LinkedinNavBadge variant="dot" />}
        </Link>
      </li>
      {member && <AdminNavItem label={admin} className={linkClassName} />}
    </ul>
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
        <PixelIcon glyph="shield" className="h-4 w-auto" />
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
