/**
 * Deadline runs a command and stops everything it started when the limit
 * passes. What matters: the command's own exit code comes through, the limit
 * kills the grandchildren too (exit 124), and a process the command leaves
 * behind does not outlive it.
 */

import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";

import { bunExe, repoPath, run, tempDir } from "../harness.ts";

const TOOL = "payload/MYOS/TOOLS/Deadline.ts";
const { parseDuration, EXIT_DEADLINE } = await import(repoPath(TOOL));

const cli = (args: string[]) => run([bunExe(), repoPath(TOOL), ...args]);

function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch { return false; }
}

async function pidFrom(file: string): Promise<number> {
  for (let i = 0; i < 50 && !existsSync(file); i++) await Bun.sleep(100);
  return Number(readFileSync(file, "utf8").trim());
}

describe("arguments", () => {
  test("durations are whole seconds or minutes", () => {
    expect(parseDuration("90s")).toBe(90_000);
    expect(parseDuration("20m")).toBe(1_200_000);
    for (const bad of ["", "0s", "5", "5h", "-1s", "1.5m"]) expect(parseDuration(bad)).toBeNull();
  });

  test("--help prints the usage and exits 0", async () => {
    const r = await cli(["--help"]);
    expect(r.exitCode).toBe(0);
    expect(r.stdout).toContain("Deadline.ts <N>m|<N>s -- <command>");
    expect(r.stdout).toContain("124");
  });

  test("a missing limit, separator or command is exit 2", async () => {
    for (const args of [[], ["5s"], ["5s", "--"], ["soon", "--", "true"], ["5s", "true"]]) {
      const r = await cli(args);
      expect(r.exitCode).toBe(2);
      expect(r.stderr).toContain("usage:");
    }
  });
});

describe("a command that ends in time", () => {
  test("its exit code and output come through", async () => {
    const r = await cli(["10s", "--", "sh", "-c", "echo out; exit 7"]);
    expect(r.exitCode).toBe(7);
    expect(r.stdout).toBe("out\n");
  });

  test("a command that cannot start is 127", async () => {
    const r = await cli(["10s", "--", "/nonexistent/program"]);
    expect(r.exitCode).toBe(127);
  });

  test("a process it leaves behind is stopped, and its own exit code kept", async () => {
    using dir = tempDir("deadline-orphan");
    const file = dir.join("pid");
    const r = await cli(["20s", "--", "sh", "-c", `sleep 60 & echo $! > ${file}; exit 3`]);
    expect(r.exitCode).toBe(3);
    expect(r.stderr).toContain("left 1 process(es) running");
    expect(alive(await pidFrom(file))).toBe(false);
  });
});

describe("a command that runs past the limit", () => {
  test("the whole tree is stopped and the exit is 124", async () => {
    using dir = tempDir("deadline-tree");
    const file = dir.join("pid");
    const started = Date.now();
    // sh starts a grandchild, records its pid and waits on it.
    const r = await cli(["1s", "--", "sh", "-c", `sleep 60 & echo $! > ${file}; wait`]);
    expect(r.exitCode).toBe(EXIT_DEADLINE);
    expect(EXIT_DEADLINE).toBe(124);
    expect(r.stderr).toContain("deadline: 1s passed");
    expect(Date.now() - started).toBeLessThan(10_000);
    expect(alive(await pidFrom(file))).toBe(false);
  });
});
