# ADR-001: App Next.js em /boramarcar, raiz em branco

**Status:** aceita (o app se chamava Rolezeiros, em `/rolezeiros`; renomeado na [ADR-021](021-renomear-para-boramarcar.md))

## Contexto
O arist.eu é um "sandbox": cada projeto vive num caminho do domínio. Por enquanto não há home, e o
BoraMarcar é um site "escondido" para um grupo de amigos.

## Opções
1. Subdomínio (`boramarcar.arist.eu`).
2. Caminho (`arist.eu/boramarcar`) com o app sabendo do prefixo (`basePath`).
3. Caminho com o proxy removendo o prefixo antes de repassar.

## Decisão
Opção 2. O app fica em `apps/boramarcar` com `basePath: "/boramarcar"` e container próprio. O Caddy
repassa `/boramarcar*` inteiro e responde a raiz com uma página estática em branco.

## Consequências
- Next gera links, assets e Server Actions já com o prefixo; nada quebra atrás do proxy.
- Chamadas `fetch` feitas à mão no cliente precisam do prefixo (`/boramarcar/api/...`).
- O cookie de sessão usa `path=/boramarcar`, isolado de futuros apps no mesmo domínio.
- Quando a home vier, entra como outro serviço no Compose sem tocar no BoraMarcar.
- O app responde `X-Robots-Tag: noindex` e não há link público para ele.
