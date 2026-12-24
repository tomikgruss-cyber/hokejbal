/* =====================================================================
   GALAVEČER NA KONCI SEZÓNY
   Nováček, brankář a trenér roku: tři nominovaní v sále, obálka, cesta na pódium, cena a děkovná řeč.
   Bodovač a střelec se vyhlásí rovnou ze žebříčku; nominace a obálka přijdou na řadu, jen když mají dva nebo tři stejně.
   Spustí se po skončení sezóny, znovu jde pustit tlačítkem na obrazovce po finále. Pohyb lidí a režie jsou v galavecer_pohyb.js. Do kariéry nic nemění, jen si pamatuje, komu ceny nováčka a trenéra připadly.
   Když 3D nejde, ukazuje se totéž na plátně bez postav.
   ===================================================================== */
const GV_CENY = [
    { k: "rookie", n: "Nováček roku", s: "NOVÁČEK ROKU", b: "#60d394" },
    { k: "goalie", n: "Brankář roku", s: "BRANKÁŘ ROKU", b: "#6fb7ff" },
    { k: "coach", n: "Trenér roku", s: "TRENÉR ROKU", b: "#e7b04b" },
    { k: "points", n: "Bodovač roku", s: "BODOVAČ ROKU", b: "#c79bff" },
    { k: "scorer", n: "Střelec roku", s: "STŘELEC ROKU", b: "#ff8a5c" }
];
const GV_VEK = 21;      // do kolika let se hráč počítá mezi nováčky
let GV = null;          // běžící galavečer

/* ---------- kdo je nominovaný ---------- */
const gvSkl = (n, a, b, c) => n + " " + (n === 1 ? a : n > 1 && n < 5 ? b : c), gvCis = x => String(x).replace(".", ",");
function gvNove(l) {      // nováček: nejvíc bodů do 21 let, cenu jde získat jen jednou
    const bylo = new Set(); Object.entries((db.history && db.history.awards) || {}).forEach(([y, a]) => { if (+y < db.seasonYear) [1, 2].forEach(q => { const r = a[q] && a[q].rookie; if (r) bylo.add(r.n); }); });
    const st = {}; collectSeasonStats().forEach(s => { st[s.n] = s; }); const out = [];
    getLeagueTeams(l).forEach(tn => db.teams[tn].roster.forEach(p => { const s = st[p.n]; if (p.p === "G" || !s || s.tn !== tn || bylo.has(p.n) || s.g + s.a <= 0) return; out.push({ n: p.n, tn, v: s.g + s.a, g: s.g, a: s.a, age: typeof vekP === "function" ? vekP(p) : 20 }); }));
    let m = GV_VEK; while (m < 40 && out.filter(x => x.age <= m).length < 3) m++;
    return out.filter(x => x.age <= m).sort((x, y) => y.v - x.v || y.g - x.g || x.age - y.age || x.n.localeCompare(y.n)).slice(0, 3);
}
function gvTreneri(l) {      // trenér: o kolik míst skončil tým lépe, než napovídala síla sestavy, a něco navíc za titul
    const T = getLeagueTeams(l), sila = t => { const r = db.teams[t].roster.map(p => p.ovr).sort((a, b) => b - a).slice(0, 15); return r.reduce((a, b) => a + b, 0) / (r.length || 1); };
    const ceka = T.slice().sort((a, b) => sila(b) - sila(a) || a.localeCompare(b)), tab = T.slice().sort((a, b) => db.teams[b].pts - db.teams[a].pts || (db.teams[b].gf - db.teams[b].ga) - (db.teams[a].gf - db.teams[a].ga));
    return T.map(t => { const c = ceka.indexOf(t) + 1, m = tab.indexOf(t) + 1; return { tn: t, n: t, c, m, ti: db.finaleWinner === t, v: (c - m) + (db.finaleWinner === t ? 3 : 0) + (T.length - m) * 0.35 }; }).sort((a, b) => b.v - a.v || a.m - b.m).slice(0, 3);
}
function gvNominace(l) {
    const st = collectSeasonStats().filter(s => db.teams[s.tn] && db.teams[s.tn].league === l), A = computeSeasonAwards()[l] || {}, by = (x, y) => x.n.localeCompare(y.n), sv = s => s.sh > 0 ? (1 - s.ga / s.sh) * 100 : 0, minGp = Math.max(3, Math.round((getLeagueTeams(l).length - 1) * 0.6));
    const hod = (k, s) => k === "points" ? s.g + s.a : s.g, popis = (k, s) => ({ n: s.n, tn: s.tn, v: hod(k, s), st: k === "points" ? gvSkl(s.g + s.a, "bod", "body", "bodů") : gvSkl(s.g, "gól", "góly", "gólů"), st2: k === "points" ? `${s.g} G + ${s.a} A` : gvSkl(s.g + s.a, "bod", "body", "bodů") }), zeb = {};
    const celo = k => { const q = st.filter(s => s.p !== "G" && hod(k, s) > 0).sort((x, y) => hod(k, y) - hod(k, x) || (k === "points" ? y.g - x.g : (y.g + y.a) - (x.g + x.a)) || x.gp - y.gp || by(x, y)).map(s => popis(k, s)); zeb[k] = q.slice(0, 5); return q.filter(x => x.v === q[0].v).slice(0, 3); };      // jen ti, kdo mají nejvíc
    const L = {
        rookie: gvNove(l).map(x => ({ ...x, st: x.age + " let", st2: `${x.g} G + ${x.a} A` })),
        goalie: st.filter(s => s.p === "G" && s.gp >= minGp && s.sh > 0).sort((x, y) => sv(y) - sv(x) || y.so - x.so || by(x, y)).slice(0, 3).map(s => ({ n: s.n, tn: s.tn, st: gvCis(sv(s).toFixed(1)) + " % zásahů", st2: s.so ? gvSkl(s.so, "čisté konto", "čistá konta", "čistých kont") : gvSkl(s.gp, "zápas", "zápasy", "zápasů") })),
        coach: gvTreneri(l).map(x => ({ ...x, co: 1, st: x.ti ? "mistr ligy" : x.m + ". místo", st2: x.c > x.m ? "čekalo se " + x.c + "." : x.m + ". v základní části" })),
        points: celo("points"), scorer: celo("scorer")
    };
    return GV_CENY.map(c => { const q = L[c.k], w = A[c.k] && q.findIndex(x => x.n === A[c.k].n); if (w > 0) q.unshift(q.splice(w, 1)[0]); return { ...c, zeb: zeb[c.k], pr: zeb[c.k] && q.length === 1 ? 1 : 0, sh: zeb[c.k] && q.length > 1 ? 1 : 0, l: q.map(x => ({ ...x, key: (x.co ? "T:" : "") + x.n, p: x.co ? null : (db.teams[x.tn].roster.find(p => p.n === x.n) || null), me: x.tn === db.userTeam && (!db.bap || (!x.co && db.bap.name === x.n)) })) }; }).filter(c => c.l.length).map(c => ({ ...c, po: c.l.slice().sort((x, y) => hashStr(x.n + db.seasonYear + c.k) - hashStr(y.n + db.seasonYear + c.k)) }));      // l[0] je vítěz, po = pořadí, ve kterém se nominovaní představí
}

/* ---------- texty ---------- */
const GV_REC = {
    rookie: ["Teprve začínám a už držím tohle. Děkuju týmu, že mi věřil!", "Táto, mámo, vidíte to? Všechny ty ranní tréninky za to stály!", "Děkuju starším v kabině. Hodně mě naučili a ještě víc mi toho prominuli."],
    goalie: ["Díky obráncům. A taky tyčkám, ty letos držely se mnou.", "Každý zásah mě bolel, ale dneska už nebolí nic.", "Tohle je cena pro celou obranu. Beze stopy po modřinách bych tu dnes nebyl!"],
    coach: ["Já jen křičím ze střídačky. Všechnu práci odvedl tým!", "Papírově jsme na to neměli. Naštěstí se hokejbal nehraje na papíře.", "Děkuju týmu, vedení a hlavně rodině, že se mnou ještě mluví."],
    points: ["Body se sbírají v pěti. Já je jen nesu na pódium!", "Půlku z nich mi spoluhráči připomínají každý den. Díky, zasloužíte si je!", "Číslo hezké, ale nejlepší body jsou ty za výhru."],
    scorer: ["Góly dávám já, ale přihrávky chodí od kluků. Tohle je naše!", "Stačilo střílet. Občas to tam spadlo samo.", "Děkuju všem brankářům za spolupráci. Za rok se těším zase!"]
};
const GV_ODP = [
    { t: "Poděkovat týmu", r: () => "Tahle cena patří celé kabině. Děkuju všem v týmu!", z: "tl" },
    { t: "Zavtipkovat", r: () => "Řeč jsem měl připravenou. Psal ji náš gólman, takže ji nikdo nepřečte.", z: "jas" },
    { t: "Slíbit fanouškům titul", r: () => db.finaleWinner === db.userTeam ? "Titul máme. A za rok ho obhájíme!" : "A za rok si jdeme pro titul!", z: "hej" }
];
const gvJm = x => x.co ? "Trenér týmu " + x.tn : x.n;

