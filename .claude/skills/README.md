# Vendored Claude Code skills

Project skills for this repository. They load automatically for Claude Code
sessions opened in this repo — they are **not** attached to a Claude account
and are not available in other projects.

## Provenance

| Skill | Upstream | License |
|---|---|---|
| `ui-ux-pro-max` | nextlevelbuilder/ui-ux-pro-max-skill | MIT |
| `design` | nextlevelbuilder/ui-ux-pro-max-skill (bundled claudekit) | MIT |
| `design-system` | nextlevelbuilder/ui-ux-pro-max-skill (bundled claudekit) | MIT |
| `ui-styling` | nextlevelbuilder/ui-ux-pro-max-skill (bundled claudekit) | MIT skill / Apache-2.0 bundle, OFL fonts |
| `brand` | nextlevelbuilder/ui-ux-pro-max-skill (bundled claudekit) | claudekit |
| `slides` | nextlevelbuilder/ui-ux-pro-max-skill (bundled claudekit) | claudekit |
| `banner-design` | nextlevelbuilder/ui-ux-pro-max-skill (bundled claudekit) | MIT |
| `shadcn` | shadcn-ui/ui | MIT |
| `migrate-radix-to-base` | shadcn-ui/ui | MIT |

- ui-ux-pro-max-skill: v2.13.0, commit `8bd29e775453ebcae52b6e6514fbf134df0c5770`
- shadcn-ui/ui: commit `683a5a9b370acdb7785a0529434e6a3b8c7e0441` (2026-08-26)

## Review notes

Scanned before vendoring for prompt injection, credential access, and
exfiltration. Nothing malicious found. Things worth knowing:

- **`design` needs paid API keys for its image generators.**
  `scripts/logo/generate.py`, `scripts/icon/generate.py` and
  `scripts/cip/generate.py` require `GEMINI_API_KEY` (Gemini image
  generation is a paid tier) or `ATLASCLOUD_API_KEY` (paid), plus
  `pip install google-genai`. Everything else in the skill — the reference
  guides, CSV data and `search.py` lookups — works offline with no key.
- **`design` references two skills that are not vendored here**
  (`ai-artist`, `ai-multimodal`), used by its social-photos workflow. Those
  paths will not resolve.
- **`ui-styling/scripts/shadcn_add.py` shells out to `npx shadcn@<version> add`**,
  which installs component source into the project. Expected behaviour for
  the shadcn CLI, but it does write files and fetch packages.
- **`design-system/scripts/fetch-background.py` downloads stock photos from
  pexels.com.** Free, no key, but it is an outbound network call.
- `design/scripts/logo/generate.py` validates Atlas Cloud media URLs against
  redirects to private/local addresses before downloading — good SSRF hygiene.

## Making these available outside this repo

These are **project skills** — they load only in Claude Code sessions opened in
this repository. There is no single switch that turns them on everywhere;
[custom skills do not sync across surfaces](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/overview#cross-surface-availability).
Pick the route that matches where you want them.

### Route 1 — claude.ai account (Cowork, cloud sessions, routines, claude.ai)

This is the closest thing to "universal". Upload each skill as a **zip** under
**Settings → Features** on claude.ai (or **Customize** in the desktop app
sidebar). Requires Pro, Max, Team or Enterprise with code execution enabled;
skills are per-user and cannot be pushed org-wide by an admin.

Build the zips with:

```bash
bash .claude/skills/build-zips.sh      # writes dist-skills/*.zip
```

Once enabled on your account, Claude Code also pulls them into
`~/.claude/skills/synced/` (that folder name is reserved — don't author into it).

### Route 2 — personal skills, all projects on one machine

```bash
bash .claude/skills/install-personal.sh          # symlink, tracks git pulls
bash .claude/skills/install-personal.sh --copy   # independent copy
```

Links each skill into `~/.claude/skills/`. Local Claude Code sessions only —
Cowork, cloud sessions and routines do **not** read this directory.

### Route 3 — plugin marketplace (ui-ux-pro-max only, stays updated)

```
/plugin marketplace add nextlevelbuilder/ui-ux-pro-max-skill
/plugin install ui-ux-pro-max@ui-ux-pro-max-skill
```

Installs as `ui-ux-pro-max@ui-ux-pro-max-skill` across projects on that machine,
and upgrades with the upstream repo.

### Caveats for the account-upload route

- **Scripts that shell out won't work off your machine.**
  `ui-styling/scripts/shadcn_add.py` runs `npx shadcn add`, and the `brand` /
  `design-system` `.cjs` scripts need Node in the project. On claude.ai these
  have no project to act on.
- **Project-relative paths break.** Several SKILL.md files invoke scripts as
  `.claude/skills/<name>/scripts/…`, which resolves in this repo but not in a
  claude.ai container where the skill is unpacked elsewhere.
- **`ui-styling` is the big one** (2.6 MB zipped, mostly bundled OFL fonts). If
  an upload is rejected for size, drop `ui-styling/canvas-fonts/` first.
- The pure-data skills — `ui-ux-pro-max`, `design-system`, `slides`,
  `banner-design`, `shadcn`, `migrate-radix-to-base` — travel best, since they
  are markdown plus stdlib-Python lookups.

## Local modifications

Only one: `ui-ux-pro-max/SKILL.md` had its script paths rewritten from
`${CLAUDE_PLUGIN_ROOT}/.claude/skills/...` to project-relative
`.claude/skills/...`, because these are plain project skills rather than a
`/plugin install`, so `CLAUDE_PLUGIN_ROOT` is unset. The other skills already
used project-relative paths. Build artifacts (`__pycache__`, `.coverage`,
`coverage-ui.json`) were stripped.

## Updating

Re-copy the skill directory from upstream and re-apply the path rewrite above.
