/* =====================================================================
   CHOVÁNÍ HRÁČŮ V ZÁPASE
   Nahrazuje původní arcAI. Počítač tu řídí soupeře i tvoje spoluhráče.
   Každý tým hraje podle svého stylu (PLAYBOOKS), posuvníku útok / obrana a stylu střelby.
   Když tenhle soubor chybí, hraje se postaru.

   f     = kolik hráčů napadá v pásmu soupeře      n    = kolik jich napadá ve středu hřiště
   linka = o kolik výš (+) nebo níž (-) tým brání   predek = jak daleko před míčkem běží útočníci
   dalka = o kolik dál od branky se střílí          modra = kam až smí obránci v útoku (0 = vlastní branka, 1 = soupeřova)
   clona = kolik útočníků stojí před brankářem
   ===================================================================== */
const AI_STYL = {
    balanced:  { f: 1, n: 1, linka: 0,     predek: 0.20, dalka: 0,   modra: 0.66, clona: 1 },
    forecheck: { f: 2, n: 1, linka: 0.04,  predek: 0.20, dalka: 10,  modra: 0.69, clona: 1 },
    trap:      { f: 0, n: 2, linka: -0.08, predek: 0.28, dalka: 20,  modra: 0.58, clona: 1 },
    counter:   { f: 1, n: 1, linka: -0.05, predek: 0.36, dalka: 0,   modra: 0.54, clona: 1 },
    cycle:     { f: 1, n: 1, linka: 0,     predek: 0.13, dalka: -30, modra: 0.68, clona: 0 },
    shooters:  { f: 1, n: 1, linka: 0,     predek: 0.18, dalka: 95,  modra: 0.73, clona: 2 }
};
const aiMez = (x, a, b) => x < a ? a : x > b ? b : x, aiVzd = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
// styl týmu; b = posuvník taktiky: -1 samý útok, 1 samá obrana
function aiStil(T) {
    if (T.aiS) return T.aiS; let k = "balanced", t = null; try { k = teamPlaybookKey(T.name); t = getTac(T.name); } catch (e) { }
    return T.aiS = Object.assign({ k, b: t ? aiMez(((t.balance === undefined ? 50 : t.balance) + (t.adapt || 0) - 50) / 50, -1, 1) : 0, strel: t && t.shoot || "normal" }, AI_STYL[k] || AI_STYL.balanced);
}
// jak chytrý je tým: soupeř podle obtížnosti, spoluhráči vždycky naplno
function aiUm(T) { const A = arc; return T.ti === 1 && !A.headless && !A.human2 && A.human ? [0.4, 0.8, 1][A.diff === undefined ? 1 : A.diff] : 1; }
// čí je míček: kdo ho má, komu letí, jinak kdo ho měl naposledy
function aiCi() { const A = arc, P = A.puck; if (P.owner) { if (A.aiTi !== P.owner.ti) { A.aiTi = P.owner.ti; A.aiZisk = A.time; } return A.aiTi; } if (P.passTo && A.time - (P.passT || -9) < 1.6) return P.passTo.ti; return A.aiTi === undefined ? -1 : A.aiTi; }
// za jak dlouho hráč doběhne k volnému míčku a kde ho potká
function aiDobeh(s, P) { const L = -Math.log(ARC_K), vm = 165 * (0.8 + s.ovr / 250) * 1.08; for (let t = 0; t <= 2.4; t += 0.12) { const f = (1 - Math.pow(ARC_K, t)) / L, x = aiMez(P.x + P.vx * f, ARC.X0 + 12, ARC.X1 - 12), y = aiMez(P.y + P.vy * f, ARC.Y0 + 12, ARC.Y1 - 12); if (Math.hypot(x - s.x, y - s.y) <= vm * t + 14) return { t, x, y }; } return { t: 2.4 + aiVzd(s, P) / vm, x: P.x, y: P.y }; }
// nejlepší volné místo v okolí bodu: daleko od soupeřů a s otevřenou dráhou od míčku
function aiVolno(T, s, x, y, r) {
    const A = arc, P = A.puck, opp = A.T[1 - T.ti].sk; let bx = x, by = y, bs = -1e9;
    for (let i = 0; i < 9; i++) {
        const a = i * Math.PI / 4, q = i === 8 ? 0 : r, cx = aiMez(x + Math.cos(a) * q, ARC.X0 + 28, ARC.X1 - 28), cy = aiMez(y + Math.sin(a) * q, ARC.Y0 + 28, ARC.Y1 - 28); let near = 999, dr = 999;
        opp.forEach(o => { near = Math.min(near, Math.hypot(o.x - cx, o.y - cy)); dr = Math.min(dr, arcSegDist(o.x, o.y, P.x, P.y, cx, cy)); });
        const sc = Math.min(near, 95) / 95 + Math.min(dr, 45) / 45 * 0.8 - (q ? 0.3 : 0) - Math.hypot(cx - s.x, cy - s.y) / 900 + (s.aiX !== undefined && Math.hypot(cx - s.aiX, cy - s.aiY) < r * 0.8 ? 0.16 : 0);
        if (sc > bs) { bs = sc; bx = cx; by = cy; }
    }
    s.aiX = bx; s.aiY = by; return { x: bx, y: by };
}

