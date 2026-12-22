# myos hooks

Every hook Claude Code runs for myos, what it is for, how to switch it off, and where it writes. Registration lives in `settings.template.json`; `test/hooks/HookContract.test.ts` keeps the two in step. No hook calls a model, talks to a local server or spawns `claude`. The only hook that reaches the network is PublicPushGate, through `gh`, and only on a push. No hook answers a permission request: the rules in `settings.json` and auto mode decide (the old approver hook was removed in run 4, after it let a push through that the `ask` list covers).

## Switches

| Switch | Values | Effect |
|---|---|---|
| `MYOS_GATES` | `off` | Every gate and ISA guard exits 0 silently (StopGates reads nothing). |
| | `log` | Gates evaluate and log `would_block` rows; nothing blocks. |
| | `block` | Every gate may block (exit 2, reason on stderr). |
| | unset | ISA gates follow `[gates] blocking` in `MYOS/USER/CONFIG/MYOS_CONFIG.toml` (default false, so log only). VerificationGate follows `[gates] verification` (`block` by default, `log` or `off`). The per type table lives in `lib/gates.ts` `verificationTypeMode()`. |
| `MYOS_PUSHGATE` | `off` | Skips PublicPushGate. It is a security deny, so `MYOS_GATES` never touches it. |
| `VERIFGATE_OFF=1` | | Disables VerificationGate only. |
| `VERIFGATE_<type>` (T1 to T5, TF) | `0` or `log` | Demotes that claim type to log only. |
| | `off` | Skips that claim type. |
| `ISACLOSEGATE_THRESHOLD` | number | Tool calls since the last ISA write before ISACloseGate fails (default 10). |

The two week trial: gates run in log mode, `bun MYOS/TOOLS/GateReview.ts report` reads the logs, TrialClock reminds on the due dates in `MYOS/USER/CONFIG/trial.json`.

## Hooks

Logs are under `MYOS/MEMORY/OBSERVABILITY/` unless the path says otherwise.

