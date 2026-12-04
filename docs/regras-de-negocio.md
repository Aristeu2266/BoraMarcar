# Regras de negócio do Rolezeiros

Resumo das regras implementadas em `apps/rolezeiros/src/domain/`, todas validadas no servidor e cobertas por testes.

## Contas
- Cadastro com usuário (3 a 24 caracteres, minúsculo), nome de exibição e senha (mínimo 8). Sem e-mail.
- A conta nasce **pendente** e só vê a tela de espera até o admin aprovar.
- O **admin** é um usuário separado e único: aprova, rejeita, desativa, reativa e gera senha temporária.
  Não vê nem altera rolês e não aparece no calendário.
- Desativar ou rejeitar derruba as sessões da pessoa na hora.
- Desativar também tira a pessoa dos rolês que ainda não começaram, como se ela tivesse desmarcado presença
  (a coroa passa adiante e a maioria é recontada).

## Calendário de disponibilidade
- Cada membro marca um dia como livre **o dia todo** ou **a partir de um horário**, e pode desmarcar.
- Não dá para marcar dias que já passaram.
- Cada dia mostra quantos estão livres; tocar no dia mostra os nomes e horários.
- O calendário não tem ligação direta com os rolês (só mostra um 🎉 nos dias que têm rolê).

## Rolês
- Qualquer membro cria um rolê com nome, descrição, data, horário de chegada e local; quem cria entra
  com presença marcada e com a **coroa** de criador.
- Não há limite de rolês no mesmo dia. A **data nunca muda**: para outra data, cria-se outro rolê.
- Presença: qualquer membro marca ou desmarca em rolês futuros. A lista segue a ordem de chegada.
- **Nome e descrição**: só o criador muda, sem votação.
- **Horário e local** com o criador sozinho: ele muda direto.
- Um rolê vira **passado** quando data + horário de chegada passam: fica só para leitura, exceto o chat.

## Sair de um rolê
- Quem não é criador só sai; os votos dele nas propostas abertas somem e a maioria é recontada.
- Criador com outros presentes: a coroa passa para quem confirmou primeiro, que recebe um aviso.
- Criador sozinho: aviso "num rolê sem gente, não tem rolê" e, se ele confirmar, o rolê é apagado.

## Propostas e votação
Só quem tem presença propõe e vota. Quem propõe não vota automaticamente. Várias propostas podem estar abertas.

**Horário**
- Voto a favor ou contra. Contra vale em quantas propostas a pessoa quiser; **a favor, só em uma por vez**:
  votar a favor de outra retira o "a favor" anterior (o voto some, não vira contra).
- Mais de 50% dos presentes **a favor**: o horário muda na hora e as outras propostas de horário abertas são encerradas.
- Mais de 50% **contra**: a proposta é recusada. Metade exata não decide.
- Não dá para propor um horário que já passou; se a maioria chegar depois que o horário proposto passou, a proposta é recusada.

**Local**
- Presentes **apoiam** quantas propostas quiserem; os apoios são só indicativos.
- O criador vê a contagem e aceita ou recusa. Aceitar um local encerra as outras propostas de local.

**Expiração**
- Proposta sem decisão expira quando o rolê começa, e quem propôs recebe um aviso.

## Chat e avisos
- Cada rolê tem um chat; qualquer membro escreve, mesmo sem presença e mesmo em rolês passados.
- Avisos dentro do site, num pop-up ao entrar: votação aberta num rolê em que você está, resultado de
  votação, proposta expirada e coroa recebida.
