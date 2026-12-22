/**
 * Inference.ts is the model gateway, so nothing here spawns `claude` (doctrine
 * rule 8: a test must never invoke a billed model). What is testable is the part
 * that decides truthfulness: level validation, and verifyExecutedModel, which is
 * the primitive behind "the system reports what RAN, never what it requested".
 *
 * That function has two real-world traps encoded in it, and both get a test: the
 * background haiku pass that shares the response envelope, and a mid-run fallback
 * that leaves two models in the envelope at once.
 */

import { describe, expect, test } from "bun:test";
import * as fs from "node:fs";
import { readFileSync } from "node:fs";

import { bunExe, repoPath, run, tempHome } from "../harness.ts";

const TOOL = "payload/MYOS/TOOLS/Inference.ts";
const { extractEnvelope, normalizeLevel, resolveClaudeBin, verifyExecutedModel, advisorPrompt, ADVISOR_TIMEOUT_MS, configDirFor } = await import(repoPath(TOOL));

describe("normalizeLevel", () => {
  test("accepts the four canonical levels", () => {
    for (const level of ["low", "medium", "high", "max"]) {
      expect(normalizeLevel(level)).toBe(level);
    }
  });

  test("defaults to medium when nothing is given", () => {
    expect(normalizeLevel(undefined)).toBe("medium");
    expect(normalizeLevel("")).toBe("medium");
  });

  test("throws on the removed legacy names rather than picking a model silently", () => {
    // fast/standard/smart were removed the day they were aliased. A silent
    // fallback here would run the wrong model for every legacy caller.
    for (const legacy of ["fast", "standard", "smart"]) {
      expect(() => normalizeLevel(legacy)).toThrow(/unknown level/);
    }
  });

  test("the error names the four valid levels, so the fix is in the message", () => {
    expect(() => normalizeLevel("turbo")).toThrow(/low \| medium \| high \| max/);
  });
});

describe("verifyExecutedModel", () => {
  test("reports the model with the most output tokens as the author", () => {
    const usage = {
      "claude-fable-5": { inputTokens: 179, outputTokens: 13 },
      "claude-haiku-4-5-20251001": { inputTokens: 528, outputTokens: 11 },
    };
    expect(verifyExecutedModel(usage, "fable")).toEqual({ executed: "claude-fable-5", downgraded: false });
  });

  test("filters the background haiku pass even when it carries more tokens overall", () => {
    // The title/summary pass shares the envelope and can out-token a short
    // answer, so token totals alone would name haiku as the author.
    const usage = {
      "claude-haiku-4-5-20251001": { inputTokens: 5280, outputTokens: 9 },
      "claude-opus-4-8": { inputTokens: 179, outputTokens: 13 },
    };
    expect(verifyExecutedModel(usage, "opus").executed).toBe("claude-opus-4-8");
  });

  test("haiku is kept when haiku is what was asked for", () => {
    const usage = { "claude-haiku-4-5-20251001": { inputTokens: 100, outputTokens: 50 } };
    expect(verifyExecutedModel(usage, "haiku")).toEqual({ executed: "claude-haiku-4-5-20251001", downgraded: false });
  });

  test("a haiku-only envelope for a higher tier is reported as a downgrade, not as unknown", () => {
    const usage = { "claude-haiku-4-5-20251001": { inputTokens: 100, outputTokens: 50 } };
    expect(verifyExecutedModel(usage, "fable")).toEqual({ executed: "claude-haiku-4-5-20251001", downgraded: true });
  });

  test("a mid-run fallback names the model that actually authored the answer", () => {
    // A small fable classifier pass plus an opus answer leaves both in the
    // envelope. Presence alone would claim fable ran; output picks the author.
    const usage = {
      "claude-fable-5": { inputTokens: 40, outputTokens: 2 },
      "claude-opus-4-8": { inputTokens: 900, outputTokens: 400 },
    };
    expect(verifyExecutedModel(usage, "fable")).toEqual({ executed: "claude-opus-4-8", downgraded: true });
  });

  test("an absent or empty modelUsage returns nothing rather than guessing", () => {
    expect(verifyExecutedModel(undefined, "opus")).toEqual({});
    expect(verifyExecutedModel(null, "opus")).toEqual({});
    expect(verifyExecutedModel({}, "opus")).toEqual({});
    expect(verifyExecutedModel("not an object", "opus")).toEqual({});
  });

  test("a malformed usage entry counts as zero output rather than throwing", () => {
    const usage = { "claude-opus-4-8": {}, "claude-sonnet-5": { outputTokens: 5 } };
    expect(verifyExecutedModel(usage, "sonnet").executed).toBe("claude-sonnet-5");
  });
});