/* ---------- zvuk ---------- */
function gvCtx() { if (!arsOn()) return null; try { return arsCtx(); } catch (e) { return null; } }
function gvLide(k, dur, jen) {      // potlesk a hlasy z All-Star, tady bez běžícího zápasu
    try {
        const c = gvCtx(); if (!c || typeof AsHl === "undefined") return; if (AsRev.c !== c) { const g = c.createGain(), q = c.createDynamicsCompressor(); q.threshold.value = -5; q.ratio.value = 14; q.attack.value = 0.004; q.release.value = 0.15; g.connect(q); q.connect(c.destination); AsRev.c = c; AsRev.g = g; }
        AsRev.g.gain.setTargetAtTime(arsVol(), c.currentTime, 0.03); if (AsHl.c !== c) { asHlasyPriprav(); return; } const t = c.currentTime + 0.03;
        if (AsHl.tl) asZvuk(AsHl.tl, 0.8 * k, t, { loop: true, d: dur, a: 0.35, e: dur * 0.45 }); if (jen === "tl") return; if (jen === "hej") { if (AsHl.hej) asZvuk(AsHl.hej, 0.7 * k, t + 0.1); return; }
        if (AsHl.jas.length) asZvuk(AsHl.jas[Math.floor(Math.random() * AsHl.jas.length)], 0.6 * k, t, { r: 0.95 + Math.random() * 0.1, d: Math.min(5, dur), e: 1.6 });
    } catch (e) { }
}
function gvTicho() { try { if (typeof AsRev !== "undefined" && AsRev.g) AsRev.g.gain.setTargetAtTime(0, AsRev.c.currentTime, 0.25); } catch (e) { } }
function gvTon(l) { try { const c = gvCtx(); if (!c) return; const t = c.currentTime + 0.03; l.forEach(([d, f, dur, v]) => { arsTone(t + d, "sawtooth", f, f, dur, v * 0.5, 0.03); arsTone(t + d, "triangle", f, f, dur, v, 0.02); arsTone(t + d, "sine", f / 2, f / 2, dur, v * 0.8, 0.02); }); } catch (e) { } }
const gvFanf = () => gvTon([[0, 392, 0.16, 0.07], [0.17, 392, 0.16, 0.07], [0.34, 523.3, 0.3, 0.08], [0.34, 659.3, 0.3, 0.05], [0.68, 659.3, 0.2, 0.07], [0.9, 784, 1.1, 0.08], [0.9, 659.3, 1.1, 0.05], [0.9, 523.3, 1.1, 0.06]]), gvZnel = () => gvTon([[0, 523.3, 0.5, 0.05], [0.14, 659.3, 0.5, 0.04], [0.28, 784, 0.9, 0.05]]);
function gvBuben(k) { try { const c = gvCtx(); if (!c) return; arsTone(c.currentTime + 0.01, "sine", 150, 70, 0.12, 0.16 * k); arsNoiseB(c.currentTime + 0.01, 0.07, "bandpass", 900, 0.8, 0.1 * k); } catch (e) { } }

/* ---------- plátno za pódiem ---------- */
function gvHlava(x) {      // hlava z fotky bez pozadí; trenér má logo týmu
    const b = document.createElement("div"); x.box = b; if (x.co) { const i = new Image(); i.src = db.teams[x.tn].logo || ""; b.append(i); } else if (window.arc3dHeadPic) arc3dHeadPic(b, formatFileName(x.n)); gvLogo(x);
}
const gvLogo = x => { const l = x.lg = new Image(); l.src = db.teams[x.tn].logo || ""; };
const gvOk = e => e && (e.tagName === "CANVAS" || (e.complete && e.naturalWidth > 0));
function gvObr(c, e, x, y, w, h) { if (!gvOk(e)) return; const W = e.naturalWidth || e.width, H = e.naturalHeight || e.height, k = Math.min(w / W, h / H); if (e.className === "rd") { c.save(); c.beginPath(); c.arc(x + w / 2, y + h / 2, Math.min(w, h) / 2, 0, 7); c.clip(); const q = Math.max(w / W, h / H); c.drawImage(e, x + (w - W * q) / 2, y, W * q, H * q); c.restore(); } else c.drawImage(e, x + (w - W * k) / 2, y + h - H * k, W * k, H * k); }
function gvTx(c, t, x, y, px, col, max, f) { let s = px; do c.font = (f || "") + s + 'px "Bebas Neue",Oswald,sans-serif'; while (c.measureText(t).width > (max || 1e4) && (s -= 2) > 12); c.fillStyle = col; c.fillText(t, x, y); }
function gvPlatno(G, m, i) {      // m: uvod, nom (i = kdo svítí), obalka, vitez, konec
    G.pl = [m, i]; const C = G.scv, c = C.getContext("2d"), W = C.width, H = C.height, A = G.C[Math.max(0, G.a)], g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, "#0c1230"); g.addColorStop(0.55, "#181338"); g.addColorStop(1, "#0a0d22"); c.fillStyle = g; c.fillRect(0, 0, W, H); c.textAlign = "center"; c.textBaseline = "alphabetic";
    const r = c.createRadialGradient(W / 2, H * 0.45, 10, W / 2, H * 0.45, W * 0.55); r.addColorStop(0, "rgba(231,176,75,.28)"); r.addColorStop(1, "rgba(231,176,75,0)"); c.fillStyle = r; c.fillRect(0, 0, W, H); c.strokeStyle = "rgba(240,205,130,.55)"; c.lineWidth = 3; c.strokeRect(22, 22, W - 44, H - 44);
    const zl = "#f3d692";
    if (m === "uvod" || m === "konec") { gvTx(c, "GALAVEČER", W / 2, 320, 210, zl, W - 160); gvTx(c, db.teams[db.userTeam].league === 2 ? "1. LIGA" : "EXTRALIGA", W / 2, 408, 70, "#fff"); gvTx(c, "SEZÓNA " + db.seasonYear, W / 2, 476, 50, "#c9cfe6"); }
    else if (m === "nadpis") { gvTx(c, A.s, W / 2, 330, 170, zl, W - 160); gvTx(c, A.pr ? "ROZHODLA ČÍSLA" : A.sh ? "STEJNĚ NA PRVNÍM MÍSTĚ" : "NOMINOVANÍ", W / 2, 430, 68, "#fff", W - 200); }
    else if (m === "zeb") {      // závod sloupců: kdo má na konci nejvíc, vyhrává
        const N = A.zeb, mx = N[0].v, { H2, kon } = gvZebStav(G, N, 0.033); gvTx(c, A.s, W / 2, 118, 88, zl, W - 160); c.textAlign = "left"; if (G.d3) { c.fillStyle = "rgba(255,255,255,.06)"; N.forEach((x, j) => c.fillRect(440, 158 + j * 88, 640, 66)); } else
        N.forEach((x, j) => { const y = 158 + G.zy[j] * 88, w = Math.max(6, 640 * H2[j] / mx), v = j === 0; c.globalAlpha = v ? 1 : 1 - 0.62 * kon; const gr = c.createLinearGradient(440, 0, 440 + w, 0); gr.addColorStop(0, v && kon ? "#b97e1e" : "#39407a"); gr.addColorStop(1, v && kon ? "#ffd978" : "#6f7be0"); c.fillStyle = "rgba(255,255,255,.06)"; c.fillRect(440, y, 640, 66); c.fillStyle = gr; c.fillRect(440, y, w, 66); gvObr(c, x.lg, 60, y + 3, 60, 60); gvTx(c, x.n, 136, y + 49, 46, "#fff", 290); gvTx(c, String(Math.round(H2[j])), 1100, y + 53, 60 + (v ? 14 * kon : 0), v && kon ? "#ffd978" : "#fff", 130); c.globalAlpha = 1; });
        if (!G.d3 && kon > 0 && kon < 1) { c.fillStyle = `rgba(255,240,200,${0.5 * (1 - kon)})`; c.fillRect(0, 0, W, H); }
    } else if (m === "nom") {
        gvTx(c, A.s, W / 2, 122, 92, zl, W - 160); A.po.forEach((x, j) => { const w = 330, X = W / 2 + (j - (A.l.length - 1) / 2) * 385 - w / 2, on = i === j || i === 9; c.globalAlpha = on ? 1 : j < i ? 0.45 : 0.16; c.fillStyle = on && i !== 9 ? "rgba(243,214,146,.2)" : "rgba(255,255,255,.07)"; c.fillRect(X, 160, w, 420); if (j <= i) { c.save(); c.beginPath(); c.rect(X, 160, w, 420); c.clip(); gvObr(c, x.box.firstChild, X + 45, 186, w - 90, 230); c.restore(); gvTx(c, x.co ? "TRENÉR" : x.n, X + w / 2, 474, 56, "#fff", w - 30); gvTx(c, x.tn, X + w / 2, 512, 32, "#c9cfe6", w - 30); gvTx(c, x.st, X + w / 2, 558, 40, zl, w - 30); } c.globalAlpha = 1; });
    } else if (m === "obalka") { gvTx(c, A.s, W / 2, 270, 130, zl, W - 160); gvTx(c, "A CENU ZÍSKÁVÁ…", W / 2, 400, 84, "#fff", W - 160); }
    else if (m === "vitez") { const x = A.l[0]; c.save(); c.beginPath(); c.rect(26, 26, W - 52, H - 52); c.clip(); gvObr(c, x.box.firstChild, 90, x.co ? 130 : 110, 430, x.co ? 380 : 504); if (!x.co) { c.globalAlpha = 0.16; gvObr(c, x.lg, 760, 40, 480, 560); c.globalAlpha = 1; } c.restore(); c.textAlign = "left"; gvTx(c, A.s, 560, 200, 66, zl, 640); gvTx(c, x.co ? "Trenér týmu" : x.n, 560, 320, 128, "#fff", 640); gvTx(c, x.tn, 560, 396, 58, "#c9cfe6", 640); gvTx(c, x.st + "  ·  " + x.st2, 560, 476, 52, zl, 640); }
    else if (m === "foto") { const f = G.fotky; c.drawImage(f[0], 34, 130, 594, 396); if (f[1]) c.drawImage(f[1], 652, 130, 594, 396); gvTx(c, "GALAVEČER · SEZÓNA " + db.seasonYear, W / 2, 98, 64, zl, W - 160); c.strokeStyle = "#fff"; c.lineWidth = 8; [34, 652].slice(0, f.length).forEach(x => c.strokeRect(x, 130, 594, 396)); }
    if (G.stx) G.stx.needsUpdate = true;
}

