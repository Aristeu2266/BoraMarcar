import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { logoutAction } from "@/app/actions/auth";
import { getCurrentSession } from "@/lib/auth/current";

export const metadata: Metadata = { title: "Aguardando aprovação" };

export default async function WaitingPage() {
  const current = await getCurrentSession();
  if (!current) redirect("/entrar");
  if (current.user.role === "admin") redirect("/admin");
  if (current.user.status === "approved") redirect("/");

  return (
    <div className="card space-y-4 text-center">
      <p className="text-4xl">⏳</p>
      <h2 className="text-lg font-bold">Quase lá, {current.user.displayName}!</h2>
      <p className="text-sm text-muted">
        Sua conta <strong className="text-text">@{current.user.username}</strong> foi criada e está esperando o admin aprovar.
        Avise no grupo e volte aqui depois.
      </p>
      <div className="flex flex-col gap-2">
        <Link href="/aguardando" prefetch={false} className="btn-primary">Já fui aprovado? Atualizar</Link>
        <form action={logoutAction}>
          <button className="btn-ghost w-full">Sair</button>
        </form>
      </div>
    </div>
  );
}
