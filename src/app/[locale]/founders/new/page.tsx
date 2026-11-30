import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { routing, type Locale } from "@/i18n/routing";
import { Link } from "@/i18n/navigation";
import { authEnabled } from "@/lib/supabase/config";
import { requireFounder } from "@/lib/auth/viewer";
import { createClient } from "@/lib/supabase/server";
import { isTaskStatus } from "@/lib/founders";
import { TaskForm } from "@/components/founders";
import { createTask } from "../actions";
import { loadFoundersContext } from "../load";

export async function generateMetadata({ params }: PageProps<"/[locale]/founders/new">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "founders" });
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

/** A new founders' task; "?status=doing" starts it in that column. Founders only. */
export default async function NewFounderTaskPage({ params, searchParams }: PageProps<"/[locale]/founders/new">) {
  const { locale: lc } = await params;
  if (!hasLocale(routing.locales, lc)) notFound();
  const locale = lc as Locale;
  setRequestLocale(locale);
  if (!authEnabled()) notFound();
  const viewer = await requireFounder("/founders/new");
  const supabase = await createClient();
  if (!supabase) notFound();
  const [ctx, tb, sp] = await Promise.all([loadFoundersContext(supabase, locale, viewer.member.id), getTranslations("foundersBoard"), searchParams]);
  const status = isTaskStatus(sp.status) ? sp.status : "todo";
  const Back = locale === "he" ? ChevronRight : ChevronLeft;

  return (
    <div className="relative isolate">
      <div className="mx-auto grid max-w-3xl gap-6 px-4 pt-10 pb-20 sm:px-8 lg:pt-14">
        <Link href="/founders" className="inline-flex w-fit items-center gap-1 text-sm text-fg-muted hover:text-fg" data-testid="back-to-board">
          <Back aria-hidden className="size-4" />
          {tb("back")}
        </Link>
        <h1 className="text-[clamp(1.75rem,6vw,2.5rem)] leading-[1.1] font-extrabold text-fg">{tb("newTitle")}</h1>
        <TaskForm
          founders={ctx.founders}
          me={ctx.me}
          events={ctx.events}
          today={ctx.today}
          locale={locale}
          basePath="/founders"
          initialStatus={status}
          action={createTask}
        />
      </div>
    </div>
  );
}
