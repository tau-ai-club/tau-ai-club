import "server-only";
import { createPublicClient } from "@/lib/supabase/public";

export type VerifiedCertificate = {
  code: string;
  full_name: string;
  course_title: string;
  issuer: string;
  issued_on: string; // yyyy-mm-dd
};

/** "tauai-8vte-fwk2", "TAUAI8VTEFWK2", " TAUAI-8VTE-FWK2 " → "TAUAI-8VTE-FWK2". Anything else is returned cleaned. */
export function normalizeCertificateCode(input: string): string {
  let raw = input;
  try {
    raw = decodeURIComponent(input);
  } catch {
    // keep as is
  }
  const s = raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20);
  const body = s.startsWith("TAUAI") ? s.slice(5) : s;
  if (body.length !== 8) return s;
  return `TAUAI-${body.slice(0, 4)}-${body.slice(4)}`;
}

export const CERTIFICATE_CODE_RE = /^TAUAI-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

/** Fake holder for local/QA runs without Supabase (USE_FIXTURES=1). Not a real person. */
const FIXTURE: VerifiedCertificate = {
  code: "TAUAI-DEMO-0001",
  full_name: "Demo Student",
  course_title: "Agentic Software Development with Claude Code",
  issuer: "TAU AI Club",
  issued_on: "2026-12-16",
};

function fixturesMode() {
  return process.env.USE_FIXTURES === "1" && process.env.VERCEL_ENV !== "production";
}

/** The one certificate with this exact code, or null (unknown, revoked, malformed or DB unavailable). */
export async function findCertificate(input: string): Promise<VerifiedCertificate | null> {
  const code = normalizeCertificateCode(input);
  if (!CERTIFICATE_CODE_RE.test(code)) return null;
  if (fixturesMode()) return code === FIXTURE.code ? FIXTURE : null;

  const supabase = createPublicClient();
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("verify_certificate", { p_code: code });
  if (error) {
    console.error("[certificates] verify_certificate failed", error.message);
    return null;
  }
  const row = (data as VerifiedCertificate[] | null)?.[0];
  return row ?? null;
}
