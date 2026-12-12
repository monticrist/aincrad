# AINCRAD — single image: built SPA + API + in-process activity worker.
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
COPY packages/game-data/package.json packages/game-data/
COPY packages/game-engine/package.json packages/game-engine/
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-alpine AS runtime
ENV NODE_ENV=production PORT=8787 HOST=0.0.0.0 WEB_DIST=/app/apps/web/dist MIGRATIONS_DIR=/app/apps/server/drizzle
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
COPY packages/game-data/package.json packages/game-data/
COPY packages/game-engine/package.json packages/game-engine/
RUN npm ci --omit=dev --workspace=@aincrad/server --include-workspace-root=false && npm cache clean --force
COPY --from=build /app/apps/server/dist apps/server/dist
COPY --from=build /app/apps/server/drizzle apps/server/drizzle
COPY --from=build /app/apps/web/dist apps/web/dist
USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD wget -qO- http://127.0.0.1:8787/api/health || exit 1
CMD ["node", "apps/server/dist/index.js"]
