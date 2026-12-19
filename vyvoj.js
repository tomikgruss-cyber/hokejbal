/* =====================================================================
   VĚK A VÝVOJ HRÁČŮ
   Po každé sezóně se hodnocení změní podle věku a podle toho, jakou měl hráč sezónu.
   Mladý se zlepšuje rychle, po třicítce jde hodnocení dolů, povedená sezóna pomůže každému.
   Když tenhle soubor chybí, hra funguje postaru (bez věku).
   ===================================================================== */

// Věk hráčů na začátku 1. sezóny, podle dat narození na hokejbal.cz (k 19. 12. 2026). Kdo tu není, dostane věk odhadem (vždycky stejný).
// Věk se dá změnit i ve hře po rozkliknutí hráče, platí pak i pro nové kariéry.
const VEKY = {
    "V. Mokry": 25, "J. Markytán": 32, "J. Hrabár": 28, "S. Kucharčík": 23, "J. Čejka": 24, "T. Šmerha": 28, "F. Hradil": 18, "M. Mikšovský": 20,
    "M. Havlík": 17, "M. Průcha": 34, "D. Vaniš": 24, "L. Sterenčák": 37, "F. Kovář": 20, "V. Musílek": 21, "J. Pilař": 21, "O. Běloušek": 29,
    "V. Šmíd": 22, "V. Kachlík": 20, "M. Starý": 18, "D. Macenauer": 35, "T. Roztočil": 17, "L. Budinský": 36, "M. Jakoubek": 21, "M. Drechsler": 21,
    "R. Soukup": 35, "Mi. Schnaubelt": 17, "M. Schnaubelt": 32, "M. Daníček": 20, "A. Kubík": 28, "J. Jelínek": 20, "F. Barták": 23, "A. Trnečka": 20,
    "F. Kamaryt": 21, "J. Strouhal": 27, "N. Langr": 25, "J. Bílý": 35, "T. Kupka": 18, "D. Lang": 21, "J. Česák": 29, "J. Mikula": 20,
    "M. Hálek": 23, "J. Gelsler": 25, "J. Toth": 26, "P. Hrdlička": 25, "R. Peschout": 29, "P. Bakus": 21, "V. Jágr": 24, "D. Zvonek": 32,
    "J. Pavlík": 20, "M. Kruček": 40, "D. Broulík": 20, "J. Kovárník": 25, "J. Laurinc": 25, "O. Charvát": 17, "M. Hrubý": 36, "Š. Palán": 20,
    "J. Šimůnek": 27, "T. Zikmund": 17, "D. Černý": 27, "D. Duchač": 16, "L. Černý": 22, "B. Řehák": 20, "M. Čtvrtečka": 17, "V. Fanderlík": 27,
    "M. Novák": 27, "M. Nazad": 36, "J. Bečka": 23, "T. Lux": 20, "M. Macháček": 24, "V. Rozlílek": 26, "D. Halbrštát": 32, "L. Lhota": 25,
    "M. Fišer": 17, "D. Levý": 25, "M. Malý": 22, "L. Novotný": 26, "M. Korbel": 23, "M. Kubíček": 24, "M. Bláha": 21, "M. Kábrt": 22,
    "T. Kantor": 20, "J. Vlašič": 21, "M. Jankůj": 18, "M. Pospíšíl": 18, "M. Mareček": 17, "T. Hudec": 27, "K. Kolář": 26, "T. Chramosta": 25,
    "D. Král": 22, "M. Švarc": 31, "V. Lokajíček": 27, "D. Němčák": 21, "A. Hájek": 26, "J. Procházka": 26, "J. Kraus": 19, "L. Hanuš": 30,
    "A. Šilhán": 26, "T. Humlíček": 35, "T. Duchek": 24, "J. Kolařík": 34, "M. Pavlíček": 21, "V. Šlehofer": 30, "J. Štěpánek": 21, "B. Launa": 18,
    "D. Kovářík": 31, "M. Princl": 25, "D. Malý": 19, "P. Sloup": 28, "O. Koudela": 20, "D. Rozenberg": 36, "D. Krbec": 20, "L. Horel": 21,
    "M. Taufer": 23, "V. Šlechta": 20, "J. Bureš": 30, "J. Chromek": 22, "R. Kurhajec": 20, "J. Švec": 22, "J. Hrubý": 20, "T. Rechtorik": 26,
    "Z. Kastner": 25, "J. Sedláček": 31, "P. Zicho": 32, "J. Bacovský": 43, "V. Červinka": 30, "M. Šimic": 18, "J. Kurty": 21, "K. Costa": 24,
    "T. Doucha": 21, "R. Vyhlídal": 21, "J. Čerbák": 20, "D. Martínek": 19, "D. Horáček": 27, "T. Lhota": 23, "P. Šíma": 24, "T. Bernard": 36,
    "J. Peca": 23, "D. Šindelář": 20, "R. Koch": 18, "F. Izaj": 32, "L. Moucha": 25, "M. Fleischman": 19, "P. Šilhán": 25, "J. Kafka": 34,
    "D. Braun": 25, "L. Zelenka": 25, "M. Malecha": 26, "J. Matějka": 32, "D. Slezák": 22, "P. Maňaska": 29, "M. Sup": 37, "F. Šíp": 29,
    "A. Pomajbík": 20, "M. Hrušecký": 20, "T. Hruška": 21, "S. Jánoš": 19, "P. Peš": 44, "M. Rapant": 42, "D. Helešic": 44, "D. Tóth": 32,
    "A. Šenfeldr": 21, "K. Mohyla": 45, "M. Crlík": 29, "T. Vala": 16, "L. Toman": 25, "M. Kolaja": 15, "V. Procházka": 23, "M. Jordán": 16,
    "D. Jankůj": 21, "K. Procházková": 23, "B.Kavan": 16, "M. Fraňo": 27, "M. Horňák": 37, "P. Staníček": 16, "M. Zíma": 17, "M. Vavrů": 16,
    "D. Gruss": 17, "S. Volf": 16, "L. Volf": 17, "Š. Pinkas": 13, "D. Švestka": 16, "J. Denéf": 15, "V. Kalina": 17, "M. Dlabaja": 17,
    "M. Kovalovský": 18, "E. Muráň": 26, "T. Konderla": 44, "T. Pokovič": 30, "M. Rampáček": 43, "N. Kovalovský": 32, "R. Drgoň": 29, "M. Danielik": 32,
    "J. Kaluža": 33, "J. Lacho": 28, "D. Zetocha": 25, "T. Gruss": 19, "J. Blaško": 34, "Š. Habermann": 29, "P. Král": 37, "J. Střecha": 35,
    "J. Ileček": 35, "P. Danko": 38, "J. Růžička": 29, "Š. Bohatý": 29, "J. Vávrů": 36, "J. Harasim": 42, "J. Pojer": 33, "M. Pysk": 30,
    "J. Zeman": 36, "M. Mejzlík": 30, "D. Fiala": 35, "M. Dočekal": 30, "L. Přidal": 23, "M. Nestrojil": 25, "M. Brychta": 42, "T. Sýkora": 31,
    "R. Musil": 46, "M. Hora": 19, "L. Vajda": 35, "O. Bína": 34, "G. Dittrich": 16, "M. Gjumija": 16, "M. Molnár": 13, "R. Kočařík": 16,
    "D. Ohainka": 32, "M. Zbořil": 26, "R. Havlíček": 45, "V. Drštička": 40, "L. Gregor": 37, "M. Kourek": 54, "L. Pospíchal": 29, "V. Port": 30,
    "O. Jobák": 43, "R. Smutný": 46, "D. Mlejnek": 23, "L. Moravský": 18, "L. Homola": 45, "A. Richard": 35, "F. Stankay": 22, "F. Foršt": 21,
    "P. Heide": 22, "F. Emmer": 29, "J. Havlásek": 18, "V. Fišar": 35, "F. Paukrt": 35, "O. Šír": 32, "M. Cunda": 23, "M. Dmytryszyn": 36,
    "O. Kliment": 20, "L. Doležal": 42, "V. Hons": 35, "Š. Molnár": 13, "I. Molnár": 45, "A. Hvězda": 16, "V. Bouchner": 32, "J. Matoušek": 16,
    "M. Halouzka": 23, "M. Benek": 22, "R. Dostál": 23, "J. Stromko": 24, "J. Diviš": 33, "R. Vizváry": 22, "A. Procházka": 23, "L. Rosůlek": 39,
    "M. Šotlík": 21, "D. Buják": 21, "F. Plánka": 24, "T. Dvořák": 21, "J. Boudný": 17, "T. Dlabaja": 20, "D. Munduch": 20, "V. Boudný": 20,
    "A. Duba": 21, "Š. Moravský": 15, "A. Moravcová": 22, "T. Šafranko": 16, "M. Luňák": 21, "A. Dráždil": 21, "J. Sedlák": 20, "M. Řivnáč": 19
};

