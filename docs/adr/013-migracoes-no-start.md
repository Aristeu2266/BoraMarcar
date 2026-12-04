# ADR-013: Migrações versionadas aplicadas no start

**Status:** aceita

## Decisão
`scripts/setup.mjs` roda antes do servidor, no container e no `npm run db:setup`: espera o Postgres,
aplica as migrações de `drizzle/` com o migrator do Drizzle e cria o admin se ele não existir.

## Consequências
- Deploy é só `docker compose up -d --build`: o banco chega sozinho na versão do código.
- O script é JavaScript puro, sem TypeScript nem `drizzle-kit` no container.
- Com uma réplica só, não há corrida entre containers aplicando a mesma migração. Com mais réplicas,
  a migração vira um passo separado do deploy.
- Migrações só avançam; para desfazer algo, cria-se uma nova migração.
