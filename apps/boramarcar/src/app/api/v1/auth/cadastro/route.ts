import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { getAccount, signUp } from "@/domain/accounts";
import { apiJson, apiUser, deliverSession, handleApi, readJson, text } from "@/lib/api";
import { clientIp } from "@/lib/auth/current";
import { checkSignupLimit, countSignup } from "@/lib/auth/login";

/** POST /api/v1/auth/cadastro: cria conta com usuário e senha, já ativa, e abre a sessão. */
export function POST(request: NextRequest) {
  return handleApi(request, async () => {
    const body = await readJson(request);
    const ip = await clientIp();
    checkSignupLimit(ip);
    const { id } = await signUp(getDb(), { username: text(body, "usuario"), displayName: text(body, "nome"), password: text(body, "senha") });
    countSignup(ip);
    const session = await deliverSession(body, id);
    return apiJson({ usuario: apiUser(await getAccount(getDb(), id)), ...session }, 201);
  });
}
