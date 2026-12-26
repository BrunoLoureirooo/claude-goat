// SessionStart hook: hands the orchestrator directions to main sessions as additional context.
// ORCHESTRATOR_BRIEF=off skips it; ORCHESTRATOR_BRIEF_FORCE=1 also runs it in headless (sdk)
// sessions; ORCHESTRATOR_BRIEF_FILE overrides the directions path. It also records, per session,
// whether local-worker was offered, for local-first-gate.mjs (ORCHESTRATOR_STATE_DIR overrides
// where). Any error → silent exit 0.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, unlinkSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";

let session, offered = false;
try {
  // read the hook input even if unused, so the writer never sees a broken pipe
  if (!process.stdin.isTTY) session = JSON.parse(readFileSync(0, "utf8")).session_id;
} catch {}

try {
  const env = process.env;
  const headless = (env.CLAUDE_CODE_ENTRYPOINT || "").startsWith("sdk") && env.ORCHESTRATOR_BRIEF_FORCE !== "1";
  if (!headless && env.ORCHESTRATOR_BRIEF !== "off") {
    const file = env.ORCHESTRATOR_BRIEF_FILE || join(homedir(), ".claude", "guidelines", "orchestrator.md");
    const text = readFileSync(file, "utf8");
    if (text.trim()) {
      process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: text + localMode(file) } }) + "\n");
      saveState();
    }
  }
} catch {}

// local mode: probe the local LLM box and DeepSeek in parallel (2s cap each); when either answers,
// append the routing directions, which one is available and its tiers. Neither available, script
// missing or LOCAL_LLM=off → "" (regular orchestrator mode).
function localMode(briefFile) {
  try {
    if (process.env.LOCAL_LLM === "off") return "";
    const probe = spawnSync("node", [join(homedir(), ".claude", "bin", "local-llm.mjs"), "--probe", "--timeout", "2"], { encoding: "utf8", timeout: 3000 });
    // judge by the output, not the exit status: a hung DNS lookup can keep the probe from exiting after it has answered
    const { up, tiers, url, deepseek } = JSON.parse(probe.stdout);
    if (!up && !deepseek?.available) return "";
    const rules = readFileSync(join(briefFile, "..", "orchestrator-local.md"), "utf8");
    const line = (o) => Object.entries(o).map(([t, m]) => `${t}=${m ?? "none"}`).join(", ");
    const local = up ? `UP at ${url} — tiers: ${line(tiers)}` : `DOWN at ${url}${deepseek?.available ? " — still use local-worker: it runs on DeepSeek" : ""}`;
    const ds = deepseek?.available ? `available (paid) — tiers: ${line(deepseek.tiers)}` : "unavailable";
    offered = true;
    return `\n\nLocal LLM probe: ${local}\nDeepSeek probe: ${ds}\n\n${rules}`;
  } catch {
    return "";
  }
}

// one file per session so two sessions can't confuse each other; files older than a week are dropped
function saveState() {
  try {
    if (typeof session !== "string" || !/^[\w-]+$/.test(session)) return;
    const dir = process.env.ORCHESTRATOR_STATE_DIR || join(homedir(), ".claude", "orchestrator", "llm-state");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${session}.json`), JSON.stringify({ available: offered }));
    for (const name of readdirSync(dir)) {
      if (name.endsWith(".json") && Date.now() - statSync(join(dir, name)).mtimeMs > 7 * 864e5) unlinkSync(join(dir, name));
    }
  } catch {}
}
