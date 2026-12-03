import { Link2, Play, Sparkles, Users } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { TIME_ZONE, type Locale } from "@/i18n/routing";
import { loc } from "@/lib/event-format";
import { iconFor, type SiteUpdate, type UpdateIcon } from "@/lib/whats-new/rules";
import { cn } from "@/lib/utils";

const ICONS: Record<UpdateIcon, typeof Users> = { people: Users, linkedin: Link2, play: Play, sparkle: Sparkles };

/** The small date on a tile, in Israel time: "3 בדצמ׳" / "3 Dec". */
export function updateDate(iso: string, locale: Locale) {
  return new Intl.DateTimeFormat(locale === "he" ? "he-IL" : "en-GB", { timeZone: TIME_ZONE, day: "numeric", month: "short" }).format(new Date(iso));
}

/**
 * One update (the designer's tile, 03.12): an icon square, the title, one line, a purple button
 * to the page, and the date. `quiet` is the seen state in the archive: no purple border, ghost
 * button. Latin words inside Hebrew go in <bdi> by the writer's own text, so the title is a
 * plain string here. Pure markup: used by the popup, the archive, and the admin preview.
 */
export function UpdateTile({
  update,
  locale,
  quiet = false,
  preview = false,
  onNavigate,
}: {
  update: Pick<SiteUpdate, "title_he" | "title_en" | "line_he" | "line_en" | "button_he" | "button_en" | "link"> & { id?: string; published_at?: string | null };
  locale: Locale;
  quiet?: boolean;
  /** The admin preview: the button isn't a link. */
  preview?: boolean;
  onNavigate?: () => void;
}) {
  const Icon = ICONS[iconFor(update.link)];
  const title = loc(update, "title", locale) ?? "";
  const line = loc(update, "line", locale) ?? "";
  const button = loc(update, "button", locale) ?? "";
  const btn = cn("btn h-10 w-fit px-4 text-sm", quiet ? "btn-ghost" : "btn-primary");
  return (
    <li
      className={cn("grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-lg border bg-bg-raised p-4", quiet ? "border-border" : "border-brand-purple/60")}
      data-testid="update-tile"
      data-state={quiet ? "seen" : "new"}
    >
      <span aria-hidden className="grid size-11 place-items-center rounded-md border border-border-accent bg-bg-deep/60 text-brand-purple-soft">
        <Icon className="size-5" />
      </span>
      <div className="grid min-w-0 gap-1">
        <h3 className="text-base font-bold text-fg">{title}</h3>
        <p className="max-w-[65ch] text-sm text-fg-muted">{line}</p>
      </div>
      <div className="col-span-full flex flex-wrap items-center justify-between gap-3">
        {preview ? (
          <span className={btn}>{button}</span>
        ) : (
          <Link href={update.link} className={btn} onClick={onNavigate} data-testid="update-button">
            {button}
          </Link>
        )}
        {update.published_at && (
          <bdi className="text-xs text-fg-subtle" dir="ltr">
            {updateDate(update.published_at, locale)}
          </bdi>
        )}
      </div>
    </li>
  );
}
