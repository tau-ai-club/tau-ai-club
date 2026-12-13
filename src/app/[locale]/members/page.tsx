import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { requireMember } from "@/lib/auth/viewer";
import { createClient } from "@/lib/supabase/server";
import { loc } from "@/lib/event-format";
import { getMembersShelf } from "@/lib/members/linkedin";
import { daysSince, isNewLink, israelDay } from "@/lib/members/linkedin-new";
import { getNow } from "@/lib/events";
import { signPhotos } from "@/lib/members/photos";
import { MembersEyebrow } from "@/components/members/members-eyebrow";
import { Link } from "@/i18n/navigation";
import { CaretLeft, CaretRight } from "@phosphor-icons/react/dist/ssr";
import { MemberAvatar } from "@/components/members/member-avatar";
import { raisedPanelClass } from "@/components/admin/styles";
import { cn } from "@/lib/utils";
import { PixelIcon } from "@/components/home/pixel-icon";
import { SharedTabsBar } from "@/components/shared/shared-tabs-server";

// Members only: no member's name or link goes into the title or any metadata.
export async function generateMetadata({ params }: PageProps<"/[locale]/members">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "directory" });
  return { title: t("title"), robots: { index: false, follow: false } };
}

/**
 * "חברי המועדון / Members" (DECISIONS 25.11, merged with "Connect on LinkedIn" on 03.12 into the
 * one view ② "המדף שלי"): everyone in the club except the viewer, each once, for signed-in members
 * only. The list comes from member_directory() (members-only in the database) plus the profile
 * fields members already see (bio, LinkedIn link). The meter, the two tabs and the marks are the
 * client island MembersShelf; the marks stay in the viewer's browser.
 */
export default async function MembersPage({ params }: PageProps<"/[locale]/members">) {
  const { locale: l } = await params;
  const locale = l as Locale;
  setRequestLocale(locale);
  const viewer = await requireMember("/members");
  const [t, tp] = await Promise.all([getTranslations("directory"), getTranslations("profile")]);

  const Forward = locale === "he" ? CaretLeft : CaretRight;
  const supabase = await createClient();
  const list = supabase ? await getMembersShelf(supabase, viewer.member.id) : null;
  const photos = list?.length ? await signPhotos(supabase!, list.map((m) => m.photo_url)) : new Map<string, string>();
  // New = added (or changed to a new address) in the last 14 days, Israel days (DECISIONS 03.12).
  // Newest first on top; the rest keep the directory's order.
  const today = israelDay(getNow());
  const days = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const age = (m: { added_on: string | null }) => (isNewLink(m.added_on, today) ? daysSince(m.added_on!, today) : Infinity);
  const rows = (list ?? [])
    .map((m) => {
      const fresh = !!m.linkedin && isNewLink(m.added_on, today);
      return {
        row: {
          id: m.id,
          full_name: m.full_name,
          subline: [m.year ? tp("yearN", { n: m.year }) : null, m.faculty].filter(Boolean).join(" · "),
          photo: m.photo_url ? (photos.get(m.photo_url) ?? null) : null,
          linkedin: m.linkedin,
          fresh,
          when: fresh ? t("linkedinAdded", { when: days.format(-daysSince(m.added_on!, today), "day") }) : null,
          bio: loc(m, "bio", locale),
        },
        age: fresh ? age(m) : Infinity,
      };
    })
    .sort((a, b) => a.age - b.age)
    .map((x) => x.row);

  return (
    <div className="relative isolate">
      <div className="mx-auto grid max-w-site gap-6 px-4 pt-10 pb-20 sm:px-8 lg:pt-14" data-testid="members-directory">
        <SharedTabsBar />
        <header className="grid gap-3">
          <MembersEyebrow />
          <h1 className="flex items-center gap-3 text-[clamp(1.875rem,6vw,2.5rem)] leading-[1.1] font-extrabold text-balance text-fg">
            <PixelIcon glyph="people" className="h-8 w-auto md:h-10" />
            {t("title")}
          </h1>
          <p className="max-w-[60ch] text-[1.0625rem] text-fg-muted">{t("body")}</p>
        </header>

        {!list ? (
          <p role="alert" className="text-fg-muted">
            {t("error")}
          </p>
        ) : rows.length === 0 ? (
          <p className="text-fg-muted" data-testid="linkedin-empty">
            {t("empty")}
          </p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {rows.map((m) => (
              <li key={m.id} data-testid="directory-member">
                <Link
                  href={`/members/${m.id}`}
                  className={cn(
                    raisedPanelClass,
                    "group flex h-full items-center gap-4 p-4 transition-colors duration-150 hover:border-border-accent hover:bg-surface-hover",
                  )}
                >
                  <MemberAvatar name={m.full_name} src={m.photo} size={56} />
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <span className="font-semibold text-fg">
                      <bdi>{m.full_name}</bdi>
                    </span>
                    <span className="text-sm text-fg-subtle">{m.subline}</span>
                  </span>
                  <Forward aria-hidden className="size-5 shrink-0 text-fg-subtle transition-colors group-hover:text-brand-purple-soft" weight="bold" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
