import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/components/pair/site-nav";
import { type Locale, loc, cn, panelClass, hintClass } from "@/components/pair/site-ui";
import { requireAdmin, createClient, signPhotos } from "@/lib/pair/site";
import { getPairAdminData, UUID, type PairEvent } from "@/lib/pair/data";
import { canShow, showSlides } from "@/lib/pair/show";
import { PairShow } from "@/components/pair/pair-show";

export async function generateMetadata({ params }: PageProps<"/[locale]/admin/pair/[eventId]/show">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "pair" });
  return { title: t("showTitle"), robots: { index: false, follow: false } };
}

/**
 * The projection screen (Yair 10.12): a published round's conversations, one per slide, for the
 * projector at the end of the pairing. Admins only; reached from the meetup's page.
 */
export default async function AdminPairShowPage({ params }: PageProps<"/[locale]/admin/pair/[eventId]/show">) {
  const { locale: l, eventId } = await params;
  const locale = l as Locale;
  setRequestLocale(locale);
  await requireAdmin(`/admin/pair/${eventId}/show`, "pair");
  if (!UUID.test(eventId)) notFound();
  const [t, tp] = await Promise.all([getTranslations("pair"), getTranslations("profile")]);
  const supabase = await createClient();
  if (!supabase) notFound();

  const [{ data: ev }, data] = await Promise.all([
    supabase.from("events").select("id, slug, title_he, title_en, starts_at, ends_at").eq("id", eventId).maybeSingle(),
    getPairAdminData(supabase),
  ]);
  const event = ev as PairEvent | null;
  if (!event) notFound();
  const round = data.rounds.find((r) => r.event.id === eventId) ?? null;
  const backHref = `/admin/pair/${eventId}`;

  if (!canShow(round)) {
    return (
      <section className={cn(panelClass, "grid gap-3 p-5 sm:p-6")} data-testid="pair-show-unavailable">
        <p className="text-fg">{t("showUnavailable")}</p>
        <Link href={backHref} className={cn(hintClass, "w-fit underline underline-offset-4 hover:text-fg")}>
          {t("showBack")}
        </Link>
      </section>
    );
  }

  const photos = await signPhotos(supabase, [...data.persons.values()].map((p) => p.photo_url));
  const slides = showSlides(
    round.groups,
    (id) => data.persons.get(id) ?? null,
    (url) => (url ? (photos.get(url) ?? null) : null),
    (n) => tp("yearN", { n }),
  );

  return (
    <PairShow
      title={loc(event, "title", locale) ?? event.slug}
      slides={slides}
      dir={locale === "he" ? "rtl" : "ltr"}
      backHref={backHref}
      logoSrc="/brand/logo-mark.png"
      labels={{
        pause: t("showPause"),
        play: t("showPlay"),
        prev: t("showPrev"),
        next: t("showNext"),
        fullscreen: t("showFullscreen"),
        exitFullscreen: t("showExitFullscreen"),
        close: t("showClose"),
        slide: t.raw("showSlide") as string,
      }}
    />
  );
}
