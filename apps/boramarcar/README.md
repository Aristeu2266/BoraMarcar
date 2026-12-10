# BoraMarcar

Site fechado para um grupo de amigos combinar rolês: cada um marca num calendário os dias em que está
livre, qualquer pessoa cria um rolê, os outros marcam presença, e mudanças de horário e local passam por
votação de quem vai. Mobile first, em português, no fuso de São Paulo.

As regras completas estão em [docs/regras-de-negocio.md](../../docs/regras-de-negocio.md) e as decisões
técnicas em [docs/adr](../../docs/adr/README.md).

<p align="center">
  <img src="../../docs/img/calendario.png" width="240" alt="Calendário de disponibilidade">
  <img src="../../docs/img/role.png" width="240" alt="Página do rolê com votação e chat">
  <img src="../../docs/img/avisos.png" width="240" alt="Pop-up de avisos">
</p>

## Stack

| Camada | Escolha |
| --- | --- |
| Framework | Next.js 16 (App Router, Server Actions, `basePath: /boramarcar`) |
| UI | React 19 + Tailwind CSS 4, sem biblioteca de componentes |
| Banco | PostgreSQL 17 + Drizzle ORM (postgres.js) |
| Auth | Própria: Argon2id + login com Google (ID token conferido com `jose`) + sessão no banco (só o hash do token) em cookie HttpOnly ou Bearer |
| Testes | Vitest (unitário e integração com Postgres real) + Playwright (e2e no celular) |
| Infra | Docker (standalone), Caddy, GitHub Actions |

## Estrutura

```
src/
  app/            rotas (telas, Server Actions em app/actions, API v1 em app/api/v1, chat, avisos e tempo real em app/api)
    (auth)/       entrar e cadastro (com Google e primeiro acesso)
    (app)/        área do membro: início (grupos e calendário), grupos, rolês, perfil
    admin/        painel de moderação do admin (contas e grupos)
  domain/         regras de negócio puras + acesso a dados (sem Next)
  db/             schema Drizzle e conexão
  lib/            auth (sessão, senha, limite de tentativas), datas, avatar
  components/     componentes de UI reaproveitados
drizzle/          migrações SQL versionadas
scripts/          setup (migração + admin) e seed de desenvolvimento
tests/            testes de integração de domínio e e2e (tests/e2e)
```

A regra de ouro: **as telas não decidem nada**. Toda Server Action valida a sessão e chama uma função de
`src/domain/`, que confere permissões e regras dentro de uma transação.

## Desenvolvimento

```sh
# na raiz do repositório: Postgres com porta exposta (cria também o banco de teste)
docker compose -f docker-compose.dev.yml up -d

cd apps/boramarcar
npm ci
cp .env.example .env.local     # ajuste ADMIN_PASSWORD
npm run db:setup               # migrações + admin
npm run db:seed                # opcional: amigos de exemplo (senha "rolezeiro")
npm run dev                    # http://localhost:3000/boramarcar
```

| Script | O que faz |
| --- | --- |
| `npm run dev` | servidor de desenvolvimento |
| `npm test` | testes unitários e de integração (banco `rolezeiros_test`, recriado a cada execução) |
| `npm run test:e2e` | Playwright; sobe o app com `npm start` (rode `npm run build` antes) |
| `npm run lint` / `npm run typecheck` | ESLint e TypeScript |
| `npm run db:generate` | gera migração depois de mudar `src/db/schema.ts` |
| `npm run db:studio` | Drizzle Studio para olhar o banco |

## Modelo de dados

Dezoito tabelas: `users`, `sessions`, `friendships`, `friend_requests`, `groups`, `group_members`,
`group_permission_grants`, `group_bans`, `group_invite_links`, `group_invites`, `availabilities`, `availability_groups`,
`events` (os rolês), `attendances`, `proposals`, `proposal_votes`, `comments` (o chat) e `notifications`. No código o rolê se chama `event`, porque
`role` confunde com o papel do usuário. Detalhes em [`src/db/schema.ts`](src/db/schema.ts).
