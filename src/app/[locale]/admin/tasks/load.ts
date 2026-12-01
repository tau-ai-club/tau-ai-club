import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { signPhotos } from "@/lib/members/photos";
import { israelToday } from "@/lib/initiatives";
import { getFounderPeople, getTaskEvents, toFounderRow, type FounderPerson, type TaskStatus } from "@/lib/founders";

/**
 * What every founders' page needs: the people (names and signed photos), the founders, the caller as
 * a founder, the events a task can link to, today in Israel, and the resolvers for the rows the
 * designer's components take (src/components/founders/types.ts).
 */
export async function loadFoundersContext(supabase: SupabaseClient, locale: Locale, meId: string) {
  const [t, peopleList, events] = await Promise.all([getTranslations("founders"), getFounderPeople(supabase), getTaskEvents(supabase)]);
  const people = new Map<string, FounderPerson>(peopleList.map((p) => [p.member_id, p]));
  const photos = await signPhotos(supabase, peopleList.map((p) => p.photo_url));
  const names = { people, photos, someone: t("someone") };
  const founderRows = peopleList.filter((p) => p.is_founder).map((p) => toFounderRow(p, names, meId));
  const founders = founderRows.map((f) => ({ id: f.id, name: f.name, photo: f.photo }));
  const me = founders.find((f) => f.id === meId) ?? { id: meId, name: t("someone"), photo: null };
  const statusLabel = (s: TaskStatus) => t(s === "todo" ? "statusTodo" : s === "doing" ? "statusDoing" : "statusDone");
  const history = { ...names, events, locale, statusLabel, anEvent: t("anEvent") };
  return { t, names, history, events, founderRows, founders, me, today: israelToday() };
}
