# ADR-014: Testes de domínio contra Postgres real + e2e

**Status:** aceita

## Decisão
- **Unitários** (Vitest): funções puras como datas, iniciais, regra de maioria e limite de tentativas.
- **Integração de domínio** (Vitest + Postgres de verdade): cada regra de `src/domain/` é testada contra
  um banco `rolezeiros_test` recriado a partir das migrações, com relógio injetado (`now`) para simular
  "antes" e "depois" do rolê. Nada de mock de banco: transações, travas e constraints fazem parte da regra.
- **Ponta a ponta** (Playwright, viewport de celular): o fluxo completo com três navegadores
  (Ana, Bia e o admin), do cadastro à passagem da coroa.
- **CI** (GitHub Actions): lint, tipos, `drizzle-kit check`, testes, build, e2e e build da imagem Docker.

## Consequências
- Os testes de domínio levam poucos segundos e pegam erros de SQL que um mock esconderia.
- Os arquivos de teste rodam em série porque dividem o mesmo banco.
