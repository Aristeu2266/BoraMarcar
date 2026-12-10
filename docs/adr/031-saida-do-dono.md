# ADR-031: Saída do dono com sucessor ou apagamento do grupo

**Status:** aceita

## Contexto
O grupo tem um dono só (ADR-026), que até aqui não podia sair. O plano aprovado define a saída: o dono
escolhe um sucessor entre os membros que podem ser donos; se ninguém pode, o grupo é apagado. Ser dono não
é transferível à mão, só nessa hora. No perfil, contas Google ganham "Permitir que outros grupos sejam
transferidos para mim" (ligado por padrão). O perfil passa a ter duas colunas na tela grande.

## Opções consideradas

**Quem escolhe o herdeiro**
| Opção | Prós | Contras |
| --- | --- | --- |
| Automático (membro mais antigo) | Nenhuma pergunta | O dono não decide para quem o grupo vai |
| **O dono escolhe numa lista de quem pode herdar** | Decisão de quem conhece o grupo | Um passo a mais ao sair |

**Nome repetido no herdeiro** (o nome é único por dono)
| Opção | Prós | Contras |
| --- | --- | --- |
| Bloquear a passagem | Simples | O dono fica preso se todos os herdeiros têm um grupo com o mesmo nome |
| **Sufixo " (2)", " (3)" como o Windows** | Nunca trava; o novo dono renomeia se quiser | Nome levemente diferente |

**Apagar o grupo**
| Opção | Prós | Contras |
| --- | --- | --- |
| Apagar as linhas | Banco limpo | Perde mensagens e rolês de quem participou; cascatas grandes |
| **Apagamento lógico (`groups.deleted_at`)** | Reversível pelo banco, se um dia precisar; nada some de outras tabelas | Toda consulta de grupo já filtra `deleted_at is null` |

## Decisão
- Pode herdar quem é membro, está ativo, tem Google, é dono de menos de `MAX_OWNED_GROUPS` (3) grupos ativos
  e deixa `users.allow_group_transfers` ligado. A lista sai em ordem de entrada no grupo.
- `leaveGroup` do dono: com `successorId`, trava o grupo e o herdeiro (`FOR UPDATE`, a mesma trava de criar
  grupo), confere de novo as regras, troca o dono, ajusta o nome e avisa o herdeiro (`group_inherited`).
  Depois, o antigo dono sai como qualquer membro (presença nos rolês futuros, links).
- Sem `successorId`: se alguém pode herdar, recusa (`successor_required`); senão exige `confirmDelete`
  (`confirm_delete_group`) e grava `deleted_at`. Convites pendentes para o grupo são apagados, os membros
  recebem `group_deleted` e as notificações de rolês do grupo somem do sino.
- Conta apagada pelo admin: cada grupo dela vai para o primeiro da lista de quem pode herdar; sem ninguém, é
  apagado. Conta só desativada continua dona, porque pode ser reativada.
- API: `GET /grupos/{id}/sucessores` e `POST /grupos/{id}/sair` com `sucessorId` ou `confirmarApagar`;
  `PATCH /eu` aceita `permitirReceberGrupos`.

## Consequências
- A tela de configurações do dono mostra "Sair do grupo" com a lista de herdeiros ou o aviso de que o grupo
  será apagado, já calculados no servidor.
- Quem desliga a opção nunca recebe um grupo, nem quando a conta do dono é apagada.
