#!/usr/bin/env bash
# prepare: installs Maestro and makes an account. android | ios: opens the app, walks through phone.yaml and keeps the pictures.
set -euo pipefail
M="$RUNNER_TEMP/maestro/bin/maestro"
if [ "$1" = prepare ]; then
  curl -fsSL "$MAESTRO" -o "$RUNNER_TEMP/maestro.zip"; echo "$MAESTRO_SHA256  $RUNNER_TEMP/maestro.zip" | shasum -a 256 -c -; unzip -q "$RUNNER_TEMP/maestro.zip" -d "$RUNNER_TEMP"
  password=$(openssl rand -hex 12); echo "::add-mask::$password"; printf '%s\n' "PHONE_EMAIL=phone@search-it.local" "PHONE_PASSWORD=$password" MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_DRIVER_STARTUP_TIMEOUT=180000 >> "$GITHUB_ENV"
  curl -fsS -o /dev/null -X POST http://localhost:4000/api/auth/register -H 'content-type: application/json' -H 'x-search-it-client: 1' -d "{\"name\":\"Phone user\",\"email\":\"phone@search-it.local\",\"password\":\"$password\"}"; exit 0
fi
out="assets/screenshots/mobile/$1"; raw="$RUNNER_TEMP/raw"; mkdir -p "$out" "$raw"
if [ "$1" = android ]; then adb install -r apps/mobile/android/app/build/outputs/apk/release/app-release.apk
else
  id=$(xcrun simctl list devices available -j | node -e 'const d=JSON.parse(require("fs").readFileSync(0)).devices;const l=Object.entries(d).filter(([k])=>k.includes("iOS")).flatMap(([,v])=>v).filter(x=>/^iPhone \d+( Pro)?$/.test(x.name));console.log(l.at(-1).udid)')
  xcrun simctl boot "$id"; xcrun simctl bootstatus "$id" -b; xcrun simctl install "$id" apps/mobile/ios/build/Build/Products/Release-iphonesimulator/*.app
fi
flow="$PWD/tests/capture/phone.yaml"; status=1
# A new emulator can be too slow for the first try.
for try in 1 2 3; do
  rm -rf "$raw"; mkdir -p "$raw"; status=0
  (cd "$raw" && "$M" test -e EMAIL="$PHONE_EMAIL" -e PASSWORD="$PHONE_PASSWORD" --test-output-dir "$raw" "$flow") > maestro.log 2>&1 || status=$?
  find "$raw" -name '0*.png' | while read -r f; do node -e 'require("module").createRequire(process.cwd()+"/tests/package.json")("sharp")(process.argv[1]).flatten({background:"#fff"}).jpeg({quality:84}).toFile(process.argv[2])' "$f" "$out/$(basename "$f" .png).jpg"; done
  [ $status = 0 ] && break; echo "Try $try failed"; grep -E "FAILED" maestro.log || true
done
cat maestro.log
ls "$out"
# The screen where it stopped helps to repair the script. index.ts refuses this file, so it cannot be published by mistake.
if [ $status != 0 ]; then if [ "$1" = android ]; then adb exec-out screencap -p > stop.png; else xcrun simctl io booted screenshot stop.png; fi; node -e 'require("module").createRequire(process.cwd()+"/tests/package.json")("sharp")("stop.png").jpeg().toFile(process.argv[1])' "$out/stopped.jpg"; fi
[ $status = 0 ] || { echo "::error::$(grep -vE 'COMPLETED' maestro.log | tail -c 900 | tr '\n' ' ')"; exit 1; }
