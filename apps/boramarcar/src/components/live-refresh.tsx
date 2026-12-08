"use client";

import { useRouter } from "next/navigation";
import { useRef } from "react";
import { useLive, type LiveEvent } from "@/hooks/use-live";

/**
 * Recarrega os dados da página (router.refresh, que refaz só os componentes de servidor e mantém o
 * estado da tela, como formulários abertos) quando chega uma mudança que ela mostra.
 * - `eventId`: tela de um rolê, reage só àquele rolê;
 * - sem `eventId`: tela inicial, reage a qualquer rolê e ao calendário.
 */
export function LiveRefresh({ eventId }: { eventId?: string }) {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useLive((e: LiveEvent) => {
    const relevant =
      e.t === "resync" || (eventId ? e.t === "event" && e.id === eventId : e.t === "event" || e.t === "calendar");
    if (!relevant) return;
    // Junta rajadas (vários votos em sequência) numa recarga só.
    clearTimeout(timer.current);
    timer.current = setTimeout(() => router.refresh(), 150);
  });
  return null;
}
