import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { requireAdmin } from "@/lib/auth/viewer";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { AdminHeader } from "@/components/admin/admin-header";
import { ActionForm } from "@/components/admin/action-form";
import { dangerBtn, panelClass, panelTitle, smallBtn } from "@/components/admin/styles";
import { updateDate } from "@/components/whats-new/update-tile";
import { resolveToolReports, setToolStatus } from "./actions";

export async function generateMetadata({ params }: PageProps<"/[locale]/admin/toolbox">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "toolbox" });
  return { title: t("adminTitle"), robots: { index: false, follow: false } };
}

type Row = { id: string; slug: string; title: string; kind: string; status: "published" | "hidden"; added_by_name: string; created_at: string; vote_count: number };
type Report = { id: string; tool_id: string; kind: string; reason: string | null; created_at: string };

/**
 * Toolbox admin (DECISIONS 04.12), for the 'tools' job (founders and the site owner hold it too):
 * the items with open reports first, then every item. Hide or restore an item, edit it, close its
 * reports. Reasons are members' words, shown as plain text.
 */
export default async function AdminToolboxPage({ params }: PageProps<"/[locale]/admin/toolbox">) {
  const { locale: l } = await params;
  const locale = l as Locale;
  setRequestLocale(locale);
  await requireAdmin("/admin/toolbox", "tools");
  const t = await getTranslations("toolbox");
  const ta = await getTranslations("admin");
  const supabase = await createClient();
  const [rows, reps] = supabase
    ? await Promise.all([
        supabase.from("tools").select("id, slug, title, kind, status, added_by_name, created_at, vote_count").order("created_at", { ascending: false }).limit(500),
        supabase.from("tool_reports").select("id, tool_id, kind, reason, created_at").is("handled_at", null).order("created_at", { ascending: false }),
      ])
    : [{ data: null, error: null }, { data: null, error: null }];
  const tools = (rows.data ?? []) as Row[];
  const reports = (reps.data ?? []) as Report[];
  const byTool = new Map<string, Report[]>();
  for (const r of reports) byTool.set(r.tool_id, [...(byTool.get(r.tool_id) ?? []), r]);
  const reported = tools.filter((x) => byTool.has(x.id));

  const itemActions = (x: Row) => (
    <div className="flex flex-wrap items-center gap-2">
      <Link href={`/toolbox/${x.slug}`} className={smallBtn} data-testid="admin-tool-view">
        {t("adminView")}
      </Link>
      <Link href={`/toolbox/${x.slug}/edit`} className={smallBtn}>
        {t("edit")}
      </Link>
      <ActionForm action={setToolStatus} confirmText={x.status === "published" ? t("adminHideConfirm") : undefined}>
        <input type="hidden" name="id" value={x.id} />
        <input type="hidden" name="status" value={x.status === "published" ? "hidden" : "published"} />
        <button type="submit" className={x.status === "published" ? dangerBtn : smallBtn} data-testid={x.status === "published" ? "admin-tool-hide" : "admin-tool-show"}>
          {x.status === "published" ? t("adminHide") : t("adminShow")}
        </button>
      </ActionForm>
    </div>
  );

  return (
    <div className="grid gap-8" data-testid="admin-toolbox">
      <AdminHeader title={t("adminTitle")} body={t("adminLead")} alert={rows.error || reps.error ? ta("errorGeneric") : null} />

      <section aria-labelledby="tb-reports" className={cn(panelClass, "grid gap-4 p-4 sm:p-5")}>
        <h2 id="tb-reports" className={panelTitle}>
          {t("adminReports")}
        </h2>
        {reported.length === 0 ? (
          <p className="text-fg-muted" data-testid="admin-no-reports">
            {t("adminNoReports")}
          </p>
        ) : (
          <ul className="grid gap-4" data-testid="admin-reports">
            {reported.map((x) => (
              <li key={x.id} className="grid gap-3 rounded-md border border-border p-3" data-testid="admin-report-item">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-fg" dir="auto">
                    {x.title}
                  </span>
                  <span className="text-sm text-fg-subtle">{t("adminReportsCount", { n: byTool.get(x.id)?.length ?? 0 })}</span>
                </div>
                <ul className="grid gap-1.5 text-sm text-fg-muted">
                  {byTool.get(x.id)?.map((r) => (
                    <li key={r.id} dir="auto" className="rounded border border-border px-2.5 py-1.5">
                      <strong className="text-fg">{t(`reportKinds.${r.kind as "spam"}`)}</strong>
                      {r.reason ? <> · {r.reason}</> : null}
                    </li>
                  ))}
                </ul>
                <div className="flex flex-wrap items-center gap-2">
                  {itemActions(x)}
                  <ActionForm action={resolveToolReports}>
                    <input type="hidden" name="id" value={x.id} />
                    <button type="submit" className={smallBtn} data-testid="admin-tool-resolve">
                      {t("adminResolve")}
                    </button>
                  </ActionForm>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="tb-all" className={cn(panelClass, "grid gap-4 p-4 sm:p-5")}>
        <h2 id="tb-all" className={panelTitle}>
          {t("adminAllItems")} <span className="text-sm font-normal text-fg-subtle">({tools.length})</span>
        </h2>
        {tools.length === 0 ? (
          <p className="text-fg-muted">{t("adminEmpty")}</p>
        ) : (
          <ul className="grid gap-3" data-testid="admin-tools">
            {tools.map((x) => (
              <li key={x.id} className="grid gap-2 rounded-md border border-border p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center" data-testid="admin-tool">
                <div className="grid min-w-0 gap-1">
                  <span className="truncate font-semibold text-fg" dir="auto">
                    {x.title}
                  </span>
                  <span className="text-sm text-fg-subtle">
                    {t(`kinds.${x.kind as "skill"}`)} · <span dir="auto">{x.added_by_name}</span> · <bdi>{updateDate(x.created_at, locale)}</bdi> · {t("useful")} <bdi>{x.vote_count}</bdi>
                    {x.status === "hidden" && <strong className="ms-2 rounded bg-destructive/20 px-1.5 py-0.5 text-xs text-fg">{t("adminHidden")}</strong>}
                  </span>
                </div>
                {itemActions(x)}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