/* ---------- oblek: vlastní síť postavy ---------- */
function gvOblek() {
    const R = arc3dDebug, P = R.api, { Geo3, ring, finer, SH, HP, smooth } = P, T = P.T, G = new Geo3(), q = R.q, sb = q > 1 ? 4 : q > 0 ? 3 : 2, e = 2.2;
    const hem = t => (c, s) => [["hip", 1 - t], [s > 0 ? "thR" : "thL", t * Math.min(1, Math.abs(s) * 1.5 + 0.05)]], mix = (a, b, t) => [[a, 1 - t], [b, t]];
    // sako: ramena, pas a šos, který se hýbe se stehny
    const sako = finer([ring(0, 1.51, 0, 0.078, 0.098, "chs"), ring(-0.003, 1.49, 0, 0.1, 0.145, "chs"), ring(-0.003, 1.465, 0, 0.117, 0.19, "chs"), ring(0, 1.42, 0, 0.13, 0.214, "chs"), ring(0.004, 1.34, 0, 0.137, 0.208, "chs"), ring(0.005, 1.25, 0, 0.134, 0.193, mix("chs", "spn", 0.25)), ring(0.004, 1.15, 0, 0.126, 0.176, mix("chs", "spn", 0.7)), ring(0.002, 1.07, 0, 0.125, 0.172, mix("spn", "hip", 0.3)), ring(0, 0.98, 0, 0.134, 0.184, mix("spn", "hip", 0.8)), ring(0, 0.89, 0, 0.143, 0.196, hem(0.3)), ring(0, 0.8, 0, 0.149, 0.2, hem(0.55)), ring(0, 0.792, 0, 0.135, 0.185, hem(0.55))], sb);
    G.loft(0, sako, { seg: q > 0 ? 48 : 28, uv: "torso", e, fold: q > 0 ? (a, y, c, s) => 0.0035 * Math.sin(5 * a + 19 * y) * smooth((1.16 - y) / 0.2) + 0.004 * Math.exp(-Math.pow((y - 1.13) / 0.03, 2)) * Math.max(0, c) * Math.sin(70 * y) : null });
    const pl = (a, y, off) => { let i = 1; while (i < sako.length - 1 && sako[i].c[1] > y) i++; const A = sako[i - 1], B = sako[i], t = Math.max(0, Math.min(1, (A.c[1] - y) / (A.c[1] - B.c[1] || 1))), l = (u, v) => u + (v - u) * t, co = Math.cos(a), si = Math.sin(a), E = 2 / e, ra = l(A.a, B.a), rb = l(A.b, B.b), w = t < 0.5 ? A.w : B.w; return { p: [l(A.c[0], B.c[0]) + Math.sign(co) * Math.pow(Math.abs(co), E) * ra + co * off, y, Math.sign(si) * Math.pow(Math.abs(si), E) * rb + si * off], o: [0, y, 0], b: typeof w === "function" ? w(co, si) : w }; };
    const uv = n => { const i = P.SW.indexOf(n); return [((i % 8) * 64 + 32) / 1024, 1 - (768 + Math.floor(i / 8) * 64 + 32) / 1024]; }, zaplata = (n, nu, nv, f) => { const u = uv(n); G.grid(0, nu, nv, (i, j) => ({ ...f(i / nu, j / nv), u })); };
    const y0 = 1.508, y1 = 1.145, vyk = y => 0.56 * Math.pow(Math.max(0, (y - y1) / (y0 - y1)), 0.85);      // výstřih: úhel od středu hrudi
    zaplata("white", 10, 16, (u, v) => { const y = y0 - (y0 - y1) * v; return pl((u * 2 - 1) * (vyk(y) + 0.05), y, 0.003); });
    [1, -1].forEach(s => {      // klopy se zářezem
        zaplata("dark", 6, 22, (u, v) => { const y = y0 + 0.004 - (y0 - y1) * v, zr = Math.abs(v - 0.3) < 0.025 ? 0.55 : 1, w = v < 0.3 ? 0.2 + 0.9 * v : 0.56 * Math.pow(Math.max(0, 1 - (v - 0.3) / 0.7), 0.8), k = [0.0055, 0.009, 0.0105, 0.0105, 0.0105, 0.008, 0.0005][Math.round(u * 6)]; return pl(s * (vyk(y) + w * zr * u), y, k); });
        zaplata("white", 4, 4, (u, v) => { const y = 1.548 - 0.062 * v, a = s * (0.06 + (0.75 - 0.35 * v) * u * (1 - v * 0.35)), r = 0.0775 + 0.034 * v; return { p: [Math.cos(a) * r, y, Math.sin(a) * r * 1.08], o: [0, y, 0], b: [["chs", 1]] }; });      // cípy límce
    });
    G.loft(0, [ring(0, 1.49, 0, 0.09, 0.104, "chs"), ring(0, 1.522, 0, 0.079, 0.088, "chs"), ring(0, 1.556, 0, 0.071, 0.077, "chs"), ring(0, 1.557, 0, 0.066, 0.072, "chs"), ring(0, 1.53, 0, 0.062, 0.07, "chs")], { seg: 28, uv: "white" });
    zaplata("trim", 6, 14, (u, v) => { const y = 1.495 - 0.365 * v, w = 0.014 + 0.02 * v, r = pl(0, y, 0), k = [0.004, 0.01, 0.0125, 0.013, 0.0125, 0.01, 0.004][Math.round(u * 6)]; return { p: [r.p[0] + 0.003 + k, y, (u * 2 - 1) * w], o: [0, y, 0], b: r.b }; });      // kravata a uzel
    G.prim(0, new T.CylinderGeometry(0.0185, 0.0115, 0.036, 10).scale(0.75, 1, 1).translate(0.094, 1.5, 0), "chs", "trim");
    zaplata("white", 3, 2, (u, v) => pl(-1.02 - 0.22 * u, 1.35 + 0.014 * (1 - v) * (u > 0.2 && u < 0.8 ? 1.4 : 0.8), 0.0055)); [1.128, 1.05].forEach(y => { const r = pl(0.05, y, 0.003); G.prim(0, new T.SphereGeometry(0.0085, 10, 6).scale(0.45, 1, 1).translate(r.p[0], y, r.p[2]), r.b, "black"); });
    G.loft(0, [ring(0, 1.02, 0, 0.112, 0.156, "hip"), ring(0, 0.92, 0, 0.12, 0.168, "hip"), ring(0, 0.84, 0, 0.11, 0.155, "hip"), ring(0, 0.8, 0, 0.02, 0.06, "hip")], { seg: 18, uv: [544 / 1024, 1 - 560 / 1024] });
    for (const [n, s] of [["R", 1], ["L", -1]]) {
        const ua = "ua" + n, fa = "fa" + n, ha = "ha" + n, th = "th" + n, sh = "sh" + n, ft = "ft" + n, z = SH * s, l = HP * s;
        G.loft(0, [ring(0, 1.492, z, 0.001, 0.001, ua), ring(0, 1.487, z, 0.032, 0.03, ua), ring(0, 1.466, z, 0.056, 0.052, ua), ring(0, 1.42, z, 0.069, 0.062, ua), ring(0, 1.33, z, 0.067, 0.06, ua), ring(0, 1.23, z, 0.06, 0.055, ua), ring(-0.004, 1.15, z, 0.0575, 0.053, mix(ua, fa, 0.5)), ring(-0.001, 1.07, z, 0.053, 0.05, fa), ring(0, 0.98, z, 0.047, 0.044, fa), ring(0, 0.912, z, 0.0435, 0.0405, fa), ring(0, 0.909, z, 0.03, 0.03, fa)], { seg: q > 0 ? 22 : 14, uv: "sl" + n, a0: -90 * s, sub: Math.min(3, sb), fold: q > 0 ? (a, y, c) => 0.0035 * Math.sin(88 * y + a) * Math.exp(-Math.pow((y - 1.15) / 0.06, 2)) : null });
        G.loft(0, [ring(0, 0.93, z, 0.036, 0.034, fa), ring(0, 0.9, z, 0.0365, 0.0345, fa), ring(0, 0.899, z, 0.028, 0.026, fa)], { seg: 14, uv: "white" });
        // ruka s prsty
        G.loft(0, [ring(0, 0.925, z, 0.026, 0.021, fa), ring(0, 0.893, z, 0.027, 0.02, ha), ring(0.002, 0.86, z, 0.038, 0.0195, ha), ring(0.003, 0.825, z, 0.04, 0.018, ha), ring(0.003, 0.805, z, 0.034, 0.012, ha)], { seg: 14, uv: "skin" });
        [[-0.027, 0.056, 0.1], [-0.009, 0.068, 0.04], [0.01, 0.07, 0], [0.029, 0.062, -0.07]].forEach(([x, d, r]) => G.prim(0, new T.CapsuleGeometry(0.0092, d - 0.018, 3, 7).translate(0, -d / 2, 0).rotateX(0.24 * s).rotateZ(r * 0.5).translate(x + 0.002, 0.82, z), ha, "skin")); G.prim(0, new T.CapsuleGeometry(0.0105, 0.04, 3, 7).translate(0, -0.026, 0).rotateZ(0.7).translate(0.032, 0.868, z - 0.004 * s), ha, "skin");
        // dlouhé kalhoty s pukem
        G.loft(0, [ring(0, 0.95, l, 0.098, 0.084, mix("hip", th, 0.5)), ring(0, 0.87, l, 0.107, 0.092, mix("hip", th, 0.8)), ring(0, 0.76, l, 0.098, 0.089, th), ring(0.002, 0.64, l, 0.086, 0.079, th), ring(0.004, 0.54, l, 0.078, 0.072, mix(th, sh, 0.35)), ring(0.004, 0.46, l, 0.074, 0.068, mix(th, sh, 0.75)), ring(-0.002, 0.34, l, 0.073, 0.065, sh), ring(-0.004, 0.2, l, 0.07, 0.061, sh), ring(0, 0.105, l, 0.072, 0.061, mix(sh, ft, 0.35)), ring(0.004, 0.078, l, 0.074, 0.061, mix(sh, ft, 0.6)), ring(0.002, 0.076, l, 0.05, 0.045, mix(sh, ft, 0.6))], { seg: q > 0 ? 26 : 16, uv: "pants", a0: -90 * s, sub: sb, fold: (a, y, c) => 0.0065 * Math.pow(Math.max(0, c), 14) + 0.003 * Math.pow(Math.max(0, -c), 14) + 0.004 * Math.sin(95 * y + 2 * a) * Math.exp(-Math.pow((y - 0.14) / 0.035, 2)) });
        const bo = { A: [0, 1, 0], seg: 14 }, f = (x, y, a, b) => ring(x, y, l, a, b, ft);      // polobotka
        G.loft(1, [f(-0.09, 0.055, 0.004, 0.006), f(-0.084, 0.058, 0.034, 0.028), f(-0.05, 0.066, 0.05, 0.037), f(0.005, 0.068, 0.052, 0.04), f(0.06, 0.052, 0.037, 0.043), f(0.12, 0.04, 0.026, 0.043), f(0.17, 0.034, 0.018, 0.032), f(0.197, 0.029, 0.003, 0.006)], { ...bo, uv: "shoe", sub: 2 }); G.loft(1, [f(-0.096, 0.014, 0.002, 0.01), f(-0.091, 0.014, 0.014, 0.032), f(-0.03, 0.014, 0.014, 0.036), f(0.06, 0.013, 0.012, 0.045), f(0.14, 0.013, 0.011, 0.044), f(0.195, 0.016, 0.009, 0.024), f(0.206, 0.017, 0.002, 0.006)], { ...bo, uv: "sole", e: 4 });
    }
    // krk: stejný jako u hráčů, jen schovaný v límci
    G.grid(2, 48, 14, (i, j) => { const a = (i / 48 - 0.5) * Math.PI * 2, t = 1 - j / 14, w = smooth((t - 0.15) / 0.8), ca = Math.cos(a), r = ca > 0 ? 0.052 : 0.056, cx = -0.006 - 0.004 * t; return { p: [cx + ca * (r + 0.006 * t), 1.645 - 0.14 * t, -Math.sin(a) * (0.056 + 0.009 * t)], u: [i / 48, 0.11 - 0.1 * t], b: [["hed", 1 - w], ["chs", w]].filter(k => k[1] > 0.001), o: [cx, 1.645 - 0.14 * t, 0] }; }, true);
    const g = G.done(); g.boundingSphere = new T.Sphere(new T.Vector3(0, 1, 0), 2.4); return g;
}
function gvLatka(c, kit) {      // barvy obleku přes kresbu dresu
    const SW = arc3dDebug.api.SW, b = kit.body, sw = (n, f) => { const i = SW.indexOf(n); c.fillStyle = f; c.fillRect((i % 8) * 64, 768 + Math.floor(i / 8) * 64, 64, 64); }; c.fillStyle = b; c.fillRect(0, 0, 1024, 768);
    if (kit.pr) { c.fillStyle = "rgba(255,255,255,.07)"; for (let x = 6; x < 1024; x += 16) c.fillRect(x, 0, 1.6, 768); }
    c.fillStyle = "rgba(0,0,0,.42)"; c.fillRect(263, 250, 3, 262); [[96, 330], [366, 330]].forEach(([x, y]) => { c.fillStyle = "rgba(0,0,0,.4)"; c.fillRect(x, y, 70, 3); c.fillStyle = "rgba(255,255,255,.06)"; c.fillRect(x, y + 3, 70, 22); }); c.fillStyle = "rgba(0,0,0,.35)"; c.fillRect(766, 60, 3, 452); c.fillRect(128, 560, 1, 1);
    sw("white", "#f2f4f8"); sw("trim", kit.trim); sw("dark", kit.kl); sw("black", "#0b0d12"); sw("shoe", "#0d0e12"); sw("sole", "#08090b"); sw("body", b);
}
const GV_SAKA = [["#15213d", "#0f182d"], ["#26292f", "#1b1d22"], ["#101216", "#1c1f26"], ["#1d3157", "#152442"], ["#3a3f49", "#2c3038"], ["#2b1620", "#1d0e15"]];
const gvKit = (n, tc) => { const h = hashStr("oblek " + n), s = GV_SAKA[h % (h % 7 ? 5 : 6)]; return { suit: 1, coach: 1, body: s[0], yoke: s[0], pants: s[0], socks: s[0], kl: s[1], trim: tc, pr: h % 5 === 2 }; };

