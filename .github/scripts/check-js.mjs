#!/usr/bin/env node
// Syntax check of every script the app ships: the inline <script> blocks of the HTML pages and the
// JavaScript sources. A syntax error in chasseur-local.html leaves the player with a blank window.
// No dependencies: `node .github/scripts/check-js.mjs`.
import { readFileSync, readdirSync, writeFileSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { join, relative, extname } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";

const roots = ["appli", "sources"];
const files = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if ([".html", ".js", ".mjs"].includes(extname(p))) files.push(p);
  }
};
roots.forEach(walk);
files.sort();

const tmp = mkdtempSync(join(tmpdir(), "check-js-"));
let failed = 0, checked = 0;
const check = (label, code, isModule) => {
  const f = join(tmp, `part-${checked}${isModule ? ".mjs" : ".cjs"}`);
  writeFileSync(f, code);
  const r = spawnSync(process.execPath, ["--check", f], { encoding: "utf8" });
  checked++;
  if (r.status !== 0) {
    failed++;
    console.error(`error: ${label}\n${(r.stderr || "").replaceAll(f, label)}`);
  }
};

for (const file of files) {
  const rel = relative(".", file);
  const text = readFileSync(file, "utf8");
  if (extname(file) !== ".html") { check(rel, text, extname(file) === ".mjs"); continue; }
  // inline scripts only; keep the line numbers by padding with the lines that come before the block
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(text))) {
    const attrs = m[1];
    if (/\bsrc\s*=/.test(attrs) || /type\s*=\s*["']?(application\/(ld\+)?json|text\/template)/i.test(attrs)) continue;
    const before = text.slice(0, m.index + m[0].indexOf(">") + 1).split("\n").length - 1;
    check(`${rel} (script at line ${before + 1})`, "\n".repeat(before) + m[2], /type\s*=\s*["']?module/i.test(attrs));
  }
}
rmSync(tmp, { recursive: true, force: true });
console.log(`${checked} script(s) checked, ${failed} error(s)`);
process.exit(failed ? 1 : 0);
