import { cn } from "@/lib/utils";
import type { TaskStatus } from "./types";

// 9×9 pixel glyphs on the logo's grid, like the file tiles: "#" lit, "+" dim (the logo block).
const STATUS: Record<TaskStatus, readonly string[]> = {
  // An empty box: to do.
  todo: ["#########", "#.......#", "#.......#", "#.......#", "#.......#", "#.......#", "#.......#", "#.......#", "#########"],
  // A half-filled box: in progress.
  doing: ["#########", "#.......#", "#+++....#", "#+++....#", "#+++....#", "#+++....#", "#+++....#", "#.......#", "#########"],
  // A box with a check: done.
  done: ["#########", "#.......#", "#.....#.#", "#....#..#", "#.#.#...#", "#..#....#", "#.......#", "#.......#", "#########"],
};

// Small line icons for the card's meta row. They take the text colour ("#" = currentColor).
const META = {
  late: ["...###...", "..#...#..", ".#..#..#.", "#...#...#", "#...#...#", "#.......#", ".#..#..#.", "..#...#..", "...###..."],
  due: ["#.#...#.#", "#########", "#.......#", "#+.+.+.+#", "#.......#", "#+.+.+.+#", "#.......#", "#########", "........."],
  comment: ["#########", "#.......#", "#.+++++.#", "#.......#", "#.+++...#", "#.......#", "#########", "##.......", "#........"],
  event: ["....#....", "...###...", "..#####..", ".#######.", "#########", ".#######.", "..#####..", "...###...", "....#...."],
} as const;
export type MetaIcon = keyof typeof META;

function Glyph({ rows, lit, dim, className }: { rows: readonly string[]; lit: string; dim: string; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 9 9" shapeRendering="crispEdges" className={cn("block shrink-0", className)}>
      {rows.flatMap((row, y) =>
        [...row].map((c, x) =>
          c === "." ? null : <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={c === "#" ? lit : dim} />,
        ),
      )}
    </svg>
  );
}

/** A status's pixel icon (brand purple). Decorative: always put the status's name next to it. */
export function StatusIcon({ status, className }: { status: TaskStatus; className?: string }) {
  return <Glyph rows={STATUS[status]} lit="var(--brand-purple)" dim="var(--logo-block)" className={cn("size-[18px]", className)} />;
}

/** A meta icon in the text colour; the event diamond stays brand purple. */
export function MetaGlyph({ icon, className }: { icon: MetaIcon; className?: string }) {
  const lit = icon === "event" ? "var(--brand-purple)" : "currentColor";
  return <Glyph rows={META[icon]} lit={lit} dim="var(--logo-block)" className={cn("size-3.5", className)} />;
}
