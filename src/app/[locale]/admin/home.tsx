import "server-only";
import { getTranslations } from "next-intl/server";
import { ArrowLeft, ArrowRight, FileText } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { TIME_ZONE, type Locale } from "@/i18n/routing";
import { getAdminAccess } from "@/lib/auth/viewer";
import { createClient } from "@/lib/supabase/server";
import { getFounderPeople, isLate, type FounderTask } from "@/lib/founders";
import { israelToday } from "@/lib/initiatives";
import { loc } from "@/lib/event-format";
import { getManageHome, lateTasks, lectureSquares, myOpenTasks, type LectureSquare } from "@/lib/admin/home";
import { AdminHeader } from "@/components/admin/admin-header";
import { panelClass, panelTitle } from "@/components/admin/styles";
import { MyTiles, type Tile } from "@/components/admin/home/my-tiles";
import { MemberSquares } from "@/components/admin/home/member-squares";
import { OwnerSquare } from "@/components/founders/owner-bits";
import { MetaGlyph } from "@/components/founders/icons";
import { BidiText } from "@/components/events/bidi-text";
import { cn } from "@/lib/utils";
import { moveTask } from "./tasks/actions";
import { TASKS_PATH } from "./tasks/board";

const ddmm = (day: string) => `${day.slice(8, 10)}.${day.slice(5, 7)}`;
const israelDay = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(new Date(iso));
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const israelHour = () => Number(new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, hour: "2-digit", hourCycle: "h23" }).format(new Date()));

const SQUARE: Record<"done" | "doing" | "todo" | "late", string> = {
  done: "bg-brand-purple",
  doing: "bg-brand-purple-deep",
  todo: "bg-border-strong",
  late: "bg-destructive",
};

/**
 * The management area's home, idea 4 "squares" (DECISIONS 01.12; mock notes/founders-area-30-11/
 * ideas/4-pixels-*). On top "my tasks" as tiles you tap to mark done; for the site owner, read-only,
 * what's late with the founders instead. Under it the club in pixels: the next lecture's tasks, one
 * square per member against the rule of 6, and the initiatives waiting. The page has checked
 * access.board (founders and the owner); every read goes through RLS.
 */
