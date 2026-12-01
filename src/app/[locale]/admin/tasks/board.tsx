import "server-only";
import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { getAdminAccess } from "@/lib/auth/viewer";
import { createClient } from "@/lib/supabase/server";
import { getActivity, getMemberChoices, getTasks, lastKinds, toBoardRow, toChoiceRow, toHistoryRow } from "@/lib/founders";
import { FoundersPanel, TaskBoard } from "@/components/founders";
import { addFounder, moveTask, removeFounder } from "./actions";
import { loadFoundersContext } from "./load";

/** Where tasks live in the management area: a task is `${TASKS_PATH}/${id}`, a new one `${TASKS_PATH}/new`. */
export const TASKS_PATH = "/admin/tasks";

/**
 * The founders' board (DECISIONS 30.11, look A). It is the management area's home today and its
 * Tasks page (DECISIONS 01.12). The page has already checked the viewer may see it (access.board: a
 * founder, or the site owner read-only); RLS returns nothing to anyone else anyway. The look is the
 * designer's (components/founders); this only loads and resolves the rows.
 */
export async function FoundersBoard({ locale, meId }: { locale: Locale; meId: string }) {
  const { founder } = await getAdminAccess();
  const supabase = await createClient();
  if (!supabase) return null;
  const [ctx, tasks, activity, choices, t] = await Promise.all([
    loadFoundersContext(supabase, locale, meId),
    getTasks(supabase),
    getActivity(supabase, { limit: 300 }),
    // Adding and removing founders is for founders only; the site owner doesn't get the list.
    founder ? getMemberChoices(supabase) : Promise.resolve([]),
    getTranslations("founders"),
  ]);
  const lastKind = lastKinds(activity);
  const rows = (tasks ?? []).map((task) => toBoardRow(task, { ...ctx.names, events: ctx.events, lastKind, today: ctx.today }));
  const recent = activity.slice(0, 12).map((a) => toHistoryRow(a, ctx.history));

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8" data-testid="founders-board">
      {tasks === null ? (
        <p role="alert" className="text-fg-muted">
          {t("errorGeneric")}
        </p>
      ) : (
        <TaskBoard tasks={rows} me={ctx.me} today={ctx.today} locale={locale} basePath={TASKS_PATH} moveTask={founder ? moveTask : undefined} readOnly={!founder} activity={recent} />
      )}
      {founder && <FoundersPanel founders={ctx.founderRows} choices={choices.map(toChoiceRow)} addFounder={addFounder} removeFounder={removeFounder} />}
    </div>
  );
}
