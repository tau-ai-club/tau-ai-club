import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { allows } from "@/lib/auth/access";
import { getAdminAccess, getViewer } from "@/lib/auth/viewer";
import { ManageNav, type ManageNavGroup } from "@/components/admin/manage-nav";
import { SignOutButton } from "@/components/auth/auth-buttons";
import { GuideReopen } from "@/components/admin/guide/guide-reopen";
import { reopenGuide } from "./guide-actions";
import { MANAGE_GROUPS } from "./menu";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * The one management area (DECISIONS 01.12): what used to be admin and the founders' tab, with the
 * menu from ./menu. The guard lives in each page (requireAdmin / requireFounder with its own path
 * and area, so sign-in returns to the right page); RLS checks every query. People without admin
 * access never see the chrome: their page redirects or 404s. An editor sees only their own job
 * (DECISIONS 30.11); with one job there is no menu at all, they land straight in it.
 */
export default async function AdminLayout({ children }: LayoutProps<"/[locale]/admin">) {
  const viewer = await getViewer();
  if (viewer.kind !== "member") return children;
  const access = await getAdminAccess();
  if (!allows(access, "any")) return children;
  const [t, tc, locale] = await Promise.all([getTranslations("admin"), getTranslations("content"), getLocale()]);
  const groups: ManageNavGroup[] = MANAGE_GROUPS.map((g) => ({
    label: t(g.key),
    items: g.parts
      .filter((p) => access[p.area])
      .map(({ href, key, exact, also, ns, quick }) => ({ href, label: ns === "content" ? tc(key) : t(key), exact, also, quick })),
  })).filter((g) => g.items.length > 0);
  const menu = groups.flatMap((g) => g.items).length > 1;

  return (
    <div className="mx-auto grid max-w-site grid-cols-[minmax(0,1fr)] gap-6 px-4 pt-8 pb-20 sm:px-8 lg:pt-10">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className={locale === "he" ? "eyebrow-he text-sm" : "eyebrow-pixel text-[0.6875rem]"}>{t("eyebrow")}</p>
        <div className="flex min-w-0 items-center gap-3 text-sm text-fg-subtle">
          <bdi dir="ltr" className="truncate font-mono text-[0.8125rem]">
            {viewer.email}
          </bdi>
          <SignOutButton className="h-9 shrink-0 px-3 text-sm" />
        </div>
      </div>
      <div className={menu ? "grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[13.5rem_minmax(0,1fr)] lg:gap-10" : "grid grid-cols-[minmax(0,1fr)] gap-6"}>
        <ManageNav
          label={t("navLabel")}
          groups={groups}
          root={t("eyebrow")}
          more={t("moreMenu")}
          sheetBody={t("menuBody")}
          close={t("closeMenu")}
          // The setup list's way back (DECISIONS 01.12, option B): founders only.
          guide={access.founder ? <GuideReopen label={t("guideLink")} reopen={reopenGuide} /> : null}
        />
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-6">{children}</div>
      </div>
    </div>
  );
}
