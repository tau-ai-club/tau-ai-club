import { setRequestLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { requireMember } from "@/lib/auth/viewer";

/**
 * "Connect on LinkedIn" used to live here (25.11). Since 03.12 it is one view with the members
 * page (/members), so old links, the what's-new entry and bookmarks forward there. Guests still
 * go to sign-in first (requireMember), and the return address is the new page.
 */
export default async function MembersLinkedinRedirect({ params }: PageProps<"/[locale]/members/linkedin">) {
  const { locale: l } = await params;
  const locale = l as Locale;
  setRequestLocale(locale);
  await requireMember("/members");
  redirect({ href: "/members", locale });
}
