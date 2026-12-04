# ADR-005: Hospedagem

**Status:** em aberto (decidir na hora do deploy)

## Contexto
O objetivo é custo perto de R$ 0, de preferência aprendendo AWS. US$ 7/mês (uns R$ 39 + IOF) é caro.
Os créditos de conta nova da AWS só valem para quem nunca teve conta.

## Opções
1. Créditos de conta nova da AWS (Lightsail), se elegível.
2. Oracle Cloud Always Free (VM ARM), com AWS S3 só para os backups.
3. VPS barata (ex.: Hostinger KVM 1).
4. Lightsail pago de 512 MB, apertado para Next + Postgres.

## Decisão provisória
Nada no repositório depende do provedor: qualquer VM Linux com Docker roda o mesmo `docker compose up`.
O passo a passo genérico está em [docs/deploy.md](../deploy.md). Região preferida: São Paulo.

## Consequências
- Trocar de provedor é copiar o `.env`, restaurar um backup e apontar o DNS.
- A imagem é multi-arquitetura por natureza (Node oficial), então roda em ARM (Oracle) ou x86.
