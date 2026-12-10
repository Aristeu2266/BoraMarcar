import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { getDb } from "@/db";
import { moderationOverview, searchAccounts, searchGroups } from "@/domain/moderation";
import { logoutAction } from "@/app/actions/auth";
import { PasswordForm } from "@/components/password-form";
import { requireAdmin } from "@/lib/auth/current";
import { GroupRow } from "./group-row";
import { MemberRow } from "./member-row";

export const metadata: Metadata = { title: "Admin" };

type Tab = "contas" | "grupos";
const FILTERS = {
  contas: [
    { value: "ativas", label: "Ativas", empty: "Nenhuma conta ativa." },
    { value: "desativadas", label: "Desativadas", empty: "Nenhuma conta desativada." },
  ],
  grupos: [
    { value: "ativos", label: "Ativos", empty: "Nenhum grupo ainda." },
    { value: "apagados", label: "Apagados", empty: "Nenhum grupo apagado." },
  ],
} as const;

type Params = { aba?: string; filtro?: string; q?: string };

function href(params: Params) {
  const search = new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][]);
  const query = search.toString();
  return query ? `/admin?${query}` : "/admin";
}

/**
 * Painel de moderação do admin global (RF02, docs/adr/034). O cadastro é livre; aqui o admin busca contas
 * e grupos, desativa, reativa, gera senha e apaga contas, apaga grupos e tira fotos.
 */
export default async function AdminPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireAdmin();
  const params = await searchParams;
  const tab: Tab = params.aba === "grupos" ? "grupos" : "contas";
  const filters = FILTERS[tab];
  const filter = filters.find((f) => f.value === params.filtro) ?? filters[0];
  const q = (params.q ?? "").slice(0, 60);

  const db = getDb();
  const overview = await moderationOverview(db);
  const fmt = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "2-digit" });
  const accounts = tab === "contas" ? await searchAccounts(db, { q, status: filter.value === "ativas" ? "approved" : "disabled" }) : null;
  const groupList = tab === "grupos" ? await searchGroups(db, { q, state: filter.value === "ativos" ? "active" : "deleted" }) : null;
  const result = accounts ?? groupList!;

  const stats = [
    { label: "Contas ativas", value: overview.activeAccounts },
    { label: "Desativadas", value: overview.disabledAccounts },
    { label: "Grupos", value: overview.groups },
    { label: "Rolês por vir", value: overview.upcomingEvents },
  ];

  return (
    <main className="mx-auto w-full max-w-3xl space-y-5 px-4 py-6">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-black tracking-tight">
          Bora<span className="text-accent">Marcar</span> <span className="text-base font-semibold text-muted">· moderação</span>
        </h1>
        <form action={logoutAction}>
          <button className="btn-ghost btn-sm">Sair</button>
        </form>
      </header>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="card py-3">
            <dt className="text-xs text-muted">{s.label}</dt>
            <dd className="text-2xl font-black tabular-nums">{s.value}</dd>
          </div>
        ))}
      </dl>

      <section className="card space-y-4">
        <nav aria-label="Seções" className="flex gap-1 rounded-xl bg-surface-2 p-1">
          {(["contas", "grupos"] as const).map((t) => (
            <Link
              key={t}
              href={href({ aba: t === "contas" ? undefined : t })}
              aria-current={t === tab ? "page" : undefined}
              className={`flex-1 rounded-lg px-3 py-2 text-center text-sm font-semibold transition ${
                t === tab ? "bg-surface text-text shadow-sm" : "text-muted hover:text-text"
              }`}
            >
              {t === "contas" ? "Contas" : "Grupos"}
            </Link>
          ))}
        </nav>

        <Form action="/admin" className="flex flex-wrap gap-2" role="search">
          {tab === "grupos" && <input type="hidden" name="aba" value="grupos" />}
          {filter !== filters[0] && <input type="hidden" name="filtro" value={filter.value} />}
          <input
            name="q"
            type="search"
            defaultValue={q}
            maxLength={60}
            placeholder={tab === "contas" ? "Buscar por nome ou usuário" : "Buscar por nome do grupo ou usuário do dono"}
            aria-label={tab === "contas" ? "Buscar contas" : "Buscar grupos"}
            className="input min-w-0 flex-1"
          />
          <button className="btn-secondary">Buscar</button>
        </Form>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-2">
            {filters.map((f) => (
              <Link
                key={f.value}
                href={href({ aba: tab === "grupos" ? tab : undefined, filtro: f === filters[0] ? undefined : f.value, q: q || undefined })}
                aria-current={f.value === filter.value ? "page" : undefined}
                className={`chip border ${
                  f.value === filter.value ? "border-accent bg-accent text-white" : "border-border text-muted hover:text-text"
                }`}
              >
                {f.label}
              </Link>
            ))}
          </div>
          <p className="text-xs text-muted" aria-live="polite">
            {result.total === 1 ? "1 resultado" : `${result.total} resultados`}
            {result.total > result.items.length && ` · mostrando os ${result.items.length} mais recentes, refine a busca`}
          </p>
        </div>

        {result.items.length === 0 ? (
          <p className="text-sm text-muted">{q ? "Nada encontrado com essa busca." : filter.empty}</p>
        ) : (
          <ul className="divide-y divide-border">
            {accounts?.items.map((m) => (
              <MemberRow key={m.id} member={{ ...m, createdAt: fmt.format(m.createdAt) }} />
            ))}
            {groupList?.items.map((g) => (
              <GroupRow
                key={g.id}
                group={{ ...g, createdAt: fmt.format(g.createdAt), deletedAt: g.deletedAt ? fmt.format(g.deletedAt) : null }}
              />
            ))}
          </ul>
        )}
      </section>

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
