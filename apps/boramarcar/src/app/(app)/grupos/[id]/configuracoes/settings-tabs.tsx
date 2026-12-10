"use client";

import { useState, type ReactNode } from "react";

export interface SettingsSection {
  key: string;
  title: string;
  column: "left" | "right";
  content: ReactNode;
  /** Botão na linha do título, alinhado à direita. */
  action?: ReactNode;
}

/**
 * Configurações do grupo: abas no celular; na tela grande, as seções em 2 colunas
 * (Geral e Permissões à esquerda; Convites e Membros à direita).
 */
export function SettingsTabs({ sections }: { sections: SettingsSection[] }) {
  const [active, setActive] = useState(sections[0]?.key);
  const column = (side: "left" | "right") =>
    sections
      .filter((s) => s.column === side)
      .map((s) => (
        <section key={s.key} aria-labelledby={`sec-${s.key}`} className={`card space-y-4 ${active === s.key ? "" : "hidden"} lg:block`}>
          <div className="flex min-h-9 items-center justify-between gap-3">
            <h2 id={`sec-${s.key}`} className="text-lg font-bold">{s.title}</h2>
            {s.action}
          </div>
          {s.content}
        </section>
      ));
  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Seções" className="flex gap-1 overflow-x-auto rounded-xl bg-surface-2 p-1 lg:hidden">
        {sections.map((s) => (
          <button
            key={s.key}
            type="button"
            role="tab"
            aria-selected={active === s.key}
            onClick={() => setActive(s.key)}
            className={`btn-sm flex-1 rounded-lg font-semibold ${active === s.key ? "bg-surface text-text shadow-sm" : "text-muted"}`}
          >
            {s.title}
          </button>
        ))}
      </div>
      <div className="space-y-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6 lg:space-y-0">
        <div className="space-y-4 lg:space-y-6">{column("left")}</div>
        <div className="space-y-4 lg:space-y-6">{column("right")}</div>
      </div>
    </div>
  );
}
