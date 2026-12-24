#!/usr/bin/env bash
# Builds the three contracts and writes wasm/ and wasm/HASHES.txt.
# Needs rustup (the toolchain is pinned in contracts/rust-toolchain.toml) and stellar-cli 25.2.0.
# `build.sh --check` builds and only compares with the committed hashes and with what is on testnet.
set -euo pipefail
cd "$(dirname "$0")/.."
root="$PWD"
(cd contracts && stellar contract build)
out=contracts/target/wasm32v1-none/release
sha() { if command -v sha256sum >/dev/null; then sha256sum "$1"; else shasum -a 256 "$1"; fi | cut -d' ' -f1; }

if [ "${1:-}" != "--check" ]; then
  mkdir -p wasm
  : > wasm/HASHES.txt
  for name in gauge flock glove_account; do
    cp "$out/falconer_$name.wasm" "wasm/$name.wasm"
    echo "$(sha "wasm/$name.wasm")  $name.wasm  $(wc -c < "wasm/$name.wasm" | tr -d ' ') bytes" >> wasm/HASHES.txt
  done
  cat wasm/HASHES.txt
  exit 0
fi

bad=0
world=deployments/testnet.json
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
field() { node -e 'const w=require(process.argv[1]);console.log(w[process.argv[2]]??"")' "$root/$world" "$1"; }
for name in gauge flock glove_account; do
  built="$(sha "$out/falconer_$name.wasm")"
  listed="$(awk -v n="$name.wasm" '$2==n {print $1}' wasm/HASHES.txt)"
  echo "$name built  $built"
  [ "$built" = "$listed" ] && echo "$name matches wasm/HASHES.txt" || { echo "$name DIFFERS from wasm/HASHES.txt ($listed)"; bad=1; }
  [ -f "$world" ] || continue
  case "$name" in
    glove_account) stellar contract fetch --wasm-hash "$(field accountWasm)" --network testnet --out-file "$tmp/$name.wasm" ;;
    *) stellar contract fetch --id "$(field "$name")" --network testnet --out-file "$tmp/$name.wasm" ;;
  esac
  chain="$(sha "$tmp/$name.wasm")"
  [ "$built" = "$chain" ] && echo "$name matches testnet" || { echo "$name DIFFERS from testnet ($chain)"; bad=1; }
done
exit $bad
