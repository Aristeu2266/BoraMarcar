import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { getAccount } from "@/domain/accounts";
import { ApiError, apiJson, apiUser, deliverSession, handleApi, readJson, text } from "@/lib/api";
import { clientIp } from "@/lib/auth/current";
import { passwordLogin } from "@/lib/auth/login";

/** POST /api/v1/auth/login: entra com usuário e senha. */
export function POST(request: NextRequest) {
  return handleApi(request, async () => {
    const body = await readJson(request);
    const user = await passwordLogin(text(body, "usuario"), text(body, "senha"), await clientIp());
    // O admin global só usa as telas do site.
    if (user.role !== "member") throw new ApiError(403, "admin_sem_api", "O admin entra pelo site.");
    const session = await deliverSession(body, user.id);
    return apiJson({ usuario: apiUser(await getAccount(getDb(), user.id)), ...session });
  });
}
