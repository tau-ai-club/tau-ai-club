"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { finishCoverUpload, startCoverUpload } from "@/app/[locale]/projects/actions";
import { PixelIcon } from "@/components/home/pixel-icon";
import { PHOTO_ACCEPT, photoExt } from "@/lib/photos/rules";
import { MAX_COVER_BYTES } from "@/lib/projects/types";
import { cn } from "@/lib/utils";

/** PUT to a Storage signed upload URL (as supabase-js uploadToSignedUrl does), with progress. */
function putFile(url: string, file: File, contentType: string, onProgress: (pct: number) => void): Promise<boolean> {
  return new Promise((resolve) => {
    const x = new XMLHttpRequest();
    x.open("PUT", url);
    x.setRequestHeader("content-type", contentType);
    x.setRequestHeader("x-upsert", "false");
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (key) x.setRequestHeader("apikey", key);
    x.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    x.onload = () => resolve(x.status >= 200 && x.status < 300);
    x.onerror = () => resolve(false);
    x.onabort = () => resolve(false);
    x.send(file);
  });
}

/**
 * The project's optional cover picture. Pick a file: it is checked here, sent straight to the private bucket, then
 * checked again on the server. The form holds only the file's name (hidden input `cover_path`), which the database
 * accepts only if this member was issued it. `initialSrc` is a signed URL of the current cover (members only).
 */
export function CoverSlot({ initial, initialSrc }: { initial: string | null; initialSrc: string | null }) {
  const t = useTranslations("projects");
  const input = useRef<HTMLInputElement>(null);
  const [path, setPath] = useState(initial ?? "");
  const [preview, setPreview] = useState(initialSrc ?? "");
  const [busy, setBusy] = useState(false);
  const [pct, setPct] = useState(0);
  const [error, setError] = useState("");

  async function run(file: File) {
    setError("");
    const ext = photoExt(file.name);
    if (!ext) return setError(t("coverErrorType"));
    if (file.size > MAX_COVER_BYTES) return setError(t("coverErrorSize"));
    setBusy(true);
    setPct(0);
    try {
      const start = await startCoverUpload({ name: file.name, size: file.size });
      if (!start.ok) return setError(start.message);
      if (!(await putFile(start.url, file, start.contentType, setPct))) return setError(t("coverErrorInterrupted"));
      const done = await finishCoverUpload({ path: start.path });
      if (!done.ok) return setError(done.message || t("errorGeneric"));
      setPreview(URL.createObjectURL(file));
      setPath(start.path);
    } catch {
      setError(t("errorGeneric"));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="grid gap-2" data-testid="cover-slot">
      <input type="hidden" name="cover_path" value={path} />
      <span className="text-sm font-medium text-fg-muted">{t("coverLabel")}</span>
      <div className={cn("relative grid aspect-[16/9] place-items-center overflow-hidden rounded-xl border border-dashed bg-bg-deep", path ? "border-brand-purple" : "border-border-strong")}>
        {path && preview ? (
          // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed URL or a local preview
          <img src={preview} alt="" className="size-full object-cover" />
        ) : (
          <button type="button" onClick={() => input.current?.click()} disabled={busy} className="grid justify-items-center gap-2 p-4 text-sm text-fg-muted" data-testid="cover-pick">
            <PixelIcon glyph={busy ? "spinner" : "imageplus"} className="h-6 w-auto" />
            {busy ? `${t("coverUploading")} ${pct}%` : t("coverPick")}
          </button>
        )}
        {path && (
          <button
            type="button"
            onClick={() => {
              setPath("");
              setPreview("");
            }}
            className="absolute end-2 top-2 inline-flex size-9 items-center justify-center rounded-full bg-bg/85"
            aria-label={t("coverRemove")}
            data-testid="cover-remove"
          >
            <PixelIcon glyph="close" className="h-4 w-auto" />
          </button>
        )}
      </div>
      <input ref={input} type="file" accept={PHOTO_ACCEPT} className="sr-only" tabIndex={-1} aria-label={t("coverLabel")} onChange={(e) => e.target.files?.[0] && void run(e.target.files[0])} data-testid="cover-file" />
      <p className="text-xs text-fg-subtle">{t("coverHint")}</p>
      <p role="status" className="text-sm text-destructive" data-testid="cover-error">
        {error}
      </p>
    </div>
  );
}
