#!/usr/bin/env node
// The version number is written by hand in three places: the app (VERSION_APP, compared with the
// latest GitHub release to show the update banner), LISEZ-MOI.txt and README.md. They must agree,
// and a release tag must carry the same number. MAJOR.MINOR.PATCH is expected; MAJOR.MINOR still
// passes with a warning (the app compares versions part by part, so 4.3 and 4.3.0 are equal).
// `node .github/scripts/check-version.mjs [tag]` (tag defaults to GITHUB_REF_NAME when it starts with v).
import { readFileSync } from "node:fs";

const read = (f) => readFileSync(f, "utf8");
const found = {};
const grab = (file, re) => {
  const m = read(file).match(re);
  found[file] = m ? m[1] : null;
};
grab("appli/chasseur-local.html", /const VERSION_APP = "([^"]+)"/);
grab("appli/LISEZ-MOI.txt", /CHASSEUR DE SUCC\S+ ([\d.]+)/);
grab("README.md", /\*\*Version :\*\* ([\d.]+)/);

let failed = 0;
for (const [file, v] of Object.entries(found)) {
  if (!v) { console.error(`error: ${file}: version number not found`); failed++; }
}
const versions = [...new Set(Object.values(found).filter(Boolean))];
if (versions.length > 1) {
  console.error(`error: the version differs between files: ${Object.entries(found).map(([f, v]) => `${f}=${v}`).join(", ")}`);
  failed++;
}
const v = versions[0];
if (v && !/^\d+\.\d+(\.\d+)?$/.test(v)) { console.error(`error: "${v}" is not a version number`); failed++; }
else if (v && !/^\d+\.\d+\.\d+$/.test(v)) console.log(`::warning::version ${v} has no patch number: MAJOR.MINOR.PATCH (e.g. ${v}.0) is recommended`);

const ref = process.argv[2] || (process.env.GITHUB_REF_TYPE === "tag" ? process.env.GITHUB_REF_NAME : "");
if (ref) {
  const t = ref.replace(/^v/, "");
  if (t !== v) { console.error(`error: tag ${ref} does not match the version in the files (${v})`); failed++; }
}
console.log(`version ${v ?? "?"}${ref ? `, tag ${ref}` : ""}: ${failed ? "KO" : "ok"}`);
process.exit(failed ? 1 : 0);