/* ---------- plán týmu: kdo co dělá ----------
   Přepočítá se několikrát za vteřinu a hned, když míček změní majitele. Úkoly:
   napad = jde po hráči s míčkem, hlidej = hlídá soupeře od branky, misto = běží na místo, micek = jde pro volný míček */
function aiPlan(T) {
    const A = arc, P = A.puck, pl0 = T.aiP; if (pl0 && pl0.t > A.time && pl0.t - A.time < 1 && pl0.o === P.owner && pl0.pt === P.passTo && pl0.n === T.sk.length) return pl0;
    const um = aiUm(T), S = aiStil(T), O = A.T[1 - T.ti], pl = { t: A.time + (um >= 1 ? 0.1 : um > 0.6 ? 0.15 : 0.32), o: P.owner, pt: P.passTo, n: T.sk.length, m: new Map() }, old = q => pl0 && pl0.m.get(q) || {}; T.aiP = pl;
    const L = T.sk.filter(q => !arcIsHum(q) && q !== P.owner && (P.owner || q !== P.passTo)), hu = T.sk.find(q => arcIsHum(q)), ci = aiCi(), U = x => (x - T.gx) * T.dir / ARC.SPAN, X = u => T.gx + T.dir * u * ARC.SPAN, adj = T.adj || 0, b = aiMez(S.b - adj * 0.8, -1, 1), set = (q, v) => { pl.m.set(q, v); const i = L.indexOf(q); if (i >= 0) L.splice(i, 1); };
    const nej = (l, f) => { let w = null, bd = 1e9; l.forEach(q => { const d = f(q); if (d < bd) { bd = d; w = q; } }); return w; };

    // volný míček: nejrychlejší jde pro něj, u odraženého míčku před brankou dva
    if (!P.owner && !(P.passTo && P.passTo.ti === T.ti && A.time - (P.passT || -9) < 1.6)) {
        const let_ = P.shotBy && A.time - P.shotT < 0.5 && P.gflag === -1, d = new Map(L.map(q => [q, aiDobeh(q, P)])), kol = A.time - (P.rebT || -9) < 1.6 ? 2 : 1;
        if (!let_) for (let i = 0; i < kol && L.length; i++) { const q = nej(L, z => d.get(z).t - (old(z).r === "micek" ? 0.12 : 0)); set(q, { r: "micek", x: d.get(q).x, y: d.get(q).y }); }
    }
    if (ci === T.ti) { aiUtok(T, S, L, set, nej, old, U, X, b); return pl; }

    // ---------- obrana ----------
    const M = P.owner || P.passTo && P.passTo.ti !== T.ti && P.passTo || null, gk = M && M.goalie, R = M || P, pu = U(R.x), gx = T.gx, gy = ARC.CY, hl = (m, od) => { const dx = gx + T.dir * 10 - m.x, dy = gy - m.y, l = Math.hypot(dx, dy) || 1, px = R.x - m.x, py = R.y - m.y, pl_ = Math.hypot(px, py) || 1; return { x: m.x + m.vx * 0.2 + dx / l * Math.min(od, l * 0.6) + px / pl_ * od * 0.45, y: m.y + m.vy * 0.2 + dy / l * Math.min(od, l * 0.6) + py / pl_ * od * 0.45 }; };
    let kol = pu > 0.62 ? S.f : pu > 0.37 ? S.n : 1; if (pu > 0.37 && (b < -0.5 || adj > 0.5)) kol++; if (pu > 0.62 && b > 0.5) kol--; if (T.sk.length < O.sk.length) kol = Math.min(kol, pu > 0.5 ? 0 : 1);
    if (S.k === "forecheck" && pu < 0.3 && Math.abs(R.y - gy) > 190) kol = 2; if (hu && M && aiVzd(hu, M) < 90) kol--; kol = M && !gk ? aiMez(kol, pu < 0.5 ? 1 : 0, Math.max(1, L.length - 1)) : 0;
    const bod = M && !gk ? { x: M.x + M.vx * 0.3, y: M.y + M.vy * 0.3 } : R;
    for (let i = 0; i < kol && L.length; i++) set(nej(L, q => aiVzd(q, bod) + (q.role === "D" && pu > 0.5 ? 150 : 0) + ((q.x - R.x) * T.dir > 12 ? 55 : 0) - (old(q).r === "napad" ? 35 : 0)), { r: "napad", i });

    // obranná past: ve středu stojí řada přes celé hřiště a čeká, nikdo nevyráží
    if (S.k === "trap" && pu > 0.6) {
        const F = L.filter(q => q.role !== "D"), D = L.filter(q => q.role === "D"), rada = (l, u, r) => { l.sort((x, y) => x.y - y.y).forEach((q, i) => set(q, { r: "misto", x: X(u), y: aiMez(gy + (R.y - gy) * 0.45 + (i - (l.length - 1) / 2) * r, ARC.Y0 + 60, ARC.Y1 - 60) })); };
        rada(F, 0.46 - b * 0.04, 165); rada(D, 0.27, 210); return pl;
    }
    // hlídání hráčů: nejdřív ten, kdo je nejblíž brance
    const lim = (pu < 0.45 ? 0.64 : S.f > 1 ? 0.92 : 0.6) + S.linka - b * 0.06, kryt = um > 0.6 ? 1 : 1.7;
    O.sk.filter(m => m !== M && U(m.x) < lim).sort((a, c) => U(a.x) + Math.abs(a.y - gy) / 2600 - U(c.x) - Math.abs(c.y - gy) / 2600).forEach(m => {
        if (!L.length || hu && aiVzd(hu, m) < 45) return; const g = Math.hypot(m.x - gx, m.y - gy); if (um > 0.6 && pu < 0.42 && L.length < 2 && g > 300) return; const od = (g < 210 ? 22 : g < 380 ? 38 : S.f > 1 ? 44 : 62) * kryt, c = hl(m, od);
        set(nej(L, q => Math.hypot(q.x - c.x, q.y - c.y) + (q.role !== "D" && g < 260 ? 45 : 0) + (q.role === "D" && g > 520 ? 90 : 0) - (old(q).kdo === m ? 60 : 0)), { r: "hlidej", kdo: m, od });
    });
    // kdo nikoho nehlídá, drží místo mezi míčkem a brankou: první před brankářem, ostatní výš
    L.sort((x, y) => (x.role === "D" ? 0 : 1) - (y.role === "D" ? 0 : 1) || U(x.x) - U(y.x)).slice().forEach((q, i) => {
        if (pu < 0.4 && !i) { const dx = R.x - gx, dy = R.y - gy, l = Math.hypot(dx, dy) || 1; set(q, { r: "misto", x: gx + dx / l * Math.min(70, l * 0.5) + T.dir * 12, y: gy + dy / l * Math.min(70, l * 0.5) }); return; }
        const u = aiMez(pu - 0.16 - (q.role === "D" ? 0.1 : 0) + S.linka, 0.13, q.role === "D" ? 0.5 + S.linka : 0.74); set(q, { r: "misto", x: X(u), y: gy + (R.y - gy) * 0.35 + (i % 2 ? 1 : -1) * (q.idx % 2 ? 1 : 1.25) * 95 });
    });
    return pl;
}
// ---------- útok: kam si nabíhají hráči bez míčku ----------
function aiUtok(T, S, L, set, nej, old, U, X, b) {
    const A = arc, P = A.puck, O = A.T[1 - T.ti], M = P.owner || P.passTo || P, gol = M.goalie, pu = U(M.x), gy = ARC.CY, ss = P.y >= gy ? 1 : -1, od = d => O.gx - T.dir * d, zisk = A.time - (A.aiZisk === undefined ? -9 : A.aiZisk), F = L.filter(q => q.role !== "D"), D = L.filter(q => q.role === "D"), dej = (l, ms) => ms.forEach(c => { const zb = l.filter(q => L.includes(q)); if (!zb.length) return; const q = nej(zb, z => Math.hypot(z.x - c.x, z.y - c.y) - (old(z).id === c.id ? 90 : 0)), v = c.r ? aiVolno(T, q, c.x, c.y, c.r) : c; set(q, { r: "misto", id: c.id, x: v.x, y: v.y, celem: c.celem }); });
    const modra = aiMez(S.modra - b * 0.1, 0.4, 0.78), dm = M.role === "D" && !gol;
    if (gol) {      // rozehrávka od brankáře: obránci se nabídnou po stranách, útočníci výš podle stylu
        dej(D, [{ id: "r1", x: X(0.13), y: gy - 190, r: 34 }, { id: "r2", x: X(0.13), y: gy + 190, r: 34 }]); dej(F, [{ id: "r3", x: X(0.24 + S.predek * 0.5), y: gy - 60, r: 60 }, { id: "r4", x: X(0.3 + S.predek), y: gy + 235, r: 60 }, { id: "r5", x: X(0.3 + S.predek), y: gy - 235, r: 60 }]); dej(L.slice(), [{ id: "r6", x: X(0.4), y: gy, r: 60 }]); return;
    }
    if (pu > 0.6) {      // v pásmu soupeře
        const kolo = Math.floor(A.time / 2.6) % 2 ? 1 : -1;
        dej(F, S.k === "cycle" ? [{ id: "c1", x: od(120), y: gy - ss * 78, r: 34 }, { id: "c2", x: od(kolo > 0 ? 62 : 190), y: gy + ss * (kolo > 0 ? 190 : 120), r: 34 }, { id: "c3", x: od(56), y: gy - ss * 14, celem: 1 }]
            : S.k === "shooters" ? [{ id: "s1", x: od(50), y: gy - ss * 10, celem: 1 }, { id: "s2", x: od(74), y: gy + ss * 34, celem: 1 }, { id: "s3", x: od(200), y: gy - ss * 130, r: 40 }]
            : S.k === "trap" ? [{ id: "t1", x: od(58), y: gy - ss * 14, celem: 1 }, { id: "t2", x: od(300), y: gy - ss * 60, r: 50 }, { id: "t3", x: od(150), y: gy - ss * 95, r: 40 }]
            : [{ id: "n1", x: od(54), y: gy - ss * 12, celem: 1 }, { id: "n2", x: od(148), y: gy - ss * 92, r: 42 }, { id: "n3", x: od(115), y: gy + ss * 180, r: 40 }]);
        dej(D, dm ? [{ id: "d1", x: X(modra - 0.1), y: gy - ss * 70, r: 40 }] : [{ id: "d1", x: X(modra), y: gy + ss * 120, r: 40 }, { id: "d2", x: X(modra - (b > 0.3 || S.k === "counter" || S.k === "trap" ? 0.14 : 0.03)), y: gy - ss * 120, r: 40 }]);
        dej(L.slice(), [{ id: "x1", x: od(230), y: gy, r: 60 }]); return;
    }
    // přechod do útoku: křídla běží před míčkem, rychlé kontry nejdál
    const p = S.predek + (S.k === "counter" && zisk < 4 ? 0.14 : 0) - b * 0.05, u = aiMez(pu + p, 0.22, 0.9);
    dej(F, [{ id: "k1", x: X(u), y: gy - ss * 205, r: 55 }, { id: "k2", x: X(aiMez(u - 0.05, 0.2, 0.86)), y: gy + ss * (Math.abs(P.y - gy) > 130 ? 20 : 225), r: 55 }, { id: "k3", x: X(aiMez(pu + p * 0.35, 0.18, 0.8)), y: gy - ss * 40, r: 60 }]);
    dej(D, dm ? [{ id: "z1", x: X(aiMez(pu - 0.06, 0.12, modra - 0.08)), y: gy - ss * 120, r: 40 }] : [{ id: "z1", x: X(aiMez(pu - 0.12, 0.12, modra - 0.05)), y: gy - ss * 105, r: 36 }, { id: "z2", x: X(aiMez(pu + (b < -0.3 ? 0.06 : -0.03), 0.14, modra)), y: gy + ss * 190, r: 40 }]);
    dej(L.slice(), [{ id: "x2", x: X(aiMez(pu + 0.1, 0.2, 0.8)), y: gy + ss * 60, r: 60 }]);
}

