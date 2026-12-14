FROM golang:1.23-bookworm
ENV CI=true GOFLAGS=-buildvcs=false
WORKDIR /workspace
