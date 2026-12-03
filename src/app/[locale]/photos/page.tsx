import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { requireMember } from "@/lib/auth/viewer";
import { MembersViews } from "@/components/members/members-views";
import { getNow } from "@/lib/events";
import { loc } from "@/lib/event-format";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { MeetingCollage } from "@/components/photos/meeting-collage";
import { updateDate } from "@/components/whats-new/update-tile";

export async function generateMetadata({ params }: PageProps<"/[locale]/photos">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "photos" });
  return { title: t("title"), robots: { index: false, follow: false } };
}

type EventRow = { id: string; slug: string; title_he: string; title_en: string; starts_at: string };

/**
 * Meeting photos, members only (DECISIONS 03.12, look A+B): a row of meeting chips, then the stepped
 * collage of the chosen meeting with the number square and the Drive square. No photo count anywhere.
 * A meeting's number is its place among the season's published meetings, in date order. The photos
 * and the Drive link come from RLS-limited reads (published meetings only); the site never reads Drive.
 */
export default async function PhotosPage({ params, searchParams }: PageProps<"/[locale]/photos">) {
  const { locale: l } = await params;
  const locale = l as Locale;
  setRequestLocale(locale);
  const viewer = await requireMember("/photos");
  const { m: wanted } = await searchParams;
  const t = await getTranslations("photos");
  const supabase = await createClient();
  const [ev, ph, al] = supabase
    ? await Promise.all([
        supabase.from("events").select("id, slug, title_he, title_en, starts_at").eq("status", "published").order("starts_at", { ascending: true }),
        supabase.from("meeting_photos").select("id, event_id, sort").order("sort"),
        supabase.from("meeting_albums").select("event_id, drive_url"),
      ])
    : [null, null, null];
  const now = getNow().getTime();
  const all = (ev?.data ?? []) as EventRow[];
  const numbered = all.map((e, i) => ({ ...e, n: i + 1 })).filter((e) => new Date(e.starts_at).getTime() <= now);
  const byEvent = new Map<string, { id: string }[]>();
  for (const p of (ph?.data ?? []) as { id: string; event_id: string }[]) byEvent.set(p.event_id, [...(byEvent.get(p.event_id) ?? []), { id: p.id }]);
  const drive = new Map(((al?.data ?? []) as { event_id: string; drive_url: string }[]).map((a) => [a.event_id, a.drive_url]));
  const chips = [...numbered].reverse();
  const current = chips.find((e) => e.slug === wanted) ?? chips.find((e) => byEvent.has(e.id)) ?? chips[0] ?? null;
  const photos = current ? (byEvent.get(current.id) ?? []) : [];
  const link = current ? (drive.get(current.id) ?? null) : null;
  const title = current ? (loc(current, "title", locale) ?? current.slug) : "";
  const date = current ? updateDate(current.starts_at, locale) : "";

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-2 px-4 py-10 sm:px-6">
      <header className="grid gap-2">
        <p className="eyebrow-he text-brand-purple-soft">{t("eyebrow")}</p>
        <h1 className="text-[clamp(2rem,5.5vw,3.25rem)] leading-[1.05] font-bold text-fg">{t("title")}</h1>
        <MembersViews current="photos" viewerId={viewer.member.id} />
        <p className="max-w-[60ch] text-fg-muted">{t("lead")}</p>
      </header>
      {chips.length === 0 ? (
        <p className="mt-6 text-fg-muted" data-testid="photos-none">
          {t("none")}
        </p>
      ) : (
        <>
          <nav aria-label={t("pickMeeting")} className="mt-5 flex gap-2 overflow-x-auto pb-2" data-testid="photos-chips">
            {chips.map((e) => (
              <Link
                key={e.id}
                href={{ pathname: "/photos", query: { m: e.slug } }}
                aria-current={current?.id === e.id ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 flex-none items-center gap-2 rounded-full border px-4 text-[0.9375rem] whitespace-nowrap transition-colors",
                  current?.id === e.id ? "border-brand-purple bg-brand-purple text-white" : "border-border-strong text-fg-muted hover:text-fg",
                )}
                data-testid="photos-chip"
              >
                <b className={cn("font-mono font-medium", current?.id === e.id ? "text-white" : "text-brand-purple-soft")}>{e.n}</b>
                <bdi>{updateDate(e.starts_at, locale)}</bdi>
              </Link>
            ))}
          </nav>
          {current && photos.length > 0 && <MeetingCollage key={current.id} photos={photos} number={current.n} date={date} title={title} drive={link} />}
          {current && photos.length === 0 && (
            <section className="mt-6 grid max-w-xl justify-items-start gap-3 rounded-xl border border-dashed border-border-strong bg-surface p-6" data-testid="photos-empty">
              <h2 className="text-xl font-bold text-fg">{t("emptyTitle", { n: current.n })}</h2>
              <p className="max-w-[50ch] text-fg-muted">{t("emptyBody")}</p>
              {link && (
                <a href={link} target="_blank" rel="noopener noreferrer" className="btn btn-ghost h-11 px-5 text-sm" data-testid="album-link">
                  {t("driveFolder")}
                  <span className="sr-only"> {t("newTab")}</span>
                </a>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
