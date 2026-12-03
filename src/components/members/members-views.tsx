import { getTranslations } from "next-intl/server";
import { Images, Users } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { LinkedinNewChip } from "./linkedin-new-chip";

/**
 * The views of the members area, side by side under the title: the members view (everyone, with
 * "Connect on LinkedIn" merged in, 03.12) and the meeting photos. Inside /members, not a new top-level nav item. The members view carries
 * "n new" (DECISIONS 03.12): the new people this viewer hasn't marked yet (their marks are in
 * this browser, so the chip is a client island).
 */
export async function MembersViews({ current, viewerId, newIds = [] }: { current: "all" | "photos"; viewerId?: string; newIds?: string[] }) {
  const t = await getTranslations("directory");
  const views = [
    { key: "all", href: "/members", label: t("viewAll"), Icon: Users },
    // The meeting photos (DECISIONS 03.12): a view of the members area, like the other two.
    { key: "photos", href: "/photos", label: t("viewPhotos"), Icon: Images },
  ] as const;
  return (
    <nav aria-label={t("viewsLabel")} data-testid="members-views">
      <ul className="inline-flex max-w-full flex-wrap gap-1 rounded-lg border border-border bg-bg-deep/50 p-1">
        {views.map(({ key, href, label, Icon }) => {
          const active = key === current;
          return (
            <li key={key}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                data-testid={`members-view-${key}`}
                className={cn(
                  "flex min-h-10 items-center gap-2 rounded-md px-3.5 text-sm font-semibold transition-colors duration-150",
                  active ? "bg-brand-purple text-fg" : "text-fg-muted hover:bg-surface-hover hover:text-fg",
                )}
              >
                <Icon aria-hidden className="size-4 shrink-0" />
                {label}
                {key === "all" && viewerId && newIds.length > 0 && <LinkedinNewChip viewerId={viewerId} ids={newIds} active={active} />}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
