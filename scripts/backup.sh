#!/usr/bin/env sh
# Backup diário do Postgres (RNF06): pg_dump comprimido em ./backups,
# mantém os 14 mais recentes e, se BACKUP_REMOTE estiver definido, envia uma
# cópia para fora do servidor com rclone (S3, Backblaze, Google Drive...).
#
# Agendar no servidor (crontab -e), todo dia às 4h:
#   0 4 * * * cd /opt/arist.eu && ./scripts/backup.sh >> backups/backup.log 2>&1
set -eu

cd "$(dirname "$0")/.."
. ./.env

mkdir -p backups
stamp="$(date +%Y%m%d-%H%M%S)"
tmp="backups/.boramarcar-$stamp.sql"
file="backups/boramarcar-$stamp.sql.gz"

# Sem pipe: se o pg_dump falhar, o script para aqui e nenhum backup antigo é apagado.
if ! docker compose exec -T db pg_dump -U "${POSTGRES_USER:-rolezeiros}" -d "${POSTGRES_DB:-rolezeiros}" --clean --if-exists > "$tmp"; then
  echo "ERRO: pg_dump falhou; backups antigos mantidos" >&2
  rm -f "$tmp"
  exit 1
fi
if ! grep -q "PostgreSQL database dump complete" "$tmp"; then
  echo "ERRO: dump incompleto; backups antigos mantidos" >&2
  rm -f "$tmp"
  exit 1
fi
gzip -c "$tmp" > "$file"
rm -f "$tmp"
echo "backup salvo em $file ($(du -h "$file" | cut -f1))"

# Apaga só os arquivos antigos destes padrões, do 15º em diante. O app se chamava Rolezeiros
# (docs/adr/021): os backups antigos rolezeiros-*.sql.gz entram na mesma fila e saem sozinhos.
# A ordem é pela data no nome (o que vem depois do primeiro "-"), não pelo prefixo.
find backups -maxdepth 1 -type f \( -name 'boramarcar-*.sql.gz' -o -name 'rolezeiros-*.sql.gz' \) |
  awk '{ stamp = $0; sub(/^.*\/[a-z]+-/, "", stamp); print stamp "\t" $0 }' |
  sort -r | cut -f2- | tail -n +15 | while read -r old; do
  rm -f "$old"
done

# Fotos de grupo (docs/adr/032): o volume inteiro num .tar.gz. São poucas e pequenas (WebP de 256 px).
photos="backups/fotos-$stamp.tar.gz"
if docker compose exec -T boramarcar tar -C /app/uploads -czf - . > "$photos"; then
  echo "fotos salvas em $photos ($(du -h "$photos" | cut -f1))"
else
  echo "AVISO: cópia das fotos falhou; o backup do banco está feito" >&2
  rm -f "$photos"
  photos=""
fi
find backups -maxdepth 1 -type f -name 'fotos-*.tar.gz' | sort -r | tail -n +15 | while read -r old; do
  rm -f "$old"
done

if [ -n "${BACKUP_REMOTE:-}" ]; then
  rclone copy "$file" "$BACKUP_REMOTE"
  if [ -n "$photos" ]; then rclone copy "$photos" "$BACKUP_REMOTE"; fi
  echo "cópia enviada para $BACKUP_REMOTE"
fi
