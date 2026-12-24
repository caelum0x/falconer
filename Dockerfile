# Falconer on Node 22 (arm64 and amd64): the app built once, the engine serving it and the API.
FROM node:22-bookworm
WORKDIR /app
RUN npm i -g pnpm@12.23.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY engine/package.json engine/
COPY app/package.json app/
RUN CI=true pnpm install --frozen-lockfile
COPY . .
RUN pnpm --dir app run build && mkdir -p .falconer && chown node:node .falconer deployments engine/recordings
USER node
ENV FALCONER_HOST=0.0.0.0 PORT=8787 NODE_ENV=production
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=300s CMD node -e "fetch('http://127.0.0.1:8787/api/world').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
# first start: makes a testnet world of its own (keys stay in the volume), then runs
CMD ["sh", "-c", "[ -f .falconer/world.json ] || node scripts/world.ts --new || echo 'no world: running with the paper record'; exec node --disable-warning=ExperimentalWarning engine/src/main.ts"]
