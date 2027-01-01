# Contador de cervejas

App temporário em `/cerveja`: a pessoa diz o nome, quantas cervejas tomou e confirma.
Cada confirmação soma ao total dela. Nomes iguais sem contar maiúsculas, acentos e espaços são a mesma pessoa.

| Caminho | O que é |
| --- | --- |
| `/cerveja` | Registrar |
| `/cerveja/total` | Total de cada pessoa e a lista de registros (sem senha e sem link na página de registro) |

Os registros ficam em `registros.jsonl`, uma linha por registro, no volume `cerveja` do Compose.
Decisão: [ADR-035](../../docs/adr/035-contador-de-cervejas.md).

```sh
npm start   # http://localhost:3000/cerveja
npm test
```
