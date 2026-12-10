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

RUN npm run build

# What the container needs to migrate its database when it starts: the Prisma CLI,
# the migrations and the script that runs them. npm keeps the versions in
# package-lock.json for the packages that are left.
FROM base AS database
WORKDIR /opt/database
# Prisma downloads the engine that matches the openssl version it finds.
RUN apt-get update -y && apt-get install -y openssl
COPY package.json package-lock.json ./
RUN node -e 'const fs = require("fs"); \
    const { dependencies } = JSON.parse(fs.readFileSync("package.json")); \
    const keep = ["prisma", "@libsql/client"].map((name) => [name, dependencies[name]]); \
    fs.writeFileSync("package.json", JSON.stringify({ private: true, dependencies: Object.fromEntries(keep) }))' \
    && npm install --omit=dev
COPY prisma ./prisma
COPY prisma.config.runtime.ts ./prisma.config.ts
COPY docker/database.mjs ./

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

COPY --from=database /opt/database /opt/database

EXPOSE 6809

ENV PORT 6809
ENV HOSTNAME "0.0.0.0"

# Backs up and migrates the database, and writes the CLI credentials
COPY docker-entrypoint.sh /docker-entrypoint.sh
RUN chmod +x /docker-entrypoint.sh

ENTRYPOINT ["/docker-entrypoint.sh"]
CMD ["node", "server.js"]
