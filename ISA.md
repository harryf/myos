---
project: myos
task: Build myos phases 1 to 5 (repo, launcher, hooks, doctrine, skills, memory migration) per the approved plan
slug: 20260927-220000_myos-build
effort: E4
phase: complete
progress: 186/187
iteration: 5
mode: algorithm
started: 2026-09-27T20:05:00+02:00
updated: 2026-12-22T16:15:00+01:00
resumed_at: 2026-12-22T15:08:52.761Z
resumed_from_phase: complete
---

# myos ISA

## Problem

Harry runs two forks of Daniel Miessler's PAI: the personal install at `~/.claude-personal` (PAI 5.0.0, Algorithm v6.3.0, symlinked from `~/.claude`) and the work port at `~/.pmai` (pmai 0.32.0, source repo `~/Code/gigs/pmai/pmai`). The upstream project has become LifeOS (v7.40.4) and moved on. Both installs carry a large amount he never uses: voice, notifications, Pulse dashboards, kitty tab plumbing, life coaching, TELOS. The parts he does use (hooks, skills, the Algorithm, the ISA, Interceptor, token reports, the no-em-dash gate, skill versioning, the install and release process) are spread across two trees with different names and paths. There is no single lean system he owns.

## Vision

Harry types `myos` in any project directory and gets Claude Code with exactly the intelligence he uses: the Algorithm and ISA for deep work, the hooks that gate quality and log tokens, the skills he actually invokes, his house style enforced, and nothing running in the background. Upgrading is `git pull` plus one install command that never touches his data. The first read of the plan should feel like an accurate mirror of how he really works, with the dead weight named and removed.

## Out of Scope

No voice services (ElevenLabs, voice curls, VoiceCompletion). No notifications (Pulse notify endpoint, push, Telegram, iMessage, Discord). No locally running web servers or daemons (Pulse, dashboards, Observability UI, Arbol, Hermes sidecar). No life coaching or TELOS goal tracking. No Gigs* skills except GigsTokens (renamed MyTokens). No kitty terminal tab management. This run produces the plan only; implementation waits for Harry's review.

## Principles

- Evidence over intent: what gets carried over is what the activity logs and ISAs show being used.
- Hooks are the enforcement layer; prose rules are the fallback, not the mechanism.
- Every component earns its place by removing a failure Harry has actually hit.
- Owned data (MEMORY, USER, settings) is never touched by an install or upgrade.
- One name space: `myos`, `~/.myos`, `MYOS_*`, no `PAI_` or `PMAI_` residue.

## Constraints

- bun and TypeScript only for tooling; Bash only for the launcher.
- Runs as a standalone Claude Code config dir via `CLAUDE_CONFIG_DIR=~/.myos`; bare `claude` stays untouched.
- Repo at `/Users/harry/Code/personal/myos`, private GitHub under Harry's account, commits to main.
- No em dashes anywhere in the repo, the plan, or the generated output.
- Existing pai and pmai installs are read, never modified, during this run.

## Goal

Run 1 (2026-09-27, ISC-1 to 40, done): a reviewable `PLAN.md` and `MIGRATION.md` exist in `/Users/harry/Code/personal/myos`, grounded in a usage audit of pai, an inventory of pmai and a survey of LifeOS.

Run 2 (2026-09-27 evening, ISC-41 to 160): `myos` is installed at `~/.myos` from the private repo `harryf/myos` with the launcher, about twenty tested hooks (Stop gates log only), the stripped LifeOS doctrine under the 6 KB budgets, the twenty core skills with MyTokens and Writing, Designer, Engineer and Max, and Harry's PROJECTS.md, WORK ISAs, KNOWLEDGE and token history migrated from pai without touching pai; `bun test`, the contraband, coverage and style gates and CI are green.

## Criteria

- [x] ISC-1: `/Users/harry/Code/personal/myos/PLAN.md` exists and is under 900 lines.
- [x] ISC-2: `/Users/harry/Code/personal/myos/MIGRATION.md` exists.
- [x] ISC-3: `/Users/harry/Code/personal/myos/ISA.md` exists with all twelve sections.
- [x] ISC-4: The plan states the pai usage evidence: date range, session count, top skills by invocation count from tool-activity.jsonl.
- [x] ISC-5: The plan states the mode classifier tallies (ALGORITHM / NATIVE / MINIMAL and tier counts).
- [x] ISC-6: The plan lists every pai hook registered in settings.json with a keep / adapt / drop verdict.
- [x] ISC-7: The plan lists every pmai hook with a keep / adapt / drop verdict.
- [x] ISC-8: The plan lists every LifeOS hook with a keep / adapt / drop verdict.
- [x] ISC-9: The plan names the LifeOS Algorithm version to adopt and what changed since v6.3.0.
- [x] ISC-10: The plan describes the pmai TokenLog hook and GigsTokens skill and the rename to MyTokens with the list of references to change.
- [x] ISC-11: The plan describes the pmai em dash mechanism precisely (which hook or tool, which event) and how myos adopts it.
- [x] ISC-12: The plan describes the pmai skill versioning mechanism and how myos adopts it.
- [x] ISC-13: The plan describes the pmai install / upgrade / release process and how myos adopts it.
- [x] ISC-14: The plan lists the skills to carry over with source (pai, pmai, LifeOS) and evidence of use.
- [x] ISC-15: The plan names every Gigs* skill as dropped except GigsTokens.
- [x] ISC-16: The plan has a section "Questions for Harry" with LifeOS features I could not judge.
- [x] ISC-17: The plan has numbered implementation phases each with a verification step.
- [x] ISC-18: The plan defines the `myos` launcher behaviour (CLAUDE_CONFIG_DIR, system prompt append, settings shield).
- [x] ISC-19: The plan defines the repo layout of `/Users/harry/Code/personal/myos` (payload, tools, docs, tests).
- [x] ISC-20: The plan defines the runtime layout of `~/.myos`.
- [x] ISC-21: The plan defines what is migrated from pai MEMORY (KNOWLEDGE, WORK ISAs, LEARNING) and how.
- [x] ISC-22: The plan defines how Harry's ~/bin scripts and crontab jobs that reference ~/.claude are handled.
- [x] ISC-23: The plan names the Claude Code features to lean on (agent teams, worktrees, background agents, effort, thinking, plugins) with a source in LifeOS or Claude Code docs.
- [x] ISC-24: The plan states the coexistence strategy with ~/.claude during migration (both usable, no shared writes).
- [x] ISC-25: The plan carries over Harry's own operational rules verbatim (bun, TypeScript, no em dashes, Interceptor verification, publish recipe; project-scoped rules excluded).
- [x] ISC-26: Anti: no file under `~/.claude-personal`, `~/.pmai` or the LifeOS clone is modified by this run (git status / mtime check).
- [x] ISC-27: Anti: no em dash character appears in PLAN.md, MIGRATION.md or ISA.md.
- [x] ISC-28: Anti: the plan proposes no voice, notification, Pulse, dashboard, Telegram, iMessage or kitty component as "keep".
- [x] ISC-29: Anti: the plan proposes no locally running server or daemon.
- [x] ISC-30: Anti: no implementation file (hook, skill, launcher) is created in myos by this run other than ISA.md, PLAN.md, MIGRATION.md, README.md and docs/research copies.
- [x] ISC-31: The plan lists pai hooks present in hooks/ but not registered in settings.json as dead code.
- [x] ISC-32: The plan states where the pmai source repo is (or that it is absent from this machine and the installed copy is the source).
- [x] ISC-33: The plan names the security hooks to keep and the known false positive to fix.
- [x] ISC-34: The plan states which agents (Forge, Cato, Anvil, researchers) are kept given codex is not installed.
- [x] ISC-35: The plan states the output-format modes decision (ALGORITHM / NATIVE / MINIMAL headers) as a question or a recommendation.
- [x] ISC-36: README.md in myos points at PLAN.md, MIGRATION.md and ISA.md.
- [x] ISC-37: The three source reports (pai, pmai, LifeOS) are saved under `myos/docs/research/` for traceability.
- [x] ISC-38: Advisor called once on the plan before it is declared ready.
- [x] ISC-39: The plan includes a size budget (target hook count, skill count, lines of CLAUDE.md) versus pai today.
- [x] ISC-40: The plan has a rollback statement (myos can be deleted without affecting ~/.claude).

### Run 2: build (phases 1 to 5)

Phase 1, repo and launcher:

