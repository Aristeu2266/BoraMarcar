import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { sendFriendRequest } from "@/domain/friends";
import { apiJson, handleApi, readJson, requireApiMember, text } from "@/lib/api";

const RESULT = { sent: "enviado", already_sent: "ja_enviado", now_friends: "amigos" } as const;

/** POST /api/v1/amigos/pedidos {"usuarioId"}: "Adicionar amigo". Pedido cruzado vira amizade na hora. */
export function POST(request: NextRequest) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    const body = await readJson(request);
    const result = await sendFriendRequest(getDb(), user.id, text(body, "usuarioId"));
    return apiJson({ resultado: RESULT[result] }, result === "sent" ? 201 : 200);
  });
}
