import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { getAdminAccess } from "@/lib/auth/viewer";

/**
 * A session's name or date on the attendance screens. It links to the event's admin page, which
 * only founders and the site owner may open; for the attendance job (DECISIONS 02.12) it is plain
 * text, so the screen has no link that ends in a 404. Same look, minus the hover underline.
 */
export async function EventLink({ id, className, title, children }: { id: string; className?: string; title?: string; children: ReactNode }) {
  const { full } = await getAdminAccess();
  if (!full) {
    return (
      <span className={className?.replace(/\s*hover:\S+/g, "")} title={title} data-testid="event-plain">
        {children}
      </span>
    );
  }
  return (
    <Link href={`/admin/events/${id}`} className={className} title={title}>
      {children}
    </Link>
  );
}
