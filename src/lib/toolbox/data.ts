import "server-only";
import { createPublicClient } from "@/lib/supabase/public";
import { TOOL_COLUMNS, type Tool } from "./types";

/** Published items for the public pages (the cookie-less client keeps them cacheable). */
export async function getPublicTools(): Promise<{ tools: Tool[]; available: boolean }> {
  const supabase = createPublicClient();
  if (!supabase) return { tools: [], available: false };
  const { data, error } = await supabase
    .from("tools")
    .select(TOOL_COLUMNS)
    .eq("status", "published")
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) return { tools: [], available: false };
  return { tools: (data ?? []) as Tool[], available: true };
}

export async function getPublicTool(slug: string): Promise<Tool | null> {
  if (!/^[a-z0-9][a-z0-9-]{2,60}$/.test(slug)) return null;
  const supabase = createPublicClient();
  if (!supabase) return null;
  const { data } = await supabase.from("tools").select(TOOL_COLUMNS).eq("slug", slug).eq("status", "published").maybeSingle();
  return (data as Tool | null) ?? null;
}
