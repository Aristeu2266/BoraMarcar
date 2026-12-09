import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import { fail } from "@/domain/errors";

/*
 * Login com Google por ID token (docs/adr/024). O navegador (ou o SDK do Google no celular)
 * recebe um JWT assinado pelo Google; o servidor confere a assinatura com as chaves públicas
 * do Google e as claims. Não há troca de código nem segredo do cliente: só o Client ID.
 */

export interface GoogleIdentity {
  /** Id estável da conta Google. */
  sub: string;
  email: string;
  /** Nome que a pessoa usa no Google, sugerido como nome de exibição. */
  name: string;
}

const GOOGLE_ISSUERS = ["accounts.google.com", "https://accounts.google.com"];

// As chaves giram de tempos em tempos; o jose guarda em cache e busca de novo quando precisa.
const googleKeys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

/** Client ID do OAuth (GOOGLE_CLIENT_ID). Sem ele, o login com Google fica desligado. */
export function googleClientId(): string | null {
  return process.env.GOOGLE_CLIENT_ID?.trim() || null;
}

export async function verifyGoogleIdToken(
  idToken: unknown,
  options: { clientId?: string | null; keys?: JWTVerifyGetKey; now?: Date } = {},
): Promise<GoogleIdentity> {
  const clientId = options.clientId === undefined ? googleClientId() : options.clientId;
  if (!clientId) fail("google_disabled", "O login com Google não está configurado.");
  if (typeof idToken !== "string" || idToken.length === 0 || idToken.length > 4096) {
    fail("google_invalid", "Não deu para confirmar o login com o Google. Tente de novo.");
  }

  let payload;
  try {
    ({ payload } = await jwtVerify(idToken, options.keys ?? googleKeys, {
      issuer: GOOGLE_ISSUERS,
      audience: clientId,
      algorithms: ["RS256"],
      currentDate: options.now,
    }));
  } catch {
    // Assinatura errada, token de outro app, expirado (vale 1 hora) ou malformado.
    fail("google_invalid", "Não deu para confirmar o login com o Google. Tente de novo.");
  }

  const { sub, email, email_verified: emailVerified, name } = payload as Record<string, unknown>;
  if (typeof sub !== "string" || !sub) fail("google_invalid", "Não deu para confirmar o login com o Google. Tente de novo.");
  if (typeof email !== "string" || emailVerified !== true) {
    fail("google_unverified", "Essa conta Google não tem email confirmado.");
  }
  return { sub, email, name: typeof name === "string" ? name : "" };
}
