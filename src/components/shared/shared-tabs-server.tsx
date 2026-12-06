import { getTranslations } from "next-intl/server";
import { SharedTabs } from "./shared-tabs";

/** The shared area's sub-tabs with their labels, for a server page to drop in at the top. */
export async function SharedTabsBar() {
  const [t, tb, ti, td] = await Promise.all([
    getTranslations("shared"),
    getTranslations("toolbox"),
    getTranslations("initiatives"),
    getTranslations("directory"),
  ]);
  return (
    <SharedTabs
      ariaLabel={t("tabsLabel")}
      lockedLabel={t("lockedTab")}
      soonLabel={t("soon")}
      projectsLive={false}
      labels={{ overview: t("tabOverview"), projects: t("tabProjects"), toolbox: tb("nav"), initiatives: ti("nav"), members: td("nav") }}
    />
  );
}
