"use client";

import { useTranslations } from "next-intl";
import { ActionForm } from "@/components/admin/action-form";
import { OwnerSquare } from "./owner-bits";
import type { ChoiceRow, FormAction, FounderRow } from "./types";

/**
 * The founders list inside the founders' tab: who is a founder, add a member, remove one.
 * Only founders see it (the page's guard and RLS); the last founder can't be removed, so the
 * button is hidden then (the database refuses it too). addFounder / removeFounder take `member_id`.
 */
export function FoundersPanel({
  founders,
  choices,
  addFounder,
  removeFounder,
}: {
  founders: readonly FounderRow[];
  choices: readonly ChoiceRow[];
  addFounder: FormAction;
  removeFounder: FormAction;
}) {
  const t = useTranslations("foundersBoard");
  const canRemove = founders.length > 1;

  return (
    <section aria-labelledby="founders-h" className="grid gap-5 rounded-lg border border-border-strong bg-bg-raised p-5 shadow-[var(--highlight-top)] sm:p-6" data-testid="founders-panel">
      <div className="grid gap-1">
        <h2 id="founders-h" className="m-0 text-lg text-fg">
          {t("foundersTitle")}
        </h2>
        <p className="m-0 max-w-[60ch] text-sm text-fg-muted">{t("foundersLead")}</p>
      </div>

      <ul className="m-0 grid list-none gap-2 p-0">
        {founders.map((f) => (
          <li key={f.id} className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-bg px-3 py-2">
            <OwnerSquare founder={f} className="size-9 text-sm" />
            <span className="min-w-0 flex-1 font-semibold text-fg">
              {f.is_me ? t("me", { name: f.name }) : f.name}
            </span>
            {canRemove ? (
              <ActionForm action={removeFounder} confirmText={f.is_me ? t("removeMeConfirm") : t("removeConfirm", { name: f.name })} className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="member_id" value={f.id} />
                <button type="submit" className="btn btn-ghost h-9 px-3 text-sm text-destructive hover:border-destructive/60" aria-label={t("removeLabel", { name: f.name })}>
                  {t("remove")}
                </button>
              </ActionForm>
            ) : null}
          </li>
        ))}
      </ul>
      {!canRemove ? <p className="m-0 text-[0.8125rem] text-fg-subtle">{t("lastFounder")}</p> : null}

      <div className="grid gap-2 border-t border-border pt-4">
        <h3 className="m-0 text-sm font-semibold text-fg">{t("addFounder")}</h3>
        {choices.length ? (
          <ActionForm action={addFounder} className="flex flex-wrap items-end gap-2">
            <label className="grid min-w-0 flex-[1_1_14rem] gap-1.5 text-sm text-fg-muted">
              {t("pickMember")}
              <select name="member_id" required defaultValue="" className="min-h-11 w-full rounded-md border border-border-strong bg-bg px-3 text-base text-fg focus-visible:border-brand-purple focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-purple">
                <option value="" disabled>
                  {t("pickMemberPlaceholder")}
                </option>
                {choices.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className="btn btn-primary h-11 px-4">
              {t("addFounderButton")}
            </button>
          </ActionForm>
        ) : (
          <p className="m-0 text-sm text-fg-subtle">{t("noChoices")}</p>
        )}
      </div>
    </section>
  );
}
