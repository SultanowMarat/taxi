#!/usr/bin/env sh
set -eu
echo "shared/proto/ws.proto is the source of truth."
echo "Install protoc + ts-proto/protoc-gen-go to generate production bindings."
echo "MVP browser apps use a compact binary frame with payloads matching ws.proto."
