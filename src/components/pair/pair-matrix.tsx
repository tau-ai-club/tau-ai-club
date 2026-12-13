import { panelClass, cn } from "@/components/pair/site-ui";

type Person = { id: string; full_name: string };

/**
 * pAIr's who-met-whom grid (✓ met once, a number for more), from `sm` up; phones get Yair's
 * one-line-per-member list instead (matrix/page.tsx, PR 3). Where the grid shows and is wider than
 * the screen, it scrolls inside its own box, never the page. The box is `relative` on purpose: each
 * cell's screen-reader label is `sr-only` (position: absolute), and without a positioned ancestor
 * inside the box those labels were placed against the page and pushed it sideways (QA, pAIr PR 2, a6).
 */
export function PairMatrix({
  people,
  count,
  same = () => false,
  labels,
}: {
  people: Person[];
  count: (a: string, b: string) => number;
  /** Same program and year, counted as met without a chat (Yair, 29.11): shown as "=". */
  same?: (a: string, b: string) => boolean;
  labels: {
    caption: string;
    cell: (a: string, b: string, n: number) => string;
    cellNot: (a: string, b: string) => string;
    cellSame?: (a: string, b: string) => string;
  };
}) {
  const first = (n: string) => n.split(/\s+/)[0];
  const stickyCell = "sticky start-0 z-10 border-b border-border bg-bg [background-image:linear-gradient(var(--surface),var(--surface))]";
  return (
    <div className={cn(panelClass, "relative hidden max-w-full overflow-x-auto overscroll-x-contain sm:block")} data-testid="pair-matrix-scroll">
      <table className="border-separate border-spacing-0 text-sm" data-testid="pair-matrix" data-copy="data">
        <caption className="sr-only">{labels.caption}</caption>
        <thead>
          <tr>
            <td className={stickyCell} />
            {people.map((p) => (
              <th key={p.id} scope="col" title={p.full_name} className="border-b border-border px-2 py-2.5 text-xs font-medium whitespace-nowrap text-fg-subtle">
                {first(p.full_name)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {people.map((r) => (
            <tr key={r.id}>
              <th scope="row" className={cn(stickyCell, "px-3 py-2 text-start font-medium whitespace-nowrap text-fg")}>
                {r.full_name}
              </th>
              {people.map((c) => {
                if (r.id === c.id) return <td key={c.id} className="border-b border-border bg-bg-deep" aria-hidden />;
                const eq = same(r.id, c.id);
                const k = eq ? 0 : count(r.id, c.id);
                const label = eq
                  ? (labels.cellSame ?? labels.cellNot)(r.full_name, c.full_name)
                  : k
                    ? labels.cell(r.full_name, c.full_name, k)
                    : labels.cellNot(r.full_name, c.full_name);
                return (
                  <td
                    key={c.id}
                    title={label}
                    className={cn("border-b border-border px-2 py-2 text-center font-mono", k > 1 ? "bg-brand-purple text-on-purple" : k ? "bg-brand-purple/25 text-fg" : eq ? "bg-surface text-fg-muted" : "")}
                  >
                    <span aria-hidden>{eq ? "=" : k > 1 ? k : k ? "✓" : ""}</span>
                    <span className="sr-only">{label}</span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