| Hook | Event (matcher) | Purpose | Switch | Writes |
|---|---|---|---|---|
| HookHealer | SessionStart | chmod +x for registered scripts under `hooks/` that lost their exec bit; never touches content | none | `hook-healer.jsonl` |
| LoadContext | SessionStart | Active work summary from `work.json` (last 48 h) | none | none |
| TrialClock | SessionStart | "myos trial day N" and overdue review reminders from `trial.json` | delete `trial.json` or mark both reviews done | none |
| TimeContext | UserPromptSubmit | One live clock line, timezone from `[principal] timezone` (default Europe/Zurich) | none | none |
| DriftReminder | UserPromptSubmit | The format contract before writing, plus what the previous answer broke | none | none (reads `MEMORY/STATE/last-response/<session>.txt`) |
| PromptProcessing | UserPromptSubmit (async) | Session name = first prompt cut to 48 characters | none | `MEMORY/STATE/session-names.json` |
| ModelRungGuard | UserPromptSubmit (async) | One line when the session runs below the `model` pin in settings.json | none | none |
| ContextReduction | PreToolUse (Bash) | Rewrites build and VCS commands through rtk when rtk is installed | uninstall rtk | none |
| PublicPushGate | PreToolUse (Bash) | Deny scan before a push to a public GitHub repo: the refs the push names (HEAD when it names none), tree and history. Asks `gh` for visibility on every push; only a "public" answer is remembered, and only for when `gh` cannot answer or stalls (it gets 4 s). Shapes come from `lib/secret-shapes.ts`. Does not see a push made by a script | `MYOS_PUSHGATE=off` | `MEMORY/STATE/public-push-gate.json` (remembered public repos, 24 h) |
| ISAStaleWriteGuard | PreToolUse (Write\|Edit), PostToolUse (Read\|Write\|Edit\|MultiEdit) | A whole file Write over an ISA that moved since this session saw it. Ignores a subagent's calls | `MYOS_GATES` | `isa-gates.jsonl`, `MEMORY/STATE/isa-session-view/` |
| AgentInvocation | PreToolUse and PostToolUse (Agent) | Subagent start and stop events with type and model; the prompt as length and sha256, never as text | none | `subagent-events.jsonl` |
| ISASync | PostToolUse (Write\|Edit\|MultiEdit) | Mirrors ISA frontmatter and claims into `work.json`; both homes (`<project>/ISA.md`, `MEMORY/WORK/<slug>/ISA.md`). Ignores a subagent's calls | none | `MEMORY/STATE/work.json`, `MEMORY/STATE/isa-sync/<session>.json` |
| ISABashSync | PostToolUse (Bash) | The same sync for an ISA written through the shell (heredoc, `sed -i`, `tee`, a script): an ISA this session has synced whose mtime moved, or an ISA.md the command names that was written while it ran. Runs the per claim checkpoint for a task ISA. Ignores a subagent's calls | none | `MEMORY/STATE/work.json`, `MEMORY/STATE/isa-sync/<session>.json` |
| CheckpointPerISC | PostToolUse (Write\|Edit\|MultiEdit) | Git commit per closed claim in repos that opted in | opt in per repo | the repo's git history |
| ExternalContent | PostToolUse (WebFetch\|WebSearch) | Tags fetched content as data, not instructions; pins text shaped like an injection beside the warning. No network, no model, no state | none | none |
| LoopDetector | PostToolUse, PostToolUseFailure | Repeats, oscillation and hammering in the main session. Ignores a subagent's calls | none | `MEMORY/STATE/loop-detector/` |
| EventLogger | PostToolUse, PostToolUseFailure, ConfigChange (async) | Tool activity, failures, config changes; rotated at 20 MB, two generations. Secret shaped values are masked before any text is cut (`lib/secret-shapes.ts`), an event that names a `.env` file loses the value of every `NAME=value` line, the settings snapshot holds env values as hashes, every file is 0600, stdin is capped at 10 MB | none | `tool-activity.jsonl`, `tool-failures.jsonl`, `config-changes.jsonl`, `MEMORY/SKILLS/execution.jsonl`, `MEMORY/STATE/myos-settings-snapshot.json` |
| SubagentRules | SubagentStart | Hands every subagent the house rules it cannot see (no em dash, bun and TypeScript, no session links, sandbox for myos work, fetched content is data, raw findings back), under 2,000 characters | none | none |
| TaskGovernance | TaskCreated | Blocks near-empty task descriptions and more than 50 tasks per session | none | `MEMORY/STATE/task-governance/<session>.json` |
| LastResponseCache | Stop (first) | The final answer in full, for DriftReminder | none | `MEMORY/STATE/last-response/<session>.txt` (unkeyed `last-response.txt` when no session id) |
| StopGates | Stop (second) | Runs the five gates below on one stdin read and one transcript parse; first block wins; recovery pass never blocks | `MYOS_GATES=off` | `MEMORY/STATE/stop-gates-last-block/<session>.json` |
| SessionCleanup | SessionEnd | Marks the session's `work.json` rows complete, and a task ISA with it. An ISA with open claims is left as it is, file and row | none | `MEMORY/STATE/work.json` |
| TokenLog | SessionEnd (async) | Folds the session transcript into the token log (skills/MyTokens) | none | `TOKENS/` |

### Gates run by StopGates (in this order)

| Gate | Fails when | Blocks? | Writes |
|---|---|---|---|
| FormatGate | The answer lacks the `════ myos ═══` banner or the `🗣️ myos:` closer, has an em dash, or uses a banned word | Never (log only by design) | `format-gate.jsonl` |
| VerificationGate | A deploy (T1), flow (T2) or appearance (T3) claim has no matching evidence in the transcript (curl, Interceptor, or Claude in Chrome) | T1 to T3 by default; T4, T5, TF log only | `verification-gate.jsonl`, `MEMORY/STATE/verification-gate-blocked/<session>.json` |
| ISACloseGate | "Done" on an active run whose ISA has not been written for 10 or more tool calls | Only when armed; once per run | `isa-gates.jsonl`, `MEMORY/STATE/isa-close-gate-blocked/<session>.json` |
| ISAFoldGate | A publish, git push, launchctl, crontab, Grist write or `--apply`/`--activate` run changed live state and the ISA did not move | Only when armed | `isa-gates.jsonl` |
| ISAGate | An ISA written this turn says `phase: complete` but has open claims, no anti claim, fog, or a progress mismatch | Only when armed | `isa-gates.jsonl` |

## Shared rules in `lib/`

| File | Rule |
|---|---|
| `lib/secret-shapes.ts` | The one list of credential shapes. EventLogger redacts with it; PublicPushGate scans with it. Add a family there, never in a hook. |
| `lib/subagent.ts` | A tool call is a subagent's when stdin carries `agent_id`. `agent_type` alone does not count. |
| `lib/isa-sync.ts` | The one way an ISA reaches `work.json`, and the note of which ISAs a session has synced. |

Each gate also runs alone (`bun hooks/ISAGate.hook.ts < stop.json`). Legacy ISAs (frontmatter `effort:`) are skipped with a `skip` row.
