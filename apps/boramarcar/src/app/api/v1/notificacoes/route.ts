import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { listNotifications, unseenCount } from "@/domain/notifications";
import { apiJson, handleApi, requireApiMember } from "@/lib/api";

/** GET /api/v1/notificacoes: a lista do sino e quantas não foram lidas (docs/adr/030). */
export function GET(request: NextRequest) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    const db = getDb();
    const [items, unseen] = await Promise.all([listNotifications(db, user.id), unseenCount(db, user.id)]);
    return apiJson({
      naoLidas: unseen,
      notificacoes: items.map((n) => ({
        id: n.id,
        tipo: n.type,
        texto: n.text,
        link: n.href,
        criadaEm: n.createdAt,
        lida: n.seen,
        autor: n.actor && { id: n.actor.id, nome: n.actor.displayName, corAvatar: n.actor.avatarColor },
        grupo: n.group && { id: n.group.id, nome: n.group.name },
        acao: n.action && { tipo: n.action.kind === "group_invite" ? "convite" : "amizade", id: n.action.id, estado: n.action.state },
      })),
    });
  });
}
