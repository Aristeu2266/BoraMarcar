# ADR-023: Apagar conta anonimizando a linha, com o histórico aparecendo como "Ex-membro"

**Status:** aceita (complementa a ADR-007)

## Contexto
O admin só conseguia desativar membros e rejeitar cadastros; as contas ficavam na tela para sempre.
Ele pediu para poder **apagar** contas desativadas e rejeitadas. A dúvida era o que fazer com o que a
pessoa deixou nos rolês: mensagens do chat, votos, propostas e rolês que ela criou. A escolha dele foi
apagar a conta e mostrar o que ficou como "Ex-membro".

No banco, `users.id` é referenciado por sessões, disponibilidades, presenças, votos, mensagens, avisos,
propostas (`proposed_by`) e rolês (`creator_id`), estes dois últimos sem `ON DELETE`.

## Opções consideradas
| Opção | Prós | Contras |
| --- | --- | --- |
| `DELETE` em cascata de tudo da pessoa | A linha some de verdade | Chats antigos ficam com buracos e votos somem de propostas já decididas; rolê criado por ela precisaria ser apagado ou ter outro criador |
| `DELETE` com `ON DELETE SET NULL` nas referências | A linha some de verdade | Colunas viram anuláveis; toda consulta que faz `inner join` com `users` passa a esconder linhas e precisa tratar autor vazio; votos não cabem (o usuário faz parte da chave primária) |
| Anonimizar a linha e marcar `status = 'deleted'` | Nenhuma consulta muda: o nome "Ex-membro" aparece sozinho em todo lugar que mostra o autor; histórico intacto; uma migração de uma linha (valor novo no enum) | A linha continua existindo, sem dados pessoais |

## Decisão
Anonimizar. Apagar (só para `disabled` ou `rejected`, numa transação com a linha travada):
- troca `display_name` por "Ex-membro", a cor do avatar por cinza e o `username` por `ex-membro-<id>`,
  que é único e nunca passa na validação de cadastro, então o usuário antigo fica livre para outra pessoa;
- troca a senha por um hash de uma senha aleatória descartada, e o status `deleted` também barra o login
  e qualquer sessão;
- apaga sessões, disponibilidades e avisos, que só serviam à pessoa.

Presenças em rolês futuros já saíram quando a conta foi desativada (a coroa passa adiante e rolê em que ela
estava sozinha é apagado); conta rejeitada nunca participou. As presenças e votos em rolês passados ficam,
como histórico.

A tela do admin pede confirmação dentro da própria linha ("Apagar" e depois "Apagar de vez"), sem
`confirm()` do navegador, e a conta apagada some da lista.

## Consequências
- Não tem volta: o nome e o usuário originais não ficam guardados em lugar nenhum (só nos backups antigos,
  que giram em 14 dias).
- O total de "membros" para a cor do calendário e a maioria continuam contando só `approved`, então a conta
  apagada não interfere.
- Se um dia for preciso apagar a linha de vez (ex.: pedido formal de exclusão), dá para reatribuir as
  referências a uma conta "Ex-membro" única e então fazer o `DELETE`.
