# RepoVault's web image: the Rust server and the built UI, with no Node or Python.
# Hardening it (a non-root user, a read-only filesystem, pinned digests) comes with the
# Docker image work that follows this one.

# The UI, built by Vite.
FROM node:20-slim AS ui
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# The server.
FROM rust:1.99.1-slim-trixie AS server
WORKDIR /app
COPY . .
RUN cargo build --release --package repovault-server --locked

FROM debian:trixie-slim AS runner
RUN apt-get update -y && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY --from=server /app/target/release/repovault /usr/local/bin/repovault
COPY --from=ui /app/dist /app/dist

# Other computers reach the server through Docker's published port, so it listens on
# every address. It then refuses to start without an allowlist.
ENV REPOVAULT_BIND_ADDRESS=0.0.0.0 \
    REPOVAULT_PORT=6809 \
    REPOVAULT_DATA_DIR=/app/data \
    REPOVAULT_UI_DIR=/app/dist
EXPOSE 6809
HEALTHCHECK --interval=30s --start-period=120s CMD ["repovault", "healthcheck"]
CMD ["repovault"]
