"use client";

import { useRef, useState } from "react";
import { ImagePlus, Loader2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { finishToolImageUpload, startToolImageUpload } from "@/app/[locale]/toolbox/actions";
import { PHOTO_ACCEPT, photoExt } from "@/lib/photos/rules";
import { MAX_TOOL_IMAGE_BYTES, toolImageUrl } from "@/lib/toolbox/types";
import { cn } from "@/lib/utils";

/** PUT to a Storage signed upload URL (as supabase-js uploadToSignedUrl does), with progress. */
function putFile(url: string, file: File, contentType: string, onProgress: (pct: number) => void): Promise<boolean> {
  return new Promise((resolve) => {
    const x = new XMLHttpRequest();
    x.open("PUT", url);
    x.setRequestHeader("content-type", contentType);
    x.setRequestHeader("x-upsert", "false");
    x.setRequestHeader("cache-control", "max-age=31536000");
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
 * One screenshot of the before / after in the form. Pick a file: it is checked here, signed and sent
 * straight to the bucket, then checked again on the server. The form holds only the file's name
 * (a hidden input called \`name\`), which the database accepts only if this member was issued it.
 */
export function ImageSlot({ name, label, initial, onChange }: { name: string; label: string; initial: string | null; onChange?: (path: string) => void }) {
  const t = useTranslations("toolbox");
  const input = useRef<HTMLInputElement>(null);
  const [path, setPath] = useState(initial ?? "");
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [pct, setPct] = useState(0);
  const [error, setError] = useState("");

  const set = (p: string) => {
    setPath(p);
    onChange?.(p);
  };

  async function run(file: File) {
    setError("");
    const ext = photoExt(file.name);
    if (!ext) return setError(t("imageErrorType"));
    if (file.size > MAX_TOOL_IMAGE_BYTES) return setError(t("imageErrorSize"));
    setBusy(true);
    setPct(0);
    try {
      const start = await startToolImageUpload({ name: file.name, size: file.size });
      if (!start.ok) return setError(start.message);
      const put = await putFile(start.url, file, start.contentType, setPct);
      if (!put) return setError(t("imageErrorInterrupted"));
      const done = await finishToolImageUpload({ path: start.path });
      if (!done.ok) return setError(done.message || t("errorGeneric"));
      setPreview(URL.createObjectURL(file));
      set(start.path);
    } catch {
      setError(t("errorGeneric"));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  const shown = preview || toolImageUrl(path);
  return (
    <div className="grid gap-2" data-testid={`image-slot-${name}`}>
      <input type="hidden" name={name} value={path} />
      <span className="text-sm font-medium text-fg-muted">{label}</span>
      <div className={cn("relative grid aspect-[4/3] place-items-center overflow-hidden rounded-xl border border-dashed bg-bg-deep", path ? "border-brand-purple" : "border-border-strong")}>
        {shown ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={shown} alt="" className="size-full object-contain" />
        ) : (
          <button type="button" onClick={() => input.current?.click()} disabled={busy} className="grid justify-items-center gap-2 p-4 text-sm text-fg-muted" data-testid={`image-pick-${name}`}>
            {busy ? <Loader2 aria-hidden className="size-6 animate-spin" /> : <ImagePlus aria-hidden className="size-6 text-brand-purple-soft" />}
            {busy ? `${t("imageUploading")} ${pct}%` : t("imagePick")}
          </button>
        )}
        {path && (
          <button
            type="button"
            onClick={() => {
              set("");
              setPreview("");
            }}
            className="absolute top-2 right-2 inline-flex size-9 items-center justify-center rounded-full bg-bg/85 text-fg"
            aria-label={t("imageRemove")}
            data-testid={`image-remove-${name}`}
          >
            <X aria-hidden className="size-4" />
          </button>
        )}
      </div>
      <input ref={input} type="file" accept={PHOTO_ACCEPT} className="sr-only" tabIndex={-1} aria-label={label} onChange={(e) => e.target.files?.[0] && void run(e.target.files[0])} data-testid={`image-file-${name}`} />
      <p className="text-xs text-fg-subtle">{t("imageHint")}</p>
      <p role="status" className="text-sm text-destructive" data-testid={`image-error-${name}`}>
        {error}
      </p>
    </div>
  );
}
