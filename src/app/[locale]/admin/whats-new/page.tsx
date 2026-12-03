import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { requireAdmin } from "@/lib/auth/viewer";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { AdminHeader } from "@/components/admin/admin-header";
import { ActionForm } from "@/components/admin/action-form";
import { UpdateForm } from "@/components/admin/whats-new/update-form";
import { dangerBtn, panelClass, panelTitle } from "@/components/admin/styles";
import { updateDate } from "@/components/whats-new/update-tile";
import { loc } from "@/lib/event-format";
import { deleteUpdate, saveUpdate } from "./actions";

export async function generateMetadata({ params }: PageProps<"/[locale]/admin/whats-new">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "whatsNew" });
  return { title: t("adminTitle"), robots: { index: false, follow: false } };
}

type Row = {
  id: string;
  title_he: string;
  title_en: string | null;
  line_he: string;
  line_en: string | null;
  button_he: string;
  button_en: string | null;
  link: string;
  published_at: string | null;
};

/** Write and manage "what's new" (DECISIONS 03.12): founders and the owner. Seen counts are numbers only. */
export default async function AdminWhatsNewPage({ params }: PageProps<"/[locale]/admin/whats-new">) {
  const { locale: l } = await params;
  const locale = l as Locale;
  setRequestLocale(locale);
  await requireAdmin("/admin/whats-new", "full");
  const t = await getTranslations("whatsNew");
  const ta = await getTranslations("admin");
  const supabase = await createClient();
  const [list, stats] = supabase
    ? await Promise.all([
        supabase.from("site_updates").select("*").order("created_at", { ascending: false }),
        supabase.rpc("admin_update_stats"),
      ])
    : [null, null];
  const rows = (list?.data ?? []) as Row[];
  const seen = new Map(((stats?.data ?? []) as { update_id: string; seen: number; total: number }[]).map((s) => [s.update_id, s]));
  const drafts = rows.filter((r) => !r.published_at);
  const published = rows.filter((r) => r.published_at).sort((a, b) => b.published_at!.localeCompare(a.published_at!));

  const item = (r: Row) => {
    const s = seen.get(r.id);
    return (
      <li key={r.id} className="grid gap-3 p-4" data-testid="admin-update" data-state={r.published_at ? "published" : "draft"}>
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h3 className="font-bold text-fg">{loc(r, "title", locale)}</h3>
          <p className="text-sm text-fg-subtle">
            {r.published_at ? (
              <>
                {t("publishedOn")} <bdi>{updateDate(r.published_at, locale)}</bdi>
                {s && (
                  <>
                    {" · "}
                    {t("seenOf", { seen: s.seen, total: s.total })}
                    {" · "}
                    {s.seen < s.total ? t("stillShows") : t("allSeen")}
                  </>
                )}
              </>
            ) : (
              t("draftTag")
            )}
          </p>
        </div>
        <details className="group">
          <summary className="btn btn-ghost h-10 w-fit cursor-pointer px-4 text-sm">{t("edit")}</summary>
          <div className="grid gap-4 pt-4">
            <UpdateForm action={saveUpdate} initial={{ ...r, published: !!r.published_at }} />
            <ActionForm action={deleteUpdate} confirmText={t("deleteConfirm")}>
              <input type="hidden" name="id" value={r.id} />
              <button type="submit" className={dangerBtn}>
                {t("delete")}
              </button>
            </ActionForm>
          </div>
        </details>
      </li>
    );
  };

  return (
    <div className="grid gap-8">
      <AdminHeader title={t("adminTitle")} body={t("adminBody")} alert={list?.error ? ta("errorGeneric") : null} />
      <section aria-labelledby="new-update" className={cn(panelClass, "grid gap-4 p-4 sm:p-5")}>
        <h2 id="new-update" className={panelTitle}>
          {t("newEntry")}
        </h2>
        <UpdateForm action={saveUpdate} resetOnSuccess />
      </section>
      {drafts.length > 0 && (
        <section aria-labelledby="drafts" className="grid gap-3">
          <h2 id="drafts" className={panelTitle}>
            {t("drafts")}
          </h2>
          <ul className={cn(panelClass, "divide-y divide-border overflow-hidden")}>{drafts.map(item)}</ul>
        </section>
      )}
      <section aria-labelledby="published" className="grid gap-3">
        <h2 id="published" className={panelTitle}>
          {t("publishedTitle")}
        </h2>
        {published.length === 0 ? (
          <p className="text-fg-muted">{t("noneYet")}</p>
        ) : (
          <ul className={cn(panelClass, "divide-y divide-border overflow-hidden")} data-testid="admin-updates">
            {published.map(item)}
          </ul>
        )}
      </section>
    </div>
  );
}
