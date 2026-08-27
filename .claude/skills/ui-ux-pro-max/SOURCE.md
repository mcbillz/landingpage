# Source

Vendored from [nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill).

- Skill version: 2.13.0
- Upstream commit: 8bd29e775453ebcae52b6e6514fbf134df0c5770
- Upstream path: `.claude/skills/ui-ux-pro-max/`
- License: MIT (see `LICENSE`)

## Local modification

`SKILL.md` script paths were rewritten from the plugin form
`${CLAUDE_PLUGIN_ROOT}/.claude/skills/ui-ux-pro-max/scripts/search.py`
to the project-relative form `.claude/skills/ui-ux-pro-max/scripts/search.py`,
because this is installed as a plain project skill rather than via
`/plugin install`, so `CLAUDE_PLUGIN_ROOT` is not set.

## Updating

Re-copy `.claude/skills/ui-ux-pro-max/` from upstream and re-apply the path
rewrite above.
