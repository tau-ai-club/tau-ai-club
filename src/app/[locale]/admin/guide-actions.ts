"use server";

import { revalidatePath } from "next/cache";
import { founderClient } from "@/lib/auth/viewer";
import { GUIDE, guideKey, isGuideItem } from "@/lib/admin/guide";

// The founders' setup list (DECISIONS 01.12, option B). Founders only (founderClient), and the RPC
// checks again and writes only the caller's own row.

async function set(guide: string, status: "done" | "skipped" | null) {
  const { supabase } = await founderClient();
  const { error } = await supabase.rpc("set_my_guide_progress", { p_guide: guide, p_status: status });
  revalidatePath("/[locale]/admin", "layout");
  return { ok: !error };
}

/** "סיימתי" on a hint bar: tick that item. */
export async function finishGuideItem(item: string) {
  if (!isGuideItem(item)) return { ok: false };
  return set(guideKey(item), "done");
}

/** "הסתרה": hide the panel; "מדריך" in the menu brings it back. */
export async function hideGuide() {
  return set(GUIDE, "skipped");
}

export async function reopenGuide() {
  return set(GUIDE, null);
}
