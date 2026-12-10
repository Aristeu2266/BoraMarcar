"use client";

import { useState, useTransition } from "react";
import { updatePrivacyAction } from "@/app/actions/profile";
import { FormError } from "@/components/form-status";

/** Chave que salva na hora: "Permitir que não amigos te convidem para um grupo". */
export function PrivacyToggle({ initial }: { initial: boolean }) {
  const [on, setOn] = useState(initial);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  function toggle() {
    const next = !on;
    setOn(next);
    startTransition(async () => {
      const result = await updatePrivacyAction(next);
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
          <span className="block text-sm font-semibold">Permitir que não amigos te convidem para um grupo</span>
          <span className="block text-xs text-muted">Desligado, só seus amigos conseguem te convidar pelo app. Links de convite continuam valendo.</span>
        </span>
        <input type="checkbox" role="switch" checked={on} onChange={toggle} disabled={pending} className="mt-1 h-5 w-5 shrink-0 accent-accent" />
      </label>
      <FormError message={error} />
    </div>
  );
}