/* ---------- sál ---------- */
const GV_Z = -0.5, gvVys = z => z > 2.75 ? GV_Z : z < 1.75 ? 0 : GV_Z * (Math.floor((z - 1.75) / 0.333) + 1) / 3 * 0.75 + GV_Z * (z - 1.75) * 0.25;      // podlaha sálu je níž, na pódium vedou tři schody
function gvCena(k) {      // každá cena má jiný vrchol
    const P = arc3dDebug.api, T = P.T, g = new T.Group(), M = (c, m, r, e) => new T.MeshStandardMaterial({ color: c, metalness: m, roughness: r, emissive: e || "#000", emissiveIntensity: e ? 0.18 : 0 }), zl = M("#f5c04d", 1, 0.2, "#8a5200"), st = M("#e8eef6", 1, 0.15, "#33415a"), dr = M("#0d1226", 0.25, 0.28), add = (geo, m, x, y, z) => { const q = new T.Mesh(geo, m); q.position.set(x || 0, y || 0, z || 0); q.castShadow = true; g.add(q); return q; };
    add(new T.CylinderGeometry(0.085, 0.1, 0.075, 8), dr, 0, 0.0375); add(new T.TorusGeometry(0.086, 0.004, 6, 32).rotateX(Math.PI / 2), zl, 0, 0.076); add(new T.LatheGeometry([[0, 0], [0.07, 0], [0.04, 0.02], [0.022, 0.06], [0.018, 0.14], [0.026, 0.2], [0.045, 0.225], [0, 0.23]].map(q => new T.Vector2(q[0], q[1])), 40), zl, 0, 0.076);
    const y = 0.39; if (k === "scorer") { add(new T.SphereGeometry(0.072, 32, 22), M("#ff7a1a", 0.15, 0.35, "#7a2c00"), 0, y); [0, 1, 2].forEach(i => add(new T.TorusGeometry(0.1, 0.005, 8, 48).rotateY(i * Math.PI / 3), zl, 0, y)); }
    else if (k === "goalie") { const s = new T.Shape(); s.moveTo(0, -0.105); s.bezierCurveTo(0.09, -0.06, 0.09, 0.02, 0.085, 0.085); s.lineTo(0, 0.1); s.lineTo(-0.085, 0.085); s.bezierCurveTo(-0.09, 0.02, -0.09, -0.06, 0, -0.105); add(new T.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 4 }).translate(0, 0, -0.01), st, 0, y); [-0.04, 0, 0.04].forEach(x => add(new T.BoxGeometry(0.007, 0.13, 0.05), zl, x, y + 0.01)); [-0.02, 0.035].forEach(v => add(new T.BoxGeometry(0.13, 0.007, 0.05), zl, 0, y + v)); }
    else if (k === "points") { add(new T.OctahedronGeometry(0.085, 0).scale(0.85, 1.35, 0.85), new T.MeshStandardMaterial({ color: "#b58bff", metalness: 0.35, roughness: 0.08, emissive: "#4b1fa0", emissiveIntensity: 0.45, flatShading: true }), 0, y + 0.02); [0.5, -0.5].forEach(r => add(new T.TorusGeometry(0.108, 0.0055, 8, 48).rotateX(Math.PI / 2 + r), zl, 0, y + 0.01)); }
    else if (k === "coach") { const D = add(new T.BoxGeometry(0.2, 0.145, 0.018), M("#f4f7fb", 0.1, 0.4), 0, y); add(new T.BoxGeometry(0.22, 0.165, 0.012), zl, 0, y, -0.005); [1, -1].forEach(q => { [[-0.06, 0.03], [0.02, -0.03], [0.065, 0.035]].forEach(([x, v], i) => add(new T.TorusGeometry(0.013, 0.003, 6, 20), M(i === 1 ? "#dc2626" : "#1d4ed8", 0.1, 0.5), x, y + v, q * 0.012)); }); D.castShadow = true; }
    else add(asHvezdaGeo(T, 0.115, 0.052, 0.024, 0.014), zl, 0, y); g.scale.setScalar(1.12); return g;
}
function gvSal(G) {
    const R = arc3dDebug, P = R.api, T = P.T, sc = G.sc = new T.Scene(), M = (c, r, m) => new T.MeshStandardMaterial({ color: c, roughness: r === undefined ? 0.7 : r, metalness: m || 0 }), B = c => new T.MeshBasicMaterial({ color: c, toneMapped: false }), add = (g, m, x, y, z, s) => { const q = new T.Mesh(g, m); q.position.set(x || 0, y || 0, z || 0); q.receiveShadow = true; if (s) q.castShadow = true; sc.add(q); return q; }, box = (w, h, d) => new T.BoxGeometry(w, h, d);
    sc.background = new T.Color("#07060f"); sc.fog = new T.Fog("#07060f", 13, 30); sc.environment = R.scene.environment; sc.environmentIntensity = 0.42; G.cam = new T.PerspectiveCamera(36, 1, 0.1, 60);
    sc.add(G.hem = new T.HemisphereLight("#ffe9cf", "#241a38", 0.75)); const k = G.key = new T.DirectionalLight("#ffe7c4", 2.1); k.position.set(3.5, 7, 8); k.castShadow = R.q > 0; k.shadow.mapSize.set(1024, 1024); k.shadow.bias = -0.0004; k.shadow.normalBias = 0.03; Object.assign(k.shadow.camera, { left: -6, right: 6, top: 5, bottom: -5, near: 1, far: 18 }); sc.add(k);
    const od = G.od = new T.DirectionalLight("#ffdcae", 1.5); od.position.set(-2, 4.5, -5); sc.add(od); const sp = G.sp = new T.SpotLight("#fff3dc", 90, 16, 0.26, 0.6, 1.6); sp.position.set(0.6, 6.5, 6.5); sc.add(sp, sp.target);
    // pódium, schody s koberečkem, plátno a závěsy
    const par = M("#171329", 0.22, 0.25), zl = M("#e2b35a", 0.25, 0.9), kob = M("#7c1526", 0.95); add(box(14, 0.6, 5.6), par, 0, -0.3, -1.05); add(box(14, 0.02, 0.03), B("#ffcf70"), 0, -0.02, 1.765); [0, 1].forEach(i => { const h = GV_Z * (i + 1) / 3; add(box(2.6, 0.5, 0.36), par, 0, h - 0.25, 1.9 + i * 0.333); add(box(1.5, 0.012, 0.335), kob, 0, h + 0.006, 1.925 + i * 0.333); add(box(2.6, 0.012, 0.02), B("#ffcf70"), 0, h - 0.02, 2.085 + i * 0.333); }); add(box(1.5, 0.012, 3.9), kob, 0, 0.006, -0.2); add(box(1.5, 0.012, 12), kob, 0, GV_Z + 0.006, 8.45);
    add(new T.PlaneGeometry(26, 26).rotateX(-Math.PI / 2), M("#1a1426", 0.55), 0, GV_Z, 9); G.stx = P.tex(G.scv); const led = add(new T.PlaneGeometry(7.2, 3.6), new T.MeshBasicMaterial({ map: G.stx, toneMapped: false, fog: false }), 0, 2.55, -3.1); led.receiveShadow = false; add(box(7.5, 3.9, 0.1), zl, 0, 2.55, -3.18);
    const zg = new T.PlaneGeometry(3.6, 5.4, 60, 1), zp = zg.attributes.position; for (let i = 0; i < zp.count; i++) zp.setZ(i, 0.13 * Math.sin(zp.getX(i) * 9.5) + 0.05 * Math.sin(zp.getX(i) * 23)); zg.computeVertexNormals(); const zm = M("#651026", 0.8); zm.side = T.DoubleSide; [-5.6, 5.6].forEach(x => add(zg, zm, x, 2.7, -2.75)); add(box(16, 7, 0.1), M("#120e1e"), 0, 3, -3.4); add(box(15, 0.7, 0.3), zm, 0, 5.2, -2.7);
    [-7.6, 7.6].forEach(x => { add(box(0.2, 8, 24), M("#1b1428", 0.8), x, 2.5, 7); for (let i = 0; i < 6; i++) { add(box(0.1, 3.2, 0.07), B(i % 2 ? "#ffbf66" : "#b98cff"), x - Math.sign(x) * 0.14, 1.7, 0.8 + i * 2.8); } }); add(box(16, 8, 0.2), M("#15101f"), 0, 2.5, 18.5); add(box(16, 0.2, 24), M("#0c0913"), 0, 6.6, 7);
    G.ku = [["#ffe2a8", -2.6, 0.16], ["#b7a4ff", -4.6, 0.12], ["#b7a4ff", 4.6, 0.12], ["#ffe2a8", 2.6, 0.16]].map(([c, x, o]) => { const q = asKuzel(T, c, 1, o, 7); q.position.set(x, 6.4, -1.6); q.renderOrder = 4; sc.add(q); return { q, x }; });
    // řečnický pult, mikrofon uprostřed
    const pu = new T.Group(); [[box(0.62, 0.95, 0.42), M("#1c1630", 0.35), 0, 0.5, 0], [box(0.72, 0.05, 0.52), zl, 0, 1.0, 0], [box(0.7, 0.04, 0.5), zl, 0, 0.02, 0], [box(0.3, 0.3, 0.02), zl, 0, 0.6, 0.215]].forEach(([g, m, x, y, z]) => { const q = new T.Mesh(g, m); q.position.set(x, y, z); q.castShadow = true; pu.add(q); }); pu.position.set(2.75, 0, 0.45); pu.rotation.y = -0.28; sc.add(pu);
    const ce = M("#15171c", 0.35, 0.7), mi = (x, y, z, h) => { const g = new T.Group(), a = new T.Mesh(new T.CylinderGeometry(0.008, 0.008, h, 8).translate(0, h / 2, 0), ce), b = new T.Mesh(new T.CapsuleGeometry(0.02, 0.05, 4, 10).rotateX(0.5), ce); b.position.set(0, h + 0.02, -0.02); g.add(a, b); g.position.set(x, y, z); sc.add(g); return g; }; mi(2.7, 1, 0.3, 0.32); G.mi = mi(0.16, 0, 0.82, 1.32); const pa = new T.Mesh(new T.CylinderGeometry(0.13, 0.14, 0.02, 24), ce); G.mi.add(pa);
    // publikum: těla, hlavy, vlasy a ruce po stovkách najednou
    const n = [44, 84, 112][R.q], r = (s => () => (s = s * 16807 % 2147483647) / 2147483647)(77 + db.seasonYear), im = (g, m) => { const q = new T.InstancedMesh(g, m, n); q.frustumCulled = false; sc.add(q); return q; }, tl = new T.CapsuleGeometry(0.17, 0.3, 4, 12).scale(1.12, 1, 0.72), hl = new T.SphereGeometry(0.105, 16, 12).scale(0.88, 1.15, 1), vl = new T.SphereGeometry(0.112, 16, 10, 0, 6.3, 0, 1.75).scale(0.94, 1.16, 1.02).rotateX(0.5), ru = new T.CapsuleGeometry(0.042, 0.27, 3, 8).rotateX(Math.PI / 2 - 0.55).translate(0, 0, -0.16), W = M("#fff", 0.8), K = M("#fff", 0.6);
    const L = G.lide = { n, p: [], te: im(tl, W), hl: im(hl, K), vl: im(vl, W), r: [im(ru, W), im(ru, W)], kl: im(box(0.5, 0.62, 0.07), M("#4a1020", 0.85)), t: 0 }, sat = ["#14171f", "#1c2640", "#2b2f38", "#101217", "#5c1d33", "#1f4b45", "#7a1f2c", "#3b2a5e", "#b99a5b", "#20242e"], kuze = ["#e8b996", "#d9a27c", "#f0c8a8", "#c98f6b"], vlas = ["#2b1d14", "#4a3020", "#17120f", "#a07a48", "#8d8f94", "#6b4a2a"], c = new T.Color(), m4 = new T.Matrix4();
    for (let i = 0; i < n; i++) { const rad = Math.floor(i / 14), s = i % 14, x = (s < 7 ? -1 : 1) * (1.25 + (s % 7) * 0.78) + (r() - 0.5) * 0.08, z = 5.75 + rad * 0.95 + (r() - 0.5) * 0.06, y = GV_Z + rad * 0.07; L.p.push({ x, y: y + 0.72 + r() * 0.06, z, f: r() * 6, v: 0.8 + r() * 0.5, a: 0, b: r() }); const o = sat[Math.floor(r() * sat.length)]; L.te.setColorAt(i, c.set(o)); L.r.forEach(q => q.setColorAt(i, c.set(o))); L.hl.setColorAt(i, c.set(kuze[Math.floor(r() * 4)])); L.vl.setColorAt(i, c.set(vlas[Math.floor(r() * 6)])); L.kl.setMatrixAt(i, m4.makeTranslation(x, y + 0.52, z + 0.2)); }
    // židle v první řadě, konfety
    const N = G.os.filter(o => o.sed).length, z1 = new T.InstancedMesh(box(0.52, 0.07, 0.46), M("#5a1424", 0.8), N), z2 = new T.InstancedMesh(box(0.5, 0.62, 0.07), z1.material, N); G.os.filter(o => o.sed).forEach((o, i) => { z1.setMatrixAt(i, m4.makeTranslation(o.sx, GV_Z + 0.4, 4.63)); z2.setMatrixAt(i, m4.makeTranslation(o.sx, GV_Z + 0.72, 4.88)); }); [z1, z2].forEach(q => { q.frustumCulled = false; q.castShadow = q.receiveShadow = true; sc.add(q); });
    const kn = [140, 260, 420][R.q]; G.kf = { n: kn, i: 0, p: [], m: new T.InstancedMesh(new T.PlaneGeometry(0.055, 0.034), new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: 0.4, metalness: 0.35 }), kn) }; G.kf.m.frustumCulled = false; sc.add(G.kf.m); for (let i = 0; i < kn; i++) { G.kf.p.push({ t: 0 }); G.kf.m.setMatrixAt(i, m4.makeScale(0, 0, 0)); G.kf.m.setColorAt(i, c.set(["#ffd66b", "#fff0c0", "#ffffff", "#e0a83a"][i % 4])); }
    G.C.forEach(a => { a.m = gvCena(a.k); a.m.visible = false; sc.add(a.m); });
}
function gvKonfety(G, n, dole) { const K = G.kf, r = Math.random; if (!K) return; for (let i = 0; i < n; i++) { const q = K.p[K.i = (K.i + 1) % K.n]; if (dole) { const s = i % 2 ? 1 : -1; Object.assign(q, { x: s * 3.3, y: 0.2, z: 1, vx: -s * (0.6 + r() * 3), vy: 4.5 + r() * 4, vz: (r() - 0.5) * 2.4 }); } else Object.assign(q, { x: (r() - 0.5) * 9, y: 5.4 + r(), z: -1.5 + r() * 5, vx: 0, vy: -0.6, vz: 0 }); q.t = 6; q.r = r() * 6; q.s = 3 + r() * 7; } }
function gvZive(G, dt) {      // publikum a konfety
    const T = arc3dDebug.api.T, L = G.lide, m = G._m || (G._m = new T.Matrix4()), q = G._q || (G._q = new T.Quaternion()), e = G._e || (G._e = new T.Euler()), v = G._v || (G._v = new T.Vector3()), j = G._j || (G._j = new T.Vector3(1, 1, 1)); L.t += dt;
    if ((L.f = (L.f || 0) + 1) % 2 === 0 || !L.ok) { L.ok = 1; for (let i = 0; i < L.n; i++) { const p = L.p[i], sm = G.smich > 0 ? 1 : 0; p.s = (p.s || 0) + ((G.ov ? 1 : 0) - (p.s || 0)) * Math.min(1, dt * (1.5 + 4 * p.b)); const st = gvS(p.s); p.a += ((G.tl > p.b * 0.55 ? 1 : 0) - p.a) * Math.min(1, dt * 8); const b = 0.012 * Math.sin(L.t * p.v * 2 + p.f) + p.a * 0.012 * Math.sin(L.t * 13 * p.v + p.f) + 0.3 * st + sm * 0.014 * Math.sin(L.t * 19 + p.f), n = 0.05 * Math.sin(L.t * 0.6 * p.v + p.f);
        q.identity(); m.compose(v.set(p.x, p.y + b - 0.176 * st, p.z), q, (G._n || (G._n = new T.Vector3())).set(1, 1 + 0.55 * st, 1)); L.te.setMatrixAt(i, m); q.setFromEuler(e.set(0.04 + sm * 0.22 * Math.abs(Math.sin(L.t * 3 + p.f)), n * 2, n)); m.compose(v.set(p.x + n * 0.1, p.y + 0.43 + b, p.z - 0.02), q, j); L.hl.setMatrixAt(i, m); L.vl.setMatrixAt(i, m); const h = p.a * (0.05 + 0.07 * Math.abs(Math.sin(L.t * 10.5 * p.v + p.f))) + (1 - p.a) * 0.09; [1, -1].forEach((s, k) => { q.setFromEuler(e.set(p.a * 0.35 - (1 - p.a) * 0.55, s * p.a * 0.5, 0)); m.compose(v.set(p.x + s * (h + p.a * 0.1), p.y + 0.02 + p.a * 0.1 + b, p.z - 0.1), q, j); L.r[k].setMatrixAt(i, m); }); } [L.te, L.hl, L.vl, ...L.r].forEach(o => { o.instanceMatrix.needsUpdate = true; }); }
    const K = G.kf; let zmen = 0; for (let i = 0; i < K.n; i++) { const p = K.p[i]; if (p.t <= 0) continue; zmen = 1; p.t -= dt; p.vy = Math.max(-0.9, p.vy - 5.5 * dt); p.vx *= 1 - 1.1 * dt; p.vz *= 1 - 1.1 * dt; p.x += (p.vx + 0.35 * Math.sin(p.t * 4 + p.r)) * dt; p.z += p.vz * dt; p.y = Math.max(gvVys(p.z) + 0.012, p.y + p.vy * dt); const s = p.t < 0.6 ? p.t / 0.6 : 1, z = p.y < gvVys(p.z) + 0.02; q.setFromEuler(z ? e.set(-Math.PI / 2, 0, p.r) : e.set(p.r + p.t * p.s, p.t * p.s * 0.7, p.r)); if (p.t <= 0) v.set(0, -9, 0); else v.set(p.x, p.y, p.z); m.compose(v, q, G._s || (G._s = new T.Vector3())); G._s.set(s, s, s); K.m.setMatrixAt(i, m); } if (zmen) K.m.instanceMatrix.needsUpdate = true;
}

