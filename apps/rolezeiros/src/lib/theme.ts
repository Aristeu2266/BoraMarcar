/** Tema da interface (docs/adr/018). Guardado num cookie para o servidor já mandar o HTML certo. */
export const THEMES = ["dark", "light", "system"] as const;
export type Theme = (typeof THEMES)[number];

export const THEME_COOKIE = "tema";
export const DEFAULT_THEME: Theme = "dark";

/** Cor da barra do navegador no celular, igual ao fundo de cada tema. */
export const THEME_COLOR = { light: "#fbf7f2", dark: "#121212" } as const;

export function parseTheme(value: string | undefined): Theme {
  return THEMES.includes(value as Theme) ? (value as Theme) : DEFAULT_THEME;
}
