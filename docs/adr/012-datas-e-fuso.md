# ADR-012: Datas sem fuso e fuso fixo de São Paulo

**Status:** aceita

## Contexto
Bugs de fuso são clássicos: um rolê "no dia 10" virando dia 9 porque o servidor roda em UTC.

## Decisão
- Datas de calendário são `DATE` e horários são `TIME` no Postgres, e circulam no código como strings
  `"YYYY-MM-DD"` e `"HH:MM"`, que se comparam corretamente em ordem lexical.
- Só instantes reais (`created_at`, `joined_at`, `expires_at`) são `timestamptz`.
- "Agora" é sempre convertido para America/Sao_Paulo com `Intl.DateTimeFormat` (`localNow`),
  independente do fuso do servidor. Os testes rodam com `TZ=UTC` para provar isso.
- Um rolê vira **passado** (só leitura, exceto o chat) quando data + horário de chegada passam.
  É o mesmo instante em que as propostas abertas expiram.

## Consequências
- Nada de `new Date("2026-12-10")` espalhado pelo código.
- Se um dia houver amigos em outro fuso, o modelo continua certo: o rolê acontece em São Paulo.