/* ---------- lidé v obleku ---------- */
function gvPostavy(G) {      // moderátor, předávající a všichni nominovaní; kdo je nominovaný dvakrát, sedí jen jednou
    const os = G.os = [], M = new Map(); G.H = { p: window.KRIVAN || { n: "Moderátor galavečera" }, x: 2.95, z: -0.05, dr: -0.28, tc: "#2563eb", gen: window.KRIVAN ? 0 : 1 };      /* moderuje Pavel Křivan */ G.P = { p: { n: "Předseda soutěže" }, x: -0.88, z: 0.3, dr: 0, tc: "#8d1f33", gen: 1, sed0: 1 }; G.F = { p: { n: "Fotograf galavečera" }, x: 0, z: 3.5, dr: Math.PI, tc: "#4b5563", gen: 1 }; os.push(G.H, G.P, G.F);
    G.C.forEach(a => a.l.forEach(x => { let o = M.get(x.key); if (!o) { o = { p: x.p || { n: "Trenér " + x.tn }, x, tc: mmRing(x.tn), gen: x.p ? 0 : 1, sed: 1, sed0: x.co }; M.set(x.key, o); } x.o = o; })); const l = [...M.values()].sort((a, b) => hashStr(a.p.n) - hashStr(b.p.n)); l.forEach((o, i) => { o.sx = (i % 2 ? 1 : -1) * (1.2 + Math.floor(i / 2) * 0.8); os.push(o); }); os.forEach(o => { const h = hashStr("pohyb " + o.p.n); o.fz = h % 628 / 100; o.te = 0.9 + (h >> 4) % 20 / 100; o.X = o.Z = o.an = o.S = 0; o.mluv = 0; });
}
function gvPostav(G, o) {      // vyrobí postavu
    const R = arc3dDebug, P = R.api; o.o = { p: o.p, num: 1, ti: undefined, nat: 1, x: ARC.CX, y: ARC.CY, vx: 0, vy: 0, fx: 1, fy: 0, act: null, wl: { x: ARC.CX, y: ARC.CY, z: 1.5 } }; R.small = !!o.gen; try { o.f = P.makeFig(o.o, gvKit(o.p.n, o.tc), "s"); } finally { R.small = false; } o.f.helm.visible = false; o.f.small = !!o.gen; G.sc.add(o.f.g); o.f.mats[0].bumpScale = 0.5; o.f.mats[0].roughness = 0.72; o.f.mats[1].roughness = 0.22; if (o.sed0) o.f.hm.hair.color.set(hashStr(o.p.n) % 3 ? "#8a8c90" : "#5b5350"); if (o.sed0 && hashStr("bryle " + o.p.n) % 5 < 3) gvBryle(o); gvCelist(o); gvSed(o);
}
function gvBryle(o) { const P = arc3dDebug.api, T = P.T, g = new T.Group(), m = new T.MeshStandardMaterial({ color: "#16181d", roughness: 0.35, metalness: 0.4 }), b = [1, -1].map(s => new T.Vector3(...P.headAt(null, s * 0.36, 0.14, 0.012))); b.forEach(p => { const k = new T.Mesh(new T.TorusGeometry(0.0215, 0.0019, 8, 30).scale(1.12, 0.86, 1).rotateY(Math.PI / 2 - Math.sign(p.z) * 0.14), m); k.position.copy(p); const n = new T.Vector3(p.x - 0.095, p.y + 0.006, Math.sign(p.z) * 0.083), a = p.clone().add(new T.Vector3(-0.004, 0.004, Math.sign(p.z) * 0.024)); g.add(k, new T.Mesh(new T.TubeGeometry(new T.LineCurve3(a, n), 1, 0.0018, 6), m)); }); g.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3([b[0].clone().add(new T.Vector3(0.002, 0.003, -Math.sign(b[0].z) * 0.023)), new T.Vector3(b[0].x + 0.007, b[0].y + 0.006, 0), b[1].clone().add(new T.Vector3(0.002, 0.003, -Math.sign(b[1].z) * 0.023))]), 8, 0.0018, 6), m)); o.f.bones[P.BI.hed].add(g); o.br = g; }

