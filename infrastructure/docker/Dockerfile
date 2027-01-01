# Build from the repository root:
#   docker build -f infrastructure/docker/Dockerfile --target api -t search-it-api .
# Targets: migrate, api, worker, web
FROM node:26-bookworm-slim AS base
RUN corepack enable
WORKDIR /repo

FROM base AS build
ENV CI=true NEXT_TELEMETRY_DISABLED=1
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/contracts/package.json packages/contracts/
COPY packages/database/package.json packages/database/
COPY packages/shared/package.json packages/shared/
COPY packages/ui/package.json packages/ui/
COPY services/ai/package.json services/ai/
COPY services/domain-intelligence/package.json services/domain-intelligence/
COPY services/workers/package.json services/workers/
RUN pnpm install --frozen-lockfile --filter "@search-it/api..." --filter "@search-it/web..." --filter "@search-it/workers..." --filter search-it
COPY . .
# The API address is baked into the rewrite rule at build time.
ARG API_INTERNAL_URL=http://api:4000
ENV API_INTERNAL_URL=$API_INTERNAL_URL
RUN pnpm build
RUN pnpm --filter @search-it/api deploy --prod --legacy /out/api && pnpm --filter @search-it/workers deploy --prod --legacy /out/worker

# Runs migrations and loads reference data, then exits.
FROM build AS migrate
CMD ["sh", "-c", "pnpm db:migrate && pnpm db:seed"]

FROM node:26-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app

FROM runtime AS api
COPY --from=build /out/api ./
RUN mkdir -p /data/media && chown node:node /data/media
USER node
ENV API_HOST=0.0.0.0 STORAGE_LOCAL_DIR=/data/media
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:4000/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "dist/main.js"]

FROM runtime AS worker
COPY --from=build /out/worker ./
USER node
CMD ["node", "dist/main.js"]

FROM runtime AS web
COPY --from=build /repo/apps/web/.next/standalone ./
COPY --from=build /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build /repo/apps/web/public ./apps/web/public
USER node
ENV HOSTNAME=0.0.0.0 PORT=3000
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
