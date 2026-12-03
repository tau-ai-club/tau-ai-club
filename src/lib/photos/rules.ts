// Meeting photos (DECISIONS 03.12): the pure rules, shared by the upload actions, the admin screen and
// the tests. The database and the private `meeting-photos` bucket enforce the same limits again
// (supabase/migrations/20261204120000_feedback_and_photos.sql).

/** Up to 10 photos per meeting. */
export const MAX_PHOTOS = 10;
/** 8 MB each: the bucket's limit too. */
export const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

export type PhotoExt = "jpg" | "png" | "webp";
export const PHOTO_TYPES: Record<PhotoExt, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };
export const PHOTO_ACCEPT = "image/jpeg,image/png,image/webp";

/** The format a file name says it is (jpeg counts as jpg), or null. No HEIC, GIF or SVG. */
export function photoExt(name: string): PhotoExt | null {
  const m = /\.(jpe?g|png|webp)$/i.exec(String(name ?? ""));
  if (!m) return null;
  const e = m[1].toLowerCase();
  return e === "png" ? "png" : e === "webp" ? "webp" : "jpg";
}

const UUID_RE = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
/** The object name the server issues: <meeting slug>/<uuid>.<jpg|png|webp>. */
export const photoPath = (slug: string, uuid: string, ext: PhotoExt) => `${slug}/${uuid}.${ext}`;
/** The format of an object name we issued for this meeting, or null for anything else. */
export function photoPathExt(slug: string, path: string): PhotoExt | null {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) return null;
  const m = new RegExp(`^${slug}/${UUID_RE}\\.(jpg|png|webp)$`).exec(String(path ?? ""));
  return m ? (m[1] as PhotoExt) : null;
}

/** What the bytes really are, whatever the name or the browser said. */
export function checkPhotoBytes(ext: PhotoExt, b: Uint8Array): boolean {
  if (b.length < 12) return false;
  if (ext === "jpg") return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  if (ext === "png") return [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v);
  const s = (from: number, to: number) => String.fromCharCode(...b.slice(from, to));
  return s(0, 4) === "RIFF" && s(8, 12) === "WEBP";
}

/** A Google Drive link only (a folder link, usually with ?usp=sharing); the database checks the same. */
export function isDriveUrl(url: string): boolean {
  return url.length <= 300 && /^https:\/\/drive\.google\.com\/[A-Za-z0-9/_?=&.%+:#-]+$/.test(url);
}
