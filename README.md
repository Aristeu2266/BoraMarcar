# BoraMarcar

App para combinar rolês com os amigos, sem enquete perdida no grupo: cada um marca os dias em que
está livre, alguém cria o rolê e as mudanças de data, horário e local são propostas e combinadas ali mesmo.
Está no ar em [arist.eu/boramarcar](https://arist.eu/boramarcar) (fechado para o grupo de amigos).

Este repositório também tem, por enquanto, a "infra" do domínio arist.eu: o Caddy que recebe todo o
tráfego, a página da raiz e o Docker Compose que sobe tudo. Quando houver um segundo projeto no
domínio, essa parte vai para um repositório `arist.eu` próprio, e aqui fica só o app
(veja a [ADR-021](docs/adr/021-renomear-para-boramarcar.md)).

| Caminho | Projeto | Pasta |
| --- | --- | --- |
| `/` e qualquer outro caminho | redireciona para `/boramarcar` (por enquanto, [ADR-022](docs/adr/022-tudo-redireciona-para-boramarcar.md)) | [`caddy/Caddyfile`](caddy/Caddyfile) |
| `/boramarcar` | **BoraMarcar**: combinar rolês com os amigos | [`apps/boramarcar`](apps/boramarcar) |
| `/cerveja` | Contador de cervejas, temporário ([ADR-035](docs/adr/035-contador-de-cervejas.md)) | [`apps/cerveja`](apps/cerveja) |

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
         │    Caddy    │  /            → redireciona para /boramarcar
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
| `apps/cerveja` | Contador de cervejas (um arquivo Node, sem dependências) |
| `caddy/` | Caddyfile e a página da raiz |
| `scripts/` | Backup e restauração do banco, e o `deploy.sh` que o deploy automático roda no servidor |
| `docs/` | [Decisões de arquitetura](docs/adr/README.md), [regras de negócio](docs/regras-de-negocio.md), [API (OpenAPI)](docs/api/openapi.yaml) e [deploy](docs/deploy.md) |
| `.github/workflows` | CI (lint, tipos, testes, build, e2e e imagem Docker) e deploy automático: todo merge na `main` com CI verde vai para o ar |
