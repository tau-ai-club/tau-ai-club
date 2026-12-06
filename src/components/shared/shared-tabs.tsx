"use client";

import { PixelIcon } from "@/components/home/pixel-icon";
import { Link, usePathname } from "@/i18n/navigation";
import { useMemberHint } from "@/components/site/member-nav";
import { LinkedinNavBadge } from "@/components/site/linkedin-nav-badge";
import { cn } from "@/lib/utils";

type Tab = { key: "overview" | "projects" | "toolbox" | "initiatives" | "members"; href: string; open: boolean };

const TABS: Tab[] = [
  { key: "overview", href: "/shared", open: true },
  { key: "projects", href: "/projects", open: true },
  { key: "toolbox", href: "/toolbox", open: true },
  { key: "initiatives", href: "/initiatives", open: false },
  { key: "members", href: "/members", open: false },
];

/**
 * The shared area's sub-tabs (DECISIONS 06.12, layout A): סקירה · פרויקטים · ארגז הכלים · יוזמות · חברים.
 * Each section keeps its own URL; this bar sits on top of the hub and of every section page. The bar
 * scrolls inside itself on a narrow phone, so the page never scrolls sideways. A padlock marks the
 * members-only tabs for a guest (the member hint is a UI hint only: each page checks on the server).
 */
export function SharedTabs({
  labels,
  ariaLabel,
  lockedLabel,
  soonLabel,
  projectsLive,
}: {
  labels: Record<Tab["key"], string>;
  ariaLabel: string;
  lockedLabel: string;
  soonLabel: string;
  /** False until the projects pages exist: the tab shows "soon" and is not a link. */
  projectsLive: boolean;
}) {
  const member = useMemberHint();
  const path = usePathname();
  const active = (t: Tab) => (t.href === "/shared" ? path === "/shared" : path === t.href || path.startsWith(`${t.href}/`));
  const base = "relative inline-flex h-11 items-center gap-1.5 whitespace-nowrap border-b-2 px-3.5 text-[0.9375rem] font-medium transition-colors duration-150";
  return (
    <nav aria-label={ariaLabel} className="min-w-0 max-w-full border-b border-border" data-testid="shared-tabs">
      <ul className="-mb-px flex max-w-full items-center gap-1 overflow-x-auto">
        {TABS.map((t) => {
          const on = active(t);
          const cls = cn(base, on ? "border-brand-purple-soft text-fg" : "border-transparent text-fg-muted hover:text-fg");
          if (t.key === "projects" && !projectsLive)
            return (
              <li key={t.key}>
                <span className={cn(base, "border-transparent text-fg-subtle")} aria-disabled="true" data-testid="shared-tab-projects">
                  {labels.projects}
                  <span className="rounded-full bg-surface-hover px-2 py-0.5 text-xs font-semibold text-fg-muted">{soonLabel}</span>
                </span>
              </li>
            );
          return (
            <li key={t.key}>
              <Link
                href={t.href}
                prefetch={false}
                aria-current={on ? "page" : undefined}
                className={cls}
                data-testid={t.key === "members" ? "nav-members" : `shared-tab-${t.key}`}
              >
                {labels[t.key]}
                {!t.open && !member && (
                  <>
                    <PixelIcon glyph="lock" className="h-3.5 w-auto" />
                    <span className="sr-only">{lockedLabel}</span>
                  </>
                )}
                {t.key === "members" && member && <LinkedinNavBadge />}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
