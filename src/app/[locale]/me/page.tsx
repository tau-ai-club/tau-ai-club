import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CalendarPlus, ChevronLeft, ChevronRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { TIME_ZONE, type Locale } from "@/i18n/routing";
import { requireMember } from "@/lib/auth/viewer";
import { getNow, getSeason } from "@/lib/events";
import { formatTimeRange, isoAttr, loc, venueLabel } from "@/lib/event-format";
import { ICS_PATH, calendarFeedLinks } from "@/lib/ics";
import { calendarFeedKey } from "@/lib/calendar-access";
import { createClient } from "@/lib/supabase/server";
import { MyTools } from "@/components/toolbox/my-tools";
import { signPhotos } from "@/lib/members/photos";
import { getMemberProfile, getMyContact, getMyLumaEmails } from "@/lib/members/profile";
import { getMyMatches } from "@/lib/pair/data";
import { getLinkedinMembers } from "@/lib/members/linkedin";
import { daysSince, isNewLink, israelDay as israelToday } from "@/lib/members/linkedin-new";
import { LinkedinNewCard } from "@/components/members/linkedin-new-card";
import { hintClass, panelTitle, raisedPanelClass, smallBtn } from "@/components/admin/styles";
import { SeasonTimeline } from "@/components/events/season-timeline";
import { IcebreakersTeaser } from "@/components/pair/icebreakers-teaser";
import { ProfileEditor } from "@/components/members/profile-editor";
import { MyAttendance } from "@/components/members/my-attendance";
import { MembersEyebrow } from "@/components/members/members-eyebrow";
import { PixelIcon } from "@/components/home/pixel-icon";
import { cn } from "@/lib/utils";
import { BidiText } from "@/components/events/bidi-text";

export async function generateMetadata({ params }: PageProps<"/[locale]/me">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "me" });
  return { title: t("title"), robots: { index: false, follow: false } };
}

/** "2026-11-18" in Israel time, to tell which meetup is today. */
const israelDay = (d: Date | string) => new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(new Date(d));

/**
 * The member's home after logging in, in the order the user set on 18.11: hello + their own
 * details (the same editor as /profile), today's meetup, the season dial, upcoming meetups with
 * calendar downloads, then lectures, workshops and the meeting games.
 */
