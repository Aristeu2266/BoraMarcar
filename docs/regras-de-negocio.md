# Regras de negócio do BoraMarcar

Resumo das regras implementadas em `apps/boramarcar/src/domain/`, todas validadas no servidor e cobertas por testes.

## Contas
- Dois jeitos de criar conta, sem aprovação (ADR-024): usuário (3 a 24 caracteres, minúsculo), nome de exibição
  e senha (mínimo 8); ou **Google**, em que a pessoa só escolhe usuário e nome no primeiro acesso, sem senha.
- Uma conta com senha pode **ligar o Google** no perfil e passa a entrar pelos dois caminhos. Uma conta Google
  liga a uma conta só. Conta só com Google não entra por senha nem troca senha.
- No máximo 5 cadastros por hora por IP; login com limite de tentativas por usuário e por IP.
- O **admin** é um usuário separado e único: desativa, reativa, gera senha temporária e apaga contas desativadas
  (ou rejeitadas, de antes do cadastro livre). Não vê nem altera rolês e não aparece no calendário.
- Desativar derruba as sessões da pessoa na hora.
- Desativar também tira a pessoa dos rolês que ainda não começaram, como se ela tivesse desmarcado presença
  (a coroa passa adiante e a maioria é recontada). Rolê em que ela estava sozinha é apagado.
- Apagar uma conta não tem volta: nome, usuário, senha, Google, disponibilidades e avisos somem, o usuário fica livre
  para outro cadastro, e mensagens, votos e propostas antigas passam a aparecer como **Ex-membro** (ADR-023).

## Grupos
- Todo rolê é de um **grupo**, e só os membros do grupo veem o rolê, a presença, as propostas e o chat (ADR-026).
- Só conta com Google cria grupo, e cada pessoa é dona de no máximo **3** grupos ativos. Quem cria é o **dono**.
- O nome do grupo é único entre os grupos do mesmo dono (sem diferenciar maiúsculas); a descrição é opcional.
- **Foto (ADR-032):** opcional, só o dono põe, troca ou tira, ao criar ou editar o grupo. JPEG, PNG ou WebP até
  5 MB; vira um quadrado de 256 px. Sem foto, o ícone mostra as iniciais do nome.
- Só o dono muda nome, descrição e permissões. Quem não é membro não vê o grupo.
- **Permissões (ADR-029):** "Quem pode criar um rolê" e "Quem pode criar um convite", cada uma **qualquer um**
  (padrão), **apenas selecionados** (o dono marca os membros) ou **apenas eu**. O dono sempre pode tudo.
- **Convite por link:** `/boramarcar/convite/<código>`. Quem tem o link entra direto, depois de confirmar no
  modal "Entrar no grupo?". Sem login, o link leva ao login e, depois de entrar ou criar a conta, o modal
  aparece sozinho. Opções iguais às do Discord: expira após Nunca, 30 dias, 7 dias (padrão), 1 dia, 12 horas,
  6 horas, 1 hora ou 30 minutos; usos Ilimitado (padrão), 100, 50, 25, 10, 5 ou 1. "Gerar um novo link" só
  cria outro código se a configuração mudou. Quem já é membro não gasta uso.
- O link é recusado com o motivo quando expirou, chegou ao máximo de usos, foi revogado, o grupo foi
  apagado ou a pessoa está bloqueada.
- Nas configurações, o dono vê e revoga todos os links que ainda valem; os outros membros, só os seus.
- **Sair e remover:** qualquer membro sai. Sair ou ser removido tira a presença dos rolês futuros do grupo
  (a coroa passa adiante) e revoga os links da pessoa.
- **Saída do dono (ADR-031):** o dono escolhe quem fica com o grupo entre os membros que podem herdar: têm
  Google, são donos de menos de 3 grupos e deixam ligado, no perfil, "Permitir que outros grupos sejam
  transferidos para mim" (padrão: ligado). O herdeiro é avisado no sino. Se ele já tem um grupo com o mesmo
  nome, o herdado ganha " (2)", " (3)" e assim por diante.
- Se ninguém pode herdar, sair **apaga o grupo** depois de confirmar: ele some para todos, com os rolês e o
  histórico, e os membros são avisados. Com alguém que pode herdar, apagar não é opção.
- Quando o admin apaga a conta de um dono, cada grupo dele passa para quem está há mais tempo no grupo e
  pode herdar; sem ninguém, o grupo é apagado.
- **Bloquear:** só o dono. Remove e impede voltar por qualquer link. Desbloquear não devolve a pessoa, que
  precisa de um link que ainda valha.

## Calendário de disponibilidade
- Cada membro marca um dia como livre **o dia todo** ou **a partir de um horário**, e pode desmarcar.
- No modal do dia, a sua linha vem no topo da lista de livres, com o botão **Desmarcar** à direita; depois vem
  quem está livre o dia todo e então por horário, do mais cedo ao mais tarde.
- Não dá para marcar dias que já passaram.
- Cada dia mostra quantos estão livres; tocar no dia mostra os nomes, os horários e os ícones dos grupos em
  que você vê a pessoa.
