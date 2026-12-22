#!/usr/bin/env bun
/**
 * A stand-in `interceptor` for Viewport.test.ts: one test window (1500 px wide, 800 px of page at 100%),
 * tabs, zoom kept per host, and canned answers for the scripts Viewport runs in the page. State lives in
 * STUB_STATE (JSON), every call is appended to STUB_LOG. No browser is involved.
 *
 * Knobs: STUB_BLANK=1 saves a flat screenshot, STUB_ERROR_PAGE=1 makes the page an error page.
 */
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { makePng } from "./png.ts";

const argv = process.argv.slice(2);
appendFileSync(process.env.STUB_LOG!, JSON.stringify(argv) + "\n");

if (argv[0] === "--version") { console.log("interceptor 2.1.11 (stub, 2026-01-01)"); process.exit(0); }
if (argv[0] === "contexts") { console.log("[id] \u2192 contexts\n  interceptor-test"); process.exit(0); }

interface Tab { id: number; url: string; active: boolean }
interface State { tabs: Tab[]; zoom: Record<string, number>; next: number }
const FILE = process.env.STUB_STATE!;
const state: State = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : { tabs: [{ id: 10, url: "https://start.example/", active: true }], zoom: {}, next: 11 };
const save = () => writeFileSync(FILE, JSON.stringify(state));
const ok = (data: unknown = null, extra: Record<string, unknown> = {}) => { save(); console.log(JSON.stringify({ success: true, data, ...extra })); process.exit(0); };
const bad = (error: string) => { console.log(JSON.stringify({ success: false, error })); process.exit(1); };

const value = (name: string) => { const i = argv.indexOf(name); return i > -1 ? argv[i + 1] : undefined; };
if (value("--context") !== "interceptor-test") bad("stub: every call must name the pinned test context");
const tab = (id: unknown) => state.tabs.find((t) => t.id === Number(id)) ?? bad(`no tab ${id}`) as never;
const host = (t: Tab) => { try { return new URL(t.url).host; } catch { return ""; } };
const zoomOf = (t: Tab) => state.zoom[host(t)] ?? 1;

const [verb, sub] = argv;
if (verb === "window" && sub === "list") ok([{ id: 1, type: "normal", left: 0, top: 0, width: 1500, height: 900, focused: false, tabs: state.tabs.map((t) => ({ id: t.id, active: t.active })) }]);
if (verb === "window") bad("stub: Viewport must never open, move, resize, focus or close a window");
if (verb === "tabs") ok(state.tabs);
if (verb === "tab" && sub === "new") { const t = { id: state.next++, url: argv[2]!, active: false }; state.tabs.push(t); ok({ tabId: t.id, windowId: 1 }); }
if (verb === "tab" && sub === "switch") { const t = tab(argv[2]); for (const x of state.tabs) x.active = x === t; ok(); }
if (verb === "tab" && sub === "keepalive") { tab(argv[2]); ok({ keepalive: true }); }
if (verb === "tab" && sub === "close") { const t = tab(argv[2]); state.tabs = state.tabs.filter((x) => x !== t); ok(); }
if (verb === "navigate") { tab(value("--tab")).url = argv[1]!; ok(); }
if (verb === "raw") {
  const action = JSON.parse(argv[1]!);
  const t = tab(action.tabId);
  if (action.type === "tab_zoom_get") ok({ zoom: zoomOf(t) });
  if (action.type === "tab_zoom_set") { if (action.zoom === 0) delete state.zoom[host(t)]; else state.zoom[host(t)] = action.zoom; ok(); }
  bad(`stub: unknown raw action ${action.type}`);
}
if (verb === "eval") {
  const js = argv[1]!, t = tab(value("--tab"));
  const w = Math.round(1500 / zoomOf(t)), h = Math.round(800 / zoomOf(t));
  if (js.includes("__f")) ok({ probed: true, innerWidth: w });
  if (js.includes("min-width: 0px")) ok({ rewritten: 2, unreadable: 0 });
  if (js.includes("viewport-render-state")) ok(process.env.STUB_ERROR_PAGE ? { status: 500, error: true, text: "Internal Server Error", loading: [], resources: 1 } : { status: 200, error: false, text: "hello", loading: [], resources: 3 });
  if (js.includes("__viewport_flat_backdrop")) ok();
  if (js.includes("requestAnimationFrame")) ok({ visibility: "visible", rafTicksPerSecond: 60 });
  if (js.includes("document.readyState")) ok({ rs: "complete", href: t.url });
  if (js.includes("document.fonts")) ok(0);
  if (js.includes("scrollbarWidth")) ok("none");
  if (js === "location.href") ok(t.url);
  if (js === "innerWidth") ok(w);
  if (js === "innerHeight") ok(h);
  if (js === "1") ok(1);
  if (js === "document.documentElement.scrollHeight") ok(2000);
  if (js === "({w: innerWidth, h: innerHeight})") ok({ w, h });
  bad(`stub: no answer for eval ${js.slice(0, 60)}`);
}
if (verb === "screenshot") {
  const file = join(process.cwd(), "stub-shot.png");
  writeFileSync(file, makePng(64, 48, 6, (x, y) => (process.env.STUB_BLANK ? [255, 255, 255, 255] : [(x * 4) % 256, (y * 5) % 256, (x + y) % 2 ? 0 : 255, 255])));
  ok(null, { filePath: file });
}
bad(`stub: unknown verb ${argv.join(" ")}`);
