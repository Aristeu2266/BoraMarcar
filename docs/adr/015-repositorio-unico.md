# ADR-015: Repositório único com pastas, sem workspaces

**Status:** aceita

## Decisão
Um repositório `arist.eu` com `apps/<projeto>` (cada um com seu `package.json` e lockfile), `caddy/`,
`scripts/` e `docs/`. Sem npm workspaces, Turborepo ou Nx por enquanto.

## Consequências
- Cada app é independente: build, Dockerfile e dependências próprias.
- Quando existir código compartilhado de verdade entre apps, aí vale introduzir workspaces.
