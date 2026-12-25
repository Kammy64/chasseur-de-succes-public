/* ---------- Moteur sans IA (version publique) ----------
   Lit les guides de la communauté Steam (+ 1 ou 2 pages web), les découpe en lignes, retrouve le passage de chaque succès,
   repère ratables / conditions / en ligne / DLC avec des mots-clés, prend les chapitres d'un guide « soluce » pour l'ordre
   et la soluce pas à pas à cocher, puis traduit le tout en français (Google Traduction, sans clé).
   Inséré dans la page publique par fabriquer-version-publique.py ; testable seul dans Node (outils/test-moteur.mjs).
   Besoin : curl(url) → texte, logBusy(texte), norm(), htmlText(), unent(), safeUrl(), youtubeSearch(). */

const MOT = {
  // a guide not in English/French can't be read well by the keywords
  langueEtrangere: /\[(ita|it|rus|ru|pt|pt-br|br|esp|es|de|ger|cn|chs|cht|jp|kr|pl|tr|ua|cz|hu)\]|\b(guia|guida|руковод|гайд|anleitung|poradnik|rehber|攻略|指南)\b|[Ѐ-ӿ぀-ヿ一-鿿가-힯]/i,
  ratable: /\bmissable\b|\bmissed\b|can be missed|easy to miss|point of no return|no[t]? (?:be )?(?:able to )?(?:go|come|return|get) back|can(?:no|')t (?:go|come|return|get) back|no going back|before (?:you )?(?:leav|finish|complet|end|exit|progress)\w*|permanently (?:miss|lock|clos)\w*|lock(?:ed|s)? (?:you )?out|only (?:one|1) chance|one[- ]time|cannot be obtained later|won'?t be able to|ratable|manquable|point de non-retour/i,
  pasRatable: /\b(?:not|isn'?t|aren'?t|never|non)[ -](?:be )?missable|can(?:no|')t be missed|unmissable|cannot miss|can'?t miss|impossible to miss|nothing (?:is )?missable|no missables?|pas ratable|aucun (?:succès )?ratable/gi,
  condition: /\b(?:hard(?:est)?|nightmare|insane|expert|legendary|hardcore|survivor|veteran|brutal) (?:mode|difficulty)|\bon (?:hard|nightmare|insane|expert|legendary|hardcore|veteran)\b|without (?:dying|taking (?:any )?damage|getting hit|being (?:seen|detected|spotted)|killing|saving|using|upgrad\w+)|\bno (?:damage|deaths?|kills?|saves?|upgrades?)\b|deathless|permadeath|speed ?run|\bunder \d+ ?(?:min|minutes|hours|h)\b|in (?:less|under) than \d+|separate (?:play ?through|run|save)|second play ?through|new game ?\+|\bng ?\+/i,
  enLigne: /\b(?:play|win|complete|finish)\w* (?:\w+ )?(?:online|ranked)|online (?:match|game|mode|lobby|co-?op|multiplayer|session)|multiplayer (?:match|game|mode|session)|\branked\b|matchmaking|\bpvp\b|leaderboards?/i,
  // said by the guides about an achievement: it can't be done alone/offline (RE6 Siege, Predator…)
  enLigneSeul: /online[- ]only|requires? (?:an? )?(?:internet connection|online (?:play|connection|access|partner))|can(?:no|')t be (?:played|done|earned|obtained|unlocked) (?:alone|solo|offline)|(?:find|need|get) (?:a |another )?boost(?:ing)? (?:partner|buddy|group)|boost(?:ing)? (?:partner|session|group)|player[- ]controlled|other players online|dead (?:servers?|multiplayer|online)|servers? (?:are |were )?(?:shut ?down|offline|closed)/i,
  // an achievement that doesn't unlock as it should (patch, known bug) — said by the guides
  bug: /\b(?:bugged|glitched|buggy|bugu[ée]|bugg[ée]|bogu[ée])\b|(?:achievement|trophy|it) (?:is|was|seems|appears|has been|may be|might be|can be)(?: to be)? (?:currently |still |often )?(?:broken|bugged|glitched)|\bbroken for (?:many|some|a lot|most)|known (?:bug|issue|glitch)|\b(?:a|this|the) (?:bug|glitch)\b|patched out|\bdowngrad\w+|(?:does ?n[o']t|did ?n[o']t|won'?t|may not|might not|will not|fails? to) (?:always |properly |correctly )?(?:unlock|pop|trigger|register)\b(?! (?:if|unless|until|when|before|after))|not (?:unlocking|popping|registering)/i,
  rattrapage: /chapter (?:select|replay)|episode select|level select|replay|new game ?\+|\bng ?\+|reload|another play ?through|second play ?through|manual save|save before|backup/i,
  chapitre: /^(?:\d{1,2}\s*[.):-]\s+|\[?\d{1,2}\]\s+)|\b(?:chapter|chap\.?|episode|ep\.?|act|part|mission|level|stage|day|night|world|area|zone|region|step|phase|quest|tape|book|chapitre|épisode|acte|partie|niveau|jour|monde|étape)\s*(?:[ivxlc]+|\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten)\b|\b(?:prologue|epilogue|épilogue|finale|interlude)\b/i,
  conseil: /before (?:you )?start|recommend|important|\bnote\b|\btip\b|make sure|first of all|don'?t forget|keep in mind|chapter select|you can replay|difficulty|saves?\b|autosave/i,
  objet: /\b(?:collectibles?|documents?|letters?|notes?|journal|diary|logs?|audio ?logs?|recordings?|tapes?|chests?|keys?|items?|pick(?:s|ed)? up|grab|collect|souvenirs?|toys?|cards?|figurines?|relics?|artifacts?|secrets?|treasures?|photos?|postcards?|gems?|coins?|feathers?)\b/i,
  choix: /\b(?:choose|choice|select|option|dialog(?:ue)?|reply|answer|respond|say|tell him|tell her|pick (?:the|either)|decide|decision|QTE)\b/i,
  // filler: "A bloodhound is a breed of dog…", "The word cat generally refers to…"
  definition: /^(?:an?\s+|the\s+)?(?:word\s+|term\s+)?["“'‘]?[\w'’ -]{2,40}["”'’]?\s+(?:is|are)\s+(?:a|an|the)\s+(?:\w+\s+){0,2}(?:type|kind|breed|species|variety|form|group|term|word|pattern|piece|symbol|motif)\b|\bthe (?:word|term)\b[^.]{0,40}\b(?:refers? to|means|describes)\b|^(?:an?\s+|the\s+)?[\w'’ -]{2,30}\s+(?:generally |usually |commonly )?refers? to\b/i,
  temps: /^\(?((?:\d{1,2}:)?\d{1,2}:\d{2})\)?\s*[-–—:|•]?\s*/,
  sitesBloques: /(?:trueachievements|xboxachievements|playstationtrophies|steamhunters|completionist|pcgamingwiki|exophase|facebook|twitter|x\.com|reddit|youtube|tiktok|instagram|pinterest|fandom\.com\/wiki\/Special|amazon|ebay|store\.steampowered|g2a|instant-gaming|acheev|steamvault|achievementstats|steamachievements|astats|metagamerscore)\./i,
};

// ---- 1. Reading a page into lines: {t: text, h: heading level (0 = text), m: [{url} | {url, video}]} ----
function htmlLignes(html, base, steam) {
  const medias = [];
  // no line break: a picture inside a paragraph must not cut its sentence in two (it joins that line)
  const mark = (m) => { medias.push(m); return ` [[M${medias.length - 1}]] `; };
  const abs = (u) => { try { return safeUrl(new URL(unent(u), base).href); } catch { return null; } };
  const yt = (id) => mark({ url: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, video: `https://www.youtube.com/watch?v=${id}` });
  let s = html
    .replace(/<(script|style|noscript|svg|form|nav|header|footer|aside|button|select)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    // Steam guide video, YouTube players
    .replace(/<div[^>]*sharedFilePreviewYouTubeVideo[^>]*id="([\w-]{11})"[^>]*>/gi, (_, id) => yt(id))
    .replace(/<iframe[^>]*youtube(?:-nocookie)?\.com\/embed\/([\w-]{11})[^>]*>/gi, (_, id) => yt(id))
    .replace(/<a[^>]*href="https?:\/\/(?:www\.)?(?:youtube\.com\/watch\?v=|youtu\.be\/)([\w-]{11})[^"]*"[^>]*>/gi, (tag, id) => yt(id) + tag)
    .replace(/<img\b[^>]*>/gi, (tag) => {
      const attr = (n) => (tag.match(new RegExp(`\\s${n}="([^"]+)"`, "i")) || [])[1];
      const raw = attr("data-lazy-src") || attr("data-src") || attr("data-original") || attr("src") || "";
      if (!raw.trim() || raw.startsWith("data:")) return " ";
      const v = unent(raw).match(/youtube(?:-nocookie)?\.com\/embed\/([\w-]{11})|i\.ytimg\.com\/vi\/([\w-]{11})/);
      if (v) return yt(v[1] || v[2]);
      const src = abs(raw);
      if (!src || /\.svg(\?|$)|logo|avatar|gravatar|emoji|icon|sprite|badge|banner|\/ads?\/|pixel|spacer|1x1/i.test(src)) return " ";
      if (steam && /imw=1\d\d&/.test(src)) return " ";   // small Steam previews: achievement icons
      const w = Number(attr("width")) || 0, hh = Number(attr("height")) || 0;
      if ((w && w < 200) || (hh && hh < 120)) return " ";
      return mark({ url: src });
    })
    .replace(/<div[^>]*class="[^"]*bb_h1[^"]*"[^>]*>/gi, "\n§H2§").replace(/<div[^>]*class="[^"]*bb_h2[^"]*"[^>]*>/gi, "\n§H3§").replace(/<div[^>]*class="[^"]*bb_h3[^"]*"[^>]*>/gi, "\n§H4§")
    .replace(/<h([1-5])\b[^>]*>/gi, (_, n) => `\n§H${Math.min(5, Number(n) + 1)}§`).replace(/<\/h[1-5]>/gi, "\n")
    .replace(/<li\b[^>]*>/gi, "\n• ")
    .replace(/<br\s*\/?>|<\/(?:p|div|li|tr|blockquote|ul|ol|table)>|<(?:p|tr|ul|ol|table|blockquote)\b[^>]*>/gi, "\n")
    .replace(/<\/t[dh]>/gi, " | ")
    .replace(/<[^>]+>/g, "");
  s = unent(s).replace(/&nbsp;|&#160;/g, " ").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&[a-z]+;/gi, " ");
  const out = [];
  for (let raw of s.split("\n")) {
    let h = 0;
    raw = raw.replace(/§H(\d)§/g, (_, n) => { h = h || Number(n); return ""; });
    const m = [];
    raw = raw.replace(/\[\[M(\d+)\]\]/g, (_, k) => { m.push(medias[Number(k)]); return " "; });
    // bare links (a video link already became a video above)
    const t = raw.replace(/https?:\/\/\S+/g, " ").replace(/[ \t ]+/g, " ").trim();
    if (!t && !m.length) continue;
    if (!t && m.length && out.length) { out[out.length - 1].m.push(...m); continue; }   // a picture goes with the line above it
    // punctuation left alone on a line: its picture goes with the line above
    if (/^[|•\s.,;:-]+$/.test(t)) { if (m.length && out.length) out[out.length - 1].m.push(...m); continue; }
    out.push({ t, h: t ? h : 0, m });
  }
  return out;
}

// A Steam community guide: one level-1 heading per section
function lireGuideSteam(html, id) {
  const titre = htmlText((html.match(/<div class="workshopItemTitle">([\s\S]*?)<\/div>/) || [])[1] || "Guide Steam " + id);
  const lignes = [];
  const parts = html.split(/<div class="subSection detailBox"[^>]*>/).slice(1);
  for (const p of parts) {
    const t = htmlText((p.match(/<div class="subSectionTitle">([\s\S]*?)<\/div>/) || [])[1] || "");
    const a = p.indexOf('<div class="subSectionDesc">');
    let body = a >= 0 ? p.slice(a + 28) : "";
    const end = body.search(/<div class="commentthread_area"|<div id="-1">/);
    if (end >= 0) body = body.slice(0, end);
    if (t) lignes.push({ t, h: 1, m: [] });
    lignes.push(...htmlLignes(body, "https://steamcommunity.com/", true));
  }
  return { titre, url: `https://steamcommunity.com/sharedfiles/filedetails/?id=${id}`, type: "steam", lignes };
}

// Any web page: its main text (article / entry-content if there is one)
function lirePageWeb(html, url) {
  const titre = htmlText((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || url).replace(/\s*[|–-]\s*[^|–-]+$/, "");
  let body = html;
  const art = html.match(/<article\b[\s\S]*<\/article>/i);
  const ent = html.indexOf("entry-content");
  if (art && art[0].length > 3000) body = art[0];
  else if (ent > 0) body = html.slice(html.lastIndexOf("<", ent));
  body = body.replace(/<div[^>]*class="[^"]*(?:comment|related|sidebar|share|newsletter|widget|menu|cookie)[^"]*"[\s\S]*?<\/div>/gi, " ");
  return { titre, url, type: "web", lignes: htmlLignes(body, url, false) };
}

// ---- 2. Finding the sources ----
// a guide for another episode posted on this game's page ("Blasphemous 2" guide on Blasphemous): game name followed by a number the game doesn't have
function autreEpisode(titre, jeu) {
  const n = norm(jeu), t = " " + norm(titre) + " ";
  if (!n) return false;
  const i = t.indexOf(" " + n + " ");
  if (i < 0) return false;
  return /^(?:\d{1,2}|ii|iii|iv|vi|zero)$/.test(t.slice(i + n.length + 2).split(" ")[0]);
}
async function chercherGuidesSteam(appid, jeu = "") {
  const vus = new Map();
  for (const q of ["achievement", "100%", "walkthrough"]) {
    const liste = await listeGuidesSteam(appid, q).catch(() => []);
    let rang = 0;
    for (const { id, titre } of liste) {
      rang++;
      if (vus.has(id) || MOT.langueEtrangere.test(titre) || autreEpisode(titre, jeu)) continue;
      vus.set(id, { id, titre, rang, q });
    }
    if (steamMasque) { logBusy(STEAM_MASQUE); break; }
  }
  const all = [...vus.values()];
  // the best rated "achievements / 100%" guide, then the best "walkthrough / collectibles" one, then one more
  const sc = (g, rx) => (rx.test(g.titre) ? 10 : 0) - g.rang;
  const pick = [];
  const add = (g) => { if (g && !pick.includes(g)) pick.push(g); };
  add([...all].sort((a, b) => sc(b, /achiev|100 ?%|trophy|trophies|succès|complet/i) - sc(a, /achiev|100 ?%|trophy|trophies|succès|complet/i))[0]);
  add([...all].sort((a, b) => sc(b, /walkthrough|soluce|collectib|all .* locations|step by step|pas à pas/i) - sc(a, /walkthrough|soluce|collectib|all .* locations|step by step|pas à pas/i))[0]);
  for (const g of all) if (pick.length < 3) add(g);
  return pick;
}
async function chercherWeb(q, n = 6) {
  const html = await curl("https://html.duckduckgo.com/html/?q=" + encodeURIComponent(q)).catch(() => "");
  const snips = [...html.matchAll(/class="result__snippet"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => htmlText(m[1]));
  const seen = new Set();
  return [...html.matchAll(/class="result__a" href="[^"]*?uddg=([^&"]+)[^"]*">([\s\S]*?)<\/a>/g)].map((m, i) => {
    let url = ""; try { url = decodeURIComponent(m[1]); } catch {}
    return { titre: htmlText(m[2]), url, extrait: (snips[i] || "").slice(0, 200) };
  }).filter((r) => safeUrl(r.url) && !MOT.sitesBloques.test(r.url) && !seen.has(r.url) && seen.add(r.url)).slice(0, n);
}
// the same Steam guide under several urls (?id=…, ?l=brazilian&id=…)
const idGuide = (url) => (String(url).match(/steamcommunity\.com\/sharedfiles\/filedetails\/?\?(?:[^#]*&)?id=(\d+)/) || [])[1];
const memePage = (a, b) => a === b || (!!idGuide(a) && idGuide(a) === idGuide(b));
async function lireUrl(url) {
  const id = idGuide(url);
  const html = await curl(id ? `https://steamcommunity.com/sharedfiles/filedetails/?id=${id}` : url);
  const src = id ? lireGuideSteam(html, id) : lirePageWeb(html, url);
  const n = src.lignes.reduce((t, l) => t + l.t.length, 0);
  if (n < 800) throw new Error("page vide ou bloquée");
  return src;
}

// ---- 3. One achievement in one source: the line that names it, and the passage after it ----
const cleNom = (s) => " " + norm(String(s || "").replace(/["“”«»]/g, "")) + " ";
function trouverSucces(src, noms, autres, jeu = "") {
  const cles = [...new Set(noms.map(cleNom).filter((k) => k.trim().length >= 3))];
  if (!cles.length) return null;
  const nomJeu = cleNom(jeu);
  const L = src.lignes, cands = [];
  // a page about this one achievement ("How to get X (even though it's bugged)"): the whole page is its passage
  const titre = cleNom(src.titre);
  const nomme = (k) => k !== nomJeu && k.trim().length >= 5 && titre.includes(k);
  if (cles.some(nomme) && !autres.some((o) => !cles.includes(o) && nomme(o)) && L.reduce((t, l) => t + l.t.length, 0) < 20000)
    return { sc: 20, i: 0, lignes: L.filter((l) => l.t), dlc: null, dedie: true };
  L.forEach((l, i) => {
    const n = " " + norm(l.t) + " ";
    const k = cles.find((c) => n.includes(c));
    if (!k) return;
    if (k === nomJeu && n !== k) return;   // achievement named like the game: only a line with just its name
    const court = n.length <= k.length + 28;
    let sc = l.h && n.length <= k.length + 40 ? 10 : court ? 8 : l.h ? 5 : 2;
    if (n.startsWith(k) || n.replace(/^ (\d+ )+/, " ").startsWith(k)) sc += 3;
    if (k.trim().length < 6 && sc < 8) return;   // a short name inside a sentence: too likely a common word
    cands.push({ i, sc, k });
  });
  if (!cands.length) return null;
  const passage = (c) => {
    const start = L[c.i], fin = [];
    if (c.sc < 8) return [start];   // named in a sentence: just that sentence
    let n = 0;
    for (let j = c.i + 1; j < L.length && fin.length < 25 && n < 2600; j++) {
      const l = L[j];
      if (l.h && (!start.h || l.h <= start.h || l.h <= 2)) break;
      const nl = " " + norm(l.t) + " ";
      if (nl.length <= 70 && autres.some((o) => o !== c.k && nl.includes(o))) break;   // next achievement's title
      fin.push(l); n += l.t.length;
    }
    return fin;
  };
  let best = null;
  for (const c of cands.sort((x, y) => y.sc - x.sc).slice(0, 6)) {
    c.lignes = passage(c);
    const len = c.lignes.reduce((t, l) => t + l.t.length, 0);
    c.note = c.sc + Math.min(len / 300, 3) - (len < 40 ? 6 : 0);
    if (!best || c.note > best.note) best = c;
  }
  // DLC: the nearest big heading above says so
  let dlc = null;
  for (let j = best.i; j >= 0; j--) if (L[j].h && L[j].h <= 2) { if (/\bDLC\b|downloadable/i.test(L[j].t)) dlc = L[j].t.replace(/^\W+|\W+$/g, "").slice(0, 60); break; }
  return { sc: best.note, i: best.i, lignes: best.lignes, dlc };
}

// Clean text of a passage, without the achievement's own name/description lines
// lists of achievements with their rarity ("Uncommon 30.3%"): not an explanation
const RARETE = /^(?:(?:very |ultra )?(?:common|uncommon|rare|epic|legendary)\s*)?\d{1,3}(?:[.,]\d+)?\s?%(?:\s*(?:of players|players|unlocked|global))?$/i;
function texteDe(lignes, sans) {
  const skip = new Set(sans.filter(Boolean).map((s) => norm(s)));
  return lignes.filter((l) => l.t && !RARETE.test(l.t.trim()) && !skip.has(norm(l.t)) && !skip.has(norm(l.t.replace(/^\W+|\W+$/g, "")))).map((l) => l.t).join("\n").trim();
}
function couper(t, max) {
  if (t.length <= max) return t;
  const c = t.slice(0, max), p = Math.max(c.lastIndexOf(". "), c.lastIndexOf(".\n"), c.lastIndexOf("! "), c.lastIndexOf("\n"));
  return (p > max * 0.5 ? c.slice(0, p + 1) : c.replace(/\s+\S*$/, "")) + " …";
}
const phrases = (t) => t.split(/(?<=[.!?])\s+|\n+/).map((x) => x.trim()).filter((x) => x.length > 10);
function phraseAvec(t, rx, max) { const p = phrases(t).find((x) => rx.test(x)); return p ? couper(p, max) : ""; }
const estRatable = (t) => MOT.ratable.test(String(t).replace(MOT.pasRatable, " "));

// ---- 4. The walkthrough: the source whose headings look like chapters ----
function chapitresDe(src) {
  const L = src.lignes;
  const heads = L.map((l, i) => ({ l, i })).filter((x) => x.l.h && x.l.h <= 4 && x.l.t.length <= 90 && MOT.chapitre.test(x.l.t));
  if (heads.length < 3) return null;
  // the heading level used most for chapters
  const par = {}; for (const x of heads) par[x.l.h] = (par[x.l.h] || 0) + 1;
  const niv = Number(Object.entries(par).sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0]);
  let chs = heads.filter((x) => x.l.h === niv);
  if (chs.length < 3) return null;
  const seen = new Set();
  chs = chs.filter((x) => !seen.has(norm(x.l.t)) && seen.add(norm(x.l.t)));
  return chs.map((x, k) => {
    let end = k + 1 < chs.length ? chs[k + 1].i : L.length;
    for (let j = x.i + 1; j < end; j++) if (L[j].h && L[j].h <= niv) { end = j; break; }
    return { nom: x.l.t, de: x.i, a: end };
  });
}
// a video walkthrough: lines starting with a timestamp under a video
function tempsDe(src) {
  const L = src.lignes, out = [];
  let vid = null;
  L.forEach((l, i) => {
    const v = l.m.find((m) => m.video); if (v) vid = v.video.split("v=")[1];
    const m = l.t.match(MOT.temps);
    if (m && vid && l.t.length - m[0].length >= 3) out.push({ i, t: m[1].split(":").reduce((a, x) => a * 60 + Number(x), 0), d: l.t.slice(m[0].length).trim(), vid });
  });
  return out.length >= 5 ? out : null;
}

function noteSource(src, achs) {
  const ch = chapitresDe(src), tp = tempsDe(src);
  const txt = " " + src.lignes.map((l) => norm(l.t)).join(" ") + " ";
  const cites = achs.filter((a) => a.cles.some((k) => txt.includes(k))).length;
  return { ch, tp, cites, score: (ch ? 1000 + ch.length * 3 : tp ? 500 + Math.min(tp.length, 30) : 0) + cites };
}

// ---- 5. Steps of the walkthrough, ready to tick ----
function etapesSoluce(lignes, achs) {
  const out = [];
  let cur = null;
  const push = (e) => { out.push(e); cur = e; };
  for (let l of lignes) {
    if (l.h) { out.push({ zone: l.t.slice(0, 90) }); cur = null; if (l.m.length && out.length) {} continue; }
    if (!l.t) { if (cur) (cur.medias ||= []).push(...l.m); continue; }
    const tm = l.t.match(MOT.temps);
    if (!tm) {
      const t = l.t.split(/(?<=[.!?])\s+/).filter((p) => !MOT.definition.test(p.trim())).join(" ").trim();
      if (!t) { if (cur) (cur.medias ||= []).push(...l.m); continue; }
      l = { ...l, t };
    }
    for (const morceau of tm ? [l.t] : decouper(l.t, 420)) {
      // tiny lines ("Note:", "Then:") go with the next one
      if (cur && cur.d.length < 25 && !cur.medias?.length && !tm) { cur.d = (cur.d + " " + morceau).trim(); continue; }
      push({ d: morceau, medias: [] });
    }
    if (cur && l.m.length) cur.medias.push(...l.m);
  }
  // kind of step
  for (const e of out) {
    if (e.zone) continue;
    const n = " " + norm(e.d) + " ";
    const a = achs.find((x) => (x.descEn && norm(x.descEn) === n.trim()) || (x.desc && norm(x.desc) === n.trim()) || x.cles.some((k) => n.length <= k.length + 28 && n.includes(k)))
      || (MOT.temps.test(e.d) ? achs.find((x) => x.cles.some((k) => k.trim().length >= 4 && n.includes(k))) : null);
    e.r = estRatable(e.d);
    e.k = a ? "ach" : e.r ? "warn" : MOT.objet.test(e.d) ? "item" : MOT.choix.test(e.d) ? "choice" : "step";
    e.nom = a ? a.nom : "";
    e.api = a ? a.api : null;
    const tm = e.d.match(MOT.temps);
    if (tm) { e.d = e.d.slice(tm[0].length); e.t = tm[1].split(":").reduce((x, y) => x * 60 + Number(y), 0); }
    e.medias = (e.medias || []).filter((m) => !m.video).slice(0, 2);
  }
  // zones with nothing under them
  return out.filter((e, i) => !e.zone || (out[i + 1] && !out[i + 1].zone));
}
// "Stage 1" followed by "Mauao View - a place of relaxation." → "Stage 1 : Mauao View" (that line is then left out)
const CHAP_GENERIQUE = /^(?:\d{1,2}\s*[.):-]\s*)?(?:chapter|chap\.?|episode|ep\.?|act|part|mission|level|stage|day|night|world|area|step|phase|tape|book|chapitre|épisode|acte|partie|niveau|jour|monde|étape)\s*(?:[ivxlc]+|\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten)\s*[:.\-–—]?\s*$/i;
function nomChapitre(c, L) {
  if (!CHAP_GENERIQUE.test(c.nom.replace(/^[^\p{L}\p{N}]+/u, "").trim())) return c;
  for (let j = c.de + 1; j < Math.min(c.a, c.de + 3); j++) {
    const l = L[j];
    if (l.h || !l.t) continue;
    const titre = l.t.replace(/\[\[M\d+\]\]/g, "").split(/\s+[-–—]\s+/)[0].trim().replace(/[.:]+$/, "");
    if (titre.length >= 3 && titre.length <= 50 && titre.split(/\s+/).length <= 6 && !/[.!?]/.test(titre) && titre !== l.t.trim().replace(/[.:]+$/, "") || (l.t.length <= 50 && !/[.!?]$/.test(l.t)))
      return { ...c, base: c.nom.trim().replace(/[:.\-–—\s]+$/, ""), nom: `${c.nom.trim().replace(/[:.\-–—\s]+$/, "")} : ${titre}`, lieu: titre, sauf: j };
    break;
  }
  return c;
}
// each achievement goes into the walkthrough: right after the step that names it, else at the end of the chapter
// whose place / number its description or guide passage names, else in a last "anytime" chapter
function tisserSucces(soluce, chs, succes, achs, jeu) {
  const deja = new Set(soluce.chapitres.flatMap((c) => c.etapes.filter((e) => e.k === "ach").map((e) => e.api)));
  const nomJeu = cleNom(jeu).trim();
  const morceaux = chs.map((c) => (c.lieu || "").split(/\s*[|/]\s*/).map(cleNom).filter((x) => x.trim().length >= 4));
  const unique = (x) => morceaux.filter((m) => m.includes(x)).length === 1;
  const cles = chs.map((c, i) => {
    const k = new Set();
    if (c.lieu) k.add(cleNom(c.lieu));
    if (morceaux[i].length > 1) for (const x of morceaux[i]) if (unique(x)) k.add(x);
    const generique = c.nom.replace(/^[^\p{L}\p{N}]+/u, "").match(/^(?:\d{1,2}\s*[.):-]\s*)?((?:chapter|episode|act|part|mission|level|stage|day|night|world|area|tape|book)\s*(?:[ivxlc]+|\d{1,3}))\b/i);
    if (generique) k.add(cleNom(generique[1]));
    const reste = c.nom.replace(/^[^:]*:\s*/, "");
    if (!c.lieu && reste !== c.nom) k.add(cleNom(reste));
    if (!c.lieu && !generique) k.add(cleNom(c.nom));
    return [...k].filter((x) => x.trim().length >= 4 && x.trim() !== nomJeu);
  });
  const parCh = new Map(soluce.chapitres.map((c, i) => [c._ci, i]));
  const autres = [];
  for (const s of succes) {
    if (deja.has(s.api)) continue;
    const a = achs.find((x) => x.api === s.api);
    const etape = { k: "ach", nom: s.nom, api: s.api, d: "", r: false, medias: [], _s: s };
    let ci = s.etape ? Number(s.etape.slice(1)) - 1 : -1;
    if (ci < 0) {
      const txt = " " + norm(`${a.descEn} ${a.desc} ${s.comment}`) + " ", colle = txt.replace(/ /g, "");
      let mieux = Infinity;
      // "on The Strand", "in Katikati" (written "Kati Kati" in the walkthrough)
      cles.forEach((ks, i) => { for (const k of ks) {
        let p = txt.indexOf(k);
        if (p < 0 && k.replace(/ /g, "").length >= 6) { const q = colle.indexOf(k.replace(/ /g, "")); if (q >= 0) p = q + 0.5; }
        if (p >= 0 && p < mieux) { mieux = p; ci = i; }
      } });
      // "on the 4th level", "on the final stage"
      const ord = txt.match(/ (\d{1,2})(?:st|nd|rd|th) (?:level|stage|chapter|mission|episode|act|day) /);
      const der = / (?:final|last) (?:level|stage|chapter|mission|episode|act|day) /.test(txt);
      if (ci < 0 && ord && Number(ord[1]) <= chs.length) ci = Number(ord[1]) - 1;
      else if (ci < 0 && der) ci = chs.length - 1;
    }
    const sc = parCh.get(ci);
    if (sc == null) { autres.push(etape); continue; }
    s.etape = "e" + (ci + 1);
    const ch = soluce.chapitres[sc].etapes;
    let i = ch.findIndex((e) => !e.zone && a.cles.some((k) => k.trim().length >= 4 && (" " + norm(e.d) + " ").includes(k)));
    const niv = i < 0 && (" " + norm(`${s.comment} ${a.descEn}`) + " ").match(/ (?:level|stage|area|room|mission) (\d{1,2}(?: \d{1,2})?) /);
    if (niv) {
      const k = ` ${niv[0].trim()} `;
      i = ch.findIndex((e) => (" " + norm(e.zone || e.d) + " ").includes(k));
      // the step after it is often its "At the start of the level:" line
      if (i >= 0 && ch[i + 1] && !ch[i + 1].zone && !ch[i + 1].api && ch[i + 1].d.length < 60) i++;
    }
    ch.splice(i >= 0 ? i + 1 : ch.length, 0, etape);
  }
  if (autres.length) soluce.chapitres.push({ nom: "Autres succès (à faire quand tu veux)", dejaFr: true, resume: "", etapes: autres, autres: true });
}
function decouper(t, max) {
  if (t.length <= max) return [t];
  const out = []; let c = "";
  for (const p of phrases(t)) { if (c && (c + " " + p).length > max) { out.push(c); c = p; } else c = (c ? c + " " : "") + p; }
  if (c) out.push(c);
  return out.length ? out : [t.slice(0, max)];
}

// ---- 5b. A chapter too long to follow (a whole game in one block, a 2-hour video): cut at its sub-headings, else every
// 12-25 steps just after an achievement (end of a level, a boss). Parts keep the chapter's name + « sous » (the guide's
// sub-heading, translated later) or « sousFr » (written here in French: not sent to the translation).
const MAX_PAS = 40, BUT_PAS = 30;
// a sub-heading that is an achievement's name, a "Collectibles" box or a tip is not where a part of the game starts
const SOUS_BANAL = /^(?:collect[ia]bles?|achievements?|trophy|trophies|tips?|notes?|hints?|secrets?|missables?|warning|important|items?|rewards?)\b/i;
function decouperLongs(soluce, achs) {
  const estSucces = (t) => { const n = " " + norm(t) + " "; return achs.some((a) => a.cles.some((k) => k.trim().length >= 4 && n.length <= k.length + 12 && n.includes(k))); };
  const pas = (l) => l.filter((e) => !e.zone).length;
  const morceaux = (c) => {
    const parts = []; let cur = null, n = 0;
    for (const e of c.etapes) {
      if (!cur) { cur = { etapes: [] }; parts.push(cur); n = 0; }
      cur.etapes.push(e); if (!e.zone) n++;
      if (n >= 25 || (n >= 12 && e.k === "ach")) cur = null;
    }
    // a last scrap goes with the part before
    if (parts.length > 1 && pas(parts[parts.length - 1].etapes) < 6) parts[parts.length - 2].etapes.push(...parts.pop().etapes);
    return parts.map((p) => {
      const t = p.etapes.find((e) => e.t != null)?.t, a = [...p.etapes].reverse().find((e) => e.k === "ach" && e.nom);
      const hms = (x) => (x >= 3600 ? Math.floor(x / 3600) + ":" + String(Math.floor(x / 60) % 60).padStart(2, "0") : Math.floor(x / 60)) + ":" + String(x % 60).padStart(2, "0");
      return { etapes: p.etapes, fr: a ? `jusqu'à « ${a.nom} »` : t != null ? `vidéo à ${hms(t)}` : "", ach: a?.nom };
    });
  };
  const out = [];
  for (const c of soluce.chapitres) {
    if (c.autres || pas(c.etapes) <= MAX_PAS) { out.push(c); continue; }
    let parts = [];
    const coupe = (e) => e.zone && !SOUS_BANAL.test(e.zone.replace(/^[^\p{L}\p{N}]+/u, "")) && !estSucces(e.zone);
    if (c.etapes.filter(coupe).length >= 2) {
      // its sub-headings (places, sections) start parts; neighbours are put together up to ~30 steps,
      // the headings inside stay as zones
      const bouts = [];
      for (const e of c.etapes) {
        if (coupe(e) || !bouts.length) bouts.push({ sous: coupe(e) ? e.zone : "", etapes: [] });
        bouts[bouts.length - 1].etapes.push(e);
      }
      for (const b of bouts) {
        const prev = parts[parts.length - 1];
        if (prev && (pas(prev.etapes) < 12 || pas(prev.etapes) + pas(b.etapes) <= BUT_PAS)) prev.etapes.push(...b.etapes);
        else parts.push({ sous: b.sous, etapes: b.etapes });
      }
      // the part's own heading is its name: not repeated as its first zone
      for (const p of parts) if (p.etapes[0]?.zone && p.etapes[0].zone === p.sous) p.etapes.shift();
      parts = parts.filter((p) => pas(p.etapes)).flatMap((p) => (pas(p.etapes) > MAX_PAS ? morceaux(p).map((m, k, all) => ({ ...m, sous: p.sous, fr: m.fr || `${k + 1}/${all.length}` })) : [p]));
    } else parts = morceaux(c);
    if (parts.length < 2) { out.push(c); continue; }
    parts.forEach((p, k) => out.push({ ...c, sous: p.sous || "", sousFr: p.fr || (p.sous ? "" : p.ach ? `jusqu'à « ${p.ach} »` : `partie ${k + 1}/${parts.length}`), etapes: p.etapes }));
  }
  soluce.chapitres = out;
}

// ---- 6. French: Google Traduction (free page used by browsers), by batches of lines ----
const tradCache = new Map();
async function traduireLot(textes) {
  const q = textes.map((t) => t.replace(/\s*\n\s*/g, " ")).join("\n");
  const j = JSON.parse(await curl("https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=fr&dt=t&q=" + encodeURIComponent(q)));
  if (j?.[2] === "fr") return textes;   // already French
  const res = (j?.[0] || []).map((x) => x[0] || "").join("").split("\n");
  if (res.length !== textes.length) throw new Error("lot décalé");
  return res.map((x) => x.trim());
}
async function traduire(textes, onProgres) {
  const todo = [...new Set(textes.filter((t) => t && t.trim() && !tradCache.has(t)))];
  const lots = []; let lot = [], n = 0;
  for (const t of todo) { if (lot.length && (n + t.length > 1400 || lot.length >= 40)) { lots.push(lot); lot = []; n = 0; } lot.push(t); n += t.length + 1; }
  if (lot.length) lots.push(lot);
  let fait = 0;
  const travail = async (l) => {
    let r;
    try { r = await traduireLot(l); }
    catch { r = []; for (const t of l) { try { r.push((await traduireLot([t]))[0]); } catch { r.push(t); } } }
    l.forEach((t, i) => tradCache.set(t, (r[i] || t).replace(/[\u200b-\u200d\ufeff]/g, "")));
    fait++; onProgres?.(fait, lots.length);
  };
  const file = [...lots];
  await Promise.all([0, 1, 2].map(async () => { while (file.length) await travail(file.shift()); }));
  return (t) => (t && tradCache.get(t)) || t;
}

// ---- 7. The whole guide ----
async function listeAnglaise(appid) {
  try {
    const doc = new DOMParser().parseFromString(await curl(`https://steamcommunity.com/profiles/${steam.id64}/stats/${appid}/achievements/?xml=1&l=english`), "text/xml");
    const m = {};
    for (const n of doc.querySelectorAll("achievements > achievement")) {
      const t = (s) => (n.querySelector(s)?.textContent || "").trim();
      m[t("apiname").toLowerCase()] = { name: t("name"), desc: t("description") };
    }
    return { jeu: (doc.querySelector("game > gameName")?.textContent || "").trim(), m };
  } catch { return { jeu: "", m: {} }; }
}

// ---- Runs needed for 100 %: what the guides say ("Minimum playthroughs: 2") + the achievements themselves
// (hardest difficulty, constraints, New Game+, several endings). Sets s.partie and returns the plan.
const NOMBRES = { one: 1, single: 1, two: 2, three: 3, four: 4, five: 5, six: 6, un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5 };
const PLAN_RX = {
  annonce: [
    /(?:minimum|min\.?|number of|total|estimated|required|needed)[^\n:]{0,30}play ?throughs?[^\n:]{0,20}[:\-–]\s*~?\s*(\d(?:[.,]\d)?|one|two|three|four|five|six)\b/gi,
    /play ?throughs?[^\n:]{0,20}(?:needed|required|necessary|minimum)?\s*[:\-–]\s*~?\s*(\d(?:[.,]\d)?|one|two|three|four|five|six)\b/gi,
    /(?:requires?|needs?|takes?|at least|minimum of|only)\s+(?:just\s+|only\s+)?(\d|one|two|three|four|five|six|a single)\s+(?:full\s+|separate\s+|complete\s+)?play ?throughs?/gi,
    /(\d|one|two|three|four|five|six|single)\s+play ?throughs?\s+(?:minimum|required|needed|are (?:required|needed)|is (?:required|needed|enough)|to (?:get|unlock|100))/gi,
    /(?:nombre de )?parties?[^\n:]{0,20}(?:minimum|nécessaires?|requises?)\s*[:\-–]\s*(\d|une?|deux|trois|quatre|cinq)\b/gi,
  ],
  diff: /\b(?:hard(?:est)?|nightmare|insane|expert|legendary|hardcore|survivor|veteran|brutal|grounded|realistic|extreme|master|impossible|maximum|highest|legend|ex-?hard|very hard)\b[^.]{0,25}\b(?:difficulty|mode|setting)\b|\bon (?:the )?(?:hard(?:est)?|nightmare|insane|expert|legend(?:ary)?|hardcore|survivor|veteran|brutal|grounded|realistic|extreme|impossible|ex-?hard|very hard)\b|difficulté (?:la plus )?(?:élevée|difficile|maximale|cauchemar|extrême)|en (?:mode )?(?:difficile|cauchemar|extrême|expert|légendaire)/i,
  toutesDiff: /\bany difficulty\b|n'importe quelle difficulté|quelle que soit la difficulté/i,
  defi: /without (?:dying|taking (?:any )?damage|getting hit|saving|healing|upgrad\w+|using (?:any )?(?:items?|weapons?|saves?|healing))|\bno (?:damage|deaths?|saves?|upgrades?)\b|deathless|permadeath|ironman|one life|single life|sans (?:mourir|mort|sauvegarder|dégâts|prendre de dégâts)/i,
  chrono: /\b(?:under|in less than|within|en moins de)\s+\d+\s*(?:h|hours?|hrs?|minutes?|mins?|heures?)\b|speed ?run/i,
  ngplus: /new game ?\+|new game plus|\bng ?\+|second play ?through|another play ?through|nouvelle partie ?\+|deuxième partie/i,
  fin: /\bending\b|\bfin (?:bonne|mauvaise|secrète|alternative|cachée)|\b(?:bonne|mauvaise|vraie|autre) fin\b/i,
  finRecharge: /(?:reload|chapter select|load (?:a |an |your |the )?(?:earlier |previous |last )?save|manual save|save before)[^.\n]{0,120}\bendings?\b|\bendings?\b[^.\n]{0,120}(?:reload|chapter select|load (?:a |an |your |the )?(?:earlier |previous |last )?save|manual save|save before)/i,
};
function planParties(achs, succes, tout) {
  // 1. what the guides announce (most frequent number)
  const vus = {};
  for (const rx of PLAN_RX.annonce) for (const m of tout.matchAll(rx)) {
    const k = String(m[1]).toLowerCase(), n = /^\d/.test(k) ? Math.ceil(parseFloat(k.replace(",", "."))) : k === "a single" ? 1 : NOMBRES[k];
    if (n >= 1 && n <= 6) vus[n] = (vus[n] || 0) + 1;
  }
  const annonce = +(Object.entries(vus).sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] || 0);
  // the guide's own line, quoted to the player
  const motsN = new RegExp(`\\b(?:${annonce}|${annonce - 1}[.,]\\d|${Object.keys(NOMBRES).filter((k) => NOMBRES[k] === annonce).join("|")})\\b`, "i");
  let citation = "";
  for (const rx of PLAN_RX.annonce) {
    const m = [...tout.matchAll(rx)].find((x) => motsN.test(x[1]));
    if (m) { const a = tout.lastIndexOf("\n", m.index) + 1, b = tout.indexOf("\n", m.index + m[0].length); citation = tout.slice(a, b < 0 ? undefined : b).trim().slice(0, 160); break; }
  }

  // 2. what the achievements need (their Steam text, in English and French)
  const txt = (a) => `${a.nomEn} ${a.descEn} ${a.nom} ${a.desc}`;
  const dur = achs.filter((a) => !PLAN_RX.toutesDiff.test(txt(a)) && (PLAN_RX.diff.test(txt(a)) || PLAN_RX.defi.test(txt(a)) || PLAN_RX.chrono.test(txt(a))));
  const ng = achs.filter((a) => !dur.includes(a) && PLAN_RX.ngplus.test(txt(a)));
  let fins = achs.filter((a) => !dur.includes(a) && !ng.includes(a) && PLAN_RX.fin.test(txt(a)));
  // endings reached by reloading a save / chapter select: same run
  if (fins.length < 2 || PLAN_RX.finRecharge.test(tout)) fins = [];
  const regles = [...new Set(dur.flatMap((a) => {
    const t = txt(a), r = [];
    const d = t.match(/\b(?:on (?:the )?)?(hard(?:est)?|nightmare|insane|expert|legend(?:ary)?|hardcore|survivor|veteran|brutal|grounded|realistic|extreme|impossible|ex-?hard|very hard)\b/i);
    if (d) r.push(`difficulté « ${d[1][0].toUpperCase() + d[1].slice(1).toLowerCase()} »`);
    else if (PLAN_RX.diff.test(t)) r.push("difficulté la plus haute");
    if (PLAN_RX.defi.test(t)) r.push(/sav/i.test(t.match(PLAN_RX.defi)[0]) ? "sans sauvegarder" : /damage|hit|dégâts/i.test(t.match(PLAN_RX.defi)[0]) ? "sans prendre de dégâts" : "sans mourir");
    const c = t.match(/\b(?:under|in less than|within|en moins de)\s+(\d+\s*(?:h|hours?|hrs?|minutes?|mins?|heures?))\b/i);
    if (c) r.push("en moins de " + c[1].replace(/hours?|hrs?/i, "h").replace(/mins?|minutes?/i, "min"));
    else if (PLAN_RX.chrono.test(t)) r.push("en speedrun");
    return r;
  }))];

  // 3. the runs
  const noms = (l) => l.slice(0, 6).map((a) => a.nom).join(", ") + (l.length > 6 ? ` et ${l.length - 6} autre${l.length > 7 ? "s" : ""}` : "");
  let runs = [{ nom: "Partie 1 : histoire principale", but: "L'histoire, les ratables et les collectibles : tout ce qui n'a pas de règle spéciale.", conditions: "", l: [] }];
  if (dur.length) runs.push({ nom: "Partie " + (runs.length + 1) + " : défis", but: `${dur.length} succès à règles : ${noms(dur)}.`, conditions: regles.join(", "), l: dur });
  if (ng.length) runs.push({ nom: "Partie " + (runs.length + 1) + " : New Game +", but: `${ng.length} succès en 2e partie : ${noms(ng)}.`, conditions: "à lancer après avoir fini la partie 1", l: ng });
  if (fins.length > 1) runs.push({ nom: "Partie " + (runs.length + 1) + " : autres fins", but: `${fins.length} fins à voir : ${noms(fins)}. La partie 1 en donne une ; les autres demandent de rejouer (au moins une partie de plus, parfois une par fin : regroupe celles qui vont ensemble).`, conditions: "fais les choix qui mènent à chaque fin", l: fins.slice(1) });

  // the guides know better: same number of runs as they announce
  if (annonce && runs.length > annonce) {
    const garde = runs.slice(0, Math.max(annonce, 1)), reste = runs.slice(garde.length);
    const last = garde[garde.length - 1];
    for (const r of reste) { last.l.push(...r.l); last.conditions = [last.conditions, r.conditions].filter(Boolean).join(" ; "); last.but = [last.but, r.but].filter(Boolean).join(" "); }
    if (annonce === 1 && last.l.length) last.conditions = "joue directement avec ces règles : " + (regles.join(", ") || "voir les succès");
    runs = garde;
  }
  while (annonce && runs.length < annonce)
    runs.push({ nom: "Partie " + (runs.length + 1), but: "Les guides annoncent " + annonce + " parties : ouvre la source pour voir ce que celle-ci rattrape (autre fin, autres choix, difficulté…).", conditions: "", l: [] });
  runs.forEach((r, i) => { r.nom = r.nom.replace(/^Partie \d+/, "Partie " + (i + 1)); if (runs.length === 1) r.nom = "Une seule partie suffit"; });

  for (const s of succes) s.partie = 1;
  runs.forEach((r, i) => { for (const a of r.l) { const s = succes.find((x) => x.api === a.api); if (s) s.partie = i + 1; } });
  const pourquoi = annonce ? `Les guides annoncent ${annonce} partie${annonce > 1 ? "s" : ""}` + (citation ? ` (« ${couper(citation.trim(), 90)} »).` : ".")
    : `Estimé d'après les succès (difficulté, défis, New Game +, fins) : vérifie dans les guides.`;
  return { plan: runs.map((r, i) => ({ partie: i + 1, nom: r.nom, but: r.but, conditions: r.conditions })), annonce, pourquoi, citation, auMoins: !annonce && fins.length > 1 };
}

// ---- Collections (several games in one: Castlevania Advance Collection, Kingdom Hearts 1.5+2.5): one group per game,
// each with its own runs. Returns [{ nom, apis }] in the games' order, or null.
const COLLECTION_RX = /collection|trilog|antholog|bundle|\bsaga\b|chronicles|classics|compilation|legacy|remix|\bhd\b|\d(?:\.\d)?\s*\+\s*\d|\b(?:1|i)\s*[-–&+]\s*(?:2|3|ii|iii)\b|double pack|\bpack\b/i;
const SECTION_BANALE = /^(?:intro(?:duction)?|overview|summary|road ?map|tips?|general|misc(?:ellaneous)?|others?|story|collectibles?|missables?|online|multi ?player|dlc|final (?:words|thoughts)|conclusion|credits?|thanks|change ?log|links?|updates?|faq|chapter|part|step|achievements?|trophies|checklist|useful|before you start|other guides)\b/i;
const ordreApi = (a, b) => a.localeCompare(b, "en", { numeric: true });
function completerCollection(groupes, achs) {
  // achievements no guide placed: in Steam order, they belong with their neighbours
  const de = new Map(); groupes.forEach((g, k) => g.apis.forEach((a) => de.set(a, k)));
  const tri = achs.map((a) => a.api).sort(ordreApi);
  const nom = new Map(achs.map((a) => [a.api, a.nomEn || a.nom]));
  tri.forEach((api, i) => {
    if (de.has(api)) return;
    let p = i - 1; while (p >= 0 && !de.has(tri[p])) p--;
    let n = i + 1; while (n < tri.length && !de.has(tri[n])) n++;
    let k = p >= 0 ? de.get(tri[p]) : n < tri.length ? de.get(tri[n]) : 0;
    // between two games: with the one whose neighbour has the closest name ("Proud Player Sora" → "Proud Player Riku")
    if (p >= 0 && n < tri.length && de.get(tri[p]) !== de.get(tri[n])) {
      const mots = (api) => norm(nom.get(api) || "").split(" "), moi = mots(api);
      const commun = (x) => { let c = 0; while (c < moi.length && moi[c] === x[c]) c++; return c; };
      if (commun(mots(tri[n])) > commun(mots(tri[p]))) k = de.get(tri[n]);
    }
    de.set(api, k);
  });
  return groupes.map((g, k) => ({ nom: g.nom, apis: tri.filter((a) => de.get(a) === k) }));
}
function jeuxCollection(achs, sources, nomJeu) {
  const n = achs.length;
  if (n < 12) return null;
  // 1. the achievements say it: "Defeat Cerberus -- Circle of the Moon", "[KH2] Clear the game"
  const suffixe = (d) => (d.match(/\s(?:--|—|–)\s*([^—–]{3,60}?)\s*\.?$/) || d.match(/^\[([^\]]{2,40})\]/) || [])[1]?.trim();
  const par = new Map();
  for (const a of achs) { const j = suffixe(a.descEn || a.desc || ""); if (j) { if (!par.has(j)) par.set(j, []); par.get(j).push(a.api); } }
  const gros = [...par].filter(([, l]) => l.length >= 3);
  if (gros.length >= 2 && gros.reduce((t, [, l]) => t + l.length, 0) >= n * 0.6) return completerCollection(gros.map(([nom, apis]) => ({ nom, apis })), achs);
  // 2. a guide sorted by game: its big headings, each followed by a run of achievements in Steam order
  if (!COLLECTION_RX.test(nomJeu)) return null;
  const vus = new Map(); for (const a of achs) for (const k of a.cles) vus.set(k, (vus.get(k) || 0) + 1);
  const nettoyer = (t) => t.replace(/^[^\p{L}\p{N}]+/u, "").replace(/\s*[-–:|]?\s*\b(?:achievements?|trophies|trophy|guide|list|checklist)\b.*$/i, "").replace(/[\s:–-]+$/, "").slice(0, 60);
  let mieux = null;
  for (const src of sources) {
    const L = src.lignes, niveaux = L.filter((l) => l.h).map((l) => l.h);
    if (!niveaux.length) continue;
    const top = Math.min(...niveaux), heads = L.map((l, i) => (l.h === top ? i : -1)).filter((i) => i >= 0);
    if (heads.length < 2) continue;
    // where each achievement is listed: a line that starts with its name ("Proud Player: Clear Final Mix on Proud.")
    const N = L.map((l) => " " + norm(l.t) + " "), sect = new Map();
    for (const a of achs) {
      if (a.cles.some((k) => vus.get(k) > 1)) continue;   // same name in two games: placed by its neighbours
      const cles = a.cles.filter((k) => k.trim().length >= 4);
      const i = N.findIndex((n) => cles.some((k) => n.startsWith(k) || (n.length <= k.length + 28 && n.includes(k))));
      if (i < 0) continue;
      let h = -1; for (const x of heads) if (x <= i) h = x;
      if (h >= 0) sect.set(a.api, h);
    }
    const groupes = new Map(); for (const [api, h] of sect) { if (!groupes.has(h)) groupes.set(h, []); groupes.get(h).push(api); }
    const g = [...groupes].filter(([h, l]) => l.length >= 3 && nettoyer(L[h].t).length >= 3 && !SECTION_BANALE.test(nettoyer(L[h].t)));
    const couverts = g.reduce((t, [, l]) => t + l.length, 0);
    if (g.length < 2 || g.length > 8 || couverts < n * 0.5 || g.some(([, l]) => l.length < n * 0.06)) continue;
    // in Steam order, each game's achievements follow each other
    const garde = new Set(g.map(([h]) => h));
    const ordre = [...sect].filter(([, h]) => garde.has(h)).sort((x, y) => ordreApi(x[0], y[0]));
    let sauts = 0; for (let i = 1; i < ordre.length; i++) if (ordre[i][1] !== ordre[i - 1][1]) sauts++;
    if (sauts > (g.length - 1) * 2 + ordre.length * 0.05) continue;
    if (!mieux || couverts > mieux.couverts) mieux = { couverts, groupes: g.sort((x, y) => x[0] - y[0]).map(([h, apis]) => ({ nom: nettoyer(L[h].t), apis })) };
  }
  return mieux ? completerCollection(mieux.groupes, achs) : null;
}
function planCollection(jeux, achs, succes) {
  const plan = []; let auMoins = false;
  for (const j of jeux) {
    const de = new Set(j.apis), base = plan.length;
    const r = planParties(achs.filter((a) => de.has(a.api)), succes.filter((s) => de.has(s.api)), "");
    for (const s of succes) if (de.has(s.api)) s.partie += base;
    for (const p of r.plan) plan.push({ ...p, partie: p.partie + base, nom: r.plan.length === 1 ? `${j.nom} : une seule partie suffit` : `${j.nom} · ${p.nom}` });
    auMoins ||= r.auMoins;
  }
  return { plan, annonce: 0, citation: "", auMoins,
    pourquoi: `Collection de ${jeux.length} jeux (${jeux.map((j) => j.nom).join(", ")}) : chaque jeu a ses propres parties, estimées d'après ses succès (difficulté, défis, New Game +, fins).` };
}

// The AI writes the walkthrough from the text of the best guide(s) (parts of ~16 000 characters, cut at headings), in French,
// with the achievements where they unlock; achievements it didn't place go in a last chapter. null = keep the engine's.
async function soluceParIA(sources, notes, achs, succes, onEtape) {
  const walk = /walkthrough|step.?by.?step|soluce|roadmap|100 ?%|complete guide|pas à pas/i;
  const score = (s) => notes.find((n) => n.s === s)?.score || 0;
  const texte = (s) => s.lignes.map((l) => (l.h ? "#".repeat(Math.min(l.h, 3)) + " " : "") + l.t).join("\n");
  const tri = sources.filter((s) => s.lignes?.length).sort((a, b) => (walk.test(b.titre) - walk.test(a.titre)) || score(b) - score(a));
  let txt = "", source = null;
  for (const s of tri) {
    const t = texte(s);
    if (t.length < 1500) continue;
    txt += (txt ? "\n\n" : "") + `##### Guide : ${s.titre}\n` + t;
    source ||= s;
    if (txt.length > 6000) break;
  }
  if (!source) return null;
  const parts = []; let cur = "";
  for (const l of txt.slice(0, 320000).split("\n")) {   // big 100 % guides run to ~300k chars: cutting at 80k lost the second half of the game
    if ((cur.length > 16000 && /^#/.test(l)) || cur.length > 22000) { parts.push(cur); cur = ""; }
    cur += l + "\n";
  }
  if (cur.trim()) parts.push(cur);
  const liste = achs.map((a) => ({ api: a.api, nom: a.nom, nomEn: a.nomEn, desc: a.descEn || a.desc }));
  const res = await aideSoluce(parts, liste, (k, n) => onEtape(`Soluce pas à pas écrite par l'IA… partie ${k}/${n}`));
  const parApi = new Map(succes.map((s) => [s.api, s]));
  const parNom = new Map(achs.flatMap((a) => a.noms.map((n) => [norm(n), a.api])));
  const KS = new Set(["log", "item", "choice", "ach", "warn"]);
  const str = (v, n) => (typeof v === "string" ? couper(v.trim(), n) : "");
  const chapitres = [], avant = [], places = new Set();
  for (const r of res) {
    if (!r || !Array.isArray(r.chapitres)) continue;
    for (const a of Array.isArray(r.avant) ? r.avant : []) if (str(a, 300) && avant.length < 8) avant.push(str(a, 300));
    for (const c of r.chapitres) {
      const nom = str(c?.nom, 90);
      const et = [];
      for (const e of Array.isArray(c?.etapes) ? c.etapes : []) {
        let k = KS.has(e?.k) ? e.k : "log";
        const d = str(e?.d, 500), n = str(e?.nom, 90);
        let api = parApi.has(e?.api) ? e.api : parNom.get(norm(n)) || null;
        // the model often files an achievement as an item or a choice: a step named after one is that achievement
        if (api && !places.has(api)) k = "ach";
        if (k === "ach" && (!api || places.has(api))) { if (!d) continue; k = "log"; api = null; }
        if (!d && !n) continue;
        if (api && k === "ach") places.add(api);
        const s = api ? parApi.get(api) : null;
        et.push({ k, nom: n, d: d || (s ? couper(s.comment || "", 400) : ""), r: k === "warn" || !!(k === "ach" && s?.ratable), medias: [], ...(k === "ach" ? { api } : {}) });
      }
      if (!et.length) continue;
      const prev = chapitres[chapitres.length - 1];
      if (prev && norm(prev.nom) === norm(nom)) prev.etapes.push(...et); else chapitres.push({ nom: nom || "Suite", resume: "", etapes: et });
    }
  }
  if (chapitres.reduce((n, c) => n + c.etapes.length, 0) < 5) return null;
  const reste = succes.filter((s) => !places.has(s.api));
  if (reste.length) chapitres.push({ nom: "Autres succès (à faire quand tu veux)", resume: "", etapes: reste.map((s) => ({ k: "ach", nom: s.nom, api: s.api, _s: s })) });
  const etapes = chapitres.map((c, i) => ({ id: "e" + (i + 1), nom: c.nom, dejaFr: true }));
  for (const s of succes) s.etape = null;
  chapitres.forEach((c, i) => { for (const e of c.etapes) if (e.k === "ach" && parApi.has(e.api) && !parApi.get(e.api).etape) parApi.get(e.api).etape = "e" + (i + 1); });
  for (const c of chapitres) {
    const n = (k) => c.etapes.filter((e) => e.k === k).length;
    c.resume = [n("item") && `${n("item")} objet${n("item") > 1 ? "s" : ""}`, n("choice") && `${n("choice")} choix`, n("ach") && `${n("ach")} succès`, n("warn") && `${n("warn")} point${n("warn") > 1 ? "s" : ""} de non-retour`].filter(Boolean).join(" · ");
  }
  return { soluce: { avant, doutes: [], chapitres, source: source.url, sourceTitre: source.titre, ia: true }, etapes };
}

// the game's DLCs on the Steam store: [{nom: "Siege Mode", prix: "3,99€", rx}] (soundtracks, wallpapers, art books left out)
async function dlcBoutique(appid) {
  const info = async (id) => Object.values(JSON.parse(await curl(`https://store.steampowered.com/api/appdetails?appids=${id}&cc=fr&l=french`)))[0]?.data;
  const ids = ((await info(appid).catch(() => null))?.dlc || []).slice(0, 20);
  const out = [];
  for (const id of ids) {
    const d = await info(id).catch(() => null);
    if (!d?.name || /soundtrack|\bost\b|wallpaper|art ?book|artbook|digital (?:art|book)|comic/i.test(d.name)) continue;
    const nom = d.name.replace(/^[^:–]*[:–]\s*/, "").replace(/^-\s*/, "").trim() || d.name;
    const mot = nom.replace(/\b(?:mode|pack|dlc|expansion|bundle|edition|content|add-?on)\b/gi, "").replace(/\s{2,}/g, " ").trim();
    const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const motifs = [esc(nom), ...(mot.length >= 4 && mot !== nom ? [`${esc(mot)} mode`, `mode ${esc(mot)}`, `${esc(mot)} (?:dlc|expansion)`] : [])];
    out.push({ nom, prix: d.is_free ? "gratuit" : d.price_overview?.final_formatted || "payant", rx: new RegExp(`\\b(?:${motifs.join("|")})\\b`, "i") });
  }
  return out;
}

// achievements played online or needing a paid DLC: out of the story chapters (online ones always, DLC ones only from
// the leftovers chapter) into one chapter per DLC / « Succès en ligne », opened by a warning (RE6: 20 versus-mode
// achievements were lost in « Succès non couverts »)
function regrouperEnLigne(soluce, succes, etapes) {
  const parApi = new Map(succes.map((s) => [s.api, s]));
  // an online game (Overwatch, Sea of Thieves): nothing moves, one warning at the top of the walkthrough
  if (succes.filter((s) => s.online).length > succes.length / 2) {
    soluce.chapitres[0]?.etapes.unshift({ k: "warn", nom: "Jeu en ligne", d: "La plupart des succès de ce jeu se font en ligne, avec d'autres joueurs : il faut une connexion internet (et parfois un abonnement ou un groupe).", r: false, medias: [] });
    return;
  }
  const restes = /^(?:autres succès|succès non couverts|hors guide)/i;
  const groupes = new Map();
  for (const c of soluce.chapitres) {
    const reste = c.autres || restes.test(c.nom || "");
    c.etapes = c.etapes.filter((e) => {
      const s = e.k === "ach" && parApi.get(e.api);
      if (!s || !(s.online || (s.dlc && reste))) return true;
      const cle = s.dlc ? s.dlc.toLowerCase() : "";
      if (!groupes.has(cle)) groupes.set(cle, { dlc: s.dlc, online: false, etapes: [] });
      const g = groupes.get(cle); g.online ||= s.online; g.etapes.push(e);
      return false;
    });
  }
  if (!groupes.size) return;
  soluce.chapitres = soluce.chapitres.filter((c) => c.etapes.some((e) => !e.zone && !(e.k === "warn" && /hors guide/i.test(e.nom || ""))));
  const avecIds = etapes.length && etapes.every((e) => /^e\d+$/.test(e.id));
  for (const g of groupes.values()) {
    if (g.online) for (const e of g.etapes) parApi.get(e.api).online = true;
    const nom = g.dlc ? `DLC : ${g.dlc}${g.online ? " (en ligne)" : ""}` : "Succès en ligne";
    const d = [g.dlc ? `Ces succès demandent un contenu à acheter à part sur Steam (${g.dlc}).` : "",
      g.online ? "Ils se jouent EN LIGNE avec d'autres joueurs, impossible seul : vérifie qu'il reste du monde, ou organise-toi avec un ami." : ""].filter(Boolean).join(" ");
    soluce.chapitres.push({ nom, resume: `${g.etapes.length} succès`, etapes: [{ k: "warn", nom: g.online ? "En ligne" + (g.dlc ? " + DLC" : "") : "DLC", d, r: false, medias: [] }, ...g.etapes] });
    if (avecIds) {
      const id = "e" + (etapes.length + 1);
      etapes.push({ id, nom });
      for (const e of g.etapes) parApi.get(e.api).etape = id;
    }
  }
}

async function construireGuide(rec, onEtape = () => {}) {
  const list = rec.steamList || [];
  if (!list.length) throw new Error("liste des succès Steam vide");
  onEtape("Liste des succès en anglais (les guides sont souvent en anglais)…");
  const en = await listeAnglaise(rec.appid);
  const jeuEn = en.jeu || rec.name;
  const achs = list.map((a) => {
    const e = en.m[a.api] || {};
    const noms = [e.name, a.name].filter(Boolean);
    return { api: a.api, nom: a.name, nomEn: e.name || a.name, desc: a.desc, descEn: e.desc || "", done: a.done, noms, cles: [...new Set(noms.map(cleNom).filter((k) => k.trim().length >= 3))] };
  });
  const toutesCles = achs.flatMap((a) => a.cles);

  // sources
  onEtape("Recherche des guides de la communauté Steam…");
  const guides = await chercherGuidesSteam(rec.appid, jeuEn);
  const sources = [];
  for (const g of guides) {
    onEtape("Lecture du guide Steam « " + g.titre.slice(0, 60) + " »…");
    try { sources.push(await lireUrl(`https://steamcommunity.com/sharedfiles/filedetails/?id=${g.id}`)); } catch (e) { console.warn(g.id, e); }
  }
  onEtape("Recherche web d'autres guides…");
  const web = await chercherWeb(`"${jeuEn}" achievement guide roadmap`).catch(() => []);
  let nWeb = 0;
  for (const r of web) {
    if (nWeb >= 2) break;
    if (sources.some((s) => memePage(s.url, r.url)) || /steamcommunity\.com\/(app|id|profiles)\//.test(r.url) || autreEpisode(r.titre, jeuEn)) continue;
    onEtape("Lecture : " + r.url.replace(/^https:\/\/(www\.)?/, "").slice(0, 70));
    try { const s = await lireUrl(r.url); if (!autreEpisode(s.titre, jeuEn)) { sources.push(s); nWeb++; } } catch {}
  }
  // PowerPyx: the trophy guide (each achievement explained) and, for story games, one walkthrough page per chapter
  // with every collectible: read together as one source whose big headings are the chapters
  onEtape("Recherche sur PowerPyx…");
  const pp = await powerpyxPages(jeuEn).catch(() => []);
  const tg = pp.find((x) => /trophy-guide/.test(x.url) && !/dlc/.test(x.url));
  if (tg && !sources.some((s) => s.url === tg.url)) { onEtape("Lecture du guide des trophées PowerPyx…"); try { sources.push(await lireUrl(tg.url)); } catch {} }
  const chaps = pp.filter((x) => /chapter-\d+.*walkthrough/.test(x.url)).slice(0, 80);
  if (chaps.length >= 3) {
    const pages = new Array(chaps.length);
    let lus = 0;
    const file = chaps.map((c, i) => i);
    await Promise.all([0, 1, 2].map(async () => {
      while (file.length) {
        const i = file.shift();
        try { pages[i] = await lireUrl(chaps[i].url); } catch {}
        onEtape(`Lecture de la soluce PowerPyx : ${++lus}/${chaps.length} chapitres…`);
      }
    }));
    const motsJeu = new Set([...norm(jeuEn).split(" "), "2", "ii", "part", "remastered"]);
    const lignes = [];
    pages.forEach((p, i) => {
      if (!p) return;
      const nom = (p.titre || chaps[i].titre).replace(/\s*\(?(?:TLOU|PS\d)[^)]*\)?/gi, "").split(/\s+/).filter((w, k, all) => !all.slice(0, k + 1).every((x) => motsJeu.has(norm(x)))).join(" ").replace(/\bwalkthrough\b/i, "").replace(/\s{2,}/g, " ").replace(/^[\s:–-]+|[\s:–-]+$/g, "");
      // the page's introduction ("this walkthrough will guide you…", counts) becomes one line: what to find here
      const h0 = p.lignes.findIndex((l) => l.h);
      const compte = (h0 > 0 ? p.lignes.slice(0, h0) : []).flatMap((l) => l.t.split("•")).map((x) => x.trim()).filter((x) => /^[A-Za-z' ]{3,30}:\s*\d+$/.test(x));
      lignes.push({ t: /chap/i.test(nom) ? nom : "Chapter " + (i + 1) + " " + nom, h: 1, m: [] },
        ...(compte.length ? [{ t: "To find in this chapter: " + compte.join(" · "), h: 0, m: [] }] : []),
        // the page ends with "This finishes Chapter 1…", links to the other chapters, share buttons: cut there
        ...p.lignes.slice(Math.max(h0, 0), (() => { const k = p.lignes.findIndex((l, j) => j > h0 && /^(this|that) (finishes|concludes|completes|ends|wraps up)\b|^for all other chapter|^prev\b|^share$/i.test(l.t)); return k > 0 ? k : undefined; })()).map((l) => ({ ...l, h: l.h ? Math.max(l.h, 2) : 0 })));
    });
    if (lignes.length > 50) sources.push({ titre: "PowerPyx : soluce chapitre par chapitre", url: chaps[0].url.replace(/chapter-.*$/, "walkthrough/"), type: "web", lignes });
  }
  if (!sources.length) throw new Error("aucun guide trouvé pour ce jeu (ni Steam ni web)");

  onEtape("Contenus additionnels (DLC) sur la boutique Steam…");
  const dlcs = await dlcBoutique(rec.appid).catch(() => []);
  // each achievement: best passage across sources
  onEtape(`Découpage de ${sources.length} guides, succès par succès…`);
  const succes = achs.map((a) => {
    const vus = [];
    for (const s of sources) { const f = trouverSucces(s, a.noms, toutesCles, jeuEn); if (f) vus.push({ s, f }); }
    vus.sort((x, y) => y.f.sc - x.f.sc);
    const dedie = vus.find((v) => v.f.dedie);
    const sans = [a.nom, a.nomEn, a.desc, a.descEn];
    const b = vus.find((v) => !v.f.dedie && texteDe(v.f.lignes, sans).length >= 20) || dedie || vus[0];
    const texte = b ? texteDe(b.f.lignes, sans) : "";
    const tous = vus.map((v) => texteDe(v.f.lignes, [])).join("\n");
    const ratable = estRatable(tous);
    const bug = phraseAvec(tous, MOT.bug, 240) || (dedie && MOT.bug.test(dedie.s.titre) ? dedie.s.titre : "");
    const coll = COLL_RX.test(`${a.nom} ${a.desc} ${a.nomEn} ${a.descEn}`);
    return {
      api: a.api, nom: a.nom, etape: null, partie: 1,
      ratable, conditionnel: MOT.condition.test(`${a.descEn} ${a.desc} ${tous}`.slice(0, 3000)),
      collectible: coll, online: MOT.enLigne.test(`${a.descEn} ${a.desc}`) || MOT.enLigne.test(phrases(texte).slice(0, 2).join(" ")) || MOT.enLigneSeul.test(tous.slice(0, 4000)),
      dlc: (() => {
        const titre = vus.find((v) => v.f.dlc)?.f.dlc || "";
        const d = dlcs.find((x) => x.rx.test(`${titre} ${a.nomEn} ${a.descEn} ${a.desc} ${texte.slice(0, 400)}`));
        return d ? `${d.nom}, ${d.prix}` : titre.replace(/^(?:dlc|downloadable content)\s*[:–-]\s*/i, "") || null;
      })(),
      fiabilite: vus.filter((v) => v.f.sc >= 9).length >= 2 ? "sure" : b ? "probable" : "doute",
      type: coll ? "collection" : "autre",
      comment: couper(texte, 700),
      bug: !!bug,
      piege: bug || (ratable ? phraseAvec(tous.replace(MOT.pasRatable, " "), MOT.ratable, 240) : ""),
      rattrapage: ratable ? phraseAvec(tous, MOT.rattrapage, 180) : "",
      _dedie: dedie && dedie !== b ? dedie.s.titre : "",
      medias: !b ? [] : b.f.lignes.flatMap((l) => l.m).slice(0, 3),
      src: b ? b.s.url : null,
      _pos: b ? { url: b.s.url, i: b.f.i } : null,
      _tous: tous,
    };
  });

  // optional AI help (aideIA, absent by default): rewrites each explanation in French from every passage found and judges
  // whether it can be missed. Any failure or odd answer keeps the engine's own text.
  // aideIALot (optional, Claude): the same fiches asked all at once, Map api → fiche
  if (typeof aideIA === "function" || typeof aideIALot === "function") {
    const demande = (s) => { const a = achs.find((x) => x.api === s.api); return { api: s.api, nom: a.nom, nomEn: a.nomEn, desc: a.desc, descEn: a.descEn, passages: s._tous.slice(0, 6000), dlcs: dlcs.map((d) => `${d.nom} (${d.prix})`) }; };
    const lot = typeof aideIALot === "function" ? await aideIALot(succes.filter((s) => s._tous && !s.bug).map(demande), onEtape).catch(() => new Map()) : null;
    let n = 0;
    for (const s of succes) {
      if (!lot) onEtape(`Relecture des succès… ${++n}/${succes.length}`);
      if (!s._tous || s.bug) continue;
      const r = lot ? lot.get(s.api) : await aideIA(demande(s)).catch(() => null);
      if (!r || typeof r.explication !== "string" || r.explication.trim().length < 20) continue;
      const txt = (v) => (typeof v === "string" ? couper(v.trim(), 240) : "");
      Object.assign(s, { comment: couper(r.explication.trim(), 700), ratable: r.ratable === true, piege: r.ratable === true ? txt(r.piege) : "", rattrapage: r.ratable === true ? txt(r.rattrapage) : "", _ia: true });
      if (typeof r.enLigne === "boolean") s.online = r.enLigne;
      if (typeof r.dlc === "string") s.dlc = r.dlc.trim() ? couper(r.dlc.trim(), 80) : null;
    }
  }
  for (const s of succes) delete s._tous;

  const jeux = jeuxCollection(achs, sources, `${jeuEn} ${rec.name}`);
  const jeuDe = new Map(); (jeux || []).forEach((j, k) => j.apis.forEach((a) => jeuDe.set(a, k)));

  // walkthrough → steps (game order) + step-by-step walkthrough
  const notes = sources.map((s) => ({ s, ...noteSource(s, achs) })).sort((a, b) => b.score - a.score);
  const best = notes.find((n) => n.ch || n.tp);
  let etapes = [], soluce = null;
  if (best?.ch) {
    const chs = best.ch.slice(0, 80).map((c) => nomChapitre(c, best.s.lignes));
    etapes = chs.map((c, k) => ({ id: "e" + (k + 1), nom: c.base || c.nom, lieu: c.lieu }));
    for (const s of succes) {
      // where the walkthrough names it first
      const a = achs.find((x) => x.api === s.api);
      const li = best.s.lignes.findIndex((l) => { const n = " " + norm(l.t) + " "; return a.cles.some((k) => (k.trim().length >= 6 || n.length <= k.length + 28) && n.includes(k)); });
      const c = li >= 0 ? chs.findIndex((c) => li >= c.de && li < c.a) : -1;
      if (c >= 0) s.etape = "e" + (c + 1);
    }
    soluce = { chapitres: chs.map((c, ci) => ({ _ci: ci, nom: c.base || c.nom, lieu: c.lieu, resume: "", etapes: etapesSoluce(best.s.lignes.slice(c.de + 1, c.a).filter((l, j) => c.de + 1 + j !== c.sauf), achs) })).filter((c) => c.etapes.some((e) => !e.zone)) };
    tisserSucces(soluce, chs, succes, achs, jeuEn);
  } else if (best?.tp) {
    soluce = { chapitres: [{ nom: "Soluce vidéo", dejaFr: true, resume: "", etapes: etapesSoluce(best.tp.map((x) => ({ t: best.s.lignes[x.i].t, h: 0, m: [] })), achs).map((e, k) => ({ ...e, vid: best.tp[k]?.vid })) }] };
  }
  if (soluce) {
    decouperLongs(soluce, achs);
    // a collection: each chapter says which game (the one most of its achievements belong to)
    if (jeux) for (const c of soluce.chapitres) {
      if (c.autres) continue;
      const vote = {}; for (const e of c.etapes) if (e.api && jeuDe.has(e.api)) vote[jeuDe.get(e.api)] = (vote[jeuDe.get(e.api)] || 0) + 1;
      const k = Object.entries(vote).sort((a, b) => b[1] - a[1])[0]?.[0];
      if (k != null) c.jeu = jeux[k].nom;
    }
    for (const c of soluce.chapitres) {
      const n = (k) => c.etapes.filter((e) => e.k === k).length;
      delete c._ci;
      c.resume = [n("item") && `${n("item")} objet${n("item") > 1 ? "s" : ""}`, n("choice") && `${n("choice")} choix`, n("ach") && `${n("ach")} succès`, n("warn") && `${n("warn")} point${n("warn") > 1 ? "s" : ""} de non-retour`].filter(Boolean).join(" · ");
    }
    soluce.source = best.s.url; soluce.sourceTitre = best.s.titre;
  }
  // optional AI walkthrough (aideSoluce: the AI factory only): the AI writes the step-by-step in French from the best
  // guide's text. Kept: PowerPyx's chapter-by-chapter walkthrough (better than what fits in the AI's memory).
  let soluceIA = false;
  if (typeof aideSoluce === "function" && !/^PowerPyx : soluce/.test(best?.s.titre || "")) {
    const r = await soluceParIA(sources, notes, achs, succes, onEtape).catch((e) => { console.warn("soluce IA", e); return null; });
    if (r) { soluce = r.soluce; etapes = r.etapes; soluceIA = true; }
  }
  // a collection: one step per game (its achievements under it), the runs counted game by game
  if (jeux) {
    const de = jeuDe;
    etapes = jeux.map((j, k) => ({ id: "j" + (k + 1), nom: j.nom, jeu: true }));
    for (const s of succes) s.etape = "j" + (de.get(s.api) + 1);
    succes.sort((a, b) => de.get(a.api) - de.get(b.api) || (rec.pct?.[b.api] ?? -1) - (rec.pct?.[a.api] ?? -1));
  }
  // without chapters: most common achievements first
  if (!etapes.length) succes.sort((a, b) => (rec.pct?.[b.api] ?? -1) - (rec.pct?.[a.api] ?? -1));

  // overview figures found in the guides
  const tout = sources.map((s) => s.lignes.map((l) => l.t).join("\n")).join("\n");
  const cherche = (rx) => (tout.match(rx) || [])[1]?.trim().replace(/[.;,]+$/, "") || "";
  const duree = cherche(/(?:time|hours?)[^\n:]{0,25}(?:100 ?%|platinum|all achievements|completion)[^\n:]{0,12}[:\-–]\s*([^\n]{2,40})/i)
    || cherche(/(?:100 ?%|platinum|completion)[^\n:]{0,20}(?:time|takes?)[^\n:]{0,12}[:\-–]?\s*(~?\d+\s*(?:[-–]|to)?\s*\d*\s*(?:hours?|hrs?|h)\b)/i);
  const parties = cherche(/(?:minimum )?(?:number of )?play ?throughs?[^\n:]{0,25}[:\-–]\s*([^\n]{1,50})/i);
  const runs = jeux ? planCollection(jeux, achs, succes) : planParties(achs, succes, tout);
  const intro = sources.flatMap((s) => {
    const big = s.lignes.map((l, i) => (l.h && l.h <= 1 ? i : -1)).filter((i) => i >= 0);
    const end = Math.min(big[1] ?? 40, 40);
    return s.lignes.slice(0, end).filter((l) => !l.h && l.t.length > 40 && l.t.length < 400 && MOT.conseil.test(l.t)).map((l) => l.t);
  }).slice(0, 5);

  // French
  onEtape("Traduction en français…");
  const textes = [...succes.flatMap((s) => (s._ia ? [] : [s.comment, s.piege, s.rattrapage])), ...etapes.filter((e) => !e.jeu).map((e) => e.nom), ...intro, duree, parties, runs.citation,
    ...(soluce && !soluceIA ? soluce.chapitres.flatMap((c) => [c.dejaFr ? "" : c.nom, c.sous, ...c.etapes.map((e) => e.zone || e.d)]) : [])];
  const fr = await traduire(textes, (a, b) => onEtape(`Traduction en français… ${a}/${b}`));
  for (const s of succes) {
    if (!s._ia) { s.comment = fr(s.comment); s.piege = fr(s.piege); s.rattrapage = fr(s.rattrapage); }
    if (s.bug) s.piege = "Succès bugué : " + s.piege;
    if (s._dedie) s.rattrapage = `Un guide Steam explique comment l'obtenir quand même (« ${s._dedie} ») : clique sur le nom du succès → 🔎 pour le détail.`;
    delete s._pos; delete s._dedie; delete s._ia;
  }
  const avecLieu = (x) => { x.nom = (x.dejaFr ? x.nom : fr(x.nom)) + (x.lieu ? " : " + x.lieu : ""); delete x.lieu; delete x.dejaFr; };
  for (const e of etapes) { if (e.jeu) delete e.jeu; else avecLieu(e); }   // a game's title stays as it is
  if (soluce && !soluceIA) for (const c of soluce.chapitres) {
    avecLieu(c);
    if (c.sous) c.nom += " · " + fr(c.sous);
    if (c.sousFr) c.nom += " · " + c.sousFr;
    if (c.jeu) c.nom = c.jeu + " · " + c.nom;   // a game's title stays as it is
    delete c.sous; delete c.sousFr; delete c.jeu;
    for (const e of c.etapes) { if (e.zone) e.zone = fr(e.zone); else e.d = fr(e.d); } }
  if (soluce) for (const c of soluce.chapitres) for (const e of c.etapes) if (e._s) {
    const s = e._s, a = achs.find((x) => x.api === s.api);
    e.d = couper(phrases(s.comment).slice(0, 3).join(" ") || s.comment || a.desc || "", 400);
    e.r = !!s.ratable;
    e.medias = (s.medias || []).filter((m) => !m.video).slice(0, 1);
    delete e._s;
  }

  if (soluce) regrouperEnLigne(soluce, succes, etapes);

  const nTrouves = succes.filter((s) => s.src).length, nRat = succes.filter((s) => s.ratable).length;
  const guide = {
    resume: `Guide assemblé automatiquement à partir de ${sources.length} guide${sources.length > 1 ? "s" : ""} (${sources.filter((s) => s.type === "steam").length} de la communauté Steam) : ${nTrouves}/${succes.length} succès expliqués, ${nRat} repéré${nRat > 1 ? "s" : ""} comme ratable${nRat > 1 ? "s" : ""}. Les ratables sont détectés par mots-clés : en cas de doute, ouvre la source.`,
    narratif: !!soluce, duree100: fr(duree), parties: jeux ? `${runs.plan.length} (${jeux.length} jeux, estimé)` : fr(parties) || `${runs.plan.length} (${runs.annonce ? "d'après les guides" : "estimé"})`,
    plan: runs.plan, planAuMoins: runs.auMoins, planInfo: runs.annonce ? `Les guides annoncent ${runs.annonce} partie${runs.annonce > 1 ? "s" : ""}` + (runs.citation ? ` (« ${couper(fr(runs.citation).trim(), 110)} »).` : ".") : runs.pourquoi, etapes, debut: intro.map(fr), succes,
    sources: sources.map((s) => ({ titre: s.titre, url: s.url })),
  };
  return { guide, soluce };
}

// ---- 8. One achievement: dig further (more pages + a video) ----
async function fouillerSucces(rec, r, onEtape = () => {}) {
  const en = await listeAnglaise(rec.appid);
  const e = en.m[r.api] || {};
  const noms = [e.name, r.st?.name || r.nom].filter(Boolean);
  const jeuEn = en.jeu || rec.name;
  const autres = Object.values(en.m).map((x) => cleNom(x.name));
  onEtape("Recherche web…");
  const res = [
    ...await chercherWeb(`${jeuEn} "${noms[0]}" achievement`, 8).catch(() => []),
    ...await chercherWeb(`${jeuEn} ${noms[0]} trophy guide how to`, 8).catch(() => []),
    ...(rec.guide?.sources || []).map((s) => ({ titre: s.titre, url: s.url })),
  ].filter((x) => !/steamcommunity\.com\/(app|id|profiles)\//.test(x.url))   // lists of guides, not a guide
    .sort((a, b) => !!idGuide(b.url) - !!idGuide(a.url));   // Steam guides first: sites often copy them
  // the page the guide already quotes for this achievement brings nothing new
  const extraits = [], vus = r.src ? [r.src] : [];
  // a copy of a page already read (same sentences)
  const pareil = (a, b) => { const pa = phrases(a).map(norm), pb = new Set(phrases(b).map(norm)); return pa.length > 0 && pa.filter((x) => pb.has(x)).length / pa.length > 0.3; };
  for (const x of res) {
    if (extraits.length >= 4 || vus.some((u) => memePage(u, x.url))) continue;
    vus.push(x.url);
    onEtape("Lecture : " + x.url.replace(/^https:\/\/(www\.)?/, "").slice(0, 70));
    try {
      const s = await lireUrl(x.url);
      const f = trouverSucces(s, noms, autres, jeuEn);
      if (!f) continue;
      const t = texteDe(f.lignes, [...noms, e.desc, r.st?.desc]), max = f.dedie ? 4000 : 1800;
      if (t.length < 40 || extraits.some((y) => pareil(t, y.texte) || pareil(y.texte, t))) continue;
      extraits[f.dedie ? "unshift" : "push"]({ titre: s.titre, url: s.url, texte: couper(t, max), bug: phraseAvec(t, MOT.bug, 240), medias: f.lignes.flatMap((l) => l.m).filter((m) => !m.video).slice(0, f.dedie ? 8 : 4) });
    } catch {}
  }
  onEtape("Recherche de vidéos…");
  const videos = (await youtubeSearch(`${jeuEn} ${noms[0]} achievement guide`).catch(() => [])).slice(0, 3);
  onEtape("Traduction…");
  const bug = extraits.map((x) => x.bug).find(Boolean) || "";
  // line by line: the page's headings and paragraphs stay apart
  const fr = await traduire([...extraits.flatMap((x) => x.texte.split("\n")), bug]);
  for (const x of extraits) { x.texte = x.texte.split("\n").map(fr).join("\n"); delete x.bug; }
  return { at: Date.now(), mode: "auto", extraits, videos, piege: bug ? "Succès bugué : " + fr(bug) : "" };
}
