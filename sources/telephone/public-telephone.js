/* ---------- 📱 Suivre ses guides sur son téléphone (version publique) ----------
   outils\Chasseur-Telephone.exe ouvre l'accès au Wi-Fi de la maison ; l'adresse du QR code contient la clé (telephone.txt). */
const TEL_CSS = `
.tel-fond { position: fixed; inset: 0; z-index: 30; background: rgba(5, 8, 12, .7); display: grid; place-items: center; padding: 16px; overflow: auto }
.tel-box { background: var(--panel); color: var(--ink); border: 1px solid var(--line); border-radius: 16px; padding: 20px; width: min(560px, 100%); display: grid; gap: 12px }
.tel-box h2 { margin: 0; font-size: 1.25rem }
.tel-qr { justify-self: center; background: #fff; padding: 10px; border-radius: 12px; line-height: 0 }
.tel-qr svg { width: 230px; height: 230px }
.tel-url { font-family: var(--f-mono); font-size: .85rem; word-break: break-all; text-align: center; user-select: all }
.tel-box ol { margin: 0; padding-left: 20px; display: grid; gap: 4px }
.tel-box details { border-top: 1px solid var(--line); padding-top: 10px }
.tel-box summary { cursor: pointer; font-weight: 600 }
.tel-row { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end }
`;
document.head.append(h("style", { text: TEL_CSS }));

async function telEtat(action) {
  const r = await api("/api/telephone" + (action ? "?action=" + action : ""), action ? { method: "POST" } : {});
  return r.json();
}
function telQr(url) {
  const q = qrcode(0, "M"); q.addData(url); q.make();
  const box = h("div", { class: "tel-qr", role: "img", "aria-label": "QR code de l'adresse pour le téléphone" });
  box.innerHTML = q.createSvgTag({ cellSize: 5, margin: 2, scalable: true });   // made here from the address, no outside content
  return box;
}
async function ouvrirTelephone() {
  document.querySelector(".tel-fond")?.remove();
  const box = h("div", { class: "tel-box", role: "dialog", "aria-modal": "true", "aria-label": "Suivre sur mon téléphone" });
  const fond = h("div", { class: "tel-fond", tabindex: "-1", onclick: (e) => { if (e.target === fond) fond.remove(); }, onkeydown: (e) => { if (e.key === "Escape") fond.remove(); } }, box);
  document.body.append(fond); fond.focus();
  const fermer = h("button", { type: "button", onclick: () => fond.remove() }, "Fermer");
  const montrer = (...kids) => box.replaceChildren(h("h2", { text: "📱 Suivre sur mon téléphone" }), ...kids.filter(Boolean));
  const agir = async (action, attente) => {
    montrer(h("p", { class: "muted", text: attente }));
    try { afficher(await telEtat(action)); } catch (e) { montrer(h("p", { text: "Problème : " + e.message }), h("div", { class: "tel-row" }, fermer)); }
  };
  const afficher = (st) => {
    if (!st.actif) {
      montrer(
        h("p", { text: "Ouvre tes guides sur ton téléphone et coche la soluce pas à pas depuis ton canapé : ce que tu coches sur le téléphone se coche aussi ici, et inversement." }),
        h("p", { class: "muted", text: "Il faut que ce PC et le téléphone soient sur le même Wi-Fi, et que Chasseur de Succès soit ouvert sur le PC. Rien ne passe par Internet." }),
        h("p", { class: "muted", text: "Au premier lancement, Windows peut demander d'autoriser « Chasseur de Succès - téléphone » : clique sur « Autoriser »." }),
        h("div", { class: "tel-row" }, fermer, h("button", { type: "button", class: "primary", onclick: () => agir("on", "Démarrage…") }, "Activer")));
      return;
    }
    if (!st.pret) {
      montrer(h("p", { text: st.erreur ? "Le téléphone ne peut pas être activé : " + st.erreur + "." : "Démarrage de l'accès téléphone…" }),
        h("div", { class: "tel-row" }, fermer, h("button", { type: "button", onclick: () => agir("on", "Démarrage…") }, "Réessayer")));
      if (!st.erreur) setTimeout(() => { if (fond.isConnected) agir(null, "Démarrage de l'accès téléphone…"); }, 1500);
      return;
    }
    const urls = st.urls || [];
    if (!urls.length) {
      montrer(h("p", { text: "Ce PC n'est connecté à aucun réseau local (Wi-Fi ou câble) : le téléphone ne peut pas le joindre." }), h("div", { class: "tel-row" }, fermer));
      return;
    }
    let choix = 0;
    const qrZone = h("div", { style: "display:grid;gap:8px" });
    const dessiner = () => qrZone.replaceChildren(telQr(urls[choix]), h("div", { class: "tel-url", text: urls[choix] }));
    dessiner();
    montrer(
      h("ol", {},
        h("li", { text: "Connecte le téléphone au même Wi-Fi que ce PC." }),
        h("li", { text: "Scanne ce QR code avec l'appareil photo du téléphone et ouvre le lien." }),
        h("li", { text: "Dans le menu du navigateur : « Ajouter à l'écran d'accueil ». L'icône restera valable tant que tu ne fais pas « Nouveau QR code »." })),
      qrZone,
      urls.length > 1 ? h("label", { class: "muted", style: "display:flex;gap:8px;align-items:center;flex-wrap:wrap" }, "Le lien ne s'ouvre pas ? Essaie l'autre adresse de ce PC :",
        h("select", { onchange: (e) => { choix = Number(e.target.value); dessiner(); } }, urls.map((u, i) => h("option", { value: i }, u.split("/")[2])))) : null,
      h("details", {},
        h("summary", { text: "Le téléphone n'arrive pas à ouvrir la page ?" }),
        h("ul", { style: "margin:8px 0;padding-left:20px;display:grid;gap:4px" },
          h("li", { text: "Vérifie que le téléphone est bien sur le Wi-Fi de la maison (pas en 4G/5G, pas sur un Wi-Fi « invités »)." }),
          h("li", { text: "Windows bloque peut-être l'accès : clique ci-dessous, puis « Oui » quand Windows demande l'autorisation administrateur." })),
        h("div", { class: "tel-row" }, h("button", { type: "button", onclick: async (e) => {
          const b = e.currentTarget; b.disabled = true;
          try { const st = await telEtat("parefeu"); b.textContent = st.parefeu === "ok" ? "✓ Autorisé : réessaie sur le téléphone" : "Annulé (Windows n'a pas eu l'autorisation)"; }
          catch (err) { b.textContent = "Problème : " + err.message; }
          b.disabled = false;
        } }, "🛡 Autoriser dans le pare-feu Windows"))),
      h("div", { class: "tel-row" },
        h("button", { type: "button", class: "danger", title: "Coupe l'accès : les téléphones ne peuvent plus ouvrir tes guides", onclick: () => agir("off", "Désactivation…") }, "Désactiver"),
        h("button", { type: "button", title: "Les anciens liens et icônes ne marcheront plus", onclick: () => agir("nouveau", "Nouveau QR code…") }, "Nouveau QR code"),
        fermer));
  };
  await agir(null, "Chargement…");
}
document.getElementById("telBtn").onclick = ouvrirTelephone;
