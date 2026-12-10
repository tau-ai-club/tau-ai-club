import { interestLabel } from "@/lib/members/interests";
import { cn } from "@/lib/utils";

/** A member's interests as read-only chips ("טיולים 🏔️"). Keys no longer on the list are skipped. */
export function InterestChips({ keys, locale, className }: { keys: string[] | null | undefined; locale: string; className?: string }) {
  const items = (keys ?? []).map((k) => interestLabel(k, locale)).filter((x) => x !== null);
  if (!items.length) return null;
  return (
    <ul className={cn("flex flex-wrap gap-2", className)} data-testid="interest-chips">
      {items.map((it) => (
        <li key={it.key} className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-border-accent bg-brand-purple/15 px-3 text-sm text-fg">
          {it.label}
          <span aria-hidden>{it.emoji}</span>
        </li>
      ))}
    </ul>
  );
}
