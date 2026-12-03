import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { requireMember } from "@/lib/auth/viewer";
import { createClient } from "@/lib/supabase/server";
import type { SiteUpdate } from "@/lib/whats-new/rules";
import { UpdateTile } from "@/components/whats-new/update-tile";
import { MarkUpdatesSeen } from "@/components/whats-new/mark-seen";

export async function generateMetadata({ params }: PageProps<"/[locale]/whats-new">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "whatsNew" });
  return { title: t("archiveTitle"), robots: { index: false, follow: false } };
}

/**
 * Every big update, newest first (DECISIONS 03.12), for members only. Entries this member hasn't
 * seen have a purple border; seen ones are quiet. Opening the page counts as seeing them all, but
 * only after this render, so the borders still show on the first visit.
 */
export default async function WhatsNewPage({ params }: PageProps<"/[locale]/whats-new">) {
  const { locale: l } = await params;
  const locale = l as Locale;
  setRequestLocale(locale);
  await requireMember("/whats-new");
  const t = await getTranslations("whatsNew");
  const supabase = await createClient();
  const [all, unseen] = supabase
    ? await Promise.all([
        supabase.from("site_updates").select("*").not("published_at", "is", null).order("published_at", { ascending: false }),
        supabase.rpc("my_unseen_updates"),
      ])
    : [null, null];
  const rows = (all?.data ?? []) as SiteUpdate[];
  const fresh = new Set(((unseen?.data ?? []) as { id: string }[]).map((u) => u.id));
  return (
    <div className="relative isolate">
      <div className="mx-auto grid max-w-site gap-6 px-4 pt-10 pb-20 sm:px-8 lg:pt-14" data-testid="whats-new">
      <div className="grid max-w-3xl gap-6">
      <header className="grid gap-2">
        <h1 className="text-[clamp(1.625rem,5vw,2.125rem)] leading-[1.15] font-extrabold text-balance">{t("archiveTitle")}</h1>
        <p className="max-w-[65ch] text-fg-muted">{t("archiveBody")}</p>
      </header>
      {all?.error && <p role="alert" className="text-destructive">{t("error")}</p>}
      {rows.length === 0 ? (
        <p className="text-fg-muted" data-testid="whats-new-empty">
          {t("archiveEmpty")}
        </p>
      ) : (
        <ul className="grid gap-3" data-testid="whats-new-archive">
          {rows.map((u) => (
            <UpdateTile key={u.id} update={u} locale={locale} quiet={!fresh.has(u.id)} />
          ))}
        </ul>
      )}
      <MarkUpdatesSeen />
      </div>
      </div>
    </div>
  );
}
