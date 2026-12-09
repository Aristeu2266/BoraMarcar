"use server";

import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { signUp } from "@/domain/accounts";
import { runAction, str, type ActionState } from "@/lib/action";
import { clientIp, deleteSessionCookie, getCurrentSession, setSessionCookie } from "@/lib/auth/current";
import { checkSignupLimit, countSignup, passwordLogin, startSession } from "@/lib/auth/login";
import { invalidateSession } from "@/lib/auth/session";

/*
 * Server actions dos formulários de login e cadastro. As regras ficam em domain/accounts e
 * lib/auth/login, as mesmas usadas pela API (src/app/api/v1/auth).
 */

async function startCookieSession(userId: string) {
  const { token, expiresAt } = await startSession(userId);
  await setSessionCookie(token, expiresAt);
}

export async function loginAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  let destination = "/";
  const result = await runAction(async () => {
    const user = await passwordLogin(str(formData, "username"), str(formData, "password"), await clientIp());
    await startCookieSession(user.id);
    if (user.role === "admin") destination = "/admin";
  });
  if (result?.error) return result;
  redirect(destination);
}

export async function signUpAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const password = str(formData, "password");
  if (password !== str(formData, "confirm")) return { error: "As senhas não batem." };
  const ip = await clientIp();
  const result = await runAction(async () => {
    checkSignupLimit(ip);
    const user = await signUp(getDb(), {
      username: str(formData, "username"),
      displayName: str(formData, "displayName"),
      password,
    });
    countSignup(ip);
    await startCookieSession(user.id);
  });
  if (result?.error) return result;
  redirect("/");
}

export async function logoutAction() {
  const current = await getCurrentSession();
  if (current) await invalidateSession(getDb(), current.session.id);
  await deleteSessionCookie();
  redirect("/entrar");
}
