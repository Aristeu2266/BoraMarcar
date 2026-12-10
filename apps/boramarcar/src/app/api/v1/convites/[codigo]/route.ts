import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { previewInvite } from "@/domain/invites";
import { apiJson, handleApi } from "@/lib/api";
import { apiPhoto } from "@/lib/api-views";
import { getCurrentSession } from "@/lib/auth/current";

/**
 * GET /api/v1/convites/{codigo}: o grupo do link, para o modal "Entrar no grupo?". Funciona sem login
 * (a tela de entrar mostra o nome do grupo); logado, diz também se já sou membro.
 */
export function GET(request: NextRequest, { params }: { params: Promise<{ codigo: string }> }) {
  return handleApi(request, async () => {
    const current = await getCurrentSession();
    const viewerId = current?.user.role === "member" ? current.user.id : null;
    const preview = await previewInvite(getDb(), (await params).codigo, viewerId);
    return apiJson({
      grupo: {
        id: preview.group.id,
        nome: preview.group.name,
        descricao: preview.group.description,
        membros: preview.group.memberCount,
        foto: apiPhoto(preview.group.photo),
      },
      jaSouMembro: preview.state === "member",
    });
  });
}
