# syntax=docker/dockerfile:1
#
# Two images from one file:
#   docker build --target api -t travel-planner-api .   Fastify + SQLite trip API (Node)
#   docker build --target web -t travel-planner-web .   Angular build served by nginx, proxies /api
# Normally you run both with `docker compose up --build` (see compose.yaml).

# Base images are written out in full (no ARG) so Dependabot can see and update them.

# ---- Shared: install dependencies once for both builds ------------------------------------
FROM node:24-slim AS deps
WORKDIR /app
ENV NG_CLI_ANALYTICS=false
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

# ---- Build the API into self-contained bundles (no node_modules needed at runtime) --------
FROM deps AS build-api
COPY tsconfig.json tsconfig.server.json ./
COPY server ./server
# The API reuses the framework-free domain code (validation, types) from the frontend.
COPY src/app/core/domain ./src/app/core/domain
RUN npm run build:server

# ---- Build the Angular app ------------------------------------------------------------------
FROM deps AS build-web
COPY angular.json tsconfig.json tsconfig.app.json ./
COPY public ./public
COPY src ./src
RUN npm run build

# ---- Runtime: API -----------------------------------------------------------------------------
FROM node:24-slim AS api
ENV NODE_ENV=production \
    API_HOST=0.0.0.0 \
    PORT=3000 \
    TRIPS_DB=/data/travel-planner.db
WORKDIR /app
# Only the bundles. Files stay root-owned, so the app cannot modify its own code.
COPY --from=build-api /app/dist/server/ ./
# npm and corepack are never used at runtime: removing them shrinks the attack surface and
# drops the most common source of image-scan findings. The database directory is owned by the
# node user (uid 1000) and lives on a volume.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
      /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
 && mkdir -p /data && chown node:node /data
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
# Exec form: node is PID 1 and receives SIGTERM, so main.ts closes the database cleanly.
CMD ["node", "--disable-warning=ExperimentalWarning", "main.cjs"]

# ---- Runtime: web ----------------------------------------------------------------------------
# The official nginx image, made unprivileged here. (nginxinc/nginx-unprivileged stopped being
# rebuilt in October 2026 and fell three nginx security releases behind; CI's Trivy gate caught
# it.) nginx runs as the image's nginx user (uid 101) and listens on 8080.
FROM nginx:stable-alpine AS web
# Alpine security fixes released after the image was built.
RUN apk upgrade --no-cache
COPY deploy/nginx/nginx.conf /etc/nginx/nginx.conf
COPY deploy/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY deploy/nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --chmod=0755 deploy/nginx/40-maps-config.sh /docker-entrypoint.d/40-maps-config.sh
COPY --from=build-web /app/dist/travel-planner/browser /usr/share/nginx/html
USER 101
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 \
  CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/healthz"]
