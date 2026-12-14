FROM rust:1-bookworm
RUN rustup component add clippy
ENV CI=true
WORKDIR /workspace