// do kolika let věk platí, kolik bodů přidá nebo ubere sám věk a kolik nejvýš udělá dobrá (+) nebo špatná (-) sezóna
const VYVOJ = [
    { do: 20, vek: 0.9, sez: 1.3 },
    { do: 23, vek: 0.7, sez: 1.2 },
    { do: 26, vek: 0.3, sez: 1.1 },
    { do: 29, vek: 0, sez: 0.9 },
    { do: 32, vek: -0.4, sez: 0.8 },
    { do: 35, vek: -0.8, sez: 0.7 },
    { do: 99, vek: -1.2, sez: 0.6 }
];
const VYVOJ_MAX = 2.5, VYVOJ_MIN = -2.5;      // nejvíc nahoru a dolů za celou sezónu

const vyMez = (x, a, b) => x < a ? a : x > b ? b : x;
function vyMoje() { try { return JSON.parse(localStorage.getItem("hk_veky")) || {}; } catch (e) { return {}; } }
function vekZaklad(n) { n = n.replace(/ ČR$/, "").trim(); const m = vyMoje(); if (m[n]) return m[n]; if (VEKY[n]) return VEKY[n]; const h = hashStr("vek " + n); return 18 + h % 10 + (h >>> 8) % 9; }
function vekP(p) {
    if (p.bap && db.bap && db.bap.name === p.n) return db.bap.age;
    if (!p.vek) p.vek = vekZaklad(p.n) + (db.seasonYear || 1) - 1;
    return p.vek;
}
// jednorázově přepíše věky i v už rozehrané kariéře; dřív ručně zadané věky se odloží do hk_veky_zaloha
const VEKY_VERZE = 1;
function vekyPrepis() {
    if (typeof db === "undefined" || db.vekyV === VEKY_VERZE) return; const nova = !db.teams || !Object.values(db.teams).some(t => t.roster.some(p => p.vek)) && !db.userTeam, r = (db.seasonYear || 1) - 1;
    try { if (+localStorage.getItem("hk_veky_v") !== VEKY_VERZE) { const m = vyMoje(); if (Object.keys(m).length) localStorage.setItem("hk_veky_zaloha", JSON.stringify(m)); Object.keys(m).forEach(n => { if (VEKY[n]) delete m[n]; }); localStorage.setItem("hk_veky", JSON.stringify(m)); localStorage.setItem("hk_veky_v", VEKY_VERZE); } } catch (e) { }
    Object.values(db.teams || {}).forEach(t => t.roster.forEach(p => {
        const n = p.n.replace(/ ČR$/, "").trim(); if (p.bap && db.bap && db.bap.name === p.n) return; if (VEKY[n]) p.vek = VEKY[n] + r;
        if (n === "J. Bílý" && p.ovr < 95) { const o = 95 - p.ovr; p.ovr = 95; if (p.val) p.val += Math.round(o * 10000); if (p.sz0 && p.sz0.o) p.sz0.o += o; }
    })); db.vekyV = VEKY_VERZE; if (!nova) try { save(); } catch (e) { console.error(e); }
}
vekyPrepis();
const vyPasmo = v => VYVOJ.find(q => v <= q.do);
// během sezóny: mladý roste po dobrých zápasech rychleji, starší po špatných rychleji ztrácí
function vekRust(p, diff) { const k = vyMez(1 + (27 - vekP(p)) * 0.06, 0.5, 1.5); return diff > 0 ? k : 2 - k; }

