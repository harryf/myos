#!/usr/bin/env bun
/**
 * ISASync.hook.ts (PostToolUse Write|Edit|MultiEdit): mirrors an ISA's
 * frontmatter and claims into MEMORY/STATE/work.json, the session registry the
 * ISA gates and LoadContext read.
 *
 * Both ISA homes count (MYOS/DOCUMENTATION/IsaFormat.md):
 *   - task ISA:    MYOS/MEMORY/WORK/<slug>/ISA.md (legacy PRD.md too)
 *   - project ISA: <project>/ISA.md anywhere else; without a `slug:` it is
 *                  keyed `project-<dirname>`
 * A Read of a task ISA only bumps that slug's heartbeat; it never writes.
 * An ISA written through Bash is ISABashSync's job; both call lib/isa-sync.ts.
 * A subagent's tool call (stdin carries `agent_id`) is ignored: the registry
 * belongs to the main session.
 * Prints {"continue":true} and exits 0 on every path.
 */
import { readFileSync } from "node:fs";
import { bumpLastToolActivityBySlug } from "./lib/isa-utils";
import { isaHome, projectSlug, syncIsaFile } from "./lib/isa-sync";
import { isSubagentCall } from "./lib/subagent";

export { isaHome, projectSlug };

function main(): void {
  let input: any;
  try {
    input = JSON.parse(readFileSync(0, "utf-8"));
  } catch {
    return;
  }
  if (isSubagentCall(input)) return;
  const filePath: string = input?.tool_input?.file_path || "";
  if (!isaHome(filePath)) return;

  if (input.tool_name === "Read") {
    const slug = filePath.match(/MEMORY\/WORK\/([^/]+)\//)?.[1];
    if (slug) bumpLastToolActivityBySlug(slug, input.session_id);
    return;
  }

  syncIsaFile(filePath, input.session_id);
}

if (import.meta.main) {
  try {
    main();
  } catch {
    /* a registry sync must never break a tool call */
  }
  console.log(JSON.stringify({ continue: true }));
  process.exit(0);
}
