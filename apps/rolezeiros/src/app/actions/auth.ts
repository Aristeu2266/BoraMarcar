"use server";

import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { authenticate, signUp } from "@/domain/accounts";
import { DomainError } from "@/domain/errors";
import { runAction, str, type ActionState } from "@/lib/action";
import { clientIp, deleteSessionCookie, getCurrentSession, setSessionCookie } from "@/lib/auth/current";
import { adminLimiter, loginLimiter } from "@/lib/auth/rate-limit";
import { createSession, generateSessionToken, invalidateSession } from "@/lib/auth/session";

async function startSession(userId: string) {
  const token = generateSessionToken();
  const session = await createSession(getDb(), token, userId);
  await setSessionCookie(token, session.expiresAt);
}

export async function loginAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const username = str(formData, "username").trim().toLowerCase();
  const password = str(formData, "password");
  const ip = await clientIp();
  const limiter = username === "admin" ? adminLimiter : loginLimiter;
  const keys = [`u:${username}`, `ip:${ip}`];

  const wait = Math.max(...keys.map((k) => limiter.retryAfter(k)));
  if (wait > 0) {
    return { error: `Muitas tentativas. Tente de novo em ${Math.ceil(wait / 60000)} min.` };
  }

  let destination = "/";
  const result = await runAction(async () => {
    try {
      const user = await authenticate(getDb(), username, password);
      keys.forEach((k) => limiter.reset(k));
      await startSession(user.id);
      destination = user.role === "admin" ? "/admin" : user.status === "approved" ? "/" : "/aguardando";
    } catch (error) {
      if (error instanceof DomainError && error.code === "invalid_credentials") keys.forEach((k) => limiter.hit(k));
      throw error;
    }
  });
  if (result?.error) return result;
  redirect(destination);
}

export async function signUpAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const password = str(formData, "password");
  if (password !== str(formData, "confirm")) return { error: "As senhas não batem." };
  let userId = "";
  const result = await runAction(async () => {
    const user = await signUp(getDb(), {
      username: str(formData, "username"),
      displayName: str(formData, "displayName"),
      password,
    });
    userId = user.id;
  });
  if (result?.error) return result;
  await startSession(userId);
  redirect("/aguardando");
}

export async function logoutAction() {
  const current = await getCurrentSession();
  if (current) await invalidateSession(getDb(), current.session.id);
  await deleteSessionCookie();
  redirect("/entrar");
}
