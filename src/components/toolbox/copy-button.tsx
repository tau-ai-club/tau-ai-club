"use client";

import { useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

/**
 * The big copy button of the install card. Copies the text, says "Copied" for two seconds in words
 * as well as an icon (and to screen readers), and says so when the browser refuses.
 */
export function CopyButton({ text, label, className }: { text: string; label?: string; className?: string }) {
  const t = useTranslations("toolbox");
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  async function copy() {
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      // Older or locked-down browsers: a hidden textarea and the old command.
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand("copy");
        ta.remove();
      } catch {
        ok = false;
      }
    }
    setState(ok ? "done" : "failed");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), 2000);
  }

  return (
    <>
      <button type="button" onClick={copy} className={cn("btn btn-primary h-12 w-full gap-2 px-5 text-base", className)} data-testid="tool-copy">
        {state === "done" ? <Check aria-hidden className="size-[18px]" /> : <Copy aria-hidden className="size-[18px]" />}
        {state === "done" ? t("copied") : (label ?? t("copyCommand"))}
      </button>
      <span role="status" className="sr-only">
        {state === "done" ? t("copied") : state === "failed" ? t("copyFailed") : ""}
      </span>
      {state === "failed" && <span className="text-xs text-destructive">{t("copyFailed")}</span>}
    </>
  );
}
