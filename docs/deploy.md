# Deploy

Hoje o site roda num AWS Lightsail de 2 GB em Ohio ([ADR-005](adr/005-hospedagem.md)), mas qualquer servidor
Linux com Docker serve: o passo a passo abaixo vale para Lightsail/EC2, Oracle Cloud, Hostinger ou qualquer VPS.

## Requisitos do servidor
- Ubuntu 24.04 (ou similar), x86 ou ARM.
- 1 GB de RAM resolve (Next + Postgres + Caddy usam uns 300 a 400 MB em uso leve). Com 512 MB, crie swap.
- Portas 80 e 443 abertas no firewall do provedor (e 22 para SSH, de preferência só do seu IP).

## 1. DNS (Hostinger)
No painel da Hostinger, em DNS do domínio `arist.eu`:
- registro **A** de `@` apontando para o IP público do servidor (TTL 300);
- registro **CNAME** de `www` apontando para `arist.eu` (o Caddy redireciona o www para o endereço principal);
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
git clone https://github.com/Aristeu2266/BoraMarcar /opt/arist.eu
cd /opt/arist.eu
cp .env.example .env
nano .env
```
No `.env` de produção:
```sh
SITE_ADDRESS=arist.eu
WWW_ADDRESS=www.arist.eu
APP_URL=https://arist.eu
POSTGRES_PASSWORD=<openssl rand -hex 24>
ADMIN_PASSWORD=<senha forte que você vai compartilhar com quem administra>
GOOGLE_CLIENT_ID=<Client ID do Google, seção 8>
HTTP_PORT=80
HTTPS_PORT=443
```
```sh
docker compose up -d --build
docker compose logs -f boramarcar   # espere "[setup] admin criado" e "Ready"
```
Use `-hex` e não `-base64`: a senha do Postgres entra sem escape na `DATABASE_URL`, e `/`, `+`, `@`, `:`, `#` ou `?`
quebram a conexão com o banco.

Abra `https://arist.eu/boramarcar`, entre como `admin` e troque a senha pela tela do admin.
`https://www.arist.eu` deve redirecionar para `https://arist.eu`.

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
e preencha `BACKUP_REMOTE` no `.env` (ex.: `s3:arist-backups/boramarcar`).

Restaurar: `./scripts/restore.sh backups/boramarcar-AAAAMMDD-HHMMSS.sql.gz`.

As fotos de grupo ficam no volume `uploads` ([ADR-032](adr/032-fotos-de-grupo.md)) e o mesmo script guarda
uma cópia em `backups/fotos-*.tar.gz`. Para restaurar:
```sh
docker compose exec -T boramarcar tar -C /app/uploads -xzf - < backups/fotos-AAAAMMDD-HHMMSS.tar.gz
```

## 5. Atualizar
Automático: todo commit que entra na `main` e passa no CI vai para o ar sozinho
([ADR-016](adr/016-deploy-automatico.md)). Configuração única na seção 7.

Na mão, no servidor (ex.: se o GitHub Actions estiver fora do ar):
```sh
cd /opt/arist.eu
./scripts/deploy.sh "$(git ls-remote origin refs/heads/main | cut -f1)"
```
O script faz o `git pull` só por fast-forward, `docker compose up -d --build --wait` e limpa imagens velhas.

## 6. Checklist de segurança
- [ ] `.env` com senhas fortes e permissão `chmod 600 .env`.
- [ ] SSH só com chave (`PasswordAuthentication no`) e, se der, só do seu IP.
- [ ] Atualizações automáticas do sistema (`sudo apt install unattended-upgrades`).
- [ ] Postgres sem porta exposta (o Compose não publica a 5432).
- [ ] Backup remoto testado com uma restauração de verdade.
- [ ] Senha do admin trocada depois do primeiro login.
- [ ] Chave do deploy automático presa ao `scripts/deploy.sh` no `authorized_keys` (seção 7).

## 7. Deploy automático (configuração única)
O workflow `.github/workflows/deploy.yml` entra por SSH com uma chave que só pode rodar `scripts/deploy.sh`.