export default async function MePage({ params }: PageProps<"/[locale]/me">) {
  const { locale: lc } = await params;
  const locale = lc as Locale;
  setRequestLocale(locale);
  const viewer = await requireMember("/me");
  const [t, tc, te, td, season, supabase] = await Promise.all([
    getTranslations("me"),
    getTranslations("content"),
    getTranslations("event"),
    getTranslations("directory"),
    getSeason(),
    createClient(),
  ]);
  const [profile, contact, pairMatches, lumaEmails, linkedin] = supabase
    ? await Promise.all([
        getMemberProfile(supabase, viewer.member.id),
        getMyContact(supabase),
        getMyMatches(supabase),
        getMyLumaEmails(supabase),
        getLinkedinMembers(supabase, viewer.member.id),
      ])
    : [null, null, [], [], null];
  // The LinkedIn marker (DECISIONS 03.12): the people new in the last 14 days, newest first. Only
  // what the LinkedIn list already shows members (name, photo); the card itself hides the ones
  // this viewer marked or put off.
  const liToday = israelToday(getNow());
  const liNew = (linkedin ?? [])
    .filter((m) => isNewLink(m.added_on, liToday))
    .sort((a, b) => daysSince(a.added_on!, liToday) - daysSince(b.added_on!, liToday));
  // One signing call for my photo and my pAIr partners' photos.
  const photos =
    supabase && (profile || pairMatches.length || liNew.length)
      ? await signPhotos(supabase, [profile?.photo_url, ...pairMatches.flatMap((m) => m.partners.map((p) => p.photo_url)), ...liNew.map((m) => m.photo_url)])
      : new Map<string, string>();
  const photoSrc = profile?.photo_url ? (photos.get(profile.photo_url) ?? null) : null;
  const name = profile?.full_name ?? viewer.member.fullName;

  const upcoming = season.status === "ok" ? season.events.filter((e) => e.state !== "past") : [];
  const today = israelDay(season.status === "ok" ? season.now : new Date());
  const feed = calendarFeedLinks(locale, calendarFeedKey());
  const icsHref = (slug: string) => `/api/calendar/${slug}${locale === "he" ? "" : `?locale=${locale}`}`;
  const day = new Intl.DateTimeFormat(locale, { timeZone: TIME_ZONE, day: "numeric" });
  const month = new Intl.DateTimeFormat(locale, { timeZone: TIME_ZONE, month: "short" });
  const weekday = new Intl.DateTimeFormat(locale, { timeZone: TIME_ZONE, weekday: "long" });
  const Forward = locale === "he" ? ChevronLeft : ChevronRight;

  const todays = upcoming.filter((e) => israelDay(e.starts_at) === today);
  // The season dial opens on the next meetup, with its speaker and details, so the list below skips
  // that one (design review item 10). On a meetup day "today" shows it instead. The list then shows
  // the next three, and the rest fold away behind "N more" (item 9).
  const dialShown = season.status === "ok";
  const dialSlug = dialShown ? upcoming[0]?.slug : undefined;
  const later = upcoming.filter((e) => israelDay(e.starts_at) !== today && e.slug !== dialSlug);
  const SHOWN = 3;

  const eventRow = (e: (typeof upcoming)[number]) => {
    const isToday = israelDay(e.starts_at) === today;
    const title = loc(e, "title", locale) ?? e.slug;
    const venue = venueLabel(e, locale);
    const start = new Date(e.starts_at);
    return (
      <li
        key={e.slug}
        className={cn(
          "flex items-center gap-x-3 gap-y-3 rounded-md border px-3 py-3 sm:flex-wrap sm:gap-x-4 sm:px-3.5",
          isToday ? "border-border-accent bg-brand-purple/[0.08]" : "border-border bg-bg-deep/45",
        )}
      >
        <time
          dateTime={isoAttr(e.starts_at)}
          className={cn(
            "grid w-14 shrink-0 place-items-center rounded-md border py-1.5 leading-none text-fg",
            isToday ? "border-brand-purple bg-brand-purple" : "border-border bg-surface",
          )}
        >
          <span className="font-mono text-[1.375rem] font-bold">{day.format(start)}</span>
          <span className={cn("mt-1 text-[0.75rem]", isToday ? "text-fg" : "text-fg-subtle")}>{month.format(start)}</span>
        </time>
        <div className="grid min-w-0 flex-1 gap-0.5 sm:basis-48">
          <p className="flex flex-wrap items-center gap-2">
            <Link href={`/events/${e.slug}`} className="-my-2.5 inline-block py-2.5 font-semibold text-fg underline-offset-4 hover:underline">
              <BidiText text={title} />
            </Link>
            {isToday && <span className="rounded-full bg-brand-purple px-2 py-0.5 text-[0.75rem] font-semibold text-fg">{t("today")}</span>}
          </p>
          <p className="flex flex-wrap gap-x-2 text-sm text-fg-muted">
            <span>{weekday.format(start)}</span>
            <bdi dir="ltr" className="font-mono">
              {formatTimeRange(e.starts_at, e.ends_at)}
            </bdi>
            {venue && <span className="text-fg-subtle">· {venue}</span>}
          </p>
        </div>
        {/* An icon on phones (44px), the full label from sm up. */}
        <a
          href={icsHref(e.slug)}
          download
          className={cn(smallBtn, "max-sm:size-11 max-sm:p-0")}
          title={t("addToCalendar")}
          data-testid="me-event-ics"
        >
          <CalendarPlus aria-hidden />
          <span className="max-sm:sr-only">{t("addToCalendar")}</span>
          <span className="sr-only">: {title}</span>
        </a>
      </li>
    );
  };

  // The order the user set on 18.11 (docs/DECISIONS.md): 1. hello + your details, 2. today (only on
  // a meetup day), 3. the season dial, 4. upcoming meetups + calendar, 5. lectures, workshops, games.
  return (
    <div className="relative isolate">
      <div className="mx-auto grid max-w-site gap-10 px-4 pt-10 pb-20 sm:px-8 lg:pt-14" data-testid="me">
        <div className="grid gap-6">
          <header className="grid gap-2">
            <MembersEyebrow />
            <h1
              className={cn(
                "text-[clamp(2rem,7vw,3rem)] leading-[1.05] font-extrabold text-fg",
                locale === "en" ? "tracking-[-0.02em]" : "tracking-[-0.01em]",
              )}
              data-testid="me-hello"
            >
              {t.rich("hello", {
                name,
                hl: (chunks) => <span className="text-brand-purple-soft">{chunks}</span>,
              })}
            </h1>
            <p className="max-w-[60ch] text-[1.0625rem] text-fg-muted">{t("detailsBody")}</p>
          </header>
          {liNew.length > 0 && (
            <LinkedinNewCard
              viewerId={viewer.member.id}
              people={liNew.map((m) => ({ id: m.id, name: m.full_name, photo: m.photo_url ? (photos.get(m.photo_url) ?? null) : null }))}
            />
          )}
          <ProfileEditor memberId={viewer.member.id} name={name} profile={profile} contact={contact} photoSrc={photoSrc} lumaEmails={lumaEmails} />
        </div>

        {todays.length > 0 && (
          <section
            aria-labelledby="today-heading"
            className={cn(raisedPanelClass, "grid gap-4 border-brand-purple p-5 shadow-[var(--glow-featured)] sm:p-6")}
            data-testid="me-today"
          >
            <h2 id="today-heading" className={panelTitle}>
              {t("todayTitle")}
            </h2>
            <ul className="grid gap-2.5">{todays.map(eventRow)}</ul>
          </section>
        )}

        {/* The season dial (speakers around the season): members only, since it shows the schedule. */}
        {season.status === "ok" && (
          <SeasonTimeline events={season.events} now={season.now} cohortName={season.cohort ? loc(season.cohort, "name", locale) : null} embedded />
        )}

        <section aria-labelledby="upcoming-heading" className={cn(raisedPanelClass, "grid gap-4 p-5 sm:p-6")} data-testid="me-upcoming">
          <h2 id="upcoming-heading" className={cn(panelTitle, "flex items-center gap-2.5")}>
            <PixelIcon glyph="week" className="h-5 w-auto shrink-0" />
            {dialSlug ? t("laterTitle") : t("upcomingTitle")}
          </h2>
          {later.length === 0 ? (
            <p className="text-fg-subtle">{t("upcomingEmpty")}</p>
          ) : (
            <>
              <ul className="grid gap-2.5">{later.slice(0, SHOWN).map(eventRow)}</ul>
              {later.length > SHOWN && (
                <details className="group grid">
                  <summary className="btn btn-ghost h-11 w-full cursor-pointer list-none justify-center px-3.5 text-sm text-brand-purple-soft [&::-webkit-details-marker]:hidden">
                    <span className="group-open:hidden">{t.rich("moreMeetups", { count: later.length - SHOWN, n: (c) => <bdi>{c}</bdi> })}</span>
                    <span className="hidden group-open:inline">{t("fewerMeetups")}</span>
                  </summary>
                  <ul className="mt-2.5 grid gap-2.5">{later.slice(SHOWN).map(eventRow)}</ul>
                </details>
              )}
            </>
          )}
          <div className="grid gap-2 border-t border-border pt-4">
            <h3 className="font-semibold text-fg">{t("seasonFeedTitle")}</h3>
            <p className="max-w-[60ch] text-sm text-fg-muted">{t("seasonFeedBody")}</p>
            <div className="flex flex-wrap gap-2">
              <a href={feed.google} target="_blank" rel="noopener noreferrer" className="btn btn-primary h-10 px-3.5 text-sm">
                <CalendarPlus aria-hidden />
                {t("seasonFeedGoogle")}
                <span className="sr-only"> {te("opensInNewTab")}</span>
              </a>
              <a href={ICS_PATH[locale]} download className={smallBtn} data-testid="me-season-ics">
                {t("seasonFeedDownload")}
              </a>
            </div>
            <p className={hintClass}>{t("icsHint")}</p>
          </div>
        </section>

        {/* My attendance (Luma check-ins), moved here from the old /profile page (user, 18.11). */}
        {supabase && <MyAttendance supabase={supabase} memberId={viewer.member.id} />}

        {/* "הכלים שלי": what the member saved in the Toolbox and what they added (DECISIONS 04.12). */}
        {supabase && <MyTools supabase={supabase} memberId={viewer.member.id} />}

        <section aria-labelledby="sections-heading" className="grid gap-3">
          <h2 id="sections-heading" className={panelTitle}>
            {t("sectionsTitle")}
          </h2>
          <ul className="grid gap-3 md:grid-cols-3">
            {(
              [
                ["/learn#lectures", tc("navLectures"), t("lecturesHint"), "lecture"],
                ["/learn#workshops", tc("navWorkshops"), t("workshopsHint"), "build"],
                ["/members", td("nav"), t("membersHint"), "people"],
              ] as const
            ).map(([href, label, hint, glyph]) => (
              <li key={href}>
                <Link
                  href={href}
                  className={cn(
                    raisedPanelClass,
                    "group flex h-full items-center gap-4 p-4 transition-colors duration-150 hover:border-border-accent hover:bg-surface-hover",
                  )}
                >
                  {/* The home page's pixel glyphs (DECISIONS 25.11), on the dark tile. */}
                  <span className="grid size-12 shrink-0 place-items-center rounded-md border border-border bg-bg-deep" data-testid="me-tile-icon" data-glyph={glyph}>
                    <PixelIcon glyph={glyph} className="h-7 w-auto" />
                  </span>
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <span className="font-semibold text-fg">{label}</span>
                    <span className="text-sm text-fg-subtle">{hint}</span>
                  </span>
                  <Forward aria-hidden className="size-5 shrink-0 text-fg-subtle transition-colors group-hover:text-brand-purple-soft" />
                </Link>
              </li>
            ))}
          </ul>
          {/* The meeting games (pAIr). The design the user chose on 18.11: the big card with the two
              seats (docs/DECISIONS.md). It says "coming soon" until an admin publishes a pairing. */}
          <IcebreakersTeaser
            locale={locale}
            embedded
            matches={pairMatches}
            me={{ name, photoSrc, bio_he: profile?.bio_he, bio_en: profile?.bio_en, faculty: profile?.faculty, program: profile?.program }}
            photos={photos}
          />
        </section>
      </div>
    </div>
  );
}

