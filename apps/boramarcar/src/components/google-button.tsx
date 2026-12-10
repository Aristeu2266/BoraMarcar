"use client";

import Script from "next/script";
import { useCallback, useEffect, useRef } from "react";

/*
 * Botão oficial "Entrar com o Google" (Google Identity Services, docs/adr/024).
 * O Google abre um popup e devolve um ID token (JWT) no callback; quem usa o botão
 * manda esse token para a API, que confere a assinatura no servidor.
 */

interface GoogleIdApi {
  initialize(options: { client_id: string; callback: (response: { credential: string }) => void; ux_mode?: "popup" }): void;
  renderButton(
    parent: HTMLElement,
    options: { theme?: string; size?: string; text?: string; shape?: string; width?: number; locale?: string; logo_alignment?: string },
  ): void;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleIdApi } };
  }
}

export function GoogleButton({
  clientId,
  text = "continue_with",
  onCredential,
}: {
  clientId: string;
  text?: "signin_with" | "signup_with" | "continue_with";
  onCredential: (idToken: string) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  // O callback do Google é registrado uma vez; a ref mantém a versão mais nova da função.
  const callback = useRef(onCredential);
  useEffect(() => {
    callback.current = onCredential;
  }, [onCredential]);

  const render = useCallback(() => {
    const google = window.google?.accounts.id;
    const parent = container.current;
    if (!google || !parent) return;
    google.initialize({ client_id: clientId, ux_mode: "popup", callback: (r) => callback.current(r.credential) });
    google.renderButton(parent, {
      theme: "outline",
      size: "large",
      shape: "pill",
      text,
      locale: "pt-BR",
      logo_alignment: "center",
      // O botão do Google tem largura fixa em px (máximo 400): usa a largura do espaço disponível.
      width: Math.min(400, Math.max(200, parent.offsetWidth)),
    });
  }, [clientId, text]);

  return (
    <>
      <Script src="https://accounts.google.com/gsi/client" strategy="afterInteractive" onReady={render} />
      {/*
        O botão vem num iframe do Google com color-scheme claro. Numa página com color-scheme
        escuro, o navegador pinta o fundo do iframe de branco (o "quadrado" em volta do botão).
        Com o mesmo color-scheme do iframe, o fundo fica transparente.
      */}
      <div ref={container} className="flex min-h-11 w-full justify-center [color-scheme:light]" />
    </>
  );
}

/** Chama a API com o token do Google e devolve o JSON, ou a mensagem de erro pronta para a tela. */
export async function postGoogleToken(path: string, body: Record<string, unknown>) {
  try {
    const res = await fetch(`/boramarcar/api/v1${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) return { error: (data?.mensagem as string) ?? "Não deu certo. Tente de novo.", code: data?.erro as string };
    return { data };
  } catch {
    return { error: "Sem conexão. Tente de novo." };
  }
}
