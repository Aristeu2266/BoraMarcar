import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { listComments, postComment } from "@/domain/comments";
import { apiJson, handleApi, readJson, requireApiMember, text } from "@/lib/api";
import { apiMessage } from "@/lib/api-views";

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/v1/roles/{id}/mensagens?depois=<id>: o chat do rolê em ordem cronológica, até 200 por vez.
 * Sem `depois`, desde o começo; com ele, só as mais novas (o app chama de novo quando o SSE avisa "chat").
 */
export function GET(request: NextRequest, { params }: Params) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    const after = Number(request.nextUrl.searchParams.get("depois") ?? 0);
    const messages = await listComments(getDb(), (await params).id, user.id, Number.isSafeInteger(after) && after > 0 ? after : 0);
    return apiJson({ mensagens: messages.map(apiMessage) });
  });
}

/** POST /api/v1/roles/{id}/mensagens {"texto"}: escreve no chat (qualquer membro do grupo, mesmo em rolê passado). */
export function POST(request: NextRequest, { params }: Params) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    const db = getDb();
    const id = (await params).id;
    const comment = await postComment(db, user.id, id, text(await readJson(request), "texto"));
    const [message] = await listComments(db, id, user.id, comment.id - 1, 1);
    return apiJson({ mensagem: apiMessage(message) }, 201);
  });
}
