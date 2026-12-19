/* =====================================================================
   DRESY NA SEZÓNU
   Každý tým může před sezónou změnit vzor a rozložení barev. Používají se jen barvy, které tým už má
   (KIT_DEFAULTS nebo ručně upravené), takže modrobílý tým zůstane modrobílý.
   Uloženo v db.kitS[tým] = { p: vzor, c: rozložení barev, y: sezóna, od které dres platí, m: ručně zvolené barvy }.
   Ruční barvy (m) mají vždy přednost a můžou být jakékoliv; dresy vybírané počítačem je nikdy nemají.
   ===================================================================== */
const KIT_ZMENA = 0.45;      // jaká část soupeřů si před sezónou pořídí nový dres
// vzory: a = výrazná barva, b = druhá barva, u = id pro přechod. Trup je přibližně x 56–194, y 96–164.
const KIT_VZORY = [
    { n: "Bez vzoru", f: () => "" },
    { n: "Pruhy", f: a => [105, 126, 147].map(y => `<rect x="50" y="${y}" width="150" height="11" fill="${a}"/>`).join("") },
    { n: "Svislé proužky", f: a => [66, 82, 98, 114, 131, 147, 163, 179].map(x => `<rect x="${x}" y="90" width="5" height="76" fill="${a}"/>`).join("") },
    { n: "Šerpa", f: (a, b) => `<path d="M58,94 L98,94 L196,160 L196,166 L160,166 L58,97 Z" fill="${a}"/><path d="M104,94 L110,94 L196,152 L196,156 Z" fill="${b}"/>` },
    { n: "Půlený", f: a => `<rect x="125" y="90" width="75" height="76" fill="${a}"/>` },
    { n: "Šíp", f: (a, b) => `<path d="M52,100 L125,136 L198,100 L198,120 L125,156 L52,120 Z" fill="${a}"/><path d="M52,125 L125,161 L198,125 L198,129 L125,165 L52,129 Z" fill="${b}"/>` },
    { n: "Boky", f: (a, b) => [1, -1].map(s => `<g transform="${s < 0 ? "translate(250,0) scale(-1,1)" : ""}"><path d="M50,90 L74,90 Q94,130 80,166 L50,166 Z" fill="${a}"/><path d="M74,90 L78,90 Q98,130 84,166 L80,166 Q94,130 74,90 Z" fill="${b}"/></g>`).join("") },
    { n: "Pás přes hruď", f: (a, b) => `<rect x="50" y="112" width="150" height="36" fill="${a}"/><rect x="50" y="106" width="150" height="3" fill="${b}"/><rect x="50" y="151" width="150" height="3" fill="${b}"/>` },
    { n: "Zuby", f: a => `<path d="M50,166 L50,150 ${Array.from({ length: 10 }, (_, i) => `L${57.5 + i * 15},128 L${65 + i * 15},150`).join(" ")} L200,166 Z" fill="${a}"/>` },
    { n: "Přechod", f: (a, b, u) => `<defs><linearGradient id="kp${u}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${a}" stop-opacity="0"/><stop offset="1" stop-color="${a}"/></linearGradient></defs><rect x="50" y="94" width="150" height="72" fill="url(#kp${u})"/>` },
    { n: "Kosočtverce", f: (a, b) => Array.from({ length: 6 }, (_, i) => { const x = 62 + i * 25; return `<path d="M${x},104 L${x + 12},131 L${x},158 L${x - 12},131 Z" fill="${a}"/>`; }).join("") + `<rect x="50" y="130" width="150" height="2" fill="${b}"/>` }
];
const KIT_BARVY = ["Klasické", "Prohozené", "Barevné rukávy", "Jednobarevné", "Barevná ramena"];
function kitDist(a, b) { const h = x => [1, 3, 5].map(i => parseInt(String(x).slice(i, i + 2), 16) || 0), p = h(a), q = h(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); }
function kitPaleta(k) { return [...new Set(["home", "road"].flatMap(s => ["body", "yoke", "trim", "sleeve", "band", "pants", "socks"].map(x => k[s][x])).filter(Boolean))]; }
// barva z dresu, která je na podkladu dobře vidět; pestrá má přednost před černou, bílou a šedou
function kitKontrast(list, na, krome) {
    const ok = list.filter(c => c && c !== krome && kitDist(c, na) > 105), sat = c => { const v = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)); return Math.max(...v) - Math.min(...v); };
    return ok.find(c => sat(c) > 60) || ok[0] || null;
}
// rozložení barev; mění jen to, kam která týmová barva patří
function kitRozlozeni(k, c) {
    if (c === 1) return { home: k.road, road: k.home };
    if (c < 2) return k; const P = kitPaleta(k);
    ["home", "road"].forEach(s => { const q = k[s], a = kitKontrast([q.yoke, q.sleeve, q.trim, q.pants, q.socks, ...P], q.body) || q.yoke; if (c === 2) { q.sleeve = a; q.yoke = q.body; } else if (c === 3) { q.yoke = q.sleeve = q.body; } else { q.yoke = a; q.sleeve = q.body; } if (kitDist(q.trim, q.body) < 60 && c !== 4) q.trim = a; });
    return k;
}
// volá se z getKit
function kitSeason(tn, k) {
    const S = db.kitS && db.kitS[tn]; if (!S) return k; const P = kitPaleta(k); k = kitRozlozeni(k, S.c || 0);
    if (S.p) ["home", "road"].forEach(s => { const q = k[s]; q.pat = S.p; q.pa = kitKontrast([q.yoke, q.trim, q.sleeve, q.pants, q.socks, ...P], q.body) || q.trim; q.pb = kitKontrast([q.trim, q.yoke, q.sleeve, q.pants, ...P], q.body, q.pa) || q.pa; delete q.band; });
    if (S.m) Object.assign(k.home, S.m);
    return k;
}
// volá se z kitSvg, odtud se vzor dostane na obrazovku i na 3D hráče
function kitPat(c, u) { const V = KIT_VZORY[c.pat]; return V ? V.f(c.pa || c.trim, c.pb || c.trim, u) : ""; }
function kitNahled(tn, p, c, m) { const S = db.kitS; try { db.kitS = Object.assign({}, S, { [tn]: { p, c, m } }); return getKit(tn); } finally { db.kitS = S; } }
// rozložení, která u týmu opravdu vypadají jinak
function kitRuzne(tn) { const seen = new Set(); return KIT_BARVY.map((_, c) => c).filter(c => { const k = kitNahled(tn, 0, c).home, j = ["body", "yoke", "sleeve", "trim", "pants", "socks"].map(x => k[x]).join(); return seen.has(j) ? false : seen.add(j); }); }
function kitMa(tn) { return (db.kitS && db.kitS[tn]) || { p: 0, c: 0, y: 0 }; }
function kitNastav(tn, p, c, m) { (db.kitS = db.kitS || {})[tn] = { p, c, y: db.seasonYear }; if (m && Object.keys(m).length) db.kitS[tn].m = m; }

