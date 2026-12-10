# ADR-032: Fotos de grupo no disco do servidor, atrás de uma interface

**Status:** aceita

## Contexto
O plano aprovado dá ao grupo uma foto opcional, posta pelo dono ao criar ou editar o grupo; sem foto, ficam
as iniciais. O servidor é uma instância pequena (Lightsail 2 GB) e o projeto evita custo novo. Também
queremos aprender S3 mais adiante, junto com a cópia de backup fora do servidor.

## Opções consideradas
| Critério | Disco do servidor (volume do Docker) | S3 |
| --- | --- | --- |
| Custo | Nenhum a mais | Centavos por mês neste volume |
| Configuração | Um volume no Compose | Bucket, usuário IAM, chaves no `.env` |
| Backup | Entra no `backup.sh` | Versionamento do bucket |
| Aprendizado de AWS | Nenhum | Bom, e reaproveita o bucket do backup |

## Decisão
- **Disco agora, S3 depois**, atrás da interface `FileStorage` (`put`, `get`, `remove`) em `src/lib/storage.ts`.
  `DiskStorage` grava em `UPLOADS_DIR` (no Docker, `/app/uploads`, volume `uploads`). Um `S3Storage` futuro
  troca só a função `getStorage`. As chaves são validadas para não sair da pasta.
- **Tratamento com sharp:** aceita JPEG, PNG e WebP até 5 MB, gira pelo EXIF, corta em quadrado (com foco
  na área de mais interesse) e salva WebP de 256 px. O original não é guardado. Tipos e tamanho são
  conferidos no servidor; o navegador só avisa antes, para poupar o envio.
- **Id novo a cada troca** (`groups.photo_id`, 128 bits aleatórios, índice único). A rota
  `/boramarcar/arquivos/<id>.webp` entrega com `Cache-Control: public, max-age=31536000, immutable`, porque
  aquele id nunca muda de conteúdo. A foto antiga é apagada depois de o banco apontar para a nova.
- **Quem vê:** a rota não pede login. O id é impossível de adivinhar e só aparece para quem vê o grupo
  (membros e quem tem um link de convite, no modal "Entrar no grupo?"). Foto de grupo apagado não é mais
  entregue, mas o arquivo fica, como o resto do histórico do grupo.
- **Envio:** pelo site, no próprio formulário do grupo (server action com limite de 6 MB); pela API,
  `PUT /grupos/{id}/foto` com a imagem crua no corpo e `DELETE` para voltar às iniciais.
- `backup.sh` guarda o volume num `fotos-*.tar.gz` ao lado do dump do banco, com a mesma rotação.

## Consequências
- O otimizador de imagens do Next não entra: a foto já sai pronta e pequena, servida por um `<img>`.
- Trocar para S3 depois exige copiar os arquivos do volume para o bucket; as chaves (`grupos/<id>.webp`)
  já servem como nomes de objeto.