export async function ManageHome({ locale, meId, firstName }: { locale: Locale; meId: string; firstName: string }) {
  const { founder } = await getAdminAccess();
  const supabase = await createClient();
  const [t, tb, ta, tf] = await Promise.all([getTranslations("manageHome"), getTranslations("foundersBoard"), getTranslations("admin"), getTranslations("founders")]);
  if (!supabase) return <AdminHeader title={ta("eyebrow")} alert={ta("errorGeneric")} />;
  const [data, people] = await Promise.all([getManageHome(supabase), getFounderPeople(supabase)]);
  const name = new Map(people.map((p) => [p.member_id, String(p.full_name ?? "").trim()]));
  const today = israelToday();
  const tasks = data.tasks ?? [];
  const Arrow = locale === "he" ? ArrowLeft : ArrowRight;
  const more = "inline-flex min-h-11 w-fit items-center gap-1.5 text-sm text-brand-purple-soft underline-offset-4 hover:text-fg hover:underline";

  const hour = israelHour();
  const title = founder
    ? t(hour < 12 ? "greetMorning" : hour < 18 ? "greetNoon" : "greetEvening", { name: firstName })
    : t("ownerTitle");

  const when = (task: FounderTask) => {
    const late = isLate(task, today);
    const day = task.due_on ? ddmm(task.due_on) : null;
    if (late) return `${t("late")} · ${day}`;
    if (task.status === "doing") return day ? `${t("doing")} · ${day}` : t("doing");
    if (task.due_on === today) return `${t("today")} · ${day}`;
    return day ?? t("noDate");
  };

  // Founder: their open tasks. Owner: what's late, whoever owns it.
  const mine = founder ? myOpenTasks(tasks, meId, today) : [];
  const late = founder ? [] : lateTasks(tasks, today);
  const open = tasks.filter((x) => x.status !== "done");
  const tiles: Tile[] = mine.slice(0, 4).map((x) => ({ id: x.id, title: x.title, status: x.status, late: isLate(x, today), when: when(x) }));

  // The next lecture: a square per task linked to it.
  const next = data.next;
  const squares: LectureSquare[] = next ? lectureSquares(tasks, next.id, today) : [];
  const red = squares.filter((s) => s.late);
  const doneCount = squares.filter((s) => s.status === "done").length;
  const days = next ? Math.max(0, daysBetween(today, israelDay(next.starts_at))) : 0;
  const squareLabel = (s: LectureSquare) => t(s.late ? "squareLate" : s.status === "done" ? "squareDone" : s.status === "doing" ? "squareDoing" : "squareTodo");
  const owners = (ids: string[]) => ids.map((id) => name.get(id) || tf("someone")).join(", ");

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8" data-testid="manage-home" data-view={founder ? "founder" : "owner"}>
      <AdminHeader
        title={title}
        body={t(founder ? "lead" : "ownerLead")}
        alert={data.error ? ta("errorGeneric") : null}
        action={
          founder ? (
            <Link href={`${TASKS_PATH}/new`} className="btn btn-primary h-11 px-4" data-testid="new-task">
              <span aria-hidden>＋</span>
              {tb("newTask")}
            </Link>
          ) : (
            <span className="inline-flex h-9 items-center rounded-full border border-border-strong px-3.5 text-sm text-fg-muted" data-testid="read-only">
              {tb("readOnly")}
            </span>
          )
        }
      />

      {/* Top: my tasks (a founder) or where it's stuck (the site owner). */}
      <section aria-labelledby="home-top" className="grid gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="home-top" className="m-0 flex items-center gap-2 text-xl font-bold text-fg">
            {t(founder ? "myTasks" : "stuckTitle")}
            {founder && (
              <span className="inline-grid h-7 min-w-7 place-items-center rounded-md border border-border-strong px-1.5 font-mono text-sm text-fg-muted">
                <bdi>{mine.length}</bdi>
              </span>
            )}
          </h2>
          <Link href={TASKS_PATH} className={more} data-testid="to-board">
            {t(founder ? "toBoard" : "toBoardRead")}
            <Arrow aria-hidden className="size-4" />
          </Link>
        </div>
        {founder ? (
          tiles.length ? (
            <>
              <MyTiles tiles={tiles} moveTask={moveTask} />
              {mine.length > tiles.length && <p className="m-0 text-sm text-fg-muted">{t("moreOnBoard", { n: mine.length - tiles.length })}</p>}
            </>
          ) : (
            <p className="m-0 text-fg-muted">{t("noMyTasks")}</p>
          )
        ) : (
          <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="late-tiles">
            {late.slice(0, 3).map((x) => (
              <li key={x.id}>
                <Link href={`${TASKS_PATH}/${x.id}`} className="grid min-h-36 content-start gap-2.5 rounded-lg border border-destructive/70 bg-bg-raised p-4 hover:border-destructive">
                  <span className="flex flex-wrap items-center gap-1.5 text-sm text-fg-muted">
                    {x.owners.map((id) => (
                      <OwnerSquare key={id} founder={{ id, name: name.get(id) || tf("someone") }} />
                    ))}
                    <span>{owners(x.owners)}</span>
                  </span>
                  <span className="text-[1.0625rem] leading-snug font-bold text-fg">{x.title}</span>
                  <span className="text-sm font-semibold text-destructive">{when(x)}</span>
                </Link>
              </li>
            ))}
            {late.length === 0 && <li className="col-span-2 self-center text-fg-muted lg:col-span-3">{t("noneLate")}</li>}
            <li className="grid min-h-36 content-start gap-1 rounded-lg border border-border-strong bg-bg-raised p-4">
              <span className="font-mono text-[2.25rem] leading-none font-medium text-fg">
                <bdi>{open.length}</bdi>
              </span>
              <span className="font-bold text-fg">{t("openTotal")}</span>
              <span className="text-sm text-fg-muted">{t("acrossFounders", { n: new Set(open.flatMap((x) => x.owners)).size })}</span>
            </li>
          </ul>
        )}
      </section>

      {/* The club in pixels. */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1fr)]">
        <section aria-labelledby="home-next" className={cn(panelClass, "grid content-start gap-4 p-4 sm:p-5")} data-testid="home-next">
          <h2 id="home-next" className={cn(panelTitle, "m-0 flex items-center gap-2")}>
            <MetaGlyph icon="event" className="size-4" />
            {t("nextTitle")}
            {next && <span className="font-normal text-fg-muted">· {t("inDays", { n: days })}</span>}
          </h2>
          {next ? (
            <>
              <p className="m-0 text-sm font-semibold text-fg">
                <bdi dir="ltr" className="font-mono text-[0.8125rem] font-normal text-fg-muted">
                  {ddmm(israelDay(next.starts_at))}
                </bdi>{" "}
                <BidiText text={loc(next, "title", locale) ?? next.slug} />
              </p>
              {squares.length ? (
                <>
                  <ul aria-label={t("lectureList")} className="flex flex-wrap gap-1.5" data-testid="lecture-squares">
                    {squares.map((s) => (
                      <li key={s.id} title={`${s.title}: ${squareLabel(s)}`} className={cn("size-8 rounded-[3px]", SQUARE[s.late ? "late" : s.status])} data-state={s.late ? "late" : s.status}>
                        <span className="sr-only">
                          {s.title}: {squareLabel(s)}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className="m-0 text-sm text-fg-muted">
                    {t("lectureDone", { done: doneCount, total: squares.length })}
                    {red.length > 0 && (
                      <>
                        {" · "}
                        <span className="text-destructive">{t("lectureRed", { list: red.map((s) => `${s.title} (${owners(s.owners)})`).join(", ") })}</span>
                      </>
                    )}
                  </p>
                </>
              ) : (
                <p className="m-0 text-sm text-fg-muted">{t("noLectureTasks")}</p>
              )}
              <Link href={`/admin/events/${next.id}`} className={more}>
                {t("toLecture")}
                <Arrow aria-hidden className="size-4" />
              </Link>
            </>
          ) : (
            <p className="m-0 text-fg-muted">{t("noNext")}</p>
          )}
        </section>

        <section aria-labelledby="home-att" className={cn(panelClass, "grid content-start gap-4 p-4 sm:p-5")} data-testid="home-attendance">
          <h2 id="home-att" className={cn(panelTitle, "m-0")}>
            {t("attTitle", { n: data.members.length })}
          </h2>
          <MemberSquares members={data.members} locale={locale} />
        </section>

        <section aria-labelledby="home-ini" className={cn(panelClass, "grid content-start gap-3 p-4 sm:p-5")} data-testid="home-initiatives">
          <h2 id="home-ini" className={cn(panelTitle, "m-0")}>
            {t("iniTitle")}
          </h2>
          {data.initiatives.length ? (
            <ul className="grid gap-2.5">
              {data.initiatives.slice(0, 3).map((i, n) => (
                <li key={i.id}>
                  <Link
                    href="/admin/initiatives"
                    className={cn(
                      "flex min-h-16 items-center gap-3 rounded-lg border bg-bg-deep px-3.5 py-2.5 hover:border-brand-purple",
                      n === 0 ? "border-2 border-brand-purple/80" : "border-border-strong",
                    )}
                  >
                    <FileText aria-hidden className="size-7 shrink-0 text-fg-muted" />
                    <span className="grid min-w-0 gap-0.5">
                      <span className="truncate font-bold text-fg">
                        <BidiText text={loc(i, "title", locale) ?? t("iniUntitled")} />
                      </span>
                      <span className="text-sm text-fg-muted">{t("waited", { n: Math.max(0, daysBetween(israelDay(i.submitted_at), today)) })}</span>
                    </span>
                  </Link>
                </li>
              ))}
              {data.initiatives.length > 3 && (
                <li>
                  <Link href="/admin/initiatives" className={more}>
                    {t("iniMore", { n: data.initiatives.length - 3 })}
                    <Arrow aria-hidden className="size-4" />
                  </Link>
                </li>
              )}
            </ul>
          ) : (
            <p className="m-0 text-fg-muted">{t("iniNone")}</p>
          )}
        </section>
      </div>
    </div>
  );
}