- [x] ISC-41: `/Users/harry/Code/personal/myos` is a git repository on branch `main`.
- [x] ISC-42: `origin` is `git@github.com:harryf/myos.git` and `gh repo view harryf/myos --json visibility` reports PRIVATE.
- [x] ISC-43: `VERSION` contains `0.1.0` and `install.sh` copies it to `~/.myos/MYOS/VERSION`.
- [x] ISC-44: `bin/myos` is executable and `myos --version` prints `myos v0.1.0` after install.
- [x] ISC-45: `bin/myos` exports `CLAUDE_CONFIG_DIR` to `MYOS_HOME` and passes `--append-system-prompt-file` with the myos system prompt.
- [x] ISC-46: `bin/myos` applies `--setting-sources user` when cwd is `$HOME` with `~/.claude/settings.json` present or under `~/.claude*`, and honours `MYOS_SETTING_SOURCES`.
- [x] ISC-47: `./install.sh --dry-run` on a machine without `~/.myos` plans a fresh install and creates no `~/.myos`.
- [x] ISC-48: `./install.sh` creates `~/.myos` with `.install-manifest.json` holding a sha256 for every payload file.
- [x] ISC-49: `install.sh` links `~/.local/bin/myos` to `~/.myos/bin/myos`.
- [x] ISC-50: A second `./install.sh` run reports no changed release files and leaves `settings.json` byte identical.
- [x] ISC-51: `install.sh --from-pai` exists and runs the memory migration once.
- [x] ISC-52: `rg -i 'pmai'` over `payload/`, `Tools/`, `install.sh`, `bin/` and `test/` returns nothing.
- [x] ISC-53: `Tools/ContrabandCheck.ts` denies `localhost:31337`, `voice_enabled`, `ntfy`, `display notification`, `elevenlabs`, `Bun.serve(`, `.listen(` and `launchctl load` in shipped code and passes on the payload with zero hits.
- [x] ISC-54: `.github/workflows/ci.yml` runs the contraband gate, TestCoverageCheck, `bun test`, StyleCheck in three profiles, the U+2014 grep over the repo, shell syntax, the install smoke test and the hook import sweep.
- [x] ISC-55: `.github/workflows/release.yml` refuses a tag that differs from `VERSION`.
- [x] ISC-56: `Tools/Release.ts` and both workflows reference `harryf/myos`, never a pmai remote.
- [x] ISC-57: `bun test` passes with zero failures.
- [x] ISC-58: `bun Tools/TestCoverageCheck.ts` exits 0 (every shipped tool and hook has a corpus row).
- [x] ISC-59: `.gitignore` excludes `node_modules`, `.test-tmp`, `settings.json`, `.env`, `bun.lock` and runtime memory dirs.
- [x] ISC-60: Anti: no file under `~/.claude-personal` (excluding MEMORY/OBSERVABILITY, projects and logs), `~/.pmai` or `~/Code/gigs/pmai/pmai` is modified by this run (`find -newermt` against the run start).
- [x] ISC-61: Anti: no U+2014 character in any tracked file of the repo.
- [x] ISC-62: Anti: `~/.claude` still resolves to `~/.claude-personal`.
- [x] ISC-63: A pre commit hook under `.githooks/` (activated by `core.hooksPath`) rejects a commit that adds a U+2014, shown with a scratch file.

Phase 2, hooks:

- [x] ISC-64: `payload/hooks/` holds exactly the target set: AgentInvocation, CheckpointPerISC, ContextReduction, DriftReminder, EventLogger, FormatGate, HookHealer, ISACloseGate, ISAFoldGate, ISAGate, ISAStaleWriteGuard, ISASync, LastResponseCache, LoadContext, LoopDetector, ModelRungGuard, PreToolGuard, PromptProcessing, PublicPushGate, Safety, SessionCleanup, StopGates, TaskGovernance, TimeContext, TokenLog, TrialClock, VerificationGate, plus `lib/`.
- [x] ISC-65: `settings.template.json` contains no hook of `type: http`.
- [x] ISC-66: Every hook registered in the template exists on disk and every `*.hook.ts` or `.sh` on disk is registered (HookContract test).
- [x] ISC-67: TimeContext prints the live Europe/Zurich wall clock on UserPromptSubmit (synthetic stdin test).
- [x] ISC-68: DriftReminder prints the format contract with an em dash cap of zero and the count of violations in the previous response (test).
- [x] ISC-69: FormatGate on Stop appends a row to `MEMORY/OBSERVABILITY/format-gate.jsonl` and exits 0 even when the response violates the contract (log only).
- [x] ISC-70: VerificationGate blocks a "deployed" claim when the replayed transcript has no probe (test fixture).
- [x] ISC-71: VerificationGate accepts a Claude-in-Chrome screenshot call (`mcp__claude-in-chrome__computer`) as evidence for a UI claim (test fixture).
- [x] ISC-72: VerificationGate accepts an Interceptor screenshot as evidence (test fixture).
- [x] ISC-73: StopGates runs FormatGate, VerificationGate, ISACloseGate, ISAGate and ISAFoldGate in that order and exits 0 with no output when `MYOS_GATES=off`.
- [x] ISC-74: ISAGate, ISACloseGate and ISAFoldGate default to log only (`gates.blocking = false` in `MYOS_CONFIG.toml`) and write to `MEMORY/OBSERVABILITY/isa-gates.jsonl`; setting blocking true makes them block (test both).
- [x] ISC-75: The three ISA gates skip any ISA whose frontmatter has an `effort:` key (twelve section format) (test).
- [x] ISC-76: ISAFoldGate's prod mutation shapes cover `~/bin/publish`, `git push`, `launchctl`, `crontab`, a curl to `getgrist.com` with POST, PUT, PATCH or DELETE, and a script run with `--apply` (test).
- [x] ISC-77: ISAStaleWriteGuard blocks a whole file Write over an ISA changed since the session last read it, and passes under `MYOS_GATES=off` (test).
- [x] ISC-78: PublicPushGate scans before a push to a public GitHub remote (stub `gh` says public) and fails open when `gh` is absent (test).
- [x] ISC-79: ModelRungGuard reads the pinned model from settings and only reports, never switches (test).
- [x] ISC-80: LoopDetector flags a repeated failing call (pmai test passes).
- [x] ISC-81: HookHealer only changes file modes under `hooks/`; a test asserts file content is byte identical after a run.
- [x] ISC-82: EventLogger appends to `tool-activity.jsonl` and rotates the file at 20 MB (test with a pre grown file).
- [x] ISC-83: Safety on PermissionRequest allows a read only Bash shape, stays neutral on `rm -rf`, and spawns no process (test).
- [x] ISC-84: Safety on PostToolUse WebFetch wraps the result with the external content marker (test).
- [x] ISC-85: PromptProcessing writes a deterministic session name (first prompt, 48 chars) to `session-names.json` and never spawns `claude` (test with sparse PATH).
- [x] ISC-86: TokenLog.hook.ts imports `skills/MyTokens/Tools/TokenLog.ts` and folds a fixture transcript into `MEMORY/OBSERVABILITY/TOKENS/sessions.json` (test).
- [x] ISC-87: SessionCleanup marks the work.json row complete (pmai test passes).
- [x] ISC-88: ISASync writes frontmatter of `<project>/ISA.md` and of `MEMORY/WORK/*/ISA.md` to work.json (test covers both homes).
- [x] ISC-89: CheckpointPerISC commits an opted in scratch repo on an ISC transition (pmai test passes).
- [x] ISC-90: AgentInvocation logs subagent start and end (pmai test passes).
- [x] ISC-91: TaskGovernance and LoadContext pmai tests pass.
- [x] ISC-92: TrialClock on SessionStart prints the trial day, and "gate arming review due" or "doctrine review due" once the dates in `MYOS/USER/CONFIG/trial.json` pass; silent after both reviews are marked done (test).
- [x] ISC-93: `MYOS/TOOLS/GateReview.ts report` summarises format-gate, verification-gate and isa-gates logs (rows per gate and reason) and prints an arming recommendation (test fixture).
- [x] ISC-94: Every hook registration carries a `timeout`; EventLogger, TokenLog, PromptProcessing and ModelRungGuard are `async`.
- [x] ISC-95: `payload/hooks/README.md` lists every hook with event, purpose, kill switch and log file.
- [x] ISC-96: Anti: `rg -n 'claude -p|spawn\("claude"|Inference\.ts' payload/hooks` returns nothing (no hook calls a model).
- [x] ISC-97: Anti: `rg -in '31337|ntfy|osascript|elevenlabs|kitty|voice' payload/hooks` returns nothing.
- [x] ISC-98: A twelve section ISA fixture edited in a replayed session passes all Stop gates with exit 0 and no block.
- [x] ISC-99: `bun build --target=bun` succeeds for every hook file (import sweep).

Phase 3, doctrine:

- [x] ISC-100: `payload/MYOS/MYOS_SYSTEM_PROMPT.md` is under 6,000 bytes and contains no `{{` placeholder.
- [x] ISC-101: The system prompt defines the single output format: banner, answer first, `🔧 CHANGE` and `✅ VERIFY` only when something mutated, `🗣️ myos:` closer, and the no em dash rule.
- [x] ISC-102: The system prompt contains "confidence requires source", reproduce before fixing, the Algorithm entry rule (read `ALGORITHM/LATEST` first) and the no voice, no notification, no server constraint.
- [x] ISC-103: `payload/CLAUDE.md` is under 6,000 bytes and carries the "How myos writes" block, bun and bunx always, TypeScript always, plan means stop, build over ask, real browser verification with Claude-in-Chrome named as the fallback, the publish recipe and a Grist conventions routing row.
- [x] ISC-104: `payload/CLAUDE.md` `@` imports only `MYOS/USER/PROJECTS.md` and routes everything else through a table of on demand paths that all exist in the payload or USER scaffold.
- [x] ISC-105: `payload/MYOS/ALGORITHM/LATEST` is `1.0.0` and `v1.0.0.md` names its provenance (LifeOS v8.20.2).
- [x] ISC-106: `v1.0.0.md` keeps the 16 claims and contains none of: Pulse, cmux, Kitty, Bunker, `lifeos-ascent-delta`, 31337, voice.
- [x] ISC-107: `payload/MYOS/RULES/Verification.md`, `SelfHealing.md` and `Prompting.md` exist; SelfHealing has no autonomic loop or Pulse text.
- [x] ISC-108: `bun payload/MYOS/TOOLS/BudgetCheck.ts` exits 0 with ceilings CLAUDE.md 6,000 and system prompt 6,000.
- [x] ISC-109: `StyleCheck.ts --profile prose` exits 0 over CLAUDE.md, the system prompt, ALGORITHM and RULES.
- [x] ISC-110: `payload/MYOS/DOCUMENTATION/IsaFormat.md` is the v2.21 shape (Not yet specified, `(after:)` edges, verifier classes) and states that pre 2026-09-28 twelve section ISAs stay readable and exempt from the gates.
- [DEFERRED-VERIFY] ISC-111: `myos -p 'reply with the word ready' --output-format text` run in `~/Code/personal/myos` returns a reply in the myos format (banner and closer present).

Phase 4, skills and agents:

