"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { GoogleButton, postGoogleToken } from "@/components/google-button";
import { FormError } from "@/components/form-status";

/**
 * Login e cadastro com Google nas telas de entrar e criar conta. Se a conta Google ainda não
 * existe no BoraMarcar, a mesma tela vira o "primeiro acesso": a pessoa escolhe o nome de usuário
 * e o nome de exibição, sem senha. O ID token fica só na memória da página (vale 1 hora).
 */
export function GoogleAuth({ clientId, children }: { clientId: string | null; children: React.ReactNode }) {
  const router = useRouter();
  const [firstAccess, setFirstAccess] = useState<{ idToken: string; username: string; displayName: string }>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function onCredential(idToken: string) {
    setError(undefined);
    setBusy(true);
    const result = await postGoogleToken("/auth/google", { idToken });
    if (result.error) {
      setBusy(false);
      setError(result.error);
      return;
    }
    if (result.data.situacao === "logado") {
      router.replace("/");
      return;
    }
    setBusy(false);
    setFirstAccess({ idToken, username: result.data.sugestao.usuario, displayName: result.data.sugestao.nome });
  }

  if (firstAccess) return <FirstAccessForm {...firstAccess} onCancel={() => setFirstAccess(undefined)} />;

  return (
    <div className="space-y-4">
      {children}
      {clientId && (
        <div className="space-y-3">
          <div className="flex items-center gap-3 text-xs text-muted">
            <span className="h-px flex-1 bg-border" />
            ou
            <span className="h-px flex-1 bg-border" />
          </div>
          <div aria-busy={busy}>
            <GoogleButton clientId={clientId} onCredential={onCredential} />
          </div>
          <FormError message={error} />
        </div>
      )}
    </div>
  );
}

function FirstAccessForm({
  idToken,
  username,
  displayName,
  onCancel,
}: {
  idToken: string;
  username: string;
  displayName: string;
  onCancel: () => void;
}) {
  const router = useRouter();
  const [error, setError] = useState<{ message: string; expired: boolean }>();
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(undefined);
    const result = await postGoogleToken("/auth/google", {
      idToken,
      usuario: form.get("username"),
      nome: form.get("displayName"),
    });
    if (result.error) {
      setPending(false);
      setError({ message: result.error, expired: result.code === "google_invalid" });
      return;
    }
    router.replace("/");
  }

  return (
    <form onSubmit={onSubmit} className="card space-y-4">
      <div>
        <h2 className="text-lg font-bold">Falta pouco!</h2>
        <p className="text-sm text-muted">Escolha como você vai aparecer para os amigos. Você vai entrar sempre com o Google, sem senha.</p>
      </div>
      <div>
        <label className="label" htmlFor="displayName">Como te chamam</label>
        <input id="displayName" name="displayName" className="input" defaultValue={displayName} maxLength={40} required />
      </div>
      <div>
        <label className="label" htmlFor="username">Usuário</label>
        <input
          id="username"
          name="username"
          className="input"
          defaultValue={username}
          autoCapitalize="none"
          pattern="[A-Za-z0-9_.]{3,24}"
          title="De 3 a 24 caracteres: letras sem acento, números, ponto e _"
          required
        />
        <p className="mt-1 text-xs text-muted">É por ele que os amigos vão te encontrar.</p>
      </div>
      <FormError message={error?.message} />
      {error?.expired ? (
        <button type="button" onClick={onCancel} className="btn-primary w-full">Entrar com o Google de novo</button>
      ) : (
        <button type="submit" disabled={pending} className="btn-primary w-full">{pending ? "Criando…" : "Criar conta"}</button>
      )}
      <button type="button" onClick={onCancel} className="btn-ghost w-full">Voltar</button>
    </form>
  );
}
