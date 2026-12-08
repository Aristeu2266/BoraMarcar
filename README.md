# arist.eu

Sandbox pessoal. Cada projeto vive num caminho do domínio, atrás de um único Caddy.

| Caminho | Projeto | Pasta |
| --- | --- | --- |
| `/` | página em branco (por enquanto) | [`caddy/site`](caddy/site) |
| `/boramarcar` | **BoraMarcar**: combinar rolês com os amigos | [`apps/boramarcar`](apps/boramarcar) |

## Rodar tudo com um comando

Precisa só de Docker.

```sh
cp .env.example .env      # troque as senhas
docker compose up -d --build
```

Abra http://localhost/boramarcar e entre com o usuário `admin` e a `ADMIN_PASSWORD` do `.env`.
Se a porta 80 estiver ocupada, mude `HTTP_PORT` no `.env` (ex.: 8080 → http://localhost:8080/boramarcar).

## Arquitetura

```
             Internet
                │  :80 / :443 (HTTPS automático)
         ┌──────▼──────┐
         │    Caddy    │  /            → página em branco
         └──────┬──────┘  /boramarcar* → app
                │         www.arist.eu → redireciona para arist.eu
                │
       ┌────────▼────────┐        ┌──────────────┐
       │   boramarcar    │───────▶│  PostgreSQL  │
       │ Next.js 16 (SSR)│  SQL   │      17      │
       └─────────────────┘        └──────────────┘
```

Tudo em Docker Compose, igual na máquina e no servidor.

## Pastas

| Pasta | O que tem |
| --- | --- |
| `apps/boramarcar` | App Next.js (telas, regras de negócio, testes) |
| `caddy/` | Caddyfile e a página da raiz |
| `scripts/` | Backup e restauração do banco, e o `deploy.sh` que o deploy automático roda no servidor |
| `docs/` | [Decisões de arquitetura](docs/adr/README.md), [regras de negócio](docs/regras-de-negocio.md) e [deploy](docs/deploy.md) |
| `.github/workflows` | CI (lint, tipos, testes, build, e2e e imagem Docker) e deploy automático: todo merge na `main` com CI verde vai para o ar |
