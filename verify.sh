#!/usr/bin/env bash
# Builds the three contracts from this source and compares them with wasm/HASHES.txt and with testnet.
# The bytes of a Soroban wasm depend on the machine that compiled it, so there is one build machine:
# the official Rust 1.99.1 image for linux/arm64 with stellar-cli 25.2.0. Needs Docker. On an x86 host
# Docker emulates it (slow; plain Linux first needs: docker run --privileged tonistiigi/binfmt --install arm64).
#   ./verify.sh            compare
#   ./verify.sh --write    rebuild wasm/ and wasm/HASHES.txt (before a new deployment)
set -euo pipefail
cd "$(dirname "$0")"
mode=--check
[ "${1:-}" = "--write" ] && mode=--write
command -v docker >/dev/null || { echo "verify.sh needs Docker."; exit 1; }
CLI=25.2.0
exec docker run --rm --platform linux/arm64 -v "$PWD:/w" -v falconer-target:/w/contracts/target \
  -v falconer-cargo:/usr/local/cargo/registry -w /w rust:1.99.1-bookworm bash -c "
  set -euo pipefail
  apt-get update -qq && apt-get install -y -qq nodejs libdbus-1-3 >/dev/null
  curl -sSfL https://github.com/stellar/stellar-cli/releases/download/v$CLI/stellar-cli-$CLI-aarch64-unknown-linux-gnu.tar.gz | tar -xz -C /usr/local/bin stellar
  scripts/build.sh $mode"
