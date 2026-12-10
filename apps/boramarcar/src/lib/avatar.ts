/** Paleta de cores de fundo do avatar: todas com contraste bom para texto branco. */
export const AVATAR_COLORS = [
  "#dc2626", // vermelho
  "#ea580c", // laranja
  "#b45309", // âmbar
  "#4d7c0f", // verde-oliva
  "#15803d", // verde
  "#0f766e", // verde-azulado
  "#0369a1", // azul-céu
  "#1d4ed8", // azul
  "#6d28d9", // violeta
  "#a21caf", // fúcsia
  "#be123c", // rosa
  "#475569", // cinza-azulado
] as const;

export function randomAvatarColor(random: () => number = Math.random): string {
  return AVATAR_COLORS[Math.floor(random() * AVATAR_COLORS.length)];
}

export function isAvatarColor(value: string): boolean {
  return (AVATAR_COLORS as readonly string[]).includes(value);
}

/** "Ana Paula Souza" vira "AS"; "joão" vira "JO". */
export function initials(displayName: string): string {
  const words = displayName.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toLocaleUpperCase("pt-BR");
  const first = words[0][0];
  const last = words[words.length - 1][0];
  return (first + last).toLocaleUpperCase("pt-BR");
}

/** Cor do ícone de iniciais de um grupo: fixa, derivada do id (docs/adr/026). */
export function groupColor(groupId: string): string {
  let hash = 0;
  for (const ch of groupId) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}
