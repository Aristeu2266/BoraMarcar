import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDb } from "@/db";
import { validateSessionToken, type SessionUser } from "./session";

export const SESSION_COOKIE = "boramarcar_session";
export const BASE_PATH = "/boramarcar";

/** Cookie Secure sempre que o app é servido por HTTPS (produção); em http://localhost não. */
export function cookieOptions(expires: Date) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: (process.env.APP_URL ?? "").startsWith("https://"),
    path: BASE_PATH,
    expires,
  };
}

export async function setSessionCookie(token: string, expires: Date) {
  (await cookies()).set(SESSION_COOKIE, token, cookieOptions(expires));
}

export async function deleteSessionCookie() {
  (await cookies()).set(SESSION_COOKIE, "", { ...cookieOptions(new Date(0)), maxAge: 0 });
}

/** Sessão da requisição atual, validada uma vez por renderização (React cache). */
export const getCurrentSession = cache(async () => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return validateSessionToken(getDb(), token);
});

export type Member = SessionUser & { role: "member"; status: "approved" };

/** Para páginas e ações de membro: manda para o login, para a espera ou para o admin. */
export async function requireMember(): Promise<Member> {
  const current = await getCurrentSession();
  if (!current) redirect("/entrar");
  const { user } = current;
  if (user.role === "admin") redirect("/admin");
  if (user.status !== "approved") redirect("/aguardando");
  return user as Member;
}

export async function requireAdmin() {
  const current = await getCurrentSession();
  if (!current || current.user.role !== "admin") redirect("/entrar");
  return current;
}

/** IP do cliente, como o Caddy repassa em X-Forwarded-For. */
export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "local";
}
