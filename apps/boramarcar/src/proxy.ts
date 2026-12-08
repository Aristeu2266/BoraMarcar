import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE = "boramarcar_session";
const THIRTY_DAYS = 60 * 60 * 24 * 30;

/**
 * Renova a validade do cookie de sessão a cada navegação (GET).
 * Componentes de servidor não podem gravar cookie, então isso fica aqui;
 * a validade real é a do banco (lib/auth/session.ts), renovada lá.
 */
export function proxy(request: NextRequest) {
  const response = NextResponse.next();
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (request.method === "GET" && token) {
    response.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: (process.env.APP_URL ?? "").startsWith("https://"),
      path: "/boramarcar",
      maxAge: THIRTY_DAYS,
    });
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon|robots.txt).*)"],
};
