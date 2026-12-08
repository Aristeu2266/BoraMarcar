"use client";

import { useFormStatus } from "react-dom";

/**
 * Botão de envio que mostra "Enviando…" enquanto a action roda. Formulários ligados por
 * `useFormAction` passam `pending`; os que usam `<form action>` direto caem no `useFormStatus`.
 */
export function SubmitButton({
  children,
  pendingText,
  pending: pendingProp,
  className = "btn-primary",
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { pendingText?: string; pending?: boolean }) {
  const status = useFormStatus();
  const pending = pendingProp ?? status.pending;
  return (
    <button type="submit" className={className} disabled={pending || rest.disabled} {...rest}>
      {pending ? (pendingText ?? "Enviando…") : children}
    </button>
  );
}