describe("resolveClaudeBin", () => {
  test("returns a path or the bare name, never an empty string", () => {
    const resolved = resolveClaudeBin();
    expect(resolved).toBeString();
    expect(resolved.length).toBeGreaterThan(0);
  });
});

describe("CLI argument handling", () => {
  test("an unknown level is refused before any model is contacted", async () => {
    using home = tempHome("inference-badlevel");
    const result = await run([bunExe(), repoPath(TOOL), "--level", "turbo", "sys", "user"], { env: home.env() });
    expect(result.exitCode).toBe(1);
    expect(result.output).toContain("Invalid level: turbo");
    expect(result.output).toContain("Legacy fast/standard/smart were removed");
  });

  test("too few positional prompts prints usage and exits 1 rather than calling a model", async () => {
    using home = tempHome("inference-noprompt");
    const result = await run([bunExe(), repoPath(TOOL)], { env: home.env() });
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain("Usage: bun Inference.ts");
  });
});

describe("advisor mode", () => {
  test("the prompt carries task, state and question in that order", () => {
    const prompt: string = advisorPrompt({ task: "ship v1", state: "tests green", question: "gaps?" });
    expect(prompt.indexOf("TASK: ship v1")).toBeLessThan(prompt.indexOf("tests green"));
    expect(prompt.indexOf("tests green")).toBeLessThan(prompt.indexOf("QUESTION: gaps?"));
    expect(prompt.trimEnd().endsWith("Advisory response:")).toBe(true);
  });

  test("the default timeout is long enough for a real second look", () => {
    expect(ADVISOR_TIMEOUT_MS).toBeGreaterThanOrEqual(420000);
  });

  test("an unknown mode is refused before any model is contacted", async () => {
    using home = tempHome("inference-badmode");
    const result = await run([bunExe(), repoPath(TOOL), "--mode", "oracle", "a", "b"], { env: home.env() });
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain("Invalid mode: oracle");
  });

  test("advisor mode wants three positional args and says so", async () => {
    using home = tempHome("inference-advisor-usage");
    const result = await run([bunExe(), repoPath(TOOL), "--mode", "advisor", "task", "question"], { env: home.env() });
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain("--mode advisor");
    expect(result.stderr).toContain("<task> <state> <question>");
  });

  test("advisor mode runs the high tier through a stub claude, with API keys scrubbed", async () => {
    using home = tempHome("inference-advisor-stub");
    const bin = home.mkdir("stubbin");
    const log = home.join("claude-args.txt");
    home.write("stubbin/claude", [
      "#!/bin/bash",
      `printf "%s\\n" "$@" > "${log}"`,
      `echo "API_KEY=${"$"}{ANTHROPIC_API_KEY:-unset}" >> "${log}"`,
      "cat > /dev/null",
      'echo \x27{"result":"sound plan","modelUsage":{"claude-opus-5":{"outputTokens":7}}}\x27',
    ].join("\n"));
    fs.chmodSync(home.join("stubbin/claude"), 0o755);
    const result = await run(
      [bunExe(), repoPath(TOOL), "--mode", "advisor", "ship v1", "tests green", "gaps?"],
      // set after the harness scrub, so the tool itself has to remove it
      { env: { ...home.env({ PATH: `${bin}:/usr/bin:/bin` }), ANTHROPIC_API_KEY: "sk-test-not-real" } },
    );
    expect(result.exitCode).toBe(0);
    expect(result.stdout.trim()).toBe("sound plan");
    const args = fs.readFileSync(log, "utf8");
    expect(args).toContain("--model\nopus\n");
    expect(args).toContain("advisor model invoked at a commitment boundary");
    expect(args).toContain("API_KEY=unset");
  });
});

