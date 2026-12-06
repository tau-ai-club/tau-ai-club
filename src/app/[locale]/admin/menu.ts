import type { AdminAccess } from "@/lib/auth/access";

export type ManagePart = {
  href: string;
  /** Message key in "admin" (or in "content" when ns is "content"). */
  key: string;
  /** The access this part needs (lib/auth/access); the menu shows it only to viewers who have it. */
  area: keyof AdminAccess;
  exact?: boolean;
  also?: string;
  ns?: "content";
  /** In the phone's quick row (approved mock: סקירה, משימות, צ׳קליסט מפגש, נוכחות). */
  quick?: boolean;
};

/**
 * The one management area's menu (DECISIONS 01.12), in the three groups of the designer's mocks
 * (notes/founders-area-30-11), with only the parts that exist today. The first four are the
 * phone's quick row; the rest are under "More". Hiding a part is only UI: each page checks access
 * on the server and RLS checks every query.
 */
export const MANAGE_GROUPS: { key: string; parts: ManagePart[] }[] = [
  {
    key: "groupFounders",
    parts: [
      // The home (idea 4, "squares"), then the founders board and its task pages.
      { href: "/admin", key: "overviewTab", area: "board", exact: true, quick: true },
      { href: "/admin/tasks", key: "tasksTab", area: "board", quick: true },
      { href: "/admin/overview", key: "trackingTab", area: "full" },
    ],
  },
  {
    key: "groupSessions",
    parts: [
      // The pre-session checklist (DECISIONS 01.12): founders tick and edit it, the owner reads it.
      { href: "/admin/checklist", key: "checklistTab", area: "board", quick: true },
      // The attendance job (DECISIONS 02.12) sees only this part; founders and the owner hold every job.
      { href: "/admin/attendance", key: "attendanceTab", area: "attendance", quick: true },
      // The photos job (DECISIONS 03.12) sees only this part, like the attendance job; founders and the owner hold every job.
      { href: "/admin/photos", key: "photosTab", area: "photos" },
      // Meeting feedback results (DECISIONS 03.12, 06.12): anonymous; the feedback job sees only this part; founders and the owner hold every job.
      { href: "/admin/feedback", key: "feedbackTab", area: "feedback" },
      { href: "/admin/events", key: "eventsTab", area: "full" },
      { href: "/admin/venues", key: "venuesTab", area: "full" },
      { href: "/admin/speaker-profiles", key: "speakerProfilesTab", area: "full" },
    ],
  },
  {
    key: "groupContent",
    parts: [
      { href: "/admin/content", key: "adminTab", area: "material", ns: "content" },
      { href: "/admin/pair", key: "pairTab", area: "pair" },
      { href: "/admin/members", key: "membersTab", area: "full" },
      { href: "/admin/initiatives", key: "initiativesTab", area: "full" },
      { href: "/admin/whats-new", key: "whatsNewTab", area: "full" },
      // The Toolbox (DECISIONS 04.12): the tools job sees only this part; founders and the owner hold every job.
      { href: "/admin/toolbox", key: "toolsTab", area: "tools" },
    ],
  },
];
