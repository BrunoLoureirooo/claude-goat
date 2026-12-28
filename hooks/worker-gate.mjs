// PreToolUse hook (matcher "Agent|Workflow"): while worker.mjs has a provider (DeepSeek or the local
// box), a main-thread dispatch of a fast- or standard-tier Claude agent needs a `why-claude: <reason>`
// line in its prompt, else it is denied towards the command. Agents a workflow script starts do not
// pass through this hook, so a Workflow launch is checked as a whole: its script has to run worker.mjs
// or carry a why-claude reason. Availability is what orchestrator-brief.mjs recorded for this session
// (worker.mjs turns it off when nothing is left); no network calls.
// Any error, or a missing or broken state file → silent exit 0 (allow).
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

// agent type → [tier, mode] of the command suggested instead
const GATED = {
  "fast-worker": ["fast", "explore"],
  Explore: ["fast", "explore"],
  "web-fetch": ["fast", "web"],
  "standard-worker": ["standard", "edit"],
  "general-purpose": ["standard", "edit"],
  claude: ["standard", "edit"],
};
const REASONS = "ssh|secrets|private|judgment|git|failed";
const REASON_LINE = new RegExp(`^\\s*why-claude:\\s*(${REASONS})\\b`, "im");
const REASON_ANYWHERE = new RegExp(`why-claude:\\s*(${REASONS})\\b`, "i"); // in a script it sits in a comment

// why this call should be denied, or "" to let it through
function refusal({ tool_name: tool, tool_input: input = {}, cwd }) {
  if (tool === "Workflow") {
    // a saved workflow started by name has no script here and is left alone
    const script = input.script || (input.scriptPath ? readFileSync(resolve(cwd || ".", input.scriptPath), "utf8") : "");
    if (!script || script.includes("worker.mjs") || REASON_ANYWHERE.test(script)) return "";
    // deep-worker belongs on Claude: a script whose every agent() call names it passes
    const count = (re) => script.match(re)?.length ?? 0;
    const agents = count(/\bagent\s*\(/g);
    if (agents && agents === count(/agentType:\s*['"`]deep-worker['"`]/g)) return "";
    return `While the worker command has a provider, fast and standard work in a workflow goes through it too. Either start several background commands yourself instead of a workflow, or have each such stage run it:
agent(\`RUN WORKER COMMAND\\nnode ~/.claude/bin/worker.mjs --tier fast --mode explore --dir DIR --timeout 540 <<'BRIEF'\\n<brief>\\nBRIEF\`, { agentType: 'fast-worker' })
If every agent in the script belongs on Claude, add a comment with the true reason: // why-claude: ${REASONS}`;
  }
  const { subagent_type: type = "general-purpose", prompt = "" } = input;
  if (!Object.hasOwn(GATED, type) || REASON_LINE.test(prompt)) return "";
  const [tier, mode] = GATED[type];
  return `Run this yourself with Bash, in the background, instead of this agent:
node ~/.claude/bin/worker.mjs --tier ${tier} --mode ${mode}${mode === "web" ? "" : " --dir DIR"} <<'EOF'
<your brief>
EOF
(DIR = the repo or worktree; modes: explore, edit, web, draft.) If one of these is true, resend the agent call with that line in its prompt instead: "why-claude: ${REASONS}". "failed" = the command failed or was denied on this task.`;
}

try {
  const hook = JSON.parse(readFileSync(0, "utf8"));
  const env = process.env;
  // the same sessions orchestrator-brief.mjs skips
  const headless = (env.CLAUDE_CODE_ENTRYPOINT || "").startsWith("sdk") && env.ORCHESTRATOR_BRIEF_FORCE !== "1";
  const off = headless || env.ORCHESTRATOR_BRIEF === "off" || env.LOCAL_LLM === "off";
  // agent_id marks a call made inside a subagent
  if (!off && !hook.agent_id && typeof hook.session_id === "string" && /^[\w-]+$/.test(hook.session_id)) {
    const dir = env.ORCHESTRATOR_STATE_DIR || join(homedir(), ".claude", "orchestrator", "llm-state");
    if (JSON.parse(readFileSync(join(dir, `${hook.session_id}.json`), "utf8")).available === true) {
      const permissionDecisionReason = refusal(hook);
      if (permissionDecisionReason) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason } }) + "\n");
    }
  }
} catch {}
