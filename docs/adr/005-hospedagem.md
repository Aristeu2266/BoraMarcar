# ADR-005: Hospedagem

**Status:** aceita (dezembro de 2026; revisar antes de junho de 2027)

## Contexto
O objetivo é custo perto de R$ 0, de preferência aprendendo AWS. US$ 7/mês (uns R$ 39 + IOF) é caro.
Os créditos de conta nova da AWS só valem para quem nunca teve conta.

## Opções
1. Créditos de conta nova da AWS (Lightsail), se elegível.
2. Oracle Cloud Always Free (VM ARM), com AWS S3 só para os backups.
3. VPS barata (ex.: Hostinger KVM 1).
4. Lightsail pago de 512 MB, apertado para Next + Postgres.

## Decisão
Opção 1: plano grátis da AWS (conta nova, US$ 100 de crédito, cerca de 6 meses).
- **AWS Lightsail**, instância Ubuntu 24.04 de **2 GB** (US$ 12/mês, pagos pelos créditos), com IP estático.
- Região **Ohio (us-east-2)**: a conta nova criada pelo fluxo de "projetos" da AWS já vem com a região definida,
  então São Paulo ficou de fora. A latência extra não pesa para um app de amigos.
- 2 GB em vez de 512 MB/1 GB porque o `next build` roda no próprio servidor (ver [ADR-016](016-deploy-automatico.md)).
- Nenhum recurso pago fora do plano grátis foi ativado; o plano grátis não cobra sozinho.

Nada no repositório depende do provedor: qualquer VM Linux com Docker roda o mesmo `docker compose up`.
O passo a passo está em [docs/deploy.md](../deploy.md).

## Consequências
- Quando os créditos ou o prazo acabarem (por volta de junho de 2027), a conta é suspensa. O plano é **migrar
  antes** para uma opção mais barata (Oracle Always Free, VPS barata...), não pagar os US$ 12/mês.
- Trocar de provedor é copiar o `.env`, restaurar um backup e apontar o DNS.
- A imagem é multi-arquitetura por natureza (Node oficial), então roda em ARM (Oracle) ou x86.
