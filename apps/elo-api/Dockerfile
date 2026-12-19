# Build context is the REPO ROOT (see docker-compose.yml, service elo-api).
# The exercise API runs TypeScript directly via tsx, like the dictionary API.
FROM node:22-slim
WORKDIR /app

COPY package.json package-lock.json* ./
COPY apps/elo-api/package.json ./apps/elo-api/package.json
COPY packages/glicko/package.json ./packages/glicko/package.json
RUN npm install --omit=dev --workspaces --include-workspace-root

COPY tsconfig.base.json ./
COPY packages/glicko ./packages/glicko
COPY apps/elo-api ./apps/elo-api

ENV NODE_ENV=production
ENV PORT=8080
EXPOSE 8080

CMD ["npm", "run", "start", "--workspace", "@leksis/elo-api"]
