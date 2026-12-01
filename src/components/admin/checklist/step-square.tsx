import { cn } from "@/lib/utils";
import type { Phase, StepState } from "@/lib/admin/checklist-rules";

/**
 * A checklist step as a square (DECISIONS 01.12; mocks founders-guide-01-12): done is purple, late
 * is red, open is grey, an 'after' step that isn't due yet is dashed ("מקווקו: אחרי המפגש"), not
 * needed is a thin outline. The colour never stands alone: callers name it in words.
 */
export function squareClass(state: StepState, phase: Phase): string {
  if (state === "done") return "bg-brand-purple";
  if (state === "late") return "bg-destructive";
  if (state === "not_needed") return "border border-fg-subtle bg-transparent";
  return phase === "after" ? "border border-dashed border-fg-subtle bg-transparent" : "bg-border-strong";
}

export const STATE_KEY: Record<StepState, "stateDone" | "stateLate" | "stateNotNeeded" | "stateOpen"> = {
  done: "stateDone",
  late: "stateLate",
  not_needed: "stateNotNeeded",
  open: "stateOpen",
};

export function StepSquare({ state, phase, label, className }: { state: StepState; phase: Phase; label?: string; className?: string }) {
  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      title={label}
      className={cn("inline-block size-6 shrink-0 rounded-[3px]", squareClass(state, phase), className)}
      data-state={state}
    />
  );
}
