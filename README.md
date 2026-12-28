# claude-goat

Personal Claude Code setup, deployable to any machine in one command. Ships my global `CLAUDE.md` (universal preferences, loaded every session), a small set of hand-written skills drawn from real daily work, fast, standard and deep worker tiers (DeepSeek through opencode first) and an orchestrator mode that delegates to them.

## Setup

### Install

```bash
git clone <this-repo> && cd claude-goat && node install.mjs
```

Then start Claude Code — or run `/reload-plugins` if it's already open (skills are discovered at session startup).

Why Node and not bash? Claude Code has Node as a hard runtime dependency, so anywhere Claude Code runs, `node install.mjs` runs too — identically on macOS, Windows, and Linux. No `$HOME` vs `%USERPROFILE%`, no `/` vs `\`, no separate `.sh` + `.ps1` to keep in sync.

### What it does

| Source | Destination | Behavior |
|---|---|---|
| `global/CLAUDE.md` | `~/.claude/CLAUDE.md` | Existing file is backed up to `~/.claude/CLAUDE_bak.md` first, then overwritten |
| `skills/*` | `~/.claude/skills/` | Merged in — skill folders that already exist are skipped, everything else already there is left alone |
| `agents/*` | `~/.claude/agents/` | Same rule: an agent file that already exists is skipped. `fast-worker`, `standard-worker`, `deep-worker` (see [Tiers](#tiers)), plus `orchestrator` (pinned to Opus; see [Orchestrator](#orchestrator)) |
| `guidelines/orchestrator.md`, `hooks/orchestrator-brief.mjs`, `hooks/worker-gate.mjs` | `~/.claude/guidelines/`, `~/.claude/hooks/` | The orchestrator's directions, the SessionStart hook that hands them to each session and the gate; skipped if already there (`--no-orchestrator` to opt out) |
| `bin/worker.mjs`, `bin/worker.json` | `~/.claude/bin/`, `~/.claude/worker.json` | The worker command and its tier → model map; skipped if already there |
| `opencode/opencode.json` | `~/.config/opencode/opencode.json` | Adds `provider.deepseek` when the DeepSeek key file exists and there is no such provider yet; other entries are left alone, the old file is backed up |
| plugins (superpowers, security-guidance) | `claude plugin install` | Installed through the claude CLI from the official marketplace, skipped if already installed (`--no-plugins` to opt out) |
| MCP servers (playwright, context7) | `claude mcp add --scope user` | Registered through the claude CLI, skipped if already registered (`--no-plugins` covers these too) |
| `SETTINGS_PATCH` / `ENV_PATCH` in `install.mjs` | `~/.claude/settings.json` | Edited in place — only the listed keys are merged in, everything else already there (`enabledPlugins`, `theme`, your own `env` vars, …) is left alone. Invalid JSON is reported and left untouched rather than clobbered |
| ripgrep (`ensureRipgrep` in `install.mjs`) | `brew install ripgrep` (winget on Windows) | The workers search with `rg`; installed if missing, skipped with `--no-ripgrep` |
| `ORCHESTRATOR_SETTINGS` / `ORCHESTRATOR_ENV` in `install.mjs` | `~/.claude/settings.json` | Filled in only when absent: `agent: "orchestrator"`, `env.CLAUDE_CODE_FORK_SUBAGENT: "0"`; a `SessionStart` and a `PreToolUse` hook entry are appended unless an entry with the same command is already there, and only when `agent` is absent or already `"orchestrator"`. Existing hooks and keys are never removed or reordered (`--no-orchestrator` skips all of this) |

Outside `~/.claude/` only opencode's config is touched. Re-running is safe (idempotent, backup gets refreshed).

**Upgrading** an install from before the tiers (`haiku-worker`, `local-worker`, `local-llm.mjs`, …): the installer backs up and removes the files it had placed, replaces the orchestrator directions and hooks (also under the "skip what exists" rule), carries `local-llm.json` over to `worker.json` and swaps the old gate's hook entry. Backups land in `~/.claude/backups/claude-goat-<time>/`.

### Flags and install vs. init

`install.mjs` does two independent jobs — global install (this section) and project init ([Project initialization](#project-initialization)) — runnable separately or together:

```bash
node install.mjs --install        # only ~/.claude: CLAUDE.md, skills, agents, plugins, MCPs, settings.json
node install.mjs --init           # only the current directory: scaffold + interview
node install.mjs                  # let it decide (see below), or the packed file will ask you
node install.mjs --no-claude      # init: skip the interview launch
node install.mjs --no-plugins     # install: skip plugin + MCP installs
node install.mjs --no-orchestrator # install: workers only, no orchestrator agent/directions/hooks
node install.mjs --no-ripgrep     # install: skip the ripgrep install
```

With neither flag:
- **repo mode, run from the repo root** → install only (there's no project to scaffold)
- **repo mode, run from elsewhere** → both
- **packed file (`dist/claude-goat.mjs`), interactive terminal** → prompts you to pick 1/2/3
- **packed file, piped or scripted (no TTY)** → defaults to both, so it never hangs waiting for input

### Plugins and MCP servers

What each one is for:

- `superpowers` — the brainstorm → plan → execute → verify → ship skill loop; see [templates/interview.md](templates/interview.md) for how it's wired into project init.
- `security-guidance` — reviews each change for common vulnerabilities and has Claude fix findings in-session.
- `model: "opus"`, `effortLevel: "high"` and, under `modelSettings` for the opus, sonnet and haiku 5.5, opus and sonnet 5.6 and fable 5.2 ids, `effortLevel: "high"` + `autoCompactWindow: 300000` — asserted on every run, overriding what was there. `env.CLAUDE_CODE_SUBAGENT_MODEL: "haiku"` is asserted too: subagents that name no model run on Haiku (the workers all name their own).
- `env.ENABLE_STOP_REVIEW: "0"` — `security-guidance` otherwise runs an LLM diff review after every response, not just at commit/push. This disables just that per-turn pass; pattern-based warnings on edits and the LLM review at `git commit`/`git push` still run.
- `playwright` MCP — the browser the global CLAUDE.md's Real Verification rule drives for UI work.
- `context7` MCP — up-to-date library docs on demand, so scaffolded code isn't written against a stale training-cutoff API.

### Portable single file

```bash
node build.mjs    # → dist/claude-goat.mjs (~700 KB)
```

Packs `install.mjs` plus the entire payload — global `CLAUDE.md`, all skills, agents and templates, the orchestrator directions and hook — into one self-contained file with a shebang. No repo, no dependencies, just Node (which is everywhere Claude Code is). Keep it in `~/bin`, a dotfiles repo, a USB stick, wherever:

```bash
cd my-new-project
claude-goat.mjs          # if it's on your PATH (it's chmod +x)
node claude-goat.mjs     # works anywhere, including Windows
```

Run with no arguments in an interactive terminal, it prompts you: install only, init only, or both. Pass `--install` or `--init` to skip the prompt, or pipe/script it (no TTY) and it defaults to both so it never hangs. Otherwise it behaves like `install.mjs` from a project root: global install (skip what exists), plugin install via the claude CLI (needs network; skipped gracefully if `claude` isn't on PATH), scaffold (skip what exists), then the Claude interview. Re-run `node build.mjs` after editing any skill or template — the packed file is a snapshot, not a live view.

Plugins live in the `PLUGINS` list at the top of `install.mjs` — add a `[plugin@marketplace, marketplace-repo]` pair and rebuild.

### Zero-dependency fallback

An install is just "put the folder in the right place" — if you'd rather not run the script, the raw copies need nothing but a shell:

**macOS / Linux:**

```bash
mkdir -p ~/.claude/skills ~/.claude/agents ~/.claude/guidelines ~/.claude/hooks && cp -r skills/* ~/.claude/skills/ && cp agents/*.md ~/.claude/agents/ && cp guidelines/orchestrator.md ~/.claude/guidelines/ && cp hooks/orchestrator-brief.mjs hooks/worker-gate.mjs ~/.claude/hooks/ && mkdir -p ~/.claude/bin && cp bin/worker.mjs ~/.claude/bin/ && cp global/CLAUDE.md ~/.claude/CLAUDE.md && { [ -f ~/.claude/worker.json ] || cp bin/worker.json ~/.claude/worker.json; }
```

**Windows PowerShell:**

```powershell
mkdir "$HOME\.claude\bin","$HOME\.claude\skills","$HOME\.claude\agents","$HOME\.claude\guidelines","$HOME\.claude\hooks" -Force; cp -r skills\* "$HOME\.claude\skills\"; cp agents\*.md "$HOME\.claude\agents\"; cp guidelines\orchestrator.md "$HOME\.claude\guidelines\"; cp hooks\orchestrator-brief.mjs,hooks\worker-gate.mjs "$HOME\.claude\hooks\"; cp bin\worker.mjs "$HOME\.claude\bin\"; cp global\CLAUDE.md "$HOME\.claude\CLAUDE.md"; if (!(Test-Path "$HOME\.claude\worker.json")) { cp bin\worker.json "$HOME\.claude\worker.json" }
```

The copies overwrite what is there, and they don't edit `settings.json`: the orchestrator only switches on once `settings.json` has `"agent": "orchestrator"` and a `SessionStart` hook running `node <home>/.claude/hooks/orchestrator-brief.mjs`; the gate also needs its own `PreToolUse` entry with matcher `"Agent|Workflow"` running `node <home>/.claude/hooks/worker-gate.mjs` (copy only `agents/*-worker.md` if you want the workers alone).

### Verifying it loaded

Inside a Claude Code session, `/memory` shows which instruction files are active — the global `CLAUDE.md` should be listed. To see a skill fire, describe a matching task (e.g. "add an EF Core entity for invoices") and watch it pick up `/caveman`.

### Layout

```
claude-goat/
├── install.mjs              # the one script: global install + project init
├── build.mjs                # packs it all into dist/claude-goat.mjs (portable single file)
├── bin/
│   ├── worker.mjs           # fast/standard work on DeepSeek or the local box
│   └── worker.json          # tier → model map
├── opencode/
│   └── opencode.json        # the DeepSeek provider merged into opencode's config
├── templates/
│   ├── CLAUDE.project.md    # project CLAUDE.md scaffold (INIT: placeholders)
│   ├── DESIGN.md            # visual-system doc scaffold
│   ├── feature.md           # docs/features/<feature>.md template
│   └── interview.md         # the prompt init-project hands to claude
├── global/
│   └── CLAUDE.md            # personal global memory → ~/.claude/CLAUDE.md
├── agents/
│   ├── fast-worker.md       # Haiku: bounded, checkable work (no Edit/Write)
│   ├── standard-worker.md   # Sonnet: implementation, tests, scripts, git
│   ├── deep-worker.md       # Opus: design, review, debugging, adversarial checks
│   └── orchestrator.md      # empty-bodied main-thread agent → settings "agent"
├── guidelines/
│   └── orchestrator.md      # the orchestrator's directions → ~/.claude/guidelines/
├── hooks/
│   ├── orchestrator-brief.mjs # SessionStart hook that injects those directions
│   └── worker-gate.mjs        # PreToolUse hook that keeps fast/standard work on the command
├── docs/
│   ├── claude-code-notes.md # Claude Code behaviour observed while building the above
│   └── superpowers/specs/   # design specs
└── skills/
    ├── caveman/             # ultra-compressed output mode (~75% fewer tokens)
    ├── grill-with-docs/     # stress-test a plan against domain docs/ADRs
    └── impeccable/          # frontend design/audit toolkit (reference docs + scripts)
```

### Future: outgrowing Node?

**Reminder:** the installer started as a copy-files script and has grown into machine provisioning. It now installs CLIs (ripgrep), merges and asserts `settings.json` keys, and probes a local model server. That is a lot of hand-written imperative Node, with its own idempotency checks and a packed single-file build. Once it grows further, consider migrating to a configuration-management tool such as Ansible: declarative, idempotent-by-design tasks and roles for the machine setup (CLIs, settings, hooks, the local-LLM config), with the project scaffold kept as templates. The cost is requiring Ansible (Python) on every machine instead of "just Node", so the portable single file would go. Worth deciding before adding another provisioning feature.

## Orchestrator

After the install (if `agent` wasn't already set), every interactive session runs as the `orchestrator` agent: the main thread plans, writes briefs, runs the worker command or dispatches `fast-worker`, `standard-worker` or `deep-worker` (cheapest tier that can do the job) and judges their reports, instead of reading and editing project files itself. The agent file has an empty body, so Claude Code's default system prompt stays; the directions it follows live in `~/.claude/guidelines/orchestrator.md` and reach the session through `hooks/orchestrator-brief.mjs` on startup, resume, `/clear` and compaction. Headless sessions (`claude -p`, the SDK) don't get them unless `ORCHESTRATOR_BRIEF_FORCE=1`. The hook is added only when `agent` is absent or already `"orchestrator"`; if it is set to anything else the installer prints a note and leaves the hook out, so the directions never reach sessions running as your own agent. The two env keys make subagents that name no model run on Haiku rather than the main model, and turn off forks (which copy the main model and the whole conversation).

- **Gate:** while the command has a provider, `hooks/worker-gate.mjs` (`PreToolUse`, matcher `Agent|Workflow`) denies the main thread's `fast-worker`, `standard-worker`, `general-purpose`, `Explore`, `claude` and `web-fetch` dispatches that carry no `why-claude: <reason>` line (`ssh`, `secrets`, `private`, `judgment`, `git`, `failed`), and names the command to run instead. Agents inside a workflow don't pass through it, so a workflow launch is denied when its script neither runs `worker.mjs` nor states a reason, unless every `agent()` call in it names `deep-worker`. It reads what the SessionStart hook saved for the session (the command clears that when no provider is left), makes no network calls and allows on any error. The directions have a shorter variant for sessions without a provider.
- **Caveman replies:** the directions make the orchestrator answer you tersely (the core rules of the `caveman` skill), in every session that gets them. Code, commits, PR text, docs, messages to others and worker briefs stay normal prose. Say "stop caveman" or "normal mode" to switch it off.
- **Off switch:** `ORCHESTRATOR_BRIEF=off` in the environment skips the directions and the gate.
- **One plain session:** `ORCHESTRATOR_BRIEF=off claude --agent claude` (PowerShell: `$env:ORCHESTRATOR_BRIEF="off"; claude --agent claude`, which lasts for that shell).
- **Workers only:** `node install.mjs --no-orchestrator` installs the three workers and the worker command, and leaves the orchestrator agent, directions, hook and settings keys out.
- **Undo:** delete `agent`, the `orchestrator-brief.mjs` `SessionStart` entry and the `worker-gate.mjs` `PreToolUse` entry from `~/.claude/settings.json`; remove `env.CLAUDE_CODE_FORK_SUBAGENT` too if you want the old subagent defaults back.

Behaviour this relies on, as observed on one Claude Code version: [docs/claude-code-notes.md](docs/claude-code-notes.md).

### Tiers

| Tier | With a provider | Claude fallback |
|---|---|---|
| fast | DeepSeek `deepseek-flash` | `fast-worker` (Haiku) |
| standard | DeepSeek `deepseek-v4-pro` | `standard-worker` (Sonnet) |
| deep | (Claude only) | `deep-worker` (Opus) |

For fast and standard work the main session runs one command itself, usually in the background, with the brief on stdin:

```bash
node ~/.claude/bin/worker.mjs --tier fast --mode explore --dir path/to/repo <<'EOF'
Where is the retry limit set? Give file and line.
EOF
```

Modes: **explore** (read-only) and **edit** drive [opencode](https://opencode.ai) in `--dir`; **web** gives it opencode's `websearch` (queries go to [Exa](https://exa.ai), no key) and `webfetch` only, in an empty temp directory with every other tool denied, through a small proxy that refuses private addresses (localhost, your LAN, Tailscale), so IPv6-only sites fail; **draft** is one chat completion, text in and text out. The first output line names provider and model; output over 12,000 characters is cut and saved to a file. Exit codes: `0` done, `1` the attempt failed, `2` usage, `3` nothing was run: no provider, or the project has opencode config (use the Claude agent of the tier). `--help` lists the rest. Output is unverified until something checks it.

**Provider order:** DeepSeek while it has credit, then a local Ollama box if it is up, then the Claude agent. `--provider local` keeps a task off DeepSeek.

**DeepSeek** (paid): create a key at <https://platform.deepseek.com/api_keys>, save it, then re-run the installer. In zsh:

```zsh
mkdir -p ~/.config/deepseek && read -rs 'k?DeepSeek key: ' && (umask 077; print -r -- "$k" > ~/.config/deepseek/key); unset k
```

The installer adds the provider to opencode's global config, so `opencode run -m deepseek/deepseek-flash` works on its own too. **Turn it off by emptying the key file** (`: > ~/.config/deepseek/key`). Do not delete it while `opencode.json` refers to it: opencode then rejects its whole config. Privacy: DeepSeek receives the brief and any files the agent reads; its policy says data is stored in China and may be used for training. Explore, edit and web refuse to start when the work folder (for web, a new temp folder) has `opencode.json` or `.opencode/`, in it or above it, since opencode would run code from them (exit 3). A repo's `AGENTS.md` (else `CLAUDE.md`) is passed as instructions. In explore and edit, opencode is told to deny reads of `.env` files, the usual credential folders and anything outside the work directory; these rules stop accidental reads only, since a model with a shell can get around them.

**Local box** (optional): set the box's Ollama URL (`http://<host>:11434/v1`) as `url` in `~/.claude/worker.json`; it is empty by default, which leaves the box off, and an upgrade carries it over from `local-llm.json`. The same file names a model per tier. On a 64 GB box, use one model for both: a second one cannot stay loaded beside an 80B model. A tier whose model isn't installed is not served locally (`ollama pull <model>` on the box). `node ~/.claude/bin/worker.mjs --probe` shows what is up. Overrides: `LOCAL_LLM_URL`, `LOCAL_LLM_TIMEOUT_S` (default 600). `LOCAL_LLM=off` in a session turns the worker command's directions and the gate off.

#### Running many at once (ultracode too)

Independent tasks are several background commands started together. Up to 6 at once (about 0.5 GB of memory each, and every report needs judging; DeepSeek's own [concurrency limits](https://api-docs.deepseek.com/quick_start/rate_limit) are far higher), 2 when only the local box serves. Edit runs need one git worktree each: the command refuses a second edit run in a tree that has one. opencode retries a rate-limited request itself; the command stops it after 4 refusals in a row.

[Ultracode](https://code.claude.com/docs/en/workflows) makes Claude reach for workflows. A workflow script cannot run commands, so its fast and standard stages are a `fast-worker` whose brief starts with `RUN WORKER COMMAND` and which only runs it and returns the output; the directions carry a pattern to copy. On a Pro plan, workflows have to be enabled in `/config` first.

## Skills

Hand-written skills in `skills/` are copied into `~/.claude/skills/` during [setup](#setup) (a skill folder that already exists is skipped). They are invoked by name, e.g. `/caveman`, or fire automatically when a matching task comes up.

| Skill | What it does |
|---|---|
| `caveman` | Ultra-compressed output mode — drops filler, articles and pleasantries (~75% fewer tokens) while keeping technical accuracy; persists until "stop caveman". The orchestrator's own replies also use its core rules (see [Orchestrator](#orchestrator)). |
| `grill-with-docs` | Relentless one-question-at-a-time interview that stress-tests a plan against the project's domain model, sharpens terminology, and updates `CONTEXT.md`/ADRs as decisions crystallise. |
| `impeccable` | Frontend design and audit toolkit — shape, craft, audit, polish, animate, typeset, live browser iteration and more, driven by `reference/*.md` docs and helper scripts. |

The `superpowers` plugin installed during setup adds the broader skill loop (`brainstorming`, `writing-plans`, and friends) that [project initialization](#project-initialization) uses. To see a skill fire, describe a matching task and watch it get picked up (e.g. say "caveman mode").

## Project initialization

Same script, run from the root of a fresh (or existing) project instead of the repo:

```bash
node /path/to/claude-goat/install.mjs             # global install + scaffold + interactive fill-in
node /path/to/claude-goat/install.mjs --init      # scaffold only, skip the global install
node /path/to/claude-goat/install.mjs --no-claude # skip the interview launch
```

Run from anywhere other than the repo itself with no flags, it does both — the global install (skipping what's already there), then scaffolds the project — again skipping anything that already exists:

| File | What it is |
|---|---|
| `CLAUDE.md` | Project instructions, full of `INIT:` placeholder comments |
| `docs/DESIGN.md` | Canonical visual system (tokens, typography, motion) — what `/impeccable` reads |
| `docs/features/_TEMPLATE.md` | Per-slice doc template: plan first, then implementation context |
| `src/` | Empty on creation. All code lives here — non-negotiable, stated in `CLAUDE.md`'s Architecture section; the `00-scaffolding` slice always populates it first |

Then it launches `claude` with [templates/interview.md](templates/interview.md) as the prompt, which runs three phases in one session:

1. **Configure** — inspects any existing code first, interviews you one question at a time (what's the project, working style, stack, commands, design rules), and rewrites `CLAUDE.md` + `docs/DESIGN.md` from your answers — every placeholder replaced or its section deleted, capped at 200 lines.
2. **Shape** — brainstorms the first milestone with `superpowers:brainstorming`, then asks you to type `/grill-with-docs` or `/grill-me` to stress-test it until open questions are resolved or parked.
3. **Plan** — turns the shaped milestone into an implementation plan via `superpowers:writing-plans`, saved to `docs/features/<feature>.md`, with deferred work recorded in CLAUDE.md's TODOs.

So one command takes an empty directory to configured-with-a-plan.

Tip: alias it — `alias claude-init='node ~/Projects/claude-goat/install.mjs'`.
