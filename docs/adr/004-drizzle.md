# ADR-004: Drizzle como ORM

**Status:** aceita

## Opções
Drizzle, Prisma ou SQL puro.

## Decisão
Drizzle (`drizzle-orm` + `drizzle-kit`) com o driver `postgres` (postgres.js).

## Consequências
- Schema em TypeScript (`src/db/schema.ts`) e tipos inferidos para todo o app.
- Consultas perto do SQL: `for("update")`, `update ... from`, `count(*) filter (...)` saem naturais.
- Migrações SQL geradas e versionadas em `drizzle/`; o CI roda `drizzle-kit check`.
- Prisma tem mais material online, mas traz um cliente gerado e um motor extra no container.