// když se dresy dvou týmů pletou, vezme se jiný dres ve stejných týmových barvách (místo šedého náhradního)
addEventListener("DOMContentLoaded", () => {
    const puv = window.arcColors; if (!puv) return;
    window.arcColors = function (ut, ot) {
        const r = puv(ut, ot); if (r[1].body !== "#6b7280" || !db.kitS) return r;
        const a = getKit(ut), b = getKit(ot), ob = kitNahled(ot, 0, 0), ok = (x, y) => arcColDist(x.body, y.body) >= 110;
        for (const x of [a.home, a.road]) for (const y of [b.home, b.road, ob.home, ob.road]) if (ok(x, y)) return [x, y];
        return r;
    };
});
/* ---------- nová sezóna ---------- */
let KIT_NOVE = null;
function kitNewSeason() {
    const me = typeof bapOn === "function" && bapOn() ? null : db.userTeam; KIT_NOVE = [];
    Object.keys(db.teams).forEach(t => {
        if (t === me || ![1, 2].includes(db.teams[t].league) || db.teams[t].abbr === "CZE" || Math.random() >= KIT_ZMENA) return;
        const m = kitMa(t), C = kitRuzne(t); let p = 0, c = 0, i = 0; do { p = Math.random() < 0.12 ? 0 : 1 + Math.floor(Math.random() * (KIT_VZORY.length - 1)); c = C[Math.floor(Math.random() * C.length)]; } while (p === m.p && i++ < 20);
        kitNastav(t, p, c); KIT_NOVE.push(t);
    });
}
function kitMini(tn, w) { const t = db.teams[tn], k = getKit(tn).home; return kitSvg(k, t.logo, t.abbr, "m" + hashStr(tn)).replace("<svg ", `<svg style="width:${w}px;height:auto;display:block;margin:0 auto" `).replace('viewBox="0 -26 250 436"', 'viewBox="0 44 250 146"'); }
function kitSeasonInfo() {
    if (!KIT_NOVE || !db.userTeam || (typeof bapOn === "function" && bapOn())) { KIT_NOVE = null; return; }
    const lg = db.teams[db.userTeam].league, l = KIT_NOVE.filter(t => db.teams[t].league === lg); KIT_NOVE = null;
    document.getElementById("modal-container").innerHTML = `<div class="trade-modal-overlay"><div class="vj dr-m" role="dialog" aria-label="Nové dresy">
        <h3>Sezóna ${db.seasonYear}: nové dresy</h3><p>Chceš pro svůj tým nový dres? Týmové barvy zůstanou.</p>
        ${l.length ? `<small>Nové dresy si pořídili:</small><div class="dr-l">${l.map(t => `<div>${kitMini(t, 92)}<span>${t}</span></div>`).join("")}</div>` : ""}
        <div class="vj-b"><button type="button" class="hl" onclick="closeTradeModal(); kitTeam = db.userTeam; showJerseys()">Navrhnout nový dres</button><button type="button" onclick="closeTradeModal()">Nechat současný</button></div></div></div>`;
}

