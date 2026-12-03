import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { routing, type Locale } from "@/i18n/routing";
import { getSeason } from "@/lib/events";
import { getPublicSections } from "@/lib/content/data";
import { contentKindOf, hasBody } from "@/lib/content/sections";
import { alternatesFor, shareMetadata } from "@/lib/seo";
import { ContentIntro, Eyebrow, MembersOnlyMark, MembersSoon } from "@/components/content/content-bits";
import { LectureCard, WorkshopCard } from "@/components/content/lesson-cards";
import { LESSON_TAB_SCRIPT, LessonTabs } from "@/components/content/lesson-tabs";
import { PixelIcon } from "@/components/home/pixel-icon";
import { authEnabled } from "@/lib/supabase/config";
import { requireMember } from "@/lib/auth/viewer";
import { createClient } from "@/lib/supabase/server";
import { getMeetingPhotos } from "@/lib/photos/meetings";
import { PhotosTab } from "@/components/photos/photos-tab";
import { updateDate } from "@/components/whats-new/update-tile";

export const revalidate = 300;

export async function generateMetadata({ params }: PageProps<"/[locale]/learn">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const [t, tm] = await Promise.all([getTranslations({ locale, namespace: "content" }), getTranslations({ locale, namespace: "meta" })]);
  // Members area on: members only, so not indexed or shared.
  if (authEnabled()) return { title: t("lessonsTitle"), robots: { index: false, follow: false } };
  return {
    title: t("lessonsTitle"),
    description: t("lessonsBody"),
    alternates: alternatesFor(locale, "/learn"),
    ...shareMetadata({ locale, path: "/learn", title: `${t("lessonsTitle")} · ${tm("siteName")}`, description: t("lessonsBody"), siteName: tm("siteName"), imageAlt: tm("ogAlt") }),
  };
}

/**
 * "שיעורים / Lessons" (DECISIONS 24.11): lectures and the Claude Code workshops. Two tabs at the
 * top, "הרצאות | סדנאות" (and, for members, "תמונות": the meeting photos, 03.12), one showing at a time on every screen (DECISIONS 25.11); linkable as
 * #lectures / #workshops. The cards are the ones the old /lectures and /workshops lists had;
 * those URLs land on the matching tab.
 * Members only once the members area is on. While it's off: a public (cached) preview.
 */
export default async function LessonsPage({ params }: PageProps<"/[locale]/learn">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const l = locale as Locale;
  const authOn = authEnabled();
  if (authOn) await requireMember("/learn");
  const [t, te, season, sections] = await Promise.all([getTranslations("content"), getTranslations("event"), getSeason(), getPublicSections()]);

  const events = season.status === "ok" ? season.events : [];
  const lectureList = events.filter((e) => contentKindOf(e.kind) === "lecture");
  // Lectures: past ones (with their write-ups) first, most recent on top; then what's coming.
  const lectures = [...lectureList.filter((e) => e.state === "past").reverse(), ...lectureList.filter((e) => e.state !== "past")];
  const workshops = events.filter((e) => e.kind === "workshop");

  // "Prep list ready" on a workshop card: members only, so only read with the members area on
  // (reading cookies would make the public preview dynamic).
  const prepReady = new Set<string>();
  const supabase = authOn ? await createClient() : null;
  if (supabase && workshops.length) {
    const { data } = await supabase
      .from("event_content")
      .select("body_he, body_en, event:events!inner(slug)")
      .eq("section", "prep")
      .eq("status", "published")
      .in("event_id", workshops.map((w) => w.id));
    for (const row of (data ?? []) as unknown as { body_he: string; body_en: string | null; event: { slug: string } }[]) {
      if (hasBody(row)) prepReady.add(row.event.slug);
    }
  }

  // The photos tab (DECISIONS 03.12, placement A): members only, so only with the members area on.
  const meetings = (await getMeetingPhotos(supabase, l)).map((m) => ({
    id: m.id,
    slug: m.slug,
    n: m.n,
    date: updateDate(m.starts_at, l),
    title: m.title,
    photos: m.photos,
    drive: m.drive,
  }));

  const columnTitle = "sr-only lg:not-sr-only lg:flex lg:items-center lg:gap-2 lg:text-2xl lg:font-bold lg:text-fg";
  const tags = { past: te("past"), upcoming: t("upcoming"), next: te("next"), happeningNow: te("happeningNow") };

  return (
    // The personal area's look (user, 19.11): its backdrop and purple raised cards.
    <div className="relative isolate">
      <div className="mx-auto grid max-w-site gap-10 px-4 pt-10 pb-20 sm:px-8 lg:pt-14" data-testid="lessons-page">
        <ContentIntro eyebrow={<Eyebrow he="מחזור 02" en="Cohort 02" />} title={t("lessonsTitle")} body={t("lessonsBody")} />
        {/* Before the tabs paint: the tab from the URL hash (#workshops), so there's no flash. */}
        <script dangerouslySetInnerHTML={{ __html: LESSON_TAB_SCRIPT }} />
        <LessonTabs
          labels={{ list: t("lessonsTabs"), lectures: t("tabLectures"), workshops: t("tabWorkshops"), photos: t("tabPhotos") }}
          photos={supabase ? <PhotosTab meetings={meetings} /> : undefined}
          lectures={
            <>
              {/* A column title from lg up (the two lists side by side); below lg the tab names it. */}
              <h2 id="lessons-lectures" className={columnTitle}>
                <PixelIcon glyph="lecture" className="h-5 w-auto shrink-0" />
                {t("lessonsLectures")}
              </h2>
              {lectures.length === 0 ? (
                <p className="text-fg-subtle">{t("lecturesEmpty")}</p>
              ) : (
                <ul className="grid gap-4">
                  {lectures.map((e) => (
                    <li key={e.slug} className="grid">
                      <LectureCard
                        event={e}
                        locale={l}
                        blurb={sections[e.slug]?.blurb}
                        labels={{ ...tags, summaryComing: t("summaryComing"), readLecture: t("readLecture") }}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </>
          }
          workshops={
            <>
              {/* A column title from lg up (the two lists side by side); below lg the tab names it. */}
              <h2 id="lessons-workshops" className={columnTitle}>
                <PixelIcon glyph="build" className="h-5 w-auto shrink-0" />
                {t("lessonsWorkshops")}
              </h2>
              {workshops.length === 0 ? (
                <p className="text-fg-subtle">{t("workshopsEmpty")}</p>
              ) : (
                <ol className="grid gap-4">
                  {workshops.map((w, i) => (
                    <li key={w.slug} className="grid">
                      <WorkshopCard
                        event={w}
                        locale={l}
                        numberLabel={t("workshopNo", { n: w.series_no ?? i + 1, total: workshops.length })}
                        prepReady={prepReady.has(w.slug)}
                        labels={{ ...tags, prepReady: t("prepReady"), open: t("openWorkshop") }}
                      />
                    </li>
                  ))}
                </ol>
              )}
              {!authOn && <MembersSoon title={t("soonTitle")} body={t("soonBodyWorkshop")} />}
              <MembersOnlyMark label={t("membersOnlyBadge")} />
            </>
          }
        />
      </div>
    </div>
  );
}
