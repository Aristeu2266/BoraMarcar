# ADR-035: Contador de cervejas temporário em `/cerveja`

**Status:** aceita

## Contexto
É preciso uma página temporária em que cada pessoa diz o nome e quantas cervejas tomou, para depois contar
o total de cada um. Não tem relação com as contas e os grupos do BoraMarcar, e vai ser apagada depois.

## Decisão
- **App separado** (`apps/cerveja`), com container próprio: um arquivo Node sem dependências. Apagar
  depois é tirar a pasta, o serviço do Compose e a rota do Caddy, sem migração no banco do BoraMarcar.
- **Arquivo em vez de Postgres:** uma linha JSON por registro, num volume do Compose, gravada no disco
  antes de responder. Um processo só escreve, e o volume de dados é mínimo.
- **Cada confirmação soma** ao total da pessoa. Nomes iguais sem contar maiúsculas, acentos e espaços são
  a mesma pessoa. O formulário leva um id, então um toque duplo conta uma vez só.
- **Nome guardado num cookie** do celular por 90 dias, para quem lê o QR Code de novo só dizer a quantidade.
  Anotar para outra pessoa não troca o nome guardado, a não ser que ela marque a caixa.
- **Sem senha:** o total fica em `/cerveja/total`, sem link na página de registro.

## Consequências
- Quem souber o endereço do total consegue ver os nomes e as quantidades, e qualquer um pode registrar
  em nome de outra pessoa. Aceitável para o uso.
- Duas pessoas com o mesmo nome viram uma só; a lista de registros com horário ajuda a separar.
- O backup diário (`scripts/backup.sh`) não inclui esses registros.
