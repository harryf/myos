/**
 * PublicPushGate: a push to a PUBLIC GitHub repo must pass a deny scan of
 * HEAD and history. Visibility comes from a stub `gh` on a sparse PATH; the
 * repo is a scratch git repo inside the sandbox HOME.
 */
import { describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

import { gate, haveBin, repoPath } from "../harness.ts";
import { events, myosHome, runHook, sparsePath } from "./harness.ts";

const HOOK = "payload/hooks/PublicPushGate.hook.ts";
const skipNoGit = gate("PublicPushGate", haveBin("git"), "git not installed");
// Assembled at runtime so no secret-shaped literal sits in this file.
const FAKE_KEY = ["AKIA", "ABCDEFGHIJKLMNOP"].join("");

function repo(home: ReturnType<typeof myosHome>, secret: boolean | string): string {
  const dir = home.join("Code/site");
  home.write("Code/site/index.html", typeof secret === "string" ? secret : secret ? `key = ${FAKE_KEY}\n` : "<h1>hello</h1>\n");
  const git = (...a: string[]) => execFileSync("git", a, { cwd: dir, env: { ...process.env, HOME: home.join("."), GIT_CONFIG_NOSYSTEM: "1" }, stdio: "pipe" });
  git("init", "-q");
  git("-c", "user.email=t@t", "-c", "user.name=t", "add", ".");
  git("-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "init");
  git("remote", "add", "origin", "https://github.com/harryf/site.git");
  return dir;
}

const push = (dir: string) => events.preToolUse("Bash", { command: "git push origin main" }, { cwd: dir });

describe.skipIf(skipNoGit)("PublicPushGate", () => {
  test("public repo with a secret in HEAD: blocked, exit 2", async () => {
    using home = myosHome("push-public-secret");
    const dir = repo(home, true);
    using bin = sparsePath({ link: ["git"], stub: { gh: "echo PUBLIC" } });
    const r = await runHook(HOOK, { home, stdin: push(dir), env: { PATH: bin.path } });
    expect(r.exitCode).toBe(2);
    expect(r.stderr).toContain("PublicPushGate");
  });

  test("public repo with clean content: allowed", async () => {
    using home = myosHome("push-public-clean");
    const dir = repo(home, false);
    using bin = sparsePath({ link: ["git"], stub: { gh: "echo PUBLIC" } });
    const r = await runHook(HOOK, { home, stdin: push(dir), env: { PATH: bin.path } });
    expect(r.exitCode).toBe(0);
  });

  test("lower-case base64 that only looks like a key under -i: allowed", async () => {
    using home = myosHome("push-public-base64");
    const dir = repo(home, `<img src="data:image/png;base64,xx${FAKE_KEY.toLowerCase()}yy">\n`);
    using bin = sparsePath({ link: ["git"], stub: { gh: "echo PUBLIC" } });
    const r = await runHook(HOOK, { home, stdin: push(dir), env: { PATH: bin.path } });
    expect(r.exitCode).toBe(0);
  });

  test("private repo with a secret: allowed (not this gate's business)", async () => {
    using home = myosHome("push-private");
    const dir = repo(home, true);
    using bin = sparsePath({ link: ["git"], stub: { gh: "echo PRIVATE" } });
    const r = await runHook(HOOK, { home, stdin: push(dir), env: { PATH: bin.path } });
    expect(r.exitCode).toBe(0);
  });

  test("gh absent: fails open even with a secret", async () => {
    using home = myosHome("push-nogh");
    const dir = repo(home, true);
    using bin = sparsePath({ link: ["git"] });
    const r = await runHook(HOOK, { home, stdin: push(dir), env: { PATH: bin.path } });
    expect(r.exitCode).toBe(0);
  });

  test("MYOS_PUSHGATE=off skips the gate; MYOS_GATES does not", async () => {
    using home = myosHome("push-off");
    const dir = repo(home, true);
    using bin = sparsePath({ link: ["git"], stub: { gh: "echo PUBLIC" } });
    const off = await runHook(HOOK, { home, stdin: push(dir), env: { PATH: bin.path, MYOS_PUSHGATE: "off" } });
    expect(off.exitCode).toBe(0);
    const gatesOff = await runHook(HOOK, { home, stdin: push(dir), env: { PATH: bin.path, MYOS_GATES: "off" } });
    expect(gatesOff.exitCode).toBe(2);
  });

  test("Anti: a command that is not a push never calls gh", async () => {
    using home = myosHome("push-notpush");
    const dir = repo(home, true);
    const marker = home.join("gh-called");
    using bin = sparsePath({ link: ["git"], stub: { gh: `touch '${marker}'; echo PUBLIC` } });
    const r = await runHook(HOOK, { home, stdin: events.preToolUse("Bash", { command: "git status" }, { cwd: dir }), env: { PATH: bin.path } });
    expect(r.exitCode).toBe(0);
    expect(await Bun.file(marker).exists()).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// ISC-171: live visibility, the pushed ref, shared shapes with boundaries
// ---------------------------------------------------------------------------

function gitIn(home: ReturnType<typeof myosHome>, dir: string) {
  return (...a: string[]) =>
    execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...a], {
      cwd: dir,
      env: { ...process.env, HOME: home.join("."), GIT_CONFIG_NOSYSTEM: "1" },
      stdio: "pipe",
    }).toString();
}

/** A stub gh that answers from a file and counts its calls. */
function ghFrom(home: ReturnType<typeof myosHome>, answer: string) {
  const answerFile = home.write("gh-answer", answer + "\n");
  const calls = home.join("gh-calls");
  // HANG: gh never answers (a stalled network). exec, so the process the hook must kill is the sleep itself.
  const stub = `echo x >> '${calls}'; a=$(cat '${answerFile}'); [ "$a" = FAIL ] && exit 1; [ "$a" = HANG ] && exec sleep 60; echo "$a"`;
  return {
    stub,
    set: (v: string) => home.write("gh-answer", v + "\n"),
    count: async () => ((await Bun.file(calls).exists()) ? (await Bun.file(calls).text()).trim().split("\n").length : 0),
  };
}

const pushCmd = (dir: string, command: string) => events.preToolUse("Bash", { command }, { cwd: dir });

describe.skipIf(skipNoGit)("visibility is asked live", () => {
  test("a private answer is never cached: the repo going public is seen on the very next push", async () => {
    using home = myosHome("push-flip");
    const dir = repo(home, true);
    const gh = ghFrom(home, "PRIVATE");
    using bin = sparsePath({ link: ["git", "cat"], stub: { gh: gh.stub } });
    const first = await runHook(HOOK, { home, stdin: push(dir), env: { PATH: bin.path } });
    expect(first.exitCode).toBe(0);
    gh.set("PUBLIC");
    const second = await runHook(HOOK, { home, stdin: push(dir), env: { PATH: bin.path } });
    expect(second.exitCode).toBe(2);
    expect(await gh.count()).toBe(2);
  });

  test("gh is asked on every push, public included", async () => {
    using home = myosHome("push-every");
    const dir = repo(home, false);
    const gh = ghFrom(home, "PUBLIC");
    using bin = sparsePath({ link: ["git", "cat"], stub: { gh: gh.stub } });
    for (let i = 0; i < 3; i++) await runHook(HOOK, { home, stdin: push(dir), env: { PATH: bin.path } });
    expect(await gh.count()).toBe(3);
  });

  test("gh fails after a public answer: the remembered public still scans (fails toward the scan)", async () => {
    using home = myosHome("push-remember-public");
    const dir = repo(home, true);
    const gh = ghFrom(home, "PUBLIC");
    using bin = sparsePath({ link: ["git", "cat"], stub: { gh: gh.stub } });
    expect((await runHook(HOOK, { home, stdin: push(dir), env: { PATH: bin.path } })).exitCode).toBe(2);
    gh.set("FAIL");
    expect((await runHook(HOOK, { home, stdin: push(dir), env: { PATH: bin.path } })).exitCode).toBe(2);
  });

  // The hook is registered with 10 s. A gh call with no limit of its own would use all of it, the
  // harness would kill the hook, and the push would go unscanned.
  test("gh hangs after a public answer: cut off after 4 s, and the remembered public still scans", async () => {
    using home = myosHome("push-hang-public");
    const dir = repo(home, true);
    const gh = ghFrom(home, "PUBLIC");
    using bin = sparsePath({ link: ["git", "cat", "sleep"], stub: { gh: gh.stub } });
    expect((await runHook(HOOK, { home, stdin: push(dir), env: { PATH: bin.path } })).exitCode).toBe(2);
    gh.set("HANG");
    const started = performance.now();
    const r = await runHook(HOOK, { home, stdin: push(dir), env: { PATH: bin.path } });
    const took = performance.now() - started;
    expect(r.timedOut).toBe(false);
    expect(r.exitCode).toBe(2);
    expect(took).toBeGreaterThan(3500);
    expect(took).toBeLessThan(8000);
  }, 20_000);

  test("gh hangs with nothing remembered: cut off, and it fails open like any gh failure", async () => {
    using home = myosHome("push-hang-unknown");
    const dir = repo(home, true);
    const gh = ghFrom(home, "HANG");
    using bin = sparsePath({ link: ["git", "cat", "sleep"], stub: { gh: gh.stub } });
    const started = performance.now();
    const r = await runHook(HOOK, { home, stdin: push(dir), env: { PATH: bin.path } });
    expect(r.timedOut).toBe(false);
    expect(r.exitCode).toBe(0);
    expect(performance.now() - started).toBeLessThan(8000);
  }, 20_000);

  test("gh fails after a private answer: nothing is remembered, so it fails open", async () => {
    using home = myosHome("push-forget-private");
    const dir = repo(home, true);
    const gh = ghFrom(home, "PRIVATE");
    using bin = sparsePath({ link: ["git", "cat"], stub: { gh: gh.stub } });
    await runHook(HOOK, { home, stdin: push(dir), env: { PATH: bin.path } });
    gh.set("FAIL");
    expect((await runHook(HOOK, { home, stdin: push(dir), env: { PATH: bin.path } })).exitCode).toBe(0);
    const cache = home.join(".myos/MYOS/MEMORY/STATE/public-push-gate.json");
    if (await Bun.file(cache).exists()) expect(await Bun.file(cache).text()).not.toContain("private");
  });

  test("a public answer that turns private drops the remembered public", async () => {
    using home = myosHome("push-public-then-private");
    const dir = repo(home, true);
    const gh = ghFrom(home, "PUBLIC");
    using bin = sparsePath({ link: ["git", "cat"], stub: { gh: gh.stub } });
    await runHook(HOOK, { home, stdin: push(dir), env: { PATH: bin.path } });
    gh.set("PRIVATE");
    expect((await runHook(HOOK, { home, stdin: push(dir), env: { PATH: bin.path } })).exitCode).toBe(0);
    gh.set("FAIL");
    expect((await runHook(HOOK, { home, stdin: push(dir), env: { PATH: bin.path } })).exitCode).toBe(0);
  });
});

describe.skipIf(skipNoGit)("the ref being pushed is the ref scanned", () => {
  /** main is clean and checked out; branch `feature` carries the secret. */
  function twoBranches(home: ReturnType<typeof myosHome>): string {
    const dir = repo(home, false);
    const git = gitIn(home, dir);
    git("branch", "-M", "main");
    git("checkout", "-q", "-b", "feature");
    home.write("Code/site/config.txt", `key = ${FAKE_KEY}\n`);
    git("add", ".");
    git("commit", "-qm", "feature");
    git("checkout", "-q", "main");
    return dir;
  }

  test("a secret on the pushed branch blocks, though HEAD is a clean branch", async () => {
    using home = myosHome("push-ref-feature");
    const dir = twoBranches(home);
    using bin = sparsePath({ link: ["git"], stub: { gh: "echo PUBLIC" } });
    for (const command of ["git push origin feature", "git push -u origin feature:feature", "git push origin +feature:preview", "git push --all origin"]) {
      const r = await runHook(HOOK, { home, stdin: pushCmd(dir, command), env: { PATH: bin.path } });
      expect(r.exitCode, command).toBe(2);
      expect(r.stderr, command).toContain("config.txt");
    }
  });

  test("pushing the clean branch passes: another local branch is not this push's business", async () => {
    using home = myosHome("push-ref-main");
    const dir = twoBranches(home);
    using bin = sparsePath({ link: ["git"], stub: { gh: "echo PUBLIC" } });
    for (const command of ["git push origin main", "git push", "git push origin HEAD", "git push origin HEAD:main"]) {
      const r = await runHook(HOOK, { home, stdin: pushCmd(dir, command), env: { PATH: bin.path } });
      expect(r.exitCode, command).toBe(0);
    }
  });

  test("the word push inside a commit message is not the push: the real one decides the ref", async () => {
    using home = myosHome("push-ref-message");
    const dir = twoBranches(home);
    using bin = sparsePath({ link: ["git"], stub: { gh: "echo PUBLIC" } });
    const command = `git commit --allow-empty -m "push fix" && git push origin feature 2>&1`;
    const r = await runHook(HOOK, { home, stdin: pushCmd(dir, command), env: { PATH: bin.path } });
    expect(r.exitCode).toBe(2);
    const clean = await runHook(HOOK, { home, stdin: pushCmd(dir, `git commit -m "push fix" && git push origin main 2>&1`), env: { PATH: bin.path } });
    expect(clean.exitCode).toBe(0);
  });

  test("two pushes in one command are both scanned", async () => {
    using home = myosHome("push-ref-two");
    const dir = twoBranches(home);
    using bin = sparsePath({ link: ["git"], stub: { gh: "echo PUBLIC" } });
    const r = await runHook(HOOK, { home, stdin: pushCmd(dir, "git push origin main && git -C . push origin feature"), env: { PATH: bin.path } });
    expect(r.exitCode).toBe(2);
  });

  test("a refspec that cannot be resolved scans every branch and tag", async () => {
    using home = myosHome("push-ref-glob");
    const dir = twoBranches(home);
    using bin = sparsePath({ link: ["git"], stub: { gh: "echo PUBLIC" } });
    const r = await runHook(HOOK, { home, stdin: pushCmd(dir, "git push origin 'refs/heads/*:refs/heads/*'"), env: { PATH: bin.path } });
    expect(r.exitCode).toBe(2);
  });

  test("a secret removed in a later commit is still found in the pushed branch's history", async () => {
    using home = myosHome("push-ref-history");
    const dir = repo(home, true);
    const git = gitIn(home, dir);
    home.write("Code/site/index.html", "<h1>clean now</h1>\n");
    git("add", ".");
    git("commit", "-qm", "scrub");
    using bin = sparsePath({ link: ["git"], stub: { gh: "echo PUBLIC" } });
    const r = await runHook(HOOK, { home, stdin: push(dir), env: { PATH: bin.path } });
    expect(r.exitCode).toBe(2);
    expect(r.stderr).toContain("IN HISTORY");
  });

  test("a URL as the remote is read for the repo", async () => {
    using home = myosHome("push-url");
    const dir = repo(home, true);
    gitIn(home, dir)("remote", "remove", "origin");
    const args = home.join("gh-args");
    using bin = sparsePath({ link: ["git"], stub: { gh: `echo "$@" > '${args}'; echo PUBLIC` } });
    const r = await runHook(HOOK, { home, stdin: pushCmd(dir, "git push https://github.com/harryf/elsewhere.git HEAD:main"), env: { PATH: bin.path } });
    expect(r.exitCode).toBe(2);
    expect(await Bun.file(args).text()).toContain("harryf/elsewhere");
  });
});

describe.skipIf(skipNoGit)("shared shapes with boundaries (lib/secret-shapes.ts)", () => {
  const body = (n: number) => "A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8S9t0".slice(0, n);
  const blocked = async (name: string, content: string) => {
    using home = myosHome(name);
    const dir = repo(home, content);
    using bin = sparsePath({ link: ["git"], stub: { gh: "echo PUBLIC" } });
    return (await runHook(HOOK, { home, stdin: push(dir), env: { PATH: bin.path } })).exitCode === 2;
  };

  for (const prefix of ["ghp", "gho", "ghs", "ghu"]) {
    test(`a ${prefix}_ token blocks`, async () => {
      expect(await blocked(`push-shape-${prefix}`, `token: ${[prefix, body(36)].join("_")}\n`)).toBe(true);
    });
  }

  test("a token directly after an escaped newline in a JSON string blocks", async () => {
    expect(await blocked("push-shape-escaped", `{"env":"A=1\\n${["ghp", body(36)].join("_")}"}\n`)).toBe(true);
  });

  test("a temporary AWS key id (ASIA) blocks", async () => {
    expect(await blocked("push-shape-asia", `id=${["ASIA", "ABCDEFGHIJKLMNOP"].join("")}\n`)).toBe(true);
  });

  test("Anti: the AWS shape inside a longer upper-case run is not a key", async () => {
    expect(await blocked("push-shape-aws-run", `blob=XX${FAKE_KEY}YYZZ\nother=${FAKE_KEY}QQ\n`)).toBe(false);
  });

  test("Anti: a GitHub prefix inside a longer word, or with a short body, is not a token", async () => {
    expect(await blocked("push-shape-gh-word", `x = toughp_${body(36)}\ny = ${["ghp", body(12)].join("_")}\n`)).toBe(false);
  });

  test("the hook holds no pattern list of its own", () => {
    const src = readFileSync(repoPath("payload/hooks/PublicPushGate.hook.ts"), "utf8");
    expect(src).toContain("./lib/secret-shapes");
    expect(src).not.toMatch(/AKIA|ghp_|xox\[/);
  });
});
