# ADR-022: Qualquer caminho fora do app redireciona para /boramarcar, por enquanto

**Status:** aceita (substitui a "raiz em branco" da ADR-001)

## Contexto
O domínio só tem um projeto, o BoraMarcar, em `/boramarcar`. A raiz mostrava uma página em branco e
qualquer outro caminho (`/abc`, um link digitado errado) também caía nela. Quem digitava só `arist.eu`
não chegava a lugar nenhum.

## Opções consideradas
| Opção | Prós | Contras |
| --- | --- | --- |
| Manter a raiz em branco | Nada muda | Quem digita só o domínio não acha o app |
| Servir o app direto na raiz (`basePath` vazio) | Endereço mais curto | Muda cookies, links e o Caddy; desfaz a ideia de um caminho por projeto (ADR-001) e teria que ser desfeito no próximo projeto |
| Redirecionar tudo para `/boramarcar` com 301 (permanente) | Navegadores e buscadores aprendem o destino | O navegador guarda o 301; quando a raiz ganhar uma página própria, quem já visitou continua sendo mandado para o app até limpar o cache |
| Redirecionar tudo para `/boramarcar` com 302 (temporário) | Resolve agora e não deixa rastro no navegador | Um pedido a mais a cada acesso pela raiz (irrelevante) |

## Decisão
302 para `/boramarcar`, no último `handle` do Caddy, que pega tudo que os blocos anteriores não pegaram.
O destino é sempre `/boramarcar`, sem levar o resto do caminho: `/abc` não existe no app, então
`/boramarcar/abc` só trocaria um caminho errado por uma página de "não encontrado".

Exceções, que vêm antes no Caddyfile:
- `/boramarcar` e `/boramarcar/*`: o app.
- `/rolezeiros/*`: continua com o 301 que mantém o caminho (ADR-021).
- `/robots.txt`: continua servido de `caddy/site`, porque robôs só procuram na raiz.

O `www` continua com 301 para o domínio principal mantendo o caminho; de lá, o 302 leva ao app.

## Consequências
- `caddy/site` fica só com o `robots.txt` em uso; o `index.html` em branco fica guardado para quando a
  raiz ganhar uma página.
- Para desfazer, basta trocar o último `handle` de volta para um `file_server`: como é 302, ninguém fica
  preso ao redirecionamento antigo.

## Depois: o "*" no redir
A primeira versão escrevia `redir /boramarcar 302`. O Caddy trata o primeiro argumento de uma diretiva
como filtro de caminho quando ele começa com `/`, então isso virou "se o caminho for `/boramarcar`,
redirecione para `302`": nada casava e a raiz respondia 200 vazio. O mesmo erro existia desde a ADR-021
no redirecionamento de `/rolezeiros`. O `caddy validate` não pega isso, porque a sintaxe é válida.

A correção é deixar o filtro explícito (`redir * /boramarcar 302`). No `/rolezeiros` havia um segundo
erro: dentro de um `handle` o Caddy ordena as diretivas pela ordem padrão dele, em que `redir` vem antes de
`uri`, então o `strip_prefix` ainda não tinha rodado e o destino saía `/boramarcar/rolezeiros/...`. Um
`route` dentro do `handle` mantém a ordem escrita. O CI agora sobe o Caddy e confere os
redirecionamentos com `curl` (`scripts/test-caddy.sh`), para um erro desse tipo não chegar à produção.
