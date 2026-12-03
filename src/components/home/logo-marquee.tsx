import { cn } from "@/lib/utils";

/**
 * The companies the club met with last year, as their official logos (wordmark versions) in one white
 * tone, drifting slowly (DECISIONS 03.12, look C). Pure markup and CSS, no JS: see `.logo-marquee` in
 * globals.css. Heights are set per logo so they look equal in weight.
 *   * Screen readers get each name once: the first set is a real list, the three copies that make the
 *     loop are hidden from them (aria-hidden, empty alt) and from the keyboard.
 *   * It pauses on hover and while it has focus (the group is a tab stop, so a keyboard user can stop
 *     it), and is a static wrapped row with prefers-reduced-motion.
 *   * It never makes the page scroll sideways: the track is clipped by its own box.
 */
export type Logo = { name: string; src: string; w: number; h: number; className: string };

export function LogoMarquee({ label, logos }: { label: string; logos: readonly Logo[] }) {
  const set = (copy: boolean) => (
    <ul
      className={cn("logo-marquee-set m-0 list-none p-0", copy && "logo-marquee-copy")}
      {...(copy ? { "aria-hidden": true } : { "aria-label": label })}
    >
      {logos.map((l) => (
        <li key={l.name} lang="en" className="flex flex-none items-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={l.src} alt={copy ? "" : l.name} width={l.w} height={l.h} decoding="async" className={l.className} />
        </li>
      ))}
    </ul>
  );
  return (
    <div
      className="logo-marquee rounded-sm py-1.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-purple"
      role="group"
      aria-label={label}
      tabIndex={0}
      data-testid="logo-marquee"
    >
      <div className="logo-marquee-track">
        {set(false)}
        {set(true)}
        {set(true)}
        {set(true)}
      </div>
    </div>
  );
}
