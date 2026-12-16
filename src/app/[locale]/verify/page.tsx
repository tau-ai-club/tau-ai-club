import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BadgeCheck } from "lucide-react";
import { getPathname, redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { normalizeCertificateCode } from "@/lib/certificates";
import { VerifyForm } from "@/components/certificates/verify-form";

export async function generateMetadata({ params }: PageProps<"/[locale]/verify">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "verify" });
  return { title: t("title"), description: t("lead") };
}

/**
 * Public certificate check: the code printed on a certificate ("Verify at tauaiclub.com").
 * A plain GET form (works without JavaScript): /verify?code=… sends on to /verify/<CODE>.
 */
export default async function VerifyPage({ params, searchParams }: PageProps<"/[locale]/verify">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const sp = await searchParams;
  const typed = typeof sp.code === "string" ? sp.code.trim() : "";
  if (typed) redirect({ href: `/verify/${encodeURIComponent(normalizeCertificateCode(typed))}`, locale });

  const t = await getTranslations("verify");
  return (
    <div className="mx-auto grid max-w-2xl gap-6 px-4 pt-12 pb-20 sm:px-8 lg:pt-16" data-testid="verify">
      <header className="grid gap-3">
        <BadgeCheck aria-hidden className="size-9 text-brand-purple-soft" />
        <h1 className="text-[clamp(1.625rem,5vw,2.125rem)] leading-[1.15] font-extrabold text-balance">{t("title")}</h1>
        <p className="max-w-[60ch] text-fg-muted">{t("lead")}</p>
      </header>
      <VerifyForm action={getPathname({ href: "/verify", locale })} label={t("codeLabel")} submit={t("submit")} />
    </div>
  );
}
