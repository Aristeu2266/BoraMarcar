"use client";

import { useEffect, useRef } from "react";

/** Mensagem repassada pelo <LiveUpdates>; "resync" = a conexão voltou e algo pode ter passado batido. */
export type LiveEvent =
  | { t: "event"; id: string }
  | { t: "chat"; id: string }
  | { t: "calendar" }
  | { t: "notice" }
  | { t: "resync" };

export const LIVE_DOM_EVENT = "boramarcar:ao-vivo";

/** Escuta as mensagens em tempo real (docs/adr/020). O handler mais recente é sempre o usado. */
export function useLive(handler: (event: LiveEvent) => void) {
  const ref = useRef(handler);
  useEffect(() => {
    ref.current = handler;
  });
  useEffect(() => {
    const listener = (e: Event) => ref.current((e as CustomEvent<LiveEvent>).detail);
    window.addEventListener(LIVE_DOM_EVENT, listener);
    return () => window.removeEventListener(LIVE_DOM_EVENT, listener);
  }, []);
}
