import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { getAccount, googleLogin, signUpWithGoogle } from "@/domain/accounts";
import { apiJson, apiUser, deliverSession, handleApi, readJson, text } from "@/lib/api";
import { clientIp } from "@/lib/auth/current";
import { verifyGoogleIdToken } from "@/lib/auth/google";
import { checkGoogleLimit, checkSignupLimit, countSignup } from "@/lib/auth/login";

/**
 * POST /api/v1/auth/google: login com o ID token do Google (docs/adr/024).
 * - Conta Google já ligada: entra (200, situacao "logado").
 * - Primeiro acesso sem `usuario`: devolve sugestões de nome (200, situacao "primeiro_acesso"),
 *   e o cliente pergunta o nome de usuário.
 * - Primeiro acesso com `usuario` e `nome`: cria a conta sem senha e entra (201).
 */
export function POST(request: NextRequest) {
  return handleApi(request, async () => {
    const body = await readJson(request);
    const ip = await clientIp();
    checkGoogleLimit(ip);
    const identity = await verifyGoogleIdToken(body.idToken);
    const db = getDb();

    const result = await googleLogin(db, identity);
    if (result.status === "logged_in") {
      const session = await deliverSession(body, result.user.id);
      return apiJson({ situacao: "logado", usuario: apiUser(await getAccount(db, result.user.id)), ...session });
    }
    if (!("usuario" in body)) {
      return apiJson({
        situacao: "primeiro_acesso",
        sugestao: { usuario: result.suggestion.username, nome: result.suggestion.displayName },
      });
    }

    checkSignupLimit(ip);
    const user = await signUpWithGoogle(db, identity, { username: text(body, "usuario"), displayName: text(body, "nome") });
    countSignup(ip);
    const session = await deliverSession(body, user.id);
    return apiJson({ situacao: "logado", usuario: apiUser(await getAccount(db, user.id)), ...session }, 201);
  });
}