/* ---------- hráč s míčkem ---------- */
// jak nebezpečné je místo (0 až 1)
function aiHrozba(T, x, y) { const O = arc.T[1 - T.ti], dx = Math.abs(O.gx - x), dy = Math.abs(y - ARC.CY), g = Math.hypot(dx, dy); return Math.max(0, 1 - g / 520) * (1 - 0.4 * Math.min(1, dy / (dx + 20) / 1.6)) + aiMez((x - T.gx) * T.dir / ARC.SPAN, 0, 1) * 0.4; }
function aiNahravka(s, T) {      // nejlepší přihrávka: volný spoluhráč, čistá dráha, lepší místo
    const A = arc, O = A.T[1 - T.ti], um = aiUm(T), ja = aiHrozba(T, s.x, s.y), dir = psV(s, "playmaker") || psV(s, "passer"); let nej = null, bs = -9;
    T.sk.forEach(m => {
        if (m === s || m.stun > 0) return; const x = aiMez(m.x + m.vx * 0.35, ARC.X0 + 14, ARC.X1 - 14), y = aiMez(m.y + m.vy * 0.35, ARC.Y0 + 14, ARC.Y1 - 14), d = Math.hypot(x - s.x, y - s.y); if (d < 45 || d > 660) return; let dr = 200, near = 200;
        O.sk.forEach(o => { const l = arcSegDist(o.x + o.vx * 0.15, o.y + o.vy * 0.15, s.x, s.y, x, y); dr = Math.min(dr, l - Math.min(16, Math.hypot(o.x - s.x, o.y - s.y) * 0.04)); near = Math.min(near, Math.hypot(o.x - x, o.y - y)); }); if (dr < (um > 0.6 ? 20 : 13) - 6 * dir) return;
        let sc = aiHrozba(T, x, y) - ja + Math.min(near, 90) / 90 * 0.32 + Math.min(dr, 70) / 70 * 0.22 - d / 2300; if ((x - T.gx) * T.dir / ARC.SPAN < 0.25 && near < 85) sc -= 0.5; if (sc > bs) { bs = sc; nej = m; }
    }); return nej ? { m: nej, sc: bs } : null;
}
function aiMicek(s, T, dt) {
    const A = arc, P = A.puck, O = A.T[1 - T.ti], S = aiStil(T), um = aiUm(T), adj = Math.max(0, T.adj || 0), rl = s.rl || { shoot: 1, pass: 1 }, pb = T.pbk || { shoot: 1, pass: 1 }, sK = rl.shoot * pb.shoot * (1 + 0.5 * adj), pK = rl.pass * pb.pass * (1 - 0.3 * adj), R = Math.random; s.hold += dt;
    const dx = O.gx - s.x, dy = ARC.CY - s.y, gd = Math.hypot(dx, dy), uhel = Math.abs(dy) / (Math.abs(dx) + 1), celem = dx * T.dir > 8, lvl = Math.max(0, (s.ovr - 50) / 50), reb = A.time - (P.rebT || -9) < 1.8, h = A.hist, pr = h[h.length - 2], zPrihr = pr && pr.s !== s && pr.s.ti === s.ti && A.time - (P.rt === undefined ? -9 : P.rt) < 0.7, pu = (s.x - T.gx) * T.dir / ARC.SPAN; let nd = 999, blok = false;
    O.sk.forEach(o => { const d = aiVzd(o, s); nd = Math.min(nd, d); if (d < Math.min(gd, 190) && arcSegDist(o.x, o.y, s.x, s.y, O.gx, ARC.CY) < 13) blok = true; });
    // střela
    const dal = (320 + lvl * 70 + S.dalka + 45 * psV(s, "sniper") + 85 * psV(s, "bluelnr")) * (T.ti === 1 ? A.rangeK : 1), prazd = O.pulled && gd < 900;
    if (celem && (gd < dal || prazd)) {
        let r = prazd ? 6 : (reb ? 11 : 2.4 + Math.max(0, dal - gd) / 70) * sK; if (!prazd) { r *= uhel > 1.7 ? 0.25 : uhel > 1.05 ? 0.6 : 1; if (S.strel === "volume") r *= 1.5; else if (S.strel === "creativity") r *= gd > 230 ? 0.25 : 0.9; if (S.k === "cycle") r *= gd > 230 && !reb ? 0.8 : 2.2; else if (S.k === "trap") r *= 1.5; if (zPrihr && gd < 285 && uhel < 1.6 && !blok) r = Math.max(r, 16 * um); else if (!reb && gd > 215 && nd > 58 && S.k !== "shooters" && S.strel !== "volume") r *= 1 - 0.55 * um; }      // po přihrávce střílí z první, volný hráč si dojede blíž
        if (blok) r *= 1 - 0.7 * um;
        if (s.hold > (reb ? 0.08 : zPrihr ? 0.1 : 0.32) && R() < dt * r) {
            if (R() < 0.3) { A.hiQ = A.hiQ || [false, false]; A.hiQ[T.ti] = true; } const g = O.g, gy = g.y - ARC.CY + (g.fool > 0 ? (g.biteDir || 1) * 30 : 0), mir = R() < (0.2 + 0.4 * lvl) * um;      // lepší hráč míří tam, kde brankář není
            arcShootAt(s, T, 0.65 + 0.25 * um + R() * (0.35 - 0.25 * um), mir ? (Math.abs(gy) < 2 ? (R() < 0.5 ? -1 : 1) : gy > 0 ? -1 : 1) * ARC.GH * (0.3 + R() * 0.45) : (R() * 2 - 1) * ARC.GH * 0.9); return { x: 0, y: 0, s: 0.3 };
        }
    }
    // přihrávka
    s.aiN = (s.aiN || 0) - dt; if (s.hold > 0.2 && s.aiN <= 0) {
        s.aiN = 0.1; const q = aiNahravka(s, T); if (q) {
            const zisk = A.time - (A.aiZisk === undefined ? -9 : A.aiZisk), vpred = (q.m.x - s.x) * T.dir > 60; let r = 0; if (nd < 64 && q.sc > -0.2) r = 2.6; if (q.sc > 0.24) r = Math.max(r, (pu > 0.6 ? 4 : 2.2) * um); if (S.k === "counter" && zisk < 3.5 && vpred && q.sc > 0.05) r = Math.max(r, 2.6); if (S.k === "cycle" && pu > 0.58 && q.sc > -0.05) r = Math.max(r, 0.6); if (s.role === "D" && pu < 0.45 && vpred && q.sc > 0.1) r = Math.max(r, 1.5); if (s.hold > 2.6 && q.sc > 0) r = Math.max(r, 1.2);
            if (r && R() < 0.1 * r * pK) { arcPassTo(s, q.m, T, window.arcXPassPw ? arcXPassPw(s, q.m) : 0); return { x: 0, y: 0, s: 0.3 }; }
        }
    }
    // kam s míčkem: cyklení krouží kolem branky, ostatní jdou do zakončení; směr vybírá tak, aby se vyhnul obráncům
    let tx = O.gx - T.dir * 70, ty = ARC.CY; if (S.k === "cycle" && gd < 430 && s.hold < 0.9 && !reb) { if (!s.aiK || s.hold < dt * 2) s.aiK = s.y >= ARC.CY ? 1 : -1; tx = O.gx - T.dir * 105; ty = ARC.CY + s.aiK * 205; if (Math.hypot(tx - s.x, ty - s.y) < 45) s.aiK = -s.aiK; }
    else if (pu > 0.35 && gd > 330) { let l = 0, r = 0; O.sk.forEach(o => { if ((o.x - s.x) * T.dir > 10) { if (o.y < ARC.CY) l++; else r++; } }); ty = ARC.CY + (l > r ? 1 : l < r ? -1 : s.y >= ARC.CY ? 1 : -1) * 125; tx = O.gx - T.dir * 190; }
    const a0 = Math.atan2(ty - s.y, tx - s.x), tv = Math.atan2(s.vy, s.vx), jde = Math.hypot(s.vx, s.vy) > 40; let ba = a0, bc = 1e9;
    for (let i = -5; i <= 5; i++) {
        const a = a0 + i * 0.3, cx = Math.cos(a), cy = Math.sin(a); let c = Math.abs(i) * 0.16;
        O.sk.forEach(o => { const ox = o.x + o.vx * 0.22 - s.x, oy = o.y + o.vy * 0.22 - s.y, f = ox * cx + oy * cy; if (f < -8 || f > 150) return; const l = Math.abs(ox * cy - oy * cx); if (l < 42) c += (1 - l / 42) * (1 - f / 165) * 2 * (o.fool > 0 || o.stun > 0 ? 0.25 : 1) * (0.5 + 0.5 * um); });
        const ex = s.x + cx * 62, ey = s.y + cy * 62; if (ex < ARC.X0 + 14 || ex > ARC.X1 - 14 || ey < ARC.Y0 + 14 || ey > ARC.Y1 - 14) c += 1.1; if (jde) c += Math.abs(Math.atan2(Math.sin(a - tv), Math.cos(a - tv))) * 0.12; if (c < bc) { bc = c; ba = a; }
    } return { x: Math.cos(ba), y: Math.sin(ba), s: 1 };
}

