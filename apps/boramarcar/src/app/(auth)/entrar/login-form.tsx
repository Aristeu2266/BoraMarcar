"use client";

import Link from "next/link";
import { loginAction } from "@/app/actions/auth";
import { FormError } from "@/components/form-status";
import { SubmitButton } from "@/components/submit-button";
import { useFormAction } from "@/hooks/use-form-action";

export function LoginForm() {
  const { state, pending, formProps } = useFormAction(loginAction);
  return (
    <form {...formProps} className="card space-y-4">
      <div>
        <label className="label" htmlFor="username">Usuário</label>
        <input id="username" name="username" className="input" autoComplete="username" autoCapitalize="none" required />
      </div>
      <div>
        <label className="label" htmlFor="password">Senha</label>
        <input id="password" name="password" type="password" className="input" autoComplete="current-password" required />
      </div>
      <FormError message={state?.error} />
      <SubmitButton pending={pending} className="btn-primary w-full" pendingText="Entrando…">Entrar</SubmitButton>
      <p className="text-center text-sm text-muted">
        Ainda não tem conta?{" "}
        <Link href="/cadastro" className="font-semibold text-accent">Criar conta</Link>
      </p>
      <p className="text-center text-xs text-muted">Esqueceu a senha? Peça para o admin gerar uma nova.</p>
    </form>
  );
}
