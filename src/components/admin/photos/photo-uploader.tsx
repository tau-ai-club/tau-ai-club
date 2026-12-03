"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { finishPhotoUpload, startPhotoUpload } from "@/app/[locale]/admin/photos/actions";
import { MAX_PHOTO_BYTES, PHOTO_ACCEPT, photoExt } from "@/lib/photos/rules";
import { hintClass } from "@/components/admin/styles";

type Line = { name: string; state: "up" | "done" | "failed"; message?: string; pct: number };

/** PUT to a Storage signed upload URL, as supabase-js uploadToSignedUrl does, with progress. */
function putFile(url: string, file: File, contentType: string, onProgress: (pct: number) => void): Promise<boolean> {
  return new Promise((resolve) => {
    const x = new XMLHttpRequest();
    x.open("PUT", url);
    x.setRequestHeader("content-type", contentType);
    x.setRequestHeader("x-upsert", "false");
    x.setRequestHeader("cache-control", "max-age=3600");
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
 * Photo upload for one meeting: pick up to the free slots' worth of images (jpeg, png, webp, 8 MB
 * each); each goes straight to the private bucket and is checked on the server before members can
 * see it. One at a time, so the limit of 10 holds.
 */
export function PhotoUploader({ eventId, free }: { eventId: string; free: number }) {
  const t = useTranslations("photos");
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [busy, setBusy] = useState(false);

  const set = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...patch } : l)));

  async function run(files: File[]) {
    const picked = files.slice(0, Math.max(free, 0));
    setBusy(true);
    setLines(picked.map((f) => ({ name: f.name, state: "up", pct: 0 })));
    for (const [i, file] of picked.entries()) {
      if (!photoExt(file.name)) { set(i, { state: "failed", message: t("errorType") }); continue; }
      if (file.size > MAX_PHOTO_BYTES) { set(i, { state: "failed", message: t("errorSize") }); continue; }
      try {
        const start = await startPhotoUpload({ event_id: eventId, name: file.name, size: file.size });
        if (!start.ok) { set(i, { state: "failed", message: start.message }); continue; }
        const put = await putFile(start.url, file, start.contentType, (pct) => set(i, { pct }));
        if (!put) { set(i, { state: "failed", message: t("errorInterrupted") }); continue; }
        const done = await finishPhotoUpload({ event_id: eventId, path: start.path });
        set(i, done?.ok ? { state: "done", pct: 100 } : { state: "failed", message: done?.message || t("errorFailed") });
      } catch {
        // A network drop, or a page from an older deployment (its actions no longer exist): try again.
        set(i, { state: "failed", message: t("errorFailed") });
      }
    }
    setBusy(false);
    if (input.current) input.current.value = "";
    router.refresh();
  }

  return (
    <div className="grid gap-3" data-testid="photo-uploader">
      <label className="grid gap-1.5 text-sm font-medium text-fg-muted">
        {t("choose")}
        <input
          ref={input}
          type="file"
          accept={PHOTO_ACCEPT}
          multiple
          disabled={busy || free <= 0}
          data-testid="photo-file"
          className="block w-full text-sm text-fg-muted file:me-3 file:rounded-md file:border file:border-border file:bg-bg-deep/60 file:px-3 file:py-2 file:text-fg"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            if (files.length) void run(files);
          }}
        />
      </label>
      <p className={hintClass}>{free > 0 ? t("slotsLeft", { free }) : t("full")}</p>
      {lines.length > 0 && (
        <ul className="grid gap-1 text-sm" aria-live="polite" data-testid="photo-upload-lines">
          {lines.map((l, i) => (
            <li key={i} className={l.state === "failed" ? "text-destructive" : "text-fg-muted"}>
              <bdi>{l.name}</bdi>{" · "}
              {l.state === "up" ? `${l.pct}%` : l.state === "done" ? t("uploaded") : l.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
