# Build context is the REPO ROOT (see fly.toml dockerfile path).
# The API runs TypeScript directly via tsx — no compile step needed for the
# prototype, which keeps the week-1 pipeline simple.
FROM node:22-slim

WORKDIR /app

# FLORES-200 upstream archive (~25 MB, CC BY-SA 4.0), read by the corpus importer at deploy
# time (`npm run import-corpus -- corpora/flores200 --source /opt/corpora/...`; see
# .github/workflows/ci.yml). The raw corpus is never committed to git: the image fetches it,
# pinned by the same sha256 as apps/api/corpora/flores200/manifest.json, so a changed or
# corrupted download fails the build (the importer checks it again). Plain ADD + sha256sum
# rather than `ADD --checksum`, which needs a recent Dockerfile frontend. Early layers, so
# the download is cached across source changes.
ADD https://dl.fbaipublicfiles.com/nllb/flores200_dataset.tar.gz /opt/corpora/flores200_dataset.tar.gz
RUN echo "b8b0b76783024b85797e5cc75064eb83fc5288b41e9654dabc7be6ae944011f6  /opt/corpora/flores200_dataset.tar.gz" | sha256sum -c -

# Install workspace deps using only the manifests, so this layer is cached
# until a package.json actually changes.
COPY package.json package-lock.json* ./
COPY apps/api/package.json ./apps/api/package.json
COPY packages/types/package.json ./packages/types/package.json
COPY packages/glicko/package.json ./packages/glicko/package.json
COPY packages/course/package.json ./packages/course/package.json
RUN npm install --omit=dev --workspaces --include-workspace-root

# App source.
COPY tsconfig.base.json ./
COPY packages/types ./packages/types
COPY packages/glicko ./packages/glicko
COPY packages/course ./packages/course
COPY apps/api ./apps/api

ENV NODE_ENV=production
ENV PORT=8080
EXPOSE 8080

CMD ["npm", "run", "start", "--workspace", "@leksis/api"]