/* ---------- texty na obrazovce ---------- */
const GV_CSS = `
#gala{position:fixed;inset:0;z-index:100001;background:#07060f;overflow:hidden;font-family:Oswald,"Arial Narrow",sans-serif;color:#fff;user-select:none;}
#gala canvas.cv{position:absolute;inset:0;width:100%;height:100%;display:block;} #gala .ui{position:absolute;left:0;top:0;transform-origin:0 0;pointer-events:none;} #gala .ui button{pointer-events:auto;}
#gala .fa{position:absolute;inset:0;background:#05040b;opacity:1;pointer-events:none;}
#gala .gv-n{position:absolute;left:0;right:0;bottom:150px;text-align:center;text-shadow:0 4px 22px rgba(0,0,0,.85);opacity:0;transform:translateY(16px);transition:opacity .4s,transform .4s;} #gala .gv-n.on{opacity:1;transform:none;} #gala .gv-n b{display:block;font:400 104px/1 "Bebas Neue",Oswald,sans-serif;letter-spacing:2px;color:#f6dc9d;} #gala .gv-n span{font-size:30px;letter-spacing:1px;}
#gala .gv-k{position:absolute;left:70px;bottom:120px;display:flex;align-items:stretch;min-width:440px;background:rgba(13,11,28,.93);border-left:8px solid var(--b,#e7b04b);opacity:0;transform:translateX(-40px);transition:opacity .3s,transform .3s;} #gala .gv-k.on{opacity:1;transform:none;} #gala .gv-k img{width:92px;height:92px;object-fit:contain;margin:14px 0 14px 20px;align-self:center;} #gala .gv-k div{padding:14px 30px 16px 22px;} #gala .gv-k small{display:block;font-size:19px;color:#f3d692;letter-spacing:.5px;} #gala .gv-k b{display:block;font:400 56px/1.02 "Bebas Neue",Oswald,sans-serif;} #gala .gv-k span{font-size:23px;color:#d6d9ea;}
#gala .gv-p{position:absolute;left:50%;bottom:52px;transform:translateX(-50%);max-width:900px;width:max-content;padding:14px 30px 16px;background:rgba(8,7,18,.88);border-radius:10px;font-size:29px;line-height:1.35;text-align:center;opacity:0;transition:opacity .25s;} #gala .gv-p.on{opacity:1;} #gala .gv-p i{display:block;font-style:normal;font-size:19px;color:#f3d692;}
#gala .gv-v{position:absolute;left:50%;bottom:56px;transform:translateX(-50%);display:flex;flex-direction:column;gap:10px;width:470px;} #gala .gv-v p{margin:0 0 4px;text-align:center;font-size:27px;text-shadow:0 2px 10px #000;}
#gala .gv-b{font:500 25px/1.2 Oswald,"Arial Narrow",sans-serif;color:#fff;background:rgba(22,18,44,.95);border:2px solid #5b5279;border-radius:10px;padding:13px 24px;cursor:pointer;outline:none;min-height:52px;} #gala .gv-b:focus,#gala .gv-b:hover{border-color:#f3d692;background:#f3d692;color:#191227;}
#gala .gv-l{position:absolute;right:30px;top:26px;display:flex;gap:12px;} #gala .gv-l .gv-b{font-size:20px;padding:8px 18px;min-height:46px;border-width:1px;} #gala .gv-l kbd{font:600 16px sans-serif;border:1px solid currentColor;border-radius:5px;padding:1px 7px;margin-right:8px;opacity:.85;}
#gala .gv-z{position:absolute;left:0;right:0;bottom:34px;text-align:center;} #gala .gv-z h2{display:block;width:100%;max-width:none;box-sizing:border-box;float:none;position:static;margin:0 0 14px;padding:0;border:0;background:none;text-align:center;font:400 58px/1 "Bebas Neue",Oswald,sans-serif;color:#f6dc9d;text-shadow:0 3px 16px #000;} #gala .gv-ceny{display:flex;justify-content:center;gap:14px;margin-bottom:20px;} #gala .gv-c{width:268px;box-sizing:border-box;text-align:left;padding:13px 18px 15px;background:rgba(13,11,28,.93);border-top:5px solid var(--b);} #gala .gv-c.me{background:rgba(86,62,16,.95);} #gala .gv-c small{display:block;font-size:19px;color:#f3d692;} #gala .gv-c b{display:block;font:400 38px/1.1 "Bebas Neue",Oswald,sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;} #gala .gv-c span{font-size:18px;color:#d6d9ea;}
#gala .gv-h{position:absolute;inset:5% 5%;opacity:0;pointer-events:none;} #gala .gv-h.on{opacity:1;} #gala .gv-h i{position:absolute;width:9%;height:13%;border:0 solid #fff;} #gala .gv-h i:nth-child(1){left:0;top:0;border-width:4px 0 0 4px;} #gala .gv-h i:nth-child(2){right:0;top:0;border-width:4px 4px 0 0;} #gala .gv-h i:nth-child(3){left:0;bottom:0;border-width:0 0 4px 4px;} #gala .gv-h i:nth-child(4){right:0;bottom:0;border-width:0 4px 4px 0;}
#gala .gv-h b{position:absolute;left:0;right:0;top:2%;text-align:center;font:400 min(22vh,30vw)/1 "Bebas Neue",Oswald,sans-serif;text-shadow:0 4px 30px rgba(0,0,0,.8);} #gala .gv-h b.jde{animation:gvcis .65s both;} @keyframes gvcis{from{transform:scale(1.7);opacity:0}35%{transform:none;opacity:1}to{opacity:.85}}
#gala .gv-bl{position:absolute;inset:0;background:#fff;opacity:0;pointer-events:none;} #gala .gv-bl.jde{animation:gvbl .6s ease-out;} @keyframes gvbl{from{opacity:1}to{opacity:0}}
#gala .gv-f{position:absolute;left:0;right:0;top:90px;display:none;justify-content:center;gap:34px;} #gala .gv-f.on{display:flex;} #gala .gv-f div{background:#faf8f2;padding:16px 16px 12px;box-shadow:0 18px 50px rgba(0,0,0,.65);animation:gvfo .55s cubic-bezier(.2,1.2,.4,1) both;--r:-4deg;} #gala .gv-f div+div{--r:3deg;animation-delay:.35s;} #gala .gv-f canvas{display:block;width:570px;height:380px;} #gala .gv-f span{display:block;margin-top:9px;text-align:center;font-size:27px;color:#2a2433;} @keyframes gvfo{from{transform:translateY(-420px) rotate(14deg);opacity:0}to{transform:rotate(var(--r));opacity:1}}
#gala.pt .gv-f{flex-direction:column;align-items:center;gap:22px;top:110px;} #gala.pt .gv-f canvas{width:500px;height:333px;}
#gala .gv-w{position:absolute;left:0;right:0;top:46%;text-align:center;font-size:30px;color:#f3d692;}
#gala.pt .gv-n{bottom:330px;} #gala.pt .gv-n b{font-size:84px;padding:0 16px;} #gala.pt .gv-k{left:24px;right:24px;min-width:0;bottom:170px;} #gala.pt .gv-p{bottom:120px;width:540px;box-sizing:border-box;} #gala.pt .gv-v{bottom:110px;} #gala.pt .gv-ceny{flex-wrap:wrap;gap:12px;padding:0 14px;} #gala.pt .gv-c{width:284px;} #gala.pt .gv-l{right:16px;top:18px;}`;
function gvPis(G, kdo, tx) { const e = G.e.pis; e.classList.toggle("on", !!tx); if (!tx) return; e.textContent = ""; if (kdo) e.append(mmE("i", "", kdo)); e.append(tx); }
function gvNad(G, a, b) { const e = G.e.nad; e.classList.toggle("on", !!a); if (a) { e.textContent = ""; e.append(mmE("b", "", a), mmE("span", "", b || "")); } }
function gvKarta(G, a, x, v) { const e = G.e.kar; e.classList.remove("on"); if (!x || G.d2) return; e.textContent = ""; e.style.setProperty("--b", a.b); const d = mmE("div"); d.append(mmE("small", "", v ? a.n : "Nominace: " + a.n.toLowerCase()), mmE("b", "", x.co ? "Trenér" : x.n), mmE("span", "", x.tn + " · " + x.st + " · " + x.st2)); e.append(mmImg(db.teams[x.tn].logo), d); void e.offsetWidth; e.classList.add("on"); }
function gvOdklid(G) { G.e.vol.style.display = "none"; G.vo = null; }
function gvRec(G, tx, w, z) { G.rec = { x: tx, t: 0, z: z || "tl" }; gvPis(G, gvJm(w), tx); }
function gvVolba(G, w) {      // cenu bere někdo od tebe: řeč si vybereš
    const e = G.e.vol; gvPis(G); e.textContent = ""; e.append(mmE("p", "", w.co ? "Cena je tvoje! Co řekneš sálu?" : "Cena jde k vám! Co zazní z pódia?")); G.vo = GV_ODP.map(o => { const b = mmE("button", "gv-b", o.t); b.onclick = v => { v.stopPropagation(); if (!G.vo) return; gvOdklid(G); gvRec(G, o.r(), w, o.z); }; e.append(b); return b; }); e.style.display = ""; G.vo[0].focus();
}

