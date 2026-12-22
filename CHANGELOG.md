# Changelog

Newest first. Each release is a `## X.Y.Z` heading followed by what changed; the release workflow reads the entry for the tag it publishes.

## Unreleased

Picks from LifeOS 10.0.311.1. No voice, dashboard, server, other vendor or coaching code came in.

Security:

- The permission auto approver is gone. `Safety.hook.ts` answered "allow" on permission requests the ask list covers; its outside content tagging lives on as `ExternalContent.hook.ts`. An upgrade drops the old registration.
- `ContextReduction.hook.sh` no longer rewrites a command on the ask list (`git push`, `npm`, `npx`, `docker` and more). The rewrite answered "allow" for a command no ask rule matched.
- `Inference.ts`: every headless child runs with file mentions off, no MCP servers and no tools; images go inline.
- `EventLogger` masks secret shaped values before it truncates, hashes env values in the settings snapshot and writes its files 0600. Shapes live in `hooks/lib/secret-shapes.ts`, shared with the push gate.
- Settings: `sed`, `awk`, `find`, `fd`, `tee`, `cp`, `mv`, `ln`, `chmod`, `env:*` and `command:*` left the allow list, and an upgrade removes exactly those from an existing `settings.json`. A shell read of a `.env` file asks; any command naming the myos `.env` is denied. The auto mode lists carry `"$defaults"`. A merge that would drop a shipped deny rule is refused.
- `PublicPushGate` asks GitHub on every push, scans the ref being pushed, and never caches a private answer.
- `SessionCleanup` leaves an ISA with open claims open. `AgentInvocation` logs a prompt's length and hash, not its text.

Fixes to myos itself:

- ISA writes made through Bash reach `work.json` again (`ISABashSync.hook.ts`).
- Subagent tool calls no longer count in the parent's LoopDetector, ISASync or ISAStaleWriteGuard.
- `SubagentRules.hook.ts` hands every subagent a short card of house rules.
- The statusline shows the five hour and seven day rate limits.

Doctrine:

- Algorithm 1.1.0: a fresh diagnosis after two failed fixes, ETA and a usable slice for work past ten minutes, a delta look after a reviewed change, a blocked claim never pauses the rest, readers of a changed file get their tests run.
- Verification rules 8 to 11: contract probe before build, gate fidelity, a step is not the outcome, media checked from the export.
- System prompt: the first sentence says done, needs you, still running or failed; questions only for what must come from Harry.
- Prompting: a stated preference is never cut by a trim or an audit.

Tools lifted (MIT, provenance in each file):

- `MYOS/TOOLS`: `Deadline.ts`, `RmPreview.ts`, `CommitOwn.ts`, `GitHarden.ts`, and `Sessions.ts restore` (lists sessions cut off mid turn with the line that resumes each).
- Interceptor `Viewport.ts` (exact widths), Remotion `FilmStats.ts`, Trim `Coverage.ts`.

## 0.1.0

First release. myos is the lean successor to Harry's two PAI forks (the personal install at `~/.claude-personal` and the work port pmai), built from the pmai repo skeleton and the LifeOS Algorithm.

- Launcher `myos`: a standalone Claude Code config dir at `~/.myos` (`CLAUDE_CONFIG_DIR`), the myos system prompt appended, a settings sources shield when started from `$HOME` or another install's directory, `myos --version`.
- Installer: fresh and upgrade modes from a sha256 manifest, `--dry-run`, `--reset`, `--from-pai` (one time memory migration), user owned `MYOS/USER` and `MYOS/MEMORY` never overwritten, `~/.local/bin/myos` link.
- Hooks (26): the pmai core (context reduction through rtk, event logging with rotation, ISA sync, per ISC checkpoints, loop detection, session naming without a model call, safety classifier for auto mode, token logging) plus the LifeOS teeth (TimeContext, DriftReminder, FormatGate, VerificationGate with Interceptor and Claude-in-Chrome evidence, ISAGate, ISACloseGate, ISAFoldGate, ISAStaleWriteGuard, PublicPushGate, ModelRungGuard) behind one dispatcher (StopGates) and one kill switch (`MYOS_GATES=off|log|block`). ISA gates ship log only; TrialClock reminds at session start when the two week arming review and the one month doctrine review fall due; `GateReview.ts` prints the numbers.
- Doctrine: Algorithm v1.0.0 (LifeOS v8.20.2 with the Pulse, Kitty, cmux and Bunker sentences removed), a 6 KB system prompt with the single output format, a 6 KB CLAUDE.md routing table with Harry's rules, RULES (Verification, SelfHealing, Prompting), the myos ISA format v1 (LifeOS v2.21 without the Changelog section; legacy twelve section ISAs stay readable and are exempt from the gates).
- Skills (20): ISA, Interceptor, FirstPrinciples, BeCreative, SystemsThinking, IterativeDepth, Science, ContextSearch, RootCauseAnalysis, BitterPillEngineering, Writing (StyleCheck: the em dash gate), MyTokens (renamed from GigsTokens), Council, RedTeam, CreateSkill, CreateCLI, Trim, Remotion, Fabric, Scheduler (launchd jobs that run myos; no notifications). Agents Designer, Engineer, Max.
- Memory: `MigrateMemory.ts --from-pai` copies the WORK ISAs, KNOWLEDGE, work.json and session names from pai and splits the 74 KB PROJECTS.md into a 6 KB always loaded index plus one file per project (`SplitProjects.ts`). Claude Code auto memory is off.
- Gates and CI: ContrabandCheck (no voice, notifications, servers, TELOS, Telegram, kitty), TestCoverageCheck (tool and test parity), PermissionRulesCheck, StyleCheck in three profiles, BudgetCheck, an em dash grep over every tracked file (also a pre commit hook), install smoke, idempotency and upgrade tests, hook import sweep.
- Not shipped, by decision: voice, notifications, Pulse and every local server, TELOS and life coaching, kitty tabs, Cloudflare sync, the Sonnet mode classifier and the three output modes, effort tiers, Forge and Cato (codex not installed), Research (no Perplexity key), every Gigs skill except the renamed MyTokens.
