#!/usr/bin/env node
// Checks .chasseur guide files and guides-ia/index.json before they reach the players.
// Every installed app reads guides-ia/ straight from the main branch, so a broken file there
// breaks the AI library for everyone. No dependencies: `node .github/scripts/check-guides.mjs [files...]`.
// Without arguments it checks guides-ia/*.chasseur and guides-ia/index.json.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, basename } from "node:path";

const errors = [];
const warnings = [];
const err = (file, msg) => errors.push(`${file}: ${msg}`);
const warn = (file, msg) => warnings.push(`${file}: ${msg}`);

const KEY = /^(a\d{1,10}|n-[a-z0-9-]{1,70})$/; // same rule as importData() in the app
const STEP_KINDS = new Set(["log", "item", "choice", "ach", "warn", "step"]);
const FIABILITE = new Set(["sure", "probable", "doute"]);
const TYPES = new Set(["autre", "collection", "histoire"]);
const isStr = (v) => typeof v === "string";
const isBool = (v) => typeof v === "boolean";
const isHttps = (v) => isStr(v) && /^https:\/\/[^\s]+$/.test(v);

function readJson(file) {
  let txt;
  try { txt = readFileSync(file, "utf8"); } catch (e) { err(file, `unreadable: ${e.message}`); return null; }
  if (txt.charCodeAt(0) === 0xfeff) txt = txt.slice(1);
  try { return JSON.parse(txt); } catch (e) { err(file, `invalid JSON: ${e.message}`); return null; }
}

// Shared guides are untrusted data: refuse anything that looks like markup or script.
function scanStrings(file, value, path = "$") {
  if (isStr(value)) {
    if (/<\s*script|javascript:|<\s*iframe|\son[a-z]+\s*=/i.test(value)) err(file, `${path}: markup or script-like text`);
    return;
  }
  if (Array.isArray(value)) { value.forEach((v, i) => scanStrings(file, v, `${path}[${i}]`)); return; }
  if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) scanStrings(file, v, `${path}.${k}`);
}

function checkMedias(file, medias, where) {
  if (medias === undefined) return;
  if (!Array.isArray(medias)) { err(file, `${where}.medias must be an array`); return; }
  medias.forEach((m, i) => {
    if (!m || typeof m !== "object") { err(file, `${where}.medias[${i}] must be an object`); return; }
    if (m.url !== undefined && !isHttps(m.url)) err(file, `${where}.medias[${i}].url must be https`);
    if (m.video !== undefined && !isHttps(m.video)) err(file, `${where}.medias[${i}].video must be https`);
    if (m.url === undefined && m.video === undefined && m.frame === undefined) err(file, `${where}.medias[${i}] has no url, video or frame`);
  });
}

function checkGuide(file) {
  const d = readJson(file);
  if (!d) return null;
  if (d.chasseur !== 1) err(file, "chasseur must be 1");
  if (!KEY.test(String(d.key))) err(file, `key "${d.key}" is not accepted by the app`);
  if (basename(file) !== `${d.key}.chasseur`) warn(file, `file name differs from key "${d.key}.chasseur"`);
  if (!isStr(d.name) || !d.name.trim()) err(file, "name is missing");
  if (d.appid !== undefined && (!Number.isInteger(d.appid) || d.appid <= 0)) err(file, "appid must be a positive integer");
  if (Number.isInteger(d.appid) && d.key !== `a${d.appid}`) err(file, `key must be a${d.appid}`);
  if (d.logo !== undefined && !isHttps(d.logo)) err(file, "logo must be https");

  const g = d.guide;
  if (!g || typeof g !== "object") { err(file, "guide is missing"); return d; }
  if (!Array.isArray(g.succes) || !g.succes.length) { err(file, "guide.succes must be a non-empty array"); return d; }

  const etapes = new Set();
  if (g.etapes !== undefined) {
    if (!Array.isArray(g.etapes)) err(file, "guide.etapes must be an array");
    else g.etapes.forEach((e, i) => {
      if (!isStr(e?.id) || !e.id) err(file, `guide.etapes[${i}].id is missing`);
      else if (etapes.has(e.id)) err(file, `guide.etapes id "${e.id}" is duplicated`);
      else etapes.add(e.id);
      if (!isStr(e?.nom)) err(file, `guide.etapes[${i}].nom must be a string`);
    });
  }
  for (const k of ["debut"]) if (g[k] !== undefined && (!Array.isArray(g[k]) || !g[k].every(isStr))) err(file, `guide.${k} must be an array of strings`);
  if (g.plan !== undefined && !Array.isArray(g.plan)) err(file, "guide.plan must be an array");
  if (g.sources !== undefined) {
    if (!Array.isArray(g.sources)) err(file, "guide.sources must be an array");
    else g.sources.forEach((s, i) => { if (!isHttps(s?.url)) err(file, `guide.sources[${i}].url must be https`); });
  }

  const apis = new Set();
  g.succes.forEach((s, i) => {
    const w = `guide.succes[${i}]`;
    if (!isStr(s?.api) || !s.api) { err(file, `${w}.api is missing`); return; }
    if (apis.has(s.api)) err(file, `${w}.api "${s.api}" is duplicated`);
    // the app lowercases Steam API names when it reads a profile: "RippedOnTheInside" would never be ticked
    // and the game would show every achievement twice
    if (s.api !== s.api.toLowerCase()) err(file, `${w}.api "${s.api}" must be lowercase, as the app reads Steam API names`);
    apis.add(s.api);
    if (!isStr(s.nom)) err(file, `${w}.nom must be a string`);
    if (s.etape && etapes.size && !etapes.has(s.etape)) err(file, `${w}.etape "${s.etape}" is not in guide.etapes`);
    for (const b of ["ratable", "conditionnel", "collectible", "online"]) if (s[b] !== undefined && !isBool(s[b])) err(file, `${w}.${b} must be a boolean`);
    if (s.fiabilite !== undefined && !FIABILITE.has(s.fiabilite)) err(file, `${w}.fiabilite "${s.fiabilite}" is unknown`);
    if (s.type !== undefined && !TYPES.has(s.type)) err(file, `${w}.type "${s.type}" is unknown`);
    if (s.dlc !== undefined && s.dlc !== null && !isStr(s.dlc)) err(file, `${w}.dlc must be null or a string`);
    for (const t of ["comment", "piege", "rattrapage"]) if (s[t] !== undefined && !isStr(s[t])) err(file, `${w}.${t} must be a string`);
    if (s.src != null && s.src !== "" && !isHttps(s.src)) err(file, `${w}.src must be https`);
    checkMedias(file, s.medias, w);
  });

  const so = d.soluce;
  if (so !== undefined && so !== null) {
    for (const k of ["avant", "doutes"]) if (so[k] !== undefined && (!Array.isArray(so[k]) || !so[k].every(isStr))) err(file, `soluce.${k} must be an array of strings`);
    if (!Array.isArray(so.chapitres)) err(file, "soluce.chapitres must be an array");
    else so.chapitres.forEach((c, ci) => {
      const w = `soluce.chapitres[${ci}]`;
      if (!isStr(c?.nom)) err(file, `${w}.nom must be a string`);
      if (!Array.isArray(c?.etapes)) { err(file, `${w}.etapes must be an array`); return; }
      c.etapes.forEach((e, si) => {
        const ws = `${w}.etapes[${si}]`;
        if (e?.zone !== undefined) { if (!isStr(e.zone)) err(file, `${ws}.zone must be a string`); return; }
        if (!STEP_KINDS.has(e?.k)) err(file, `${ws}.k "${e?.k}" is unknown`);
        if (!isStr(e?.nom)) err(file, `${ws}.nom must be a string`);
        if (e?.d !== undefined && !isStr(e.d)) err(file, `${ws}.d must be a string`);
        if (e?.k === "ach" && e.api && !apis.has(e.api)) err(file, `${ws}.api "${e.api}" is not in guide.succes`);
        checkMedias(file, e?.medias, ws);
      });
    });
  }
  scanStrings(file, d);
  return d;
}

