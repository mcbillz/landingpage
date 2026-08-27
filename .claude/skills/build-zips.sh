#!/usr/bin/env bash
# Package each skill as a zip for upload to claude.ai (Settings > Features).
# Each archive contains the skill directory at its root, e.g. ui-ux-pro-max/SKILL.md.
set -euo pipefail

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT="$(cd "$SRC/../.." && pwd)/dist-skills"

rm -rf "$OUT"; mkdir -p "$OUT"
cd "$SRC"

for dir in */; do
  name="${dir%/}"
  [[ -f "$name/SKILL.md" ]] || continue
  zip -qr "$OUT/$name.zip" "$name" \
    -x '*/__pycache__/*' '*.pyc' '*/.coverage' '*/tests/*'
  echo "$(du -h "$OUT/$name.zip" | cut -f1)  $name.zip"
done

echo
echo "Zips written to $OUT"