/* ---------- spuštění, smyčka a konec ---------- */
function gvStart() {
    if (GV || (typeof arc !== "undefined" && arc)) return; const C = gvNominace(db.teams[db.userTeam].league); if (!C.length) return; if (!document.getElementById("gv-css")) { const s = mmE("style"); s.id = "gv-css"; s.textContent = GV_CSS; document.head.append(s); }
    const G = GV = { C, a: 0, t: 0, i: -1, u: 0, tl: 0, pad: { z: 1 }, e: {}, st0: { swT: 0, fl: 0, fall: 0, wind: 0 }, scv: document.createElement("canvas"), poz: [0, 2, 9, 0, 1.5, 0, 40] }, el = G.el = mmE("div"); G.scv.width = 1280; G.scv.height = 640; el.id = "gala"; G.cv = mmE("canvas", "cv"); G.fa = mmE("div", "fa"); G.ui = mmE("div", "ui"); G.e = { nad: mmE("div", "gv-n"), kar: mmE("div", "gv-k"), pis: mmE("div", "gv-p"), vol: mmE("div", "gv-v"), li: mmE("div", "gv-l"), kon: mmE("div", "gv-z"), fot: mmE("div", "gv-f"), wt: mmE("div", "gv-w", "Připravuje se sál…") }; G.e.vol.style.display = G.e.kon.style.display = "none";
    const tl = (k, t, f) => { const b = mmE("button", "gv-b"); b.tabIndex = -1; b.append(mmE("kbd", "", k), t); b.onclick = e => { e.stopPropagation(); b.blur(); f(); }; G.e.li.append(b); return b; }; tl("Enter", "Dál", () => gvDal()); tl("Esc", "Ukončit", () => gvZavri()); G.ui.append(...Object.values(G.e)); G.hle = mmE("div", "gv-h"); G.hle.append(mmE("i"), mmE("i"), mmE("i"), mmE("i"), mmE("b")); G.zab = mmE("div", "gv-bl"); el.append(G.cv, G.hle, G.zab, G.fa, G.ui); document.body.append(el); gvHudba();
    G.cil = (...q) => { G.poz = q; }; G.sh = () => { G.strih = 1; }; db.galaRok = db.seasonYear; try { save(); } catch (e) { } C.forEach(a => { a.l.forEach(gvHlava); (a.zeb || []).forEach(gvLogo); }); try { const c = gvCtx(); if (c && typeof AsHl !== "undefined" && AsHl.c !== c) asHlasyPriprav(); } catch (e) { } gvPostavy(G); gvFit(); addEventListener("resize", gvFit); requestAnimationFrame(gvSmycka);
    const g = window.arc3dStage, t0 = performance.now(), jdi = async () => {
        if (GV !== G) return; if (g && g.can() && !g.ready()) { if (!G.ld) { G.ld = 1; g.load(); } if (performance.now() - t0 < 20000) { setTimeout(jdi, 120); return; } }
        if (g && g.can() && g.ready()) try {
            const P = arc3dDebug.api; P.stOpen(); if (!arc3dDebug.suitGeo) { arc3dDebug.suitGeo = gvOblek; arc3dDebug.suitTex = gvLatka; }
            G.A = { state: "walk", time: 0, puck: { owner: null, passTo: null, x: ARC.CX, y: ARC.CY, vx: 0, vy: 0 }, T: [], teams: [], colors: [], score: [0, 0] }; gvSal(G); gvEfekty(G); gvFotak(G);
            for (const o of G.os) { if (GV !== G) return; gvPostav(G, o); if (o === G.F) o.f.g.visible = false; await new Promise(r => setTimeout(r, 12)); }
            G.d3 = 1; const t1 = performance.now(), hl = () => G.os.every(o => o.gen || o.f.face) || performance.now() - t1 > 9000; while (GV === G && !hl()) await new Promise(r => setTimeout(r, 80)); if (GV !== G) return;
            [[0, 2, 9, 0, 1.5, 0, 45], [0, 1, 1, 0, 0.5, 6, 60]].forEach(q => { G.poz = q; gvKresli(G, 0.016); });
        } catch (e) { console.error("[galavečer]", e); G.d3 = 0; }
        if (GV !== G) return; if (!G.d3) { G.d2 = 1; G.ob = G.ob || {}; C.forEach(a => { a.m = a.m || {}; }); } const t2 = performance.now(); while (GV === G && !C.every(a => a.l.every(x => gvOk(x.box.firstChild))) && performance.now() - t2 < 2500) await new Promise(r => setTimeout(r, 60)); if (GV !== G) return; G.e.wt.remove(); delete G.e.wt; G.K = gvKroky(G); gvDal(1);
    }; jdi();
}
function gvFit() { const G = GV; if (!G) return; const w = innerWidth, h = innerHeight, pt = w < h, k = pt ? w / 620 : Math.min(w / 1440, h / 810); G.el.classList.toggle("pt", pt); G.ui.style.width = w / k + "px"; G.ui.style.height = h / k + "px"; G.ui.style.transform = `scale(${k})`; G.asp = w / h; }
function gvDal(hned) { const G = GV; if (!G || !G.K) return; if (G.kr && G.kr.kon) { gvZavri(); return; } if (!hned && G.t - (G.ts || -9) < 0.3) return; G.ts = G.t; if (G.kr && G.kr.do) G.kr.do(); G.kr = G.K[++G.i]; G.u = G.aki = 0; G.strih = 1; gvNad(G); gvKarta(G); gvPis(G); gvOdklid(G); G.rec = null; G.kr.od(); if (G.kr.fd) G.fad = 1; }
function gvZavri() {
    const G = GV; if (!G) return; GV = null; removeEventListener("resize", gvFit); gvTicho(); G.el.remove(); gvHudba();
    if (G.sc) { const P = arc3dDebug.api; G.os.forEach(o => { if (o.f) { const q = o.f.face; if (q && q.hFull) { q.hFull.dispose(); q.hFull = null; } if (o.br) o.br.traverse(b => { if (b.geometry) { b.geometry.dispose(); b.material.dispose(); } }); P.dropFig(o.f); o.f.g.removeFromParent(); } }); G.sc.environment = null; G.sc.traverse(o => { if (o.isSkinnedMesh) return; if (o.isInstancedMesh) o.dispose(); if (o.geometry) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach(m => { if (m.map) m.map.dispose(); if (!m.isShaderMaterial) m.dispose(); }); if (o.isLight && o.shadow && o.shadow.map) o.shadow.map.dispose(); }); arc3dStage.close(); }
}
function gvKresli(G, dt) {
    const R = arc3dDebug, P = R.api, rn = R.rn, cv = G.cv, w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return; if (R.w || G.w !== w || G.h !== h) { G.w = w; G.h = h; R.w = 0; rn.setSize(w, h, false); } if (cv.width !== rn.domElement.width || cv.height !== rn.domElement.height) { cv.width = rn.domElement.width; cv.height = rn.domElement.height; }
    G.A.time = G.t; G.os.forEach(o => gvHyb(G, o, dt)); if (G.kr && G.kr.kam) G.kr.kam(Math.min(1, G.u / G.kr.d), G.u); const q = G.poz, c = G.cam; c.position.set(q[0], q[1], q[2]); c.fov = w < h ? Math.min(72, q[6] * 1.45) : q[6]; c.aspect = w / h; c.lookAt(q[3], q[4], q[5]); c.updateProjectionMatrix(); c.updateMatrixWorld(); R.cam.position.copy(c.position);
    const K = G.kr || {}, v = G._r || (G._r = new P.T.Vector3()); G.C.forEach(a => gvTrofej(G, a, dt)); const cil = G.konec ? null : G.W || G.P; G.sp.target.position.lerp(cil ? v.set(cil.X, (cil.Y || 0) + 1, cil.Z) : v.set(0, 1, 0.3), G.strih ? 1 : Math.min(1, dt * 5)); G.sp.angle += ((G.konec ? 0.42 : 0.26) - G.sp.angle) * Math.min(1, dt * 4);
    const s2 = K.s2, hl = K.hled; G.sp2.intensity += ((s2 ? 75 : hl ? 95 : 0) - G.sp2.intensity) * Math.min(1, dt * 7); if (s2) G.sp2.target.position.lerp(v.set(s2.X, GV_Z + 1, GV_STOJ + 0.3), G.strih ? 1 : Math.min(1, dt * 9)); else if (hl) G.sp2.target.position.set(4.6 * Math.sin(G.t * 2.3), 0.4, GV_STOJ + 0.4 + 0.5 * Math.sin(G.t * 1.7)); G.strih = 0;
    G.mk = (G.mk || 0) + ((K.mik !== undefined && G.u >= K.mik ? 1 : 0) - (G.mk || 0)) * Math.min(1, dt * 5); G.mi.visible = G.mk > 0.02; G.mi.position.y = -1.45 * (1 - G.mk); G.ku.forEach((k, i) => { k.q.rotation.z = (0.22 + 0.12 * (G.ov ? 1 : 0)) * Math.sin(G.t * (G.ov ? 1.1 : 0.5) + i * 1.6) - Math.sign(k.x) * 0.1; k.q.rotation.x = 0.1 * Math.sin(G.t * 0.4 + i); }); gvEfT(G, dt); gvFotoT(G); if (G.z3) gvZebT(G, dt);
    gvZive(G, dt); rn.setRenderTarget(null); rn.setScissorTest(false); rn.render(G.sc, c); P.pinProg(); cv.getContext("2d").drawImage(rn.domElement, 0, 0); if (G.foti) gvFotkaZ(G);
}
function gvSmycka(ts) {
    const G = GV; if (!G) return; requestAnimationFrame(gvSmycka); const dt = Math.max(0, Math.min(0.05, G.ls ? (ts - G.ls) / 1000 : 0.016)); G.ls = ts; gvPad(G); if (GV !== G || document.hidden || !G.kr) return; G.t += dt; G.u += dt;
    gvDej(G, dt); if (GV !== G) return; if (G.kr.zeb && G.u < 5 && !G.d3) gvPlatno(G, "zeb"); if (G.kr.jede) G.kr.jede(Math.min(1, G.u / G.kr.d), dt, G.u); if (G.u >= G.kr.d) { gvDal(1); if (GV !== G) return; }
    if (G.fad) { G.fo = 1; G.fad = 0; } G.fo = Math.max(0, (G.fo || 0) - dt / 0.55); G.fa.style.opacity = G.fo;
    if (G.d3) try { gvKresli(G, dt); } catch (e) { console.error("[galavečer]", e); G.d3 = 0; G.d2 = 1; } else { const c = G.cv, w = c.clientWidth, h = c.clientHeight; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } const q = c.getContext("2d"), k = Math.min(w / 1280, h / 640); q.fillStyle = "#07060f"; q.fillRect(0, 0, w, h); q.drawImage(G.scv, (w - 1280 * k) / 2, Math.max(0, (h - 640 * k) * 0.35), 1280 * k, 640 * k); }
}
function gvVyber(G, s) { const l = G.vo; if (!l) return; const i = l.indexOf(document.activeElement); l[((i < 0 ? 0 : i + s) + l.length) % l.length].focus(); }
function gvAno(G) { if (G.vo) { const b = G.vo.includes(document.activeElement) ? document.activeElement : G.vo[0]; b.click(); } else gvDal(); }
function gvPad(G) {
    let gp = null; try { gp = [...navigator.getGamepads()].find(g => g && g.connected); } catch (e) { } if (!gp) return; const b = k => !!(gp.buttons[k] && gp.buttons[k].pressed), y = gp.axes[1] || 0, h = { a: b(0), b: b(1), d: b(12) || y < -0.6 ? -1 : b(13) || y > 0.6 ? 1 : 0 }, f = G.pad; if (!f.jm) { f.jm = 1; G.e.li.querySelectorAll("kbd").forEach((e, i) => { e.textContent = i ? "B" : "A"; }); }
    if (f.z) { if (!h.a && !h.b && !h.d) f.z = 0; return; } const A = h.a && !f.a, B = h.b && !f.b, D = h.d && h.d !== f.d; Object.assign(f, h); if (D) gvVyber(G, h.d); if (A) gvAno(G); else if (B) gvZavri();
}
addEventListener("keydown", e => {
    const G = GV; if (!G || e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.key)) return; e.preventDefault(); e.stopImmediatePropagation(); if (e.repeat) return; const c = e.code;
    if (c === "Escape" || c === "KeyX" || c === "Backspace") gvZavri(); else if (c === "Enter" || c === "NumpadEnter" || c === "Space") gvAno(G); else if (c === "ArrowDown" || c === "KeyS") gvVyber(G, 1); else if (c === "ArrowUp" || c === "KeyW") gvVyber(G, -1); else if (G.vo && /^(Digit|Numpad)[1-3]$/.test(c)) G.vo[+c.slice(-1) - 1].click();
}, true);