- [x] ISC-112: `payload/skills/` holds exactly: ISA, Interceptor, FirstPrinciples, BeCreative, SystemsThinking, IterativeDepth, Science, ContextSearch, RootCauseAnalysis, BitterPillEngineering, Writing, MyTokens, Council, RedTeam, CreateSkill, CreateCLI, Trim, Remotion, Fabric, Scheduler.
- [x] ISC-113: Every SKILL.md has frontmatter `name`, `description` under 1,024 characters and a semver `version`.
- [x] ISC-114: `rg -l 'Voice Notification|localhost:31337|voice_enabled' payload/skills` returns nothing.
- [x] ISC-115: `rg -il 'gigs' payload/skills payload/hooks` returns nothing.
- [x] ISC-116: `rg -l '\.pmai|PMAI|pmai' payload/skills payload/agents payload/commands` returns nothing.
- [x] ISC-117: Interceptor SKILL.md points at the `interceptor` binary in `~/bin` and has a section for the disconnected extension naming Claude-in-Chrome as the fallback.
- [x] ISC-118: `bun payload/skills/MyTokens/Tools/TokenLog.ts report --days 7` prints a report against a fixture store (test).
- [x] ISC-119: MyTokens env overrides are `MYOS_TOKENLOG_*` and the release probe exclusion is `myos-release-probe`.
- [x] ISC-120: `StyleCheck.ts --profile dashes payload/skills` exits 0.
- [x] ISC-121: `bun Tools/SkillVersionBump.ts --dry-run` lists every skill with a version and exits 0.
- [x] ISC-122: `payload/agents/` holds Designer.md, Engineer.md and Max.md only; Max.md has no ElevenLabs or voice block.
- [x] ISC-123: `payload/skills/Scheduler/Tools/Scheduler.ts` manages launchd jobs of kind `command` and `prompt` (headless `myos -p`) with `add`, `list`, `remove`, `run` and no notification code (test writes a plist into the sandbox).
- [x] ISC-124: Fabric skill ships its patterns and SKILL.md states that no `fabric` binary is required.
- [x] ISC-125: ISA skill has Scaffold, Interview, Grill, CheckCompleteness, Reconcile, Seed and Append workflows and a v2.21 template.
- [x] ISC-126: `payload/commands/` holds `cs.md` and `myos.md`.
- [x] ISC-127: Anti: `payload/skills` has no Research, Art, Evals, Gigs*, Delegation, LocalModel, Telos, Interview or Daemon directory.
- [x] ISC-128: The skill tests for Writing, Interceptor, MyTokens, Remotion, Scheduler and ContextSearch pass.

Phase 5, memory and settings:

- [x] ISC-129: `bun payload/MYOS/TOOLS/MigrateMemory.ts --from-pai --dry-run` lists the WORK dirs, KNOWLEDGE notes, work.json, session-names.json and PROJECTS.md it would copy, with counts.
- [x] ISC-130: After `--from-pai`, `ls ~/.myos/MYOS/MEMORY/WORK | wc -l` equals the pai WORK dir count.
- [x] ISC-131: `~/.myos/MYOS/MEMORY/KNOWLEDGE` holds the pai notes (same file count).
- [x] ISC-132: `~/.myos/MYOS/USER/PROJECTS.md` is under 6,000 bytes and `~/.myos/MYOS/USER/PROJECTS/*.md` together contain every project bullet of the pai file (heading count equal).
- [x] ISC-133: `MYOS/TOOLS/SplitProjects.ts` is deterministic and idempotent: a second run changes no file.
- [x] ISC-134: `MYOS/MEMORY/STATE/work.json` and `session-names.json` are copied.
- [x] ISC-135: MyTokens `report --days 30` in the install shows the pai sessions after the one time sync from `~/.claude-personal/projects`.
- [x] ISC-136: `bun payload/skills/ContextSearch/Tools/*.ts sarah` (or the `/cs` path) finds the flat finder sessions in the install.
- [x] ISC-137: `postCompactRestore.fullFiles` contains `MYOS/USER/PROJECTS.md`.
- [x] ISC-138: `autoMemoryEnabled` is `false` in the template.
- [x] ISC-139: Anti: the migration writes nothing under `~/.claude-personal` (find -newer against a marker, MEMORY/OBSERVABILITY and projects excluded).
- [x] ISC-140: The migration prints a path audit count of `.claude-personal` and `/Users/harry/.claude` occurrences in the migrated files (expected 0).
- [x] ISC-141: `settings.template.json` pins `model` to `fable[1m]`.
- [x] ISC-142: The template `env` has `MYOS_DIR`, `MYOS_CONFIG_DIR`, `BASH_DEFAULT_TIMEOUT_MS`, `API_TIMEOUT_MS`, `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS`, `CLAUDE_CODE_FORK_SUBAGENT`, `CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS`, `CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH`.
- [x] ISC-143: `permissions.defaultMode` is `auto`; deny carries the destructive list with `~/.myos` and `~/.claude*`; ask carries `git push`, `rm`, `sudo`, `launchctl`, `crontab` and `.env` reads; `autoMode` prose names `~/Code`, `~/Documents/Comedy` and `~/.myos`.
- [x] ISC-144: `enabledPlugins` lists code-review, pr-review-toolkit, typescript-lsp and swift-lsp from `claude-plugins-official`.
- [x] ISC-145: `statusLine` runs `bun MYOS/statusline.ts` and the statusline test passes with `myos v0.1.0` and `ctx 34%`.
- [x] ISC-146: `MergeSettings.ts --upgrade` keeps a user added rule and env value (pmai test passes).
- [x] ISC-147: Anti: the template has none of `voiceEnabled`, `notifications`, `observability`, `allowedHttpHookUrls`, `daidentity`, `spinnerVerbs`, `counts`.
- [x] ISC-148: `Tools/Doctor.ts` probes bun, rg, git, jq, gh, claude, rtk, interceptor, ffmpeg and whisper and lists misses without failing.
- [x] ISC-149: `payload/MYOS/TOOLS/Inference.ts` keeps `--level`, the tier aliases and the API key scrub; `rg -i 'codex|perplexity|CROSS_VENDOR' payload/MYOS/TOOLS` returns nothing.
- [x] ISC-150: Anti: `launchctl list | rg -i myos` is empty after install (nothing runs in the background).
- [x] ISC-151: Anti: `~/.myos` has no Pulse, PAI-Install, Banners or Observability UI directory.

Process and documentation:

- [x] ISC-152: Harry's section 8 answers are recorded as a Decisions entry (phase 0).
- [x] ISC-153: Advisor called before the build starts (approach) and once before `phase: complete` (gaps).
- [x] ISC-154: An Engineer agent reviews the hook port and its findings are dispositioned in Decisions.
- [x] ISC-155: `CHANGELOG.md` has a `## 0.1.0` entry and `bun Tools/Release.ts --dry-run` (or ReleaseCheck) passes.
- [x] ISC-156: `README.md`, `MIGRATION.md` and `DEVELOPMENT.md` describe the built state (install, upgrade, kill switches, how to add a hook, release steps).
- [x] ISC-157: The first commits are on `main` and pushed; `gh run list` shows the CI run and its status is recorded.
- [x] ISC-158: `payload/MYOS/USER/` ships scaffold only: `CONFIG/MYOS_CONFIG.toml.example`, `CONFIG/trial.json.example`, `PROJECTS.md` template; the installer never overwrites files under `~/.myos/MYOS/USER` or `MYOS/MEMORY`.
- [x] ISC-159: `~/.myos/MYOS/USER/CONFIG/MYOS_CONFIG.toml` exists after install with `[principal]` name Harry, timezone Europe/Zurich and `[gates] blocking = false`.
- [x] ISC-160: `~/.myos/MYOS/USER/CONFIG/trial.json` exists with `started`, `gate_review_due` (14 days), `doctrine_review_due` (30 days) and both `done` flags false.

Run 3 (2026-09-28, pai retirement, Harry: "we can tar and delete pai"):

- [x] ISC-161: Every pai WORK dir, KNOWLEDGE file and PROJECTS bullet has a counterpart in `~/.myos` (counts equal, `diff -rq` over WORK shows no differing file).
- [x] ISC-162: `~/Archive/claude-personal-2026-09-28.tgz` exists and lists the WORK ISAs, PROJECTS.md, the session transcripts and the LEARNING/FAILURES summaries.
- [x] ISC-163: The tar entry count matches the file count on disk within the files written during the run itself, and a sha256 of the archive is recorded.
- [x] ISC-164: Anti: `~/.claude-personal` is not deleted from inside this session (the session runs from it); the delete is handed to Harry as two exact commands with the consequences named.
- [x] ISC-165: Anti: `~/.myos`, `~/.pmai` and the myos repo are untouched by this run.

Run 4 (2026-12-22, LifeOS 10.0.311.1 cherry picks; Harry: "Ok great. Agreed with your approach. Let's do it!"; the review is kept local, out of this public repo). Probe for each is the named test file under `bun test` unless stated.

Security:

- [x] ISC-166: `settings.template.json` registers no `PermissionRequest` hook, and an upgrade drops the stale registration from an existing `settings.json` (MergeSettings test on a fixture).
- [x] ISC-167: `Inference.ts` sets `CLAUDE_CODE_DISABLE_FILE_MENTIONS=1` in every child env and passes no `--allowedTools Read` (test reads the spawn arguments through a fake `claude` on PATH).
- [x] ISC-168: EventLogger writes no secret shaped value: a GitHub, Anthropic, AWS, Slack and Bearer specimen on stdin each come out masked, and its log files are created 0600.
- [x] ISC-169: The template allow list holds none of `sed`, `awk`, `find`, `tee`, `cp`, `mv`, `ln`, `chmod`, `env:*`; an upgrade removes exactly those retired rules from an existing `settings.json` and nothing the user added.
- [x] ISC-170: A shell read of a `.env` file is not pre approved: the template carries a rule for it that `PermissionRulesCheck.ts` accepts.
- [x] ISC-171: PublicPushGate asks GitHub for visibility on every push (no 24 hour cache for a "private" answer), scans the ref being pushed, and its AWS and GitHub token shapes have boundaries and cover `gho_`, `ghs_`, `ghu_`.
- [x] ISC-172: SessionCleanup leaves `phase` alone on an ISA with open claims.
- [x] ISC-173: MergeSettings refuses an overlay that would drop a shipped `deny` rule unless a flag says so.

