import { cn } from "@/lib/utils";
import { initialOf, toneOf } from "./logic";
import type { Founder } from "./types";

const TONE = { 1: "bg-brand-purple-deep", 2: "bg-logo-indigo", 3: "bg-logo-block", 4: "bg-surface-hover" } as const;

/**
 * A founder's square: their photo, or the first letter on a stable tone. Decorative (the name is
 * always said next to it or in a hidden label). A plain <img>, not next/image: member photos are
 * private signed URLs and must not land in the shared image cache (as in member-avatar.tsx).
 */
export function OwnerSquare({ founder, className }: { founder: Founder; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("inline-grid size-7 shrink-0 place-items-center overflow-hidden rounded-sm text-xs font-semibold text-fg", TONE[toneOf(founder.id)], className)}
    >
      {founder.photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={founder.photo} alt="" width={28} height={28} className="size-full object-cover" referrerPolicy="no-referrer" />
      ) : (
        initialOf(founder.name)
      )}
    </span>
  );
}

/**
 * The owners on a card: their squares, and the name when there's one. The full list is in a
 * visually hidden span, so a screen reader hears every name.
 */
export function Owners({ owners, label }: { owners: readonly Founder[]; label: string }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-[3px]">
      {owners.map((o) => (
        <OwnerSquare key={o.id} founder={o} />
      ))}
      {owners.length === 1 ? <span className="ms-1.5 truncate text-fg-muted">{owners[0].name}</span> : null}
      <span className="sr-only">
        {label}: {owners.map((o) => o.name).join(", ")}
      </span>
    </span>
  );
}
