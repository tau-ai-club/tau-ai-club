"use server";

import { revalidatePath } from "next/cache";
import { getLocale, getTranslations } from "next-intl/server";
import { redirect } from "@/components/pair/site-nav";
import type { ActionState } from "@/components/pair/site-ui";
import { adminClient, str } from "@/lib/pair/site";
import { getPairAdminData, UUID } from "@/lib/pair/data";
import { editGroups, history, makeGroups } from "@/lib/pair/match";
import { sameDegreeOf } from "@/lib/pair/degree";

const refresh = () => revalidatePath("/[locale]/admin/pair", "layout");

/** Start pairing for a meetup: the round opens with everyone registered on Luma. */
export async function openRound(_: ActionState, fd: FormData): Promise<ActionState> {
  const supabase = await adminClient("pair");
  const t = await getTranslations("pair");
  const eventId = str(fd, "event_id");
  if (!UUID.test(eventId)) return { ok: false, message: t("errorGeneric") };
  const { error } = await supabase.rpc("admin_pair_open_round", { p_event_id: eventId });
  if (error) return { ok: false, message: t("errorGeneric") };
  refresh();
  const locale = await getLocale();
  redirect({ href: `/admin/pair/${eventId}`, locale });
  return { ok: true, message: "" };
}

/** Who is coming: the ticked boxes replace the list (and clear a draft's conversations). */
export async function savePeople(_: ActionState, fd: FormData): Promise<ActionState> {
  const supabase = await adminClient("pair");
  const t = await getTranslations("pair");
  const roundId = str(fd, "round_id");
  const ids = fd.getAll("member").map(String).filter((id) => UUID.test(id));
  if (!UUID.test(roundId)) return { ok: false, message: t("errorGeneric") };
  const { error } = await supabase.rpc("admin_pair_set_people", { p_round_id: roundId, p_member_ids: ids });
  if (error) return { ok: false, message: t(error.message.includes("published") ? "errorPublished" : "errorGeneric") };
  refresh();
  return { ok: true, message: t("peopleSaved", { n: ids.length }) };
}

/** pAIr's "create matching": new conversations that avoid pairs who already met. */
export async function generateGroups(_: ActionState, fd: FormData): Promise<ActionState> {
  const supabase = await adminClient("pair");
  const t = await getTranslations("pair");
  const roundId = str(fd, "round_id");
  if (!UUID.test(roundId)) return { ok: false, message: t("errorGeneric") };
  const data = await getPairAdminData(supabase);
  const round = data.rounds.find((r) => r.id === roundId);
  if (data.error || !round) return { ok: false, message: t("errorGeneric") };
  if (round.status !== "draft") return { ok: false, message: t("errorPublished") };
  const ids = [...round.people.keys()].filter((id) => data.persons.has(id)).sort();
  if (ids.length < 2) return { ok: false, message: t("needTwo") };
  // Same program and year count as having met (Yair, 29.11).
  const groups = makeGroups(ids, history(data.rounds, round.id), Math.random, sameDegreeOf(data.persons));
  if (!groups) return { ok: false, message: t("needTwo") };
  const { error } = await supabase.rpc("admin_pair_save_groups", { p_round_id: roundId, p_groups: groups });
  if (error) return { ok: false, message: t("errorGeneric") };
  refresh();
  return { ok: true, message: t("generated", { n: groups.length }) };
}

/** Lock and publish to members, or take back to a draft (hides it, clears confirmations). */
export async function publishRound(_: ActionState, fd: FormData): Promise<ActionState> {
  const supabase = await adminClient("pair");
  const t = await getTranslations("pair");
  const roundId = str(fd, "round_id");
  const on = str(fd, "publish") === "1";
  if (!UUID.test(roundId)) return { ok: false, message: t("errorGeneric") };
  const { error } = await supabase.rpc("admin_pair_publish", { p_round_id: roundId, p_publish: on });
  if (error) return { ok: false, message: t(on ? "errorNothingToPublish" : "errorGeneric") };
  refresh();
  revalidatePath("/[locale]/me", "page");
  return { ok: true, message: t(on ? "published" : "unpublished") };
}

