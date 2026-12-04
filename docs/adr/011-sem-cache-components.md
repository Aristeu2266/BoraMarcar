# ADR-011: Next.js 16 sem Cache Components

**Status:** aceita

## Contexto
O Next.js 16 traz o modo Cache Components (`cacheComponents` + `partialPrefetching`), que pré-renderiza
uma "casca" estática e exige que toda leitura de cookie fique atrás de `<Suspense>` ou de `use cache: private`.

## Decisão
Desligado. Toda tela do Rolezeiros depende da sessão e de dados que mudam o tempo todo (votos, chat,
presença), então quase nada seria estático. O modelo clássico, em que a página que lê cookie é
renderizada por requisição e as Server Actions chamam `revalidatePath`, é mais simples de explicar e testar.

## Consequências
- Menos conceitos em jogo; nenhuma página "meio estática" mostrando dado velho.
- O Next anuncia que os dois modos vão virar padrão na próxima versão maior. Quando isso acontecer,
  a migração segue o guia "Authentication with Cache Components" e começa pelo layout autenticado.
