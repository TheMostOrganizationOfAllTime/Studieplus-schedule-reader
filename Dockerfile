# The class server. See "Hosting the class server" in the README.
FROM node:24-trixie-slim

ENV NODE_ENV=production \
    PLAYWRIGHT_BROWSERS_PATH=/browsers \
    npm_config_update_notifier=false
WORKDIR /app

COPY package.json package-lock.json ./
# The server logs in to Unilogin with a browser, so Chromium has to be in the image.
RUN npm ci \
 && npx playwright install --with-deps --only-shell chromium \
 && npm cache clean --force \
 && rm -rf /var/lib/apt/lists/*

COPY lib lib
COPY server server

# The login and the schedules. Kept in a volume, so they survive updates.
ENV DATA_DIR=/data TZ=Europe/Copenhagen
RUN mkdir /data && chown node:node /data
VOLUME /data

USER node
EXPOSE 3000
HEALTHCHECK --interval=1m --timeout=10s --start-period=1m \
  CMD ["node", "-e", "fetch('http://localhost:3000/api').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "--import", "tsx", "server/server.ts"]
