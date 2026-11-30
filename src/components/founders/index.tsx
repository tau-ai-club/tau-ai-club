"use client";

import type { ComponentProps } from "react";
import { Link } from "@/i18n/navigation";
import { TaskBoard as Board } from "./task-board";
import { TaskForm as Form } from "./task-form";

/**
 * The founders' tab pieces with the locale-aware Link bound in. Pages import from here; the
 * inner files take the link as a prop so tests can render them without Next's router.
 */
export function TaskBoard(props: Omit<ComponentProps<typeof Board>, "LinkAs">) {
  return <Board {...props} LinkAs={Link} />;
}
export function TaskForm(props: Omit<ComponentProps<typeof Form>, "LinkAs">) {
  return <Form {...props} LinkAs={Link} />;
}
export { TaskThread } from "./task-thread";
export { FoundersPanel } from "./founders-panel";
export { StatusIcon } from "./icons";
export { OwnerSquare } from "./owner-bits";
export * from "./types";