myos faults:

- [x] ISC-174: An ISA written through Bash (heredoc, `sed -i`, a script) reaches `work.json`: ISASync sees it on PostToolUse Bash.
- [x] ISC-175: The statusline shows the five hour and seven day rate limits when stdin carries `rate_limits`, and nothing when it does not.
- [x] ISC-176: LoopDetector, ISASync and ISAStaleWriteGuard ignore tool calls whose stdin carries an `agent_id`.
- [x] ISC-177: A SubagentStart hook hands every subagent a digest under 2,000 characters with the house rules (no em dash, bun and TypeScript, no session links, sandbox, raw data back).

Doctrine:

- [x] ISC-178: `RULES/Verification.md` holds the rules step is not outcome, media from a frame, contract probe, gate fidelity; the Algorithm is v1.1.0 with fresh diagnosis after two failed fixes, ETA and slice, delta look, blocked never pauses unblocked, consumers are an API; the system prompt states the first line status and the narrowed ask rule. `BudgetCheck.ts` and StyleCheck exit 0.
- [x] ISC-179: `RULES/Prompting.md` says a stated preference is never cut by Trim or an audit.

Lifted tools (each with a test and a corpus row, provenance line naming the LifeOS file and MIT licence):

- [x] ISC-180: `Deadline.ts`, `RmPreview.ts`, `CommitOwn.ts`, `GitHarden.ts` in `MYOS/TOOLS`.
- [x] ISC-181: `Viewport.ts` (with its helpers) in the Interceptor skill, `FilmStats.ts` in the Remotion skill, `Coverage.ts` in the Trim skill.
- [x] ISC-182: `Sessions.ts restore` lists sessions of the last 24 hours whose last turn never closed and prints one `myos --resume <id>` line per session with its cwd.

Whole run:

- [x] ISC-183: `bun test`, `TestCoverageCheck`, `ContrabandCheck`, `PermissionRulesCheck`, `BudgetCheck` all pass on the final tree.
- [x] ISC-184: A Max second look read the security diff and each finding is adopted, rebutted or deferred in Decisions.
- [x] ISC-185: Anti: no test or build step wrote into the real `~/.myos`; the install happens once, at the end, on Harry's word.
- [x] ISC-186: Anti: no voice, notification, server, daemon, other vendor or coaching code came in (`ContrabandCheck.ts`).
- [x] ISC-187: Anti: nothing is pushed or released without Harry's word.

## Test Strategy

