#!/usr/bin/env sh
# Sobe só o Caddy com o Caddyfile do repositório e confere os redirecionamentos com curl.
# Roda no CI (job "Imagem Docker e Compose"); na máquina: ./scripts/test-caddy.sh
# Os apps não precisam estar no ar.
set -eu

cd "$(dirname "$0")/.."
port="${CADDY_TEST_PORT:-8089}"
name="caddy-test-$$"

docker run -d --rm --name "$name" -p "$port:80" \
  -v "$PWD/caddy/Caddyfile:/etc/caddy/Caddyfile:ro" \
  -v "$PWD/caddy/site:/srv/site:ro" \
  caddy:2-alpine > /dev/null
trap 'docker stop "$name" > /dev/null' EXIT

# Espera o Caddy responder.
i=0
until curl -s -o /dev/null "http://localhost:$port/robots.txt"; do
  i=$((i + 1))
  [ "$i" -lt 30 ] || { echo "Caddy não subiu"; docker logs "$name"; exit 1; }
  sleep 1
done

fail=0
# expect <caminho> <status> <Location esperado ou vazio>
expect() {
  got="$(curl -s -o /dev/null -w '%{http_code} %header{location}' "http://localhost:$port$1")"
  want="$2 $3"
  if [ "$got" = "$want" ]; then
    echo "ok    $1 -> $got"
  else
    echo "FALHA $1 -> '$got' (esperado '$want')"
    fail=1
  fi
}

expect / 302 /boramarcar
expect /teste 302 /boramarcar
expect "/qualquer/coisa?x=1" 302 /boramarcar
expect "/rolezeiros/entrar?x=1" 301 "/boramarcar/entrar?x=1"
expect /rolezeiros/ 301 /boramarcar/
# Sem o container no ar, 502 mostra que o caminho chega ao contador em vez de ser redirecionado.
expect /cerveja 502 ""
expect /cerveja/total 502 ""
expect /cervejaria 302 /boramarcar
expect /robots.txt 200 ""

exit "$fail"
