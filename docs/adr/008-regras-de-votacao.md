# ADR-008: Regras de votação no servidor, com trava e expiração na leitura

**Status:** aceita, com a regra do voto a favor exclusivo substituída pela [ADR-017](017-voto-de-quem-propoe-e-propostas-repetidas.md)

## Contexto
Propostas de horário são decididas por maioria dos presentes; o voto a favor é exclusivo; propostas
expiram no início do rolê; alguém saindo muda o denominador da maioria.

## Opções para expiração
1. Job agendado (cron) que fecha propostas vencidas.
2. Calcular na hora: toda leitura de rolê marca como expiradas as propostas abertas cujo rolê começou.

## Decisão
- **Expiração:** opção 2 (`expireDueProposals`). Toda escrita também recusa rolê que já começou,
  então nenhuma ação passa numa proposta vencida, mesmo antes da leitura gravar o status.
- **Concorrência:** toda escrita num rolê começa com `SELECT ... FOR UPDATE` na linha do rolê.
  Votos, presença e mudanças do mesmo rolê entram em fila, e a recontagem nunca vê um estado pela metade.
  Um teste dispara 5 votos simultâneos e confere que o horário muda uma vez e cada pessoa recebe um aviso.
- **Recontagem:** `evaluateTimeProposals` roda depois de cada voto e de cada saída do rolê, sobre os
  presentes atuais. A regra de maioria em si é uma função pura (`decideTimeProposal`).
- **Voto a favor exclusivo** (substituído pela ADR-017, hoje o voto a favor vale em várias propostas): ao gravar um "a favor", a mesma transação apaga o "a favor" da pessoa
  nas outras propostas de horário abertas do rolê. O voto some; não vira "contra".

## Consequências
- Nenhum processo extra para manter.
- As regras ficam em `src/domain/`, testáveis sem a interface (RNF09: nunca só na tela).
