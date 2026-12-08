# ADR-019: Data do rolê pode mudar, por proposta decidida pelo criador

**Status:** aceita (substitui a regra "a data nunca muda" das regras de negócio originais)

## Contexto
No começo, a data de um rolê era fixa: para outro dia, criava-se outro rolê. Na prática isso obrigava
a recriar o rolê, perder o chat e pedir para todo mundo marcar presença de novo. A tela do rolê também
passou a ter o dia, o horário e o local como botões que abrem um submenu de mudança, e o dia ficava
sem função.

## Opções consideradas
**Quem decide**
| Opção | Prós | Contras |
| --- | --- | --- |
| Maioria automática, como o horário | Igual a uma regra já conhecida | Mudar o dia afeta mais a agenda de cada um; uma maioria apertada podia empurrar o rolê para um dia ruim para o criador |
| **Criador decide, como o local** (escolhida) | Quem organizou tem a palavra final; os apoios mostram a vontade do grupo | Depende do criador entrar e decidir antes do rolê começar |

**Data e horário**
Duas propostas separadas (data e depois horário) ou uma só com horário opcional. Escolhida a proposta
única: "sábado às 20h" é uma decisão só, e duas votações em sequência deixariam o rolê num estado
intermediário estranho (o dia novo com o horário antigo).

## Decisão
- `proposal_field` ganha o valor `date` e `proposals` ganha `new_date`. A proposta de data exige
  `new_date` e aceita `new_time` opcional (horário novo junto). A constraint compara `field::text`,
  porque o Postgres não deixa usar um valor de enum novo na mesma transação que o criou, e as migrações
  rodam numa transação só.
- Mesmas regras de proposta repetida e voto automático da ADR-017: mesma data e mesmo horário viram apoio.
- `supportPlaceProposal`/`decidePlaceProposal` viraram `supportProposal`/`decideProposal`, valendo para
  local e data.
- Aceitar uma data encerra as outras de data e também as de horário, porque foram propostas para o dia
  antigo. As de local continuam.
- O criador sozinho no rolê muda data e horário direto, sem proposta.

## Consequências
- Migração `0001_proposta_de_data` (aditiva: um valor de enum, uma coluna nula e a constraint refeita).
- Um rolê que muda de dia continua com as mesmas presenças: quem não pode mais desmarca.
- A disponibilidade do calendário não se mexe; ela é independente dos rolês (ADR-006).
