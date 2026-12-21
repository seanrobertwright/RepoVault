# RepoVault's web image: the Rust server, the built UI and CA certificates on Debian slim,
# with no Node, git or AI command-line tools. It builds for linux/amd64 and linux/arm64.
# Each base is pinned by the digest of its multi-platform index; update a tag and its
# digest together.

# The UI, built by Vite. The files are the same on every platform, so this stage runs on
# the builder's own.
FROM --platform=$BUILDPLATFORM node:25-slim@sha256:81db02c4b671288a03915da9534dbd54f96d0e7c24d80ccc54f5b36b2e684370 AS ui
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# The server, built on the platform it runs on.
FROM rust:1.100.0-slim-trixie@sha256:24516ae4487ab804e3db145c93f7240e58e225587ab9b7c62ea31a218727bf67 AS server
WORKDIR /app
COPY . .
RUN cargo build --release --package repovault-server --locked

FROM debian:trixie-slim@sha256:353279db7fe205451ab3aaf24621c31ce51c344b72fc8a1e9e8003dc03833747 AS runner
RUN apt-get update -y && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*
# The user the server runs as. A new volume mounted on /app/data or the home folder takes
# their owner from here; Compose's volume-owner service gives volumes from 1.x to it.
RUN groupadd --gid 10001 repovault \
    && useradd --uid 10001 --gid 10001 --home-dir /home/repovault --create-home \
        --shell /usr/sbin/nologin repovault \
    && mkdir -p /app/data \
    && chown 10001:10001 /app/data
COPY --from=server /app/target/release/repovault /usr/local/bin/repovault
COPY --from=ui /app/dist /app/dist
# RepoVault's licence. The notices for other people's software are in the UI's folder, as
# third-party-notices.txt, which the About page shows.
COPY LICENSE /app/LICENSE

# Other computers reach the server through Docker's published port, so it listens on
# every address. It then refuses to start without an allowlist.
ENV HOME=/home/repovault \
    REPOVAULT_BIND_ADDRESS=0.0.0.0 \
    REPOVAULT_PORT=6809 \
    REPOVAULT_DATA_DIR=/app/data \
    REPOVAULT_UI_DIR=/app/dist
USER 10001:10001
WORKDIR /home/repovault
EXPOSE 6809
# The first start of a new version backs up and migrates the database before it answers,
# which takes a while for a large one. Failures in the start period don't count.
HEALTHCHECK --interval=30s --timeout=10s --start-period=10m --retries=3 \
    CMD ["repovault", "healthcheck"]
# `docker stop` sends SIGTERM. The server then gives running requests 20 seconds and
# quits, so give it 30: `docker run --stop-timeout 30`. Compose does.
STOPSIGNAL SIGTERM
CMD ["repovault"]
