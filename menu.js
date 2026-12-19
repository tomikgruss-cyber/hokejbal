/* =====================================================================
   HLAVNÍ MENU
   Tady měň texty, detaily a obrázky. Vzhled je v menu.css.
   velikost: "hero" = největší, "stredni", "mala"
   vyrez:    která část obrázku má zůstat vidět (zleva, shora)
   ===================================================================== */
const MENU_POLOZKY = [
    { id: "now", nazev: "Hrát teď", popis: "Rychlý zápas, i ve dvou na dva ovladače", vice: "Vyber dva týmy a stranu a jde se na buly.", detaily: ["1 nebo 2 hráči", "Tři třetiny", "Libovolné týmy"], obrazek: "img/hrat-ted.jpg?v=3", vyrez: "50% 40%", velikost: "hero" },
    { id: "sezona", nazev: "Režim sezóny", popis: "Vyber tým a odehraj jednu sezónu", vice: "Základní část, play-off a boj o titul.", detaily: ["1 sezóna", "Play-off"], obrazek: "img/sezona.jpg?v=3", vyrez: "60% 12%", velikost: "stredni" },
    { id: "org", nazev: "Režim organizace", popis: "Veď klub 5 až 25 sezón nebo bez konce", vice: "Skládej sestavu a buduj tým rok za rokem.", detaily: ["5–25 sezón nebo ∞", "Trejdy", "Draft"], obrazek: "img/organizace.jpg?v=3", vyrez: "70% 14%", velikost: "stredni" },
    { id: "bap", nazev: "Be a Pro", popis: "Kariéra jednoho hráče", vice: "Vytvoř si vlastního hráče, nebo si vyber existujícího.", detaily: ["1 hráč", "Celá kariéra"], obrazek: "img/be-a-pro.jpg?v=3", vyrez: "50% 78%", velikost: "stredni" },
    { id: "ones", nazev: "Ball Ones", popis: "1v1v1 v jedné třetině, minuta a půl", vice: "Každý hraje sám za sebe. Kdo dá nejvíc gólů, vyhrál.", detaily: ["1v1v1", "90 s", "Jedna třetina"], obrazek: "img/ball-ones.jpg?v=3", vyrez: "50% 40%", velikost: "mala" },
    { id: "so", nazev: "Nájezdy", popis: "Rozstřel proti týmu podle výběru", vice: "Jen ty, míček a brankář.", detaily: ["1 nebo 2 hráči", "3, 5 nebo 10 sérií"], obrazek: "img/najezdy.jpg?v=3", vyrez: "50% 35%", velikost: "mala" },
    { id: "as", nazev: "All-Star Game", popis: "Osm soutěží s hvězdami všech týmů", vice: "Rychlost, střely, přihrávky, rychlopalba, hvězdy, slalom a nájezdy. Kdo nasbírá nejvíc bodů, vyhrál.", detaily: ["1 hráč", "8 soutěží", "Hvězda z každého týmu"], obrazek: "img/allstar.jpg", vyrez: "50% 40%", velikost: "mala" },
    { id: "train", nazev: "Trénink", popis: "Střelba, slalom, volné hřiště", vice: "Vypiluj si střelu a překonej osobní rekordy.", detaily: ["4 cvičení", "Osobní rekordy"], obrazek: "img/trenink.jpg?v=3", vyrez: "50% 40%", velikost: "mala" }
];
const MENU_PODPIS = "HOKEJBAL 2026";      // malý text vpravo dole

// co se stane po potvrzení
const MENU_AKCE = { now: () => mmPick("match"), sezona: () => mmMode("sezona"), org: () => mmMode("org"), bap: () => mmMode("bap"), ones: () => mmOnes(), so: () => mmPick("so"), as: () => mmAs(), train: () => arcTrainOpen() };
const MENU_KOLO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.4 13a7.600 7.600 0 0 0 0-2l2.100-1.600-2-3.500-2.500 1a7.600 7.600 0 0 0-1.700-1L15 3.200h-4l-.4 2.700a7.600 7.600 0 0 0-1.700 1l-2.500-1-2 3.500L6.600 11a7.600 7.600 0 0 0 0 2l-2.200 1.600 2 3.500 2.500-1a7.600 7.600 0 0 0 1.700 1l.4 2.700h4l.4-2.700a7.600 7.600 0 0 0 1.700-1l2.500 1 2-3.500zM13 15.500a3.500 3.500 0 1 1 0-7 3.500 3.500 0 0 1 0 7z"/></svg>';
const MENU = { posledni: "now", uvod: true };

function menuE(t, c, x) { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; }
function menuImg(p, c) { const i = menuE("img", c); i.alt = ""; i.draggable = false; i.src = p.obrazek; i.style.objectPosition = p.vyrez || "50% 50%"; i.onerror = () => { i.style.visibility = "hidden"; }; return i; }

/* ---------- pozadí: reflektor, čáry hřiště a prach ve světle ---------- */
function menuPozadi() {
    const b = menuE("div", "mnu-bg"); b.innerHTML = '<svg class="mnu-rink" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice"><g fill="none" stroke="#9cc4ff" stroke-width="3"><path d="M800 250L800 900" stroke="#ff6b6b" stroke-width="7"/><path d="M560 250L360 900M1040 250L1240 900" stroke-width="6"/><ellipse cx="800" cy="610" rx="250" ry="92"/><ellipse cx="230" cy="690" rx="150" ry="56"/><ellipse cx="1370" cy="690" rx="150" ry="56"/><path d="M100 250L-190 900M1500 250L1790 900" stroke="#ff6b6b"/><path d="M42 380Q170 440-30 540M1558 380Q1430 440 1630 540"/><path d="M-60 250H1660"/></g></svg><div class="mnu-spot"></div>';
    for (let i = 0; i < 22; i++) { const p = menuE("i", "mnu-dust"), r = Math.random; p.style.cssText = `left:${18 + r() * 64}%;top:${r() * 75}%;width:${2 + r() * 3}px;height:${2 + r() * 3}px;animation-duration:${9 + r() * 12}s;animation-delay:-${r() * 20}s`; b.append(p); } return b;
}

/* ---------- měřítko podle okna; velikost písma z nastavení mění jen texty ---------- */
function menuMeritko(pt) {
    const sm = !pt && innerWidth < 1000, t = Math.max(0.85, Math.min(1.2, uiMult())); MM.el.classList.toggle("sm", sm); MM.el.style.setProperty("--tx", t);
    return pt ? innerWidth / 440 : sm ? Math.min(innerWidth / 900, innerHeight / 560) : Math.min(innerWidth / 1440, innerHeight / 810);
}

/* ---------- zvuk: krátké ťuknutí při posunu, dva tóny při potvrzení ---------- */
function menuZvuk(c, ok) {
    if (!c || !arsOn() || arsVol() <= 0) return; const ton = (f, t, d, v) => { const o = c.createOscillator(), g = c.createGain(), s = c.currentTime + t; o.type = "triangle"; o.frequency.setValueAtTime(f, s); g.gain.setValueAtTime(v * arsVol(), s); g.gain.exponentialRampToValueAtTime(0.0001, s + d); o.connect(g); g.connect(c.destination); o.start(s); o.stop(s + d); };
    if (ok) { ton(520, 0, 0.09, 0.16); ton(820, 0.07, 0.16, 0.16); } else ton(380, 0, 0.05, 0.1);
}