/** An admin's mark on one conversation: met, missed, or back to the members' confirmations. */
export async function markGroup(_: ActionState, fd: FormData): Promise<ActionState> {
  const supabase = await adminClient("pair");
  const t = await getTranslations("pair");
  const groupId = str(fd, "group_id");
  const raw = str(fd, "mark");
  const mark = raw === "met" || raw === "missed" ? raw : null;
  if (!UUID.test(groupId)) return { ok: false, message: t("errorGeneric") };
  const { error } = await supabase.rpc("admin_pair_mark_group", { p_group_id: groupId, p_mark: mark });
  if (error) return { ok: false, message: t("errorGeneric") };
  refresh();
  return { ok: true, message: t("markSaved") };
}

/**
 * A hand edit of a draft's conversations (Yair, 29.11): `target` is "swap:<member id>" (trade
 * places with someone in another conversation) or "move:<index>" (leave a trio for that pair).
 * The whole set is saved again through admin_pair_save_groups, which re-checks it.
 */
export async function editGroup(_: ActionState, fd: FormData): Promise<ActionState> {
  const supabase = await adminClient("pair");
  const t = await getTranslations("pair");
  const roundId = str(fd, "round_id");
  const memberId = str(fd, "member_id");
  const target = str(fd, "target");
  if (!UUID.test(roundId) || !UUID.test(memberId)) return { ok: false, message: t("errorGeneric") };
  const swap = target.startsWith("swap:") ? target.slice(5) : null;
  const move = target.startsWith("move:") ? Number(target.slice(5)) : NaN;
  if (!(swap && UUID.test(swap)) && !Number.isInteger(move)) return { ok: false, message: t("editPick") };
  const data = await getPairAdminData(supabase);
  const round = data.rounds.find((r) => r.id === roundId);
  if (data.error || !round) return { ok: false, message: t("errorGeneric") };
  if (round.status !== "draft") return { ok: false, message: t("errorPublished") };
  const next = editGroups(
    round.groups.map((g) => g.members),
    memberId,
    swap ? { swapWith: swap } : { moveTo: move },
  );
  if (!next) return { ok: false, message: t("editInvalid") };
  const { error } = await supabase.rpc("admin_pair_save_groups", { p_round_id: roundId, p_groups: next });
  if (error) return { ok: false, message: t("errorGeneric") };
  refresh();
  return { ok: true, message: t("editSaved") };
}

/**
 * "All conversations happened" (Yair, 29.11), or take those marks off. Uses the per-conversation
 * admin_pair_mark_group (no new database function): on = every conversation without a mark becomes
 * met; off = every met mark comes off. Conversations marked missed are never touched.
 */
export async function markAll(_: ActionState, fd: FormData): Promise<ActionState> {
  const supabase = await adminClient("pair");
  const t = await getTranslations("pair");
  const roundId = str(fd, "round_id");
  const on = str(fd, "on") === "1";
  if (!UUID.test(roundId)) return { ok: false, message: t("errorGeneric") };
  const data = await getPairAdminData(supabase);
  const round = data.rounds.find((r) => r.id === roundId);
  if (data.error || !round) return { ok: false, message: t("errorGeneric") };
  if (round.status !== "published") return { ok: false, message: t("errorGeneric") };
  const todo = round.groups.filter((g) => (on ? g.mark === null : g.mark === "met"));
  const results = await Promise.all(
    todo.map((g) => supabase.rpc("admin_pair_mark_group", { p_group_id: g.id, p_mark: on ? "met" : null })),
  );
  const done = results.filter((r) => !r.error).length;
  refresh();
  if (done < todo.length) return { ok: false, message: t("markAllPartial", { done, total: todo.length }) };
  return { ok: true, message: t(on ? "markAllDone" : "markAllUndone", { n: done }) };
}

export async function deleteRound(_: ActionState, fd: FormData): Promise<ActionState> {
  const supabase = await adminClient("pair");
  const t = await getTranslations("pair");
  const roundId = str(fd, "round_id");
  if (!UUID.test(roundId)) return { ok: false, message: t("errorGeneric") };
  const { error } = await supabase.rpc("admin_pair_delete_round", { p_round_id: roundId });
  if (error) return { ok: false, message: t("errorGeneric") };
  refresh();
  revalidatePath("/[locale]/me", "page");
  const locale = await getLocale();
  redirect({ href: "/admin/pair", locale });
  return { ok: true, message: "" };
}
