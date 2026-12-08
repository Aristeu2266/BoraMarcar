"use client";

import Link from "next/link";
import { signUpAction } from "@/app/actions/auth";
import { FormError } from "@/components/form-status";
import { SubmitButton } from "@/components/submit-button";
import { useFormAction } from "@/hooks/use-form-action";

export function SignUpForm() {
  const { state, pending, formProps } = useFormAction(signUpAction);
  return (
    <form {...formProps} className="card space-y-4">
      <div>
        <label className="label" htmlFor="displayName">Como te chamam</label>
        <input id="displayName" name="displayName" className="input" maxLength={40} placeholder="Ex.: Zé Carlos" required />
      </div>
      <div>
        <label className="label" htmlFor="username">Usuário</label>
        <input
          id="username"
          name="username"
          className="input"
          autoComplete="username"
          autoCapitalize="none"
          pattern="[A-Za-z0-9_.]{3,24}"
          title="De 3 a 24 caracteres: letras sem acento, números, ponto e _"
          placeholder="ze.carlos"
          required
        />
        <p className="mt-1 text-xs text-muted">É o que você vai usar para entrar. Sem e-mail.</p>
      </div>
      <div>
        <label className="label" htmlFor="password">Senha</label>
        <input id="password" name="password" type="password" className="input" autoComplete="new-password" minLength={8} required />
      </div>
      <div>
        <label className="label" htmlFor="confirm">Repita a senha</label>
        <input id="confirm" name="confirm" type="password" className="input" autoComplete="new-password" minLength={8} required />
      </div>
      <FormError message={state?.error} />
      <SubmitButton pending={pending} className="btn-primary w-full" pendingText="Criando…">Criar conta</SubmitButton>
      <p className="text-center text-sm text-muted">
        Já tem conta? <Link href="/entrar" className="font-semibold text-accent">Entrar</Link>
      </p>
    </form>
  );
}
