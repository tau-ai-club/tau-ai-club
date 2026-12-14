import { readFileSync } from "node:fs";
import { join } from "node:path";

// The summit landing page ("The Builders Generation") is one static file:
// public/summit/index.html (+ public/summit/img/). To update it, replace those and rebuild.
// Built once at build time. Relative `img/...` paths are pointed at /summit/img/ here,
// so the file can be swapped as-is from the design folder.
export const dynamic = "force-static";

export function GET() {
  const html = readFileSync(join(process.cwd(), "public", "summit", "index.html"), "utf8").replace(
    /(\s(?:src|href|poster)=["'])img\//g,
    (_m, pre: string) => `${pre}/summit/img/`,
  );
  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}
