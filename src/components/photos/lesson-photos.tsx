import { getTranslations } from "next-intl/server";
import { ArrowUpRight, FolderOpen } from "lucide-react";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { createClient } from "@/lib/supabase/server";
import { getMeetingPhotos } from "@/lib/photos/meetings";
import { MeetingCollage } from "@/components/photos/meeting-collage";
import { updateDate } from "@/components/whats-new/update-tile";

/** The small collage on a lesson page shows this many photos; the rest are in "all meeting photos". */
const SHOWN = 5;

/**
 * "תמונות מהמפגש" at the bottom of a lecture or workshop page (DECISIONS 03.12, placement A): a small
 * collage of that meeting's photos, the Drive button, and a link to all meeting photos (the photos tab
 * of שיעורים, on this meeting). Members only: render it only with the members area on. Nothing at all
 * when the meeting has no photos and no Drive link. No photo count.
 */
export async function LessonPhotos({ eventId, slug, locale }: { eventId: string; slug: string; locale: Locale }) {
  const supabase = await createClient();
  const meeting = (await getMeetingPhotos(supabase, locale)).find((m) => m.id === eventId);
  if (!meeting || (meeting.photos.length === 0 && !meeting.drive)) return null;
  const [t, tp] = await Promise.all([getTranslations("content"), getTranslations("photos")]);
  const date = updateDate(meeting.starts_at, locale);

  return (
    <section aria-labelledby="lesson-photos-title" className="grid gap-1 border-t border-border pt-10" data-testid="lesson-photos">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div className="grid gap-1">
          <h2 id="lesson-photos-title" className="text-xl font-bold text-fg">
            {t("lessonPhotosTitle")}
          </h2>
          <p className="text-sm text-fg-subtle">
            {tp("meetingNo", { n: meeting.n })} · <bdi>{date}</bdi>
          </p>
        </div>
        <Link href={`/learn#photos-${slug}`} className="btn btn-ghost h-11 px-4 text-sm" data-testid="lesson-photos-all">
          {t("lessonPhotosAll")}
        </Link>
      </div>
      {meeting.photos.length > 0 && (
        <MeetingCollage photos={meeting.photos.slice(0, SHOWN)} number={meeting.n} date={date} title={meeting.title} drive={meeting.drive} />
      )}
      {meeting.drive && (
        <a href={meeting.drive} target="_blank" rel="noopener noreferrer" className="btn btn-primary mt-4 h-11 w-full px-5 text-sm sm:w-fit sm:justify-self-end" data-testid="lesson-photos-drive">
          <FolderOpen aria-hidden />
          {tp("driveFull")}
          <ArrowUpRight aria-hidden className="rtl:-scale-x-100" />
          <span className="sr-only"> {tp("newTab")}</span>
        </a>
      )}
    </section>
  );
}
