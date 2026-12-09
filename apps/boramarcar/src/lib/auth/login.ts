import "server-only";
import { getDb } from "@/db";
import { authenticate, ADMIN_USERNAME } from "@/domain/accounts";
import { fail } from "@/domain/errors";
import { createSession, generateSessionToken } from "./session";
import { adminLimiter, googleLimiter, loginLimiter, signupLimiter, type RateLimiter } from "./rate-limit";

/*
 * Peças de login usadas pelas server actions do site e pelas rotas da API (docs/adr/025),
 * para que os dois caminhos tenham os mesmos limites de tentativas.
 */

function assertNotLimited(limiter: RateLimiter, keys: string[]) {
  const wait = Math.max(...keys.map((k) => limiter.retryAfter(k)));
  if (wait > 0) fail("too_many_attempts", `Muitas tentativas. Tente de novo em ${Math.ceil(wait / 60000)} min.`);
}

/** Login com usuário e senha, com limite por usuário e por IP (mais duro para o admin). */
export async function passwordLogin(usernameInput: string, password: string, ip: string) {
  const username = usernameInput.trim().toLowerCase();
  const limiter = username === ADMIN_USERNAME ? adminLimiter : loginLimiter;
  const keys = [`u:${username}`, `ip:${ip}`];
  assertNotLimited(limiter, keys);
  // Conta a tentativa antes do hash (que é lento): requisições em paralelo não furam o limite.
  keys.forEach((k) => limiter.hit(k));
  const user = await authenticate(getDb(), username, password);
  keys.forEach((k) => limiter.reset(k));
  return user;
}

/** Cadastro (com senha ou Google): no máximo alguns por hora por IP, contra robôs. */
export function checkSignupLimit(ip: string) {
  assertNotLimited(signupLimiter, [`ip:${ip}`]);
}

export function countSignup(ip: string) {
  signupLimiter.hit(`ip:${ip}`);
}

/** Chamadas ao login com Google (cada uma verifica um token): limite por IP. */
export function checkGoogleLimit(ip: string) {
  assertNotLimited(googleLimiter, [`ip:${ip}`]);
  googleLimiter.hit(`ip:${ip}`);
}

export async function startSession(userId: string) {
  const token = generateSessionToken();
  const session = await createSession(getDb(), token, userId);
  return { token, expiresAt: session.expiresAt };
}
