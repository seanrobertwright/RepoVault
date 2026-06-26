FROM node:20-slim AS base

# Install dependencies only when needed
FROM base AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# Rebuild the source code only when needed
FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Install openssl for Prisma engine
RUN apt-get update -y && apt-get install -y openssl && rm -rf /var/lib/apt/lists/*

RUN npx prisma generate

# Create the database with migrations applied at build time
COPY package*.json ./
RUN npm install

RUN mkdir -p /app/data && DATABASE_URL="file:/app/data/dev.db" npx prisma migrate deploy

RUN DATABASE_URL="file:/app/data/dev.db" npm run build

# Production image, copy all the files and run next
FROM base AS runner
WORKDIR /app

ENV NODE_ENV production

# Install git (security scanner clone) + Claude CLI
RUN apt-get update -y && apt-get install -y ca-certificates git && rm -rf /var/lib/apt/lists/* \
    && npm install -g @anthropic-ai/claude-code

COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static

# Copy the seed database (migrated schema, no data)
COPY --from=builder /app/data/dev.db /app/seed.db

EXPOSE 6809

ENV PORT 6809
ENV HOSTNAME "0.0.0.0"

# Entrypoint handles DB seeding + credential injection
COPY docker-entrypoint.sh /docker-entrypoint.sh
RUN chmod +x /docker-entrypoint.sh

ENTRYPOINT ["/docker-entrypoint.sh"]
CMD ["node", "server.js"]
