"use server";

import { revalidatePath } from "next/cache";
import { getLocale, getTranslations } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import type { PostgrestError } from "@supabase/supabase-js";
import { founderClient } from "@/lib/auth/viewer";
import { isTaskStatus } from "@/lib/founders";
import type { ActionState } from "@/components/admin/action-form";

// Founders' tasks (DECISIONS 30.11). Every action is its own public endpoint, so each one checks the
// caller is a founder (founderClient), and every RPC checks again in the database and writes the
// history. Nothing here reads or writes a table directly.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v.trim() : "";
};
const uuidOrNull = (v: string) => (UUID.test(v) ? v : null);
const dateOrNull = (v: string) => (DATE.test(v) ? v : null);
const owners = (fd: FormData) => [...new Set(fd.getAll("owners").filter((v): v is string => typeof v === "string" && UUID.test(v)))];

async function fail(error: PostgrestError | Error): Promise<ActionState> {
  const t = await getTranslations("founders");
  const code = "code" in error ? error.code : "";
  const msg = error.message ?? "";
  if (code === "23514" && /owner/.test(msg)) return { ok: false, message: t("errorOwners") };
  if (code === "23514" && /name/.test(msg)) return { ok: false, message: t("errorTitle") };
  if (code === "P0002") return { ok: false, message: t("errorGone") };
  if (code === "P0001" && /last founder/.test(msg)) return { ok: false, message: t("errorLastFounder") };
  return { ok: false, message: t("errorGeneric") };
}

async function done(key: "added" | "saved" | "moved" | "deleted" | "commented" | "commentDeleted" | "founderAdded" | "founderRemoved", taskId?: string): Promise<ActionState> {
  revalidatePath("/[locale]/admin", "page");
  revalidatePath("/[locale]/admin/tasks", "page");
  if (taskId) revalidatePath("/[locale]/admin/tasks/[id]", "page");
  const t = await getTranslations("founders");
  return { ok: true, message: t(key) };
}

export async function createTask(_: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await founderClient();
  const t = await getTranslations("founders");
  const title = str(fd, "title");
  if (!title) return { ok: false, message: t("errorTitle") };
  const list = owners(fd);
  if (!list.length) return { ok: false, message: t("errorOwners") };
  const status = str(fd, "status");
  const { error } = await supabase.rpc("founder_create_task", {
    p_title: title,
    p_owner_ids: list,
    p_due: dateOrNull(str(fd, "due_on")),
    p_event: uuidOrNull(str(fd, "event_id")),
    // "New" in a column starts there (the form sends the column's status).
    p_status: isTaskStatus(status) ? status : "todo",
  });
  if (error) return fail(error);
  // From the "new task" page, back to the board, where the card now is.
  revalidatePath("/[locale]/admin/tasks", "page");
  redirect({ href: "/admin/tasks", locale: await getLocale() });
  return done("added");
}

export async function updateTask(_: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await founderClient();
  const t = await getTranslations("founders");
  const id = uuidOrNull(str(fd, "task_id"));
  if (!id) return { ok: false, message: t("errorGone") };
  const title = str(fd, "title");
  if (!title) return { ok: false, message: t("errorTitle") };
  const list = owners(fd);
  if (!list.length) return { ok: false, message: t("errorOwners") };
  const { error } = await supabase.rpc("founder_update_task", {
    p_id: id,
    p_title: title,
    p_owner_ids: list,
    p_due: dateOrNull(str(fd, "due_on")),
    p_event: uuidOrNull(str(fd, "event_id")),
  });
  if (error) return fail(error);
  // The status can be changed in the same form.
  const status = str(fd, "status");
  if (isTaskStatus(status)) {
    const { error: e2 } = await supabase.rpc("founder_set_status", { p_id: id, p_status: status });
    if (e2) return fail(e2);
  }
  return done("saved", id);
}

export async function moveTask(_: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await founderClient();
  const t = await getTranslations("founders");
  const id = uuidOrNull(str(fd, "task_id"));
  const status = str(fd, "status");
  if (!id || !isTaskStatus(status)) return { ok: false, message: t("errorGeneric") };
  const { error } = await supabase.rpc("founder_set_status", { p_id: id, p_status: status });
  return error ? fail(error) : done("moved", id);
}

export async function deleteTask(_: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await founderClient();
  const t = await getTranslations("founders");
  const id = uuidOrNull(str(fd, "task_id"));
  if (!id) return { ok: false, message: t("errorGone") };
  const { error } = await supabase.rpc("founder_delete_task", { p_id: id });
  if (error) return fail(error);
  // From the task's own page, back to the board (the page is gone).
  if (str(fd, "back") === "1") {
    revalidatePath("/[locale]/admin/tasks", "page");
    redirect({ href: "/admin/tasks", locale: await getLocale() });
  }
  return done("deleted", id);
}

export async function addComment(_: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await founderClient();
  const t = await getTranslations("founders");
  const id = uuidOrNull(str(fd, "task_id"));
  const body = str(fd, "body").slice(0, 2000);
  if (!id) return { ok: false, message: t("errorGone") };
  if (!body) return { ok: false, message: t("errorGeneric") };
  const { error } = await supabase.rpc("founder_add_comment", { p_task: id, p_body: body });
  return error ? fail(error) : done("commented", id);
}

export async function deleteComment(_: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await founderClient();
  const t = await getTranslations("founders");
  const id = uuidOrNull(str(fd, "comment_id"));
  if (!id) return { ok: false, message: t("errorGeneric") };
  const { error } = await supabase.rpc("founder_delete_comment", { p_id: id });
  return error ? fail(error) : done("commentDeleted", uuidOrNull(str(fd, "task_id")) ?? undefined);
}

/** Add a founder (DECISIONS 30.11, second row): founders only, from inside the tab; logged. */
export async function addFounder(_: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await founderClient();
  const t = await getTranslations("founders");
  const id = uuidOrNull(str(fd, "member_id"));
  if (!id) return { ok: false, message: t("errorGeneric") };
  const { error } = await supabase.rpc("founder_set_founder", { p_member: id, p_on: true });
  return error ? fail(error) : done("founderAdded");
}

/** Remove a founder (any founder, themself too); the database keeps the last one. Logged. */
export async function removeFounder(_: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase, viewer } = await founderClient();
  const t = await getTranslations("founders");
  const id = uuidOrNull(str(fd, "member_id"));
  if (!id) return { ok: false, message: t("errorGeneric") };
  const { error } = await supabase.rpc("founder_set_founder", { p_member: id, p_on: false });
  if (error) return fail(error);
  revalidatePath("/[locale]/admin", "page");
  // Whoever removed themself no longer sees the tab: back to their own area.
  if (viewer.kind === "member" && viewer.member.id === id) redirect({ href: "/me", locale: await getLocale() });
  return done("founderRemoved");
}
