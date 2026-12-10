import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { isInviteCode } from "@/domain/invites";
import { BASE_PATH, cookieOptions, getCurrentSession } from "@/lib/auth/current";
import { PENDING_INVITE_COOKIE, PENDING_INVITE_MAX_AGE } from "@/lib/invite-cookie";

/**
 * /boramarcar/convite/<código> (docs/adr/029). Logado, abre o início com o modal "Entrar no grupo?".
 * Deslogado, guarda o código num cookie e vai para o login; depois de entrar ou criar a conta, o início
 * mostra o mesmo modal sem precisar abrir o link de novo. O app de celular usa o mesmo endereço como deep link.
 */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await params;
  const code = isInviteCode(codigo) ? codigo : "invalido";
  const current = await getCurrentSession();
  if (current?.user.role === "member") return redirectTo(`${BASE_PATH}/?convite=${code}`);

  const expires = new Date(Date.now() + PENDING_INVITE_MAX_AGE * 1000);
  (await cookies()).set(PENDING_INVITE_COOKIE, code, { ...cookieOptions(expires), maxAge: PENDING_INVITE_MAX_AGE });
  return redirectTo(`${BASE_PATH}/entrar`);
}

/** Location relativo: vale atrás do Caddy sem depender do host que o Next enxerga. */
function redirectTo(path: string) {
  return new Response(null, { status: 303, headers: { Location: path, "Cache-Control": "no-store" } });
}
