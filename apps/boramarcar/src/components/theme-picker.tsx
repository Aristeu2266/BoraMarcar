"use client";

import { useState } from "react";
import { THEME_COOKIE, type Theme } from "@/lib/theme";

const OPTIONS: { value: Theme; icon: string; label: string }[] = [
  { value: "dark", icon: "🌙", label: "Escuro" },
  { value: "light", icon: "☀️", label: "Claro" },
  { value: "system", icon: "🖥️", label: "Sistema" },
];

function applyTheme(value: Theme) {
  document.documentElement.dataset.theme = value;
  document.cookie = `${THEME_COOKIE}=${value}; path=/boramarcar; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
}

/**
 * Escolha do tema no perfil. Fica só no navegador (cookie de 1 ano), sem banco (docs/adr/018).
 * Troca o atributo no <html> na hora; o layout lê o cookie para os próximos carregamentos.
 */
export function ThemePicker({ initial }: { initial: Theme }) {
  const [theme, setTheme] = useState(initial);

  function choose(value: Theme) {
    applyTheme(value);
    setTheme(value);
  }

  return (
    <div className="grid grid-cols-3 gap-1 rounded-xl bg-surface-2 p-1" role="radiogroup" aria-label="Tema">
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={theme === o.value}
          onClick={() => choose(o.value)}
          className={`btn-sm rounded-lg font-semibold ${theme === o.value ? "bg-surface text-text shadow-sm" : "text-muted"}`}
        >
          <span aria-hidden>{o.icon}</span> {o.label}
        </button>
      ))}
    </div>
  );
}
