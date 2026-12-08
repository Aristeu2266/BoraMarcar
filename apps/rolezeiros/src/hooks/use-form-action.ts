"use client";

import { startTransition, useActionState, useEffect, useRef } from "react";
import type { ActionState } from "@/lib/action";

/**
 * Liga um formulário a uma server action sem que o React limpe os campos depois do envio.
 *
 * Com `<form action={...}>`, o React 19 reseta o formulário sempre que a action termina, inclusive
 * quando ela devolve um erro: a pessoa perdia tudo o que tinha digitado. Aqui o envio passa por
 * `onSubmit` + `startTransition`, que não dispara esse reset. Quando o formulário deve ser limpo
 * depois de dar certo (troca de senha, nova proposta), use `resetOnOk`.
 */
export function useFormAction(
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>,
  { resetOnOk = false }: { resetOnOk?: boolean } = {},
) {
  const [state, dispatch, pending] = useActionState(action, undefined);
  const ref = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (resetOnOk && state?.ok) ref.current?.reset();
  }, [state, resetOnOk]);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => dispatch(formData));
  }

  return { state, pending, formProps: { ref, onSubmit } };
}
