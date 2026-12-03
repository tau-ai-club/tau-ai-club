import { setRequestLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { requireMember } from "@/lib/auth/viewer";

/**
 * Meeting photos moved into שיעורים (DECISIONS 03.12, placement A): the "תמונות" tab of /learn. The old
 * address (the what's-new entry, bookmarks, /photos?m=<meeting>) forwards there, to the same meeting.
 * A guest is sent to sign in with `next` = this address (the meeting kept), so after either sign-in
 * (password or email link) they come back here and are forwarded to the photos tab; a browser keeps
 * no #fragment through a login, which is why the guard sits on /photos and not on /learn#photos.
 * `next` stays a plain same-site path (safeNext); the meeting slug is checked before it is used.
 */
export default async function PhotosRedirect({ params, searchParams }: PageProps<"/[locale]/photos">) {
  const { locale } = await params;
  const { m } = await searchParams;
  setRequestLocale(locale as Locale);
  const slug = typeof m === "string" && /^[a-z0-9][a-z0-9-]*$/.test(m) && m.length <= 80 ? m : null;
  await requireMember(slug ? `/photos?m=${slug}` : "/photos");
  return redirect({ href: slug ? `/learn#photos-${slug}` : "/learn#photos", locale: locale as Locale });
}