// po každém zápase (i v simulaci) se zlepší úplně každý z obou týmů: lepší známka a nižší věk = víc, u vrcholu pomaleji
const VY_ZAPAS = 0.025, VY_ZNAMKA = 0.035;      // kolik dostane každý a kolik navíc nejvýš za výbornou známku
function vyvojZapas(p, zn) {
    if (p.bap && db.bap && db.bap.name === p.n) return null;      // hráč z Buď profík má vlastní vývoj
    const k = vyMez(1 + (27 - vekP(p)) * 0.06, 0.5, 1.5); return Math.max(0.01, (VY_ZAPAS + VY_ZNAMKA * vyMez((zn - 6) / 3, 0, 1)) * k * vyMez((99 - p.ovr) / 12, 0.2, 1));
}
/* ---------- konec sezóny ---------- */
// jak se komu povedla sezóna: -1 až 1 proti hráčům stejné ligy a pozice (známky ze zápasů, u hráčů v poli i body)
function vyvojSezona() {
    const sk = {}, out = new Map();
    Object.keys(db.teams).forEach(t => db.teams[t].roster.forEach(p => {
        const z = p.sz0 || { s: 0, n: 0 }, n = (p.rn || 0) - z.n, gp = (p.gp || 0) + (p.po_gp || 0);
        if (n < 3) { out.set(p, -0.15); return; }      // skoro nehrál
        (sk[db.teams[t].league + p.p] = sk[db.teams[t].league + p.p] || []).push({ p, a: ((p.rsum || 0) - z.s) / n, b: p.p === "G" || !gp ? 0 : ((p.g || 0) + (p.a || 0) + (p.po_g || 0) + (p.po_a || 0)) / gp });
    }));
    Object.values(sk).forEach(l => {
        const st = k => { const m = l.reduce((s, x) => s + x[k], 0) / l.length, o = Math.sqrt(l.reduce((s, x) => s + (x[k] - m) ** 2, 0) / l.length); return x => o > 1e-6 ? (x[k] - m) / o : 0; }, za = st("a"), zb = st("b");
        l.forEach(x => out.set(x.p, vyMez((x.p.p === "G" ? za(x) : 0.6 * za(x) + 0.4 * zb(x)) / 1.6, -1, 1)));
    });
    return out;
}
// použije změny; volá se po uložení sezóny do historie
function vyvojPouzij(sez) {
    const l = []; Object.keys(db.teams).forEach(t => db.teams[t].roster.forEach(p => {
        if (p.bap && db.bap && db.bap.name === p.n) return;      // hráč z Buď profík má vlastní vývoj
        const v = vekP(p), q = vyPasmo(v), s = sez.get(p) || 0, r = ((hashStr(p.n + db.seasonYear) % 101) / 100 - 0.5) * 0.4; l.push({ p, v, s, d: q.vek + q.sez * s + r });
    }));
    const pr = l.reduce((a, x) => a + x.d, 0) / (l.length || 1);      // průměr ligy zůstává stejný, i když celá liga stárne
    l.forEach(({ p, v, s, d }) => {
        const z0 = p.sz0 && p.sz0.o || p.ovr; d -= pr; if (d > 0) d *= vyMez((99 - p.ovr) / 12, 0.35, 1);      // nahoře se zlepšuje hůř
        const c = vyMez(p.ovr - z0 + d, VYVOJ_MIN, VYVOJ_MAX), o = Math.round(vyMez(z0 + c, 40, 99) * 100) / 100;
        p.val = Math.max(10000, Math.round((p.val || o * 10000) + (o - p.ovr) * 10000)); p.ovr = o; p.vyv = { y: db.seasonYear, z: z0, na: o, s: Math.round(s * 100) / 100 }; p.vek = v + 1;
    });
}
// začátek nové sezóny: od čeho se bude počítat příští změna
function vyvojStart() { Object.values(db.teams).forEach(t => t.roster.forEach(p => { p.sz0 = { s: p.rsum || 0, n: p.rn || 0, o: p.ovr }; })); }

