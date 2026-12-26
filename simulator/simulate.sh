#!/bin/bash
set -euo pipefail
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cat > "$work/sketch.cpp"
cat >> "$work/sketch.cpp" <<'CPP'

extern "C" void flux_setup(){ setup(); }
extern "C" void flux_loop(){ loop(); }
CPP
ulimit -f 32768
ulimit -t 12
bwrap --unshare-all --die-with-parent --new-session --clearenv --setenv HOME /tmp --setenv PATH /zig \
 --ro-bind "$PWD/node_modules/@oven/zig-linux-x64" /zig --ro-bind "$PWD/simulator/include" /include \
 --proc /proc --dev /dev --tmpfs /tmp --bind "$work" /work --chdir /work \
 /zig/zig c++ -target wasm32-freestanding -O1 -fno-exceptions -fno-rtti -nostdlib -nostdinc -std=c++17 \
 -I/include -include Arduino.h "-D$1" -c sketch.cpp -o sim.o
bwrap --unshare-all --die-with-parent --new-session --clearenv --setenv HOME /tmp --ro-bind "$PWD/node_modules/@oven/zig-linux-x64" /zig --proc /proc --dev /dev --tmpfs /tmp --bind "$work" /work --chdir /work \
 /zig/zig wasm-ld --no-entry --export=__wasm_call_ctors --export=flux_setup --export=flux_loop --allow-undefined --export-memory --max-memory=16777216 sim.o -o sim.wasm
base64 -w0 "$work/sim.wasm"
