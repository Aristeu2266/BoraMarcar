# ADR-002: PostgreSQL como banco

**Status:** aceita

## Contexto
Poucas dezenas de usuários, mas o projeto também serve para praticar o que o mercado usa.

## Opções
1. SQLite em arquivo.
2. PostgreSQL em container no mesmo servidor.
3. Banco gerenciado (RDS, Lightsail Database).

## Decisão
Opção 2, escolhida para praticar Postgres.

## Consequências
- Mais um container (algo como 50 a 100 MB de RAM em uso leve).
- Transações, `SELECT ... FOR UPDATE`, enums, `CHECK` e índices parciais protegem as regras
  direto no banco (ex.: um único admin via índice único parcial; proposta de horário sem local via `CHECK`).
- Backup diário com `pg_dump` para fora do servidor (`scripts/backup.sh`).
- Banco gerenciado ficou de fora pelo custo.
