/* ---------- Version publique : guide assemblé sans IA, compte Steam choisi au premier lancement ---------- */
// The whole guide (and the step-by-step walkthrough when a guide has chapters) in one go
async function generate() {
  if (!G) return;
  if (G.guide && G.source !== "basique" && !confirm("Refaire le guide ? (tes cases cochées dans la soluce sont gardées si elle ne change pas)")) return;
  const rec = G;
  let stop = false;
  ctl = { abort: () => { stop = true; } };
  showBusy("Je cherche les guides de " + rec.name + " et j'assemble le tien… (30 s à 2 min)");
  try {
    if (rec.appid) await syncSteam(true, rec);
    if (!rec.steamList?.length) throw new Error("impossible de lire la liste des succès sur Steam. Vérifie ta connexion, et que les « Détails de jeu » de ton profil Steam sont publics.");
    await ensureGameInfo(rec);
    const { guide, soluce } = await construireGuide(rec, (t) => {
      if (stop) throw new Error("arrêté");
      $("#busyText").textContent = t;
      if (!/^Traduction en français… \d/.test(t)) logBusy(t);
    });
    await patchRec(rec.key, (x) => {
      x.guide = guide; x.guideAt = Date.now(); x.source = "auto";
      if (soluce) {
        // same walkthrough as before: ticked boxes stay
        const keep = x.soluce?.source === soluce.source && x.soluce.chapitres.length === soluce.chapitres.length
          && x.soluce.chapitres.every((c, i) => c.etapes.length === soluce.chapitres[i].etapes.length);
        x.soluce = { at: Date.now(), avant: guide.debut, doutes: [], ...soluce };
        if (!keep) x.soluceDone = {};
      }
    });
    hideBusy();
    if (G?.key === rec.key) render(); else notify(`Guide de ${rec.name} prêt.`);
    renderSaved();
  } catch (e) {
    hideBusy();
    showError(stop ? "Création du guide arrêtée." : "Création du guide impossible : " + (e?.message || e));
    if (G?.key === rec.key && !G.guide) render();
  }
}
function generateSoluce() { return generate(); }

// One achievement: more web pages + a video (no AI)
async function generateDetail(r) {
  if (!canDetail() || detailBusy.has(r.api)) return;
  const rec = G;
  const say = (t) => { detailBusy.set(r.api, t); for (const e of document.querySelectorAll(`[data-det-busy="${r.api}"]`)) e.textContent = t; };
  say("Recherche…"); render();
  try {
    const d = await fouillerSucces(rec, r, say);
    await patchRec(rec.key, (x) => { (x.details ||= {})[r.api] = d; });
    actOpen.delete(r.api);
  } catch (e) { showError("Recherche impossible : " + (e?.message || e)); }
  finally { detailBusy.delete(r.api); render(); }
}

// ---- Steam account: asked once, can be changed (top right) ----
async function steamProfil(id64) {
  const doc = new DOMParser().parseFromString(await curl(`https://steamcommunity.com/profiles/${id64}/?xml=1`), "text/xml");
  const id = (doc.querySelector("steamID64")?.textContent || "").trim();
  if (!id) return null;
  return { id64: id, persona: (doc.querySelector("steamID")?.textContent || "").trim() || id, public: (doc.querySelector("privacyState")?.textContent || "").trim() === "public" };
}
async function lienVersId(txt) {
  txt = String(txt).trim();
  const p = txt.match(/(\d{17})/);
  if (p) return p[1];
  const name = (txt.match(/steamcommunity\.com\/id\/([^/?#\s]+)/) || [])[1] || (/^[\w-]{2,32}$/.test(txt) ? txt : null);
  if (!name) return null;
  const doc = new DOMParser().parseFromString(await curl(`https://steamcommunity.com/id/${encodeURIComponent(name)}/?xml=1`), "text/xml");
  return (doc.querySelector("steamID64")?.textContent || "").trim() || null;
}
function afficherCompte() {
  $("#mode").replaceChildren("Steam : " + (steam.persona || steam.id64 || "aucun compte") + " · ",
    h("button", { type: "button", class: "lnk", onclick: compteSetup }, "changer de compte"));
}
async function compteSetup() {
  const box = $("#compteBox");
  let info = {};
  try { info = await (await api("/api/compte")).json(); } catch {}
  const msg = h("div", { class: "log", "aria-live": "polite" });
  const choisir = async (id64) => {
    msg.textContent = "Vérification du profil…";
    try {
      const p = await steamProfil(id64);
      if (!p) { msg.textContent = "Profil Steam introuvable : vérifie le lien."; return; }
      await api("/api/compte", { method: "POST", body: JSON.stringify({ id64: p.id64, persona: p.persona }) });
      steam.id64 = p.id64; steam.persona = p.persona;
      afficherCompte(); renderSaved();
      if (G) { await syncSteam(true); render(); }
      if (p.public) { box.hidden = true; return; }
      box.replaceChildren(h("h2", { text: `Ton profil Steam (${p.persona}) est privé` }),
        h("p", { text: "Pour que le Chasseur voie tes succès, mets ton profil et tes « Détails de jeu » en public :" }),
        h("ol", { class: "tips" },
          h("li", { text: "Clique sur « Ouvrir mes paramètres Steam » (connecte-toi si Steam le demande)." }),
          h("li", { text: "« Mon profil » : Public. « Détails de jeu » : Public. Enregistre." }),
          h("li", { text: "Reviens ici : c'est tout. Rien d'autre n'est rendu public." })),
        h("div", { class: "row" },
          h("a", { class: "btnlink", href: "https://steamcommunity.com/my/edit/settings", target: "_blank", rel: "noopener" }, "Ouvrir mes paramètres Steam ↗"),
          h("button", { type: "button", class: "primary", onclick: () => { box.hidden = true; } }, "C'est fait")));
    } catch (e) { msg.textContent = "Steam ne répond pas : " + e.message; }
  };
  const lien = h("input", { type: "text", placeholder: "Lien de ton profil Steam (steamcommunity.com/id/… ou /profiles/…)", "aria-label": "Lien du profil Steam", style: "flex:1;min-width:220px" });
  box.replaceChildren(
    h("h2", { text: info.choisi ? "Changer de compte Steam" : "Bienvenue ! Quel est ton compte Steam ?" }),
    h("p", { class: "muted", text: "Le Chasseur lit tes succès sur ton profil Steam public. Pas de mot de passe, rien n'est envoyé ailleurs." }),
    info.comptes?.length
      ? h("div", { class: "row" }, h("span", { text: "Comptes trouvés sur ce PC :" }),
          ...info.comptes.map((c) => h("button", { type: "button", class: "primary", onclick: () => choisir(c.id64) }, "👤 " + (c.persona || c.id64))))
      : h("p", { class: "muted", text: "Steam n'a pas de compte enregistré sur ce PC : colle le lien de ton profil." }),
    h("form", { class: "row", onsubmit: async (e) => {
      e.preventDefault();
      msg.textContent = "Recherche du profil…";
      const id = await lienVersId(lien.value).catch(() => null);
      if (!id) { msg.textContent = "Lien pas reconnu. Dans Steam : clic sur ton pseudo > Profil, puis copie l'adresse de la page."; return; }
      choisir(id);
    } }, lien, h("button", { type: "submit" }, "Valider")),
    msg,
    ...(info.choisi ? [h("div", {}, h("button", { type: "button", onclick: () => { box.hidden = true; } }, "Annuler"))] : []));
  box.hidden = false;
  box.scrollIntoView({ block: "nearest" });
}
