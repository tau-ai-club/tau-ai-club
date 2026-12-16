import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BadgeCheck, CircleX } from "lucide-react";
import { getPathname, Link } from "@/i18n/navigation";
import { TIME_ZONE, type Locale } from "@/i18n/routing";
import { findCertificate, normalizeCertificateCode } from "@/lib/certificates";
import { VerifyForm } from "@/components/certificates/verify-form";
import { raisedPanelClass } from "@/components/admin/styles";

// Rows can be added at any time; a short cache keeps the DB quiet and new codes live quickly.
export const revalidate = 300;

export async function generateMetadata({ params }: PageProps<"/[locale]/verify/[code]">): Promise<Metadata> {
  const { locale, code } = await params;
  const t = await getTranslations({ locale, namespace: "verify" });
  const cert = await findCertificate(code);
  return {
    title: cert ? t("metaTitle", { name: cert.full_name, course: cert.course_title }) : t("notFoundTitle"),
    robots: { index: false, follow: false },
  };
}

function formatDate(iso: string, locale: Locale) {
  return new Intl.DateTimeFormat(locale === "he" ? "he-IL" : "en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: TIME_ZONE,
  }).format(new Date(`${iso}T12:00:00Z`));
}

/** The page a LinkedIn "Credential URL" opens: who holds the certificate, for which course, when. */
export default async function CertificatePage({ params }: PageProps<"/[locale]/verify/[code]">) {
  const { locale: l, code } = await params;
  const locale = l as Locale;
  setRequestLocale(locale);
  const [t, cert] = await Promise.all([getTranslations("verify"), findCertificate(code)]);
  const clean = normalizeCertificateCode(code);

  return (
    <div className="mx-auto grid max-w-2xl gap-6 px-4 pt-12 pb-20 sm:px-8 lg:pt-16" data-testid="certificate">
      <p className="text-sm font-medium tracking-wide text-fg-subtle">{t("eyebrow")}</p>

      {cert ? (
        <section className={`${raisedPanelClass} grid gap-5 p-6 sm:p-8`} data-testid="certificate-verified">
          <span className="inline-flex w-fit items-center gap-2 rounded-full border border-border-accent bg-brand-purple/[0.1] px-3 py-1 text-sm font-semibold text-brand-purple-soft">
            <BadgeCheck aria-hidden className="size-4" />
            {t("verified")}
          </span>
          <div className="grid gap-1">
            <h1 className="text-[clamp(1.75rem,5vw,2.25rem)] leading-tight font-extrabold" dir="auto">
              {cert.full_name}
            </h1>
            <p className="text-fg-muted">{t("completed")}</p>
            <p className="mt-1 text-lg font-semibold text-fg" dir="ltr">
              {cert.course_title}
            </p>
          </div>
          <dl className="grid gap-4 border-t border-border pt-5 sm:grid-cols-3">
            <div className="grid gap-1">
              <dt className="text-xs tracking-wide text-fg-subtle">{t("issuer")}</dt>
              <dd className="font-medium">{cert.issuer}</dd>
            </div>
            <div className="grid gap-1">
              <dt className="text-xs tracking-wide text-fg-subtle">{t("date")}</dt>
              <dd className="font-medium">{formatDate(cert.issued_on, locale)}</dd>
            </div>
            <div className="grid gap-1">
              <dt className="text-xs tracking-wide text-fg-subtle">{t("codeLabel")}</dt>
              <dd className="font-mono font-medium" dir="ltr">
                {cert.code}
              </dd>
            </div>
          </dl>
        </section>
      ) : (
        <section className={`${raisedPanelClass} grid gap-4 p-6 sm:p-8`} data-testid="certificate-not-found">
          <span className="inline-flex w-fit items-center gap-2 rounded-full border border-destructive/40 px-3 py-1 text-sm font-semibold text-destructive">
            <CircleX aria-hidden className="size-4" />
            {t("notFoundTitle")}
          </span>
          <p className="text-fg">
            {t("notFoundBody")}{" "}
            <span className="font-mono" dir="ltr">
              {clean}
            </span>
          </p>
          <VerifyForm action={getPathname({ href: "/verify", locale })} label={t("codeLabel")} submit={t("submit")} initial={clean} />
        </section>
      )}

      <Link href="/verify" className="inline-flex min-h-11 w-fit items-center text-sm text-brand-purple-soft underline underline-offset-4 hover:text-fg">
        {t("another")}
      </Link>
    </div>
  );
}
