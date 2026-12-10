import Link from "next/link";
import { cookies } from "next/headers";
import { getDb } from "@/db";
import { previewInvite } from "@/domain/invites";
import { PENDING_INVITE_COOKIE } from "@/lib/invite-cookie";

/** Nome do grupo do convite guardado antes do login, se o link ainda vale. */
async function pendingGroupName() {
  const code = (await cookies()).get(PENDING_INVITE_COOKIE)?.value;
  if (!code) return null;
  return previewInvite(getDb(), code, null)
    .then((p) => p.group.name)
    .catch(() => null);
}

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const groupName = await pendingGroupName();
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-5 py-10">
      <div className="mb-8 text-center">
        <p className="text-4xl">🍻</p>
        <h1 className="mt-2 text-3xl font-black tracking-tight">
          Bora<span className="text-accent">Marcar</span>
        </h1>
        <p className="mt-1 text-sm text-muted">Quem vai, quando e onde. Sem enquete perdida no grupo.</p>
      </div>
      {groupName && (
        <p className="mb-4 rounded-2xl bg-accent-soft px-4 py-3 text-center text-sm font-semibold text-accent-strong">
          Você foi convidado para o grupo {groupName}. Entre ou crie sua conta para participar.
        </p>
      )}
      {children}
      <p className="mt-8 text-center text-xs text-muted">
        <Link href="/privacidade" className="hover:text-text hover:underline">Política de privacidade</Link>
      </p>
    </main>
  );
}
