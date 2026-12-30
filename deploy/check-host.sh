#!/bin/bash
# Run from the release directory as the service account, without live OAuth credentials.
set -euo pipefail
test -s dist/index.html
node -e 'if (Number(process.versions.node.split(".")[0]) < 24) process.exit(1)'
command -v arduino-cli >/dev/null
command -v bwrap >/dev/null
test -x node_modules/@oven/zig-linux-x64/zig
for target in UNO ESP32; do
  blob=$(bash simulator/simulate.sh "$target" <<< "void setup(){pinMode(2,OUTPUT);} void loop(){digitalWrite(2,HIGH);delay(100);}")
  [[ $blob == AGFzbQ* ]]
  echo "$target simulation compiler ready"
done
for target in uno esp32; do
  result=$(bash compile.sh "$target" <<< "void setup(){} void loop(){}")
  [[ $result == :* || $result == verified ]]
  echo "$target board verification ready"
done
