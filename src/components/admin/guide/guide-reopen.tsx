"use client";

import { useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

/**
 * "מדריך" in the management menu (approved mock B-setup-list): brings the setup list back on the
 * home. Founders only; the layout doesn't render it for anyone else, and the action checks again.
 */
export function GuideReopen({ label, reopen, className }: { label: string; reopen: () => Promise<{ ok: boolean }>; className?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          await reopen();
          router.push("/admin");
        })
      }
      className={cn("inline-flex items-center gap-2 text-fg-muted hover:text-fg", className)}
      data-testid="guide-reopen"
    >
      <span aria-hidden className="inline-grid size-5 place-items-center rounded-[3px] border border-dashed border-brand-purple-soft text-[0.625rem] text-brand-purple-soft">
        ?
      </span>
      {label}
    </button>
  );
}
