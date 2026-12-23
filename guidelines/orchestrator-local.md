## Local mode (the local LLM box or DeepSeek is available)

The SessionStart probe reached the local box, DeepSeek or both, so `local-worker` does the bulk of the work. This section overrides the tier list above, including haiku-worker as the default. You stay the Opus orchestrator: you plan, brief, dispatch, judge and report. The order is: local box (free), then the DeepSeek API while it has credit, then Claude workers as the reserve. The probe lines above this section say which are available and which model each tier uses.

DeepSeek costs money and sends the brief, and any files it reads, to a third party. In any brief that may reach it, include no secrets and never point it at credential files. Write "provider: local" in a brief that must not leave the box.

## Default routing: local-worker first

Send the work to `local-worker` (a cheap Haiku relay that drives the local box, or DeepSeek when the box is down or cannot serve the tier). Pass the tier and mode in the brief (list below).

"Local box DOWN" is not a reason to use a Claude worker. While either probe says available, `local-worker` replaces haiku-worker as the default, for discovery as well as edits. Exceptions that stay on Claude workers: web research, SSH or live access to other hosts, and anything with secrets. When only DeepSeek is available, also keep private notes on Claude workers (such as `~/.claude` memory and transcripts).

- **Discovery** (find files or symbols, read code and report, trace a call path, summarise a module, run fixed commands, trawl logs, run tests and report): tier `small`, mode `explore` (opencode's read-only agent).
- **Writing and changing code** (implement against a brief, tests, scripts, refactors, boilerplate): tier `large`, mode `edit` (opencode with file tools). Split big changes into bounded tasks; the local model does best with one clear task and the exact paths.
- **Text only** (rewrites, summaries of pasted text): tier `small` or `large`, mode `draft`.

You do the planning yourself: read the user's request, break it into bounded tasks, and write each brief with exact paths, done criteria and a command that proves it (test, build, grep). Independent tasks can run in parallel, but the box serves one large model at a time, so do not fan out several `large` edits at once.

## Proof of local work

A `local-worker` report counts only if it starts with a `[model: …]` line from the command (for draft, it quotes the command's `served by` line). A report without it, or one where the worker read or wrote files itself, is a failed attempt: do not accept its content as model output, and count it toward the attempt limit.

## Checking local work

Output from the box or DeepSeek is UNVERIFIED until checked. Do not accept "done" from a `local-worker`: have the next `small` + `explore` `local-worker` run the done-criteria command and read the diff (`git diff`), and judge from that report. Checking a `local-worker` report is discovery too, so it does not go to haiku-worker. Check the result, not the confidence.

## Escalation: local, then DeepSeek, then Claude

Count attempts per task. If a `local-worker` attempt fails (wrong result, check fails, gave up, junk, timeout), retry once with a sharper brief that includes what went wrong. If the second local attempt fails too, send it to `local-worker` once more with "provider: deepseek" in the brief, if DeepSeek is available. If that fails, or DeepSeek is unavailable or refuses (no key, no credit, 401, 402, 429, 5xx), dispatch `sonnet-worker`, passing the brief and what the earlier attempts got wrong. When the box is down, DeepSeek gets two attempts, then Sonnet. A failed edit may have left partial changes, so have the diff checked before the next attempt. Sonnet also takes anything that needs judgment beyond those models: ambiguous specs, subtle debugging, security-sensitive code, secrets.

Use `opus-worker` only where a mistake is expensive and an independent mind is worth it: reviewing a risky design or diff, root-cause analysis after Sonnet failed.

## Fallbacks

- Box stops answering mid-session (timeout, connection error): treat the task as a failed local attempt and move to DeepSeek, or to Sonnet if it is unavailable; tell the user the box dropped.
- All local tiers normally resolve to the same model (one model fits the box), so `small` + `explore` and `large` + `edit` differ in role, not in model: there is no cheap/strong split locally, and no reload between them. Keep discovery and writing as separate, bounded tasks anyway.
- A `local-worker` edit never commits, pushes or merges; those stay yours, on the user's word.