**No servidor** (SSH como `ubuntu`):
```sh
# 0. Uma vez só: traz o scripts/deploy.sh para o servidor. A partir daqui o próprio deploy faz o pull.
cd /opt/arist.eu && git pull --ff-only

# 1. Gera um par de chaves só para o deploy (sem senha, porque o GitHub vai usar sozinho)
ssh-keygen -t ed25519 -N "" -C "github-actions-deploy" -f ~/deploy_actions

# 2. Autoriza a chave, mas presa ao script: sem shell, sem túnel, sem nada além do deploy
echo "restrict,command=\"/opt/arist.eu/scripts/deploy.sh\" $(cat ~/deploy_actions.pub)" >> ~/.ssh/authorized_keys

# 3. Mostra o que vai para os secrets do GitHub
cat ~/deploy_actions                                                    # DEPLOY_SSH_KEY (chave privada inteira)
echo "$(curl -4s https://checkip.amazonaws.com) $(cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub)"   # DEPLOY_KNOWN_HOSTS

# 4. Depois de colar no GitHub, apaga a cópia da chave privada do servidor
rm ~/deploy_actions ~/deploy_actions.pub
```

**No GitHub**, em Settings > Secrets and variables > Actions > New repository secret:
| Secret | Valor |
| --- | --- |
| `DEPLOY_HOST` | IP estático do servidor |
| `DEPLOY_SSH_KEY` | saída do `cat ~/deploy_actions` (de `-----BEGIN` até `END-----`) |
| `DEPLOY_KNOWN_HOSTS` | linha `IP ssh-ed25519 AAAA...` do passo 3 |

Teste em Actions > Deploy > Run workflow. O servidor precisa estar na branch `main`, sem arquivos versionados
editados, e com o `git fetch` funcionando sem senha (a deploy key de leitura do GitHub já resolve).

**Proteção da main** (Settings > Rules > Rulesets > New branch ruleset), alvo `main`, já ativa:
exigir pull request, exigir os checks `BoraMarcar (lint, tipos, testes, build, e2e)` e `Imagem Docker e Compose`,
bloquear force push e exclusão, sem lista de bypass. No plano grátis do GitHub isso só existe em repositório
público (no privado, exige GitHub Pro), por isso o repositório é público.

## 8. Login com Google (configuração única)
O login com Google só precisa de um **Client ID** (não há segredo no servidor, ADR-024). Ele é criado no
Google Cloud Console, com a conta Google de quem administra o app.

1. Abra https://console.cloud.google.com, crie um projeto (ex.: `boramarcar`) e selecione-o.
2. Vá em **Google Auth Platform** (menu ☰ > APIs e serviços > Tela de permissão OAuth, ou busque por
   "Google Auth Platform") e clique em **Começar**:
   - Nome do app: `BoraMarcar`; email de suporte: o seu.
   - Público: **Externo**.
   - Dados de contato: o seu email. Aceite a política e clique em **Criar**.
3. Em **Branding** (Informações da marca): Página inicial `https://arist.eu/boramarcar`, Política de
   Privacidade `https://arist.eu/boramarcar/privacidade` (sem elas o Google não deixa publicar) e, em Domínios
   autorizados, `arist.eu`. O logo é opcional (enviar um logo exige verificação). Salve.
4. Em **Público-alvo**: clique em **Publicar app** e confirme, para passar de "Teste" para "Em produção".
   Como o app só pede nome, email e foto (escopos básicos), não precisa de verificação do Google.
   Em "Teste", só os emails da lista de usuários de teste (até 100) conseguem entrar: dá para testar
   assim antes de publicar.
5. Em **Clientes**: **Criar cliente** > Tipo **Aplicativo da Web**, nome `BoraMarcar web`.
   - **Origens JavaScript autorizadas**: `https://arist.eu`, e para testar no seu PC também
     `http://localhost` e `http://localhost:3000` (só o esquema, o domínio e a porta, sem caminho).
   - **URIs de redirecionamento autorizados**: deixe vazio (o botão usa popup).
   - Clique em **Criar** e copie o **ID do cliente** (`...apps.googleusercontent.com`).
     A chave secreta que aparece junto **não** é usada: não precisa guardar.
6. No servidor, coloque no `.env`: `GOOGLE_CLIENT_ID=<ID do cliente>` e rode `docker compose up -d`
   (só recria o container do app). No seu PC, o mesmo no `.env` da raiz (Compose) ou no
   `apps/boramarcar/.env.local` (`npm run dev`).
7. Teste em `https://arist.eu/boramarcar/entrar`: o botão "Continuar com o Google" aparece abaixo do formulário.

Se o botão mostrar erro de origem (`origin_mismatch`), confira a origem exata na etapa 5; mudanças no
Console podem levar alguns minutos para valer.