- **Grupos ligados (ADR-028):** cada grupo da barra lateral tem uma caixa que liga e desliga o grupo no seu
  calendário, como as agendas do Google Calendar. Grupo novo entra ligado, e a escolha vale em qualquer
  aparelho. Livres, contagens, cores e 🎉 consideram só os grupos ligados; quem está em dois deles conta uma
  vez. A sua própria marcação aparece sempre; se ela vale só para grupos desligados, o dia fica com borda
  tracejada verde, a bolinha vira um anel e você não entra na contagem nem na cor do dia. A lista de próximos rolês não muda.
- **Visível para:** ao marcar o dia, você escolhe "Todos" (inclusive grupos em que entrar depois) ou alguns
  grupos. Num dia novo a escolha começa com os grupos ligados no calendário (todos ligados = "Todos"); ao
  mudar o horário, começa com o que você já tinha salvo. Sair de um grupo tira o grupo das suas marcações.
- O calendário não tem ligação direta com os rolês (só mostra um 🎉 nos dias que têm rolê).

## Rolês
- Quem pode criar rolê no grupo cria um rolê, escolhendo o grupo, com nome, descrição, data, horário de chegada e local; quem cria entra
  com presença marcada e com a **coroa** de criador.
- Não há limite de rolês no mesmo dia.
- Presença: qualquer membro marca ou desmarca em rolês futuros. A lista segue a ordem de chegada.
- **Nome e descrição**: só o criador muda, sem votação.
- **Data, horário e local** com o criador sozinho: ele muda direto.
- Um rolê vira **passado** quando data + horário de chegada passam: fica só para leitura, exceto o chat.

## Sair de um rolê
- Quem não é criador só sai; os votos dele nas propostas abertas somem e a maioria é recontada.
- Criador com outros presentes: a coroa passa para quem confirmou primeiro, que recebe um aviso.
- Criador sozinho: aviso "num rolê sem gente, não tem rolê" e, se ele confirmar, o rolê é apagado.

## Propostas e votação
Só quem tem presença propõe e vota. Quem propõe já entra votando a favor (ou apoiando, no caso de local e data).
Várias propostas podem estar abertas, mas nunca duas com o mesmo valor: propor um horário, local ou data que já tem
proposta aberta só conta o seu voto a favor (ou apoio) nela. Local igual ignora maiúsculas e espaços extras.

**Horário**
- Voto a favor ou contra, em quantas propostas a pessoa quiser, mas nunca a favor e contra da mesma.
- Mais de 50% dos presentes **a favor**: o horário muda na hora e as outras propostas de horário abertas são encerradas.
- Se duas passarem de 50% ao mesmo tempo (quando alguém sai do rolê), vence a com mais votos a favor;
  no empate, o horário mais cedo.
- Mais de 50% **contra**: a proposta é recusada. Metade exata não decide.
- Não dá para propor um horário que já passou; se a maioria chegar depois que o horário proposto passou, a proposta é recusada.

**Local**
- Presentes **apoiam** quantas propostas quiserem; os apoios são só indicativos.
- O criador vê a contagem e aceita ou recusa. Aceitar um local encerra as outras propostas de local.

**Data**
- A proposta de data pode trazer um horário novo junto (por exemplo, "sábado às 20h"); sem horário novo,
  o horário de chegada continua o mesmo. Para mudar só o horário, usa-se a proposta de horário.
- Funciona como o local: presentes apoiam, o criador aceita ou recusa.
- Aceitar uma data encerra as outras propostas de data **e de horário** abertas, pensadas para o dia antigo.
- Não dá para propor nem aceitar uma data e horário que já passaram.

**Expiração**
- Proposta sem decisão expira quando o rolê começa, e quem propôs recebe um aviso.

## Amizades
- "Adicionar amigo" (busca pelo começo do nome de usuário, 2 letras ou mais) manda um pedido, que chega no
  sino. Aceito, vale para os dois lados. Se os dois pedirem, viram amigos na hora.
- Quem pede pode cancelar enquanto não houver resposta. Recusar não avisa; a mesma pessoa só pede de novo
  depois de 7 dias.
- Qualquer um dos dois desfaz a amizade, sem aviso.

## Convite para grupo pelo app
- No "Convidar", primeiro os amigos e depois quem divide algum grupo comigo ("Fulano [Grupo]"); a busca
  acha qualquer pessoa pelo nome de usuário. Membros e bloqueados no grupo não aparecem.
- Não amigos só podem ser convidados se deixaram ligado, no perfil, "Permitir que não amigos te convidem para
  um grupo" (padrão: ligado). Amigos sempre podem.
- O convite chega no sino com Aceitar e Recusar e vale 7 dias. Um convite pendente por pessoa e grupo.
  Entrar no grupo por um link apaga o convite.

## Chat e sino
- Cada rolê tem um chat; qualquer membro escreve, mesmo sem presença e mesmo em rolês passados.
- O sino no menu mostra: rolê novo num grupo seu, votação aberta num rolê em que você está, resultado de
  votação, proposta expirada, coroa recebida, convite para grupo, pedido de amizade, pedido aceito e remoção
  de um grupo. O número conta o que não foi lido.
- Abrir o sino marca tudo como lido, menos convites e pedidos sem resposta. Notificações com mais de 30
  dias são apagadas.
