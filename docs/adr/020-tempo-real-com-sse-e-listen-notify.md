# ADR-020: Tempo real com Server-Sent Events e LISTEN/NOTIFY do Postgres

**Status:** aceita (substitui a [ADR-009](009-polling.md))

## Contexto
Com a consulta periódica da ADR-009, o chat atualizava a cada 5 s, os avisos a cada 30 s e a tela do
rolê só quando a pessoa recarregava. Na prática:
- quem estava com o rolê aberto não via outra pessoa entrar nem a votação andar;
- os avisos pareciam aparecer "só quando alguma coisa acontecia" (na verdade, a cada 30 s ou numa navegação);
- dava para clicar para votar numa proposta que já tinha sido decidida. O servidor recusava (a regra
  trava o rolê e confere o status, ADR-008), mas a tela ficava errada.

## Opções consideradas
| Opção | Prós | Contras |
| --- | --- | --- |
| Diminuir o intervalo da consulta | Nada de novo | Muito mais requisições para quase nunca ter novidade; nunca é instantâneo |
| WebSocket | Mão dupla | Precisa de servidor próprio ao lado do Next (o Next não expõe WebSocket nas rotas); mais uma peça para manter |
| Serviço gerenciado (Pusher, Ably, API Gateway WebSocket) | Escala sozinho | Custo, conta nova, segredo novo; exagero para um grupo de amigos |
| **SSE + LISTEN/NOTIFY** (escolhida) | Funciona numa rota comum do Next, por HTTP normal; o Postgres que já existe faz o papel de barramento; o navegador reconecta sozinho | Só servidor → cliente (as escritas continuam pelas server actions, o que basta); uma conexão aberta por aba |

## Decisão
- **Publicar:** as regras de domínio chamam `publish()` (`pg_notify('rolezeiros', json)`) dentro da própria
  transação. O Postgres só entrega no commit: regra que falha não avisa ninguém, e o aviso nunca chega antes
  do dado estar gravado. `lockEvent` publica `{t:"event"}` (toda escrita num rolê passa por ele), `notify`
  publica `{t:"notice", users}`, o chat publica `{t:"chat"}` e o calendário `{t:"calendar"}`.
- **A mensagem não leva dados**, só o que mudou. A tela busca o estado novo pelos caminhos de sempre
  (`router.refresh()`, `/api/avisos`, `/api/roles/:id/mensagens`), com as mesmas checagens de sessão e permissão.
- **Ouvir:** um único `LISTEN` por processo do Node (`lib/live/bus.ts`) espalha as mensagens num `EventEmitter`.
  A rota `/api/ao-vivo` abre um stream SSE por aba, filtra os avisos pessoais pelo destinatário e manda um
  comentário a cada 25 s para a conexão não ser derrubada por inatividade.
- **Cliente:** um `EventSource` por aba (`<LiveUpdates>` no layout) repassa as mensagens como eventos do window.
  A tela inicial e a do rolê fazem `router.refresh()` (que mantém o estado da tela, como submenus abertos), o
  chat busca as mensagens novas e o pop-up busca os avisos. Ao reconectar ou ao voltar para a aba, todo mundo
  busca de novo, para cobrir o que passou durante a queda.
- **Garantia:** o chat continua consultando a cada 30 s e os avisos a cada 60 s, caso o stream caia sem o navegador perceber.
- **Proxy:** no Caddy, `/rolezeiros/api/ao-vivo` fica fora do `encode` (a compressão segura bytes num buffer) e com
  `flush_interval -1`. A resposta também manda `Cache-Control: no-transform`, que desliga a compressão do Next.
  O `scripts/deploy.sh` passa a reiniciar o Caddy quando o Caddyfile muda, porque o bind mount de arquivo continuaria
  mostrando a versão antiga.

## Consequências
- Mudanças aparecem para as outras pessoas em menos de um segundo, sem recarregar.
- O custo é uma conexão HTTP aberta por aba e uma conexão a mais com o banco por processo. Para o tamanho do grupo, irrelevante.
- Se um dia o app rodar em mais de um processo ou servidor, nada muda: cada processo faz o próprio `LISTEN`, e o
  Postgres entrega para todos.
- Testes: `tests/live.test.ts` confere que as escritas publicam e que uma regra que falha não publica; o e2e confere
  que a outra pessoa vê presença, proposta, aviso, mudança de horário e chat sem recarregar.
