#!/usr/bin/env sh
# Atualiza a produção para um commit da main e sobe os containers de novo.
#
# Quem chama é o workflow .github/workflows/deploy.yml, por SSH, com uma chave que
# só pode rodar este script (command="..." no authorized_keys; veja docs/deploy.md).
# O SHA chega em SSH_ORIGINAL_COMMAND. Na mão, no servidor: ./scripts/deploy.sh <sha>
set -eu

cd "$(dirname "$0")/.."

sha="${1:-${SSH_ORIGINAL_COMMAND:-}}"

# Só aceita um SHA completo: nada do que vem pelo SSH vira comando.
case "$sha" in
  "" | *[!0-9a-f]*)
    echo "uso: deploy.sh <sha de 40 caracteres hexadecimais>" >&2
    exit 2
    ;;
esac
if [ "${#sha}" -ne 40 ]; then
  echo "uso: deploy.sh <sha de 40 caracteres hexadecimais>" >&2
  exit 2
fi

# Um deploy por vez, mesmo se alguém rodar na mão ao mesmo tempo que o workflow.
exec 9>/tmp/arist-deploy.lock
flock 9

git fetch --quiet origin main

if ! git merge-base --is-ancestor "$sha" origin/main 2>/dev/null; then
  echo "ERRO: $sha não está na main; nada foi feito" >&2
  exit 1
fi

# Se um deploy mais novo já passou na frente, não volta para trás.
current="$(git rev-parse HEAD)"
if [ "$current" != "$sha" ] && git merge-base --is-ancestor "$sha" "$current"; then
  echo "O servidor já está em $(git rev-parse --short HEAD), mais novo que $(printf %.7s "$sha"); nada a fazer"
  exit 0
fi

# Só avança (fast-forward): se alguém editou arquivos versionados no servidor, falha em vez de sobrescrever.
git merge --ff-only --quiet "$sha"
echo "Código em $(git log -1 --format='%h %s')"

# --wait espera os containers ficarem saudáveis (healthcheck do Dockerfile) e falha se não ficarem.
docker compose up -d --build --remove-orphans --wait --wait-timeout 300

# O Caddyfile entra no container por bind mount de arquivo. O git troca o arquivo por um novo
# (outro inode), então o container continuaria vendo o antigo: reinicia o Caddy quando ele muda.
if ! git diff --quiet "$current" HEAD -- caddy/; then
  echo "Caddyfile mudou: reiniciando o Caddy"
  docker compose restart caddy
fi
docker image prune -f > /dev/null

echo "Deploy concluído: $(git rev-parse --short HEAD)"
