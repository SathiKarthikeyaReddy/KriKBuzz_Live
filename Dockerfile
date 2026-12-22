# ==========================================
# Multi-stage production build for Krikbuzz Live
# Single container serves Express API + WebSocket hub + built React PWA
# ==========================================

FROM node:22-alpine AS builder
WORKDIR /app

# Copy workspace manifests first for layer caching
COPY package.json ./
COPY server/package.json ./server/
COPY client/package.json ./client/

RUN npm install --no-audit --no-fund

# Copy source code
COPY server ./server
COPY client ./client

# Build frontend SPA and backend TypeScript
RUN npm --workspace client run build && npm --workspace server run build

# ==========================================
# Runtime stage (lean, non-root ready)
# ==========================================
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=4000

COPY package.json ./
COPY server/package.json ./server/
COPY client/package.json ./client/

RUN npm install --omit=dev --no-audit --no-fund

COPY --from=builder /app/server/dist ./server/dist
COPY --from=builder /app/client/dist ./client/dist

# Ensure local SQLite directory exists if DATABASE_URL uses sqlite:
RUN mkdir -p /app/server/data

EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://localhost:4000/api/health || exit 1

WORKDIR /app/server
CMD ["node", "dist/index.js"]
