import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { DomainError } from "@/domain/errors";
import { ValidationError } from "@/domain/validation";
import { getCurrentSession, setSessionCookie, type Member } from "@/lib/auth/current";
import { startSession } from "@/lib/auth/login";

/*
 * Base das rotas /api/v1 (docs/adr/025, contrato em docs/api/openapi.yaml).
 * As rotas são cascas finas sobre src/domain, como as server actions, para que um backend
 * em Java possa reimplementar o mesmo contrato e o app de celular use as mesmas chamadas do site.
 * Erros sempre no formato { "erro": "codigo_curto", "mensagem": "texto para a pessoa" }.
 */

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** Status HTTP de cada código de erro de domínio; o que não está aqui vira 400. */
const STATUS_BY_CODE: Record<string, number> = {
  invalid: 422,
  invalid_credentials: 401,
  google_invalid: 401,
  google_unverified: 401,
  account_disabled: 403,
  not_found: 404,
  username_taken: 409,
  google_in_use: 409,
  google_already_linked: 409,
  too_many_attempts: 429,
  google_disabled: 503,
  google_required: 403,
  group_limit: 409,
  group_name_taken: 409,
  group_not_found: 404,
  not_owner: 403,
  photo_invalid: 422,
  photo_too_large: 413,
  group_required: 422,
  cannot_create_event: 403,
  event_not_found: 404,
  event_started: 409,
  in_the_past: 422,
  not_attendee: 409,
  confirm_delete_required: 409,
  not_creator: 403,
  needs_vote: 409,
  sole_attendee: 409,
  same_value: 422,
  wrong_field: 422,
  proposal_not_found: 404,
  proposal_closed: 409,
  visible_to_required: 422,
  not_member: 404,
  cannot_invite: 403,
  cannot_revoke: 403,
  invite_not_found: 404,
  invite_revoked: 410,
  invite_expired: 410,
  invite_used_up: 410,
  group_banned: 403,
  successor_required: 409,
  confirm_delete_group: 409,
  successor_not_allowed: 422,
  cannot_remove_owner: 409,
  user_not_found: 404,
  already_friends: 409,
  friend_request_cooldown: 429,
  request_not_found: 404,
  request_answered: 409,
  not_friends: 404,
  already_member: 409,
  cannot_invite_user: 403,
};

export function apiError(status: number, code: string, message: string) {
  return NextResponse.json({ erro: code, mensagem: message }, { status, headers: { "Cache-Control": "no-store" } });
}

export function apiJson(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * Executa a rota convertendo erros de negócio em respostas JSON.
 * Pedidos que mudam algo e chegam com o cookie do site precisam vir do próprio site (Origin),
 * para um site de fora não usar o cookie de quem está logado (CSRF). Com Bearer não há esse risco.
 */
export async function handleApi(request: NextRequest, fn: () => Promise<Response>): Promise<Response> {
  try {
    if (request.method !== "GET" && !request.headers.get("authorization") && !sameOrigin(request)) {
      throw new ApiError(403, "origem_invalida", "Pedido de outra origem.");
    }
    return await fn();
  } catch (error) {
    if (error instanceof ApiError) return apiError(error.status, error.code, error.message);
    if (error instanceof DomainError) return apiError(STATUS_BY_CODE[error.code] ?? 400, error.code, error.message);
    if (error instanceof ValidationError) return apiError(422, "invalid", error.message);
    console.error(error);
    return apiError(500, "erro_interno", "Algo deu errado. Tente de novo.");
  }
}

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  // Navegadores mandam Origin em todo POST/PATCH/DELETE; sem ele não é um navegador (ex.: curl).
  if (!origin) return true;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** Lê o corpo JSON (objeto). Exige Content-Type JSON, o que também impede formulários de outros sites. */
export async function readJson(request: NextRequest): Promise<Record<string, unknown>> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    throw new ApiError(415, "json_obrigatorio", "Envie o corpo em JSON (Content-Type: application/json).");
  }
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new ApiError(400, "json_invalido", "Corpo JSON inválido.");
  return body as Record<string, unknown>;
}

export function text(body: Record<string, unknown>, key: string): string {
  const value = body[key];
  return typeof value === "string" ? value : "";
}

/** Membro logado (cookie ou Bearer), ou 401. O admin global não usa a API de membro. */
export async function requireApiMember(): Promise<{ user: Member; sessionId: string }> {
  const current = await getCurrentSession();
  if (!current || current.user.role !== "member" || current.user.status !== "approved") {
    throw new ApiError(401, "nao_autenticado", "Entre na sua conta.");
  }
  return { user: current.user as Member, sessionId: current.session.id };
}

/**
 * Abre a sessão e entrega do jeito que o cliente pediu: `"sessao": "token"` devolve o token no corpo
 * (app de celular, que manda `Authorization: Bearer`); o padrão grava o cookie httpOnly (site).
 */
export async function deliverSession(body: Record<string, unknown>, userId: string) {
  const { token, expiresAt } = await startSession(userId);
  if (body.sessao === "token") return { token, expiraEm: expiresAt.toISOString() };
  await setSessionCookie(token, expiresAt);
  return {};
}

/** Conta como a API devolve (GET /eu e respostas de login). */
export function apiUser(account: {
  id: string;
  username: string;
  displayName: string;
  avatarColor: string;
  hasGoogle: boolean;
  googleEmail: string | null;
  hasPassword: boolean;
  allowNonFriendInvites: boolean;
  allowGroupTransfers: boolean;
}) {
  return {
    id: account.id,
    usuario: account.username,
    nome: account.displayName,
    corAvatar: account.avatarColor,
    google: account.hasGoogle ? { email: account.googleEmail } : null,
    temSenha: account.hasPassword,
    permitirConviteDeNaoAmigos: account.allowNonFriendInvites,
    permitirReceberGrupos: account.allowGroupTransfers,
  };
}
