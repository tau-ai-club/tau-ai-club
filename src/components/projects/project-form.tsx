"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { ActionForm, type FormAction } from "@/components/admin/action-form";
import { hintClass, inputClass, labelClass, raisedPanelClass } from "@/components/admin/styles";
import { PixelIcon } from "@/components/home/pixel-icon";
import { CoverSlot } from "@/components/projects/cover-slot";
import { PROJECT_LIMITS, type Project } from "@/lib/projects/types";
import { cn } from "@/lib/utils";

export type PickMember = { id: string; name: string };

/**
 * Add or edit a project (DECISIONS 06.12). Name, one line, optional longer text, tools used (comma-separated tags),
 * live site and/or GitHub link, an optional cover picture, and co-builders (other members; each can edit it).
 */
export function ProjectForm({
  action,
  cancelHref,
  members,
  project,
  coverSrc,
  selfId,
}: {
  action: FormAction;
  cancelHref: string;
  members: PickMember[];
  project?: Project;
  coverSrc?: string | null;
  /** The editor's own member id: kept as a builder when they edit (the picker lists everyone else). */
  selfId?: string;
}) {
  const t = useTranslations("projects");
  const owner = project?.builders[0]?.id;
  const mine = project?.builders.filter((b) => b.id !== owner && b.id !== selfId).map((b) => b.id) ?? [];
  // Controlled fields: after an error React resets a form to its defaults, and a member must not lose what they typed.
  const [f, setF] = useState({
    title: project?.title ?? "",
    tagline: project?.tagline ?? "",
    description: project?.description ?? "",
    tools: project?.tools.join(", ") ?? "",
    live: project?.live_url ?? "",
    github: project?.github_url ?? "",
  });
  const on = (k: keyof typeof f) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((x) => ({ ...x, [k]: e.target.value })) });
  const [picked, setPicked] = useState<string[]>(mine);
  const [filter, setFilter] = useState("");
  const shown = members.filter((m) => !filter || m.name.toLowerCase().includes(filter.trim().toLowerCase()));
  const full = picked.length >= PROJECT_LIMITS.builders;

  return (
    <ActionForm action={action} className={cn(raisedPanelClass, "grid gap-5 p-5 sm:p-6")}>
      <div className="grid gap-5">
        {project && <input type="hidden" name="id" value={project.id} />}
        {project && <input type="hidden" name="slug" value={project.slug} />}

        <label className={labelClass}>
          {t("titleLabel")}
          <input name="title" required minLength={2} maxLength={PROJECT_LIMITS.title} {...on("title")} dir="auto" className={inputClass} data-testid="project-title" />
        </label>

        <label className={labelClass}>
          {t("taglineLabel")}
          <input name="tagline" required minLength={10} maxLength={PROJECT_LIMITS.tagline} {...on("tagline")} dir="auto" aria-describedby="project-tagline-hint" className={inputClass} data-testid="project-tagline" />
          <span id="project-tagline-hint" className={hintClass}>
            {t("taglineHint")}
          </span>
        </label>

        <label className={labelClass}>
          {t("descriptionLabel")}
          <textarea name="description" maxLength={PROJECT_LIMITS.description} rows={7} {...on("description")} dir="auto" className={cn(inputClass, "h-auto py-2 leading-relaxed")} data-testid="project-description" />
        </label>

        <label className={labelClass}>
          {t("toolsLabel")}
          <input name="tools" {...on("tools")} dir="auto" aria-describedby="project-tools-hint" placeholder="Claude Code, Supabase, Next.js" className={inputClass} data-testid="project-tools" />
          <span id="project-tools-hint" className={hintClass}>
            {t("toolsHint")}
          </span>
        </label>

        <div className="grid gap-5 sm:grid-cols-2">
          <label className={labelClass}>
            {t("liveLabel")}
            <input name="live_url" type="url" inputMode="url" dir="ltr" maxLength={PROJECT_LIMITS.link} {...on("live")} placeholder="https://" className={cn(inputClass, "text-start")} data-testid="project-live" />
          </label>
          <label className={labelClass}>
            {t("githubLabel")}
            <input name="github_url" type="url" inputMode="url" dir="ltr" maxLength={200} {...on("github")} placeholder="https://github.com/…" className={cn(inputClass, "text-start")} data-testid="project-github" />
          </label>
        </div>

        <CoverSlot initial={project?.cover_path ?? null} initialSrc={coverSrc ?? null} />

        <fieldset className="grid gap-3 rounded-lg border border-border p-4" data-testid="project-builders">
          <legend className="flex items-center gap-2 px-1 text-sm font-medium text-fg-muted">
            <PixelIcon glyph="cobuild" className="h-4 w-auto" />
            {t("buildersLabel")}
          </legend>
          <p className={hintClass}>{t("buildersHint", { n: PROJECT_LIMITS.builders })}</p>
          {project?.i_builder && selfId && <input type="hidden" name="builders" value={selfId} />}
          {picked.map((id) => (
            <input key={id} type="hidden" name="builders" value={id} />
          ))}
          <input type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={t("buildersSearch")} aria-label={t("buildersSearch")} className={inputClass} data-testid="project-builders-search" />
          <ul className="grid max-h-56 gap-1 overflow-y-auto">
            {shown.map((m) => {
              const sel = picked.includes(m.id);
              return (
                <li key={m.id}>
                  <label className="flex min-h-10 cursor-pointer items-center gap-3 rounded-md px-2 text-fg-muted hover:bg-surface-hover has-[:checked]:text-fg">
                    <input
                      type="checkbox"
                      checked={sel}
                      disabled={!sel && full}
                      onChange={() => setPicked((p) => (sel ? p.filter((x) => x !== m.id) : [...p, m.id]))}
                      className="size-4 accent-brand-purple"
                      data-testid="project-builder-option"
                    />
                    <bdi>{m.name}</bdi>
                  </label>
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-fg-subtle" data-testid="project-builders-count">
            {t("buildersCount", { n: picked.length, max: PROJECT_LIMITS.builders })}
          </p>
        </fieldset>

        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-5">
          <button type="submit" className="btn btn-primary h-11 w-full px-6 sm:w-fit" data-testid="project-submit">
            {project ? t("submitEdit") : t("submit")}
          </button>
          <Link href={cancelHref} className="btn btn-ghost h-11 w-full px-4 sm:w-fit">
            {t("cancel")}
          </Link>
        </div>
      </div>
    </ActionForm>
  );
}