/* ---------- stránka ---------- */
function menuDomu() {
    const w = menuE("div", "mnu" + (MENU.uvod ? " mnu-uvod" : "")), top = menuE("header", "mnu-top"), logo = menuE("div", "mnu-logo"), nav = menuE("div", "mnu-prof"), main = menuE("main", "mnu-main"), grid = menuE("div", "mnu-grid"), pv = menuE("aside", "mnu-pv"), ft = menuE("footer", "mnu-ft");
    logo.setAttribute("aria-label", "HOKEJBAL"); logo.innerHTML = '<span>H</span><i></i><span>KEJBAL</span>';
    const kar = mmKar(), a = kar && kar.s;      // rozehraná hra; na ovladači ji spustí tlačítko menu (☰)
    if (a) { const b = mmB("mnu-team", undefined, mmPokr), d = menuE("div"); d.append(menuE("small", "", "Pokračovat · " + MM_MODES[kar.m].toLowerCase()), menuE("b", "", a.n || a.t), menuE("small", "", mmSlotSub(a, kar.m))); b.append(mmImg((db.teams[a.t] || {}).logo || ""), d, menuE("kbd", "mnu-kb", "☰")); nav.append(b); if (db.userTeam) { const ul = mmB("mnu-gear mnu-uloz", undefined, mmUloz); ul.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h11l5 5v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm2 2v5h8V5H7zm5 8.500a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"/></svg>'; ul.title = "Uložit kariéru"; ul.setAttribute("aria-label", "Uložit kariéru"); nav.append(ul); } } else nav.append(menuE("div", "mnu-team prazdny", "Žádná rozehraná hra"));
    const gear = mmB("mnu-gear", undefined, mmSet); gear.innerHTML = MENU_KOLO; gear.title = "Nastavení"; gear.setAttribute("aria-label", "Nastavení"); nav.append(gear); top.append(logo, nav);

    const nahled = p => {
        if (MENU.ted === p.id && pv.firstChild) return; MENU.ted = p.id; const l = menuE("div", "mnu-l"), im = menuE("div", "mnu-im"), t = menuE("div", "mnu-tx"), d = menuE("div", "mnu-det"), s = ["sezona", "org", "bap"].includes(p.id) && mmSlot(p.id); im.append(menuImg(p)); t.append(menuE("h2", "", p.nazev), menuE("p", "", p.popis + ". " + (p.vice || ""))); if (s) t.append(menuE("p", "mnu-save", "Rozehráno: " + mmSlotTx(s) + ", " + mmSlotSub(s, p.id))); p.detaily.forEach(x => d.append(menuE("span", "", x))); t.append(d); l.append(im, t);
        while (pv.children.length > 1) pv.firstChild.remove(); const old = pv.firstChild; pv.append(l); if (old) setTimeout(() => old.remove(), 320);
    };
    MENU_POLOZKY.forEach((p, i) => {
        const c = menuE("div", "mnu-c mnu-" + p.velikost), b = mmB("mnu-t", undefined, () => { MENU.posledni = p.id; uvod(p.id); }), m = menuE("div", "mnu-m"), t = menuE("div", "mnu-tt"), s = ["sezona", "org", "bap"].includes(p.id) && mmSlot(p.id); b.dataset.id = p.id; c.style.setProperty("--i", i);
        m.append(menuImg(p, "off"), menuImg(p, "on")); t.append(menuE("b", "", p.nazev), menuE("small", "", s ? mmSlotTx(s) + ", " + mmSlotSub(s, p.id) : p.popis)); b.append(m, t); c.append(b); grid.append(c);
    });
    const k = (x, y) => { const e = menuE("span", "mnu-k"); x.split(" / ").forEach((q, i) => { if (i) e.append(" / "); e.append(menuE("kbd", "", q)); }); e.append(" " + y); return e; }, fs = menuE("button", "mnu-k mnu-set"); fs.tabIndex = -1; fs.innerHTML = MENU_KOLO; fs.append("Nastavení"); fs.onclick = mmSet;
    ft.append(k("A / Enter", "Vybrat"), k("B / Esc", "Zpět")); if (a) ft.append(k("☰", "Pokračovat v kariéře")); if (db.userTeam) ft.append(k("Y", "Uložit")); ft.append(fs, menuE("span", "mnu-podpis", MENU_PODPIS));
    main.append(grid, pv); w.append(top, main, ft); MM.in.append(w); MENU.ted = "";
    MM.start = a ? mmPokr : mmSet; if (db.userTeam) MM.py = mmUloz; try { document.fonts.load('40px "Bebas Neue"', "ČĚŘ"); } catch (e) { } MM.onFoc = e => { const p = e && MENU_POLOZKY.find(q => q.id === e.dataset.id); if (p) { MENU.posledni = p.id; nahled(p); } };
    mmFoc(grid.querySelector('[data-id="' + MENU.posledni + '"]') || grid.querySelector("[data-f]"), 1); MENU.uvod = false;
}

/* =====================================================================
   ÚVODNÍ ANIMACE REŽIMŮ
   Spustí se po kliknutí na dlaždici. All-Star má velkou animaci (loga, náraz, paprsky), ostatní režimy krátkou a jednoduchou:
   fotka režimu v pozadí, jeden motiv (UV_MOTIV) a pod ním název. Cokoliv zmáčkneš, animaci přeskočí; B nebo Esc vrátí do menu.
   nadpis = název, barva = motiv, pozadi = střed pozadí, tempo = rychlost (menší číslo = pomalejší), ton = výška zvuku
   ===================================================================== */
const UVODY = {
    now: { nadpis: "HRÁT TEĎ", barva: ["#fb923c", "#ea580c"], pozadi: "#1b2a4a", tempo: 1, ton: 1.12 },
    sezona: { nadpis: "REŽIM SEZÓNY", znak: "pohar", barva: ["#fde047", "#eab308"], pozadi: "#173a6b", tempo: 1, ton: 1 },
    org: { nadpis: "REŽIM ORGANIZACE", znak: "stit", barva: ["#34d399", "#059669"], pozadi: "#0c4a3b", tempo: 1, ton: 0.89 },
    bap: { nadpis: "BE A PRO", znak: "dres", barva: ["#c084fc", "#7e22ce"], pozadi: "#1c1230", tempo: 1, ton: 1.06 },
    ones: { nadpis: "BALL ONES", barva: ["#fb923c", "#f97316"], pozadi: "#3b2317", tempo: 1, ton: 1.19 },
    so: { nadpis: "NÁJEZDY", barva: ["#f87171", "#dc2626"], pozadi: "#3a1220", tempo: 1, ton: 0.94 },
    as: { pod: "# TÝMŮ  ★  4 SOUTĚŽE", znak: "hvezda", barva: ["#fde047", "#f59e0b"], pozadi: "#2a56b8", tempo: 0.6, ton: 1 },
    train: { nadpis: "TRÉNINK", znak: "terc", barva: ["#22d3ee", "#0891b2"], pozadi: "#0b4254", tempo: 1, ton: 1.12 }
};
const UV_CAS = { NARAZ: 0.95, PRYC: 2.75, KONEC: 3.2 };      // All-Star: hvězda dopadne, všechno odletí, je vidět nová obrazovka (dělí se tempem)
const UV_CAS2 = { NARAZ: 0.75, PRYC: 2.35, KONEC: 2.75 };      // ostatní: dopad motivu, začne odjíždět, konec
// znak režimu: tvar s bílým a tmavým okrajem jako samolepka
function uvodZnak(q) {
    if (q.znak === "hvezda") return asZnak(2); const cv = document.createElement("canvas"); cv.width = cv.height = 1024; const c = cv.getContext("2d"), P = (...d) => { const p = new Path2D(); d.forEach(x => p.addPath(new Path2D(x))); return p; }, g = c.createLinearGradient(0, 40, 0, 480), kr = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`; c.scale(2, 2); c.lineJoin = c.lineCap = "round"; g.addColorStop(0, q.barva[0]); g.addColorStop(1, q.barva[1]);
    const telo = (p, f) => { [[36, "#ffffff"], [19, "#0b1f4d"]].forEach(([w, b]) => { c.lineWidth = w; c.strokeStyle = b; c.stroke(p); }); c.fillStyle = f || g; c.fill(p); }, cara = (d, w, b) => { c.lineWidth = w; c.strokeStyle = b; c.stroke(new Path2D(d)); }, mic = (x, y, r) => { const m = c.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r); m.addColorStop(0, "#ffd9a8"); m.addColorStop(0.45, "#ff8a1f"); m.addColorStop(1, "#c2410c"); telo(P(kr(x, y, r)), m); };
    if (q.znak === "pohar") { const u = "M140 96C52 92 60 232 190 250M372 96C460 92 452 232 322 250"; cara(u, 62, "#ffffff"); cara(u, 45, "#0b1f4d"); cara(u, 25, q.barva[1]); telo(P("M128 44H384C384 210 334 292 282 316V384H332L356 468H156L180 384H230V316C178 292 128 210 128 44Z")); cara("M166 78C170 170 190 230 216 262", 15, "rgba(255,255,255,.55)"); cara("M186 414H326", 12, "rgba(11,31,77,.35)"); }
    else if (q.znak === "stit") { telo(P("M256 30C310 66 370 80 446 82V256C446 372 356 448 256 486C156 448 66 372 66 256V82C142 80 202 66 256 30Z")); cara("M256 66C308 96 356 108 412 112V254C412 350 338 412 256 446C174 412 100 350 100 254V112C156 108 204 96 256 66Z", 8, "rgba(255,255,255,.6)"); mic(256, 250, 82); }
    else if (q.znak === "dres") { telo(P("M172 44C200 84 312 84 340 44L478 112L440 236L384 214V474H128V214L72 236L34 112Z")); cara("M172 44C200 84 312 84 340 44", 16, "#ffffff"); cara("M128 420H384M128 446H384", 11, "rgba(255,255,255,.75)"); cara("M58 182L92 196M454 182L420 196", 12, "rgba(255,255,255,.75)"); c.font = '210px "Bebas Neue",Oswald,sans-serif'; c.textAlign = "center"; c.fillStyle = "rgba(255,255,255,.92)"; c.fillText("1", 256, 330); }
    else if (q.znak === "terc") { telo(P(kr(256, 256, 206))); [[164, "#ffffff"], [122, q.barva[1]], [80, "#ffffff"], [40, q.barva[1]]].forEach(([r, b]) => { c.fillStyle = b; c.fill(P(kr(256, 256, r))); }); }
    return cv;
}
function uvodMic() { const m = document.createElement("canvas"); m.width = m.height = 128; const c = m.getContext("2d"), g = c.createRadialGradient(44, 38, 6, 64, 64, 60); g.addColorStop(0, "#ffe3bd"); g.addColorStop(0.4, "#ff8a1f"); g.addColorStop(1, "#9a3503"); c.fillStyle = g; c.beginPath(); c.arc(64, 64, 60, 0, 7); c.fill(); return m; }
const uvN = i => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); }, uvM = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), uvPruz = (t, r = 11) => t <= 0 ? 0 : 1 - Math.exp(-6.5 * t) * Math.cos(r * t);      // náhoda podle čísla, meze, zapružení
function uvodHvezda(c, x, y, r, b) { c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, v = i % 2 ? r * 0.45 : r; c.lineTo(x + Math.cos(a) * v, y + Math.sin(a) * v); } c.closePath(); c.lineJoin = "round"; c.lineWidth = r * 0.34; c.strokeStyle = "#ffffff"; c.stroke(); c.lineWidth = r * 0.14; c.strokeStyle = "#0b1f4d"; c.stroke(); c.fillStyle = b; c.fill(); }
/* motivy: t = čas, po = čas od dopadu, S = velikost motivu, W a H = obrazovka, střed je 0, 0
   z(x, y, v, lesk) = znak, m(x, y, v) = míček, stopa(poloha, t) = letící míček se stopou, jiskry(x, y, barva), stin(x, y, šířka) */
const UV_MOTIV = {
    tym: (c, { t, po, S, W, q, z, stin }) => {      // otevření rozehrané hry: logo týmu dopadne do světla a rozběhnou se od něj kruhy v barvách týmu
        const u = uvM((t - 0.25) / 0.5), v = po < 0 ? 1 + 3.2 * Math.pow(1 - u, 2) : 1 - 0.1 * Math.exp(-po * 7) * Math.cos(po * 20), g = c.createRadialGradient(0, 0, 0, 0, 0, S * 1.05); g.addColorStop(0, "rgba(255,255,255,.34)"); g.addColorStop(0.45, q.barva[1] + "66"); g.addColorStop(1, q.barva[1] + "00"); c.globalAlpha = uvM(po * 4 + 0.4); c.fillStyle = g; c.fillRect(-S * 1.1, -S * 1.1, S * 2.2, S * 2.2);
        [0, 0.14, 0.28].forEach((d, i) => { const k = (po - d) / 0.9; if (k <= 0 || k >= 1) return; c.globalAlpha = (1 - k) * 0.9; c.strokeStyle = i === 1 ? "#ffffff" : q.barva[0]; c.lineWidth = S * 0.035 * (1 - k); c.beginPath(); c.arc(0, 0, S * 0.35 + W * 0.55 * (1 - Math.pow(1 - k, 2.2)), 0, 7); c.stroke(); });
        c.globalAlpha = 1; stin(0, S * 0.54, S * 0.9 * u); c.globalAlpha = uvM(u * 2.5); z(0, 0, v * 0.96, (po - 0.35) / 0.65); c.globalAlpha = 1;
    },
    now: (c, { t, po, S, W, H, jiskry, stin, stopa, NARAZ }) => {      // buly: míček spadne, hokejky se o něj střetnou
        const zem = S * 0.42, pr = 1 - Math.pow(1 - uvM(t / 0.4), 3), mach = po < 0 ? 0.34 * Math.sin(uvM((t - 0.3) / (NARAZ - 0.3)) * Math.PI) * 0.8 + 0.1 : 0.1 * Math.exp(-po * 7) * Math.cos(po * 30); stin(0, zem + S * 0.08, S * 1.5);
        const mi = x => { const q = x - 0.5; if (q < 0) return [0, zem - S * 0.06 - H * 0.8 * (1 - Math.pow(uvM(x / 0.5), 2)), S * 0.17]; if (x < NARAZ) return [0, zem - S * 0.06 - Math.sin(uvM(q / 0.25) * Math.PI) * S * 0.12, S * 0.17]; const p = x - NARAZ; return [0, zem - S * 0.06 - Math.abs(Math.sin(p * 6.5)) * S * 0.42 * Math.exp(-p * 2.6), S * 0.17]; };
        [-1, 1].forEach(k => {
            c.save(); c.scale(k, 1); c.translate((1 - pr) * W * 0.7 + S * 0.74, zem - S * 1.02); c.rotate(-mach); c.translate(-S * 0.74 + S * 0.1, S * 1.02); c.lineCap = c.lineJoin = "round"; const cep = () => { c.beginPath(); c.moveTo(S * 0.25, -S * 0.02); c.quadraticCurveTo(S * 0.12, S * 0.02, 0, -S * 0.035); }, tyc = (a, b) => { c.beginPath(); c.moveTo(S * (0.25 + 0.49 * a), S * (-0.02 - a)); c.lineTo(S * (0.25 + 0.49 * b), S * (-0.02 - b)); };
            const car = (w, b) => { c.lineWidth = S * w; c.strokeStyle = b; c.stroke(); }; cep(); car(0.125, "#ffffff"); tyc(0, 1.15); car(0.092, "#ffffff"); tyc(0, 1.15); car(0.058, "#111827"); tyc(0.16, 0.6); car(0.058, k < 0 ? "#2563eb" : "#ea580c"); tyc(0.3, 0.46); car(0.02, "#ffffff"); cep(); car(0.088, "#111827"); c.lineCap = "butt"; [0.07, 0.12, 0.17].forEach(x => { c.beginPath(); c.moveTo(S * x, -S * 0.05); c.lineTo(S * (x + 0.015), S * 0.035); car(0.012, "rgba(255,255,255,.55)"); }); c.restore();
        });
        stopa(mi, t); jiskry(0, zem - S * 0.08, "#fdba74");
    },
    sezona: (c, { t, po, S, W, H, q, z, stin }) => {      // pohár vyletí nahoru, zaleskne se a padají na něj konfety
        const e = uvPruz((t - 0.2) * 1.5, 9), g = c.createRadialGradient(0, 0, 0, 0, 0, S * 0.95); g.addColorStop(0, "rgba(253,224,71,.42)"); g.addColorStop(1, "rgba(253,224,71,0)"); const a = uvM(po * 3 + 0.6); c.globalAlpha = a; c.fillStyle = g; c.fillRect(-S, -S, S * 2, S * 2); c.globalAlpha = 1; stin(0, S * 0.5, S * 0.9 * e);
        const kon = od => { if (po <= -0.1) return; for (let i = od; i < 90; i += 2) { const v = 0.34 + uvN(i) * 0.5, y = -H * 0.5 - uvN(i + 200) * H * 0.35 + (po + 0.1) * H * v * 1.25, x = (uvN(i + 400) - 0.5) * W * 0.95 + Math.sin(po * 3 + i) * S * 0.05, w = S * (0.022 + uvN(i + 600) * 0.022); c.save(); c.translate(x, y); c.rotate(i + po * (2 + uvN(i) * 4)); c.scale(1, Math.cos(po * 7 + i)); c.fillStyle = ["#fde047", "#ffffff", "#f97316", "#60a5fa"][(i >> 1) % 4]; c.fillRect(-w, -w * 0.55, w * 2, w * 1.1); c.restore(); } };
        kon(0); c.save(); c.rotate((1 - e) * 0.35); z(0, (1 - e) * H * 0.85, 1, (po - 0.1) / 0.6); c.restore(); kon(1);
    },
    org: (c, { t, po, S, W, NARAZ, z, jiskry, stin }) => {      // dvě půlky štítu se srazí, nad ním naskočí tři hvězdy
        const u = uvM(t / NARAZ), e = Math.pow(u, 2.6), od = po > 0 ? Math.exp(-po * 9) * Math.abs(Math.sin(po * 22)) * S * 0.05 : (1 - e) * W * 0.62; stin(0, S * 0.52, S * 0.95 * e);
        [-1, 1].forEach(k => { c.save(); c.translate(k * od, 0); c.rotate(k * (1 - e) * 0.5); c.beginPath(); c.rect(k < 0 ? -S : -0.5, -S, S + 0.5, S * 2); c.clip(); z(0, 0, 1, (po - 0.2) / 0.6); c.restore(); });
        if (po > 0 && po < 0.4) { const v = 1 - po / 0.4, g = c.createLinearGradient(-S * 0.09 * v, 0, S * 0.09 * v, 0); g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.5, `rgba(255,255,255,${v})`); g.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = g; c.fillRect(-S * 0.1, -S * 0.5, S * 0.2, S); } jiskry(0, 0, "#6ee7b7");
        [[-1, 0.3], [0, 0.42], [1, 0.54]].forEach(([k, d]) => { const v = uvPruz((po - d) * 1.6); if (v > 0) uvodHvezda(c, k * S * 0.27, -S * (k ? 0.56 : 0.62), S * 0.085 * v, "#fbbf24"); });
    },
    bap: (c, { t, po, S, W, H, z, stin }) => {      // reflektor zabliká a rozsvítí se, do světla sjede dres, kolem blýskají foťáky
        const s = t < 0.12 ? 0 : t < 0.18 ? 0.7 : t < 0.26 ? 0.1 : t < 0.33 ? 0.9 : t < 0.38 ? 0.35 : 1, vr = -H * 0.43, dn = S * 0.6, e = uvPruz((t - 0.3) * 1.25, 8), ky = 0.16 * Math.exp(-Math.max(0, t - 0.3) * 1.7) * Math.cos((t - 0.3) * 6), g = c.createLinearGradient(0, vr, 0, dn); g.addColorStop(0, "rgba(233,213,255,.62)"); g.addColorStop(1, "rgba(233,213,255,.07)");
        c.globalAlpha = s; c.fillStyle = g; c.beginPath(); c.moveTo(-S * 0.09, vr); c.lineTo(S * 0.09, vr); c.lineTo(S * 0.82, dn); c.lineTo(-S * 0.82, dn); c.fill(); c.save(); c.translate(0, dn); c.scale(1, 0.13); const p = c.createRadialGradient(0, 0, 0, 0, 0, S * 0.84); p.addColorStop(0, "rgba(243,232,255,.6)"); p.addColorStop(1, "rgba(192,132,252,.1)"); c.fillStyle = p; c.beginPath(); c.arc(0, 0, S * 0.84, 0, 7); c.fill(); c.restore(); stin(0, dn, S * 0.7 * e);
        for (let i = 0; i < 34; i++) { const v = (uvN(i) + t * 0.09 * (0.5 + uvN(i + 50))) % 1, y = dn - v * (dn - vr) * 0.9, x = (uvN(i + 90) - 0.5) * 2 * S * (0.09 + 0.7 * (1 - v)) * 0.9; c.globalAlpha = s * 0.55 * Math.sin(v * Math.PI); c.fillStyle = "#ffffff"; c.beginPath(); c.arc(x, y, S * (0.003 + uvN(i + 70) * 0.005), 0, 7); c.fill(); }
        c.globalAlpha = 0.18 + 0.82 * s; c.save(); c.translate(0, vr); c.rotate(ky); c.translate(0, -vr - (1 - e) * H * 0.95); c.strokeStyle = "rgba(255,255,255,.7)"; c.lineWidth = S * 0.008; c.beginPath(); c.moveTo(0, vr - H); c.lineTo(0, -S * 0.46); c.moveTo(-S * 0.17, -S * 0.39); c.lineTo(0, -S * 0.46); c.lineTo(S * 0.17, -S * 0.39); c.stroke(); z(0, 0, 1, (po - 0.25) / 0.6); c.restore();
        [[0.05, -0.4, 0.1], [0.28, 0.42, -0.2], [0.5, -0.36, -0.26], [0.7, 0.36, 0.2], [0.95, -0.44, 0.24], [1.2, 0.43, 0.02]].forEach(([d, x, y]) => { const v = (po - d) / 0.22; if (v <= 0 || v >= 1) return; const r = S * 0.3 * (1 - v * 0.5), b = c.createRadialGradient(0, 0, 0, 0, 0, r); b.addColorStop(0, "#ffffff"); b.addColorStop(0.25, "rgba(255,255,255,.55)"); b.addColorStop(1, "rgba(255,255,255,0)"); c.globalAlpha = 1 - v; c.save(); c.translate(x * W, y * H); c.fillStyle = b; c.fillRect(-r, -r, r * 2, r * 2); c.restore(); }); c.globalAlpha = 1;
    },
    ones: (c, { t, po, S, W, NARAZ, jiskry, stin }) => {      // tři hráči se přiřítí ze tří stran, srazí se a odskočí
        const u = uvM(t / NARAZ), e = u * u, d = S * 0.262 + (1 - e) * W * 0.6 + (po > 0 ? Math.exp(-po * 4) * Math.abs(Math.sin(po * 8)) * S * 0.16 : 0), ot = -(1 - e) * 1.7 + Math.max(0, po) * 0.16, r = S * 0.225, tri = [["#60a5fa", "#1d4ed8"], ["#f87171", "#b91c1c"], ["#fde047", "#ca8a04"]], pol = (i, x) => { const a = -Math.PI / 2 + i * Math.PI * 2 / 3 + ot - x * 0.12; return [Math.cos(a) * (d + x * W * 0.028), Math.sin(a) * (d + x * W * 0.028)]; }; stin(0, S * 0.56, S * e);
        tri.forEach(([b1, b2], i) => { if (po < 0) for (let k = 7; k > 0; k--) { const [x, y] = pol(i, k); c.globalAlpha = 0.2 * (1 - k / 8); c.fillStyle = b1; c.beginPath(); c.arc(x, y, r * (1 - k * 0.07), 0, 7); c.fill(); } c.globalAlpha = 1; const [x, y] = pol(i, 0), g = c.createRadialGradient(x - r * 0.35, y - r * 0.45, r * 0.1, x, y, r); g.addColorStop(0, b1); g.addColorStop(1, b2); [["#ffffff", 1.16], ["#0b1f4d", 1.07]].forEach(([b, v]) => { c.fillStyle = b; c.beginPath(); c.arc(x, y, r * v, 0, 7); c.fill(); }); c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.font = `italic 800 ${r * 1.35}px "Barlow Condensed",Oswald,sans-serif`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = "#ffffff"; c.fillText("1", x - r * 0.03, y + r * 0.06); });
        jiskry(0, 0, "#fdba74");
    },
    so: (c, { t, po, S, H, NARAZ, stopa, stin }) => {      // střela pod horní roh: síť se vyboulí, rozsvítí se červené světlo
        const w = S * 0.66, vr = -S * 0.42, dn = S * 0.47, hx = S * 0.38, hy = -S * 0.2, vl = po > 0 ? Math.exp(-po * 4.5) * Math.cos(po * 15) + 0.12 : 0, sv = po > 0 ? uvM(po * 8) * (0.65 + 0.35 * Math.sin(po * 17)) : 0;
        if (sv) { const g = c.createRadialGradient(0, vr - S * 0.1, 0, 0, vr - S * 0.1, S * 1.15); g.addColorStop(0, `rgba(255,60,50,${0.75 * sv})`); g.addColorStop(1, "rgba(255,40,40,0)"); c.fillStyle = g; c.fillRect(-S * 1.2, vr - S * 1.25, S * 2.4, S * 2.4); } stin(0, dn + S * 0.02, S * 1.75);
        c.fillStyle = "rgba(6,10,22,.55)"; c.fillRect(-w, vr, w * 2, dn - vr); const uzel = (i, j) => { const x = -w + i / 18 * w * 2, y = vr + j / 12 * (dn - vr), o = Math.min(i, 18 - i, j, 12) ? 1 : 0, r2 = ((x - hx) ** 2 + (y - hy) ** 2) / (S * S), k = o * vl * Math.exp(-r2 * 17); return [x + (x - hx) * k * 0.9 + k * S * 0.035 + o * Math.sin(j * 0.5) * S * 0.004, y + (y - hy) * k * 0.9 - k * S * 0.05 + o * Math.sin(i / 18 * Math.PI) * S * 0.012]; };
        c.lineWidth = Math.max(1, S * 0.006); c.strokeStyle = "rgba(255,255,255,.72)"; c.lineJoin = "round"; c.beginPath(); for (let i = 0; i <= 18; i++) for (let j = 0; j <= 12; j++) c[j ? "lineTo" : "moveTo"](...uzel(i, j)); for (let j = 0; j <= 12; j++) for (let i = 0; i <= 18; i++) c[i ? "lineTo" : "moveTo"](...uzel(i, j)); c.stroke();
        const mi = x => { const v = uvM((x - 0.28) / (NARAZ - 0.28)), p = Math.max(0, x - NARAZ - 0.1); if (v < 1) return [S * -0.75 + (hx + S * 0.75) * v, H * 0.68 + (hy - H * 0.68) * v - Math.sin(v * Math.PI) * S * 0.1, S * (0.62 - 0.46 * v)]; const pad = dn - S * 0.08 - hy, tp = Math.sqrt(pad / (S * 4.2)), y = p < tp ? p * p * S * 4.2 : pad - Math.abs(Math.sin((p - tp) * 8)) * S * 0.09 * Math.exp(-(p - tp) * 5); return [hx - Math.min(p, 0.9) * S * 0.16, hy + y, S * 0.16]; };
        if (po > 0) stopa(mi, t); c.lineCap = "round"; c.lineJoin = "round"; c.beginPath(); c.moveTo(-w, dn); c.lineTo(-w, vr); c.lineTo(w, vr); c.lineTo(w, dn); [[0.105, "#ffffff"], [0.08, "#0b1f4d"], [0.052, "#dc2626"]].forEach(([v, b]) => { c.lineWidth = S * v; c.strokeStyle = b; c.stroke(); }); c.lineWidth = S * 0.012; c.strokeStyle = "rgba(255,255,255,.5)"; c.beginPath(); c.moveTo(-w * 0.96, vr - S * 0.012); c.lineTo(w * 0.96, vr - S * 0.012); c.stroke();
        c.fillStyle = "#1f2937"; c.fillRect(-S * 0.07, vr - S * 0.075, S * 0.14, S * 0.035); c.fillStyle = sv ? `rgb(255,${Math.round(60 + 90 * sv)},${Math.round(50 + 60 * sv)})` : "#7f1d1d"; c.beginPath(); c.arc(0, vr - S * 0.075, S * 0.055, Math.PI, 0); c.fill(); if (po <= 0) stopa(mi, t);
    },
    train: (c, { t, po, S, H, NARAZ, z, jiskry, stopa, q }) => {      // terč na řetězech, míček trefí střed a terč se rozhoupe
        const e = uvPruz(t * 2, 8), k = po > 0 ? Math.exp(-po * 2.6) * Math.sin(po * 11) : 0, vr = -H * 0.46; c.save(); c.translate(0, vr - (1 - e) * H * 0.9); c.rotate((1 - e) * 0.06 + k * 0.035); c.scale(1 - Math.abs(k) * 0.04, 1 - k * 0.07); c.translate(0, -vr);
        c.setLineDash([S * 0.03, S * 0.014]); [["#0b1220", 0.026], ["#cbd5e1", 0.014]].forEach(([b, w]) => { c.strokeStyle = b; c.lineWidth = S * w; c.beginPath(); c.moveTo(-S * 0.3, vr - H * 0.2); c.lineTo(-S * 0.25, -S * 0.34); c.moveTo(S * 0.3, vr - H * 0.2); c.lineTo(S * 0.25, -S * 0.34); c.stroke(); }); c.setLineDash([]); z(0, 0, 1, (po - 0.35) / 0.6);
        [0, 1, 2].forEach(i => { const v = (po - i * 0.09) / 0.5; if (v <= 0 || v >= 1) return; c.globalAlpha = (1 - v) * 0.95; c.strokeStyle = i % 2 ? "#ffffff" : "#fde047"; c.lineWidth = S * 0.03 * (1 - v); c.beginPath(); c.arc(0, 0, S * (0.08 + 0.36 * v), 0, 7); c.stroke(); }); c.globalAlpha = 1; c.restore(); jiskry(0, 0, q.barva[0]);
        stopa(x => { const v = uvM((x - 0.28) / (NARAZ - 0.28)), p = x - NARAZ; return v < 1 ? [S * 0.85 * (1 - v), H * 0.68 * (1 - v) - Math.sin(v * Math.PI) * S * 0.14, S * (0.62 - 0.45 * v)] : [-p * S * 0.42, (-p * 0.9 + p * p * 4.2) * S, S * (0.17 + p * 0.22)]; }, t);
    }
};
function uvodPozadi(q, id) {      // fotka režimu, lehce rozmazaná a obarvená
    const p = MENU_POLOZKY.find(x => x.id === id), b = { cv: null }, im = new Image(); im.onload = () => { const k = document.createElement("canvas"), w = k.width = 960, h = k.height = Math.round(960 * im.naturalHeight / im.naturalWidth), c = k.getContext("2d"); c.filter = "blur(3px)"; c.drawImage(im, -8, -8, w + 16, h + 16); c.filter = "none"; c.globalCompositeOperation = "multiply"; c.fillStyle = q.barva[1]; c.globalAlpha = 0.45; c.fillRect(0, 0, w, h); b.cv = k; b.v = (p.vyrez || "50% 50%").split(" ").map(x => parseFloat(x) / 100); }; im.src = p.obrazek; return b;
}
function uvodJednoduse(c, q, id, znak, mic, t, W, H, poz) {
    const { NARAZ, PRYC, KONEC } = UV_CAS2, pt = H > W, S = pt ? Math.min(W * 0.62, H * 0.38) : H * 0.48, pr = uvM((t - PRYC) / (KONEC - PRYC)), po = t - NARAZ, cy = H * 0.43, B = 'px "Barlow Condensed",Oswald,"Arial Narrow",sans-serif', D = Math.hypot(W, H);
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = "source-over"; c.fillStyle = "#050914"; c.fillRect(0, 0, W, H);
    if (poz.cv) { const b = poz.cv, k = Math.max(W / b.width, H / b.height) * (1.14 - 0.035 * t); c.globalAlpha = 0.95; c.drawImage(b, (W - b.width * k) * poz.v[0], (H - b.height * k) * poz.v[1], b.width * k, b.height * k); c.globalAlpha = 1; }
    const g = c.createRadialGradient(W / 2, cy, 0, W / 2, cy, D * 0.56); g.addColorStop(0, q.pozadi + "b8"); g.addColorStop(0.55, "rgba(5,9,20,.5)"); g.addColorStop(1, "rgba(3,5,12,.9)"); c.fillStyle = g; c.fillRect(0, 0, W, H);
    const tr = po > 0 ? Math.exp(-po * 9) * S * 0.022 : 0, zo = 1 + 0.018 * t; c.save(); c.translate(W / 2 + Math.sin(t * 88) * tr, cy + Math.cos(t * 71) * tr); c.scale(zo, zo);
    const m = (x, y, v) => c.drawImage(mic, x - v / 2, y - v / 2, v, v), z = (x, y, v, l) => {
        const a = S * v; if (!znak) return; c.drawImage(znak, x - a / 2, y - a / 2, a, a); if (!(l > 0 && l < 1)) return; const k = uvodJednoduse.l || (uvodJednoduse.l = document.createElement("canvas")); k.width = k.height = 512; const d = k.getContext("2d"), X = -160 + l * 832, n = d.createLinearGradient(X - 70, 0, X + 70, 40); n.addColorStop(0, "rgba(255,255,255,0)"); n.addColorStop(0.5, "rgba(255,255,255,.75)"); n.addColorStop(1, "rgba(255,255,255,0)"); d.drawImage(znak, 0, 0, 512, 512); d.globalCompositeOperation = "source-in"; d.fillStyle = n; d.fillRect(0, 0, 512, 512); c.drawImage(k, x - a / 2, y - a / 2, a, a);
    };
    UV_MOTIV[id](c, { t, po, S, W, H, NARAZ, q, z, m,
        stopa: (f, x) => { for (let k = 9; k >= 0; k--) { const [a, b, v] = f(x - k * 0.011); c.globalAlpha = k ? 0.2 * (1 - k / 10) : 1; m(a, b, v * (1 - k * 0.035)); } c.globalAlpha = 1; },
        stin: (x, y, w) => { if (w <= 0) return; c.save(); c.translate(x, y); c.scale(1, 0.11); const n = c.createRadialGradient(0, 0, 0, 0, 0, w / 2); n.addColorStop(0, "rgba(0,0,0,.6)"); n.addColorStop(1, "rgba(0,0,0,0)"); c.fillStyle = n; c.fillRect(-w / 2, -w / 2, w, w); c.restore(); },
        jiskry: (x, y, b) => { if (po <= 0 || po > 0.6) return; c.lineCap = "round"; for (let i = 0; i < 26; i++) { const v = po / (0.3 + uvN(i) * 0.3); if (v >= 1) continue; const a = i * 2.399 + uvN(i + 30), r = S * (0.1 + (0.35 + uvN(i + 60) * 0.5) * (1 - Math.pow(1 - v, 3))), l = S * 0.09 * (1 - v), p = po * po * S * 0.5; c.globalAlpha = 1 - v; c.strokeStyle = i % 3 ? b : "#ffffff"; c.lineWidth = S * 0.012 * (1 - v * 0.6); c.beginPath(); c.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r + p); c.lineTo(x + Math.cos(a) * (r + l), y + Math.sin(a) * (r + l) + p); c.stroke(); } c.globalAlpha = 1; } }); c.restore();
    // název: písmena vyjedou jedno po druhém, pod nimi se natáhne čára
    let f = pt ? W * 0.2 : H * 0.135; c.font = "italic 800 " + f + B; f *= Math.min(1, W * 0.86 / c.measureText(q.nadpis).width); c.font = "italic 800 " + f + B; c.textAlign = "left"; c.textBaseline = "alphabetic"; const s = c.measureText(q.nadpis).width, y0 = cy + S * 0.6 + f * (pt ? 1.15 : 0.98); c.save(); c.translate(W / 2 - s / 2, y0); c.transform(1, 0, -0.07, 1, 0, 0); c.save(); c.beginPath(); c.rect(-f, -f * 1.05, s + f * 2, f * 1.2); c.clip(); c.shadowColor = "rgba(0,0,0,.6)"; c.shadowBlur = f * 0.12; c.fillStyle = "#ffffff";
    [...q.nadpis].forEach((x, i) => { const v = uvM((t - NARAZ + 0.08 - i * 0.024) / 0.3); if (v > 0) c.fillText(x, c.measureText(q.nadpis.slice(0, i)).width, (1 - v) * (1 - v) * (1 - v) * f * 1.25); }); c.restore(); const l = 1 - Math.pow(1 - uvM((po - 0.2) / 0.45), 3), n = c.createLinearGradient(0, 0, s, 0); n.addColorStop(0, q.barva[0]); n.addColorStop(1, q.barva[1]); c.fillStyle = n; c.fillRect(0, f * 0.17, s * l, f * 0.065); c.restore(); if (q.popis && po > 0.35) { c.globalAlpha = uvM((po - 0.35) / 0.35); let e = Math.max(f * 0.3, Math.min(W, H) * 0.034); c.font = "600 " + e + B; e *= Math.min(1, W * 0.88 / c.measureText(q.popis).width); c.font = "600 " + e + B; c.textAlign = "center"; c.fillStyle = "#e2e8f0"; c.fillText(q.popis, W / 2, y0 + f * 0.34 + e); c.globalAlpha = 1; }
    if (pr > 0) {      // odjezd: šikmý pruh odkryje novou obrazovku
        const v = pr * pr * (3 - 2 * pr), k = H * 0.28, x = -k * 1.6 + v * (W + k * 2.8), sik = (a, b) => { c.beginPath(); c.moveTo(a + k, -2); c.lineTo(b + k, -2); c.lineTo(b, H + 2); c.lineTo(a, H + 2); c.closePath(); c.fill(); }; c.globalCompositeOperation = "destination-out"; c.fillStyle = "#000"; sik(-W - k * 4, x); c.globalCompositeOperation = "source-over"; c.fillStyle = q.barva[1]; sik(x, x + W * 0.035); c.fillStyle = "#ffffff"; sik(x + W * 0.035, x + W * 0.042);
    }
}
function uvodCvak(d, ton) {      // zasvištění, dopad a dva krátké tóny
    try { if (!arsOn() || arsVol() <= 0) return; const c = arsCtx(); if (!c) return; arsApply(); const t = c.currentTime + 0.02, b = t + d; arsNoiseB(t + d * 0.35, d * 0.65, "bandpass", 1300, 0.8, 0.12, d * 0.55); arsTone(b, "sine", 170, 48, 0.32, 0.75); arsNoiseB(b, 0.09, "bandpass", 1500, 0.8, 0.4); [[0.08, [392, 494]], [0.22, [587, 740]]].forEach(([o, l]) => l.forEach(x => arsTone(b + o, "triangle", x * ton, x * ton, 0.4, 0.07, 0.01))); } catch (e) { }
}
function uvodZvuk(d, ton) {      // náběh, rána a fanfára
    try {
        if (!arsOn() || arsVol() <= 0) return; const c = arsCtx(); if (!c) return; arsApply(); const t = c.currentTime + 0.02, b = t + d; arsTone(t, "sawtooth", 70 * ton, 620 * ton, d, 0.07, d * 0.9); arsNoiseB(t, d, "bandpass", 1800, 0.7, 0.16, d * 0.92);
        arsTone(b, "sine", 150, 32, 0.9, 0.95); arsTone(b, "triangle", 90, 40, 0.5, 0.5); arsNoiseB(b, 0.5, "lowpass", 900, 0.7, 0.7); arsNoiseB(b, 1.5, "highpass", 5200, 0.6, 0.13);
        [[0.12, [294, 370, 440]], [0.34, [294, 370, 440]], [0.5, [392, 494, 587, 784]]].forEach(([o, f], i) => f.forEach(x => arsTone(b + o, "sawtooth", x * ton, x * ton, i === 2 ? 1.3 : 0.17, 0.055, 0.015)));
    } catch (e) { }
}
function uvod(id, vl) {      // vl = vlastní úvod { q, akce, rezim, znak } pro otevření rozehrané hry
    if (vl && window.Uvod) Uvod.konec(); const q = vl ? vl.q : UVODY[id], akce = vl ? vl.akce : MENU_AKCE[id]; if (!q || window.Uvod && Uvod.cv.isConnected) { if (!q) akce(); return; }
    const odloz = !!vl || (id === "sezona" || id === "bap") && !mmSlot(id);      // režim, který odchází z nabídky, se spustí až po animaci; ostatní obrazovky se připraví rovnou pod ní
    if (!odloz) akce();
    const cv = document.createElement("canvas"), c = cv.getContext("2d"), U = window.Uvod = { t: 0, cv, id }, velka = id === "as", { NARAZ, PRYC, KONEC } = velka ? UV_CAS : UV_CAS2, R = Math.random, TAU = Math.PI * 2, mez = (x, a, b) => Math.max(a, Math.min(b, x)), kl = x => { x = mez(x, 0, 1); return x * x * (3 - 2 * x); }, rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)).join();
    const mic = velka ? null : uvodMic(), poz = velka ? null : uvodPozadi(q, vl ? vl.rezim : id), im = velka ? [...mmTeams(), ...mmXN()].map(t => asImg(db.teams[t].logo || "")) : [], N = im.length, tymu = Object.keys(db.teams).length && mmTeams().length + mmXN().length, let_ = im.map((_, i) => ({ a: i * 2.399 + R() * 0.4, s: 0.02 + 0.62 * i / N })), ca = Array.from({ length: 130 }, () => ({ a: R() * TAU, r: R(), v: 0.6 + R() })), ji = Array.from({ length: 150 }, (_, i) => ({ a: R() * TAU, v: 0.25 + R() * 1.1, z: 2 + R() * 6, d: 0.6 + R() * 1.1, b: [q.barva[0], "#ffffff", q.barva[1], "#fde047"][i % 4], o: R() * 6 })), pap = rgb(q.barva[0]); let znak = null, ts0 = 0, hot = 0, pustil = 0, stuj = 0;
    cv.style.cssText = "z-index:60;cursor:pointer;opacity:1"; cv.style.setProperty("display", "block", "important"); if (vl) { cv.style.cssText += UV_CELA; document.documentElement.append(cv); } else MM.el.append(cv);
    const skip = () => { if (U.t < PRYC) U.t = PRYC; return true; }, zpet = () => { if (!pustil) { konec(); if (!vl) mmHome(); mmSnd("pass"); } return true; }, old = {}, HK = { nav: skip, yes: skip, start: skip, swap: skip, py: skip, tab: skip, no: zpet, p2: (d, a) => { if (d || a.a || a.b) skip(); }, k2: (k, opak) => { if (!opak) /^(Escape|Backspace)$/.test(k) ? zpet() : skip(); return true; } };
    const konec = () => { if (hot) return; hot = 1; cv.remove(); Object.keys(HK).forEach(k => { if (MM[k] === HK[k]) MM[k] = old[k]; }); }; Object.keys(HK).forEach(k => { old[k] = MM[k]; MM[k] = HK[k]; });
    cv.onpointerdown = e => { e.preventDefault(); e.stopPropagation(); skip(); }; cv.onclick = e => e.stopPropagation(); (velka ? uvodZvuk : uvodCvak)(NARAZ / q.tempo, q.ton);

    U.kresli = t => {
        const px = Math.min(1.5, devicePixelRatio || 1), W = Math.round(innerWidth * px), H = Math.round(innerHeight * px), m = Math.min(W, H), D = Math.hypot(W, H) / 2, pt = H > W; if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; } if (!velka) { if (!znak) znak = vl ? vl.znak : uvodZnak(q); uvodJednoduse(c, q, id, znak, mic, t, W, H, poz); return; } if (!znak && t > 0.3) znak = uvodZnak(q);
        const po = t - NARAZ, pr = kl((t - PRYC) / (KONEC - PRYC)), tr = po > 0 ? Math.exp(-po * 7) * m * 0.035 : 0; c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.clearRect(0, 0, W, H);
        c.globalAlpha = 1 - pr; const g = c.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, D); g.addColorStop(0, q.pozadi); g.addColorStop(0.55, "#0a1430"); g.addColorStop(1, "#02040a"); c.fillStyle = "#02040a"; c.fillRect(0, 0, W, H); c.globalAlpha = (1 - pr) * (po > 0 ? 1 : 0.6); c.fillStyle = g; c.fillRect(0, 0, W, H);
        c.translate(W / 2 + Math.sin(t * 91) * tr, H * 0.47 + Math.cos(t * 77) * tr);
        if (po > 0) {      // paprsky za znakem
            c.save(); c.rotate(t * 0.22); const rg = c.createRadialGradient(0, 0, m * 0.1, 0, 0, D); rg.addColorStop(0, `rgba(${pap},.55)`); rg.addColorStop(0.5, `rgba(${pap},.17)`); rg.addColorStop(1, `rgba(${pap},0)`); c.fillStyle = rg; c.globalAlpha = Math.min(1, po * 5) * (1 - pr); c.beginPath(); for (let i = 0; i < 14; i++) { const x = i / 14 * TAU; c.moveTo(0, 0); c.arc(0, 0, D * 1.2, x, x + 0.2); } c.fill(); c.restore();
        }
        c.lineCap = "round"; const sp = po < 0 ? 0.5 + t * 2.2 : 2.6 * Math.exp(-po * 5) + 0.12 + pr * 3; ca.forEach(l => {      // čáry rychlosti
            const u = (l.r + (po < 0 ? t * t * 1.4 : NARAZ * NARAZ * 1.4 + po * 0.12 + pr * 0.8) * l.v) % 1, r = u * u * D * 1.15, w = Math.min(D * 0.5, r * 0.22 * sp); c.globalAlpha = u * 0.75 * (1 - pr); c.strokeStyle = "#dbeafe"; c.lineWidth = px * (0.6 + u * 2.2); c.beginPath(); c.moveTo(Math.cos(l.a) * r, Math.sin(l.a) * r); c.lineTo(Math.cos(l.a) * (r + w), Math.sin(l.a) * (r + w)); c.stroke(); });
        const vec = (i, x, y, v, a) => { const e = im[i]; if (!e.ok || a <= 0) return; const o = e.c, k = v / Math.max(o.width, o.height); c.globalAlpha = mez(a, 0, 1); c.drawImage(o, x - o.width * k / 2, y - o.height * k / 2, o.width * k, o.height * k); };
        if (po < 0) let_.forEach((l, i) => { const u = (t - l.s) / 0.42; if (u <= 0 || u >= 1) return; const z = 1 - u * 0.93, r = m * 0.075 / (z * z); vec(i, Math.cos(l.a) * r, Math.sin(l.a) * r, m * 0.055 / z, Math.min(1, u * 5)); });      // letí proti tobě
        else {      // po nárazu se všechno rozletí do kruhu kolem znaku
            const e = 1 - Math.pow(1 - mez((po - 0.05) / 0.6, 0, 1), 4), rx = pt ? W * 0.42 : Math.min(W * 0.43, H * 0.86), ry = pt ? Math.min(H * 0.36, W * 0.8) : H * 0.37; for (let i = 0; i < N; i++) { const a = i / N * TAU - Math.PI / 2 + t * 0.1 - (1 - e) * 1.6, k = e * (1 + pr * 2.2); vec(i, Math.cos(a) * rx * k, Math.sin(a) * ry * k, (pt ? W * 0.085 : m * 0.088) * (0.4 + 0.6 * e) * (1 + pr), Math.min(1, po * 8) * (1 - pr)); }
            [0, 0.1].forEach(d => { const v = (po - d) / 0.75; if (v <= 0 || v >= 1) return; c.globalAlpha = (1 - v) * 0.9; c.strokeStyle = d ? q.barva[0] : "#ffffff"; c.lineWidth = m * 0.035 * (1 - v); c.beginPath(); c.arc(0, 0, D * 1.1 * (1 - Math.pow(1 - v, 2.4)), 0, TAU); c.stroke(); });
            ji.forEach(p => { const v = po / p.d; if (v >= 1) return; const r = m * 0.12 + D * p.v * (1 - Math.pow(1 - v, 3)), z = p.z * px * (1 - v * 0.6); c.save(); c.translate(Math.cos(p.a) * r, Math.sin(p.a) * r + po * po * m * 0.12); c.rotate(p.o + po * 9); c.globalAlpha = (1 - v) * (1 - pr); c.fillStyle = p.b; c.fillRect(-z * 1.4, -z / 2, z * 2.8, z); c.restore(); });
        }
        const u = (t - (NARAZ - 0.4)) / 0.4; if (u > 0 && znak) {      // znak: přiletí, dopadne a zapruží
            const e = Math.min(1, u), dop = 1 - Math.pow(1 - e * e, 1.5), v = po < 0 ? 1 + 7 * (1 - dop) : 1 - 0.16 * Math.exp(-po * 8) * Math.cos(po * 26) + 0.015 * Math.sin(po * 4), z = (pt ? W * 0.62 : H * 0.6) * v * (1 + pr * pr * 6); c.save();
            c.rotate(po < 0 ? (1 - e) * -1.9 : 0.03 * Math.exp(-po * 5) * Math.sin(po * 30));
            c.globalAlpha = Math.min(1, u * 2.2) * (1 - kl(pr * 1.25)); c.shadowColor = `rgba(${pap},.85)`; c.shadowBlur = po > 0 && !pr ? m * 0.05 : 0; c.drawImage(znak, -z / 2, -z / 2, z, z); c.restore();
        }
        const x = (po - 0.4) / 0.22; if (x > 0) { const tx = q.pod.replace("#", tymu), v = 1 + 1.6 * Math.pow(1 - Math.min(1, x), 3); let f = m * 0.062; c.font = f + 'px "Bebas Neue",Oswald,sans-serif'; f *= Math.min(1, W * 0.6 / c.measureText(tx).width) * v; c.font = f + 'px "Bebas Neue",Oswald,sans-serif'; c.textAlign = "center"; c.textBaseline = "middle"; c.globalAlpha = Math.min(1, x) * (1 - pr); c.lineJoin = "round"; c.lineWidth = f * 0.22; c.strokeStyle = "#050b1c"; c.fillStyle = "#ffffff"; const y = pt ? W * 0.4 : H * 0.28; c.strokeText(tx, 0, y); c.fillText(tx, 0, y); }
        c.setTransform(1, 0, 0, 1, 0, 0); if (po > 0 && po < 0.4) { c.globalAlpha = 0.85 * Math.pow(1 - po / 0.4, 2); c.fillStyle = "#ffffff"; c.fillRect(0, 0, W, H); }
    };
    const krok = ts => {
        if (hot) return; if (!vl && !MM.on || arc) { konec(); return; }
        if (!U.stop) {
            U.t += ts0 ? Math.min(0.2, (ts - ts0) / 1000) * q.tempo : 0; ts0 = ts;
            if (vl && U.t >= PRYC && !pustil) { pustil = stuj = 1; Promise.resolve(akce()).then(() => { if (!sessionStorage.getItem("hk_go")) stuj = 0; else setTimeout(konec, 8000); }); }
            if (odloz && U.t >= PRYC && !pustil) { pustil = 1; akce(); if (arc) { konec(); return; } stuj = 1; setTimeout(konec, 6000); }      // než se stránka znovu načte, zůstane poslední obrázek
            if (stuj) U.t = PRYC; if (U.t >= KONEC) { konec(); return; } try { U.kresli(U.t); } catch (e) { console.error("[menu] úvod", e); if (odloz && !pustil) { pustil = 1; akce(); } konec(); return; }
        }
        requestAnimationFrame(krok);
    };
    U.konec = konec; U.kresli(0); requestAnimationFrame(krok);
}

/* ---------- otevření rozehrané hry ----------
   Logo a jméno týmu přes celou obrazovku. Hra se přitom načte znovu, animace na to po načtení naváže a odjede (uvodPo). */
const UV_CELA = ";position:fixed;inset:0;width:100%;height:100%;z-index:2147483000";
function uvodLogo(src) { const e = document.createElement("canvas"), im = new Image(); e.width = e.height = 1024; im.onload = () => { const w = im.naturalWidth || 512, h = im.naturalHeight || 512, k = 960 / Math.max(w, h); e.getContext("2d").drawImage(im, 512 - w * k / 2, 512 - h * k / 2, w * k, h * k); e.hotovo = 1; }; im.onerror = () => { e.hotovo = 1; }; im.src = src || ""; return e; }
function uvodTym(s, m, id, akce) {      // akce = co se má stát místo načtení uložené hry
    const hex = x => /^#[0-9a-f]{6}$/i.test(x) ? x : "#2563eb", b = hex(karBarva(s.t)), mix = (a, z, k) => "#" + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(z.slice(i, i + 2), 16) * k).toString(16).padStart(2, "0")).join(""), logo = (db.teams[s.t] || {}).logo || "";
    const q = { nadpis: (s.n || s.t).toUpperCase(), popis: [s.n ? s.t : MENU_POLOZKY.find(p => p.id === m).nazev, "sezóna " + s.y, s.r ? s.r + ". místo" : s.s].filter(Boolean).join("  ·  "), barva: [mix(b, "#ffffff", 0.45), b], pozadi: mix(b, "#050914", 0.6), tempo: 1.15, ton: 1 };
    uvod("tym", { q, rezim: m, znak: uvodLogo(logo), akce: akce || (async () => { try { sessionStorage.setItem("hk_uv", JSON.stringify({ q, m, logo })); } catch (e) { } await mmLoad(id); if (!sessionStorage.getItem("hk_go")) sessionStorage.removeItem("hk_uv"); }) });
}
function uvodPo() {      // hned po načtení stránky: poslední obrázek animace zůstane stát, a jakmile je hra připravená, odjede
    let d = null; try { const n = JSON.parse(sessionStorage.getItem("hk_new")), o = JSON.parse(sessionStorage.getItem("hk_uv")); sessionStorage.removeItem("hk_uv"); d = n && UVODY[n.m] ? { q: UVODY[n.m], m: n.m, id: n.m } : o && sessionStorage.getItem("hk_go") ? { q: o.q, m: o.m, id: "tym", logo: o.logo } : null; } catch (e) { } if (!d) return;
    const cv = document.createElement("canvas"), c = cv.getContext("2d"), znak = d.logo !== undefined ? uvodLogo(d.logo) : uvodZnak(d.q), poz = uvodPozadi(d.q, d.m), mic = uvodMic(), t0 = performance.now(); let t = UV_CAS2.PRYC, ts0 = 0, pis = 0; cv.style.cssText = UV_CELA; document.documentElement.append(cv);
    document.fonts.load('italic 800 40px "Barlow Condensed"', "ČĚŘ").catch(() => { }).then(() => { pis = 1; });
    const krok = ts => {
        const px = Math.min(1.5, devicePixelRatio || 1), W = Math.round(innerWidth * px), H = Math.round(innerHeight * px), ok = document.readyState === "complete" && poz.cv && pis && (d.logo === undefined || znak.hotovo); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
        if (ok || performance.now() - t0 > 5000) { t += ts0 ? Math.min(0.2, (ts - ts0) / 1000) : 0; ts0 = ts; } if (t >= UV_CAS2.KONEC) { cv.remove(); return; } try { uvodJednoduse(c, d.q, d.id, znak, mic, t, W, H, poz); } catch (e) { console.error("[menu] úvod", e); cv.remove(); return; } requestAnimationFrame(krok);
    }; requestAnimationFrame(krok);
}
uvodPo();
// nová hra: stejná animace po potvrzení týmu
addEventListener("DOMContentLoaded", () => { const o = window.confirmTeam; if (o) window.confirmTeam = t => { if (arc || db.userTeam || !["sezona", "org"].includes(db.mode) || /^#online=/.test(location.hash)) return o(t); if (!(window.Uvod && Uvod.cv.isConnected)) uvodTym({ t, y: 1 }, db.mode, "", () => { o(t); scrollTo(0, 0); }); }; });

/* ---------- rozehrané kariéry: karta pro každý tým ---------- */
const KAR_KOS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>';
function karBarva(t) { try { return mmRing(t); } catch (e) { return "#3b82f6"; } }
function karStav(s, m) {      // vnitřek karty: logo, tým, sezóna, umístění a průběh sezóny
    const e = menuE("div", "kar-in"), tx = menuE("div", "kar-tx"), logo = (db.teams[s.t] || {}).logo || "", bg = mmImg(logo), lg = mmImg(logo), c3 = menuE("div", "kar-c3"), pr = menuE("div", "kar-pr"), sl = menuE("i"); bg.className = "kar-bg"; lg.className = "kar-lg";
    tx.append(menuE("small", "", m === "bap" ? s.t : s.lg ? (s.lg === 2 ? "1. liga" : "Extraliga") : ""), menuE("h2", "", s.n || s.t));
    [[s.y + (m === "org" ? " / " + (s.len || "∞") : "."), "sezóna"], s.r ? [s.r + ".", "místo"] : null, s.r ? [s.b, "bodů"] : null, s.r ? [s.v + " : " + s.p, "výhry a prohry"] : null].filter(Boolean).forEach(([a, b]) => { const d = menuE("div"); d.append(menuE("b", "", a), menuE("small", "", b)); c3.append(d); });
    sl.style.width = Math.round(Math.max(0, Math.min(1, s.k || 0)) * 100) + "%"; pr.append(sl); const st = menuE("div", "kar-st"); st.append(menuE("span", "", s.s)); if (s.ti) st.append(menuE("em", "", s.ti + (s.ti === 1 ? " titul" : s.ti < 5 ? " tituly" : " titulů"))); e.append(bg, lg, tx, c3, st, pr); return e;
}
function mmKarty(m) {
    const l = mmKariery(m), org = m === "org", nova = () => org ? mmLen() : mmNew(m, m === "sezona" ? 1 : 0), T = mmE("div", "mm-top"), g = mmE("div", "kar-g"), znovu = () => mmKarty(m), P = MENU_POLOZKY.find(p => p.id === m);
    const smaz = (k, pak, x, ano) => { const b = mmDlg(x, (k.s.n ? k.s.n + ", " : "") + k.s.t + ", sezóna " + k.s.y + ", " + k.s.s + ". Smazaná hra už nejde vrátit.", [["Ne, zpět", "", znovu], [ano, "red", pak]], znovu); return b; };
    mmShow("kar", mmHome); T.append(mmB("mm-back", "Zpět", mmHome), mmE("h1", "", P ? P.nazev : MM_MODES[m]), mmE("small", "", org ? "Vyber si tým, se kterým budeš pokračovat, nebo začni s novým." : "Pokračuj v rozehrané hře, nebo začni znovu."));
    l.forEach(k => {
        const b = mmB("kar-c", undefined, () => uvodTym(k.s, m, k.id)), s = k.s, d = s.at ? new Date(s.at) : null; b.style.setProperty("--c", karBarva(s.t)); b.append(karStav(s, m)); const f = mmE("div", "kar-f"); f.append(mmE("span", s.act ? "ted" : "", s.act ? "Právě otevřená" : d ? "Naposledy " + d.toLocaleDateString("cs") + " " + d.toLocaleTimeString("cs", { hour: "2-digit", minute: "2-digit" }) : "Uložená"), mmE("strong", "", "Pokračovat")); b.append(f);
        const x = mmE("span", "kar-x"); x.innerHTML = KAR_KOS; x.title = "Smazat"; b._smaz = () => smaz(k, () => mmSmaz(k.id, () => mmSlot(m) ? znovu() : mmHome()), "Smazat kariéru?", "Ano, smazat"); x.onclick = e => { e.stopPropagation(); b._smaz(); }; b.append(x); g.append(b);
    });
    const n = mmB("kar-c kar-n", undefined, () => org || !l.length ? nova() : smaz(l[0], nova, "Začít znovu?", "Ano, smazat a začít novou")); n.append(mmE("i", "", "+"), mmE("b", "", org ? "Nová organizace" : "Začít znovu"), mmE("small", "", org ? "Rozehrané týmy ti zůstanou" : "Rozehraná hra se smaže")); g.append(n);
    const tip = mmE("div", "kar-tip"); MM.hint = () => MM.pn ? "Páka: výběr  ·  A: pokračovat  ·  X: smazat  ·  B: zpět" : matchMedia("(pointer:coarse)").matches ? "" : "Šipky: výběr  ·  Enter: pokračovat  ·  X: smazat  ·  Esc: zpět"; tip.dataset.hint = ""; tip.textContent = MM.hint();
    MM.in.append(T, g, tip); MM.swap = () => { if (MM.foc && MM.foc._smaz) MM.foc._smaz(); }; mmStage([], () => ({ xs: [] })); mmFit(); mmFoc(g.firstChild);
    // starší uložené hry nemají v přehledu umístění a body, doplní se z nich jednou
    const st = l.filter(k => !k.s.act && k.s.r === undefined); if (st.length) (async () => { for (const k of st) try { const js = await mmKv(0, s => s.get("slot_" + k.id)); if (js) mmSetMeta(k.id, Object.assign(mmMeta(JSON.parse(js)), { at: k.s.at })); } catch (e) { return; } if (MM.scr === "kar" && g.isConnected) znovu(); })();
}
// odchod z kariéry: uložit, neuložit, nebo zůstat
function mmOdchod() {
    const s = mmSlot(db.mode), zpet = () => mmClose(), cas = MM.zalT ? MM.zalT.toLocaleTimeString("cs", { hour: "2-digit", minute: "2-digit" }) : "", b = mmDlg("Uložit kariéru?", "", [["Uložit a odejít", "go", async () => { try { await mmZapis(); mmHome(); mmNote("Kariéra je uložená.", 1); } catch (e) { mmNote("Uložení se nepovedlo: " + (e && e.message || e)); } }], ["Odejít bez uložení", "red", mmBezUlozeni], ["Zpět do hry", "", zpet]], zpet), k = mmE("div", "kar-c kar-o");
    k.style.setProperty("--c", karBarva(s.t)); k.append(karStav(s, db.mode)); b.insertBefore(k, b.lastChild); b.insertBefore(mmE("small", "", "Bez uložení se hra vrátí k poslednímu uložení" + (cas ? " v " + cas : "") + "."), b.lastChild); mmStage([], () => ({ xs: [] })); mmFit();
}

/* ---------- výběr v tréninku: tým, hráč, brankář (klidně z jiného týmu), cvičení; všude pákou do stran ---------- */
const TR_IK = { free: "M4 20L14 6M14 6l3 2M4 20h5M18 18a2 2 0 1 0 .01 0Z", targets: "M12 3a9 9 0 1 0 .01 0ZM12 7.500a4.500 4.500 0 1 0 .01 0ZM12 11.500a.5.5 0 1 0 .01 0Z", so: "M3 20V6h18v14M3 10h18M3 15h18M8 6v14M13 6v14M18 6v14", slalom: "M3 21c0-7 7-3 7-10s7-3 7-9M18 21l2.500-7 2.500 7Z" };
function mmTrn(krok) {
    asStyl(); mmXtra(1); const n = [...mmTeams(), ...mmXN()], C = MM.tr = MM.tr || mmGet("hk_trn") || {}, ps = AsPs.m = psMap(), st = p => ps.get(p) || ps.get(p.n), md = (a, b) => (a % b + b) % b, poz = p => p.p === "D" ? "obránce" : p.p === "G" ? "brankář" : "útočník", pad = () => MM.pn > 0, dotyk = () => !pad() && matchMedia("(pointer:coarse)").matches, uloz = () => mmPut("hk_trn", C), ven = MM.trZ || mmHome;
    if (!n.includes(C.t)) { C.t = n.includes(db.userTeam) ? db.userTeam : n[0]; C.p = ""; } const opr = () => { if (!mmSk(C.t).some(p => p.n === C.p)) C.p = mmSk(C.t)[0].n; }; opr();
    const gol = n.flatMap(t => db.teams[t].roster.filter(p => p.p === "G").sort((a, b) => b.ovr - a.ovr).map(p => ({ t, p }))); if (C.gk === undefined) C.gk = true; if (!gol.some(g => g.t === C.gt && g.p.n === C.gp)) { const g = gol.find(g => g.t !== C.t) || gol[0]; C.gt = g.t; C.gp = g.p.n; }
    const sip = fn => [["l", "M15 4l-8 8 8 8", -1], ["r", "M9 4l8 8-8 8", 1]].map(([c, x, d]) => { const b = mmE("button", "as-ar " + c); b.tabIndex = -1; b.setAttribute("aria-label", d < 0 ? "Předchozí" : "Další"); b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.500" stroke-linecap="round" stroke-linejoin="round"><path d="' + x + '"/></svg>'; b.onclick = e => { e.stopPropagation(); fn(d); }; return b; });
    const zahl = (k, x, tx, zpet) => { mmShow("ones", zpet); const T = mmE("div", "mm-top"), kr = mmE("div", "tr-kr"); ["Tým", "Hráč", "Brankář", "Cvičení"].forEach((z, i) => kr.append(mmE("span", i + 1 === k ? "on" : i + 1 < k ? "ok" : "", z))); T.append(mmB("mm-back", "Zpět", zpet), mmE("h1", "", x), mmE("small", "", tx), kr); MM.in.append(T); };
    const tlac = (B, k, x, fn, c) => { const b = mmE("button", c || ""); b.tabIndex = -1; if (!dotyk()) b.append(mmE("kbd", "", k)); b.append(x); b.onclick = e => { e.stopPropagation(); fn(); }; B.append(b); };
    const kdo = (p, t) => { const w = mmE("div", "who"), d = mmE("div"), bg = mmImg(db.teams[t].logo); bg.className = "bg"; d.append(mmE("strong", "", asN(p)), mmE("small", "", poz(p))); if (st(p)) { const z = mmE("span"); z.append(psIcon(st(p)), PS[st(p).k][0]); d.append(z); } w.append(bg, mmE("b", "", Math.round(p.ovr)), d); return w; };
    const rada = (l, i, N) => { const S = [], X = [], Z = [], I = [], h = N >> 1; for (let o = -h; o < N - h; o++) { const j = md(i + o, N), r = l[md(i + o, l.length)]; S[j] = { t: r.t, p: r.p, a: "stand" }; X[j] = o; Z[j] = -0.95 * Math.abs(o); I[j] = r.p.n; } mmStage(S, pt => ({ xs: X.map(o => o * (pt ? 0.9 : 0.39)), zs: Z, ids: I, h: pt ? 4.2 : 3.25, b: pt ? 0.42 : 0.315 })); };

    const tym = () => {
        zahl(1, "Trénink", "Vyber tým", ven); const M = mmE("div", "as-tm"), H = mmE("div", "as-tip"), dal = () => { opr(); uloz(); mmSnd("pass", 1); hrac(); }, jdi = d => { C.t = n[md(n.indexOf(C.t) + d, n.length)]; C.p = ""; opr(); mmSnd("pass"); kresli(); }; MM.in.append(M, H);
        const kresli = () => {
            const t = db.teams[C.t], lg = mmImg(t.logo); M.textContent = ""; lg.className = "lg"; lg.onclick = dal; M.append(lg, ...sip(jdi), mmE("h2", "", C.t), mmE("h3", "", "3 nejlepší hráči")); H.textContent = dotyk() ? "Klepni na logo a vyber hráče" : pad() ? "Páka do stran: tým  ·  A: potvrdit" : "Šipky do stran: tým  ·  Enter nebo klik na logo: potvrdit";
            [...t.roster].sort((a, b) => b.ovr - a.ovr).slice(0, 3).forEach(p => { const c = mmE("div", "p"), d = mmE("div", "", asN(p)), f = mmImg(formatFileName(p.n), 1); f.className = "f"; d.append(mmE("small", "", poz(p))); c.append(f, d); if (st(p)) c.append(psIcon(st(p))); c.append(mmE("b", "", Math.round(p.ovr))); M.append(c); });
        }; kresli(); mmStage([], () => ({ xs: [] })); MM.nav = dx => { if (dx) jdi(dx); return true; }; MM.yes = () => { dal(); return true; }; MM.start = dal; MM.padCh = kresli; mmFit();
    };
    const hrac = () => {
        zahl(2, "Vyber hráče", C.t, tym); const l = mmSk(C.t).map(p => ({ t: C.t, p })), N = Math.min(5, l.length), A = mmE("div", "as-pa"), E = mmE("div", "as-k"), B = mmE("div", "as-b"), col = mmRing(C.t); let i = Math.max(0, l.findIndex(q => q.p.n === C.p)); E.style.setProperty("--c", col); E.style.setProperty("--u", kitLum(col) < 0.3 ? "color-mix(in srgb," + col + " 60%,#9cc2ff)" : col);
        const jdi = d => { i += d; C.p = l[md(i, l.length)].p.n; mmSnd("pass"); kresli(); }, dal = () => { uloz(); mmSnd("pass", 1); golman(); }; A.append(...sip(jdi)); MM.in.append(A, E, B);
        const kresli = () => {
            const p = l[md(i, l.length)].p, U = mmE("div", "um"), q = [["Rychlost", "lap"], ["Střela", "targets"], ["Nájezdy", "so"], ["Slalom", "slalom"]], mx = Math.max(...q.map(x => asUm(p, x[1]))); E.textContent = "";
            q.forEach(([x, k]) => { const v = asUm(p, k), e = mmE("div", v === mx ? "top" : ""), a = mmE("div", "n", x), b = mmE("div", "v"), d = mmE("div", "d"); b.append(mmE("b", "", v)); for (let j = 0; j < 10; j++) { const s = mmE("i"); s.style.setProperty("--f", Math.max(0, Math.min(1, (v - 50) / 5 - j)) * 100 + "%"); d.append(s); } e.append(a, b, d); U.append(e); }); E.append(kdo(p, C.t), U); B.textContent = ""; tlac(B, pad() ? "A" : "Enter", "Vybrat hráče", dal, "go"); rada(l, i, N);
        }; kresli(); MM.nav = dx => { if (dx) jdi(dx); return true; }; MM.yes = () => { dal(); return true; }; MM.start = dal; MM.padCh = kresli; mmFit();
    };
    const golman = () => {
        zahl(3, "Vyber brankáře", "Může být i z jiného týmu", hrac); const N = Math.min(5, gol.length), A = mmE("div", "as-pa"), E = mmE("div", "as-k tr-g"), B = mmE("div", "as-b"); let i = Math.max(0, gol.findIndex(g => g.t === C.gt && g.p.n === C.gp));
        const jdi = d => { i += d; const g = gol[md(i, gol.length)]; C.gt = g.t; C.gp = g.p.n; mmSnd("pass"); kresli(); }, tymy = d => { const t = gol[md(i, gol.length)].t; let j = i, z = 0; do { j += d; z++; } while (gol[md(j, gol.length)].t === t && z < 40); if (d < 0) while (gol[md(j - 1, gol.length)].t === gol[md(j, gol.length)].t && z++ < 80) j--; jdi(j - i); }, dal = gk => { C.gk = gk; uloz(); mmSnd("pass", 1); cvic(); }; A.append(...sip(jdi)); MM.in.append(A, E, B);
        const kresli = () => {
            const g = gol[md(i, gol.length)], d = mmE("div", "tr-t"), x = mmE("div"); E.style.setProperty("--c", mmRing(g.t)); E.textContent = ""; x.append(mmE("small", "", mmXN().includes(g.t) ? "Tým navíc" : db.teams[g.t].league === 2 ? "1. liga" : "Extraliga"), mmE("b", "", g.t)); d.append(mmImg(db.teams[g.t].logo), x); E.append(kdo(g.p, g.t), d); B.textContent = ""; tlac(B, "X", "Bez brankáře", () => dal(false)); tlac(B, pad() ? "A" : "Enter", "Vybrat brankáře", () => dal(true), "go"); if (!dotyk()) tlac(B, "▲ ▼", "Jiný tým", () => tymy(1)); rada(gol, i, N);
        }; kresli(); MM.nav = (dx, dy) => { if (dx) jdi(dx); else if (dy) tymy(dy); return true; }; MM.yes = () => { dal(true); return true; }; MM.start = () => dal(true); MM.swap = () => dal(false); MM.padCh = kresli; mmFit();
    };
    const cvic = () => {
        zahl(4, "Vyber cvičení", asN({ n: C.p }) + (C.gk ? " proti: " + asN({ n: C.gp }) : ", prázdná branka"), golman); const k = Object.keys(ARC_TRN), G = mmE("div", "tr-c"), H = mmE("div", "as-tip", dotyk() ? "Klepni na cvičení" : pad() ? "Páka do stran: cvičení  ·  A: začít" : "Šipky do stran: cvičení  ·  Enter: začít"); let i = Math.max(0, k.indexOf(C.m)); const go = () => { C.m = k[i]; uloz(); mmSnd("pass", 1); arcTrainGo(k[i]); };
        const b = k.map((m, j) => { const q = ARC_TRN[m], e = mmE("button"), r = arcTrainRec(m), x = mmE("div"); e.tabIndex = -1; e.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round"><path d="' + TR_IK[m] + '"/></svg>'; x.append(mmE("b", "", q.n), mmE("small", "", q.d), mmE("em", "", r ? "Rekord " + r : m === "free" ? "" : "Zatím bez rekordu")); e.append(x); e.onclick = z => { z.stopPropagation(); if (i === j || dotyk()) { i = j; go(); } else { i = j; kresli(); } }; G.append(e); return e; }), kresli = () => b.forEach((e, j) => e.classList.toggle("on", j === i)), jdi = d => { i = md(i + d, k.length); mmSnd("pass"); kresli(); }; MM.in.append(G, H); kresli();
        const S = [{ t: C.t, p: mmSk(C.t).find(p => p.n === C.p), a: "stand" }]; if (C.gk) S.push({ t: C.gt, p: gol.find(g => g.t === C.gt && g.p.n === C.gp).p, a: "stand" }); mmStage(S, pt => ({ xs: S.length > 1 ? [pt ? -0.45 : -0.2, pt ? 0.45 : 0.2] : [0], h: pt ? 4.6 : 4.1, b: pt ? 0.5 : 0.43 })); MM.nav = (dx, dy) => { if (dx || dy) jdi(dx || dy); return true; }; MM.yes = () => { go(); return true; }; MM.start = go; mmFit();
    };
    [tym, tym, hrac, golman, cvic][krok || 0]();
}

/* =====================================================================
   BALL ONES: výběr hráčů ve stejném stylu jako Hrát teď
   Nejdřív si vybereš svého hráče, po potvrzení soupeře jednoho po druhém. Tlačítka naskočí, až je vybráno všechno.
   op = kdo se právě vybírá (0 ty, 1 a 2 soupeři, 3 hotovo), ok2 = druhý hráč má potvrzeno. Na dotyku se nic nepotvrzuje.
   ===================================================================== */
function mmOnes() {
    const n = mmTeams(), old = MM.o3 || mmGet("hk_ones") || {}, C = MM.o3 = { s: [0, 1, 2].map(i => { const q = (old.s || [])[i] || {}, t = mmOk(q.t) ? q.t : i ? mmRnd(n) : mmOk(db.userTeam) ? db.userTeam : mmRnd(n); return { t, p: db.teams[t].roster.some(p => p.n === q.p && p.p !== "G") ? q.p : i ? mmRnd(mmSk(t)).n : mmSk(t)[0].n }; }), g: old.g, two: !!old.two };
    const P = h => db.teams[h.t].roster.find(p => p.n === h.p), gol = n.flatMap(t => db.teams[t].roster.filter(p => p.p === "G").map(p => ({ t, p }))).sort((a, b) => b.p.ovr - a.p.ovr), md = (a, b) => (a % b + b) % b, volni = i => { const o = C.s.filter((x, k) => k !== i).map(x => x.p); return p => !o.includes(p.n); }, uniq = i => { const h = C.s[i], v = volni(i); if (!v({ n: h.p })) h.p = (mmSk(h.t).find(v) || mmSk(h.t)[0]).n; };
    if (!C.g || !gol.some(g => g.t === C.g.t && g.p.n === C.g.p)) { const g = mmRnd(gol); C.g = { t: g.t, p: g.p.n }; } [1, 2].forEach(uniq);
    const co = !MM.pn && matchMedia("(pointer:coarse)").matches, ps = psMap(), cv = document.createElement("canvas"); let op = co ? 3 : 0, ok2 = co, ver = 0, cek = 0; const hot = () => op === 3 && (!C.two || ok2), ted = i => i === 1 && C.two ? !ok2 : op === i, sviti = i => !i || (i === 1 && C.two) || op >= i;
    mmShow("ones", mmHome); const T = mmE("div", "mm-top"), F = mmE("div", "oz-fg"), W = mmE("div", "oz-w"), bot = mmE("div", "oz-bot"); T.append(mmB("mm-back", "Zpět", mmHome), mmE("h1", "", "Ball Ones"), mmE("small", "", "1v1v1 na jednu branku. Minuta a půl, za faul je nájezd, vyhrává nejvíc gólů.")); F.append(mmE("div", "mv-fog"), mmE("div", "mv-fog b")); const D = [0, 1, 2].map(i => { const e = mmE("div", "oz"); e.onclick = () => { if (co || !sviti(i) || ted(i) || i === 1 && C.two) return; op = i; mmSnd("pass"); vse(); }; W.append(e); return e; }); MM.in.append(F, W, bot, T);

    /* pozadí: tři šikmé pruhy v barvách týmů; kdo ještě není na řadě, je zhasnutý */
    const pozadi = () => {
        const k = innerWidth < innerHeight ? innerWidth / 620 : Math.min(innerWidth / 1440, innerHeight / 810), X = Math.round(innerWidth / k), Y = Math.round(innerHeight / k), hp = Y * 0.625, c = cv.getContext("2d"); cv.width = X; cv.height = Y; ver++; c.fillStyle = "#020305"; c.fillRect(0, 0, X, Y);
        C.s.forEach((h, i) => {
            const z = sviti(i), b = mmRing(h.t), w = X / 3, a = w * i, sk = 44, gp = 9, cesta = () => { c.beginPath(); c.moveTo(a + sk + gp, 0); c.lineTo(a + w + sk - gp, 0); c.lineTo(a + w - sk - gp, hp); c.lineTo(a - sk + gp, hp); c.closePath(); }, t = db.teams[h.t];
            c.save(); cesta(); c.clip(); c.fillStyle = z ? b : "#15171c"; c.fillRect(a - sk, 0, w + sk * 2, hp); const g = c.createLinearGradient(0, 0, 0, hp); g.addColorStop(0, "rgba(0,0,0,.78)"); g.addColorStop(0.5, "rgba(0,0,0,.45)"); g.addColorStop(0.94, "rgba(0,0,0,.1)"); g.addColorStop(1, "rgba(255,255,255,.12)"); c.fillStyle = g; c.fillRect(a - sk, 0, w + sk * 2, hp);
            if (z) { c.font = '150px "Bebas Neue",Oswald,sans-serif'; c.textAlign = "left"; c.lineWidth = 2; c.strokeStyle = "rgba(255,255,255,.2)"; for (let q = 0; q < 4; q++) c.strokeText(t.abbr || "", a + 52 - q * 22, 130 + q * 140); const im = asImg(t.logo || ""); if (im.ok) { const v = 250 / Math.max(im.c.width, im.c.height); c.globalAlpha = 0.4; c.drawImage(im.c, a + w * 0.72 - im.c.width * v / 2, hp * 0.46 - im.c.height * v / 2, im.c.width * v, im.c.height * v); c.globalAlpha = 1; } else if (t.logo && !cek) cek = setTimeout(() => { cek = 0; if (W.isConnected) mmFit(); }, 200); }
            c.restore(); c.save(); c.lineWidth = z ? 4 : 2; c.strokeStyle = z ? "rgba(255,255,255,.75)" : "rgba(255,255,255,.14)"; c.shadowColor = b; c.shadowBlur = z ? 18 : 0; c.beginPath(); c.moveTo(a + sk + gp, 0); c.lineTo(a - sk + gp, hp); c.moveTo(a + w + sk - gp, 0); c.lineTo(a + w - sk - gp, hp); c.stroke(); c.restore();
            if (z) { c.save(); c.translate(a + w / 2 - sk, hp); c.scale(1, 0.5); const r = c.createRadialGradient(0, 0, 0, 0, 0, w * 0.72); r.addColorStop(0, b + "99"); r.addColorStop(1, b + "00"); c.globalAlpha = 0.7; c.fillStyle = r; c.fillRect(-w, 0, w * 2, w); c.restore(); }
        }); return cv;
    };
    const scena = () => mmStage(C.s.map(h => ({ t: h.t, p: P(h), a: "stand" })), pt => ({ xs: [-0.69, -0.02, 0.645], h: 3.7, b: 0.41, ids: C.s.map((h, i) => sviti(i) ? h.p : ""), bg: pozadi(), bk: ver }));

    /* sloupec jednoho hráče */
    const sip = (c, l, r, fn) => { const e = mmE("div", "oz-ar " + c); [[l, -1], [r, 1]].forEach(([x, d]) => { const b = mmE("button", "", x); b.tabIndex = -1; b.onclick = q => { q.stopPropagation(); fn(d); }; e.append(b); }); return e; };
    const hrac = (i, d) => { const h = C.s[i], l = mmSk(h.t).filter(volni(i)); h.p = l[md(l.findIndex(p => p.n === h.p) + d, l.length)].n; mmSnd("pass"); box(i); scena(); mmFit(); }, tym = (i, d) => { const h = C.s[i]; h.t = n[md(n.indexOf(h.t) + d, n.length)]; h.p = mmSk(h.t)[0].n; uniq(i); mmSnd("pass"); box(i); scena(); mmFit(); }, nah = i => { const h = C.s[i]; h.t = mmRnd(n); h.p = mmRnd(mmSk(h.t)).n; uniq(i); };
    const box = i => {
        const h = C.s[i], p = P(h), t = db.teams[h.t], e = D[i], v = ps.get(p) || ps.get(p.n), clv = i === 1 && C.two, col = mmRing(h.t), a = ted(i); e.className = "oz" + (a || co ? " on" : "") + (sviti(i) ? "" : " off") + (sviti(i) && !a ? " ok" : ""); e.style.setProperty("--c", col); e.textContent = "";
        const kdo = mmE(i === 1 ? "button" : "div", "oz-kdo" + (i ? clv ? " p2" : " ai" : " p1"), i ? clv ? "2. hráč" : "Počítač" : "1. hráč"), ph = mmImg(formatFileName(p.n), 1), in_ = mmE("div", "oz-in"), nm = mmE("div", "oz-nm"), j = mmE("b", "", p.n.replace(/ ČR$/, "")), tm = mmE("div", "oz-tm"), st = mmE("div", "oz-st"); if (i === 1) { kdo.tabIndex = -1; kdo.title = "Přepnout počítač a 2. hráče"; kdo.onclick = q => { q.stopPropagation(); dva(); }; } if (!co && sviti(i) && !a) kdo.append(" ✓"); ph.className = "mm-ph oz-ph";
        j.style.setProperty("--f", Math.max(34, Math.min(62, 820 / p.n.length)) + "px"); nm.append(j, sip("h", "◄", "►", d => hrac(i, d))); const tx = mmE("div"); tx.append(mmE("small", "", t.league === 2 ? "1. liga" : "Extraliga"), h.t); tm.append(mmImg(t.logo), tx, sip("v", "▲", "▼", d => tym(i, d)));
        st.append(mmE("b", "", Math.round(p.ovr)), mmE("span", "", p.p === "D" ? "Obránce" : "Útočník")); if (v) { const z = mmE("span"); z.append(psIcon(v), PS[v.k][0]); st.append(z); } in_.append(tm, nm, st); e.append(kdo, ph, in_); if (!sviti(i)) { in_.textContent = ""; in_.append(mmE("div", "oz-ce", i === 2 && !C.two ? "2. soupeř" : C.two ? "Soupeř" : "1. soupeř")); }
    };

    /* spodní lišta: při výběru jen nápověda, po potvrzení všeho tlačítka */
    const dva = () => { C.two = !C.two; ok2 = co; if (op === 1 && C.two) op = 2; mmSnd("pass"); vse(); }, go = () => { if (!hot()) { if (op === 3) mmNote("2. hráč ještě nepotvrdil svého hráče"); return; } mmPut("hk_ones", C); mmOnesGo({ mode: "ones", s: C.s.map(h => ({ ...h })), g: { ...C.g }, two: C.two }); };
    const dal = () => { op = op === 0 && C.two ? 2 : op + 1; mmSnd("pass", 1); vse(); }, zpet = () => { op = op === 2 && C.two ? 0 : op - 1; mmSnd("pass"); vse(); }, nahodne = () => { if (op === 1 || op === 2) nah(op); else { if (op === 0) nah(0); else { if (!C.two) nah(1); nah(2); } } mmSnd("pass"); vse(); };
    // řádek se odemkne tlačítkem A, teprve pak šipky do stran mění hodnotu; dalším A se potvrdí a jede se dál
    let edr = null; const zamek = r => { const f = r._adj; r._zmen = f; delete r._adj; r.querySelectorAll(".v button").forEach((b, i) => { b.onclick = () => { mmFoc(r, 1); f(i ? 1 : -1); }; }); return r; }, uprav = r => { if (edr) edr.classList.remove("ed"); edr = r; if (r) r.classList.add("ed"); const t = bot.querySelector(".oz-nap"); if (t) t.textContent = r ? "◄ ► změnit  ·  " + (MM.pn ? "A" : "Enter") + " potvrdit" : ""; };
    const lista = () => {
        edr = null; bot.textContent = ""; const g = MM.pn > 0, w = C.two && !g, kl = (k, x, fn, c) => { const b = mmE("button", "oz-k" + (c || "")); b.tabIndex = -1; b.append(mmE("kbd", "", k), x); b.onclick = fn; bot.append(b); }; bot.classList.toggle("hot", op === 3);
        if (op < 3) { const i = op; bot.append(mmE("div", "oz-tip", i ? "Vyber " + (i === 2 && !C.two ? "druhého" : i === 2 ? "soupeře" : "prvního") + (i === 2 && C.two ? "" : " soupeře") : "Vyber svého hráče")); kl(w ? "A D" : "◄ ►", "Hráč", () => hrac(i, 1)); kl(w ? "W S" : "▲ ▼", "Tým", () => tym(i, 1)); kl("X", "Náhodně", nahodne); kl(g ? "B" : "Esc", "Zpět", () => op ? zpet() : mmHome()); kl(g ? "A" : w ? "Mezera" : "Enter", "Potvrdit", dal, " a"); }
        else {
            const gi = () => gol.findIndex(x => x.t === C.g.t && x.p.n === C.g.p), gr = mmRow("Brankář", () => C.g.p + " · " + Math.round(gol[gi()].p.ovr), d => { const x = gol[md(gi() + d, gol.length)]; C.g = { t: x.t, p: x.p.n }; gr.title = x.t; }), G = mmB("mm-go", hot() ? "Hrát" : "Čeká se", go); G.classList.toggle("ceka", !hot());
            bot.append(zamek(gr), zamek(mmRow("Obtížnost", () => ["lehká", "normální", "těžká"][mmDiff()], d => { db.arcDiff = (mmDiff() + d + 3) % 3; save(); })), mmB("mm-b", "Náhodní soupeři", nahodne), G, mmE("div", "oz-nap")); mmFoc(G);
        }
        if (C.two && !ok2 && !co) bot.append(mmE("div", "oz-tip p2", g && MM.pn > 1 ? "2. hráč: páka a A" : "2. hráč: šipky a Enter")); else if (!C.two && MM.pn > 1 && op < 3) bot.append(mmE("div", "oz-tip p2", "Druhý ovladač: A se připojí"));
    };
    const vse = () => { mmFoc(null); [0, 1, 2].forEach(box); lista(); scena(); mmFit(); if (innerWidth < innerHeight) MM.cv.style.opacity = 0; };
    MM.onFoc = e => { if (edr && e !== edr) uprav(null); }; MM.nav = (dx, dy) => { if (op === 3) { if (!edr) return false; if (dx) edr._zmen(dx); return true; } if (dx) hrac(op, dx); else tym(op, dy); return true; }; MM.yes = () => { if (op === 3) { const f = MM.foc; if (!f || !f.isConnected || !f._zmen) return false; uprav(edr ? null : f); mmSnd("pass", 1); return true; } dal(); return true; }; MM.no = () => { if (edr) { uprav(null); mmSnd("pass"); return true; } if (co || !op) return false; zpet(); return true; }; MM.start = () => op < 3 ? dal() : go(); MM.swap = nahodne; MM.padCh = () => lista();
    const p2 = (d, b) => { if (!C.two) { if (b.a) dva(); return; } if (ok2) { if (b.b) { ok2 = false; mmSnd("pass"); vse(); } else if (b.s || b.a && hot()) go(); return; } if (d === "l" || d === "r") hrac(1, d === "l" ? -1 : 1); else if (d) tym(1, d === "u" ? -1 : 1); if (b.x) { nah(1); vse(); } if (b.a || b.s) { ok2 = true; mmSnd("pass", 1); vse(); } else if (b.b) dva(); }; MM.p2 = p2;
    MM.k2 = (c, rep) => { if (!C.two || ok2 || (MM.pn || 0) > 1) return false; const d = { ArrowLeft: "l", ArrowRight: "r", ArrowUp: "u", ArrowDown: "d" }[c]; if (d) p2(d, {}); else if (c === "Enter" || c === "NumpadEnter") { if (!rep) p2("", { a: 1 }); } else return false; return true; };
    vse();
}