/* ---------- rozhodnutí hráče, volá se každý snímek ---------- */
{
    const puvodni = window.arcAI;
    window.arcAI = function (s, T, dt) {
        const A = arc, P = A.puck; if (A.train || A.state !== "play") return puvodni(s, T, dt); aiCi(); if (P.owner === s) return aiMicek(s, T, dt); if (!P.owner && P.passTo === s) return puvodni(s, T, dt);
        const q = aiPlan(T).m.get(s); if (!q) return puvodni(s, T, dt); const M = P.owner && P.owner.ti !== T.ti ? P.owner : null;
        if (M && !M.goalie) {      // hit, když je hráč s míčkem na dosah
            const d = aiVzd(s, M); if (d < 34 && !((s.hitCd || 0) > 0) && !(s.stun > 0) && Math.random() < dt * 0.42 * (s.rl ? s.rl.hit : 1) * (T.pbk ? T.pbk.hit : 1) * (A.derby ? 1.5 : 1)) { const l = d || 1, zezadu = ((M.x - s.x) * M.fx + (M.y - s.y) * M.fy) / l > 0.6; if (!zezadu || Math.random() < 0.25) { s.fx = (M.x - s.x) / l; s.fy = (M.y - s.y) / l; arcHit(s); } }
        }
        if (q.r === "micek") { const d = aiVzd(s, P); return d < 60 ? arcTo(s, P.x + P.vx * 0.15, P.y + P.vy * 0.15) : arcTo(s, q.x, q.y); }
        if (q.r === "napad") {
            const m = P.owner || P.passTo; if (!m) return arcTo(s, P.x, P.y); const d = aiVzd(s, m), t = Math.min(0.4, d / 320), x = m.x + m.vx * t, y = m.y + m.vy * t, gx = T.gx - x, gy = ARC.CY - y, l = Math.hypot(gx, gy) || 1;
            if (q.i) {      // druhý napadající zavírá přihrávku dopředu
                let w = null, bd = 1e9; A.T[1 - T.ti].sk.forEach(z => { if (z === m) return; const e = aiVzd(z, m) + (z.x - m.x) * T.dir * 0.5; if (e < bd) { bd = e; w = z; } }); if (w && d > 40) { const wx = w.x - x, wy = w.y - y, wl = Math.hypot(wx, wy) || 1; return arcTo(s, x + wx / wl * 42, y + wy / wl * 42); } return arcTo(s, P.x, P.y);
            }
            if (d < 36) { const r = arcTo(s, P.x, P.y); r.s = Math.max(r.s || 0, 0.8); return r; } const k = Math.min(24, d * 0.3); return arcTo(s, x + gx / l * k, y + gy / l * k);      // dojíždí ze strany od branky
        }
        if (q.r === "hlidej") {
            const m = q.kdo, dx = T.gx + T.dir * 10 - m.x, dy = ARC.CY - m.y, l = Math.hypot(dx, dy) || 1, px = P.x - m.x, py = P.y - m.y, pl = Math.hypot(px, py) || 1, o = Math.min(q.od, l * 0.6), x = m.x + m.vx * 0.22 + dx / l * o + px / pl * o * 0.45, y = m.y + m.vy * 0.22 + dy / l * o + py / pl * o * 0.45, r = arcTo(s, x, y); if (Math.hypot(x - s.x, y - s.y) < 16) { const c = aiVzd(s, P) || 1; s.fx = (P.x - s.x) / c; s.fy = (P.y - s.y) / c; } return r;
        }
        const r = arcTo(s, q.x, q.y); if (!r.s) { if (q.celem) { s.fx = T.dir; s.fy = 0; } else { const c = aiVzd(s, P) || 1; s.fx = (P.x - s.x) / c; s.fy = (P.y - s.y) / c; } } return r;
    };
}

