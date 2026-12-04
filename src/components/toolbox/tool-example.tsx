import { cn } from "@/lib/utils";

const HEBREW = /[֐-׿]/;

/**
 * The example of an item, as text in a code-like box (look A: three dots, then the text). Members'
 * words are shown as plain text (React escapes them); the box takes the text's own direction
 * (`dir="auto"`), and Hebrew text uses the site's sans, never the pixel font.
 */
export function ToolExample({ text, large = false, className, label }: { text: string; large?: boolean; className?: string; label?: string }) {
  return (
    <figure
      className={cn("m-0 overflow-hidden rounded-xl border border-border-accent bg-bg-deep", className)}
      aria-label={label}
      data-testid="tool-example"
    >
      <div aria-hidden className="flex gap-1.5 border-b border-border bg-fg/[0.03] px-3 py-2">
        <i className="size-2 rounded-full bg-fg/20" />
        <i className="size-2 rounded-full bg-fg/20" />
        <i className="size-2 rounded-full bg-fg/20" />
      </div>
      <pre
        dir="auto"
        className={cn(
          "m-0 max-h-72 overflow-hidden px-3.5 py-3 text-start leading-[1.7] break-words whitespace-pre-wrap text-fg-muted",
          HEBREW.test(text) ? "font-sans" : "font-mono",
          large ? "max-h-none px-5 py-4 text-[0.9375rem]" : "text-[0.78rem]",
        )}
      >
        {text}
      </pre>
    </figure>
  );
}
