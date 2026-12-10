# ADR-028: Calendário com vários grupos e "Visível para" na disponibilidade

**Status:** aceita

## Contexto
Uma pessoa pode estar em vários grupos (ADR-026), mas o calendário juntava todo mundo numa conta só.
A ideia aprovada é a das agendas do Google Calendar: cada grupo é uma agenda que se liga e desliga, e cada
dia livre diz para quais grupos vale. Quem entra num grupo depois deve ver quem marcou "Todos".

## Opções consideradas

**Onde guardar os grupos ligados**
| Opção | Prós | Contras |
| --- | --- | --- |
| Cookie ou localStorage | Sem migração | Não vale no app nem em outro aparelho |
| **Coluna `visible_in_calendar` em `group_members`** | Uma linha por pessoa e grupo, que já existe; some junto quando a pessoa sai | Uma escrita no banco por clique |

**Como guardar o "Visível para"**
| Opção | Prós | Contras |
| --- | --- | --- |
| Só a lista de grupos | Um formato só | "Todos" vira a lista do dia, e grupos futuros ficam de fora |
| Uma linha de disponibilidade por grupo | Consulta simples | Horário repetido em várias linhas; "Todos" continua sem jeito |
| **Flag `all_groups` em `availabilities` + tabela `availability_groups`** | "Todos" inclui grupos futuros; continua uma linha por pessoa e dia | Uma tabela a mais |

## Decisão
- `group_members.visible_in_calendar` (padrão `true`: grupo novo entra ligado). A escolha é por membro e
  vale em qualquer aparelho. Rota: `PATCH /grupos/{id}/membros/eu`.
- `availabilities.all_groups` (padrão `true`) e `availability_groups (user_id, day, group_id)` com os grupos
  marcados quando não é "Todos". As duas chaves estrangeiras são em cascata: desmarcar o dia apaga a lista,
  e sair do grupo (apagar a linha de `group_members`) tira o grupo das minhas disponibilidades sem código.
- Vejo a disponibilidade de alguém quando dividimos um grupo **ligado no meu calendário** e o dia está
  visível para esse grupo (ou para "Todos"). A minha aparece sempre para mim.
- Contagens, bolinhas e 🎉 contam só os grupos ligados. A base da cor do dia é o número de pessoas
  distintas nesses grupos: quem está em dois grupos conta uma vez.
- O "Visível para" do modal começa com o que já foi salvo no dia. Num dia novo, começa com os grupos
  ligados; com todos ligados (ou nenhum), começa em "Todos". Não guarda a última escolha.
- Meu dia livre só para grupos desligados aparece com borda tracejada verde e não entra na contagem. Um dia
  marcado como "Todos" nunca fica assim, nem com todos os grupos desligados: vale para qualquer grupo, até
  os futuros, então aparece como livre normal (ajuste pedido em 2026-12-10).
- A lista de próximos rolês continua com todos os meus grupos: desligar um grupo só limpa o calendário.
- Rotas novas: `GET /calendario?de=&ate=` (no máximo 62 dias) e `PUT`/`DELETE /disponibilidade/{dia}`.

## Consequências
- A consulta de livres calcula, por linha, os grupos ligados em que vejo a pessoa; esses ids viram os
  ícones no modal do dia. O intervalo é sempre de um mês, então o custo é pequeno.
- Uma lista que fica vazia porque a pessoa saiu de todos os grupos marcados deixa o dia visível só para
  ela, que pode remarcar.
