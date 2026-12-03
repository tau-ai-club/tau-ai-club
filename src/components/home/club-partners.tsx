import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { cn } from "@/lib/utils";

/**
 * The club's partners line, the last thing on the home page before the footer (DECISIONS 03.12): Entrée
 * Capital and the TAU Entrepreneurship Center as logos, each linking to its own site in a new tab. (The
 * "met with last year" strip is gone: this year's speakers already show who comes.)
 */
export async function ClubPartners({ locale }: { locale: Locale }) {
  const t = await getTranslations({ locale, namespace: "home" });
  return (
    <section aria-label={t("partners")} data-testid="club-partners" className="mx-auto max-w-site px-4 pt-0 pb-10 sm:px-8 lg:pb-12">
      <div className="border-t border-border pt-6">
        <NameRow
          label={t("partners")}
          names={[
            { name: "Entrée Capital", lang: "en" as const, logo: { src: "/companies/entree-capital.svg", href: "https://entreecap.com/", newTab: t("partnerNewTab"), newTabLang: locale, testid: "partner-entree", width: 58, height: 22, className: "h-[1.375rem]" } },
            // The center's logo, the user's own image made white on clear so it reads on the dark site; its stacked
            // layout (circles over the name) needs more height than a wordmark to stay legible. Links to the
            // center's page on the university's own site.
            { name: t("partnerTau"), lang: locale, logo: { src: "/companies/tau-entrepreneurship.png", href: "https://www.tau.ac.il/entrepreneurship", newTab: t("partnerNewTab"), newTabLang: locale, testid: "partner-tau", width: 374, height: 200, className: "h-12 sm:h-[3.25rem]" } },
          ]}
        />
      </div>
    </section>
  );
}

type Name = { name: string; lang: string; logo?: { src: string; href: string; newTab: string; newTabLang: string; testid: string; width: number; height: number; className: string } };

function NameRow({ label, names }: { label: string; names: Name[] }) {
  return (
    <div className="grid justify-items-center gap-2 text-center">
      <p className="text-[0.8125rem] text-fg-subtle">{label}</p>
      <ul className="flex flex-wrap items-center justify-center gap-y-1.5 text-[1.0625rem] font-semibold text-fg-muted">
        {names.map(({ name, lang, logo }, i) => (
          <li key={name} lang={lang} className="flex items-center whitespace-nowrap">
            {i > 0 && <span aria-hidden className="mx-3.5 size-[5px] bg-brand-purple-deeper" />}
            {logo ? (
              <a
                href={logo.href}
                target="_blank"
                rel="noopener noreferrer"
                className="-my-1.5 inline-flex items-center rounded-sm py-1.5 opacity-90 transition-opacity duration-150 hover:opacity-100"
                data-testid={logo.testid}
              >
                {/* Their own file, as is (no recolouring): white lettering, their orange mark. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={logo.src} alt={name} width={logo.width} height={logo.height} className={cn("w-auto", logo.className)} />
                <span className="sr-only" lang={logo.newTabLang}>
                  {logo.newTab}
                </span>
              </a>
            ) : (
              name
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
