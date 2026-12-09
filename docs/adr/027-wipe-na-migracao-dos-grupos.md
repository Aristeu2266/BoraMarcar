# ADR-027: Apagar o banco na migração dos grupos

**Status:** aceita

## Contexto
Com grupos, todo rolê precisa de um grupo (`events.group_id` obrigatório) e o enum de status perde
`pending` e `rejected`. Os dados que existiam eram só de teste, criados pelo Aristeu e amigos para
experimentar o app.

## Opções consideradas
| Opção | Prós | Contras |
| --- | --- | --- |
| Converter: criar um grupo "Rolezeiros" e pôr todos e todos os rolês nele | Nada se perde | Precisa de um dono com Google, que ainda não existe; código de conversão usado uma vez |
| **Apagar tudo, menos o admin, dentro da migração** | Migração simples; colunas novas já nascem obrigatórias | Não tem volta |
| Apagar à mão no servidor antes do deploy | Fora do código | Passo manual fácil de esquecer; o deploy é automático |

## Decisão
A migração `0004_grupos` começa com `TRUNCATE` de avisos, mensagens, votos, propostas, presenças, rolês,
disponibilidades e sessões, e `DELETE` de todas as contas menos o admin. Depois cria os grupos. **Sem backup
antes**, por decisão do Aristeu: só havia dados de teste. O deploy automático aplica a migração no start, e o
`setup.mjs` continua garantindo o admin.

## Consequências
- Depois do deploy, todo mundo cria conta de novo, e o primeiro grupo é criado por uma conta com Google.
- O backup diário anterior ao deploy ainda guarda os dados antigos por 14 dias, caso seja preciso consultar.
