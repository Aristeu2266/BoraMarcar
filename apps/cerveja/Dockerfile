# Contador de cervejas (docs/adr/035): um arquivo Node, sem dependências.
FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production DATA_DIR=/app/dados
RUN groupadd --system app && useradd --system --gid app --no-create-home app \
    && mkdir -p /app/dados && chown app:app /app/dados
COPY package.json server.mjs ./
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/cerveja').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.mjs"]
