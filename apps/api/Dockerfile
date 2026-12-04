# syntax=docker/dockerfile:1
# API + worker image. Build from the repo root:
#   docker build -f apps/api/Dockerfile -t careerpath-api .
# ROLE (api | worker | all) picks what the container runs.

ARG NODE_VERSION=24

# ---- build: install everything, bundle the API ----
FROM node:${NODE_VERSION}-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/contracts/package.json packages/contracts/
COPY packages/db/package.json packages/db/
RUN npm ci -w @careerpath/api --include-workspace-root --ignore-scripts
COPY tsconfig.base.json ./
COPY packages ./packages
COPY apps/api ./apps/api
RUN npm run build -w @careerpath/api

# ---- runtime deps only (no dev tooling) ----
FROM node:${NODE_VERSION}-alpine AS prod-deps
WORKDIR /repo
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/contracts/package.json packages/contracts/
COPY packages/db/package.json packages/db/
RUN npm ci -w @careerpath/api --omit=dev --ignore-scripts && npm cache clean --force

# ---- runtime ----
FROM node:${NODE_VERSION}-alpine AS runtime
ENV NODE_ENV=production \
    ROLE=all \
    PORT=4000
WORKDIR /app
COPY --from=prod-deps --chown=node:node /repo/node_modules ./node_modules
COPY --from=build --chown=node:node /repo/apps/api/dist ./dist
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
  CMD wget -qO- "http://127.0.0.1:${PORT}/health/live" >/dev/null || exit 1
CMD ["node", "--enable-source-maps", "dist/main.js"]
