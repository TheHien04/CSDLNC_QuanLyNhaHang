FROM node:22-alpine

ENV NODE_ENV=production \
    APP_HOST=0.0.0.0 \
    APP_PORT=4173

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --chown=node:node server.mjs app.js locale-vi.js locale-en.js locale-ja.js i18n.js index.html styles.css brand.svg sushi-hero.svg manifest.webmanifest service-worker.js offline.html ./

USER node
EXPOSE 4173
CMD ["node", "server.mjs"]