/* ---------- co je vidět ---------- */
const vyZao = d => Math.round(d * 10) / 10, vyZn = d => (vyZao(d) > 0 ? "+" : vyZao(d) < 0 ? "−" : "±") + Math.abs(vyZao(d)).toFixed(1).replace(".", ","), vyBar = d => vyZao(d) > 0 ? "#4ade80" : vyZao(d) < 0 ? "#f87171" : "#cbd5e1";
function vekBox(n, p) {
    if (p.bap && db.bap && db.bap.name === p.n) return `<div style="margin-top:8px;font-size:14px;color:#cbd5e1;">Věk ${vekP(p)}</div>`;
    return `<label style="display:inline-flex;align-items:center;gap:8px;margin:8px 0 0 16px;font-size:14px;color:#cbd5e1;">Věk <input type="number" min="10" max="60" value="${vekP(p)}" onchange="vekSet('${encodeURIComponent(n).replace(/'/g, "%27")}', this.value)" style="width:64px;padding:5px 8px;border-radius:8px;border:1px solid #475569;background:#0f172a;color:#fff;font-size:16px;font-weight:800;text-align:center;"></label>`;
}
function vekSet(enc, v) {
    const n = decodeURIComponent(enc), f = findPlayer(n), x = Math.round(+v); if (!f) return;
    if (x >= 10 && x <= 60) { f.p.vek = x; const m = vyMoje(); m[n] = Math.max(10, x - (db.seasonYear || 1) + 1); try { localStorage.setItem("hk_veky", JSON.stringify(m)); } catch (e) { } save(); }
    openPlayerDetail(enc);
}
function vyvojText(p) {
    const q = vyPasmo(vekP(p)), jak = q.vek >= 0.5 ? "mladý, zlepšuje se rychle" : q.vek > 0 ? "ještě se zlepšuje" : q.vek === 0 ? "v nejlepších letech" : q.vek > -0.6 ? "pomalu ztrácí" : "věk už ho brzdí", z = p.vyv, d = z ? z.na - z.z : 0;
    return (z ? `<b style="color:${vyBar(d)};">${vyZn(d)}</b> za ${z.y}. sezónu<br>` : "") + `<small style="color:#94a3b8;">${jak}</small>`;
}

