import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { getAccount, linkGoogle } from "@/domain/accounts";
import { apiJson, apiUser, handleApi, readJson, requireApiMember } from "@/lib/api";
import { clientIp } from "@/lib/auth/current";
import { verifyGoogleIdToken } from "@/lib/auth/google";
import { checkGoogleLimit } from "@/lib/auth/login";

/** POST /api/v1/eu/google: liga uma conta Google à conta logada (que entra com senha). */
export function POST(request: NextRequest) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    const body = await readJson(request);
    checkGoogleLimit(await clientIp());
    const identity = await verifyGoogleIdToken(body.idToken);
    await linkGoogle(getDb(), user.id, identity);
    return apiJson({ usuario: apiUser(await getAccount(getDb(), user.id)) });
  });
}
