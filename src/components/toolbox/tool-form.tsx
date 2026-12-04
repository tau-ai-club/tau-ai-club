"use client";

import { useRef, useState, useTransition } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { ActionForm, type FormAction } from "@/components/admin/action-form";
import { hintClass, inputClass, labelClass, raisedPanelClass } from "@/components/admin/styles";
import { lookupGithub } from "@/app/[locale]/toolbox/actions";
import { ImageSlot } from "@/components/toolbox/image-slot";
import { LIMITS, TOOL_KINDS, TOOL_LEVELS, TOOL_TOPICS, parseGithubRepo, type Tool, type ToolKind, type ToolTopic } from "@/lib/toolbox/types";
import { cn } from "@/lib/utils";

/**
 * Add or edit an item. Paste a github.com repo link and "Fill in from GitHub" asks the server
 * (lookupGithub) for name, description, stars, licence and last update; the name, the description
 * (only when still empty) and the link are filled in, and every field stays editable. The numbers
 * themselves are asked again on the server when the form is saved, never taken from the browser.
 * Plain text only; no images.
 */
export function ToolForm({ action, tool, cancelHref, defaultTopic }: { action: FormAction; tool?: Tool; cancelHref: string; defaultTopic?: ToolTopic }) {
  const t = useTranslations("toolbox");
  const form = useRef<HTMLDivElement>(null);
  const [source, setSource] = useState(tool?.source_url ?? "");
  const [pending, start] = useTransition();
  const [gh, setGh] = useState<{ ok: boolean; text: string } | null>(null);
  const isRepo = parseGithubRepo(source) !== null;
  const [kind, setKind] = useState<ToolKind>(tool?.kind ?? "skill");
  const [mode, setMode] = useState<"images" | "text" | "none">(tool?.before_text ? "text" : tool?.before_path || !tool ? "images" : "none");

  const field = (name: string) => form.current?.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${name}"]`) ?? null;
  const setField = (name: string, value: string, onlyIfEmpty = false) => {
    const el = field(name);
    if (!el || (onlyIfEmpty && el.value.trim())) return;
    // The native setter, so React sees the change on a controlled-by-DOM field.
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  };

  function fill() {
    setGh(null);
    start(async () => {
      const r = await lookupGithub(source);
      if (!r.ok) {
        setGh({ ok: false, text: r.message });
        return;
      }
      const i = r.info;
      setField("title", i.name);
      if (i.description) setField("why", i.description, true);
      setSource(i.url);
      const bits = [t("ghDone"), t("ghStatsLine", { stars: i.stars }), i.license ?? "", i.pushedAt ? new Date(i.pushedAt).toLocaleDateString("en-GB") : ""].filter(Boolean);
      setGh({ ok: true, text: bits.join(" · ") + (i.archived ? ` — ${t("ghArchived")}` : "") });
    });
  }

  const radio = "size-4 accent-brand-purple";
  return (
    <ActionForm action={action} className={cn(raisedPanelClass, "grid gap-5 p-5 sm:p-6")}>
      <div ref={form} className="grid gap-5">
        {tool && <input type="hidden" name="id" value={tool.id} />}
        {tool && <input type="hidden" name="slug" value={tool.slug} />}

        <div className="grid gap-2 rounded-lg border border-border-accent bg-brand-purple/10 p-4">
          <label className={labelClass} htmlFor="tool-source">
            {t("sourceLabel")}
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="tool-source"
              name="source"
              type="url"
              inputMode="url"
              dir="ltr"
              maxLength={LIMITS.source}
              value={source}
              onChange={(e) => setSource(e.target.value)}
              placeholder="https://github.com/owner/name"
              aria-describedby="tool-source-hint"
              className={cn(inputClass, "h-11 w-full flex-1 text-start")}
              data-testid="tool-source"
            />
            <button
              type="button"
              onClick={fill}
              disabled={!isRepo || pending}
              className="btn btn-ghost h-11 shrink-0 gap-2 px-4 text-sm"
              data-testid="tool-gh-fill"
            >
              {pending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Sparkles aria-hidden className="size-4" />}
              {pending ? t("ghFilling") : t("ghFill")}
            </button>
          </div>
          <p id="tool-source-hint" className={hintClass}>
            {t("sourceHint")}
          </p>
          <p role="status" className={cn("text-sm", gh?.ok ? "text-fg-muted" : "text-destructive")} data-testid="tool-gh-status">
            {gh?.text ?? ""}
          </p>
        </div>

        <fieldset className="grid gap-2">
          <legend className="mb-1.5 text-sm font-medium text-fg-muted">{t("kindLabel")}</legend>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {TOOL_KINDS.map((k) => (
              <label key={k} className="inline-flex min-h-9 items-center gap-2 text-fg">
                <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} required className={radio} />
                {t(`kinds.${k}`)}
              </label>
            ))}
          </div>
        </fieldset>

        <label className={labelClass}>
          {t("titleLabel")}
          <input name="title" required minLength={2} maxLength={LIMITS.title} defaultValue={tool?.title ?? ""} dir="auto" className={inputClass} data-testid="tool-title" />
        </label>

        <label className={labelClass}>
          {t("whyLabel")}
          <textarea name="why" required minLength={10} maxLength={LIMITS.why} rows={3} defaultValue={tool?.why ?? ""} dir="auto" aria-describedby="tool-why-hint" className={cn(inputClass, "h-auto py-2 leading-relaxed")} data-testid="tool-why" />
          <span id="tool-why-hint" className={hintClass}>
            {t("whyHint")}
          </span>
        </label>

        <fieldset className="grid gap-2">
          <legend className="mb-1.5 text-sm font-medium text-fg-muted">
            {t("topicsLabel")} <span className="font-normal text-fg-subtle">· {t("topicsHint")}</span>
          </legend>
          <div className="flex flex-wrap gap-2">
            {TOOL_TOPICS.map((tp) => (
              <label key={tp} className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border border-border-strong px-3.5 text-sm text-fg-muted has-[:checked]:border-brand-purple has-[:checked]:bg-brand-purple/25 has-[:checked]:text-fg">
                <input type="checkbox" name="topics" value={tp} defaultChecked={tool ? tool.topics.includes(tp) : tp === defaultTopic} className="size-4 accent-brand-purple" />
                {t(`topics.${tp}`)}
              </label>
            ))}
          </div>
        </fieldset>

        <label className={labelClass}>
          {t("levelLabel")}
          <select name="level" defaultValue={tool?.level ?? "beginner"} className={cn(inputClass, "sm:w-60")}>
            {TOOL_LEVELS.map((l) => (
              <option key={l} value={l}>
                {t(`levels.${l}`)}
              </option>
            ))}
          </select>
        </label>

        <label className={labelClass}>
          {t("installLabel")}
          <textarea name="install" maxLength={LIMITS.install} rows={2} defaultValue={tool?.install_text ?? ""} dir="auto" aria-describedby="tool-install-hint" className={cn(inputClass, "h-auto py-2 font-mono text-sm")} data-testid="tool-install" />
          <span id="tool-install-hint" className={hintClass}>
            {t("installHint")}
          </span>
        </label>

        {kind === "lesson" ? (
          <label className={labelClass}>
            {t("guideTextLabel")}
            <textarea name="example" maxLength={LIMITS.example} rows={8} defaultValue={tool?.example ?? ""} dir="auto" aria-describedby="tool-example-hint" className={cn(inputClass, "h-auto py-2 leading-relaxed")} data-testid="tool-example-input" />
            <span id="tool-example-hint" className={hintClass}>
              {t("guideTextHint")}
            </span>
          </label>
        ) : (
          <fieldset className="grid gap-3 rounded-lg border border-border p-4" data-testid="tool-before-after">
            <legend className="px-1 text-sm font-medium text-fg-muted">{t("baTitle")}</legend>
            <p className={hintClass}>{t("baHint")}</p>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t("baTitle")}>
              {(["images", "text", "none"] as const).map((m) => (
                <label key={m} className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border border-border-strong px-3.5 text-sm text-fg-muted has-[:checked]:border-brand-purple has-[:checked]:bg-brand-purple/25 has-[:checked]:text-fg">
                  <input type="radio" name="ba_mode" value={m} checked={mode === m} onChange={() => setMode(m)} className="size-4 accent-brand-purple" />
                  {m === "images" ? t("baModeImages") : m === "text" ? t("baModeText") : t("baModeNone")}
                </label>
              ))}
            </div>
            {mode === "images" && (
              <p className="rounded-lg border border-dashed border-border-strong p-3 text-[0.8125rem] leading-relaxed text-fg-muted" data-testid="image-warning">
                {t("imageWarning")}
              </p>
            )}
            {mode === "images" && (
              <div className="grid gap-4 sm:grid-cols-2">
                <ImageSlot name="before_path" label={t("beforeImage")} initial={tool?.before_path ?? null} />
                <ImageSlot name="after_path" label={t("afterImage")} initial={tool?.after_path ?? null} />
              </div>
            )}
            {mode === "text" && (
              <div className="grid gap-4 sm:grid-cols-2">
                <label className={labelClass}>
                  {t("beforeText")}
                  <textarea name="before_text" maxLength={LIMITS.baText} rows={4} defaultValue={tool?.before_text ?? ""} dir="auto" placeholder={t("beforeTextPlaceholder")} className={cn(inputClass, "h-auto py-2")} data-testid="before-text" />
                </label>
                <label className={labelClass}>
                  {t("afterText")}
                  <textarea name="after_text" maxLength={LIMITS.baText} rows={4} defaultValue={tool?.after_text ?? ""} dir="auto" placeholder={t("afterTextPlaceholder")} className={cn(inputClass, "h-auto py-2")} data-testid="after-text" />
                </label>
              </div>
            )}
          </fieldset>
        )}

        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-5">
          <button type="submit" className="btn btn-primary h-11 w-full px-6 sm:w-fit" data-testid="tool-submit">
            {tool ? t("submitEdit") : t("submit")}
          </button>
          <Link href={cancelHref} className="btn btn-ghost h-11 w-full px-4 sm:w-fit">
            {t("cancel")}
          </Link>
        </div>
      </div>
    </ActionForm>
  );
}
