/**
 * LocalPage: the address Viewport.ts loads for what it was given. A web address passes through.
 * A local file (a bare path or a file: address) becomes the file: address of the real file, checked
 * to exist before any tab opens.
 *
 * The test tab opens a file: address only when the Interceptor extension in the test profile has
 * "Allow access to file URLs" switched on. Without it the browser refuses, and Viewport ends with
 * FILE_ACCESS_HINT. The other way is to serve the folder yourself (the project's own `bun start`,
 * or any static server you start and stop by hand) and give Viewport the http address.
 *
 * A library, not a command: Viewport.ts imports it.
 *
 * Provenance: stands in for LifeOS v10.0.311.1, skills/Interceptor/Tools/LocalPage.ts (MIT licence,
 * github.com/danielmiessler/LifeOS). Upstream served the file's folder on 127.0.0.1 from a child
 * process for the length of one run. myos ships no local server, so that part is cut and only the
 * reading of the argument is kept.
 */
import { realpathSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export interface LocalPage { url: string; local: boolean; path?: string }

export const FILE_ACCESS_HINT =
  'A file: page opens in the test tab only when the Interceptor extension in the test profile has "Allow access to file URLs" switched on ' +
  "(extensions page, Interceptor, Details). Switch it on once, or serve the folder yourself and pass the http address.";

/** A bare path is a local file too: absolute, ./ or ../ relative, or under ~/. */
const BARE_PATH = /^(\/|\.{1,2}\/|~\/)/;

export function localPage(arg: string, cwd: string = process.cwd(), home: string = process.env.HOME ?? ""): LocalPage {
  let url = arg;
  if (BARE_PATH.test(arg)) url = pathToFileURL(arg.startsWith("~/") ? resolve(home, arg.slice(2)) : resolve(cwd, arg)).href + (arg.endsWith("/") ? "/" : "");
  if (!/^file:/i.test(url)) return { url, local: false };
  const u = new URL(url);
  const given = fileURLToPath(u);
  let path: string;
  try { path = realpathSync(given); } catch { throw new Error(`LocalPage: no such file: ${given}`); }
  if (!statSync(path).isFile()) throw new Error(`LocalPage: ${path} is not a file`);
  return { url: `${pathToFileURL(path).href}${u.search}${u.hash}`, local: true, path };
}
