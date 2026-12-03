"use client";

import { useLocale, useTranslations } from "next-intl";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { MemberAvatar } from "@/components/members/member-avatar";
import { stillNew, useLinkedinMarks } from "@/components/members/linkedin-marks";

export type NewLinkedinPerson = { id: string; name: string; photo: string | null };

const SHOWN = 3;

/**
 * The personal area's card (DECISIONS 03.12, extra-update-marker): "3 members added LinkedIn in the
 * last 14 days", their faces and names, "connect" (to the list) and "not now". It shows only the
 * new people this viewer hasn't marked done or put off; it goes away when there are none. "Not now"
 * is kept in this browser (linkedin-marks), and a person who becomes new later brings it back.
 * The people are the same members the LinkedIn list shows (members only, server-rendered page).
 */
export function LinkedinNewCard({ viewerId, people }: { viewerId: string; people: NewLinkedinPerson[] }) {
  const t = useTranslations("me");
  const locale = useLocale();
  const marks = useLinkedinMarks(viewerId);
  if (!marks.ready) return null;
  const left = new Set(stillNew(people.map((p) => p.id), marks));
  const shown = people.filter((p) => left.has(p.id));
  if (shown.length === 0) return null;
  const n = shown.length;
  const names = shown.slice(0, SHOWN).map((p) => p.name);
  const list = new Intl.ListFormat(locale, { type: "conjunction" }).format(n > SHOWN ? [...names, t("linkedinCardMore", { n: n - SHOWN })] : names);
  const Forward = locale === "he" ? ArrowLeft : ArrowRight;

  return (
    <section
      aria-labelledby="linkedin-card-heading"
      className="grid gap-4 rounded-xl border border-brand-purple/60 bg-brand-purple/[0.08] p-5 shadow-[var(--glow-featured)] sm:p-6"
      data-testid="me-linkedin-new"
    >
      <div className="flex items-center gap-3">
        <ul aria-hidden className="flex -space-x-2.5 rtl:space-x-reverse">
          {shown.slice(0, SHOWN).map((p) => (
            <li key={p.id} className="rounded-full ring-2 ring-bg-raised">
              <MemberAvatar name={p.name} src={p.photo} size={36} />
            </li>
          ))}
        </ul>
        <span className="rounded-full bg-brand-purple px-2.5 py-0.5 text-xs font-semibold text-fg">{t("linkedinCardTag")}</span>
      </div>
      <div className="grid gap-1.5">
        <h2 id="linkedin-card-heading" className="text-lg font-bold text-fg">
          {t("linkedinCardTitle", { n })}
        </h2>
        <p className="max-w-[60ch] text-fg-muted">
          <bdi>{list}</bdi>. {t("linkedinCardBody", { n })}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        <Link href="/members/linkedin" className="btn btn-primary h-11 px-5" data-testid="me-linkedin-connect">
          {t("linkedinCardConnect")}
          <Forward aria-hidden className="size-4" />
        </Link>
        <button type="button" className="btn btn-ghost h-11 px-5" onClick={() => marks.notNow(shown.map((p) => p.id))} data-testid="me-linkedin-later">
          {t("linkedinCardLater")}
        </button>
      </div>
      <p className="text-sm text-fg-subtle">{t("linkedinCardNote")}</p>
    </section>
  );
}