/* ---------- viditelné playstyly: kdo svůj styl právě použije, zableskne se zlatě nebo stříbrně ---------- */
function psZar(s, cas) {
    const A = arc, v = A && !A.headless && psOf(s); if (!v || (s.psT || -9) > A.time - (cas || 1)) return; s.psT = A.time; const b = v.g ? "#fbbf24" : "#e2e8f0"; arcFxRing(s.x, s.y, b, 30); arcFxBurst(s.x, s.y, 9, [b, "#ffffff"], 110, 0.35);
}
{
    const sh = window.arcShootDir, pa = window.arcPassTo, gi = window.arcGive, mv = window.arcMoveSkater;
    window.arcShootDir = function (s) { if (psV(s, "sniper") || psV(s, "bluelnr")) psZar(s); return sh.apply(this, arguments); };
    window.arcPassTo = function (s) { const P = arc.puck, v = s.goalie ? 0 : Math.max(psV(s, "playmaker"), psV(s, "passer")), r = pa.apply(this, arguments); P.asB = v; P.asS = s; P.asT = arc.time; if (v) psZar(s); return r; };
    window.arcGive = function (s) { const o = arc.puck.owner; if (o && o.ti !== s.ti && psV(s, "rear")) psZar(s); return gi.apply(this, arguments); };
    window.arcMoveSkater = function (s, T, dt) { mv(s, T, dt); if (s.spr > 0.85 && psV(s, "twoway") && !arc.headless) { s.psS = (s.psS || 0) - dt; if (s.psS <= 0) { s.psS = 0.09; arcFxBurst(s.x - s.fx * 12, s.y - s.fy * 12, 2, [psOf(s).g ? "#fbbf24" : "#e2e8f0", "#ffffff"], 40, 0.4); } } };
    const bs = window.arcBestSave; if (bs) window.arcBestSave = function (g) { if (psV(g, "goalie")) psZar(g); return bs.apply(this, arguments); };
}
