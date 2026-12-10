import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { listFriends, pendingFriendRequests, type PersonSummary } from "@/domain/friends";
import { apiJson, handleApi, requireApiMember } from "@/lib/api";

const person = (p: PersonSummary) => ({ id: p.id, usuario: p.username, nome: p.displayName, corAvatar: p.avatarColor });

/** GET /api/v1/amigos: meus amigos e os pedidos em aberto (recebidos e enviados). */
export function GET(request: NextRequest) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    const db = getDb();
    const [friends, requests] = await Promise.all([listFriends(db, user.id), pendingFriendRequests(db, user.id)]);
    const req = (r: { requestId: string; createdAt: Date; person: PersonSummary }) => ({ id: r.requestId, criadoEm: r.createdAt.toISOString(), pessoa: person(r.person) });
    return apiJson({ amigos: friends.map(person), pedidosRecebidos: requests.received.map(req), pedidosEnviados: requests.sent.map(req) });
  });
}