function checkIndex(dir) {
  const file = join(dir, "index.json");
  const idx = readJson(file);
  if (!idx) return;
  if (!Array.isArray(idx.guides)) { err(file, "guides must be an array"); return; }
  const listed = new Set();
  idx.guides.forEach((e, i) => {
    const w = `guides[${i}]`;
    if (!KEY.test(String(e?.key))) { err(file, `${w}.key "${e?.key}" is invalid`); return; }
    if (listed.has(e.key)) err(file, `${w}.key "${e.key}" is listed twice`);
    listed.add(e.key);
    const f = join(dir, `${e.key}.chasseur`);
    if (!existsSync(f)) { err(file, `${w}: ${e.key}.chasseur does not exist`); return; }
    const d = readJson(f);
    if (!d) return;
    if (e.appid !== d.appid) err(file, `${w}.appid ${e.appid} differs from the file (${d.appid})`);
    if (Array.isArray(d.guide?.succes) && e.nb !== d.guide.succes.length) err(file, `${w}.nb ${e.nb} differs from the file (${d.guide.succes.length} achievements)`);
    if (e.logo !== undefined && !isHttps(e.logo)) err(file, `${w}.logo must be https`);
  });
  for (const f of readdirSync(dir)) if (f.endsWith(".chasseur") && !listed.has(f.slice(0, -9))) err(file, `${f} is not listed in index.json`);
  scanStrings(file, idx);
  checkTools(dir, listed);
}

// guides-ia/outils.json (optional): games for which a dedicated tool is recommended instead of a guide
function checkTools(dir, listed) {
  const file = join(dir, "outils.json");
  if (!existsSync(file)) return;
  const d = readJson(file);
  if (!d) return;
  if (!Array.isArray(d.outils)) { err(file, "outils must be an array"); return; }
  const seen = new Set();
  d.outils.forEach((o, i) => {
    const w = `outils[${i}]`;
    if (!Number.isInteger(o?.appid) || o.appid <= 0) err(file, `${w}.appid must be a positive integer`);
    else if (seen.has(o.appid)) err(file, `${w}.appid ${o.appid} is listed twice`);
    else seen.add(o.appid);
    if (!isStr(o?.nom) || !o.nom.trim()) err(file, `${w}.nom is missing`);
    if (!isHttps(o?.url)) err(file, `${w}.url must be https`);
    if (o?.texte !== undefined && !isStr(o.texte)) err(file, `${w}.texte must be a string`);
    if (listed.has(`a${o?.appid}`)) warn(file, `${w}: a${o.appid} also has an AI guide`);
  });
  scanStrings(file, d);
}

const args = process.argv.slice(2);
let count = 0;
if (args.length) {
  for (const f of args) { checkGuide(f); count++; }
} else {
  const dir = "guides-ia";
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".chasseur")).sort()) { checkGuide(join(dir, f)); count++; }
  checkIndex(dir);
}
for (const w of warnings) console.warn(`warning: ${w}`);
for (const e of errors) console.error(`error: ${e}`);
console.log(`${count} guide file(s) checked, ${errors.length} error(s), ${warnings.length} warning(s)`);
process.exit(errors.length ? 1 : 0);
