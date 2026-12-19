FROM rust:1-slim AS builder

WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends pkg-config libssl-dev ca-certificates \
    && rm -rf /var/lib/apt/lists/*

COPY Cargo.toml Cargo.lock ./
COPY crates ./crates

RUN cargo build --release -p wakerace-server

FROM debian:bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates libssl3 \
    && rm -rf /var/lib/apt/lists/*

COPY --from=builder /app/target/release/wakerace-server /usr/local/bin/wakerace-server

ENV PORT=8080
ENV DATABASE_URL=sqlite:///tmp/wakerace.db?mode=rwc
EXPOSE 8080

CMD ["/usr/local/bin/wakerace-server"]