/* ---------- co se změní v kariéře, zůstane jen v ní ----------
   All-Star, Hrát teď, Nájezdy, Ball Ones a trénink z hlavní nabídky hrají s původními týmy: soupisky bez přestupů,
   původní hodnocení, ligy, dresy i taktika. Hráč vytvořený v Be a Pro zůstává k dispozici.
   Kariéra leží stranou (vySkut) a ukládá se vždycky ona. */
let vySkut = null;
const VY_KARIERA = () => ({ kits: {}, kitS: {}, roles: {}, club: { cash: 150000, lvl: 1, hype: 50, price: "normal", earned: 0, spent: 0, cur: null, last: null }, userTactics: 50, userShootingStyle: "normal", userPP: "umbrella", userPPUnits: {}, userPK: "box", userDisc: "normal", userPlaybook: "balanced", userPullG: "off" });
function vyTymy() {      // čerstvé týmy z TEAMS_DATA, stejně jako na začátku nové hry
    const nul = () => ({ g: 0, a: 0, mvp: 0, so: 0, gp: 0, rsum: 0, rn: 0, pim: 0, po_g: 0, po_a: 0, po_so: 0, po_gp: 0, po_shotsAgainst: 0, po_ga: 0, energy: 100, _sn: { g: 0, a: 0, rn: 0 } }), k = {};
    Object.keys(TEAMS_DATA).forEach(t => { const D = TEAMS_DATA[t]; k[t] = { ...D, league: D.league === undefined ? 1 : D.league, v: 0, p: 0, pts: 0, gf: 0, ga: 0, shotsAgainst: 0, po_v: 0, po_p: 0, po_gf: 0, po_ga: 0, po_shotsAgainst: 0, ppAtt: 0, ppG: 0, pkAtt: 0, pkGa: 0, roster: D.players.map(p => ({ ...p, ...nul(), val: p.ovr * 10000 })) }; });
    return k;
}
function vyvojPuvodni(on) {
    if (!on) { if (vySkut) { const s = vySkut; vySkut = null; delete db.toJSON; Object.keys(s).forEach(k => { if (s[k] === undefined) delete db[k]; else db[k] = s[k]; }); } return; }
    if (vySkut) return; const n = VY_KARIERA(), s = { teams: db.teams }, k = vyTymy(); Object.keys(n).forEach(x => { s[x] = db[x]; });
    vySkut = s; Object.defineProperty(db, "toJSON", { configurable: true, enumerable: false, value: () => ({ ...db, ...(vySkut || {}) }) }); Object.assign(db, n, { teams: k });
    Object.keys(k).forEach(t => { ensureFullBench(t); ensureCaptain(t); });
    Object.keys(s.teams).forEach(t => s.teams[t].roster.forEach(p => { if (p.bap && k[t]) k[t].roster.push({ ...p }); }));
}
addEventListener("DOMContentLoaded", () => {
    const pred = (n, f) => { const o = window[n]; if (typeof o !== "function") { console.warn("[vyvoj] chybí", n); return; } window[n] = function () { f(); return o.apply(this, arguments); }; };
    ["mmAs", "mmPick", "mmOnes"].forEach(n => pred(n, () => vyvojPuvodni(1))); pred("mmTrn", () => { if (MM.trZ !== window.mmClose) vyvojPuvodni(1); });      // trénink otevřený z kariéry nechává hodnocení z kariéry
    pred("mmHome", () => vyvojPuvodni(0)); pred("mmClose", () => vyvojPuvodni(0)); pred("render", () => { if (!MM.on && !arc) vyvojPuvodni(0); });
});
