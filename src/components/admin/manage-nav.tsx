"use client";

import { useEffect, useRef } from "react";
import { ChevronDown, X } from "lucide-react";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

export type ManageNavItem = {
  href: string;
  label: string;
  /** Current only on this exact path (the area's home). */
  exact?: boolean;
  /** Also current under this path (the home's Tasks item covers /admin/tasks/…). */
  also?: string;
  /** In the phone's quick row. */
  quick?: boolean;
};
export type ManageNavGroup = { label: string; items: ManageNavItem[] };

const isCurrent = (pathname: string, it: ManageNavItem) =>
  pathname === it.href ||
  (!it.exact && pathname.startsWith(`${it.href}/`)) ||
  (!!it.also && (pathname === it.also || pathname.startsWith(`${it.also}/`)));

/**
 * The one management area's menu (DECISIONS 01.12; mocks notes/founders-area-30-11: map-he-1440,
 * menu-he-390). The layout passes only the parts this viewer may open, so nothing else shows.
 * - Computer (lg+): a side menu in groups.
 * - Phone and tablet: a row of the first `quick` parts plus "More", which opens every group as a
 *   sheet (a native modal dialog: focus stays inside, Esc and the backdrop close it).
 * - One part only (an editor with one job): no menu at all, just where they are.
 * This only hides links; every page checks access on the server and RLS checks every query.
 */
