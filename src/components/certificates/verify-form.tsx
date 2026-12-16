import { inputClass, labelClass } from "@/components/admin/styles";

/** Plain GET form to /verify (server redirects to /verify/<CODE>), so it works without JavaScript. */
export function VerifyForm({ action, label, submit, initial = "" }: { action: string; label: string; submit: string; initial?: string }) {
  return (
    <form action={action} method="get" className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end" data-testid="verify-form">
      <label className={labelClass}>
        {label}
        <input
          name="code"
          required
          defaultValue={initial}
          dir="ltr"
          autoComplete="off"
          spellCheck={false}
          maxLength={20}
          placeholder="TAUAI-XXXX-XXXX"
          className={`${inputClass} h-12 font-mono text-base tracking-wider uppercase`}
        />
      </label>
      <button type="submit" className="btn btn-primary h-12 px-6">
        {submit}
      </button>
    </form>
  );
}
