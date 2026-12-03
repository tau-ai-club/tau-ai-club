"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { Locale } from "@/i18n/routing";
import { ActionForm, type FormAction } from "@/components/admin/action-form";
import { inputClass, labelClass, hintClass } from "@/components/admin/styles";
import { UpdateTile } from "@/components/whats-new/update-tile";
import { BUTTON_MAX, LINE_MAX, TITLE_MAX, UPDATE_PAGES } from "@/lib/whats-new/rules";

type Initial = {
  id?: string;
  title_he: string;
  title_en: string | null;
  line_he: string;
  line_en: string | null;
  button_he: string;
  button_en: string | null;
  link: string;
  published: boolean;
};

const EMPTY: Initial = { title_he: "", title_en: "", line_he: "", line_en: "", button_he: "", button_en: "", link: UPDATE_PAGES[0].path, published: false };

/**
 * The write form (designer's admin mock, 03.12): the three texts in Hebrew (required) and English
 * (optional, falls back to Hebrew), a page of the site to point to, a live preview of the tile
 * exactly as members see it, and two buttons: publish, or save as a draft. The icon comes from the
 * page, so there's no icon field. Lengths are enforced here and again by the database.
 */
export function UpdateForm({ action, initial = EMPTY, resetOnSuccess }: { action: FormAction; initial?: Initial; resetOnSuccess?: boolean }) {
  const t = useTranslations("whatsNew");
  const locale = useLocale() as Locale;
  const [v, setV] = useState({
    title_he: initial.title_he,
    title_en: initial.title_en ?? "",
    line_he: initial.line_he,
    line_en: initial.line_en ?? "",
    button_he: initial.button_he,
    button_en: initial.button_en ?? "",
    link: initial.link,
  });
  const [lang, setLang] = useState<"he" | "en">(locale);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV((s) => ({ ...s, [k]: e.target.value }));
  const field = (name: "title" | "line" | "button", max: number) => (
    <div className="grid gap-4 sm:grid-cols-2">
      {(["he", "en"] as const).map((l) => {
        const key = `${name}_${l}` as const;
        return (
          <label key={l} className={labelClass}>
            {t(`${name}${l === "he" ? "He" : "En"}`)}
            <input
              name={key}
              required={l === "he"}
              maxLength={max}
              dir={l === "he" ? "rtl" : "ltr"}
              lang={l}
              value={v[key]}
              onChange={set(key)}
              className={inputClass}
              data-testid={`update-${key}`}
            />
            <span className={hintClass} dir="ltr">
              {v[key].length}/{max}
            </span>
          </label>
        );
      })}
    </div>
  );
  return (
    <ActionForm action={action} resetOnSuccess={resetOnSuccess} stayOpen className="grid gap-4">
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      {field("title", TITLE_MAX)}
      {field("line", LINE_MAX)}
      {field("button", BUTTON_MAX)}
      <label className={labelClass}>
        {t("link")}
        <select name="link" value={v.link} onChange={set("link")} className={inputClass} data-testid="update-link">
          {UPDATE_PAGES.map((p) => (
            <option key={p.path} value={p.path}>
              {locale === "he" ? p.he : p.en}
            </option>
          ))}
        </select>
        <span className={hintClass}>{t("linkHint")}</span>
      </label>
      <section aria-labelledby={`preview-${initial.id ?? "new"}`} className="grid gap-2 rounded-md border border-dashed border-border p-3">
        <div className="flex items-center justify-between gap-3">
          <h3 id={`preview-${initial.id ?? "new"}`} className="text-sm font-semibold text-fg-muted">
            {t("preview")}
          </h3>
          <div role="group" aria-label={t("previewLang")} className="flex gap-1">
            {(["he", "en"] as const).map((l) => (
              <button key={l} type="button" aria-pressed={lang === l} onClick={() => setLang(l)} className={`btn h-8 px-3 text-xs ${lang === l ? "btn-primary" : "btn-ghost"}`}>
                {l === "he" ? "עברית" : "English"}
              </button>
            ))}
          </div>
        </div>
        <ul className="grid" dir={lang === "he" ? "rtl" : "ltr"} data-testid="update-preview">
          <UpdateTile update={v as never} locale={lang} preview />
        </ul>
      </section>
      <div className="flex flex-wrap gap-3">
        <button type="submit" name="intent" value="publish" className="btn btn-primary h-10 px-4 text-sm" data-testid="update-publish">
          {initial.published ? t("saveChanges") : t("publish")}
        </button>
        {!initial.published && (
          <button type="submit" name="intent" value="draft" className="btn btn-ghost h-10 px-4 text-sm" data-testid="update-draft">
            {t("saveDraft")}
          </button>
        )}
      </div>
    </ActionForm>
  );
}