/* ---------- obrazovka DRESY ---------- */
let DR = null;
function dresyTym(d) { dresyPust(); const n = Object.keys(db.teams).sort((a, b) => a.localeCompare(b, "cs")), i = n.indexOf(kitTeam); kitTeam = n[(i + d + n.length) % n.length]; DR = null; dresyOkno(); }
function dresyKrok(co, d) { const l = co === "p" ? KIT_VZORY.map((_, i) => i) : kitRuzne(kitTeam), i = Math.max(0, l.indexOf(DR[co])); DR[co] = l[(i + d + l.length) % l.length]; if (co === "c") DR.m = {}; dresyOkno(); }
function dresyPotvrd() { if (!DR || !dresyMuze()) return; clearTimeout(DR_ulozit); DR_ulozit = 0; kitNastav(kitTeam, DR.p, DR.c, DR.m); save(); DR = null; dresyOkno(); }
// ruční barva: hned se ukáže; u dresu, který tým už nosí, se i hned uloží (u nového vzoru až s jeho potvrzením)
function dresyUloz() { const m = kitMa(DR.tn); if (DR.p !== m.p || DR.c !== m.c) return; const S = { p: m.p, c: m.c, y: m.y }; if (Object.keys(DR.m).length) S.m = Object.assign({}, DR.m); (db.kitS = db.kitS || {})[DR.tn] = S; save(); }
// při tažení v okénku s barvou se jen přebarví hotová kresba, nejvýš jednou za snímek; hra se ukládá až po puštění
let DR_raf = 0, DR_ulozit = 0;
function dresyBarva(k, v) { DR.m[k] = v; if (!DR_raf) DR_raf = requestAnimationFrame(dresyPrebarvi); clearTimeout(DR_ulozit); DR_ulozit = setTimeout(dresyPust, 1200); }
function dresyPust() { if (!DR_ulozit) return; clearTimeout(DR_ulozit); DR_ulozit = 0; if (DR) dresyUloz(); }
function dresyPrebarvi() {
    DR_raf = 0; const e = document.getElementById("kit-home"); if (!e || !DR) return; const t = db.teams[DR.tn], d = document.createElement("template");
    d.innerHTML = kitSvg(kitNahled(DR.tn, DR.p, DR.c, DR.m).home, "", t.abbr, "home"); const a = e.querySelectorAll("*"), b = d.content.querySelectorAll("*"); if (a.length !== b.length) return;
    b.forEach((q, i) => ["fill", "stroke", "stop-color"].forEach(x => { const v = q.getAttribute(x); if (v !== null && v !== a[i].getAttribute(x)) a[i].setAttribute(x, v); }));
}
function dresyVychozi() { dresyPust(); DR.m = {}; if (db.kits) delete db.kits[kitTeam]; dresyUloz(); save(); dresyOkno(); }
function dresyMuze() { return kitTeam === db.userTeam && !(typeof bapOn === "function" && bapOn()) && kitMa(kitTeam).y !== db.seasonYear; }
function dresyOkno() {
    if (!kitTeam || !db.teams[kitTeam]) kitTeam = db.userTeam; const tn = kitTeam, t = db.teams[tn], m = kitMa(tn), smi = dresyMuze(), mine = tn === db.userTeam;
    if (!DR || DR.tn !== tn || !smi) DR = { tn, p: m.p, c: m.c, m: Object.assign({}, m.m) }; const kit = kitNahled(tn, DR.p, DR.c, DR.m).home, zm = DR.p !== m.p || DR.c !== m.c;
    const L = { body: "Tělo", yoke: "Ramena", sleeve: "Rukávy", trim: "Proužky", pants: "Kalhoty", socks: "Štulpny" }; if (DR.p) { L.pa = "Vzor"; if (KIT_VZORY[DR.p].f("a", "b", "") !== KIT_VZORY[DR.p].f("a", "c", "")) L.pb = "Vzor, druhá barva"; } else if (kit.band) L.band = "Pás";
    const krok = (co, lab, val) => `<div class="dr-k"><small>${lab}</small><div>${smi ? `<button type="button" class="trade-arr" aria-label="${lab}: předchozí" onclick="dresyKrok('${co}',-1)">◀&#xFE0E;</button>` : ""}<b>${val}</b>${smi ? `<button type="button" class="trade-arr" aria-label="${lab}: další" onclick="dresyKrok('${co}',1)">▶&#xFE0E;</button>` : ""}</div></div>`;
    const otevr = !!document.querySelector("#dr-box details[open]");
    document.getElementById("view").innerHTML = `<h2 style="text-align:center;">DRESY 👕</h2><div id="dr-box">
        <div class="dr-t"><button type="button" class="trade-arr" aria-label="Předchozí tým" onclick="dresyTym(-1)">◀&#xFE0E;</button><img src="${t.logo}" alt=""><b>${tn}</b><button type="button" class="trade-arr" aria-label="Další tým" onclick="dresyTym(1)">▶&#xFE0E;</button></div>
        <div class="dr-r"><div class="dr-f" id="kit-home">${kitSvg(kit, t.logo, t.abbr, "home")}</div><div class="dr-o">
            ${krok("p", "Vzor", KIT_VZORY[DR.p].n)}${krok("c", "Rozložení barev", KIT_BARVY[DR.c])}
            <div class="dr-c">${kitPaleta(kitNahled(tn, 0, 0)).map(c => `<i style="box-shadow:inset 0 0 0 14px ${c}"></i>`).join("")}<small>týmové barvy</small></div>
            ${smi ? `<button type="button" class="dr-go" ${zm ? "" : "disabled"} onclick="dresyPotvrd()">Hrát v něm sezónu ${db.seasonYear}</button><small>Nový dres si můžeš vybrat jednou za sezónu.</small>` : mine && m.y === db.seasonYear ? `<div class="dr-ok">Dres na sezónu ${db.seasonYear} je vybraný.</div><small>Další změna bude možná příští sezónu.</small>` : `<small>${m.y ? `Tenhle dres nosí od sezóny ${m.y}.` : "Tým hraje v klasickém dresu."}</small>`}
            <details ${otevr ? "open" : ""}><summary>Upravit barvy ručně</summary>${Object.keys(L).map(k => `<label>${L[k]}<input type="color" value="${kit[k]}" oninput="dresyBarva('${k}',this.value)" onchange="dresyPust()"></label>`).join("")}<button type="button" onclick="dresyVychozi()">Výchozí barvy</button></details>
        </div></div></div>`;
    dresyFit();
}
function dresyFit() {
    const b = document.getElementById("dr-box"); if (!b) return; b.style.zoom = 1; const z = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--ui-z")) || 1, top = (b.getBoundingClientRect().top + scrollY) / z;
    const w = document.getElementById("view").clientWidth; if (innerWidth < 700 && innerHeight > innerWidth) { b.style.zoom = Math.max(1, w / 430).toFixed(3); return; }      // mobil na výšku: dres nahoře, výběr pod ním
    b.style.zoom = Math.max(1, Math.min(2, (document.getElementById("view").clientWidth - 50) / 760, (innerHeight / z - top - 20) / 600)).toFixed(3);
}
addEventListener("resize", () => setTimeout(dresyFit, 60));
{
    const s = document.createElement("style"); s.textContent = `
    #dr-box { width: 100%; max-width: 760px; margin: 0 auto; box-sizing: border-box; padding: 20px 24px; border-radius: 18px; background: linear-gradient(180deg, #12224a, #080f22); border: 1px solid rgba(148,163,184,.28); color: #fff; flex: none; } #dr-box small, .dr-m small { color: #B8C4D6; font-size: 14px; }
    .trade-arr { width: 48px; height: 56px; flex: none; padding: 0; border: 0; background: none; color: #fff; opacity: .75; font-size: 30px; line-height: 1; cursor: pointer; transition: transform .15s, opacity .15s; } .trade-arr:hover, .trade-arr:focus-visible { color: #FFC400; opacity: 1; transform: scale(1.2); outline: none; }
    .dr-t { display: flex; align-items: center; justify-content: center; gap: 12px; } .dr-t img { width: 50px; height: 50px; object-fit: contain; } .dr-t b { font-size: 22px; min-width: 250px; text-align: center; }
    .dr-r { display: flex; flex-wrap: wrap; gap: 24px; align-items: flex-start; justify-content: center; margin-top: 12px; } .dr-f .kit-svg { width: 270px; height: auto; display: block; } .dr-o { flex: 1; min-width: 290px; display: flex; flex-direction: column; gap: 14px; text-align: center; }
    .dr-k > div { display: flex; align-items: center; justify-content: center; } .dr-k b { flex: 1; font-size: 21px; min-height: 30px; } .dr-c { display: flex; align-items: center; justify-content: center; gap: 7px; } .dr-c i { width: 24px; height: 24px; border-radius: 50%; border: 2px solid rgba(255,255,255,.35); }
    .dr-go { padding: 15px 18px; border: 0; border-radius: 10px; background: #FFC400; color: #0b1224; font-size: 18px; font-weight: 800; cursor: pointer; } .dr-go:disabled { opacity: .35; cursor: default; } .dr-ok { padding: 12px; border-radius: 10px; background: rgba(34,197,94,.16); color: #86efac; font-size: 17px; font-weight: 700; }
    #dr-box details { font-size: 15px; color: #B8C4D6; } #dr-box summary { cursor: pointer; padding: 6px; } #dr-box details label { display: flex; justify-content: space-between; align-items: center; margin: 6px 20px; } #dr-box details input { width: 54px; height: 26px; padding: 0; border: 0; background: none; } #dr-box details button { margin-top: 6px; padding: 8px 14px; border: 0; border-radius: 8px; background: rgba(255,255,255,.14); color: #fff; font-weight: 700; cursor: pointer; }
    .dr-m { text-align: center; } .dr-m h3 { margin: 0 0 6px; font-size: 24px; color: #fff; } .dr-m p { margin: 0 0 14px; font-size: 16px !important; } .dr-l { display: flex; flex-wrap: wrap; justify-content: center; gap: 14px; margin-top: 10px; } .dr-l div { width: 112px; } .dr-l span { display: block; margin-top: 4px; font-size: 13px; line-height: 1.2; }`;
    document.head.appendChild(s);
}
