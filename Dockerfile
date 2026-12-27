FROM node:24-alpine

WORKDIR /app

# No dependencies to install; copy the app as it runs.
COPY package.json ./
COPY server.mjs index.html style.css meal-scan.css experience.css script.js meal-scan.js account.js experience.js theme-boot.js manifest.json robots.txt sitemap.xml icon.svg ./
COPY src ./src
COPY data ./data
COPY fonts ./fonts
COPY scripts ./scripts

# SQLite file lives here so it can be mounted as a volume.
RUN mkdir -p /app/var && chown -R node:node /app/var
USER node

ENV HOST=0.0.0.0 \
    PORT=4173 \
    DB_PATH=/app/var/fitcalc.sqlite \
    NODE_ENV=production

VOLUME ["/app/var"]
EXPOSE 4173

HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:4173/api/ready').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "--disable-warning=ExperimentalWarning", "server.mjs"]
