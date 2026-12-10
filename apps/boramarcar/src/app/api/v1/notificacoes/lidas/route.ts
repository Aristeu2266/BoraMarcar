import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { markAllSeen } from "@/domain/notifications";
import { handleApi, requireApiMember } from "@/lib/api";

/** POST /api/v1/notificacoes/lidas: abriu o sino; tudo vira lido, menos convites e pedidos sem resposta. */
export function POST(request: NextRequest) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    await markAllSeen(getDb(), user.id);
    return new Response(null, { status: 204 });
  });
}
