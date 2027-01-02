#!/usr/bin/env node
/**
 * stamp-updated.mjs v1.0.0: fills <meta name="updated"> from git when the site is published.
 *
 * The "updated" time an app shows must never be typed by hand. This runs in the
 * deploy workflow (full git history) and replaces the value in the published copy
 * with the time of the last commit that changed that file, in SAST (UTC+2).
 * Nothing is written back to the repository.
 *
 * A page opts in by having the tag with "set at publish" or an older date in it.
 * Other values (for example the __UPDATED__ template placeholder) are left alone.
 * The existing format is kept: ISO, date only, or "YYYY-MM-DD HH:MM SAST" (default).
 *
 *   node stamp-updated.mjs           stamp files in place (CI)
 *   node stamp-updated.mjs --check   only list what would change
 */
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const check = process.argv.includes("--check");
const git = (...a) => execFileSync("git", a, { encoding: "utf8", maxBuffer: 1 << 28 });
if (git("rev-parse", "--is-shallow-repository").trim() === "true") {
  console.error("stamp-updated: shallow clone, commit times would be wrong. Use fetch-depth: 0.");
  process.exit(1);
}
const TAG = /(<meta\s+name="updated"\s+content=")([^"]*)(")/i;
let n = 0;
for (const f of git("ls-files", "-z", "--", "*.html").split("\0").filter(Boolean)) {
  const html = readFileSync(f, "utf8");
  const m = html.match(TAG);
  if (!m || !(/^\d{4}-\d{2}-\d{2}/.test(m[2]) || m[2] === "set at publish")) continue;
  const secs = Number(git("log", "-1", "--format=%ct", "--", f).trim());
  if (!secs) continue;
  const s = new Date((secs + 7200) * 1000).toISOString(); // SAST wall clock
  const val = /^\d{4}-\d{2}-\d{2}T/.test(m[2]) ? s.slice(0, 19) + "+02:00"
    : /^\d{4}-\d{2}-\d{2}$/.test(m[2]) ? s.slice(0, 10)
    : s.slice(0, 16).replace("T", " ") + " SAST";
  if (val === m[2]) continue;
  console.log(`${f}: ${m[2]} -> ${val}`);
  if (!check) writeFileSync(f, html.replace(TAG, (_, a, b, c) => a + val + c));
  n++;
}
console.log(`stamp-updated: ${n} page(s) ${check ? "would change" : "stamped"}`);
