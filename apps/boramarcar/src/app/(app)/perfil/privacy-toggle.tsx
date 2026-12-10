"use client";

import { useState, useTransition } from "react";
import { updatePrivacyAction, type PrivacyField } from "@/app/actions/profile";
import { FormError } from "@/components/form-status";

/** Chave de privacidade que salva na hora (docs/adr/030 e 031). */
export function PrivacyToggle({ field, initial, label, hint }: { field: PrivacyField; initial: boolean; label: string; hint: string }) {
  const [on, setOn] = useState(initial);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  function toggle() {
    const next = !on;
    setOn(next);
    startTransition(async () => {
      const result = await updatePrivacyAction(field, next);
      if (result?.error) {
        setOn(!next);
        setError(result.error);
      }
    });
  }
  return (
    <div className="space-y-2">
      <label className="flex cursor-pointer items-start justify-between gap-4">
        <span>
          <span className="block text-sm font-semibold">{label}</span>
          <span className="block text-xs text-muted">{hint}</span>
        </span>
        <input type="checkbox" role="switch" checked={on} onChange={toggle} disabled={pending} className="mt-1 h-5 w-5 shrink-0 accent-accent" />
      </label>
      <FormError message={error} />
    </div>
  );
}
