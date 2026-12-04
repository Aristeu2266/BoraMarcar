# Deploy

Qualquer servidor Linux com Docker serve: o provedor ainda está em aberto ([ADR-005](adr/005-hospedagem.md)).
O passo a passo abaixo vale para AWS Lightsail/EC2, Oracle Cloud, Hostinger ou qualquer VPS.

## Requisitos do servidor
- Ubuntu 24.04 (ou similar), x86 ou ARM.
- 1 GB de RAM resolve (Next + Postgres + Caddy usam uns 300 a 400 MB em uso leve). Com 512 MB, crie swap.
- Portas 80 e 443 abertas no firewall do provedor (e 22 para SSH, de preferência só do seu IP).

## 1. DNS (Hostinger)
No painel da Hostinger, em DNS do domínio `arist.eu`:
- registro **A** de `@` apontando para o IP público do servidor (TTL 300);
- opcional: **AAAA** se o servidor tiver IPv6.

Confira com `dig +short arist.eu` antes de subir o Caddy: ele só emite o certificado quando o DNS já aponta para o servidor.

## 2. Preparar o servidor
```sh
# Docker oficial
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER   # saia e entre de novo no SSH

# Swap de 1 GB (recomendado em máquinas de 512 MB a 1 GB)
sudo fallocate -l 1G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

## 3. Subir
```sh
sudo mkdir -p /opt/arist.eu && sudo chown $USER /opt/arist.eu
git clone https://github.com/Aristeu2266/arist.eu /opt/arist.eu
cd /opt/arist.eu
cp .env.example .env
nano .env
```
No `.env` de produção:
```sh
SITE_ADDRESS=arist.eu
APP_URL=https://arist.eu
POSTGRES_PASSWORD=<openssl rand -base64 24>
ADMIN_PASSWORD=<senha forte que você vai compartilhar com quem administra>
HTTP_PORT=80
HTTPS_PORT=443
```
```sh
docker compose up -d --build
docker compose logs -f rolezeiros   # espere "[setup] admin criado" e "Ready"
```
Abra `https://arist.eu/rolezeiros`, entre como `admin` e troque a senha pela tela do admin.

> Em máquinas pequenas o `next build` dentro do Docker pode ficar lento. Se apertar, gere a imagem no
> GitHub Actions ou na sua máquina e envie para um registry (GHCR); aí o servidor só faz `docker compose pull`.

## 4. Backup diário (RNF06)
```sh
crontab -e
# todo dia às 4h
0 4 * * * cd /opt/arist.eu && ./scripts/backup.sh >> backups/backup.log 2>&1
```
O script guarda os 14 últimos em `backups/`. Para ter cópia **fora do servidor**, instale o
[rclone](https://rclone.org/), configure um destino (`rclone config`: S3, Backblaze B2, Google Drive...)
e preencha `BACKUP_REMOTE` no `.env` (ex.: `s3:arist-backups/rolezeiros`).

Restaurar: `./scripts/restore.sh backups/rolezeiros-AAAAMMDD-HHMMSS.sql.gz`.

## 5. Atualizar
```sh
cd /opt/arist.eu
git pull
docker compose up -d --build   # migrações novas rodam sozinhas no start
docker image prune -f
```

## 6. Checklist de segurança
- [ ] `.env` com senhas fortes e permissão `chmod 600 .env`.
- [ ] SSH só com chave (`PasswordAuthentication no`) e, se der, só do seu IP.
- [ ] Atualizações automáticas do sistema (`sudo apt install unattended-upgrades`).
- [ ] Postgres sem porta exposta (o Compose não publica a 5432).
- [ ] Backup remoto testado com uma restauração de verdade.
- [ ] Senha do admin trocada depois do primeiro login.
