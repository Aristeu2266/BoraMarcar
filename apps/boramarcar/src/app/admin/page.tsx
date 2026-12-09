import type { Metadata } from "next";
import { getDb } from "@/db";
import { listMembers } from "@/domain/accounts";
import { logoutAction } from "@/app/actions/auth";
import { PasswordForm } from "@/components/password-form";
import { requireAdmin } from "@/lib/auth/current";
import { MemberRow } from "./member-row";

export const metadata: Metadata = { title: "Admin" };

const SECTIONS = [
  { status: "approved", title: "Membros ativos", empty: "Nenhum membro ainda." },
  { status: "disabled", title: "Desativados", empty: null },
  // Só contas antigas, de quando o cadastro pedia aprovação (docs/adr/024).
  { status: "rejected", title: "Rejeitados", empty: null },
] as const;

/** Tela do admin (RF02): só contas. O cadastro é livre; o admin desativa, reativa, gera senha e apaga. */
export default async function AdminPage() {
  await requireAdmin();
  const members = await listMembers(getDb());
  const fmt = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "2-digit" });

  return (
    <main className="mx-auto w-full max-w-2xl space-y-5 px-4 py-6">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-black tracking-tight">
          Bora<span className="text-accent">Marcar</span> <span className="text-base font-semibold text-muted">· admin</span>
        </h1>
        <form action={logoutAction}>
          <button className="btn-ghost btn-sm">Sair</button>
        </form>
      </header>

      {SECTIONS.map(({ status, title, empty }) => {
        const list = members.filter((m) => m.status === status);
        if (list.length === 0 && !empty) return null;
        return (
          <section key={status} className="card">
            <h2 className="font-bold">
              {title} <span className="text-sm font-normal text-muted">({list.length})</span>
            </h2>
            {list.length === 0 ? (
              <p className="mt-2 text-sm text-muted">{empty}</p>
            ) : (
              <ul className="divide-y divide-border">
                {list.map((m) => (
                  <MemberRow key={m.id} member={{ ...m, createdAt: fmt.format(m.createdAt) }} />
                ))}
              </ul>
            )}
          </section>
        );
      })}

      <details className="card">
        <summary className="cursor-pointer font-bold">Trocar a senha do admin</summary>
        <p className="mt-2 text-xs text-muted">A senha é compartilhada: trocar encerra a sessão de quem mais estiver logado como admin.</p>
        <div className="mt-3">
          <PasswordForm />
        </div>
      </details>
    </main>
  );
}
