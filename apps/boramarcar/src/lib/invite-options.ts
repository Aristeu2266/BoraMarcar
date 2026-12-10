/* Opções do link de convite, iguais às do Discord e na mesma ordem (docs/adr/029). Sem dependências: a tela também usa. */

/** "Expira após", na ordem da tela. seconds null = nunca. */
export const INVITE_EXPIRY = [
  { key: "nunca", seconds: null, label: "Nunca" },
  { key: "30d", seconds: 30 * 86_400, label: "30 dias" },
  { key: "7d", seconds: 7 * 86_400, label: "7 dias" },
  { key: "1d", seconds: 86_400, label: "1 dia" },
  { key: "12h", seconds: 12 * 3_600, label: "12 horas" },
  { key: "6h", seconds: 6 * 3_600, label: "6 horas" },
  { key: "1h", seconds: 3_600, label: "1 hora" },
  { key: "30min", seconds: 30 * 60, label: "30 minutos" },
] as const;
export type InviteExpiry = (typeof INVITE_EXPIRY)[number]["key"];
export const DEFAULT_EXPIRY: InviteExpiry = "7d";

/** "Número máximo de usos", na ordem da tela. null = ilimitado. */
export const INVITE_MAX_USES = [null, 100, 50, 25, 10, 5, 1] as const;
export type InviteMaxUses = (typeof INVITE_MAX_USES)[number];

export function maxUsesLabel(n: InviteMaxUses | number | null) {
  return n === null ? "Ilimitado" : `${n} ${n === 1 ? "uso" : "usos"}`;
}
