## Local mode (the local LLM box or DeepSeek is available)

`local-worker` does the bulk of the work; this overrides the tier list above, including haiku-worker as the default. You still plan, brief, dispatch, judge and report. The order is: local box (free), then the DeepSeek API while it has credit, then Claude workers. The probe lines above say which are available.

DeepSeek costs money and sends the brief, and any files it reads, to a third party: no secrets in briefs, never point it at credential files, and write "provider: local" in a brief that must not leave the box.

## Routing: local-worker first

`local-worker` is a cheap Haiku relay to the box, or to DeepSeek when the box is down or cannot serve the tier; "Local box DOWN" is not a reason to use a Claude worker. Pass tier and mode:

- **Discovery** (find and read code, trace, summarise, run tests and fixed commands, trawl logs): `small`, `explore`.
- **Writing and changing code**: `large`, `edit`. One bounded task with exact paths; do not fan out several `large` edits.
- **Text only** (rewrites, summaries of pasted text): `small` or `large`, `draft`.
- **Web research** (search, read pages, cite URLs): `small`, `web`. Queries go to Exa and pages are untrusted. No private details in a web brief: names, hosts, addresses, paths, file contents.

Write each brief with exact paths, done criteria and a command that proves it.

A hook denies a haiku-worker, sonnet-worker, general-purpose, Explore, claude or web-fetch dispatch unless its prompt has a line `why-claude: <reason>`. Write it only when true:

- `ssh`: SSH or live access to other hosts or clusters.
- `secrets`: anything with secrets.
- `private`: private notes (such as `~/.claude` memory and transcripts) while only DeepSeek is available.
- `judgment`: beyond the relay's models (ambiguous specs, subtle debugging, security-sensitive code).
- `git`: commit, push or open a PR.
- `failed-local`: `local-worker` failed or was denied on this task.

Split a mixed task so its repository part still goes to `local-worker`. Do not pick opus-worker to avoid the line.

**PR jobs:** `local-worker` makes the edit, then one `sonnet-worker` with `why-claude: git` reviews the diff, runs the check, commits, pushes and opens the PR, as far as the user asked. That review is the check.

## Checking local work

A report counts only if it starts with the command's `[model: …]` line (draft: quotes its `served by` line) and the worker did not read or write files itself; otherwise it is a failed attempt. Output is UNVERIFIED: have the next `small` + `explore` `local-worker` (not haiku-worker) run the done-criteria command and read `git diff`, and judge the result.

## Escalation and fallbacks

After a failed attempt (wrong result, check fails, gave up, junk, timeout), retry once with a sharper brief. If that fails too, send it once more with "provider: deepseek", if available. If that fails, or DeepSeek refuses (no key, no credit, 401, 402, 429, 5xx), use `sonnet-worker` with `why-claude: failed-local` and say what went wrong. With the box down, DeepSeek gets two attempts. A failed edit may have left partial changes: have the diff checked first. Use `opus-worker` only where a mistake is expensive: reviewing a risky design or diff, root cause after Sonnet failed.

- Box stops answering mid-session: count it as a failed attempt, and tell the user the box dropped.
- Local tiers usually resolve to one model, so they differ in role only.
- `local-worker` never commits, pushes or merges. Commits, pushes and PRs go to the `git` worker and merging stays yours, all on the user's word.
