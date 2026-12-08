# ADR-018: Tema escuro por padrão, escolhido no perfil e guardado em cookie

**Status:** aceita

## Contexto
O app já tinha tema claro e escuro, mas seguia só o `prefers-color-scheme` do aparelho. Quem usa o
sistema no modo claro (o padrão do Windows) nunca via o escuro. O pedido: abrir escuro para todo mundo
e deixar cada pessoa escolher escuro, claro ou "igual ao sistema" na tela de perfil, sem precisar
guardar no banco.

## Opções consideradas
| Onde guardar | Prós | Contras |
| --- | --- | --- |
| Coluna no usuário (banco) | Vale em qualquer aparelho | Migração e action para algo cosmético; pedido explícito foi não usar o banco |
| `localStorage` | Só no navegador, nada no servidor | O servidor não sabe o tema: a página pisca no tema errado até o JS rodar, ou precisa de um script inline no `<head>` |
| **Cookie** (escolhida) | Só no navegador e o servidor lê na hora de montar o HTML, então a página já chega no tema certo | Mais um cookie (pequeno, não sensível) |

## Decisão
- Cookie `tema` com `dark`, `light` ou `system` (padrão `dark` quando não existe), `path=/boramarcar`,
  validade de 1 ano, gravado pelo navegador (`document.cookie`).
- O layout raiz lê o cookie e põe `data-theme` no `<html>`; `generateViewport` ajusta a cor da barra
  do navegador no celular. No CSS, `:root` é o claro, `[data-theme="dark"]` é o escuro e
  `[data-theme="system"]` usa o escuro dentro de `@media (prefers-color-scheme: dark)`.
- O seletor fica no perfil e troca o atributo na hora, sem recarregar.

## Consequências
- Sem migração e sem piscar tema na carga.
- Ler cookie no layout raiz deixa todas as páginas dinâmicas, o que já acontecia por causa da sessão.
- A escolha vale por navegador: no celular e no PC a pessoa escolhe separado.
- O bloco de cores do escuro aparece duas vezes no CSS (escolhido e via sistema) e precisa ficar igual.
