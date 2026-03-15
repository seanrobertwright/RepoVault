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
RUN mkdir -p /app/data && DATABASE_URL="file:/app/data/dev.db" npx prisma migrate deploy

RUN npm run build

# Production image, copy all the files and run next
FROM base AS runner
WORKDIR /app

ENV NODE_ENV production

COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static

# Copy the seed database (migrated schema, no data)
COPY --from=builder /app/data/dev.db /app/seed.db

EXPOSE 6809

ENV PORT 6809
ENV HOSTNAME "0.0.0.0"

# If no database exists in the volume, copy the seed; then start the server
CMD sh -c 'if [ ! -f /app/data/dev.db ]; then cp /app/seed.db /app/data/dev.db; fi && node server.js'
