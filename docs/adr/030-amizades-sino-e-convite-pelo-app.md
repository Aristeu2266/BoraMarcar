# ADR-030: Amizades, sino de notificações e convite para grupo pelo app

**Status:** aceita

## Contexto
O plano aprovado troca o pop-up de avisos, que aparecia por cima de tudo ao entrar, por um sino no menu.
Ele também cria amizades (pedido aceito, achado pelo nome de usuário) e o "Convidar" de dentro do app: no
modal de convite, primeiro os amigos e depois quem divide algum grupo comigo, cada um com "Convidar". A
pessoa convidada aceita ou recusa no sino. No perfil, "Permitir que não amigos te convidem para um grupo"
(ligado por padrão).

## Opções consideradas

**Guardar a amizade**
| Opção | Prós | Contras |
| --- | --- | --- |
| Uma linha por direção | Consulta simples ("meus amigos" = `where user_id = eu`) | Duas linhas para manter em sincronia |
| **Uma linha por par, com `user_a_id < user_b_id`** | Impossível ter meia amizade; o `CHECK` e a chave primária evitam duplicata | As consultas olham as duas colunas |

**Notificações antigas**
| Opção | Prós | Contras |
| --- | --- | --- |
| Job agendado | Limpa mesmo sem ninguém abrir | Um processo a mais para um app pequeno |
| **Apagar as minhas com mais de 30 dias ao abrir a lista** | Nenhuma peça nova; o índice por usuário já existe | Quem nunca abre acumula (pouco: só o que aconteceu com ela) |

## Decisão
- `friendships (user_a_id, user_b_id)` com `user_a_id < user_b_id`. `friend_requests` com status
  `pending | accepted | declined | cancelled` e índice único parcial no par (em qualquer ordem) enquanto
  pendente. Pedidos cruzados viram amizade na hora. Depois de uma recusa, a mesma pessoa só pede de novo
  após 7 dias (recusar não avisa quem pediu). Desfazer a amizade vale para os dois, sem aviso.
- A busca é pelo começo do nome de usuário (2 letras ou mais), sem listar todo mundo.
- Na busca do convite para grupo e na lista de membros, amigos e quem divide grupo comigo aparecem já na
  primeira letra, por nome ou usuário, com quem começa com o texto antes de quem só contém (como no
  Discord). Desconhecidos continuam só pelo começo do usuário. Na tela do grupo, a lista de membros vem com o
  dono, eu, meus amigos e os demais (com "+ amigo"), e uma lupa filtra enquanto digito (ajustes de 2026-12-10).
- `group_invites` (grupo, quem convidou, convidado, status, `expires_at` = 7 dias), com índice único parcial
  para um convite pendente por pessoa e grupo. Amigos sempre podem ser convidados; não amigos, só com
  `users.allow_non_friend_invites` ligado. Quem convida segue a mesma permissão do link (ADR-029); bloqueados
  e membros não aparecem. Entrar no grupo por um link apaga o convite pendente.
- `notifications` ganha `group_id`, `actor_id`, `group_invite_id` e `friend_request_id` (em cascata) e os tipos
  `event_created`, `group_invite`, `friend_request`, `friend_accepted` e `removed_from_group`. O texto é
  montado na leitura, então nome de grupo ou pessoa que muda aparece atualizado.
- Abrir o sino marca tudo como lido, menos convites e pedidos ainda sem resposta: esses continuam contando
  até a pessoa aceitar ou recusar. Responder marca como lido e o item mostra "Aceito", "Recusado" ou
  "Expirado".
- O sino atualiza pelo mesmo SSE da ADR-020 (`notice`). O pop-up, a rota `/api/avisos` e o atraso que
  segurava o pop-up atrás do modal de convite saíram.

## Consequências
- Notificação de grupo que a pessoa deixou continua no sino (por exemplo "Você foi removido do grupo X").
- O app futuro usa `GET /api/v1/notificacoes` e `POST /api/v1/notificacoes/lidas`, com as mesmas regras.
