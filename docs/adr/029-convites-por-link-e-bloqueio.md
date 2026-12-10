# ADR-029: Convites por link, permissões por membro e bloqueio por grupo

**Status:** aceita

## Contexto
Até aqui só o dono ficava no grupo: não havia como chamar ninguém (ADR-026). O plano aprovado pede convites
por link no estilo do Discord, com as mesmas opções de expiração e de usos, permissões "qualquer um /
apenas selecionados / apenas eu" e um dono que remove e bloqueia pessoas. O convite dentro do app, para
amigos, chega junto com as amizades.

## Opções consideradas

**Código do link**
| Opção | Prós | Contras |
| --- | --- | --- |
| UUID na URL | Já existe | Link longo e feio para mandar no WhatsApp |
| **8 caracteres aleatórios (sem 0/O, 1/l/I)** | Curto, fácil de ler; 57⁸ ≈ 1,1·10¹⁴ combinações | Precisa de índice único e nova tentativa em colisão |

**Entrar depois do login**
| Opção | Prós | Contras |
| --- | --- | --- |
| `?next=/convite/...` no login | Comum | Precisa passar pelo cadastro e pelo primeiro acesso do Google, e cada um redireciona de um jeito |
| **Cookie httpOnly com o código (1 hora)** | Login, cadastro e Google caem no início, que lê o cookie e mostra o modal | Um cookie a mais |

## Decisão
- Tabela `group_invite_links` (código único, criador, `max_uses`, `uses`, `max_age_seconds`, `expires_at`,
  `revoked_at`). Opções iguais às do Discord e na mesma ordem: expira após Nunca, 30 dias, **7 dias**, 1 dia,
  12 horas, 6 horas, 1 hora, 30 minutos; usos **Ilimitado**, 100, 50, 25, 10, 5, 1.
- Abrir "Convidar" mostra o meu link ativo do grupo, ou cria um com o padrão. "Gerar um novo link" só cria
  outro código se a configuração mudou; os antigos continuam valendo até expirar ou serem revogados.
- `/boramarcar/convite/<código>` é um route handler: logado, vai para `/?convite=<código>`; deslogado, grava o
  cookie `boramarcar_convite` e vai para `/entrar`, que mostra o nome do grupo. O início mostra o modal
  "Entrar no grupo?" (ou "Você já está no grupo"). O mesmo endereço servirá de deep link para o app.
- Entrar trava a linha do link (`FOR UPDATE`) e incrementa `uses`, com `CHECK uses <= max_uses` no banco.
  Quem já é membro não gasta uso. Cada recusa tem código e mensagem próprios: `invite_not_found`,
  `invite_revoked`, `invite_expired`, `invite_used_up` e `group_banned`.
- `group_permission_grants (group_id, user_id, permission)` guarda os escolhidos do modo "apenas
  selecionados", com chave estrangeira em cascata para `group_members`. As listas ficam guardadas mesmo fora
  desse modo, para não se perderem ao trocar e voltar. O dono sempre pode tudo.
- Ver e revogar links: o dono vê todos; os outros membros, só os seus.
- Sair ou ser removido é como desmarcar presença nos rolês futuros do grupo (coroa passa, maioria
  recontada) e revoga os links da pessoa no grupo. `group_bans` impede voltar por qualquer link;
  desbloquear não devolve a pessoa. O dono ainda não sai: a sucessão vem depois (ADR-026).

## Consequências
- Um link continua valendo se o dono depois restringir quem cria convites; para cortar, ele revoga na lista.
- Contas que abrem um link de um grupo apagado veem "Esse convite não existe ou o grupo foi apagado".
