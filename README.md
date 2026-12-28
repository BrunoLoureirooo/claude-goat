# claude-goat

Personal Claude Code setup, deployable to any machine in one command. It installs my global `CLAUDE.md`, a handful of hand-written skills, a three-tier worker system (fast/standard/deep, with DeepSeek through opencode first) and an orchestrator agent that delegates to them.

## Setup

Clone the repo and run the installer:

```bash
git clone https://github.com/BrunoLoureirooo/claude-goat && cd claude-goat && node install.mjs
```

The installer is plain Node on purpose: Claude Code already requires Node, so `node install.mjs` runs identically on macOS, Windows and Linux — no separate shell scripts to keep in sync.

From the repo root, `install.mjs` does a **global install** into `~/.claude/` (and one file into opencode's config):

- **`global/CLAUDE.md` → `~/.claude/CLAUDE.md`** — my universal preferences, loaded every session. An existing file is backed up to `~/.claude/CLAUDE_bak.md` first, then overwritten.
- **`skills/*` → `~/.claude/skills/`** — the hand-written skills (see [Skills](#skills)). Folders that already exist are skipped; anything else already in there is left alone.
- **`agents/*` → `~/.claude/agents/`** — `fast-worker` (Haiku), `standard-worker` (Sonnet), `deep-worker` (Opus), and `orchestrator` (empty-bodied, pinned to Opus). Existing agents are skipped.
- **`bin/worker.mjs` + `bin/worker.json` → `~/.claude/bin/` and `~/.claude/worker.json`** — the command that runs fast/standard work on DeepSeek or a local box, and its tier → model map.
- **`guidelines/orchestrator.md` + two hooks** — the orchestrator's directions and the `SessionStart`/`PreToolUse` hooks that inject and enforce them.
- **`opencode/opencode.json` → `~/.config/opencode/opencode.json`** — adds a `provider.deepseek` entry (only when a DeepSeek key file exists), without touching the rest of opencode's config.
- **Plugins** — `superpowers` and `security-guidance`, installed from the official marketplace via the claude CLI.
- **MCP servers** — `playwright` (the browser for UI verification) and `context7` (up-to-date library docs), registered at user scope.
- **`~/.claude/settings.json`** — edited in place: it asserts `model: "opus"`, `effortLevel: "high"`, per-model `effortLevel`/`autoCompactWindow` for the Claude 5.5/5.6 and Fable 5.2 ids, and `env.CLAUDE_CODE_SUBAGENT_MODEL: "haiku"` + `ENABLE_STOP_REVIEW: "0"`. Orchestrator keys (`agent`, `CLAUDE_CODE_FORK_SUBAGENT`) are only filled in when absent, and the two hook entries are only appended if not already present. Everything else you've set is left alone.
- **ripgrep** — installed via Homebrew (winget on Windows) if missing, since the workers search with `rg`.

Nothing else is touched, and re-running is safe: existing skill folders, agents, plugins and MCPs are skipped, and the CLAUDE.md backup is refreshed.

**Upgrading** from an install before the tiers existed (`haiku-worker`, `sonnet-worker`, `opus-worker`, `local-worker`, `local-llm.mjs`, …): the installer backs up and removes the files it used to place, replaces the orchestrator directions and hooks, carries `local-llm.json` over to `worker.json`, and swaps the old gate's hook entry. Backups land in `~/.claude/backups/claude-goat-<time>/`.

### Flags

`install.mjs` does two independent jobs — global install (above) and project init ([Project Initialization](#project-initialization)) — runnable together or apart:

```bash
node install.mjs --install        # global install only
node install.mjs --init           # project init only (scaffold + interview)
node install.mjs                  # repo root → install only; elsewhere → both
node install.mjs --no-claude      # init: skip launching the interview
node install.mjs --no-plugins     # skip plugin + MCP installs
node install.mjs --no-orchestrator # workers only — no orchestrator agent, directions, hooks or settings
node install.mjs --no-ripgrep     # skip the ripgrep install
```

### Portable single file

`node build.mjs` packs `install.mjs` and the whole payload (global CLAUDE.md, skills, agents, templates, guidelines, hooks, `bin/`, `opencode/`) into one self-contained, executable `dist/claude-goat.mjs`. Drop it anywhere and run `node claude-goat.mjs` from a project's root — no repo, no dependencies, just Node. In an interactive terminal it prompts install / init / both; piped or scripted it defaults to both.

### Zero-dependency fallback

The install is just "put the folder in the right place" — if you'd rather not run the script, `cp`-ing `skills/*`, `agents/*.md`, `guidelines/orchestrator.md`, the two hooks, `bin/worker.mjs`/`worker.json` and `global/CLAUDE.md` into `~/.claude/` does the same thing. The orchestrator only switches on once `settings.json` has `"agent": "orchestrator"` plus the two hook entries, which the copies don't add for you.

## Orchestrator

After install, every interactive session runs as the `orchestrator` agent. It's the `"agent": "orchestrator"` key in `~/.claude/settings.json`, pinned to **Opus**, and its file has an empty body — so Claude Code's default system prompt stays, and its real instructions come from `~/.claude/guidelines/orchestrator.md`, injected at session start (and resume, `/clear` and compaction) by the `orchestrator-brief.mjs` `SessionStart` hook.

The orchestrator **plans, briefs, dispatches and judges**; it does not read or edit project files, run tests, or browse itself. It holds the user's intent and approvals.

**How it picks the worker.** It chooses the cheapest tier that can do the job, and steps up one tier when a worker fails or a mistake is costly:

| Tier | Runs on | For |
|---|---|---|
| **fast** | DeepSeek `deepseek-flash` (falls back to `fast-worker`/Haiku) | Bounded, checkable work: lookups, finding files, extraction, counts, log trawls, fixed commands |
| **standard** | DeepSeek `deepseek-v4-pro` (falls back to `standard-worker`/Sonnet) | Implementation, tests, scripts, research, skill steps that edit files |
| **deep** | Claude only (`deep-worker`/Opus) | Design, specs, review, debugging, root-cause analysis, adversarial checks |

**How it delegates.** For fast and standard work the orchestrator runs the worker command itself, usually in the background, with the brief on stdin:

```bash
node ~/.claude/bin/worker.mjs --tier fast --mode explore --dir path/to/repo <<'EOF'
Where is the retry limit set? Give file and line.
EOF
```

Modes are **explore** (read-only), **edit** (changes files), **web** (search/read pages only) and **draft** (one chat completion, text in/out). The command runs on DeepSeek while it has credit, then a local Ollama box if one is configured, and the orchestrator falls back to the Claude agent of that tier only when no provider is available. Exit code `3` means "nothing ran — no provider, or the project has opencode config", which is the signal to use the Claude agent instead.

A `worker-gate.mjs` `PreToolUse` hook enforces this: while the worker command has a provider, the main thread's `fast-worker`, `standard-worker`, `general-purpose`, `Explore`, `claude` and `web-fetch` dispatches are denied unless their prompt carries a `why-claude: <reason>` line — `ssh`, `secrets`, `private`, `judgment`, `git`, or `failed` — written only when genuinely true. DeepSeek is a paid third party, so briefs it receives must carry no secrets, and web briefs no private details.

The directions also make the orchestrator answer **caveman-style** (terse) in every session, while code, commits, PRs, docs and worker briefs stay normal prose. Off switches: `ORCHESTRATOR_BRIEF=off claude --agent claude` starts one plain session; `LOCAL_LLM=off` turns the worker command and gate off; `node install.mjs --no-orchestrator` installs the workers without any of the orchestrator wiring.

## Skills

Three hand-written skills ship in `skills/` and are copied into `~/.claude/skills/` during setup:

- **`caveman`** — ultra-compressed output mode: drops filler, articles and pleasantries (~75% fewer tokens) while keeping technical accuracy. Invoked by `/caveman` or "caveman mode"; the orchestrator's own replies use its core rules.
- **`grill-with-docs`** — a relentless one-question-at-a-time interview that stress-tests a plan against the project's domain model, sharpens terminology, and updates `CONTEXT.md`/ADRs as decisions crystallise.
- **`impeccable`** — a frontend design and audit toolkit (shape, craft, audit, polish, animate, typeset, live browser iteration), driven by its own `reference/*.md` docs and helper scripts.

Two plugins installed alongside add the rest of the loop: **`superpowers`** provides the `brainstorming` → plan → execute → verify → ship skills, and **`security-guidance`** reviews each change for common vulnerabilities.

## Project Initialization

Run the same script from the root of a fresh (or existing) project and `--init` scaffolds it:

```bash
node /path/to/claude-goat/install.mjs             # global install + scaffold + interview
node /path/to/claude-goat/install.mjs --init      # scaffold + interview only
node /path/to/claude-goat/install.mjs --no-claude # scaffold only, skip the interview
```

It creates four things, skipping anything that already exists:

| File | What it is |
|---|---|
| `CLAUDE.md` | Project instructions, full of `INIT:` placeholder comments |
| `docs/DESIGN.md` | Canonical visual system (tokens, typography, motion) — what `/impeccable` reads |
| `docs/features/_TEMPLATE.md` | Per-slice plan template (plan first, then implementation context) |
| `src/` | Empty on creation; all code lives here |

Then it launches `claude` with `templates/interview.md` as the prompt, which takes the project from scaffold to configured-with-a-plan in three phases:

1. **Configure** — inspects any existing code first, interviews you one question at a time (what the project is, working style, stack, commands, design rules), and rewrites `CLAUDE.md` + `docs/DESIGN.md`, replacing every placeholder or deleting its section, capped at 200 lines.
2. **Shape** — brainstorms the first milestone with `superpowers:brainstorming`, then stress-tests it with `/grill-with-docs` or `/grill-me` until open questions are resolved or parked.
3. **Plan** — turns the shaped milestone into an implementation plan via `superpowers:writing-plans`, broken into small independently-shippable slices under `docs/features/NN-<slug>.md`, with deferred work recorded in CLAUDE.md's TODOs.

One command takes an empty directory to configured-with-a-plan.
