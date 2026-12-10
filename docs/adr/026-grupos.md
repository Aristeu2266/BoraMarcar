# ADR-026: Grupos com um dono, limite de grupos e permissões por política

**Status:** aceita

## Contexto
O BoraMarcar nasceu para um grupo só de amigos: todo mundo via todos os rolês e o calendário de todos.
Com o cadastro livre (ADR-024), qualquer pessoa pode criar conta, então o app precisa separar as pessoas em
grupos, como o Discord separa servidores. O Aristeu decidiu: o grupo tem **um** dono (quem criou), que não
pode ser transferido à mão; só contas com Google são donas, até 3 grupos; o dono define "Quem pode criar um
rolê" e "Quem pode criar um convite" (qualquer um, apenas selecionados ou apenas eu); o rolê pertence a
exatamente um grupo e é privado a ele.

## Opções consideradas
| Opção | Prós | Contras |
| --- | --- | --- |
| Papéis por membro (admin, moderador, membro), como o Discord | Flexível | Mais telas e regras do que um grupo de amigos precisa; o Aristeu quis um dono só |
| **Um dono + políticas por ação** (`anyone`, `selected`, `owner`) | Simples de explicar na tela; cada permissão nova é só mais uma coluna de política | "Selecionados" precisa de uma tabela de concessões |
| Rolê em vários grupos | Junta grupos num rolê | Quem vê o quê fica confuso; o Aristeu quis um grupo por rolê |

## Decisão
- Tabelas `groups` (nome, descrição, dono, `create_event_policy`, `create_invite_policy`, `visibility`,
  `deleted_at`) e `group_members` (PK grupo + pessoa, `joined_at`). `events.group_id` é obrigatória e
  `events.visibility` nasce `group`, já pensando em rolês públicos.
- **Dono:** só conta com Google (`google_sub`), até `MAX_OWNED_GROUPS = 3` grupos ativos. O limite é conferido com a
  linha do dono travada (`SELECT ... FOR UPDATE`), como no `lockEvent`, para dois cliques não furarem.
- **Nome** único por dono entre os grupos ativos, sem diferenciar maiúsculas: índice único parcial em
  `(owner_id, lower(name)) where deleted_at is null`. Donos diferentes podem repetir nomes.
- **Quem é de fora não vê nada:** o `lockEvent` (toda escrita em rolê) e as leituras só acham o rolê se quem pede é
  membro do grupo dele, e o grupo não foi apagado. Para quem é de fora, o rolê e o grupo "não existem" (404),
  sem dizer que existem.
- **Calendário:** cada pessoa vê a disponibilidade dela e de quem divide pelo menos um grupo com ela, e a
  contagem do dia usa essa mesma base. Ligar e desligar grupos e o "Visível para" vêm depois (ADR-028).
- **Políticas:** `anyone` e `owner` já valem para criar rolê; a tela de configurações, o modo "selecionados"
  (tabela de concessões) e a política de convites chegam junto com os convites.
- **Ícone:** iniciais do nome sobre uma cor da paleta derivada do id (a foto vem depois).
- **Tela:** barra lateral "Meus grupos" na tela inicial (coluna à esquerda na tela grande, recolhida acima do
  calendário no celular), modal "Novo grupo", tela `/grupos/[id]` com rolês e membros, e o select "Grupo" ao
  criar rolê (só grupos em que a pessoa pode criar; com um só, já vem escolhido).
- **API:** `GET/POST /grupos`, `GET/PATCH /grupos/{id}`, `GET/POST /roles`, `GET /roles/{id}` e
  `PUT/DELETE /roles/{id}/presenca` (ADR-025). Propostas, votos e chat ganham rotas na sequência.

## Consequências
- Até os convites existirem, o grupo só tem o dono (o e2e e o seed põem membros direto no banco).
- Apagar uma conta (ADR-023) tira a pessoa dos grupos em que ela não é dona. Grupo de dono apagado ou
  desativado continua até existir a sucessão do dono. (Atualizado pela ADR-031: os grupos de uma conta
  apagada passam adiante na hora; o de dono só desativado continua com ele.)
- Toda consulta de rolê passa por "meus grupos": um índice em `events.group_id` e em `group_members.user_id`
  mantém isso barato.
