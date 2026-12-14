# Multi-Stage Dockerfile for Folio (Production Build)
FROM node:22-bookworm-slim AS base
RUN npm install -g pnpm
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-workspace.yaml* pnpm-lock.yaml* ./
RUN pnpm install --frozen-lockfile || pnpm install

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN pnpm run build

FROM base AS runner
ENV NODE_ENV=production
ENV PORT=3000

WORKDIR /app

# Copy production client bundle, server files, and compiled dependencies
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/server.ts ./server.ts
COPY --from=builder /app/src ./src

# Persistent data directory for SQLite & media vault
RUN mkdir -p /app/data
VOLUME ["/app/data"]

EXPOSE 3000

CMD ["./node_modules/.bin/tsx", "server.ts"]
