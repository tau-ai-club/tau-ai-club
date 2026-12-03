import { setRequestLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";

/**
 * Meeting photos moved into שיעורים (DECISIONS 03.12, placement A): the "תמונות" tab of /learn. The old
 * address (the what's-new entry, bookmarks, /photos?m=<meeting>) forwards there, to the same meeting.
 * /learn asks guests to sign in itself.
 */
export default async function PhotosRedirect({ params, searchParams }: PageProps<"/[locale]/photos">) {
  const { locale } = await params;
  const { m } = await searchParams;
  setRequestLocale(locale as Locale);
  const slug = typeof m === "string" && /^[a-z0-9][a-z0-9-]*$/.test(m) ? m : null;
  return redirect({ href: slug ? `/learn#photos-${slug}` : "/learn#photos", locale: locale as Locale });
}
