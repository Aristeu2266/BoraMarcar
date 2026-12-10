import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { getAccount, updatePrivacy, updateProfile } from "@/domain/accounts";
import { apiJson, apiUser, handleApi, readJson, requireApiMember } from "@/lib/api";

/** GET /api/v1/eu: a própria conta. */
export function GET(request: NextRequest) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    return apiJson({ usuario: apiUser(await getAccount(getDb(), user.id)) });
  });
}

/** PATCH /api/v1/eu: muda nome, cor do avatar e privacidade (o que não vier fica como está). */
export function PATCH(request: NextRequest) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    const body = await readJson(request);
    const db = getDb();
    const current = await getAccount(db, user.id);
    await updateProfile(db, user.id, {
      displayName: typeof body.nome === "string" ? body.nome : current.displayName,
      avatarColor: typeof body.corAvatar === "string" ? body.corAvatar : current.avatarColor,
    });
    await updatePrivacy(db, user.id, {
      allowNonFriendInvites: typeof body.permitirConviteDeNaoAmigos === "boolean" ? body.permitirConviteDeNaoAmigos : undefined,
      allowGroupTransfers: typeof body.permitirReceberGrupos === "boolean" ? body.permitirReceberGrupos : undefined,
    });
    return apiJson({ usuario: apiUser(await getAccount(db, user.id)) });
  });
}
