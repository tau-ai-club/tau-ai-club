"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { INTEREST_CATEGORIES, MAX_INTERESTS } from "@/lib/members/interests";

/**
 * Pick up to 5 interests as chips. Each chip is a real checkbox named "interests", so the form
 * works without JS; with JS the other chips lock at 5 and the counter follows.
 */
export function InterestPicker({ initial }: { initial: string[] }) {
  const t = useTranslations("profile");
  const en = useLocale() === "en";
  const [picked, setPicked] = useState<string[]>(initial);
  const full = picked.length >= MAX_INTERESTS;

  const toggle = (key: string, on: boolean) => setPicked((p) => (on ? [...p, key] : p.filter((k) => k !== key)));

  return (
    <fieldset className="grid gap-4 border-t border-border pt-5" data-testid="interest-picker">
      <legend className="float-start mb-1 flex w-full items-baseline justify-between gap-3 text-base font-bold text-fg">
        {t("interests")}
        <span className="text-sm font-medium text-fg-subtle" aria-live="polite">
          {t("interestsCount", { n: picked.length, max: MAX_INTERESTS })}
        </span>
      </legend>
      <p className="text-sm text-fg-subtle">{t("interestsHint", { max: MAX_INTERESTS })}</p>
      {INTEREST_CATEGORIES.map((c) => (
        <div key={c.key} className="grid gap-2">
          <p className="text-sm font-semibold text-fg-muted">{en ? c.en : c.he}</p>
          <ul className="flex flex-wrap gap-2">
            {c.items.map((it) => {
              const on = picked.includes(it.key);
              return (
                <li key={it.key}>
                  <label className="cursor-pointer has-disabled:cursor-not-allowed">
                    <input
                      type="checkbox"
                      name="interests"
                      value={it.key}
                      checked={on}
                      disabled={!on && full}
                      onChange={(e) => toggle(it.key, e.target.checked)}
                      className="peer sr-only"
                    />
                    <span className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border bg-bg-deep/45 px-3 text-sm text-fg-muted transition-colors duration-150 peer-checked:border-brand-purple peer-checked:bg-brand-purple/20 peer-checked:text-fg peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-purple peer-disabled:opacity-40">
                      {en ? it.en : it.he}
                      <span aria-hidden>{it.emoji}</span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </fieldset>
  );
}
