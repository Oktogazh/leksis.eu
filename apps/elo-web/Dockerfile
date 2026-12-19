# Build context is the REPO ROOT (see docker-compose.yml, service elo-web).
# Stage 1: build the static front. Stage 2: serve it with nginx.
FROM node:22-slim AS build
WORKDIR /app

COPY package.json package-lock.json* ./
COPY apps/elo-web/package.json ./apps/elo-web/package.json
COPY packages/glicko/package.json ./packages/glicko/package.json
RUN npm install --workspaces --include-workspace-root

COPY tsconfig.base.json ./
COPY packages/glicko ./packages/glicko
COPY docs/elo ./docs/elo
COPY apps/elo-web ./apps/elo-web
RUN npm run build --workspace @leksis/elo-web

FROM nginx:1.27-alpine AS run
COPY apps/elo-web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/elo-web/dist /usr/share/nginx/html
EXPOSE 8080