describe("configDirFor", () => {
  // Outside a myos session (a Terminal, cron) nothing sets CLAUDE_CONFIG_DIR, and the spawned claude fell back
  // to the default login, which had expired: every call from a plain shell failed with is_error=true.
  test("the caller's config dir wins", () => {
    expect(configDirFor({ CLAUDE_CONFIG_DIR: "/somewhere/else" }, "/x/MYOS/TOOLS")).toBe("/somewhere/else");
  });

  test("with none set, the install this file sits in is used when it holds a login record", () => {
    using home = tempHome("inference-configdir");
    home.mkdir("root/MYOS/TOOLS");
    home.write("root/.claude.json", "{}");
    expect(configDirFor({}, home.join("root/MYOS/TOOLS"))).toBe(home.join("root"));
    expect(configDirFor({ CLAUDE_CONFIG_DIR: "" }, home.join("root/MYOS/TOOLS"))).toBe(home.join("root"));
  });

  test("a copy with no login record beside it leaves the env alone (the repo payload)", () => {
    using home = tempHome("inference-configdir-none");
    home.mkdir("root/MYOS/TOOLS");
    expect(configDirFor({}, home.join("root/MYOS/TOOLS"))).toBeUndefined();
    expect(configDirFor({})).toBeUndefined();
  });

  test("the spawned env is given the result, and an error carries what the CLI said", () => {
    const source = readFileSync(repoPath(TOOL), "utf8");
    expect(source).toContain("env.CLAUDE_CONFIG_DIR = configDir");
    expect(source).toMatch(/api_error_status=\$\{String\(envelope\.api_error_status\)\}\$\{resultText \?/);
  });
});

describe("Anti", () => {
  test("Anti: the level table names no model id: models.ts is the single edit point", () => {
    const source = readFileSync(repoPath(TOOL), "utf8");
    const body = source.slice(source.indexOf("const LEVEL_CONFIG"), source.indexOf("verifyExecutedModel"));
    expect(body).not.toMatch(/["']claude-(opus|sonnet|haiku|fable)-/);
  });

  test("Anti: every API-key path is scrubbed from the spawned env, so work stays on the subscription", () => {
    // Anthropic's precedence chain puts ANTHROPIC_API_KEY and ANTHROPIC_AUTH_TOKEN
    // above the OAuth token, and bun auto-loads ~/.myos/.env into children: so
    // either variable present in env silently moves subscription work onto
    // API-key billing. BASE_URL matters too: a local proxy would still be
    // targeted after credentials are dropped, failing auth until timeout.
    const source = readFileSync(repoPath(TOOL), "utf8");
    for (const key of ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_BASE_URL"]) {
      expect(source, `${key} is not scrubbed before spawn`).toContain(`delete env.${key}`);
    }
    // and it is never READ, only deleted
    expect(source).not.toMatch(/process\.env\.ANTHROPIC_(API_KEY|AUTH_TOKEN)/);
  });
});

/**
 * extractEnvelope exists because the CLI's stdout stopped being pure JSON:
 * builds since ~Aug 2026 append diagnostic lines after the result envelope
 * (observed live 2026-08-20: "Client.listTools() called but server does not
 * advertise tools capability - returning empty list"), which made a bare
 * JSON.parse of the stream fail on calls that succeeded and were billed.
 */
describe("extractEnvelope", () => {
  const envelope = { type: "result", subtype: "success", result: "ok", modelUsage: { "claude-sonnet-5": { outputTokens: 4 } } };
  const json = JSON.stringify(envelope);

  test("parses a clean envelope (the common case)", () => {
    expect(extractEnvelope(json)).toEqual(envelope);
    expect(extractEnvelope(`  ${json}\n`)).toEqual(envelope);
  });

  test("survives a trailing diagnostic line (the live 2026-08-20 failure)", () => {
    const polluted = `${json}\nClient.listTools() called but server does not advertise tools capability - returning empty list`;
    expect(extractEnvelope(polluted)).toEqual(envelope);
  });

  test("survives leading noise and multiple stray lines", () => {
    const polluted = `warming up\n${json}\nClient.listTools() called\nbye`;
    expect(extractEnvelope(polluted)).toEqual(envelope);
  });

  test("prefers the last parseable JSON line (result envelope is emitted last)", () => {
    const polluted = `{"type":"noise"}\n${json}`;
    expect(extractEnvelope(polluted)).toEqual(envelope);
  });

  test("returns undefined for empty or unparseable streams", () => {
    expect(extractEnvelope("")).toBeUndefined();
    expect(extractEnvelope("   \n  ")).toBeUndefined();
    expect(extractEnvelope("Unknown command: /foo")).toBeUndefined();
    expect(extractEnvelope("{not json at all")).toBeUndefined();
  });
});

/**
 * ISC-167: the child `claude` is a headless reader of text the caller did not
 * write (transcripts, pages, feeds). Everything here is observed through a fake
 * `claude` on PATH that records its argv, env and stdin: no model is called.
 */
describe("the claude child (fake claude on PATH)", () => {
  // 1x1 transparent PNG
  const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
  const RESULT = '{"type":"result","subtype":"success","is_error":false,"result":"seen","modelUsage":{"claude-sonnet-5":{"outputTokens":3}}}';

  /** A stub that records what it was given, then prints `lines` as its stdout. */
  function stub(home: ReturnType<typeof tempHome>, lines: string[], readStdin = true): { bin: string; rec: string } {
    const bin = home.mkdir("stubbin");
    const rec = home.mkdir("rec");
    home.write("out.txt", lines.join("\n") + "\n");
    home.write("stubbin/claude", [
      "#!/bin/bash",
      `printf "%s\\n" "$@" > "${rec}/args"`,
      `/usr/bin/env > "${rec}/env"`,
      readStdin ? `/bin/cat > "${rec}/stdin"` : "exec 0<&-",
      `/bin/cat "${home.join("out.txt")}"`,
    ].join("\n"));
    fs.chmodSync(home.join("stubbin/claude"), 0o755);
    return { bin, rec };
  }

  function call(home: ReturnType<typeof tempHome>, bin: string, args: string[], extra: Record<string, string> = {}) {
    return run([bunExe(), repoPath(TOOL), "--level", "medium", ...args], {
      env: { ...home.env({ PATH: `${bin}:/usr/bin:/bin` }), ...extra },
    });
  }

  test("every child gets CLAUDE_CODE_DISABLE_FILE_MENTIONS=1, so an @path in outside text stays text", async () => {
    using home = tempHome("inference-mentions");
    const { bin, rec } = stub(home, [RESULT]);
    const result = await call(home, bin, ["sys", "summarise this: @~/.myos/.env"]);
    expect(result.exitCode).toBe(0);
    expect(fs.readFileSync(`${rec}/env`, "utf8")).toMatch(/^CLAUDE_CODE_DISABLE_FILE_MENTIONS=1$/m);
    // the mention travels as plain text, untouched
    expect(fs.readFileSync(`${rec}/stdin`, "utf8")).toBe("summarise this: @~/.myos/.env");
  });

  test("a text call has no tool, no user MCP server, and the plain json envelope", async () => {
    using home = tempHome("inference-args");
    const { bin, rec } = stub(home, [RESULT]);
    await call(home, bin, ["sys", "hello"]);
    const args = fs.readFileSync(`${rec}/args`, "utf8");
    expect(args).toContain("--tools\n\n");
    expect(args).toContain("--strict-mcp-config\n");
    expect(args).toContain("--output-format\njson\n");
    expect(args).not.toContain("--allowedTools");
    expect(args).not.toContain("--input-format");
  });

  test("an image goes inline as a base64 block on stdin: no Read tool, no @path", async () => {
    using home = tempHome("inference-image");
    const { bin, rec } = stub(home, ['{"type":"system","subtype":"init"}', '{"type":"assistant","message":{}}', RESULT]);
    const png = home.join("shot.png");
    fs.writeFileSync(png, PNG);

    const result = await call(home, bin, ["--image", png, "sys", "what is this?"]);
    expect(result.exitCode).toBe(0);
    expect(result.stdout.trim()).toBe("seen");

    const args = fs.readFileSync(`${rec}/args`, "utf8");
    expect(args).not.toContain("--allowedTools");
    expect(args).not.toMatch(/^Read$/m);
    expect(args).toContain("--tools\n\n");
    expect(args).toContain("--input-format\nstream-json\n");
    expect(args).toContain("--output-format\nstream-json\n");
    expect(args).toContain("--verbose\n");

    const stdin = fs.readFileSync(`${rec}/stdin`, "utf8");
    expect(stdin).not.toContain(`@${png}`);
    expect(stdin.endsWith("\n")).toBe(true);
    const message = JSON.parse(stdin);
    expect(message.type).toBe("user");
    expect(message.message.role).toBe("user");
    expect(message.message.content).toEqual([
      { type: "image", source: { type: "base64", media_type: "image/png", data: PNG.toString("base64") } },
      { type: "text", text: "what is this?" },
    ]);
  });

  test("a file that is not a PNG, JPEG, GIF or WebP is refused before any child starts", async () => {
    using home = tempHome("inference-notimage");
    const { bin, rec } = stub(home, [RESULT]);
    const secret = home.write("notes.txt", "TOKEN=abc");
    const result = await call(home, bin, ["--image", secret, "sys", "read it"]);
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain("not a PNG, JPEG, GIF or WebP image");
    expect(fs.existsSync(`${rec}/args`)).toBe(false);
  });

  test("USER is filled from `id -un` when the env lacks it (launchd hands a job only PATH and HOME)", async () => {
    using home = tempHome("inference-user");
    const { bin, rec } = stub(home, [RESULT]);
    await call(home, bin, ["sys", "hello"]);
    const me = Bun.spawnSync(["/usr/bin/id", "-un"]).stdout.toString().trim();
    expect(me.length).toBeGreaterThan(0);
    expect(fs.readFileSync(`${rec}/env`, "utf8")).toMatch(new RegExp(`^USER=${me}$`, "m"));
  });

  test("a USER the caller set is left alone", async () => {
    using home = tempHome("inference-user-kept");
    const { bin, rec } = stub(home, [RESULT]);
    await call(home, bin, ["sys", "hello"], { USER: "somebody" });
    expect(fs.readFileSync(`${rec}/env`, "utf8")).toMatch(/^USER=somebody$/m);
  });

  test("a child that closes stdin early does not crash the caller (EPIPE)", async () => {
    using home = tempHome("inference-epipe");
    const { bin } = stub(home, [RESULT], false);
    // past the 64 KB pipe buffer, so the write is still pending when the child goes away, and
    // under Linux's 128 KB limit for one argument (600 KB failed on the CI runner with E2BIG)
    const result = await call(home, bin, ["sys", "x".repeat(100_000)]);
    expect(result.stderr).not.toContain("EPIPE");
    expect(result.exitCode).toBe(0);
    expect(result.stdout.trim()).toBe("seen");
  });

  test("myos's own config dir rule still reaches the child", async () => {
    using home = tempHome("inference-configdir-child");
    const { bin, rec } = stub(home, [RESULT]);
    await call(home, bin, ["sys", "hello"]);
    expect(fs.readFileSync(`${rec}/env`, "utf8")).toContain(`CLAUDE_CONFIG_DIR=${home.join(".myos")}\n`);
  });
});

describe("extractEnvelope on stream-json output", () => {
  test("takes the result line even when another JSON line follows it", () => {
    const stream = '{"type":"system","subtype":"init"}\n{"type":"result","result":"ok"}\n{"type":"system","subtype":"session_end"}';
    expect(extractEnvelope(stream)).toEqual({ type: "result", result: "ok" });
  });

  test("an array of events resolves to its result element", () => {
    const array = JSON.stringify([{ type: "system" }, { type: "result", result: "ok" }]);
    expect(extractEnvelope(array)).toEqual({ type: "result", result: "ok" });
  });
});
