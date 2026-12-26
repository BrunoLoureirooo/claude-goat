// PreToolUse hook (matcher "Agent"): while local-worker is available, a main-thread dispatch of a
// Claude worker needs a `why-claude: <reason>` line in its prompt, else it is denied towards
// local-worker. Availability is what orchestrator-brief.mjs recorded for this session; no network
// calls. Any error, or a missing or broken state file → silent exit 0 (allow).
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const GATED = ["haiku-worker", "sonnet-worker", "general-purpose", "Explore", "claude", "web-fetch"];
const REASON = /^\s*why-claude:\s*(ssh|secrets|private|judgment|git|failed-local)\b/im;

try {
  const hook = JSON.parse(readFileSync(0, "utf8"));
  const env = process.env;
  const { subagent_type: type = "general-purpose", prompt = "" } = hook.tool_input || {};
  // the same sessions orchestrator-brief.mjs skips
  const headless = (env.CLAUDE_CODE_ENTRYPOINT || "").startsWith("sdk") && env.ORCHESTRATOR_BRIEF_FORCE !== "1";
  const off = headless || env.ORCHESTRATOR_BRIEF === "off" || env.LOCAL_LLM === "off";
  // agent_id marks a call made inside a subagent
  if (!off && !hook.agent_id && GATED.includes(type) && !REASON.test(prompt) && typeof hook.session_id === "string" && /^[\w-]+$/.test(hook.session_id)) {
    const dir = env.ORCHESTRATOR_STATE_DIR || join(homedir(), ".claude", "orchestrator", "llm-state");
    if (JSON.parse(readFileSync(join(dir, `${hook.session_id}.json`), "utf8")).available === true) {
      const permissionDecisionReason = `local-worker is available: send this to it, with a tier (small|medium|large) and a mode (explore|edit|draft|web). If one of these is true, resend with that line in the prompt instead: "why-claude: ssh|secrets|private|judgment|git|failed-local". If local-worker was denied or failed on this task, the reason is failed-local.`;
      process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason } }) + "\n");
    }
  }
} catch {}
