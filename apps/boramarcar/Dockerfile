# syntax=docker/dockerfile:1.7
# Imagem de produção do BoraMarcar: build do Next em modo standalone,
# rodando como usuário sem privilégios. Migrações e admin rodam no start.

FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
# Segredo opcional "ca": certificado de proxy corporativo, se a rede exigir.
RUN --mount=type=cache,target=/root/.npm \
    --mount=type=secret,id=ca,required=false \
    if [ -f /run/secrets/ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/ca; fi; \
    npm ci --no-audit --no-fund

FROM node:22-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
RUN groupadd --system app && useradd --system --gid app --no-create-home app \
    && mkdir -p /app/uploads && chown app:app /app/uploads
# Fotos de grupo (docs/adr/032): um volume do Compose montado aqui guarda as fotos entre deploys.
ENV UPLOADS_DIR=/app/uploads
COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
COPY --from=build --chown=app:app /app/drizzle ./drizzle
COPY --from=build --chown=app:app /app/scripts/setup.mjs ./scripts/setup.mjs
# O script de setup usa o migrator do Drizzle, que o rastreamento do Next não inclui.
COPY --from=deps --chown=app:app /app/node_modules/drizzle-orm ./node_modules/drizzle-orm
COPY --from=deps --chown=app:app /app/node_modules/postgres ./node_modules/postgres
COPY --from=deps --chown=app:app /app/node_modules/@node-rs ./node_modules/@node-rs
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/boramarcar/entrar').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["sh", "-c", "node scripts/setup.mjs && exec node server.js"]
