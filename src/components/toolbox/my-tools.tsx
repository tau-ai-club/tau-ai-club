import type { SupabaseClient } from "@supabase/supabase-js";
import { getTranslations } from "next-intl/server";
import { Bookmark } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { panelTitle, raisedPanelClass } from "@/components/admin/styles";
import { KindChip } from "@/components/toolbox/tool-card";
import type { ToolKind } from "@/lib/toolbox/types";
import { cn } from "@/lib/utils";

type Item = { slug: string; title: string; kind: ToolKind; status: string };

/**
 * "הכלים שלי" in the personal area (DECISIONS 04.12): the items the member saved, and the ones they
 * added. Read with the member's own session, so RLS gives only their saves and the items they may see.
 */
export async function MyTools({ supabase, memberId }: { supabase: SupabaseClient; memberId: string }) {
  const t = await getTranslations("toolbox");
  const [saves, added] = await Promise.all([
    supabase.from("tool_saves").select("created_at, tool:tools!inner(slug, title, kind, status)").order("created_at", { ascending: false }).limit(50),
    supabase.from("tools").select("slug, title, kind, status").eq("added_by", memberId).order("created_at", { ascending: false }).limit(50),
  ]);
  const saved = ((saves.data ?? []) as unknown as { tool: Item }[]).map((r) => r.tool).filter((x) => x.status === "published");
  const mine = (added.data ?? []) as Item[];

  const list = (items: Item[], testId: string) => (
    <ul className="grid gap-2 sm:grid-cols-2" data-testid={testId}>
      {items.map((x) => (
        <li key={x.slug}>
          <Link
            href={`/toolbox/${x.slug}`}
            className="flex min-h-12 items-center justify-between gap-3 rounded-md border border-border px-3 py-2 transition-colors hover:border-border-accent hover:bg-surface-hover"
          >
            <span className="min-w-0 truncate font-medium text-fg" dir="auto">
              {x.title}
            </span>
            <KindChip kind={x.kind} />
          </Link>
        </li>
      ))}
    </ul>
  );

  return (
    <section aria-labelledby="my-tools-heading" className={cn(raisedPanelClass, "grid gap-4 p-5 sm:p-6")} data-testid="my-tools">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="my-tools-heading" className={cn(panelTitle, "inline-flex items-center gap-2")}>
          <Bookmark aria-hidden className="size-5 text-brand-purple-soft" />
          {t("mineTitle")}
        </h2>
        <Link href="/toolbox" className="text-sm font-medium text-brand-purple-soft underline-offset-4 hover:underline">
          {t("mineAll")}
        </Link>
      </div>
      {saved.length === 0 ? <p className="text-fg-muted">{t("mineEmpty")}</p> : list(saved, "my-tools-saved")}
      {mine.length > 0 && (
        <div className="grid gap-2 border-t border-border pt-4">
          <h3 className="text-sm font-semibold text-fg-muted">{t("mineAddedTitle")}</h3>
          {list(mine, "my-tools-added")}
        </div>
      )}
    </section>
  );
}
