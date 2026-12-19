FROM rust:1.85-slim AS builder
WORKDIR /app
COPY Cargo.toml Cargo.lock* ./
COPY crates/shared ./crates/shared
COPY crates/server ./crates/server

# Build only shared + server cleanly without requiring desktop Tauri system libs
RUN python3 -c "p='Cargo.toml'; s=open(p).read().replace('\"crates/tauri-plugin-wakerace-native\",','').replace('\"app/src-tauri\",',''); open(p,'w').write(s)" || sed -i '/tauri-plugin-wakerace-native/d; /app\/src-tauri/d' Cargo.toml
RUN cargo build --release -p wakerace-server

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=builder /app/target/release/wakerace-server /usr/local/bin/wakerace-server
ENV PORT=8080
ENV DATABASE_URL=sqlite:///data/wakerace.db?mode=rwc
RUN mkdir -p /data
EXPOSE 8080
CMD ["wakerace-server"]
