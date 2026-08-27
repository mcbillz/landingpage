#!/usr/bin/env bash
# Install these skills into ~/.claude/skills/ so they load in every Claude Code
# project on THIS machine. Run from anywhere; it resolves paths from its own
# location.
#
#   bash .claude/skills/install-personal.sh            # symlink (tracks git updates)
#   bash .claude/skills/install-personal.sh --copy     # copy (independent of repo)
#
# Note: this is per-machine. It does NOT make the skills available in Cowork,
# cloud sessions, or routines — those load skills enabled on your claude.ai
# account. See README.md.
set -euo pipefail

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEST="${HOME}/.claude/skills"
MODE="symlink"
[[ "${1:-}" == "--copy" ]] && MODE="copy"

mkdir -p "$DEST"

for dir in "$SRC"/*/; do
  name="$(basename "$dir")"
  # 'synced' is reserved by Claude Code for claude.ai-synced skills.
  [[ "$name" == "synced" ]] && continue
  [[ -f "$dir/SKILL.md" ]] || continue

  target="$DEST/$name"
  if [[ -e "$target" || -L "$target" ]]; then
    echo "skip   $name (already exists at $target)"
    continue
  fi

  if [[ "$MODE" == "symlink" ]]; then
    ln -s "${dir%/}" "$target"
    echo "link   $name"
  else
    cp -r "${dir%/}" "$target"
    echo "copy   $name"
  fi
done

echo
echo "Done. Run /skills in Claude Code to confirm they are listed."