export function ManageNav({
  label,
  groups,
  quick = 4,
  root,
  more,
  sheetBody,
  close,
  guide,
}: {
  label: string;
  groups: ManageNavGroup[];
  quick?: number;
  /** "ניהול / Admin": the breadcrumb root and the sheet's title. */
  root: string;
  more: string;
  sheetBody: string;
  close: string;
  /** "מדריך" (founders): at the foot of the side menu, and next to the phone's row. */
  guide?: React.ReactNode;
}) {
  const pathname = usePathname();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const all = groups.flatMap((g) => g.items);

  // A link in the sheet navigates: close the sheet when the path changes.
  useEffect(() => {
    dialogRef.current?.close();
  }, [pathname]);

  if (all.length === 0) return null;
  if (all.length === 1) {
    return (
      <p className="text-sm text-brand-purple-soft" data-testid="manage-crumb">
        {root} · {all[0].label}
      </p>
    );
  }

  const marked = all.filter((it) => it.quick);
  const row = (marked.length ? marked : all).slice(0, quick);
  const rest = all.filter((it) => !row.includes(it));
  const hasMore = rest.length > 0;
  const currentInMore = hasMore && rest.some((it) => isCurrent(pathname, it));

  return (
    <>
      {/* Computer: the side menu. */}
      <nav aria-label={label} className="hidden lg:block" data-testid="manage-side">
        <div className="grid gap-6 border-e border-border pe-5">
          {groups.map((g) => (
            <div key={g.label} className="grid gap-1">
              <p className="px-3 text-[0.8125rem] font-medium text-brand-purple-soft">{g.label}</p>
              <ul className="grid gap-0.5">
                {g.items.map((it) => (
                  <li key={it.href}>
                    <SideLink item={it} current={isCurrent(pathname, it)} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {guide && <div className="rounded-md border border-dashed border-brand-purple/50 px-3 py-2.5 text-[0.9375rem]">{guide}</div>}
        </div>
      </nav>

      {/* Phone and tablet: the most used parts, then "More". */}
      {guide && <div className="-mb-3 flex justify-end text-sm lg:hidden">{guide}</div>}
      <div className="relative -mx-4 sm:mx-0 lg:hidden" data-testid="manage-row">
        <nav aria-label={label} className="overflow-x-auto px-4 [scrollbar-width:none] sm:px-0">
          <ul className="flex min-w-max gap-1 border-b border-border pe-8 sm:pe-0">
            {row.map((it) => (
              <li key={it.href}>
                <RowLink item={it} current={isCurrent(pathname, it)} />
              </li>
            ))}
            {hasMore && (
              <li>
                <button
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => dialogRef.current?.showModal()}
                  className={cn(rowClass, currentInMore ? "border-brand-purple text-fg" : "border-transparent text-fg-muted hover:text-fg")}
                  data-testid="manage-more"
                >
                  {more}
                  <ChevronDown aria-hidden className="size-4" />
                </button>
              </li>
            )}
          </ul>
        </nav>
        <span aria-hidden className="pointer-events-none absolute inset-y-0 end-0 w-12 from-bg to-transparent sm:hidden ltr:bg-linear-to-l rtl:bg-linear-to-r" />
      </div>

      {hasMore && (
        <dialog
          ref={dialogRef}
          aria-labelledby="manage-sheet-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) e.currentTarget.close();
          }}
          className="m-0 mt-auto max-h-[85dvh] w-full max-w-none overflow-y-auto rounded-t-2xl border-t border-brand-purple/60 bg-bg-raised p-0 text-fg backdrop:bg-bg-deep/70 lg:hidden"
          data-testid="manage-sheet"
        >
          <div className="grid gap-5 px-4 pt-3 pb-8 sm:px-8">
            <span aria-hidden className="mx-auto h-1 w-10 rounded-full bg-border-strong" />
            <div className="flex items-start justify-between gap-4">
              <div className="grid gap-1">
                <h2 id="manage-sheet-title" className="m-0 text-lg font-bold text-fg">
                  {root}
                </h2>
                <p className="m-0 text-sm text-fg-muted">{sheetBody}</p>
              </div>
              <button
                type="button"
                onClick={() => dialogRef.current?.close()}
                className="inline-flex size-11 shrink-0 items-center justify-center rounded-md text-fg-muted hover:text-fg"
                aria-label={close}
              >
                <X aria-hidden className="size-5" />
              </button>
            </div>
            <nav aria-label={label} className="grid gap-5">
              {groups.map((g) => (
                <div key={g.label} className="grid gap-2">
                  <p className="m-0 text-[0.8125rem] font-medium text-brand-purple-soft">{g.label}</p>
                  <ul className="grid grid-cols-2 gap-2">
                    {g.items.map((it) => {
                      const current = isCurrent(pathname, it);
                      return (
                        <li key={it.href}>
                          <Link
                            href={it.href}
                            aria-current={current ? "page" : undefined}
                            onClick={() => dialogRef.current?.close()}
                            className={cn(
                              "flex min-h-12 items-center rounded-lg border px-3.5 text-[0.9375rem] font-medium transition-colors",
                              current ? "border-brand-purple bg-bg-deep text-fg" : "border-border-strong text-fg hover:border-brand-purple-soft",
                            )}
                          >
                            {it.label}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </nav>
          </div>
        </dialog>
      )}
    </>
  );
}

const rowClass = "-mb-px inline-flex h-11 items-center gap-1 border-b-2 px-3 text-[0.9375rem] font-medium whitespace-nowrap transition-colors duration-150";

function RowLink({ item, current }: { item: ManageNavItem; current: boolean }) {
  return (
    <Link
      href={item.href}
      aria-current={current ? "page" : undefined}
      className={cn(rowClass, current ? "border-brand-purple text-fg" : "border-transparent text-fg-muted hover:border-border-strong hover:text-fg")}
    >
      {item.label}
    </Link>
  );
}

function SideLink({ item, current }: { item: ManageNavItem; current: boolean }) {
  return (
    <Link
      href={item.href}
      aria-current={current ? "page" : undefined}
      className={cn(
        "flex min-h-11 items-center rounded-md border-s-2 px-3 text-[0.9375rem] transition-colors duration-150",
        current ? "border-brand-purple bg-brand-purple/15 font-semibold text-fg" : "border-transparent text-fg-muted hover:bg-bg-raised hover:text-fg",
      )}
    >
      {item.label}
    </Link>
  );
}
