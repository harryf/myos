/**
 * subagent.ts: the one answer to "did a subagent make this tool call?"
 *
 * The harness puts `agent_id` on every hook event fired inside a subagent, and
 * only there. `agent_type` does not count: it is also set on the main session
 * of an `--agent` launch. Env markers cannot tell either: a forked subagent's
 * environment is the same as its parent's.
 *
 * Idea and reasoning from LifeOS 10.0.311.1, install/hooks/lib/subagent.ts (MIT).
 */
export function isSubagentCall(input: unknown): boolean {
  if (typeof input !== "object" || input === null) return false;
  const id = (input as Record<string, unknown>).agent_id;
  return typeof id === "string" && id.length > 0;
}
