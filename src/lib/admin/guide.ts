// The founders' setup list in ניהול (DECISIONS 01.12, option B; mocks notes/founders-guide-01-12/
// B-setup-list). Four things to do on the real pages; each founder's progress is their own rows in
// founder_guide_progress (RLS: a founder reads only their own rows; writes go through
// set_my_guide_progress). "manage" = skipped hides the panel; "manage-<item>" = done ticks an item.

import type { SupabaseClient } from "@supabase/supabase-js";

export const GUIDE = "manage";
export const GUIDE_ITEMS = ["home", "checklist", "owners", "task"] as const;
export type GuideItem = (typeof GUIDE_ITEMS)[number];
export const isGuideItem = (v: unknown): v is GuideItem => GUIDE_ITEMS.includes(v as GuideItem);
export const guideKey = (item: GuideItem) => `${GUIDE}-${item}`;

/** Where each item's "do it now" goes; the page shows its hints while `?guide=<item>` is set. */
export const GUIDE_HREF: Record<GuideItem, string> = {
  home: "/admin?guide=home",
  checklist: "/admin/checklist?guide=checklist",
  owners: "/admin/checklist?guide=owners",
  task: "/admin?guide=task",
};

export type GuideState = { hidden: boolean; done: GuideItem[] };

export async function getGuide(supabase: SupabaseClient): Promise<GuideState> {
  const { data, error } = await supabase.from("founder_guide_progress").select("guide, status");
  if (error) return { hidden: true, done: [] };
  const rows = (data ?? []) as { guide: string; status: string }[];
  return {
    hidden: rows.some((r) => r.guide === GUIDE && r.status === "skipped"),
    done: GUIDE_ITEMS.filter((i) => rows.some((r) => r.guide === guideKey(i) && r.status === "done")),
  };
}

/** The `?guide=` value of a page, if it is one of the items. */
export const guideParam = (v: string | string[] | undefined): GuideItem | null => (isGuideItem(v) ? v : null);
