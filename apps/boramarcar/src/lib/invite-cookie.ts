/**
 * Convite guardado quando alguém abre /convite/<código> sem estar logado. Depois do login ou do
 * cadastro (com senha ou Google), a tela inicial lê o cookie e mostra o modal "Entrar no grupo?".
 */
export const PENDING_INVITE_COOKIE = "boramarcar_convite";
export const PENDING_INVITE_MAX_AGE = 60 * 60; // 1 hora