| isc | type | check | threshold | tool |
|---|---|---|---|---|
| ISC-1..3, 36 | file | exists, line count | present | Bash test -f, wc -l |
| ISC-4..25, 31..35, 39, 40 | content | section or phrase present | present | rg |
| ISC-26 | anti | mtimes and git status unchanged | zero changes by this run | Bash find -newermt, git status |
| ISC-27 | anti | em dash search | zero matches | rg (U+2014) |
| ISC-28..30 | anti | keep table and file list | zero violations | rg, find |
| ISC-37 | file | three reports present | 3 files | ls |
| ISC-38 | process | advisor output recorded | 1 call | Inference.ts advisor |
| ISC-41..51, 130..136, 141..151, 159, 160 | install | file, link, count, JSON value | as stated | Bash test, ls, jq, rg |
| ISC-52, 61, 96, 97, 114..116, 127, 149 | anti | text search over the tree | zero hits | rg |
| ISC-53..58, 99, 108, 109, 120, 121 | gate | tool exit code | 0 | bun Tools/*, bun test |
| ISC-60, 62, 139 | anti | mtimes and symlink | unchanged | find -newermt, readlink |
| ISC-63 | gate | pre commit refuses a scratch em dash | exit 1 | git commit |
| ISC-64..95, 98, 118, 123, 128, 146 | hook, skill | synthetic stdin subprocess via test harness | pass | bun test |
| ISC-100..107, 110 | doctrine | byte size, phrase present or absent | as stated | wc -c, rg |
| ISC-111 | live | headless myos session reply shape | banner and closer | myos -p |
| ISC-152..158 | process | file content, gh output | present | rg, gh run list |

## Features

| name | description | satisfies | depends_on | parallelizable |
|---|---|---|---|---|
| usage-audit | Count tool, skill, agent use from pai logs | ISC-4, ISC-5 | | true |
| pai-report | Deep dive of ~/.claude-personal | ISC-6, ISC-21, ISC-22, ISC-31, ISC-33 | | true |
| pmai-report | Deep dive of ~/.pmai and the pmai repo | ISC-7, ISC-10..13, ISC-15, ISC-32 | | true |
| lifeos-report | Survey of LifeOS clone | ISC-8, ISC-9, ISC-16, ISC-23 | | true |
| claude-code-reference | Docs pointers for harness features | ISC-23 | | true |
| plan | Write PLAN.md | ISC-1, ISC-4..20, ISC-23..25, ISC-28..29, ISC-33..35, ISC-39, ISC-40 | reports | false |
| migration-guide | Write MIGRATION.md | ISC-2, ISC-21, ISC-22, ISC-24 | reports | false |
| readme-and-research | README and docs/research copies | ISC-36, ISC-37 | reports | true |
| review | Advisor, anti checks | ISC-26, ISC-27, ISC-30, ISC-38 | plan | false |
| skeleton | Copy and rename the pmai repo skeleton, git init, pre commit em dash hook, ContrabandCheck list, CI | ISC-41, 43..47, 52..59, 61, 63 | | false |
| hooks | Port pmai core hooks and the LifeOS teeth with tests, settings template, TrialClock, GateReview | ISC-64..99, 141..147 | skeleton | true (agent A) |
| doctrine | System prompt, CLAUDE.md, Algorithm v1.0.0, RULES, IsaFormat v2.21, budgets | ISC-100..110 | skeleton | true (agent B) |
| skills | Core skills, MyTokens rename, Scheduler port, Writing, agents, commands, skill tests | ISC-112..128 | skeleton | true (agent C) |
| tools-and-memory | MYOS/TOOLS, install.sh adaptation with --from-pai, MigrateMemory, SplitProjects, Doctor, Inference, USER scaffold | ISC-48..51, 129..140, 148, 149, 158..160 | skeleton | true (agent D) |
| integrate | corpus merge, bun test, gates, install, live probes, repo creation, push, docs | ISC-42, 57, 58, 60, 62, 111, 150..157 | hooks, doctrine, skills, tools-and-memory | false |

## Decisions

- 2026-09-27 20:05: Voice curls skipped for this run. Harry stated he wants no voice; the Algorithm's voice steps are treated as inapplicable and this is the first decision the new system inherits. Confirmed moot at 20:20: Pulse is not listening on 31337, so every curl would have failed.
- 2026-09-27 20:05: ISA lives in the myos repo as a project ISA (persistent identity), not under MEMORY/WORK.
- 2026-09-27 20:05: E4 ISC soft floor (128) not met by design: the deliverable is one plan document; granularity produced 40 probes. Delegation floor met with four background agents (pai audit, pmai audit, LifeOS survey, Claude Code docs).
- 2026-09-27 20:05: pmai source repo not found on the first search (~/Code depth 4 for payload/ or PMAI/). CORRECTED 20:58 by the pmai audit agent: the repo is at `~/Code/gigs/pmai/pmai` (git, 51 tags, HEAD 8aa7416 "release: v0.32.0"), with `payload/`, `Tools/Release.ts`, `install.sh`, `test/`. The `fd` search missed it because the payload sits five levels deep. The repo, not the installed copy, is the source for myos.
- 2026-09-27 20:06: SecurityPipeline blocked a plain heredoc write ("Piping output to shell interpreter"); ISA written with the Write tool. The pai audit agent hit the same class twice more ("Disk overwrite with zeros" on a heredoc that documented the pattern; "| Bash" table cells read as a pipe into bash). Evidence for the plan's decision to replace the regex pipeline with native deny rules plus Safety.hook.ts.
- 2026-09-27 21:00: Foundation choice: pmai repo skeleton, not the LifeOS installer. Reason: pmai's install, upgrade, release and test machinery is proven on this machine (48 releases, about 1,000 tests) and built for one user; LifeOS's installer targets strangers on four harnesses and ships zero tests.
- 2026-09-27 21:00: Doctrine choice: LifeOS Algorithm v8.20.2 stripped, not pai v6.3.0. Reason: upstream retired tiers, modes, the classifier and phase choreography after a 1,117-run audit; the classifier alone cost a Sonnet call on 1,004 prompts here with 85 percent landing on ALGORITHM. Output format left as question 1 with a recommendation.
- 2026-09-27 21:05: The Claude Code docs agent's reference is kept with a caveat: two details (statusLine type, `[1m]` suffix) disagree with the live install; noted at the top of the saved file.
- 2026-09-27 21:40: Advisor review folded in (see ISC-38 verification). Ten of the twenty questions became defaults the implementation takes unless Harry objects; two questions added (PROJECTS.md split, auto mode posture). Next step is Harry's review; no implementation starts before phase 0 is answered.
- 2026-09-27 22:05: Phase 0 closed. Harry's answers in PLAN.md section 8 (his numbering shifted while editing; mapped by content): one output format, yes; model pin fable, yes, and offload work to other models when it makes sense (keep `Agent(model=...)` downshift and Inference tiers); browser evidence, both; memory model (b) plus a working pai migration path; private only; ISA gates log only with a mechanism that performs the check later; ISAFoldGate shapes: publish, git push, launchctl, crontab, Grist curls, `--apply`; Max only; no Evals but a scheduled review; rtk kept; session naming: the default (deterministic); pmai statusline, nothing more; observability rotated; optional skills: Remotion and Fabric, no Research (no Perplexity key); ISA v2.21 for new ISAs; myos stays a separate command (claude-switch becomes redundant, untouched by this run); pai residue may be deleted once the main memories are out (a separate, explicit step after phase 5 verification); create the private repo, yes; launchd Scheduler for jobs that fire myos, crontab for plain scripts; auto memory off (LifeOS choice); PROJECTS.md split; auto mode plus Safety confirmed.
- 2026-09-27 22:05: Run 2 extends this project ISA (ISC-41 onward) instead of opening a task ISA: the repo is the persistent thing. The ISA skill was loaded earlier this session; its rules are applied directly without re-invoking the workflow (no second notification).
- 2026-09-27 22:05: Tier E4 by conversation-context override (classifier said E3 on "let's go"). Forge and Cato skipped: codex is not installed (known since 2026-09-13). Voice curls skipped: Pulse is not running and Harry wants none.
- 2026-09-27 22:05: Reviews Harry asked to be "performed later" (gate arming after two weeks, doctrine and Evals review after a month) are implemented as a deterministic SessionStart hook (TrialClock) reading `MYOS/USER/CONFIG/trial.json`, plus `GateReview.ts` for the numbers. No launchd job and no model call: a reminder that fires at the next session is enough and costs nothing.
- 2026-09-27 22:40: refined: after the SystemsThinking pass on the Stop hooks (all hooks of one event run in parallel; only StopGates orders anything; the first block wins and the recovery turn is never gated), ISC-73's order becomes FormatGate, VerificationGate, ISACloseGate, ISAFoldGate, ISAGate (evidence gaps outrank ISA bookkeeping; ISAGate's condition is disjoint from the other two). ISC-64 drops PreToolGuard: its only remaining job in pmai was the egress branch; PublicPushGate and ISAStaleWriteGuard register directly. Further design rules handed to the hooks builder: parse the transcript once per Stop into a shared context; FormatGate grades the stdin message, not the transcript tail; LastResponseCache stores the full response (the 2000 char cap broke DriftReminder's closer check on long replies); ISACloseGate derives staleness from the transcript since AlgorithmNudge is not ported; log only gates compute the full verdict and log `would-block` with the reason, write no latch, and log `recovery-fixed` or `recovery-still-failing` on the recovery turn; `MYOS_GATES=off` means dead (no rows, no state), applies to the four gates and ISAStaleWriteGuard, and never to LastResponseCache, DriftReminder, EventLogger or Safety; PublicPushGate has its own `MYOS_PUSHGATE=off`.
- 2026-09-27 22:30: Advisor (approach call) returned eight points; all adopted: green baseline before forking (done: 579 pass, 47 fail, every failure explained: the em dash strip broke StyleCheck's own detection, since restored with `backslash-u2014` escapes; renamed MyTokens and Scheduler test paths; CLAUDE.md not yet written; pmai memory hooks that are being deleted); frozen ISA schema and golden fixtures written before the fork; corpus split into four owner modules; shared gate helpers in `hooks/lib/gates.ts` before the fork; path ownership per builder with GateReview assigned to the hooks builder; no git for builders and sandboxed tests only; byte budget tests for the doctrine; the memory wording ("KNOWLEDGE loads on demand through ContextSearch and the routing table, auto memory off") given to two builders verbatim; launchd label prefix `com.myos.`; migrated history keeps old names (a GigsTokens mention inside an old ISA is history, not a live reference).
- 2026-09-27 22:50: The tools builder ran `Doctor.ts --help` without a sandbox and it wrote four state files into the real `~/.myos/MYOS/MEMORY/STATE/` (capabilities.json, capabilities-statusline.txt, .capabilities-salt, doctor-heartbeat.json; nothing else, nothing under pai or pmai). Not deleted by this run: the installer instead learns to treat a target that holds only user owned trees (MYOS/MEMORY, MYOS/USER) and no marker as a fresh install, which is the right behaviour anyway, and Doctor stops writing on read only commands. Harry is told in the summary.
- 2026-09-27 22:50: GitHub repo `harryf/myos` created private (Harry's answer to question 18); `origin` set; nothing pushed yet.
- 2026-09-27 23:00: BitterPillEngineering quick check over the two always loaded files: two defaults cut from the system prompt (report outcomes as they are; never change working features unasked, both harness defaults), five duplicates merged (subprocess claude, plan means stop, build over ask, reproduce first, browser verification each stated once, the constitutional copy wins because it survives compaction; em dash rule once in CLAUDE.md), one missing rule added that no hook can enforce (read `MYOS/USER/PROJECTS/<slug>.md` before touching a project that has one). Sizes after: CLAUDE.md 3,154 bytes, system prompt 4,124; doctrine tests 19 pass; StyleCheck prose exit 0.
- 2026-09-28 00:05: Builders' decisions confirmed: VerificationGate ships armed for T1 to T3 (the plan's one live tooth) while `[gates] blocking` governs only the ISA gates; TF (completion over a failed final command) logs only; ISAStaleWriteGuard also listens on PostToolUse Read to learn what the session saw; EventLogger also logs ConfigChange; `Bash(~/bin/publish:*)` sits in ask; Gmail connector rules are globbed by verb (read shapes allow, write shapes ask); ISAGate's hard checks at `phase: complete` are no Goal, no claims, no anti claim, open claims, a progress that does not match, entries left under Not yet specified; DriftReminder has no line cap; TaskGovernance keeps its counter (moved under MEMORY/STATE in the review fixes). Skills: MyTokens and Scheduler restart at 1.0.0; Scheduler prompt jobs run `myos -p` in plan mode with Edit, Write and NotebookEdit disallowed; Interceptor kept at pmai 4.4.0 (newer than LifeOS); Remotion's Render.ts and Theme.ts dropped; the two "shipped tree" StyleCheck tests scope to the skills builder's own surfaces (CI covers the rest); `grill-me.md` added from LifeOS. Tools: MultiEdit deliberately absent from KNOWN_TOOL_NAMES (the harness rejects it in permission rules); DependencyAudit kept, now derived from the payload on disk; `[learning]` removed from the config.
- 2026-09-28 00:10: Closing advisor call, eight points. 1 personal data in the push: checked, `git ls-files` holds no MEMORY, USER/PROJECTS, sessions or token data (only the MyTokens skill sources); .gitignore covers the user owned files. 2 hooks never fired in a real session: true until Harry logs in; the hooks were run live against the install with synthetic stdin instead (TimeContext, DriftReminder, TrialClock, GateReview, StopGates off) and the scripted per gate checks are the first task of the trial (MIGRATION.md section 6). 3 Stop dispatcher wedging: StopGates handles `stop_hook_active` (never blocks on recovery); VerificationGate stays armed as planned, `MYOS_GATES=off` is the documented exit. 4 keychain isolation: pmai and pai already coexist on this machine with separate logins, same mechanism. 5 CI portability: settled by the CI run. 6 broad allow rules: the only wide Bash allows are bun, bunx, bun run, gh and curl (read shapes); rm, git push, sudo, launchctl and crontab are in ask; no bare `Bash` or `Edit` allow. 7 migration integrity: 11,307 words in, 11,479 out across 20 files (headings added), every index link resolves, zero stale paths. 8 launchd and TrialClock: no launchd job exists yet (Scheduler writes plists only on command); TrialClock fired on a sandbox trial.json with a past date. Rollback line given to Harry in the summary.
- 2026-09-28 00:20: Independent review of the hooks layer: 15 findings. Sent to the hooks builder for fixing: the T5/TF early return that let a publicity phrased deploy claim through (blocker); per session last-response.txt; getMyosDir fallback and the hardcoded ~/.myos paths; Pulse leftovers and the execSync tail in isa-utils; unbounded transcript read in hook-io; VERIFGATE_* switches folded into gates.ts; positive controls for the kill switch tests; per session last-block and latch files written atomically; TaskGovernance state under MEMORY/STATE; identity.ts deleted; URL masking before sentence splitting; the duplicated env table in gates.ts. Declined: neutralising Harry's name and paths in the autoMode prose (myos is his single user system; the private repo holds nothing but his setup) and the compaction truncation window in work-events.ts (documented instead).
- 2026-09-28 01:00: Harry confirmed the first `myos` session works and asked to tar and delete pai once the memories are migrated. Migration re-verified (ISC-161), archive written and checked (ISC-162, 163). The delete is not run from this session: it runs inside `~/.claude-personal` and would remove its own config dir, login state and transcript mid session. Handed to Harry as two commands to run from a plain terminal after closing this session. Not migrated on purpose and present only in the tarball: 653 MB of LEARNING failure transcripts, 495 MB of session transcripts (MyTokens has read them), three Claude Code auto memory notes (covered by PROJECTS.md; auto memory is off in myos).
- 2026-09-27 21:25: Two pai files changed after session start: `settings.json` at 19:50:18 (the `/model` command Harry ran at session start saved the default) and a `skills/synced` manifest at 21:18:22 (Claude Code skill sync). Neither was written by this run; ISC-26 holds.
- 2026-12-22 15:25: Run 4 scope. Built: the six security fixes, the myos faults found by the review, twelve rules, nine lifted files. Left for a later run: skill updates (SystemsThinking, RootCauseAnalysis, Science, BitterPillEngineering), new skills, proof of a fix, the bytes check in `~/bin/publish`, a complaint ledger, the Bash sandbox, moving the push gate into a git pre-push hook. PublicPushGate was fixed in place.
- 2026-12-22 15:40: Found during the build: `ContextReduction.hook.sh` rewrote `git push` to `rtk git push` and answered allow. Ask list commands are no longer rewritten.
- 2026-12-22 15:55: Max second look, no blocker, six should fix. Adopted: S1 chained, piped and .env commands never rewritten (ContextReduction); S2 curl upload and quoted .env forms ask; S3 GitHarden command line runs read subcommands only; S4 redactor covers user:pass, Basic auth and long hex, and masks .env lines; S5 the myos .env rules ask, never deny; S6 the evidence map restored in Verification rule 1. Also adopted: N2 gh timeout, N3 linear redaction, N10 stale comments. Deferred, not fixed: N1 one scheduled prompt job to run after install; N4 a second session can take over an ISA row by reading the file within the window; N5 a project ISA with standing open claims keeps its row live; N6 settings.json is written without temp plus rename (older than this run); N7 hard_deny has no `$defaults` (unverified whether it needs one); N8 other allowed commands that can write (curl, open, git checkout, git branch).
- 2026-12-22 16:07: No delta look by Max on the fixes to his own findings; they closed on tests (1,053 pass) at Harry's "Install and push". Named skip.
- 2026-12-22 16:08: Installed on Harry's word, pushed on Harry's word. Plain push, no tag, VERSION stays 0.1.0. The repo is public on GitHub, so the review report with its usage numbers stays local (`.git/info/exclude`) and the three local commits were folded into one without it.
- D-auto-2026-12-22T15:08:52.761Z: Auto-resumed from complete to learn at 2026-12-22T15:08:52.761Z: iteration 5

## Changelog

- conjectured: the pmai source repo is not on this machine, so the installed `~/.pmai` copy would be the porting source. refuted_by: the pmai audit agent found `~/Code/gigs/pmai/pmai` with 51 release tags. learned: a depth-limited `fd` over `~/Code` misses repos nested under a client directory; search for the repo marker (`install.sh` plus `payload/`) at unlimited depth before concluding absence. criterion_now: ISC-32 states the repo path and the plan uses the repo as the source.
- conjectured: the LifeOS Algorithm would be a longer version of v6.3.0 with more tiers and gates to strip. refuted_by: v8.20.2 is 100 lines, has no tiers, modes, phases or voice text, and pmai's v8.4.0 is the same lineage. learned: the lean direction Harry asked for is the upstream direction; the plan adopts rather than invents. criterion_now: ISC-9 names v8.20.2 and the changelog entries 7.0.0, 8.0.0 and 8.1.0 as the retirements.
- conjectured: a one time em dash strip over the copied pmai tree is safe because the character only appears in comments and prose. refuted_by: the baseline test run (47 failures) showed StyleCheck.ts detects the character with a literal in its own regexes and its fixtures, so the strip disarmed the em dash gate itself. learned: code that enforces a rule about a character must spell that character as an escape (backslash u2014), and any bulk rewrite needs a green test run before anything is built on top of it. criterion_now: ISC-61 (no U+2014 in any tracked file) holds with the checker and its tests written as escapes; the pre commit hook and CI grep enforce it.
- conjectured: writing the escape sequence backslash u2014 in prose through the Write and Edit tools leaves the six characters on disk. refuted_by: three files came back with the real em dash (DEVELOPMENT.md, ISA.md, the pre commit hook), and the skills builder hit the same once. learned: the editing tools render the JavaScript escape; prose must say "U+2014" or "backslash u2014", and only code files may carry the escape. criterion_now: ISC-61 is checked with `rg` over the whole tree after every documentation edit, not only in CI.
- conjectured: four builders on disjoint paths need no further coordination once the shared libs and the corpus modules exist. refuted_by: the tools builder wrote Doctor state into the real `~/.myos` from a bare `--help`, and the hooks builder stalled once on a long tool call. learned: "sandbox only" has to be a property of the tools (no writes on read only commands, config dir from the environment) and not only a rule in a brief; stalled builders resume cleanly from disk state when the brief names the order of the remaining work. criterion_now: ISC-60 and ISC-139 stay probes over the real source trees, and the installer accepts a pre existing user owned tree so a stray state file can never block an install.

## Verification

- ISC-1: Bash `wc -l PLAN.md` = 346.
- ISC-2: Bash `wc -l MIGRATION.md` = 152.
- ISC-3: Bash `rg -c '^## ' ISA.md` = 12.
- ISC-4: rg "83 sessions" in PLAN.md section 1 (table of 14 skills with counts).
- ISC-5: rg "ALGORITHM 850" in PLAN.md section 1.
- ISC-6: PLAN.md 3.3, table of 24 registered pai hooks with verdicts.
- ISC-7: PLAN.md 3.3 "pmai hooks carried" paragraph plus the dropped list.
- ISC-8: PLAN.md 3.3 "LifeOS hooks to add" table plus "LifeOS hooks dropped".
- ISC-9: PLAN.md 3.2 row for `ALGORITHM/v8.20.2.md` and section 1 (retirements 2026-07-10 and 11).
- ISC-10: PLAN.md 3.5 "Rename list".
- ISC-11: PLAN.md 3.6 "no runtime hook", StyleCheck.ts, CI, DriftReminder and FormatGate.
- ISC-12: PLAN.md 3.1 SkillVersionBump row and 3.4 conventions.
- ISC-13: PLAN.md 3.1 install.sh, UpgradePlan, MergeSettings, Release.ts rows.
- ISC-14: PLAN.md 3.4 core skills table with source copy and evidence column.
- ISC-15: PLAN.md 3.4 "Dropped: all Gigs* skills except GigsTokens" with 22 names.
- ISC-16: PLAN.md section 8, 20 questions.
- ISC-17: PLAN.md section 9, phases 0 to 7 each ending in "Verify:".
- ISC-18: PLAN.md section 4 "Launcher behaviour".
- ISC-19: PLAN.md section 4 tree.
- ISC-20: PLAN.md section 4 "Runtime `~/.myos`".
- ISC-21: PLAN.md 3.9 table; MIGRATION.md sections 0 and 3.
- ISC-22: PLAN.md 3.10; MIGRATION.md section 0 "Stays where it is".
- ISC-23: PLAN.md section 5 with `docs/research/2026-09-27-claude-code-reference.md` as source.
- ISC-24: PLAN.md section 4 "Coexistence"; MIGRATION.md section 5.
- ISC-25: PLAN.md 3.2 CLAUDE.md row quotes the 2026-08-20 directive, bun, TypeScript, build over ask, reproduce first, real browser, plan means stop, publish recipe.
- ISC-26: Bash `find ... -newermt '2026-09-27 19:48'` over pmai hooks, skills, PMAI, CLAUDE.md, settings.json: none. Over pai hooks, skills, ALGORITHM, USER, CLAUDE.md, settings.json (MEMORY excluded because pai hooks write logs there): `settings.json` 19:50:18 (Harry's `/model` at session start) and a `skills/synced` manifest 21:18:22 (Claude Code sync); neither written by this run. pmai repo `git status`: five pre-existing doc edits, unchanged. LifeOS clone `git status --short | wc -l` = 0.
- ISC-27: Bash `rg -n` for the U+2014 character over the myos tree: none (the earlier check found one instance inside this very line, an escape that rendered as the character; fixed 21:50 and rerun).
- ISC-28: rg over PLAN.md for table rows naming voice, pulse, kitty, telegram, imessage or notification with a KEEP verdict: none.
- ISC-29: PLAN.md section 2 Out and section 6 "Background processes: none"; no row proposes a server.
- ISC-30: Bash `find . -type f` in myos: ISA.md, MIGRATION.md, PLAN.md, README.md and four files under docs/research.
- ISC-31: PLAN.md 3.3 "Dead pai hooks (21 files ...)".
- ISC-32: PLAN.md header and 3.1 legend name `~/Code/gigs/pmai/pmai`.
- ISC-33: PLAN.md 3.3 SecurityPipeline row (root deletion regex matched inside heredocs and "confirm") and section 7 last bullet.
- ISC-34: PLAN.md 3.7 agents table and question 8.
- ISC-35: PLAN.md question 1 with recommendation.
- ISC-36: Bash `rg -c 'PLAN.md|MIGRATION.md|ISA.md' README.md` = 3.
- ISC-37: `ls docs/research`: 2026-09-27-pai-audit.md (44,825 bytes), 2026-09-27-pmai-audit.md (65,950), 2026-09-27-lifeos-survey.md (89,793), 2026-09-27-claude-code-reference.md (8,920).
- ISC-38: Bash `bun PAI/Tools/Inference.ts --mode advisor --timeout 420000 <task> <state> <question>` exit 0; output saved in the session task log. Seven points returned (the first was cut by the output tail). Dispositions: adopted (pmai usage census added to section 1; "zero network" wording made precise and Safety confirmed rule based; KVSync fact that no token exists; PROJECTS.md 74 KB import surfaced as question 21; tests for the LifeOS hooks budgeted in phase 2 with kill switches and HookHealer scope; old ISA exemption; hidden dependency grep run and recorded; upstream measurement labelled as LifeOS's; v8.4.0 to v8.20.2 changelog listed and the version independence stated; exit criteria added to phase 6; archive first default in MIGRATION.md; ten questions turned into defaults, two questions added). Rebutted: "absolute paths in the ISAs need a rewrite step" (checked: zero hits in 122 ISAs and PROJECTS.md, the check stays in `--from-pai`); "dropping Gigs skills is a regression" (Harry's instruction, and pmai keeps serving work). Deferred: none.
- ISC-39: PLAN.md section 6 table.
- ISC-40: PLAN.md section 4 "Rollback at any point"; MIGRATION.md section 9.

Run 2 (2026-09-28, build):

- ISC-41: `git init --initial-branch=main`; `git log --oneline` shows the commits on main.
- ISC-42: `git remote -v` origin `git@github.com:harryf/myos.git`; `gh repo view harryf/myos --json visibility` = PRIVATE.
- ISC-43: `cat VERSION` = 0.1.0; `cat ~/.myos/MYOS/VERSION` = 0.1.0 after install.
- ISC-44: `~/.local/bin/myos --version` = `myos v0.1.0`; `readlink ~/.local/bin/myos` = /Users/harry/.myos/bin/myos.
- ISC-45, 46: rg over bin/myos: `export CLAUDE_CONFIG_DIR="$MYOS_HOME"`, `--append-system-prompt-file`, `--setting-sources user` branch for `$HOME` and `~/.claude*`, `MYOS_SETTING_SOURCES` override; test/tools/launcher.test.ts runs the script with a stub claude and asserts the args.
- ISC-47: `./install.sh --dry-run` printed "FRESH INSTALL", "546 new file(s)", "untouched"; `ls ~/.myos` unchanged after.
- ISC-48: `jq '.files | length' ~/.myos/.install-manifest.json` = 546.
- ISC-49: installer log "launcher linked: /Users/harry/.local/bin/myos"; readlink confirms.
- ISC-50: test/tools/install.test.ts (sandbox HOME): second run reports no release changes and settings.json is byte identical; the real upgrade run after the review fixes ("mode: UPGRADE: 0.1.0 reinstalled", 20 files updated, 525 up to date) left `~/.myos/settings.json` byte identical (`cmp`); CI step "Install idempotency" repeats it on a clean runner.
- ISC-51: `rg -n from-pai install.sh` lines 21, 45, 47; the real run printed the `[from-pai]` block.
- ISC-52: `rg -il pmai install.sh bin Tools payload .github` = none. One match remains in test/doctrine/Doctrine.test.ts: the regex that asserts the doctrine carries no pmai string (accepted).
- ISC-53: Tools/ContrabandCheck.ts BANNED has the eight signatures plus ten more; `bun Tools/ContrabandCheck.ts` = "shippable surface clean"; test/gates 137 pass.
- ISC-54: ci.yml steps: em dash grep over `git ls-files`, ContrabandCheck, PermissionRulesCheck, TestCoverageCheck, `bun test`, StyleCheck prose/docs/dashes, BudgetCheck, shell syntax, unshipped tool refs, install smoke, idempotency, hook import sweep, upgrade path, upgrade guard, statusline.
- ISC-55: release.yml Gate 2 "Tag $GITHUB_REF_NAME does not match VERSION file".
- ISC-56: `rg 'harryf|gigs' Tools/Release.ts .github/workflows` = none; Release.ts pushes to `origin`, which is harryf/myos; the pmai remote name never appears.
- ISC-57: `bun test` = 766 pass, 0 fail, 55 files, 2,688 expect calls (after the review fixes); test/gates/ReleaseCheck.test.ts 21 pass after the memory loop check was removed.
- ISC-58: `bun Tools/TestCoverageCheck.ts` = "53 scripts, 53 rows in parity".
- ISC-59: .gitignore rows for node_modules, .test-tmp, settings.json, .env, bun.lock, MEMORY and the user owned USER files (10 matching lines).
- ISC-60: `find ~/.claude-personal -newer <run marker>` excluding OBSERVABILITY, projects, logs, STATE: only Claude Code's own runtime files (backups/.claude.json.backup.*, sessions/, cache/model-catalog, file-history, .last-update-result.json, PAI/.quote-cache written by pai hooks). `find ~/.pmai ~/Code/gigs/pmai/pmai -newer <marker>` = none.
- ISC-61: `rg -l <U+2014> --hidden -g '!.git' -g '!node_modules' .` = none (three rendered escapes in DEVELOPMENT.md, ISA.md and the pre commit hook were found and replaced with the words "backslash-u2014"; the Write tool renders `U+2014` as the character).
- ISC-62: `readlink ~/.claude` = /Users/harry/.claude-personal.
- ISC-63: staged scratch-emdash.md; `git commit` printed "pre-commit: em dash (U+2014) in staged changes" and `git log` stayed empty; file removed.
- ISC-64: `ls payload/hooks/*.hook.*` = the 26 names listed, plus lib/.
- ISC-65: `jq` count of `type == "http"` hooks in settings.template.json = 0.
- ISC-66: test/hooks/HookContract.test.ts asserts the 26 file set, two way registration parity, the Stop order, async flags and the anti greps (part of the 232 hook tests).
- ISC-67: test/hooks/TimeContext.hook.test.ts; live run against the install printed "Now: Mon 2026-09-28 00:12 CEST (Europe/Zurich, night)".
- ISC-68: test/hooks/DriftReminder.hook.test.ts; live run printed the contract with "em dashes: zero".
- ISC-69: test/hooks/FormatGate.hook.test.ts (log only, exit 0 with a violation, row in format-gate.jsonl).
- ISC-70, 71, 72: test/hooks/VerificationGate.hook.test.ts fixtures: deploy claim without a probe blocks; Claude-in-Chrome screenshot passes; Interceptor screenshot passes. The reviewer reproduced a gap (a T5 publicity match returned before T1 ran) fixed in the follow up.
- ISC-73: test/hooks/StopGates.hook.test.ts asserts the array order FormatGate, VerificationGate, ISACloseGate, ISAFoldGate, ISAGate; `MYOS_GATES=off` live against the install: exit 0, no output.
- ISC-74: test/hooks/ISAGate, ISACloseGate, ISAFoldGate tests: log only by default with rows in isa-gates.jsonl, block when `[gates] blocking = true` or `MYOS_GATES=block`.
- ISC-75: the same tests run the legacy fixture (`effort:` key) and assert a skip row; test/hooks/isa-fixtures.ts builds only from the two golden fixtures.
- ISC-76: test/hooks/ISAFoldGate.hook.test.ts covers publish, git push, launchctl, crontab, curl POST/PUT/PATCH/DELETE to getgrist.com, `--apply` and `--activate`.
- ISC-77: test/hooks/ISAStaleWriteGuard.hook.test.ts (block on a stale whole file Write; pass under MYOS_GATES=off; legacy exempt).
- ISC-78: test/hooks/PublicPushGate.hook.test.ts with a stub gh (public: scans; absent: fails open).
- ISC-79: test/hooks/ModelRungGuard.hook.test.ts (reports, never switches).
- ISC-80, 87, 89, 90, 91: the pmai tests for LoopDetector, SessionCleanup, CheckpointPerISC, AgentInvocation, TaskGovernance and LoadContext pass in the suite.
- ISC-81: test/hooks/HookHealer.hook.test.ts asserts byte identical content after a run and refusal outside hooks/.
- ISC-82: test/hooks/EventLogger.hook.test.ts rotates a pre grown 20 MB file (two generations).
- ISC-83, 84: test/hooks/Safety.hook.test.ts (read only shape allowed, `rm -rf` neutral, no spawn; WebFetch result wrapped).
- ISC-85: test/hooks/PromptProcessing.hook.test.ts with a stub `claude` on a sparse PATH asserts it is never called; 48 char deterministic name.
- ISC-86: test/hooks/TokenLog.hook.test.ts; import path `../skills/MyTokens/Tools/TokenLog.ts`.
- ISC-88: test/hooks/ISASync.hook.test.ts covers `<project>/ISA.md` (keyed `project-<dirname>` without a slug) and MEMORY/WORK.
- ISC-92: test/hooks/TrialClock.hook.test.ts; live run with a sandbox trial.json dated 2026-09-10 printed "myos trial day 27" and "Gate arming review due: run `bun MYOS/TOOLS/GateReview.ts report`".
- ISC-93: test/tools/GateReview.test.ts; live `GateReview.ts report` on the install printed "Gate review, last 14 days, 0 session(s), No gate rows yet".
- ISC-94: `jq` count of registrations without `timeout` = 0; async: PromptProcessing, ModelRungGuard, EventLogger (three events), TokenLog.
- ISC-95: payload/hooks/README.md, 6,104 bytes, one row per hook with event, purpose, kill switch and log file; MYOS_GATES and MYOS_PUSHGATE documented.
- ISC-96: `rg -n 'claude -p|spawn\("claude"|Inference\.ts' payload/hooks` = 0 lines.
- ISC-97: `rg -in '31337|ntfy|osascript|elevenlabs|kitty|voice' payload/hooks` = 0 lines.
- ISC-98: the legacy fixture passes every ISA gate with a skip row (ISC-75 tests) and VerificationGate ignores it; `MYOS_GATES=off` proven silent live.
- ISC-99: `bun build --target=bun --outfile=/dev/null` over payload/hooks/*.hook.ts: sweep fail=0.
- ISC-100: `wc -c` MYOS_SYSTEM_PROMPT.md = 4,124; test/doctrine asserts no `{{`.
- ISC-101, 102: system prompt sections 1 (format with fenced example, closer `🗣️ myos:`), 2 (verification: reproduce before fixing, confidence requires source), Operational rules (em dash, no voice, notifications, servers), The Algorithm (read `MYOS/ALGORITHM/LATEST`); test/doctrine 19 pass.
- ISC-103: `wc -c payload/CLAUDE.md` = 3,154; contains How myos writes, bun and bunx, TypeScript, plan means stop (in the system prompt after the Bitter Pill merge), browser verification with Claude-in-Chrome fallback, the publish recipe, the Conventions (Grist) routing row.
- ISC-104: one `@MYOS/USER/PROJECTS.md` import; test/doctrine resolves every routing table path against payload or the USER scaffold.
- ISC-105: `cat payload/MYOS/ALGORITHM/LATEST` = 1.0.0; v1.0.0.md line 3 "Provenance: adapted from LifeOS Algorithm v8.20.2".
- ISC-106: 16 numbered claims (rg count 16); `rg -in 'pulse|cmux|kitty|bunker|ascent-delta|31337|voice'` = 0.
- ISC-107: `ls payload/MYOS/RULES` = Prompting.md SelfHealing.md Verification.md; `rg -in 'pulse|autonomic' SelfHealing.md` = 0.
- ISC-108: `bun payload/MYOS/TOOLS/BudgetCheck.ts`: 17,362 of 24,000 bytes, every row under its ceiling.
- ISC-109: StyleCheck prose over CLAUDE.md, the system prompt, RULES, USER: 0 errors (7 inline header warnings in the agent files); docs profile over DOCUMENTATION and ALGORITHM: 0 errors after the "marks a" fix.
- ISC-110: IsaFormat.md has Not yet specified, `(after:)` edges, the three verifier classes and the legacy section (8 matching lines).
- ISC-111: DEFERRED-VERIFY. `myos -p 'reply with the single word ready' --output-format text` returned "Not logged in · Please run /login": auth is per config dir and only Harry can log in interactively. Follow up: Harry runs `myos` once in a project dir, then this probe.
- ISC-112: `ls payload/skills` = the 20 names exactly.
- ISC-113: every SKILL.md has a semver `version:` (loop found none missing) and a description under 1,024 chars (script found none over); test/gates/SkillFrontmatter.test.ts parses each as strict YAML.
- ISC-114, 115, 116: the three rg probes = 0 files each.
- ISC-117: Interceptor SKILL.md line 26 `~/bin/interceptor`, section "When the extension is disconnected" naming the `mcp__claude-in-chrome__*` tools.
- ISC-118: test/skills/MyTokens/Tools/TokenLog.test.ts `report --days 7` against a fixture store; live `report --days 30` on the install: 701 sessions, output 9.6M.
- ISC-119: `rg -o` over TokenLog.ts: MYOS_TOKENLOG_NAMES, MYOS_TOKENLOG_NO_RTK, MYOS_TOKENLOG_PROJECTS, MYOS_TOKENLOG_STORE, myos-release-probe.
- ISC-120: StyleCheck dashes over payload/skills: 459 files, 0 errors (skills builder) and inside `bun test`.
- ISC-121: `bun Tools/SkillVersionBump.ts --dry-run` exit 0: "0 skill version(s) bumped (no reference tag yet)".
- ISC-122: `ls payload/agents` = Designer.md Engineer.md Max.md; `rg -in 'elevenlabs|voice' Max.md` = 0.
- ISC-123: test/skills/Scheduler/Tools/Scheduler.test.ts (sandbox HOME, stub launchctl and myos): add, list, remove, run, dry run; `com.myos.` labels; ContrabandCheck clean (no notification code).
- ISC-124: Fabric SKILL.md line 4 and 12 state the patterns run natively, no binary required; TELOS entries removed.
- ISC-125: `ls payload/skills/ISA/Workflows` = Append CheckCompleteness Grill Interview Reconcile Scaffold Seed; template per IsaFormat.md.
- ISC-126: `ls payload/commands` = cs.md grill-me.md myos.md (grill-me added from LifeOS; the plan listed it).
- ISC-127: `ls -d` of the forbidden skill dirs = 0 present.
- ISC-128: skills tests 135 pass (Writing, Interceptor, MyTokens, Scheduler, ContextSearch; Remotion's Tools were dropped so its test went with them).
- ISC-129: test/tools/MigrateMemory.test.ts dry run against a fixture tree; the real dry run printed the plan; the real run printed "WORK: copied 122 dir(s) (125 files)", "KNOWLEDGE: copied 10 file(s)", "STATE: copied 2 file(s)", "PROJECTS: wrote 21 file(s), index 4231 bytes".
- ISC-130: `ls ~/.myos/MYOS/MEMORY/WORK | wc -l` = 122; pai has 122 dirs plus a README.md file.
- ISC-131: `find ~/.myos/MYOS/MEMORY/KNOWLEDGE -type f | wc -l` = 10 = pai.
- ISC-132: `wc -c ~/.myos/MYOS/USER/PROJECTS.md` = 4,231; 20 project files; 20 bullets in the pai file, 20 in the index; 11,307 words in the original, 11,479 in the 20 files (headings and source lines added, nothing lost); every `PROJECTS/<slug>.md` link in the index resolves.
- ISC-133: test/tools/SplitProjects.test.ts asserts a second run rewrites identical bytes and leaves an edited per project file alone.
- ISC-134: `ls ~/.myos/MYOS/MEMORY/STATE` includes work.json and session-names.json.
- ISC-135: MyTokens report on the install: "826 session(s) parsed, 701 in store"; `report --days 30` lists daily rows from 2026-08-30.
- ISC-136: `bun ~/.myos/skills/ContextSearch/Tools/ContextSearch.ts sarah` returned 10 results led by 20260921-104500_sarah-flat-feedback-grist.
- ISC-137, 138, 141, 142, 144, 145: `jq` on ~/.myos/settings.json: model fable[1m], autoMemoryEnabled false, defaultMode auto, postCompactRestore MYOS/USER/PROJECTS.md, the four plugins, statusLine `bun '/Users/harry/.myos/MYOS/statusline.ts'`, 0 http hooks, env keys API_TIMEOUT_MS, BASH_DEFAULT_TIMEOUT_MS, the four CLAUDE_CODE_* flags, MYOS_CONFIG_DIR, MYOS_DIR; test/tools/statusline.test.ts asserts `myos v0.1.0` and `ctx 34%`.
- ISC-139: the ISC-60 find over pai after the migration: nothing written by us.
- ISC-140: migration output "path audit: 0 line(s)"; a second rg over the migrated WORK, KNOWLEDGE, USER and STATE = 0 files.
- ISC-143: deny has `Bash(rm -rf ~/.myos*)` and `Bash(rm -rf ~/.claude*)`; ask has 12 rules matching git push, rm, sudo, launchctl, crontab, .env; autoMode.environment names ~/.myos, ~/Code, ~/Documents/Comedy; `PermissionRulesCheck`: 277 rules valid.
- ISC-146: test/tools/MergeSettings.test.ts (user rule and env value survive `--upgrade`); CI upgrade path step repeats it.
- ISC-147: `jq` on the installed settings: voiceEnabled, notifications, observability, allowedHttpHookUrls, daidentity, spinnerVerbs, counts all null.
- ISC-148: `bun ~/.myos/MYOS/TOOLS/Doctor.ts` ran the probe list and config health; only miss reported: the optional fabric binary (not needed).
- ISC-149: `rg -il 'codex|perplexity|CROSS_VENDOR' payload/MYOS/TOOLS` = 0; Inference.ts header documents `--level` and the four levels.
- ISC-150: `launchctl list | rg -i myos` = 0.
- ISC-151: `ls ~/.myos` = CLAUDE.md MYOS agents bin bun.lock commands hooks install.log node_modules package.json settings.json skills.
- ISC-152: Decisions entry of 2026-09-27 22:05 (phase 0).
- ISC-153: advisor called at 22:20 (approach, eight points, all adopted) and at 00:10 (closing, eight points; dispositions in Decisions).
- ISC-154: an independent review agent returned 15 findings on the hooks layer (Decisions, 00:20); 13 sent back to the hooks builder for fixing, 2 declined with reasons.
- ISC-155: CHANGELOG.md `## 0.1.0`; `bun Tools/ReleaseCheck.ts --health` against the install: install-present, hooks-registered (21 files), hooks-build (20 TS hooks), algorithm-parity, agents-present, statusline pass; the one fail is login-state (no OAuth account in `~/.myos/.claude.json` until Harry logs in). The pmai memory loop check and memory surface probe were removed from ReleaseCheck; the dispatch probe now targets Max.
- ISC-156: README.md (install, upgrade, removal, contents table), MIGRATION.md (status BUILT, the real `--from-pai` interface and counts, cutover decided, residue), DEVELOPMENT.md (conventions, tests, releases, installer semantics, adding a hook, style gate, traps).
- ISC-157: first commit 1ad552e pushed to origin/main; CI run 36354325827 failed on one StyleCheck error ("marks a" in IsaFormat.md) and release.yml failed to parse (step names with a colon after the em dash strip); both fixed in the second commit (CI run 36354494824: success); the third commit with the hook review fixes passed too (run 36355259980: success).
- ISC-158: `find payload/MYOS/USER -type f` = CONVENTIONS.md, CONFIG/trial.json.example, PROJECTS.md; install log "created ... (only when absent)"; the CI idempotency step appends a marker to CONVENTIONS.md and checks it survives.
- ISC-159: MYOS_CONFIG.toml lines: name = "Harry", timezone = "Europe/Zurich", `[gates] blocking = false`.
- ISC-160: trial.json: started 2026-09-28, gate_review_due 2026-10-12, doctrine_review_due 2026-10-28, both done flags false.

Run 3 (pai retirement):

- ISC-161: WORK dirs 122 / 122, KNOWLEDGE files 10 / 10, PROJECTS bullets 20 / 20 files; `diff -rq` over the two WORK trees: 0 differing files (pai only extras are the README.md and three literal `${HOME}` cache dirs, skipped by design).
- ISC-162: `~/Archive/claude-personal-2026-09-28.tgz`, 744 MB; `tar tzf` spot check matched 2,040 entries for WORK ISAs, PROJECTS.md, session transcripts and LEARNING/FAILURES.
- ISC-163: 18,259 entries in the tar, 18,259 files on disk at the same moment; sha256 prefix 621d8517f631fcb9.
- ISC-164: no `rm` was run; this session's config dir is `~/.claude-personal` (`readlink ~/.claude`), so the two delete commands are handed to Harry in the summary with the consequences.
- ISC-165: no command in this run wrote under `~/.myos`, `~/.pmai` or the repo other than this ISA and its commit.

Run 4 (2026-12-22), commit ce60475:

- ISC-166 to ISC-177: the named tests under `test/hooks` and `test/tools`; installed `settings.json` read back with jq: `PermissionRequest` empty, no Safety command, 11 allow rules gone, 0 deny rules lost, no other key changed.
- ISC-178, ISC-179: `test/doctrine/Doctrine.test.ts`; BudgetCheck 78%; StyleCheck 0 errors.
- ISC-180 to ISC-182: `test/tools` and `test/skills` files named in the corpus; `Sessions.ts restore` run on the real install (read only): "No session was cut off in the last 24h".
- ISC-183: `bun test` 1,053 pass, 1 skip, 0 fail; TestCoverageCheck 65 of 65; ContrabandCheck clean; PermissionRulesCheck 356 rules valid.
- ISC-184: Max report dispositioned in Decisions.
- ISC-185: builders report reads only under the real home (two directory listings, against the brief); no write. One install, 16:08.
- ISC-186: ContrabandCheck clean; the loopback server in upstream LocalPage.ts was cut.
- ISC-187: pushed after "Install and push".
- Not proven by this run: a permission prompt on a real `git push` in a new session; a real image call through Inference; Viewport in a real browser; the statusline against live stdin; the new ask patterns against the live CLI.