/* ---------- napojení na konec sezóny ---------- */
let gvCas = 0;
function gvHudba() { try { musApply(); } catch (e) { } }      // chill hudba při galavečeru mlčí (musWant v sezona_3d.html)
function gvOpona(on) {      // zakryje tabulku s mistrem, dokud nezačne galavečer
    let e = document.getElementById("gv-opona"); if (!on) { if (e) e.remove(); return; } if (e) return;
    e = mmE("div"); e.id = "gv-opona"; e.style.cssText = "position:fixed;inset:0;z-index:7990;background:#07060f;"; document.body.append(e);
}
function gvCekej(n) {      // po sezóně začne sám hned, jak nic nepřekrývá hru; tabulka s mistrem je do té doby za oponou; každou sezónu jednou
    clearTimeout(gvCas); if (GV || !db.finaleWinner || db.galaRok === db.seasonYear || !document.querySelector(".winner-screen")) { gvOpona(0); return; } gvOpona(1);
    const zakryto = (typeof arc !== "undefined" && arc) || (typeof MM !== "undefined" && MM.on) || document.hidden || [...document.body.children].some(e => { const s = getComputedStyle(e); return s.position === "fixed" && s.display !== "none" && s.visibility !== "hidden" && s.pointerEvents !== "none" && +s.zIndex > 8000 && e.offsetWidth > innerWidth * 0.8 && e.offsetHeight > innerHeight * 0.8; });
    n = zakryto ? 0 : (n || 0) + 1; if (n > 1) { try { gvStart(); } catch (e) { console.error("[galavečer]", e); } gvOpona(0); return; } gvCas = setTimeout(() => gvCekej(n), 80);
}
function gvTlacitko() {
    const w = document.querySelector("#app .winner-screen, .winner-screen"); if (!w || w.querySelector(".gv-vstup") || !db.finaleWinner || !db.userTeam || !db.teams[db.userTeam]) return; let C = []; try { C = gvNominace(db.teams[db.userTeam].league); } catch (e) { console.error("[galavečer]", e); } if (!C.length) return;
    const b = mmE("button", "btn gv-vstup"); b.style.cssText = "display:block;width:100%;max-width:620px;margin:0 auto 22px;padding:18px 22px;border:2px solid #e7b04b;border-radius:14px;background:linear-gradient(100deg,#17123a,#3a1230);color:#fff;cursor:pointer;text-align:left;"; const t = mmE("b", "", "Galavečer: ceny sezóny"); t.style.cssText = "display:block;font-size:24px;color:#f6dc9d;"; const s = mmE("span", "", C.map(a => a.n.toLowerCase()).join(" · ")); s.style.cssText = "font-size:16px;color:#e6e3f3;"; b.append(t, s); b.onclick = gvStart; w.insertBefore(b, w.firstChild);
}
{
    const c0 = computeSeasonAwards; window.computeSeasonAwards = function () { const A = c0(); if (db.finaleWinner) try { [1, 2].forEach(l => { const r = gvNove(l)[0], t = gvTreneri(l)[0]; if (r) A[l].rookie = { n: r.n, tn: r.tn, t: db.teams[r.tn].abbr, v: r.v }; if (t) A[l].coach = { n: "Trenér " + t.tn, tn: t.tn, t: db.teams[t.tn].abbr, v: t.m }; }); } catch (e) { console.error("[galavečer]", e); } return A; };
    const s0 = window.showWinnerScreen; if (typeof s0 === "function") window.showWinnerScreen = function () { const r = s0.apply(this, arguments); gvTlacitko(); gvCekej(); return r; }; gvTlacitko(); gvCekej();
}
