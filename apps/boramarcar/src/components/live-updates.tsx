"use client";

import { useEffect } from "react";
import { LIVE_DOM_EVENT, type LiveEvent } from "@/hooks/use-live";

function dispatch(detail: LiveEvent) {
  window.dispatchEvent(new CustomEvent(LIVE_DOM_EVENT, { detail }));
}

/**
 * Uma conexão Server-Sent Events por aba (docs/adr/020). Repassa cada mensagem como evento do
 * window, e quem se interessa (tela do rolê, tela inicial, chat, avisos) escuta com `useLive`.
 * O EventSource reconecta sozinho; ao voltar, manda "resync" para as telas buscarem o que perderam.
 */
export function LiveUpdates() {
  useEffect(() => {
    const source = new EventSource("/boramarcar/api/ao-vivo");
    let dropped = false;
    source.onmessage = (e) => {
      try {
        dispatch(JSON.parse(e.data) as LiveEvent);
      } catch {
        // mensagem inválida: ignora
      }
    };
    source.onerror = () => {
      dropped = true;
    };
    source.onopen = () => {
      if (dropped) dispatch({ t: "resync" });
      dropped = false;
    };
    // A aba volta a ficar visível (celular desbloqueado, por exemplo): garante que nada passou batido.
    const onVisible = () => document.visibilityState === "visible" && dispatch({ t: "resync" });
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      source.close();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  return null;
}
