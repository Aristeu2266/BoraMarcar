# ADR-017: Voto a favor não exclusivo, voto automático de quem propõe e propostas repetidas

**Status:** aceita (substitui a parte de "voto a favor exclusivo" da ADR-008)

## Contexto
Com o app em uso, três coisas incomodaram:
1. Quem abria uma proposta precisava votar nela logo depois, um clique óbvio que muita gente esquecia.
2. Dava para abrir duas propostas para o mesmo horário (ou local), dividindo os votos entre elas.
3. O voto a favor exclusivo (ADR-008) obrigava a escolher um único horário, quando na prática
   a pessoa topa mais de um.

## Opções consideradas
**Proposta repetida**
| Opção | Prós | Contras |
| --- | --- | --- |
| Recusar com erro ("já existe proposta igual") | Simples | A pessoa tem que achar a proposta e votar; mais atrito |
| Índice único no banco (`event_id`, `field`, valor) onde `status = 'open'` | Garante no banco | Ainda precisa tratar o conflito na regra; o local precisa de normalização antes de comparar |
| **Converter em voto a favor na proposta aberta** (escolhida) | Faz o que a pessoa queria; nada de erro | A regra fica um pouco maior |

**Empate quando duas propostas de horário passam de 50% juntas**
Com o voto a favor livre, duas propostas podem cruzar 50% no mesmo instante, quando alguém sai do rolê
e o denominador diminui. Opções: a mais antiga, a com mais votos, o horário mais cedo.

## Decisão
- Quem propõe já entra com voto a favor, na mesma transação que cria a proposta.
- Antes de criar, a regra procura uma proposta **aberta** do mesmo rolê e do mesmo campo com o mesmo valor
  (horário igual; local igual ignorando maiúsculas e espaços extras). Se achar, grava só o voto a favor
  nela (trocando um eventual "contra") e não avisa ninguém de novo. A trava do rolê (`SELECT ... FOR UPDATE`,
  ADR-008) já serializa duas pessoas propondo o mesmo valor ao mesmo tempo, então não precisa de índice único.
- Voto a favor e contra valem em quantas propostas de horário a pessoa quiser. A chave primária
  (`proposal_id`, `user_id`) de `proposal_votes` garante um voto por pessoa e proposta, então ninguém
  fica a favor e contra do mesmo horário: o voto novo substitui o anterior.
- Se mais de uma passar de 50% na mesma recontagem, vence a com mais votos a favor; no empate, o horário
  mais cedo (`pickWinner`, função pura com teste). As outras abertas de horário são recusadas.

## Consequências
- Como o voto automático já conta, propor num rolê de 3 pessoas e receber mais um voto a favor já decide.
  Repetir uma proposta também pode completar a maioria; a mensagem na tela avisa quando isso acontece.
- Na prática, a saída de alguém só faz duas propostas cruzarem 50% juntas quando as duas tinham o mesmo
  número de votos, então o desempate pelo horário mais cedo é o que decide nesses casos.
- Nenhuma migração: só regra de domínio e testes.
