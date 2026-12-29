#!/bin/bash
# Single sketch on stdin. Mount the selected toolchain and an ephemeral build area.
set -euo pipefail
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/sketch"
cat > "$work/sketch/sketch.ino"
data="$HOME/.arduino15"
target=arduino:avr:uno
args=()
if [[ ${1:-uno} == nano ]]; then target=arduino:avr:nano; fi
if [[ ${1:-uno} == mega ]]; then target=arduino:avr:mega; fi
if [[ ${1:-uno} == esp32 ]]; then
  target=esp32:esp32:esp32
  args+=(--ro-bind "$data/packages/esp32" /data/packages/esp32 --ro-bind "$data/package_esp32_index.json" /data/package_esp32_index.json)
fi
if [[ -d "$PWD/.flux/libraries" ]]; then args+=(--ro-bind "$PWD/.flux/libraries" /tmp/Arduino/libraries); fi
for path in "$data"/{package_index.json*,library_index.json*,packages/arduino,packages/builtin}; do
  args+=(--ro-bind "$path" "/data/${path#$data/}")
done
ulimit -f 65536
ulimit -t 120
bwrap --unshare-all --die-with-parent --new-session --clearenv --setenv HOME /tmp --setenv PATH /usr/bin --setenv ARDUINO_DIRECTORIES_DATA /data --setenv ARDUINO_DIRECTORIES_USER /tmp/Arduino \
 --ro-bind /usr /usr --symlink usr/bin /bin --symlink usr/lib /lib --symlink usr/lib64 /lib64 --proc /proc --dev /dev --tmpfs /tmp \
 --ro-bind "$(command -v arduino-cli)" /cli "${args[@]}" --bind "$work" /work --chdir /work \
 /cli compile --jobs 2 --fqbn "$target" --output-dir /work/out /work/sketch >&2
if [[ $target == esp32:* ]]; then test -s "$work/out/sketch.ino.bin" && echo verified; else cat "$work/out/sketch.ino.hex"; fi
