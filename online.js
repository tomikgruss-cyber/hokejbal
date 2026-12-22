/* =====================================================================
   ONLINE LIGA (Firebase)
   - přihlášení přes Google, herní jméno (každé jen jednou)
   - liga = jedna sezóna s kamarády: každý má jeden tým, ostatní týmy řídí počítač
   - kolo se hraje každý den ve 20:00 (Praha). Spočítá ho ten, kdo má hru zrovna otevřenou,
     nebo ten, kdo ji otevře jako první potom (zmeškaná kola se dohrají najednou).
   - zvát může jen zakladatel ligy, každá pozvánka platí pro jednoho člověka
   Data: leagues/{id} = { name, owner, members[], teams{uid: tým}, names{uid: jméno}, v, day, done, s }
         s = celý stav sezóny (stejný jako offline uložení), zabalený gzipem do base64.
         s.ol = { hum{tým: uid}, U{uid: osobní nastavení}, offers[], start, day }
         leagues/{id}/inv/{kód} = { by, used, ln, at }      users/{uid} = { name }      names/{jméno} = { uid }
   Offline uložení se v online režimu nikdy nepřepisuje (save() posílá změny do ligy, odchod = načtení stránky znovu).
   ===================================================================== */
const OL_CFG = {
    apiKey: "AIzaSyCOOuFzwq0JPOxn4_x_BNm_3jsv_XJgd9I",
    authDomain: "hokejbal-7ef68.firebaseapp.com",
    projectId: "hokejbal-7ef68",
    storageBucket: "hokejbal-7ef68.firebasestorage.app",
    messagingSenderId: "157354433763",
    appId: "1:157354433763:web:3359e24dfb9358d28c79d6"
};
const OL_SDK = "https://www.gstatic.com/firebasejs/10.12.2/";
const OL_WEB = "https://tomikgruss-cyber.github.io/hokejbal/sezona_3d.html";      // adresa hry pro kamarády (pozvánky)
const OL_HOD = 20;      // v kolik hodin (Praha) se hraje kolo
// osobní nastavení každého člověka (v offline hře jsou v kořeni uložení)
const OL_UKEYS = ["club", "roles", "userPlaybook", "userPullG", "userTactics", "userShootingStyle", "userPP", "userPPUnits", "userPK", "userDisc", "vj", "galaRok", "currentStatsFilter", "allTimeFilter", "endScreenFilter"];
const OL = { on: false, fb: null, user: null, name: null, lid: null, meta: null, st: null, base: null, v: 0, pt: null, pending: false, pushing: false, unsub: null, tm: null, hs: "load", leagues: [], inv: null, err: "" };

/* ---------- Firebase ---------- */
async function olFb() {
    if (OL.fb) return OL.fb;
    const [app, A, F] = await Promise.all(["firebase-app.js", "firebase-auth.js", "firebase-firestore.js"].map(f => import(OL_SDK + f)));
    const a = app.initializeApp(OL_CFG);
    OL.fb = { A, F, auth: A.getAuth(a), db: F.getFirestore(a) };
    return OL.fb;
}
const olRef = (...p) => OL.fb.F.doc(OL.fb.db, ...p);
let olFF = null; const olFflate = () => olFF || (olFF = import("https://cdn.jsdelivr.net/npm/fflate@0.8.2/esm/browser.js"));      // starší Safari (iPad před iPadOS 16.4) neumí CompressionStream
async function olPack(o) {
    const b = typeof CompressionStream === "function" ? new Uint8Array(await new Response(new Blob([JSON.stringify(o)]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer()) : (await olFflate()).gzipSync((await olFflate()).strToU8(JSON.stringify(o)));
    let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s);
}
async function olUnpack(t) {
    const b = Uint8Array.from(atob(t), c => c.charCodeAt(0));
    if (typeof DecompressionStream !== "function") { const F = await olFflate(); return JSON.parse(F.strFromU8(F.gunzipSync(b))); }
    return JSON.parse(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).text());
}
const olClone = o => JSON.parse(JSON.stringify(o));
const olEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
function olKod() { const a = new Uint8Array(15); crypto.getRandomValues(a); return Array.from(a, x => (x % 36).toString(36)).join(""); }

/* ---------- čas: 20:00 v Praze ---------- */
function olOff(ms) {      // posun pražského času proti UTC v ms
    const p = {}; new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Prague", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(ms).forEach(x => { p[x.type] = x.value; });
    return Date.UTC(+p.year, p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - Math.floor(ms / 1000) * 1000;
}
const olDen = ms => Math.floor((ms + olOff(ms)) / 864e5);      // pražský kalendářní den
function olAt(dk) { const g = dk * 864e5 + OL_HOD * 36e5; return g - olOff(g - 3 * 36e5); }      // 20:00 toho dne
function olDue(s) { if (!s.ol || s.ol.start == null) return 0; const now = Date.now(); let k = 0; while (k < 400 && olAt(s.ol.start + k) <= now) k++; return k; }
function olNext(s) { if (!s.ol || s.ol.start == null) return null; return olAt(s.ol.start + Math.max(olDue(s), s.ol.day || 0)); }
function olKdy(ms) {
    if (!ms) return ""; const d = olDen(ms) - olDen(Date.now()), h = new Date(ms).toLocaleTimeString("cs-CZ", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Prague" });
    return (d <= 0 ? "dnes" : d === 1 ? "zítra" : new Date(ms).toLocaleDateString("cs-CZ", { weekday: "long", day: "numeric", month: "numeric", timeZone: "Europe/Prague" })) + " ve " + h;
}

/* ---------- nová liga: čerstvý stav sezóny jako v nové offline hře ---------- */
function olSwap(s, fn) { const old = db; db = s; try { return fn(); } finally { db = old; } }
function olUdef() { return { club: { cash: 150000, lvl: 1, hype: 50, price: "normal", earned: 0, spent: 0, cur: null, last: null }, roles: {}, userPlaybook: "balanced", userPullG: "off", userTactics: 50, userShootingStyle: "normal", userPP: "umbrella", userPPUnits: {}, userPK: "box", userDisc: "normal" }; }
function olFresh() {
    const s = {
        userTeam: null, currentRound: 0, matchPlayed: false, seasonYear: 1, playoffStage: 0, playoffPairs: [], playoffWinners: [], finaleWinner: null, teams: {}, seasonWinners: [],
        lastResult: { hS: 0, aS: 0, hSh: 0, aSh: 0, mvpName: "", mvpRating: "", endRatings: {}, matchGoals: {} },
        currentStatsFilter: "all", tradeLogs: [], enableTrades: true, enableBaraz: true, playoffWins: 3, enableDraft: false, endScreenFilter: "all",
        history: { seasons: [], players: {}, rec: {}, nominations: {}, worlds: {}, awards: {}, cupWinners: [] }, cup: null, refs: {}, allTimeFilter: "all", roundLog: {}, bap: null,
        mode: "sezona", modeLen: 1, ol: { hum: {}, U: {}, offers: [], start: null, day: 0 }
    };
    Object.assign(s, olUdef());
    Object.keys(TEAMS_DATA).forEach(t => {
        s.teams[t] = { ...olClone(TEAMS_DATA[t]), v: 0, p: 0, pts: 0, gf: 0, ga: 0, shotsAgainst: 0, po_v: 0, po_p: 0, po_gf: 0, po_ga: 0, po_shotsAgainst: 0, ppAtt: 0, ppG: 0, pkAtt: 0, pkGa: 0 };
        if (s.teams[t].league === undefined) s.teams[t].league = 1;
        s.teams[t].roster = TEAMS_DATA[t].players.map(p => ({ ...olClone(p), g: 0, a: 0, mvp: 0, so: 0, gp: 0, rsum: 0, rn: 0, po_g: 0, po_a: 0, po_so: 0, po_gp: 0, po_shotsAgainst: 0, po_ga: 0, val: p.ovr * 10000, pim: 0, energy: 100 }));
    });
    const oS = window.save; window.save = () => { };
    try {
        olSwap(s, () => {
            Object.keys(s.teams).forEach(t => { ensureFullBench(t); ensureCaptain(t); s.teams[t].roster.forEach(p => { if (p.val === undefined) p.val = p.ovr * 10000; if (p.energy === undefined) p.energy = 100; if (p._sn === undefined) p._sn = { g: 0, a: 0, rn: 0 }; }); });
            if (window.vekyPrepis) vekyPrepis();      // skutečné věky a opravy hodnocení jako v nové offline hře
            Object.values(s.teams).forEach(t => t.roster.forEach(p => { if (window.vekP) vekP(p); }));      // věk uložit, ať ho všichni vidí stejně
            if (window.vyvojStart) vyvojStart();
        });
    } finally { window.save = oS; }
    return s;
}

// hrají se jen Extraliga: tým z 1. ligy postoupí místo nejslabšího týmu Extraligy, který řídí počítač
const olSila = t => { const r = t.roster || []; return r.reduce((a, p) => a + (+p.ovr || 0), 0) / Math.max(1, r.length); };
function olDoEx(s, t) {
    if (s.teams[t].league === 1) return null;
    const w = Object.keys(s.teams).filter(x => s.teams[x].league === 1 && !s.ol.hum[x]).sort((a, b) => olSila(s.teams[a]) - olSila(s.teams[b]))[0];
    if (!w) throw new Error("V Extralize už není volné místo.");
    s.teams[w].league = s.teams[t].league; s.teams[t].league = 1; return w;
}

/* ---------- jedno kolo (počítá se bez obrazovky) ---------- */
// tým, podle kterého jede rozpis: lidský tým z Extraligy, jinak první tým Extraligy (Extraliga má play-off)
function olAnchor(s) { const l1 = Object.keys(s.teams).filter(t => s.teams[t].league === 1).sort(); return l1.find(t => s.ol.hum[t]) || l1[0]; }
function olTiche(s, fn) {
    const H = s.ol.hum, w = window, keep = {}, set = (k, f) => { keep[k] = w[k]; w[k] = f; };
    const oOpt = w.optimizeAILineup, oQ = w.quickSim, oTr = w.handleAITrades, oLg = w.getLeagueTeams;
    set("render", () => { }); set("save", () => { }); set("alert", () => { }); set("triggerIncomingUserTradeOffer", () => { }); set("kitSeasonInfo", () => { });
    set("optimizeAILineup", t => { if (H[t]) return; const u = db.userTeam; db.userTeam = "\u0000"; try { oOpt(t); } finally { db.userTeam = u; } });      // sestavu lidí počítač nemění
    set("handleAITrades", () => { w.getLeagueTeams = l => oLg(l).filter(t => !H[t]); try { oTr(); } finally { w.getLeagueTeams = oLg; } });      // počítač mění hráče jen mezi sebou
    set("quickSim", function (a, b) {      // lidské kluby dostanou peníze ze zápasu jako v offline hře
        lastQuickGame = null; const L = olLiveNajdi(s, a, b), r = L ? olLiveSim(a, b, L.res) : oQ.apply(this, arguments), g = lastQuickGame; if (L) L.st = "zapsano";
        if (g) [g.h, g.a].forEach(t => { const uid = H[t]; if (!uid) return; const U = s.ol.U[uid] || (s.ol.U[uid] = olUdef()), u = db.userTeam, c = db.club; db.userTeam = t; db.club = U.club; try { clubAfterMatch(g.h, g.a, g.hS, g.aS, g.ot); } catch (e) { console.error(e); } finally { db.userTeam = u; db.club = c; } });
        return r;
    });
    try { return fn(); } finally { Object.keys(keep).forEach(k => { w[k] = keep[k]; }); }
}
function olKrok(s) {      // vrátí "zapas", když se hrálo, "prechod" u přechodu mezi částmi sezóny, "konec" po finále
    if (s.finaleWinner) return "konec";
    return olSwap(s, () => olTiche(s, () => {
        db.userTeam = olAnchor(s); const tr = getTotalRounds(), u = db.userTeam;
        try {
            if (db.playoffStage === 0) {
                if (db.currentRound >= tr) { initPlayoff(); return "prechod"; }
                const opp = getOpponentForRound(u, db.currentRound); simulateOtherSeasonMatches(u, opp || u); if (opp) playFixture(u, opp);
                db.matchPlayed = true; advanceRound(); return "zapas";
            }
            const my = db.playoffPairs.find(p => (p.t1 === u || p.t2 === u) && !seriesDone(p)); simulateRemainingPairs(false); if (my) playSeriesGame(my);
            db.matchPlayed = true; advanceRound(); return "zapas";
        } finally { db.userTeam = null; }
    }));
}
function olDohraj(s) {      // dohraje všechna kola, která už měla proběhnout; vrátí počet odehraných
    let n = 0, guard = 0; const due = olDue(s);
    while ((s.ol.day || 0) < due && !s.finaleWinner && guard++ < 200) { if (olLiveBlok(s)) break; const r = olKrok(s); if (r === "zapas") { s.ol.day = (s.ol.day || 0) + 1; n++; } else if (r === "konec") break; }
    return n;
}

/* ---------- zápis do ligy ---------- */
async function olTx(fn) {      // fn(stav, meta) změní stav; vyhodí "BEZ", když není co měnit
    const { F, db: fdb } = await olFb(), ref = olRef("leagues", OL.lid); let out = null;
    await F.runTransaction(fdb, async tx => {
        const d = await tx.get(ref); if (!d.exists()) throw new Error("Liga už neexistuje.");
        const m = d.data(), s = await olUnpack(m.s), extra = fn(s, m) || {};
        const upd = Object.assign({ s: await olPack(s), v: (m.v || 0) + 1, day: s.ol.day || 0, done: !!s.finaleWinner, at: Date.now() }, extra);
        tx.update(ref, upd); const mm = Object.assign({}, m, upd); Object.keys(extra).forEach(k => { if (k.includes(".")) { const [a, b] = k.split("."); mm[a] = Object.assign({}, m[a], { [b]: extra[k] }); delete mm[k]; } }); out = { m: mm, s, v0: m.v || 0 };
    });
    return out;
}
const OL_BEZ = "BEZ";
async function olCatch(quiet) {      // dohrát zmeškaná kola
    if (!OL.lid || !OL.st || olDue(OL.st) <= (OL.st.ol.day || 0) || OL.st.finaleWinner) return false;
    try {
        const r = await olTx(s => { if (!olDohraj(s)) throw new Error(OL_BEZ); });
        olView(r.m, r.s); if (!quiet) olNote("Kolo je odehrané!", 1); return true;
    } catch (e) { if (e.message !== OL_BEZ) { console.error(e); olNote("Kolo se nepodařilo odehrát: " + e.message); } else await olReload(); return false; }
}
function olTimer() {
    clearTimeout(OL.tm); if (!OL.st) return; if (olDue(OL.st) > (OL.st.ol.day || 0) && !OL.st.finaleWinner) { OL.tm = setTimeout(async () => { await olCatch(true); olTimer(); }, 30000); olLiveAuto(); return; }      // kolo čeká na živý zápas
    const n = olNext(OL.st); if (!n || OL.st.finaleWinner) return;
    OL.tm = setTimeout(async () => { await olCatch(); olTimer(); }, Math.max(1000, Math.min(2147e6, n - Date.now() + 1500 + Math.random() * 8000)));
}

/* ---------- pohled: globální db = stav ligy z mého pohledu ---------- */
function olView(m, s, keepScreen) {
    if (OL.live && OL.live.zamek) { OL.live.pend = 1; return; }      // během živého zápasu se stav hry nemění
    OL.meta = m; OL.st = s; OL.v = m.v || 0; const me = OL.user.uid, d = olClone(s);
    Object.assign(d, olUdef(), (s.ol.U || {})[me] || {}); d.userTeam = (m.teams || {})[me] || null; d.mode = "sezona"; d.modeLen = 1;
    db = d; OL.base = olClone(d); OL.on = true; document.documentElement.classList.add("ol-on");
    if (!d.userTeam) { olHub("pick"); return; }
    olHubHide(); try { if (typeof MM !== "undefined" && MM.on) mmClose(); } catch (e) { }
    if (!(typeof arc !== "undefined" && arc)) try { const trh = !!document.getElementById("trade-box"), y = scrollY; render(); if (trh) { olNabObnov(true); scrollTo(0, y); } else scrollTo(0, 0); } catch (e) { olChyba(e); }      // otevřený trh zůstane otevřený, i když přijde změna od kamaráda
    olTimer(); setTimeout(olOznUkaz, 300);
}
async function olReload() {
    const { F } = await olFb(), d = await F.getDoc(olRef("leagues", OL.lid)); if (!d.exists()) return;
    const m = d.data(); olView(m, await olUnpack(m.s));
}
function olListen() {
    const { F } = OL.fb; if (OL.unsub) OL.unsub();
    OL.unsub = F.onSnapshot(olRef("leagues", OL.lid), async d => {
        const m = d.data(); if (!m || (m.v || 0) <= OL.v || OL.pending || OL.pushing) return;
        if ((typeof arc !== "undefined" && arc) || (OL.live && OL.live.zamek)) return;
        const s = await olUnpack(m.s); if ((m.v || 0) <= OL.v) return; const nove = (s.ol.day || 0) > (OL.st.ol.day || 0);
        olView(m, s); olNote(nove ? "Kolo je odehrané, podívej se na výsledky." : "Liga se aktualizovala.", 1);
    }, e => console.error("[online]", e));
}

/* ---------- moje změny (sestava, trejd s počítačem, klub, taktika) ---------- */
function olDiff(base, cur) {
    const me = cur.userTeam, op = { me, U: {}, moves: [], order: null, team: {}, pl: {}, cash: {}, logs: [], kit: undefined }, J = JSON.stringify;
    OL_UKEYS.forEach(k => { if (J(cur[k]) !== J(base[k])) op.U[k] = cur[k] === undefined ? null : cur[k]; });
    const kde = st => { const w = {}; for (const t in st.teams) st.teams[t].roster.forEach((p, i) => { w[p.n] = [t, i]; }); return w; }, wb = kde(base), wc = kde(cur);
    for (const n in wc) if (wb[n] && wb[n][0] !== wc[n][0]) op.moves.push({ n, from: wb[n][0], to: wc[n][0], i: wc[n][1] });
    const ob = base.teams[me].roster.map(p => p.n).join("|"), oc = cur.teams[me].roster.map(p => p.n); if (ob !== oc.join("|")) op.order = oc;
    const tb = base.teams[me], tc = cur.teams[me];
    new Set([...Object.keys(tb), ...Object.keys(tc)]).forEach(k => { if (k !== "roster" && J(tb[k]) !== J(tc[k])) op.team[k] = tc[k] === undefined ? null : tc[k]; });
    const pb = {}; for (const t in base.teams) base.teams[t].roster.forEach(p => { pb[p.n] = p; });
    const ch = p => { const o = pb[p.n]; if (!o) return; const c = {}; let any = 0; new Set([...Object.keys(o), ...Object.keys(p)]).forEach(k => { if (J(o[k]) !== J(p[k])) { c[k] = p[k] === undefined ? null : p[k]; any = 1; } }); if (any) op.pl[p.n] = c; };
    tc.roster.forEach(ch); op.moves.forEach(m => { const p = cur.teams[m.to].roster.find(q => q.n === m.n); if (p) ch(p); });
    const cb = (base.tradeCash || {}).d || {}, cc = (cur.tradeCash || {}).d || {}; new Set([...Object.keys(cb), ...Object.keys(cc)]).forEach(t => { const x = (cc[t] || 0) - (cb[t] || 0); if (x) op.cash[t] = x; });
    const l0 = (base.tradeLogs || [])[0]; for (const l of cur.tradeLogs || []) { if (l === l0) break; op.logs.push(String(l).replace(/TVŮJ TREJD/g, "TREJD · " + (OL.name || "")).replace(/Vyměnil jsi/g, me + " vyměnil")); } if (op.logs.length > 20) op.logs.length = 0;
    if (cur.kitS && J((cur.kitS || {})[me]) !== J((base.kitS || {})[me])) op.kit = cur.kitS[me];
    const prazdne = !Object.keys(op.U).length && !op.moves.length && !op.order && !Object.keys(op.team).length && !Object.keys(op.pl).length && !Object.keys(op.cash).length && !op.logs.length && op.kit === undefined;
    return prazdne ? null : op;
}
function olAplikuj(s, op, uid) {
    if (s.ol.hum[op.me] !== uid) throw new Error("Tenhle tým už nemáš.");
    const najdi = n => { for (const t in s.teams) { const p = s.teams[t].roster.find(q => q.n === n); if (p) return p; } return null; }, vloz = [];
    op.moves.forEach(m => {
        if (m.from !== op.me && m.to !== op.me) throw new Error("Neplatný trejd.");
        const ai = m.from === op.me ? m.to : m.from; if (s.ol.hum[ai]) throw new Error("S kamarádem se mění přes Nabídky kamarádům.");
        const R = s.teams[m.from].roster, i = R.findIndex(p => p.n === m.n); if (i < 0) throw new Error("Hráč " + m.n + " už v týmu " + m.from + " není.");
        vloz.push([m, R.splice(i, 1)[0]]);
    });
    vloz.sort((a, b) => a[0].i - b[0].i).forEach(([m, p]) => { const R = s.teams[m.to].roster; R.splice(Math.min(m.i, R.length), 0, p); });
    if (op.order) { const R = s.teams[op.me].roster, pos = n => { const i = op.order.indexOf(n); return i < 0 ? 999 : i; }; R.sort((a, b) => pos(a.n) - pos(b.n)); }
    Object.keys(op.team).forEach(k => { if (op.team[k] === null) delete s.teams[op.me][k]; else s.teams[op.me][k] = op.team[k]; });
    Object.keys(op.pl).forEach(n => { const p = najdi(n); if (p) Object.keys(op.pl[n]).forEach(k => { if (op.pl[n][k] === null) delete p[k]; else p[k] = op.pl[n][k]; }); });
    const U = s.ol.U[uid] || (s.ol.U[uid] = olUdef()); Object.keys(op.U).forEach(k => { if (op.U[k] === null) delete U[k]; else U[k] = op.U[k]; });
    if (Object.keys(op.cash).length) { if (!s.tradeCash || s.tradeCash.y !== s.seasonYear) s.tradeCash = { y: s.seasonYear, d: {} }; Object.keys(op.cash).forEach(t => { s.tradeCash.d[t] = (s.tradeCash.d[t] || 0) + op.cash[t]; }); }
    if (op.logs.length) s.tradeLogs = op.logs.concat(s.tradeLogs || []).slice(0, 60);
    if (op.kit !== undefined) { s.kitS = s.kitS || {}; s.kitS[op.me] = op.kit; }
}
function olSaveSoon() { OL.pending = true; clearTimeout(OL.pt); OL.pt = setTimeout(olPush, 1200); }
async function olPush() {
    if (OL.pushing) { olSaveSoon(); return; }
    const snap = olClone(db), op = olDiff(OL.base, snap); if (!op) { OL.pending = false; return; }
    OL.pushing = true; OL.pending = false; const uid = OL.user.uid, v = OL.v;
    try {
        const r = await olTx(s => { olAplikuj(s, op, uid); });
        OL.base = snap; OL.st = r.s; OL.meta = r.m; OL.v = r.m.v;
        if (r.v0 !== v) { olView(r.m, r.s); olNote("Mezitím se v lize něco změnilo, máš teď aktuální stav."); }
    } catch (e) { console.error(e); olNote("Změna se neuložila: " + e.message); try { await olReload(); } catch (x) { } }
    finally { OL.pushing = false; }
}

/* ---------- ŽIVÝ ZÁPAS dvou kamarádů ----------
   Oba potvrdí „Chci hrát živě“. Ve 20:00 se spojí přes PeerJS: domácí hraje 3D zápas ve dvou (P1 = on, P2 = kamarád),
   kamarád vidí obraz jako video a posílá ovládání. Výsledek se uloží do s.ol.live[klíč].res a kolo ho použije místo simulace.
   Když se do 20:15 nespojí (nebo zápas nedohrají do 21:15), zápas se odsimuluje. */
const OL_LV_START = 15 * 6e4, OL_LV_MAX = 75 * 6e4;
function olLivePary(s) {      // zápasy dvou lidí v příštím kole
    if (!s || s.finaleWinner) return [];
    return olSwap(s, () => {
        const H = s.ol.hum, out = [], u = db.userTeam;
        try {
            if (s.playoffStage === 0) {
                if (s.currentRound >= getLeagueTeams(1).length - 1) return out; const seen = new Set();
                Object.keys(H).forEach(t => {
                    if (seen.has(t) || s.teams[t].league !== 1) return; const o = getOpponentForRound(t, s.currentRound); if (!o || !H[o]) return;
                    const h = getFixture(t, s.currentRound).home ? t : o, a = h === t ? o : t; seen.add(t); seen.add(o); out.push({ key: "R" + s.currentRound + "|" + h + "|" + a, h, a });
                });
            } else (s.playoffPairs || []).forEach(p => {
                if (!H[p.t1] || !H[p.t2] || seriesDone(p)) return; const h = seriesT1Home(p) ? p.t1 : p.t2, a = h === p.t1 ? p.t2 : p.t1;
                out.push({ key: "PO" + s.playoffStage + "|" + (p.games || []).length + "|" + h + "|" + a, h, a });
            });
        } catch (e) { console.error(e); }
        db.userTeam = u; return out;
    });
}
const olLiveL = (s, k) => { s.ol.live = s.ol.live || {}; return s.ol.live[k] || (s.ol.live[k] = { ok: {} }); };
const olLiveOba = (s, p, L) => !!(L && L.ok && L.ok[s.ol.hum[p.h]] && L.ok[s.ol.hum[p.a]]);
function olLiveBlok(s) {      // má kolo počkat na živý zápas?
    const t20 = olAt(s.ol.start + (s.ol.day || 0)), now = Date.now(); let blok = false;
    olLivePary(s).forEach(p => {
        const L = (s.ol.live || {})[p.key]; if (!olLiveOba(s, p, L) || L.res || L.st === "zrus" || L.st === "sim") return;
        if (now < t20 + (L.st === "hraje" ? OL_LV_MAX : OL_LV_START)) blok = true; else L.st = "sim";
    });
    return blok;
}
function olLiveNajdi(s, t1, t2) {      // výsledek živého zápasu pro právě simulovaný zápas
    const lv = s.ol.live; if (!lv) return null; let k;
    if (s.playoffStage === 0) k = "R" + s.currentRound + "|" + t1 + "|" + t2;
    else { const p = (s.playoffPairs || []).find(q => (q.t1 === t1 && q.t2 === t2) || (q.t1 === t2 && q.t2 === t1)); if (!p) return null; k = "PO" + s.playoffStage + "|" + (p.games || []).length + "|" + t1 + "|" + t2; }
    const L = lv[k]; return L && L.res && L.st !== "zapsano" ? L : null;
}
function olLiveSim(t1, t2, R) {      // zapíše odehraný živý zápas stejně jako simulaci
    const sw = R.h !== t1, g1 = sw ? R.aS : R.hS, g2 = sw ? R.hS : R.aS, s1 = sw ? R.aSh : R.hSh, s2 = sw ? R.hSh : R.aSh, po = db.playoffStage > 0;
    pendingTieType = R.ot || ""; updateStats(t1, t2, g1, g2, s1, s2);
    const najdi = n => db.teams[t1].roster.find(p => p.n === n) || db.teams[t2].roster.find(p => p.n === n);
    Object.keys(R.gl || {}).forEach(n => { const p = najdi(n); if (!p) return; if (po) { p.po_g += R.gl[n].g || 0; p.po_a += R.gl[n].a || 0; } else { p.g += R.gl[n].g || 0; p.a += R.gl[n].a || 0; } });
    Object.keys(R.rt || {}).forEach(n => { if (najdi(n)) evolvePlayerPerformance(n, +R.rt[n]); });
    const m = R.mvp && najdi(R.mvp); if (m) m.mvp++;
    lastQuickGame = { h: t1, a: t2, hS: g1, aS: g2, ot: !!R.ot }; return g1 > g2 ? t1 : t2;
}
const olJm = uid => (OL.meta && OL.meta.names || {})[uid] || "kamarád";
function olLiveMuj(s) {      // tlačítko pod zápasem, když hraju proti kamarádovi
    const me = db.userTeam, p = olLivePary(s).find(q => q.h === me || q.a === me); if (!p) return null;
    const L = (s.ol.live || {})[p.key] || { ok: {} }, uid = OL.user.uid, on = s.ol.hum[p.h === me ? p.a : p.h], jm = olEsc(olJm(on)), cas = olEsc(olStav());
    const box = (b, t) => `<div style="display:flex;flex-direction:column;gap:6px;align-items:stretch">${b}<div style="font-size:13px;opacity:.85;text-align:center;line-height:1.3">${t}</div></div>`;
    if (L.res) return box(`<div class="btn play-btn" style="background:#334155;cursor:default">Živý zápas je odehraný ✔</div>`, "Výsledek se zapíše s celým kolem.");
    if (L.st === "sim" || L.st === "zrus") return box(`<div class="btn play-btn" style="background:#334155;cursor:default">${cas}</div>`, "Živý zápas se nehrál, odsimuluje se.");
    if (olDue(s) > (s.ol.day || 0) && olLiveOba(s, p, L)) return box(`<button class="btn play-btn" style="background:#dc2626" onclick="olLiveOpen()">🔴 ŽIVÝ ZÁPAS – PŘIPOJIT SE</button>`, `Hraješ proti ${jm}.`);
    if (!L.ok[uid]) return box(`<button class="btn play-btn" style="background:#16a34a" onclick="olLiveOk()">🎮 CHCI HRÁT ŽIVĚ</button>`, `Příští zápas hraješ proti kamarádovi ${jm} (${cas.replace("Další zápas ", "")}). Když to potvrdíte oba, zahrajete si ho spolu ve 3D. Jinak se odsimuluje.${L.ok[on] ? `<br><b>${jm} už potvrdil.</b>` : ""}`);
    return box(`<div class="btn play-btn" style="background:#334155;cursor:default;line-height:1.25">${L.ok[on] ? "Hrajete živě ✔" : "Čekáš na kamaráda"}</div>`, L.ok[on] ? `${cas}. Buď ve hře včas, spojí vás to samo.` : `${jm} ještě nepotvrdil živý zápas. Když nepotvrdí, zápas se odsimuluje.`);
}
async function olLiveOk() {
    const me = db.userTeam, uid = OL.user.uid;
    try { const r = await olTx(s => { const p = olLivePary(s).find(q => q.h === me || q.a === me); if (!p) throw new Error("Zápas proti kamarádovi už není."); olLiveL(s, p.key).ok[uid] = 1; }); olView(r.m, r.s); olNote("Potvrzeno. Ve 20:00 se spojíte.", 1); }
    catch (e) { olNote(e.message); }
}
function olLiveAuto() {      // ve 20:00 se živý zápas otevře sám
    if (OL.live || !OL.st || (typeof arc !== "undefined" && arc)) return; const me = db.userTeam, s = OL.st, p = olLivePary(s).find(q => q.h === me || q.a === me), L = p && (s.ol.live || {})[p.key];
    if (p && olLiveOba(s, p, L) && !L.res && L.st !== "sim" && L.st !== "zrus" && olDue(s) > (s.ol.day || 0)) olLiveOpen();
}
function olLivePanel(html) {
    let e = document.getElementById("ol-live"); if (!html) { if (e) e.remove(); return null; }
    if (!e) { e = document.createElement("div"); e.id = "ol-live"; document.body.append(e); } olVel(e); e.innerHTML = html; return e;
}
async function olLiveOpen() {
    if (OL.live) return; if (typeof Peer === "undefined") { olNote("Živý zápas potřebuje internet (nenačetla se knihovna pro spojení)."); return; }
    try { if (typeof MM !== "undefined" && MM.on) mmClose(); } catch (e) { }      // menu by jinak zachytávalo klávesy
    await olReload(); const s = OL.st, me = db.userTeam, p = olLivePary(s).find(q => q.h === me || q.a === me), L = p && (s.ol.live || {})[p.key];
    if (!p || !olLiveOba(s, p, L) || L.res) { olNote("Živý zápas teď není."); return; }
    OL.live = { p, host: s.ol.hum[p.h] === OL.user.uid, on: olJm(s.ol.hum[p.h] === OL.user.uid ? s.ol.hum[p.a] : s.ol.hum[p.h]) };
    olLivePanel(`<div class="ol-card"><h2>🔴 Živý zápas</h2><p><b>${olEsc(p.h)}</b> – <b>${olEsc(p.a)}</b></p><p id="ol-lv-msg" class="ol-dim">Spojuji…</p><div class="ol-btns"><button class="ne" onclick="olLiveKonec('Zápas jsi zrušil, odsimuluje se.', 1)">Zrušit</button></div></div>`);
    try { if (OL.live.host) await olLiveHost(); else await olLiveHost.guest(); } catch (e) { console.error(e); olLiveKonec("Spojení se nepovedlo: " + e.message); }
}
const olLvMsg = t => { const e = document.getElementById("ol-lv-msg"); if (e) e.textContent = t; };
function olLivePeer() {
    return new Promise((ok, ko) => {
        const pr = new Peer(); OL.live.peer = pr; const tm = setTimeout(() => ko(new Error("server pro spojení neodpovídá")), 20000);
        pr.on("open", id => { clearTimeout(tm); ok(id); }); pr.on("error", e => { console.error("[peer]", e); if (OL.live && !OL.live.conn) olLvMsg("Chyba spojení: " + (e.type || e.message) + ". Zkouším znovu…"); });
    });
}
async function olLiveStav(fn) { try { const r = await olTx(s => { const L = olLiveL(s, OL.live.p.key); if (L.res) throw new Error(OL_BEZ); fn(L, s); }); OL.st = r.s; OL.meta = r.m; OL.v = r.m.v; } catch (e) { if (e.message !== OL_BEZ) throw e; } }
/* --- domácí: hraje zápas a posílá obraz --- */
async function olLiveHost() {
    const id = await olLivePeer(); await olLiveStav(L => { L.pid = id; L.at = Date.now(); if (L.st !== "hraje") L.st = "ceka"; });
    olLvMsg(`Čekám, až se připojí ${OL.live.on}…`);
    OL.live.peer.on("connection", c => {
        if (OL.live.conn) { c.close(); return; } OL.live.conn = c;
        c.on("open", () => olLiveHraj()); c.on("data", m => olLiveVstup(m)); c.on("close", () => { if (OL.live && !OL.live.fin) olLiveKonec(`${OL.live.on} se odpojil. Zápas se odsimuluje.`, 1); });
    });
}
const OL_PAD0 = { index: 98, id: "klid", connected: true, mapping: "standard", axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
function olLiveVstup(m) {      // ovládání od kamaráda = druhý ovladač
    if (m && m.t === "pong" && OL.live) { const r = performance.now() - m.ts, Z = OL.live.rtt = (OL.live.rtt || []).concat(r).slice(-7), q = Z.slice().sort((x, y) => x - y)[Z.length >> 1]; OL.live.zpo = Math.round(Math.min(450, Math.max(60, q + 80))); return; }      // zpoždění kamaráda = cesta tam a zpět + kódování videa
    if (!m || m.t !== "in" || !OL.live) return; const b = (m.b || []).map(v => ({ pressed: v > 0.5, value: +v || 0 }));
    while (b.length < 17) b.push({ pressed: false, value: 0 });
    const A0 = OL.live.rb ? OL.live.rb[0].pressed : false; OL.live.rb = b; OL.live.rp = { index: 99, id: "kamarad", connected: true, mapping: "standard", timestamp: performance.now(), axes: (m.a || [0, 0, 0, 0]).map(Number), buttons: b };
    if (b[0].pressed && !A0 && typeof arc !== "undefined" && arc && arc.state === "faceoff") try { arcFaceoffPull(1); } catch (e) { }
}
async function olLiveHraj() {
    const L = OL.live, p = L.p, w = window; L.zamek = 1; olLvMsg("Spojeno! Spouštím zápas…");
    L.snap = olClone(db); L.mode = db.arcMode; db.arcMode = 2;
    const keep = {}, set = (k, f) => { keep[k] = w[k]; w[k] = f; }; L.keep = keep;
    // férovost: domácí dostane stejné zpoždění ovládání, jaké má kamarád přes internet (L.zpo, měří se průběžně)
    L.zpo = 150; L.buf = []; L.ping = setInterval(() => { try { L.conn.send({ t: "ping", ts: performance.now() }); } catch (e) { } }, 1500);
    const kopie = g => ({ index: g.index, id: g.id, connected: true, mapping: "standard", timestamp: g.timestamp, axes: [...g.axes], buttons: [...g.buttons].map(b => ({ pressed: !!(b && b.pressed), value: b ? b.value : 0 })) });
    const oPady = w.asPady; set("asPady", l => {
        l = oPady ? oPady(l) : l; const g = l.find(x => x && x.index !== 99), now = performance.now();
        L.buf.push({ t: now, g: g ? kopie(g) : null }); while (L.buf.length > 2 && L.buf[1].t <= now - L.zpo) L.buf.shift();
        const z = L.buf[0].t <= now - L.zpo ? L.buf[0].g : null; return [z || OL_PAD0, L.rp || Object.assign({}, OL_PAD0, { index: 99 })];
    });
    const oKey = w.arcKey, hraK = /^(Key[A-Z]|Space|Arrow\w+|Enter|NumpadEnter|Shift\w+|Escape|Digit\d)$/;
    set("arcKey", (e, d) => {
        if (/^(Arrow|Enter$|NumpadEnter$|ShiftRight$|KeyL$)/.test(e.code)) return;      // P2 na téhle klávesnici nehraje
        if (!hraK.test(e.code) || e.repeat) return e.repeat && hraK.test(e.code) ? e.preventDefault() : oKey(e, d);
        e.preventDefault(); const ev = { code: e.code, key: e.key, repeat: false, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, altKey: e.altKey, metaKey: e.metaKey, target: e.target, type: e.type, preventDefault() { }, stopPropagation() { }, stopImmediatePropagation() { } };
        const kt = L.kt = L.kt || {}, now = performance.now(), at = Math.max(now + L.zpo, (kt[e.code] || 0) + 1); kt[e.code] = at;      // stisk a puštění klávesy vždy ve správném pořadí
        setTimeout(() => { if (typeof arc !== "undefined" && arc) oKey(ev, d); }, at - now);
    });
    set("simulateOtherSeasonMatches", () => { }); set("simulateRemainingPairs", () => { });
    set("showMatchEnd", () => olLiveHotovo());
    const oStart = w.arcStartGame; set("arcStartGame", function () { try { L.conn.send({ t: "start" }); } catch (e) { } return oStart.apply(this, arguments); });
    const o3 = w.arc3dDraw; if (o3) set("arc3dDraw", function () { const r = o3.apply(this, arguments); olLiveObraz(); return r; });
    try { prepareMatchTactics(p.h, p.a, true); } catch (e) { }
    db.lastResult.endRatings = {}; db.lastResult.matchGoals = {};
    startArcade(p.h, p.a); olLivePanel();
    const ov = document.getElementById("arc-ov");
    if (ov) { const md = ov.querySelector('[data-k="mode"]'); if (md) md.parentNode.style.display = "none"; const df = ov.querySelector("#arc-diffrow"); if (df) df.style.display = "none"; const sim = ov.querySelector("#arc-sim"); if (sim) sim.style.display = "none"; const tt = ov.querySelector("#arc-intro > div"); if (tt) tt.textContent = "🔴 ŽIVÝ ZÁPAS proti " + L.on; const p2 = ov.querySelector("#arc-2p"); if (p2) { p2.style.display = ""; p2.innerHTML = `<b>Ty hraješ za ${olEsc(db.userTeam)} (P1).</b> ${olEsc(L.on)} hraje za soupeře na svém počítači a vidí přenos. Klikni na ZAČÍT ZÁPAS, až bude připravený.<br><small>Aby to bylo férové, tvoje ovládání se zpozdí stejně jako kamarádovo přes internet (teď asi <span id="ol-lv-zpo">150</span> ms).</small>`; }
    L.zpoUI = setInterval(() => { const e = document.getElementById("ol-lv-zpo"); if (e) e.textContent = L.zpo; }, 1000); }
    // obraz pro kamaráda: 3D plátno + horní lišta hry složené do jednoho videa
    const cv = document.createElement("canvas"); cv.width = 1280; cv.height = 720; L.cv = cv; L.cx = cv.getContext("2d");
    try { L.call = L.peer.call(L.conn.peer, cv.captureStream(30)); } catch (e) { console.error(e); }
    L.sb = setInterval(olLiveSb, 300);
    olLiveStav(X => { X.st = "hraje"; X.at = Date.now(); }).catch(e => console.error(e));
}
function olLiveObraz() {
    const L = OL.live; if (!L || !L.cx) return; const ov = document.getElementById("arc-ov"); if (!ov) return;
    const cs = [...ov.querySelectorAll("canvas")], gl = cs.find(c => c.id !== "arc-cv" && c.width > 50), hud = document.getElementById("arc-cv"), c = L.cx, W = L.cv.width;
    const zdroj = gl || hud; if (zdroj && zdroj.width) { const h = Math.min(1440, Math.max(360, Math.round(W * zdroj.height / zdroj.width / 2) * 2)); if (Math.abs(L.cv.height - h) > 8) L.cv.height = h; }      // video má stejný poměr stran jako hra
    const H = L.cv.height;
    try {
        c.fillStyle = "#05080f"; c.fillRect(0, 0, W, H);
        const fit = el => { const k = Math.min(W / el.width, H / el.height), w = el.width * k, h = el.height * k; c.drawImage(el, (W - w) / 2, (H - h) / 2, w, h); };
        if (gl) fit(gl); if (hud && (!gl || +getComputedStyle(hud).opacity > 0.05)) fit(hud);
    } catch (e) { }
}
function olLiveSb() {      // stav zápasu pro kamaráda + hlídání, jestli zápas neskončil jinak
    const L = OL.live; if (!L) return; if (!L.cx) return;
    if (typeof arc === "undefined" || !arc) { if (!L.fin && !L.cekaKonec) { L.cekaKonec = setTimeout(() => { if (OL.live === L && !L.fin && !arc) olLiveKonec("Zápas byl ukončen, odsimuluje se.", 1); }, 4000); } return; }
    if (!document.querySelector("#arc-ov canvas:not(#arc-cv)")) olLiveObraz();      // bez 3D (2D režim) se kreslí tady
    const A = arc, ab = t => (db.teams[t] || {}).abbr || t, ck = Math.max(0, Math.ceil(A.clock || 0));
    try { L.conn.send({ t: "sb", s: `${ab(A.teams[0])} ${A.score[0]} : ${A.score[1]} ${ab(A.teams[1])}`, i: `${A.per}. třetina · ${Math.floor(ck / 60)}:${String(ck % 60).padStart(2, "0")}${A.state === "pause" ? " · PAUZA" : ""}` }); } catch (e) { }
}
async function olLiveHotovo() {      // konec zápasu u domácího: zjistí výsledek, vrátí stav hry a zapíše výsledek do ligy
    const L = OL.live; if (!L || L.fin) return; L.fin = 1; const R = db.lastResult, S = L.snap, po = S.playoffStage > 0, gl = {};
    [L.p.h, L.p.a].forEach(t => db.teams[t].roster.forEach(pl => { const o = S.teams[t].roster.find(q => q.n === pl.n); if (!o) return; const dg = po ? (pl.po_g || 0) - (o.po_g || 0) : (pl.g || 0) - (o.g || 0), da = po ? (pl.po_a || 0) - (o.po_a || 0) : (pl.a || 0) - (o.a || 0); if (dg || da) gl[pl.n] = { g: dg, a: da }; }));
    const res = { h: R.h, a: R.a, hS: R.hS, aS: R.aS, hSh: R.hSh, aSh: R.aSh, ot: R.ot || "", mvp: R.mvpName, rt: R.endRatings, gl };
    try { L.conn.send({ t: "end", res }); } catch (e) { }
    olLiveUklid(); db = S;
    olLivePanel(`<div class="ol-card"><h2>Konec zápasu</h2><p style="font-size:1.6em;font-weight:800">${olEsc(res.h)} ${res.hS} : ${res.aS} ${olEsc(res.a)}${res.ot ? " " + olEsc(res.ot) : ""}</p><p id="ol-lv-msg" class="ol-dim">Zapisuji výsledek do ligy…</p></div>`);
    try { await olLiveStav(X => { X.res = res; X.st = "hotovo"; }); olLvMsg("Výsledek je zapsaný. Kolo se dohraje, jakmile budou hotové všechny zápasy."); }
    catch (e) { console.error(e); olLvMsg("Výsledek se nepodařilo zapsat: " + e.message); }
    setTimeout(async () => { olLivePanel(); OL.live = null; await olReload(); await olCatch(); olTimer(); }, 2500);
}
function olLiveUklid() {      // vrátí hru do normálu
    const L = OL.live; if (!L) return; clearInterval(L.sb); clearInterval(L.inp); clearInterval(L.ping); clearInterval(L.zpoUI); clearTimeout(L.cekaKonec);
    if (L.keep) { Object.keys(L.keep).forEach(k => { window[k] = L.keep[k]; }); L.keep = null; }
    if (L.mode !== undefined && db) db.arcMode = L.mode;
    if (L.kd) { removeEventListener("keydown", L.kd, true); removeEventListener("keyup", L.ku, true); }
    try { L.call && L.call.close(); } catch (e) { } setTimeout(() => { try { L.peer && L.peer.destroy(); } catch (e) { } }, 1500);
    L.zamek = 0;
}
async function olLiveKonec(msg, zrus) {      // zápas se nehraje (zrušení, odpojení)
    const L = OL.live; if (!L) return; L.fin = 1; const bezel = !!L.snap;
    try { L.conn && L.conn.send({ t: "zrus", m: msg }); } catch (e) { }
    if (bezel && typeof arc !== "undefined" && arc) try { arcCleanup(); document.getElementById("arc-ov") && document.getElementById("arc-ov").remove(); } catch (e) { }
    olLiveUklid(); if (bezel) db = L.snap; OL.live = null; olLivePanel(); olNote(msg);
    if (zrus) try { const r = await olTx(s => { const p = olLivePary(s).find(q => q.key === L.p.key); const X = p && (s.ol.live || {})[p.key]; if (!X || X.res) throw new Error(OL_BEZ); X.st = "zrus"; }); OL.st = r.s; OL.meta = r.m; OL.v = r.m.v; } catch (e) { }
    await olReload(); await olCatch(); olTimer();
}
/* --- host je venku: kamarád se dívá a ovládá --- */
olLiveHost.guest = async function () {
    const L = OL.live; olLvMsg(`Čekám, až ${L.on} otevře zápas…`); let pid = null;
    for (let i = 0; i < 180 && OL.live === L && !pid; i++) { const X = (OL.st.ol.live || {})[L.p.key]; if (X && X.pid && Date.now() - (X.at || 0) < 30 * 6e4) pid = X.pid; else { await new Promise(r => setTimeout(r, 5000)); if (OL.live !== L) return; const { F } = await olFb(), d = await F.getDoc(olRef("leagues", OL.lid)); const m = d.data(); OL.st = await olUnpack(m.s); OL.meta = m; OL.v = m.v; } }
    if (!pid) { olLiveKonec(`${L.on} se nepřipojil. Zápas se odsimuluje.`, 1); return; }
    await olLivePeer(); olLvMsg("Připojuji se…");
    L.peer.on("call", c => { L.call = c; c.answer(); c.on("stream", st => { const v = document.getElementById("ol-lv-v"); if (v) { v.srcObject = st; v.play().catch(() => { }); } }); });
    const c = L.peer.connect(pid, { reliable: true }); L.conn = c;
    c.on("open", () => {
        L.zamek = 1;
        olLivePanel(`<div class="ol-lv"><video id="ol-lv-v" autoplay playsinline muted></video><div class="ol-lv-sb"><b id="ol-lv-s">0 : 0</b><span id="ol-lv-i"></span></div><div class="ol-lv-m" id="ol-lv-m">${olEsc(L.on)} spouští zápas…<br><small>Hraješ za ${olEsc(db.userTeam)}. Ovládání stejné jako normálně (ovladač, nebo WASD, mezerník, F, G, E, Z/C).</small></div><button class="ol-lv-x" onclick="if(confirm('Opravdu odejít? Zápas se odsimuluje.'))olLiveKonec('Odešel jsi ze zápasu, odsimuluje se.',1)">Odejít</button></div>`);
        olLiveOvl();
    });
    c.on("data", m => {
        if (!m) return; const $ = id => document.getElementById(id);
        if (m.t === "ping") { try { c.send({ t: "pong", ts: m.ts }); } catch (e) { } return; }
        if (m.t === "sb") { if ($("ol-lv-s")) $("ol-lv-s").textContent = m.s; if ($("ol-lv-i")) $("ol-lv-i").textContent = m.i; }
        else if (m.t === "start") { if ($("ol-lv-m")) $("ol-lv-m").style.display = "none"; }
        else if (m.t === "end") { L.fin = 1; const r = m.res; olLiveUklid(); OL.live = null; olLivePanel(`<div class="ol-card"><h2>Konec zápasu</h2><p style="font-size:1.6em;font-weight:800">${olEsc(r.h)} ${r.hS} : ${r.aS} ${olEsc(r.a)}${r.ot ? " " + olEsc(r.ot) : ""}</p><p class="ol-dim">Výsledek zapisuje ${olEsc(L.on)}. Kolo se dohraje, jakmile budou hotové všechny zápasy.</p><div class="ol-btns"><button class="go" onclick="olLivePanel();olReload().then(()=>{olCatch();olTimer()})">Zpět do ligy</button></div></div>`); }
        else if (m.t === "zrus") { L.fin = 1; olLiveUklid(); OL.live = null; olLivePanel(); olNote(m.m || "Zápas byl zrušen."); olReload(); }
    });
    c.on("close", () => { if (OL.live === L && !L.fin) olLiveKonec(`Spojení s ${L.on} se přerušilo. Zápas se odsimuluje.`, 1); });
};
function olLiveOvl() {      // kamarád: klávesnice a ovladač se posílají domácímu jako ovladač
    const L = OL.live, K = {}, hra = /^(Key[WASDFGEZCQBP]|Space|Arrow\w+|Enter|ShiftRight|ShiftLeft|Escape)$/;
    L.kd = e => { if (!hra.test(e.code)) return; K[e.code] = 1; e.preventDefault(); e.stopPropagation(); }; L.ku = e => { if (!hra.test(e.code)) return; K[e.code] = 0; e.preventDefault(); e.stopPropagation(); };
    addEventListener("keydown", L.kd, true); addEventListener("keyup", L.ku, true); let last = "", lt = 0;
    L.inp = setInterval(() => {
        if (!L.conn || !L.conn.open) return; let a = [0, 0, 0, 0], b = Array(17).fill(0);
        let gp = null; try { gp = (OVL.pads ? OVL.pads() : [...navigator.getGamepads()]).find(g => g && g.connected); } catch (e) { }
        if (gp) { a = [0, 1, 2, 3].map(i => Math.round((gp.axes[i] || 0) * 100) / 100); b = b.map((_, i) => gp.buttons[i] ? (gp.buttons[i].pressed ? 1 : Math.round((gp.buttons[i].value || 0) * 100) / 100) : 0); }
        const k = c => K[c] ? 1 : 0;
        const x = k("KeyD") + k("ArrowRight") - k("KeyA") - k("ArrowLeft"), y = k("KeyS") + k("ArrowDown") - k("KeyW") - k("ArrowUp");
        if (x || y) { const m = Math.hypot(x, y); a[0] = x / m; a[1] = y / m; }
        if (k("Space") || k("Enter")) b[0] = 1; if (k("KeyF") || k("ShiftRight")) b[7] = 1; if (k("KeyG")) { b[5] = 1; b[0] = 1; } if (k("KeyE") || k("ShiftLeft")) b[10] = 1;
        if (k("KeyQ") || k("KeyB")) b[6] = 1; if (k("KeyP") || k("Escape")) b[9] = 1; if (k("KeyZ")) a[2] = -1; if (k("KeyC")) a[2] = 1;
        const msg = JSON.stringify([a, b]), now = performance.now(); if (msg === last && now - lt < 250) return; last = msg; lt = now;
        try { L.conn.send({ t: "in", a, b }); } catch (e) { }
    }, 33);
}

/* ---------- úpravy herní obrazovky v online režimu ---------- */
function olStav() {
    const s = OL.st; if (!s) return "";
    if (s.finaleWinner) return "Sezóna skončila";
    if (s.ol.start == null) return OL.meta.owner === OL.user.uid ? "" : "Čeká se, až zakladatel spustí sezónu";
    return "Další zápas " + olKdy(olNext(s));
}
function olDecor() {
    const nav = document.querySelector(".nav-item") && document.querySelector(".nav-item").parentElement;
    document.querySelectorAll('[onclick*="simulateWholeSeason"],[onclick*="bapOpenWizard"],[onclick*="showBap"],[onclick*="showOnline"],[onclick*="exportSave"],[onclick*="importSaveClick"],[onclick*="resetSeason"],[onclick*="startDraftMode"],.mm-nav').forEach(e => e.remove());
    document.querySelectorAll("#sidebar-ui .nav-item").forEach(e => { if (/Uložit hru/.test(e.textContent)) e.remove(); });
    document.querySelectorAll("#app *").forEach(e => { if (!e.children.length && /^\s*režim\s*sezóny\s*$/i.test(e.textContent)) e.textContent = "ONLINE LIGA"; });
    document.querySelectorAll('[onclick*="startNextSeason"]').forEach(e => { e.removeAttribute("onclick"); e.textContent = "ZPĚT DO ONLINE 🌐"; e.onclick = () => olHub("home"); });
    if (nav && !nav.querySelector(".ol-nav")) {
        const box = document.createElement("div"); box.className = "ol-nav";
        const b = (ic, tx, fn) => { const e = document.createElement("button"); e.className = "nav-item"; e.innerHTML = '<span class="ic">' + ic + "</span>" + tx; e.onclick = fn; box.append(e); };
        const info = document.createElement("div"); info.className = "ol-info"; info.innerHTML = "<b>🌐 " + olEsc(OL.meta.name) + "</b><small>" + olEsc(olStav()) + "</small>"; box.append(info);
        b("🌐", "Online ligy", () => olHub("home"));
        if (OL.meta.owner === OL.user.uid) b("✉️", "Pozvat kamaráda", olInvite);
        b("🏠", "Hlavní menu", olOdejdi);      // uloží změny do ligy a načte hru znovu (offline uložení zůstane netknuté)
        nav.insertBefore(box, nav.firstChild);
    }
    const n = olPrichozi().length; document.querySelectorAll("#sidebar-ui .nav-item").forEach(e => { if (/Trhy a nabídky/.test(e.textContent) && !e.querySelector(".ol-pocet") && n) e.insertAdjacentHTML("beforeend", ' <b class="ol-pocet">' + n + "</b>"); });
}
function olPlayBtn() {
    const s = OL.st, own = OL.meta.owner === OL.user.uid, lv = s && s.ol.start != null ? olLiveMuj(s) : null;
    if (lv) return lv;
    if (s && s.ol.start == null && own) return '<button class="btn play-btn" style="background:#16a34a" onclick="olStart()">SPUSTIT SEZÓNU 🌐</button>';
    return '<div class="btn play-btn" style="background:#334155;cursor:default;line-height:1.25">' + olEsc(olStav()) + "</div>";
}
async function olStart() {
    if (!confirm("Spustit sezónu? První kolo se odehraje v nejbližší 20:00. Kamarády můžeš zvát i potom.")) return;
    try { const r = await olTx(s => { if (s.ol.start != null) throw new Error(OL_BEZ); const now = Date.now(), dn = olDen(now); s.ol.start = olAt(dn) - now > 30 * 6e4 ? dn : dn + 1; s.ol.day = 0; }); olView(r.m, r.s); olNote("Sezóna běží! První kolo " + olKdy(olNext(r.s)) + ".", 1); }
    catch (e) { if (e.message !== OL_BEZ) olNote("Nepovedlo se: " + e.message); else olReload(); }
}

/* ---------- kamarádi: seznam a nabídky výměn mezi lidmi ---------- */
const olPrichozi = () => OL.st && OL.st.ol ? (OL.st.ol.offers || []).filter(o => o.to === db.userTeam) : [];
function olNabHtml() {      // nabídky od kamarádů a pro kamarády, nad trhem hráčů
    const s = OL.st, me = db.userTeam, l = (s.ol.offers || []).filter(o => o.to === me || o.from === me); if (!l.length) return "";
    const pl = n => { for (const t in db.teams) { const p = db.teams[t].roster.find(q => q.n === n); if (p) return p; } return { n, p: "?", ovr: "?" }; }, pp = n => { const p = pl(n); return "<b>" + olEsc(p.n) + "</b> (" + p.p + ", " + Math.round(p.ovr) + ")"; };
    return `<div class="ol-nab"><h3>Nabídky s kamarády</h3>${l.map(o => { const k = o.to === me ? o.from : o.to; return `<div class="ol-off"><img src="${olEsc((db.teams[k] || {}).logo || "")}"><div>${o.to === me ? `<b>${olEsc(olJm(s.ol.hum[o.from]))}</b> (${olEsc(o.from)}) ti nabízí ${pp(o.give)}${o.cash ? " + " + kc(o.cash) : ""} za tvého ${pp(o.get)}` : `Nabízíš <b>${olEsc(olJm(s.ol.hum[o.to]))}</b> (${olEsc(o.to)}) ${pp(o.give)}${o.cash ? " + " + kc(o.cash) : ""} za ${pp(o.get)} · čeká na odpověď`}</div>${o.to === me ? `<button onclick="olOfferOk('${o.id}')">Přijmout</button><button class="pro" onclick="olProti('${o.id}')">Protinabídka</button><button class="ne" onclick="olOfferNe('${o.id}')">Odmítnout</button>${OL.proti === o.id ? `<div class="ol-proti">🔁 Píšeš protinabídku: dole uprav hráče nebo peníze a pošli ji. Původní nabídka se tím zamítne. <a href="#" onclick="OL.proti=null;olNabObnov(true);return false">zrušit</a></div>` : ""}` : `<button class="ne" onclick="olOfferNe('${o.id}')">Zrušit</button>`}</div>`; }).join("")}</div>`;
}
function olTrhKamos() {      // vybraný tým řídí kamarád: místo verdiktu počítače se posílá nabídka
    const sel = document.getElementById("trade-partner-select"), v = document.getElementById("trade-verdict"); if (!sel || !v) return;
    const uid = OL.st.ol.hum[sel.value], go = document.querySelector('#trade-box [onclick="submitUserTrade()"]'), vj = document.querySelector('#trade-box [onclick="vjZTrhu()"]');
    if (go) go.textContent = uid ? "POSLAT NABÍDKU KAMARÁDOVI 📨" : "ODESLAT NÁVRH VÝMĚNY 🔄"; if (vj) vj.style.display = uid ? "none" : "";
    const n = document.getElementById("trade-partner-name"); if (n) { const k = n.querySelector(".ol-kdo"); if (k) k.remove(); if (uid) n.insertAdjacentHTML("beforeend", '<span class="ol-kdo" style="display:flex;justify-content:center">' + OL_HLAVA + olEsc(olJm(uid)) + "</span>"); }
    if (!uid) return;
    const a = db.teams[db.userTeam].roster.find(p => p.n === (document.getElementById("trade-my-player") || {}).value), b = db.teams[sel.value].roster.find(p => p.n === (document.getElementById("trade-their-player") || {}).value);
    v.style.color = a && b && a.p !== b.p ? "#ef4444" : "#93c5fd";
    v.innerHTML = a && b && a.p !== b.p ? `Měnit jde jen hráče na stejné pozici (${a.p} za ${b.p}).` : `Tým řídí kamarád <b>${olEsc(olJm(uid))}</b>. Nabídka mu přijde a sám ji přijme nebo odmítne.`;
}
function olNabObnov(trh) { if (trh || document.getElementById("trade-box")) { const t = (document.getElementById("trade-partner-select") || {}).value; showTradeMarket(); const s = document.getElementById("trade-partner-select"); if (t && s && [...s.options].some(o => o.value === t)) { s.value = t; updateTradePartnerOptions(t); } } else render(); }
function olOzn(s, uid, text) {      // zpráva pro kamaráda, ukáže se mu, až ligu otevře (i když byl mezitím pryč)
    if (!uid) return; s.ol.ozn = s.ol.ozn || {}; const l = s.ol.ozn[uid] = s.ol.ozn[uid] || []; l.push({ id: olKod().slice(0, 8), t: text, at: Date.now() }); if (l.length > 20) l.splice(0, l.length - 20);
}
function olOznUkaz() {
    if (!OL.on || !OL.st || !OL.user || (typeof arc !== "undefined" && arc) || (OL.live && OL.live.zamek)) return;
    OL.oznVid = OL.oznVid || new Set(); const l = ((OL.st.ol.ozn || {})[OL.user.uid] || []).filter(x => !OL.oznVid.has(x.id)); if (!l.length) return;
    l.forEach(x => OL.oznVid.add(x.id));
    const pred = document.getElementById("ol-mod") && document.querySelector("#ol-mod .ol-ozn"), stare = pred ? pred.innerHTML : "";
    olModal(`<h2>Zprávy z ligy</h2><div class="ol-ozn">${stare}${l.map(x => `<p data-id="${x.id}">${x.t}<small>${new Date(x.at).toLocaleString("cs-CZ", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })}</small></p>`).join("")}</div><div class="ol-btns"><button class="go" onclick="olOznOk()">OK</button></div>`);
}
async function olOznOk() {
    const ids = [...document.querySelectorAll("#ol-mod .ol-ozn p[data-id]")].map(p => p.dataset.id), me = OL.user.uid; olModal();
    try { await olTx(s => { const l = (s.ol.ozn || {})[me]; if (!l || !l.some(x => ids.includes(x.id))) throw new Error(OL_BEZ); s.ol.ozn[me] = l.filter(x => !ids.includes(x.id)); }); } catch (e) { if (e.message !== OL_BEZ) console.error(e); }
}
async function olOfferNew() {
    const to = document.getElementById("trade-partner-select").value, give = document.getElementById("trade-my-player").value, get = document.getElementById("trade-their-player").value, cash = Math.max(0, Math.round(typeof tradeCashInput === "function" ? tradeCashInput() : 0)), msg = document.getElementById("trade-result-msg"), me = db.userTeam;
    const a = db.teams[me].roster.find(p => p.n === give), b = db.teams[to] && db.teams[to].roster.find(p => p.n === get), chyba = t => { msg.style.color = "#ef4444"; msg.innerText = t; };
    if (!a || !b) return chyba("Vyber oba hráče."); if (a.p !== b.p) return chyba("Měnit jde jen hráče na stejné pozici (" + a.p + " za " + b.p + ").");
    if (cash > db.club.cash) return chyba("Tolik peněz v klubu nemáš.");
    if ((OL.st.ol.offers || []).some(o => o.from === me && o.to === to && o.give === give && o.get === get)) return chyba("Tuhle nabídku už jsi poslal, čeká na odpověď.");
    const pr = OL.proti && (OL.st.ol.offers || []).find(o => o.id === OL.proti && o.to === me && o.from === to) ? OL.proti : null;
    try { const r = await olTx(s => { const pu = pr && (s.ol.offers || []).find(o => o.id === pr); if (pu) s.ol.offers = s.ol.offers.filter(o => o.id !== pr); s.ol.offers = (s.ol.offers || []).concat({ id: olKod().slice(0, 8), from: me, to, give, get, cash, at: Date.now() }); olOzn(s, s.ol.hum[to], pu ? `🔁 <b>${olEsc(OL.name)}</b> odpověděl na tvůj trejd (${olEsc(pu.give)} za ${olEsc(pu.get)}) <b>protinabídkou</b>: ${olEsc(give)}${cash ? " + " + kc(cash) : ""} za tvého ${olEsc(get)}. Najdeš ji v Trzích a nabídkách.` : `📨 <b>${olEsc(OL.name)}</b> ti poslal nabídku: ${olEsc(give)}${cash ? " + " + kc(cash) : ""} za tvého ${olEsc(get)}. Najdeš ji v Trzích a nabídkách.`); }); OL.proti = null; { const trh = !!document.getElementById("trade-box"); olView(r.m, r.s); olNabObnov(trh); } olNote("Nabídka odeslána. Kamarád ji uvidí v Trzích a nabídkách.", 1); }
    catch (e) { chyba("Nepovedlo se: " + e.message); }
}
function olProti(id) {      // protinabídka: otevře trh s kamarádem a předvyplní hráče z jeho nabídky (obráceně), pak se dá upravit a poslat
    const o = (OL.st.ol.offers || []).find(x => x.id === id && x.to === db.userTeam); if (!o) return;
    OL.proti = id; showTradeMarket(); const s = document.getElementById("trade-partner-select"); if (!s || ![...s.options].some(q => q.value === o.from)) return;
    s.value = o.from; updateTradePartnerOptions(o.from);
    const nast = (i, v) => { const e = document.getElementById(i); if (e && [...e.options].some(q => q.value === v)) e.value = v; };
    nast("trade-my-player", o.get); nast("trade-their-player", o.give); if (typeof updateTradeVerdict === "function") updateTradeVerdict();
    const b = document.getElementById("trade-box"); if (b) b.scrollIntoView({ behavior: "smooth", block: "center" });
}
async function olOfferNe(id) { if (OL.proti === id) OL.proti = null; try { const me = db.userTeam; const r = await olTx(s => { const o = (s.ol.offers || []).find(x => x.id === id); s.ol.offers = (s.ol.offers || []).filter(o => o.id !== id);
        if (o && o.to === me) olOzn(s, s.ol.hum[o.from], `❌ <b>${olEsc(OL.name)}</b> (${olEsc(o.to)}) <b>odmítl</b> tvůj trejd: ${olEsc(o.give)}${o.cash ? " + " + kc(o.cash) : ""} za ${olEsc(o.get)}.`);
        else if (o && o.from === me) olOzn(s, s.ol.hum[o.to], `↩️ <b>${olEsc(OL.name)}</b> zrušil nabídku: ${olEsc(o.give)} za tvého ${olEsc(o.get)}.`); }); { const trh = !!document.getElementById("trade-box"); olView(r.m, r.s); olNabObnov(trh); } } catch (e) { olNote("Nepovedlo se: " + e.message); } }
async function olOfferOk(id) {
    const uid = OL.user.uid; let spatne = null;
    try {
        const r = await olTx(s => {
            const o = (s.ol.offers || []).find(x => x.id === id); if (!o) throw new Error("Nabídka už neplatí.");
            if (s.ol.hum[o.to] !== uid) throw new Error("Nabídka není pro tebe.");
            const A = s.teams[o.from].roster, B = s.teams[o.to].roster, i = A.findIndex(p => p.n === o.give), j = B.findIndex(p => p.n === o.get);
            s.ol.offers = s.ol.offers.filter(x => x.id !== id); const kdo = s.ol.hum[o.from], neplati = d => { olOzn(s, kdo, `⚠️ Trejd s <b>${olEsc(OL.name)}</b> (${olEsc(o.to)}) <b>neproběhl</b>: ${d} (${olEsc(o.give)} za ${olEsc(o.get)})`); spatne = d; };
            if (i < 0 || j < 0) return neplati("hráč už v týmu není");
            const Uf = s.ol.U[kdo] || (s.ol.U[kdo] = olUdef()), Ut = s.ol.U[uid] || (s.ol.U[uid] = olUdef());
            if (o.cash && Uf.club.cash < o.cash) return neplati("na přihozené peníze už nebylo v klubu dost");
            const pa = A[i], pb = B[j]; A[i] = pb; B[j] = pa;
            olSwap(s, () => afterTrade(o.from, o.to, pa, pb));
            if (o.cash) { Uf.club.cash -= o.cash; Uf.club.spent += o.cash; Ut.club.cash += o.cash; Ut.club.earned += o.cash; }
            olOzn(s, kdo, `✅ <b>${olEsc(OL.name)}</b> (${olEsc(o.to)}) <b>přijal</b> tvůj trejd: ${olEsc(pa.n)}${o.cash ? " + " + kc(o.cash) : ""} odešel, <b>${olEsc(pb.n)}</b> je teď v tvém týmu.`);
            s.tradeLogs = [`🤝 <b>KAMARÁDI:</b> ${o.from} posílá <b>${pa.n}</b> do ${o.to} za <b>${pb.n}</b>${o.cash ? " + " + o.cash.toLocaleString("cs-CZ") + " Kč" : ""}`].concat(s.tradeLogs || []).slice(0, 60);
        });
        { const trh = !!document.getElementById("trade-box"); olView(r.m, r.s); olNabObnov(trh); } if (spatne) olNote("Výměna neproběhla: " + spatne + ". Nabídka je smazaná."); else olNote("Výměna proběhla!", 1);
    } catch (e) { olNote(e.message); const trh = !!document.getElementById("trade-box"); olReload().then(() => olNabObnov(trh)); }
}

/* ---------- pozvánky ---------- */
async function olKopiruj(b) {      // schránka: když ji prohlížeč nepustí, zkopíruje se označený text postaru
    const i = document.getElementById("ol-invurl"); if (!i) return; let ok = false;
    try { await navigator.clipboard.writeText(i.value); ok = true; } catch (e) { }
    if (!ok) try { i.focus(); i.select(); ok = document.execCommand("copy"); } catch (e) { }
    b.textContent = ok ? "Zkopírováno ✔" : "Označ odkaz a zkopíruj Ctrl+C"; if (!ok) { i.focus(); i.select(); }
}
async function olInvite() {
    if (OL.meta.owner !== OL.user.uid) return; const { F } = await olFb(), k = olKod();
    try { await F.setDoc(olRef("leagues", OL.lid, "inv", k), { by: OL.user.uid, used: null, ln: OL.meta.name, at: Date.now() }); }
    catch (e) { olNote("Pozvánku se nepodařilo vytvořit: " + e.message); return; }
    const doma = /^(localhost|127\.0\.0\.1|\[::1\]|)$/.test(location.hostname) || location.protocol === "file:";      // z počítače by odkaz vedl jen k tobě: pozvánka vždy míří na hru na GitHubu
    const url = (doma ? OL_WEB : location.origin + location.pathname) + "#pozvanka=" + OL.lid + "." + k;
    olModal(`<h2>Pozvánka do ligy</h2><p>Pošli tenhle odkaz jednomu kamarádovi. Jakmile ho použije, přestane platit, takže ho nemůže poslat dál. Pro dalšího kamaráda udělej novou pozvánku.</p>
        <input readonly id="ol-invurl" value="${olEsc(url)}" onclick="this.select()"><div class="ol-btns"><button onclick="olKopiruj(this)">Kopírovat odkaz</button><button class="ne" onclick="olModal()">Zavřít</button></div>`);
}

/* ---------- hlavní online obrazovka ---------- */
function olNote(t, ok) { try { mmNote(t, ok); } catch (e) { console.log(t); } }
function olVel(e) { let k = 1; try { k = Math.max(0.9, Math.min(1.4, uiMult())); } catch (x) { } e.style.setProperty("--olx", k); }
function olModal(html) { let m = document.getElementById("ol-mod"); if (!html) { if (m) m.remove(); return; } if (!m) { m = document.createElement("div"); m.id = "ol-mod"; document.body.append(m); } olVel(m); m.innerHTML = '<div class="ol-card">' + html + "</div>"; }
function olHubHide() { const h = document.getElementById("ol-hub"); if (h) h.remove(); olKlav(0); }
function olKlav(on) {      // hlavní menu pod online oknem nesmí reagovat na klávesy: šipky a Enter jdou online oknu
    if (typeof MM === "undefined") return;
    if (!on) { if (OL.k2s) { MM.k2 = OL.k2s.v; OL.k2s = null; } return; }
    if (OL.k2s) return; OL.k2s = { v: MM.k2 };
    MM.k2 = (c, r) => {
        if (!document.getElementById("ol-hub")) { olKlav(0); return MM.k2 ? MM.k2(c, r) : false; }
        const L = c === "ArrowLeft" || c === "KeyA", P = c === "ArrowRight" || c === "KeyD";
        if ((L || P) && OL.carKrok) { if (!r) OL.carKrok(L ? -1 : 1); return true; }
        if ((c === "Enter" || c === "NumpadEnter" || c === "Space") && !r) { const a = document.activeElement; if (a && a.tagName === "BUTTON" && a.closest("#ol-hub")) a.click(); else if (c !== "Space" && OL.carOk) OL.carOk(); return true; }
        return /^(Arrow\w+|Key[WASDXVY]|Enter|NumpadEnter|Space|Escape|Backspace)$/.test(c);
    };
}
function olChyba(e, kde) {      // chyba v online režimu: ukáže se na obrazovce (ne šedá obrazovka), aby šla poslat
    const m = e && (e.stack || e.message || e.reason) || String(e); console.error(e);
    let b = document.getElementById("ol-chyba"); if (!b) { b = document.createElement("div"); b.id = "ol-chyba"; document.body.append(b); }
    b.innerHTML = "<b>Chyba v online režimu" + (kde ? " (" + olEsc(kde) + ")" : "") + "</b> – udělej screenshot a pošli ho.<pre>" + olEsc(String(m).split("\n").slice(0, 6).join("\n")) + "</pre><button onclick=\"this.parentNode.remove()\">Zavřít</button>";
}
addEventListener("error", e => { if (OL.on || document.getElementById("ol-hub")) olChyba(e.error || e.message, (e.filename || "").split("/").pop() + ":" + e.lineno); });
addEventListener("unhandledrejection", e => { if (OL.on || document.getElementById("ol-hub")) olChyba(e.reason); });
function olCas(p, co, ms) { return Promise.race([p, new Promise((_, n) => setTimeout(() => n(new Error("nepovedlo se " + co + " (čekal jsem " + Math.round((ms || 20000) / 1000) + " s)")), ms || 20000))]); }      // nic nesmí čekat donekonečna
async function olOpen() { olHub("load"); try { await olAuth(); } catch (e) { OL.err = "Online se nepodařilo načíst. Jsi připojený k internetu? (" + e.message + ")"; olHub("err"); } }
async function olAuth() {
    const { A, F, auth } = await olCas(olFb(), "načíst Firebase");
    const u = await olCas(new Promise(r => { const x = A.onAuthStateChanged(auth, q => { x(); r(q); }); }), "zjistit přihlášení");
    OL.user = u; if (!u) { olHub("login"); return; }
    const p = await olCas(F.getDoc(olRef("users", u.uid)), "načíst tvoje herní jméno"); OL.name = p.exists() ? p.data().name : null;
    if (!OL.name) { olHub("name"); return; }
    if (OL.inv) { olHub("inv"); return; }
    await olCas(olLeagues(), "načíst seznam lig"); olHub("home");
}
async function olLogin() {      // jen vyskakovací okno: přesměrování na GitHubu nefunguje (prohlížeč zahodí přihlášení z cizí domény) a hra by skončila v menu
    const { A, auth } = OL.fb || await olFb(), pr = new A.GoogleAuthProvider(); pr.setCustomParameters({ prompt: "select_account" });
    const msg = document.getElementById("ol-msg"), ukaz = t => { if (msg) msg.innerHTML = t; else olNote(t); };
    ukaz("Otevírám přihlášení Google v novém okně…");
    try { await A.signInWithPopup(auth, pr); }
    catch (e) {
        const c = e.code || e.message || "";
        if (/popup-blocked/.test(c)) ukaz("Prohlížeč zablokoval přihlašovací okno. Povol vyskakovací okna pro tuhle stránku (ikona vpravo v adresním řádku) a klikni znovu na <b>Přihlásit přes Google</b>.");
        else if (/popup-closed|cancelled-popup/.test(c)) ukaz("Přihlašovací okno se zavřelo. Zkus to znovu.");
        else if (/unauthorized-domain/.test(c)) ukaz("Tahle adresa není povolená ve Firebase (Authentication → Settings → Authorized domains): <b>" + olEsc(location.hostname) + "</b>");
        else ukaz("Přihlášení se nepovedlo: " + olEsc(c));
        return;
    }
    await olAuth();
}
async function olLogout() { const { A, auth } = await olFb(); await A.signOut(auth); location.hash = ""; location.reload(); }
async function olSetName() {
    const el = document.getElementById("ol-name"), n = (el.value || "").trim().replace(/\s+/g, " "), msg = document.getElementById("ol-msg");
    if (!/^[\p{L}\p{N} _.\-]{3,16}$/u.test(n)) { msg.textContent = "Jméno musí mít 3 až 16 znaků: písmena, čísla, mezera, tečka, pomlčka."; return; }
    const { F, db: fdb } = await olFb(), uid = OL.user.uid, key = n.toLowerCase();
    try {
        await F.runTransaction(fdb, async tx => {
            const a = await tx.get(olRef("names", key)); if (a.exists() && a.data().uid !== uid) throw new Error("Tohle jméno už má někdo jiný.");
            if (!a.exists()) tx.set(olRef("names", key), { uid }); tx.set(olRef("users", uid), { name: n });
            if (OL.name && OL.name.toLowerCase() !== key) tx.delete(olRef("names", OL.name.toLowerCase()));      // staré jméno se uvolní
        });
        const stare = OL.name; OL.name = n;
        if (stare && stare !== n) {      // nové jméno i ve všech mých ligách
            try { await olLeagues(); for (const l of OL.leagues) await F.runTransaction(fdb, async tx => { const r = olRef("leagues", l.id), d = await tx.get(r); if (d.exists()) tx.update(r, { ["names." + uid]: n }); }); } catch (e) { console.error(e); }
            if (OL.meta && OL.meta.names) OL.meta.names[uid] = n; olNote("Jméno změněno na " + n + ".", 1);
        }
        await olAuth();
    } catch (e) { msg.textContent = e.message.includes("permission") ? "Tohle jméno už má někdo jiný." : e.message; }
}
async function olLeagues() {
    const { F, db: fdb } = await olFb(), q = await F.getDocs(F.query(F.collection(fdb, "leagues"), F.where("members", "array-contains", OL.user.uid)));
    OL.leagues = q.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.at || 0) - (a.at || 0));
}
async function olCreate() {
    const nm = (document.getElementById("ol-ln").value || "").trim().slice(0, 30), t = document.getElementById("ol-lt").value, msg = document.getElementById("ol-msg");
    if (nm.length < 3) { msg.textContent = "Napiš název ligy (aspoň 3 znaky)."; return; }
    msg.textContent = "Zakládám ligu…";
    try {
        const { F, db: fdb } = await olFb(), uid = OL.user.uid, s = olFresh(); s.ol.hum[t] = uid; s.ol.U[uid] = olUdef(); olDoEx(s, t);
        const ref = F.doc(F.collection(fdb, "leagues"));
        await F.setDoc(ref, { name: nm, owner: uid, members: [uid], teams: { [uid]: t }, names: { [uid]: OL.name }, v: 1, day: 0, done: false, at: Date.now(), s: await olPack(s) });
        await olEnter(ref.id);
    } catch (e) { console.error(e); msg.textContent = "Ligu se nepodařilo založit: " + e.message; }
}
async function olPryc(lid) {      // zakladatel ligu smaže, člen z ní odejde (jeho tým převezme počítač)
    const l = OL.leagues.find(x => x.id === lid); if (!l) return; const uid = OL.user.uid, own = l.owner === uid;
    if (!confirm(own ? `Opravdu smazat ligu „${l.name}“? Smaže se všem kamarádům a nejde to vrátit.` : `Opravdu odejít z ligy „${l.name}“? Tvůj tým převezme počítač a zpátky se dostaneš jen s novou pozvánkou.`)) return;
    try {
        const { F, db: fdb } = await olFb(), ref = olRef("leagues", lid);
        if (own) await F.deleteDoc(ref);
        else await F.runTransaction(fdb, async tx => {
            const d = await tx.get(ref); if (!d.exists()) return; const m = d.data(), s = await olUnpack(m.s), t = (m.teams || {})[uid];
            if (t && s.ol.hum[t] === uid) delete s.ol.hum[t]; delete s.ol.U[uid]; if (t) s.ol.offers = (s.ol.offers || []).filter(o => o.from !== t && o.to !== t);
            const teams = Object.assign({}, m.teams), names = Object.assign({}, m.names); delete teams[uid]; delete names[uid];
            tx.update(ref, { members: (m.members || []).filter(x => x !== uid), teams, names, s: await olPack(s), v: (m.v || 0) + 1, at: Date.now() });
        });
        if (OL.lid === lid && OL.on) { window.save = () => { }; olNote(own ? "Liga je smazaná." : "Odešel jsi z ligy.", 1); setTimeout(() => location.reload(), 900); return; }      // byl jsem v ní: čisté načtení, offline uložení zůstane netknuté
        olNote(own ? "Liga je smazaná." : "Odešel jsi z ligy.", 1); await olLeagues(); olHub("home");
    } catch (e) { console.error(e); olNote("Nepovedlo se: " + e.message); }
}
async function olEnter(lid) {
    olHub("load"); OL.lid = lid;
    try {
        const { F } = await olFb(), d = await olCas(F.getDoc(olRef("leagues", lid)), "načíst ligu"); if (!d.exists()) throw new Error("Liga neexistuje.");
        const m = d.data(), s = await olCas(olUnpack(m.s), "rozbalit data ligy"); OL.meta = m; OL.st = s;
        if (!OL.saveW) { const oS = window.save; OL.saveW = 1; window.save = function () { if (OL.live && OL.live.zamek) return; if (OL.on) return olSaveSoon(); return oS.apply(this, arguments); }; }      // v online se offline uložení nepřepíše
        olView(m, s); olListen(); if (db.userTeam) await olCas(olCatch(true), "dohrát zameškaná kola", 60000);
    } catch (e) { console.error(e); OL.err = "Ligu se nepodařilo otevřít: " + e.message; olHub("err"); }
}
async function olVyber(t) {
    const uid = OL.user.uid;
    try { const r = await olTx(s => { if (s.ol.hum[t]) throw new Error("Tenhle tým už má někdo jiný."); if (Object.values(s.ol.hum).includes(uid)) throw new Error("Tým už máš."); if (s.teams[t].league !== 1 && s.ol.start != null) throw new Error("Sezóna už běží, tým z 1. ligy už nemůže postoupit. Vyber tým z Extraligy."); olDoEx(s, t); s.ol.hum[t] = uid; s.ol.U[uid] = s.ol.U[uid] || olUdef(); return { ["teams." + uid]: t, ["names." + uid]: OL.name }; }); olView(r.m, r.s); olListen(); await olCatch(true); }
    catch (e) { olNote(e.message); olReload(); }
}
async function olJoin() {
    const [lid, k] = OL.inv.split("."), { F, db: fdb } = await olFb(), uid = OL.user.uid, msg = document.getElementById("ol-msg");
    try {
        const b = F.writeBatch(fdb); b.update(olRef("leagues", lid, "inv", k), { used: uid, at: Date.now() }); b.update(olRef("leagues", lid), { members: F.arrayUnion(uid), inv: k }); await b.commit();
        OL.inv = null; sessionStorage.removeItem("ol_inv"); await olEnter(lid);
    } catch (e) {
        console.error(e); const c = e.code || e.message || "";
        if (msg) msg.innerHTML = (/permission/.test(c) ? "Připojit se nepovedlo: pozvánka už byla použita, nebo ji zakladatel smazal. Požádej o novou." : "Připojit se nepovedlo.") + " <small>(" + olEsc(c) + ")</small>";
    }
}
async function olInvInfo() {
    const [lid, k] = (OL.inv || "").split("."), box = document.getElementById("ol-invbox"); if (!box) return;
    try {
        const { F } = await olFb(), d = await olCas(F.getDoc(olRef("leagues", lid, "inv", k)), "načíst pozvánku"); if (!d.exists()) throw new Error("x");
        const x = d.data(), uid = OL.user.uid;
        if (x.used && x.used !== uid) { box.innerHTML = "<p>Tahle pozvánka už byla použita (jiným účtem). Každá pozvánka jde použít jen jednou – požádej zakladatele ligy o novou.</p><button onclick=\"OL.inv=null;sessionStorage.removeItem('ol_inv');olLeagues().then(()=>olHub('home'))\">Pokračovat</button>"; return; }
        if (x.used === uid) { OL.inv = null; sessionStorage.removeItem("ol_inv"); olEnter(lid); return; }
        box.innerHTML = `<p>Byl jsi pozván do ligy <b>${olEsc(x.ln)}</b>.</p><button class="go" onclick="olJoin()">Připojit se</button> <button class="ne" onclick="OL.inv=null;sessionStorage.removeItem('ol_inv');olLeagues().then(()=>olHub('home'))">Teď ne</button><div id="ol-msg" class="ol-dim"></div>`;
    } catch (e) { console.error(e); box.innerHTML = "<p>Pozvánka neplatí." + (e.message && e.message !== "x" ? " <small class=\"ol-dim\">(" + olEsc(e.code || e.message) + ")</small>" : "") + "</p><button onclick=\"OL.inv=null;sessionStorage.removeItem('ol_inv');olLeagues().then(()=>olHub('home'))\">Pokračovat</button>"; }
}
// výběr týmu: přepínač se šipkami (klik, šipky na klávesnici). Obsazený tým je šedý s nápisem „obsazeno: jméno“.
const OL_CAR = `<div class="ol-car"><button class="ol-ar" data-d="-1" aria-label="Předchozí tým">‹</button><div class="ol-cur" id="ol-cur"></div><button class="ol-ar" data-d="1" aria-label="Další tým">›</button></div><div class="ol-dim" id="ol-pos" style="text-align:center"></div>`;
function olCar(h, scr) {
    const S = scr === "pick" ? OL.st : null, T = Object.keys(TEAMS_DATA), lg = t => S ? S.teams[t].league : (TEAMS_DATA[t].league || 1), list = [...T.filter(t => lg(t) === 1), ...T.filter(t => lg(t) !== 1)], n = list.length;
    const stav = t => S && S.ol.hum[t] ? "obsazeno: " + olJm(S.ol.hum[t]) : S && S.ol.start != null && lg(t) !== 1 ? "sezóna už běží, jde vybrat jen Extraliga" : "";
    let i = list.indexOf(OL.carT); if (i < 0 || (S && stav(list[i]))) i = Math.max(0, list.findIndex(t => !stav(t)));
    const cur = h.querySelector("#ol-cur"), pos = h.querySelector("#ol-pos"), vyb = h.querySelector("#ol-vyb");
    const draw = d => {
        const t = list[i], x = stav(t), ro = (S ? S.teams[t].roster : TEAMS_DATA[t].players) || [], av = p => { const l = ro.filter(q => q.p === p); return l.length ? Math.round(l.reduce((a, q) => a + q.ovr, 0) / l.length) : 0; }; OL.carT = t;
        cur.innerHTML = `<div class="ol-tm${x ? " off" : ""}${d > 0 ? " zp" : d < 0 ? " zl" : ""}"><img src="${olEsc(TEAMS_DATA[t].logo)}" alt=""><b>${olEsc(t)}</b><small>${lg(t) === 1 ? "Extraliga" : "1. liga · postoupí do Extraligy místo nejslabšího týmu počítače"}</small><div class="ol-st">ÚTO ${av("F")} · OBR ${av("D")} · BRA ${Math.max(0, ...ro.filter(q => q.p === "G").map(q => Math.round(q.ovr)))}</div>${x ? `<i>${olEsc(x)}</i>` : ""}</div>`;
        pos.textContent = (i + 1) + " / " + n;
        if (scr === "pick") { if (vyb) vyb.disabled = !!x; }
        else { const lt = h.querySelector("#ol-lt"), msg = h.querySelector("#ol-msg"); if (lt) lt.value = t; if (msg) msg.textContent = "Tvůj tým: " + t; }
    };
    const krok = d => { i = (i + d + n) % n; draw(d); };
    h.querySelectorAll(".ol-ar").forEach(b => b.onclick = () => krok(+b.dataset.d));
    if (vyb) vyb.onclick = () => { if (!stav(list[i])) olVyber(list[i]); };
    OL.carKrok = krok; OL.carOk = scr === "pick" ? () => { if (!stav(list[i])) olVyber(list[i]); } : null; draw(0);
}
addEventListener("keydown", e => {      // šipky vlevo/vpravo přepínají tým, Enter potvrdí (mimo psaní do políček)
    if (!document.getElementById("ol-cur") || !OL.carKrok || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target || {}).tagName || "")) return;
    if (e.code === "ArrowLeft" || e.code === "ArrowRight") { e.preventDefault(); OL.carKrok(e.code === "ArrowLeft" ? -1 : 1); }
    else if (e.code === "Enter" && OL.carOk) { e.preventDefault(); OL.carOk(); }
});
function olHub(scr) {
    OL.hs = scr; let h = document.getElementById("ol-hub"); if (!h) { h = document.createElement("div"); h.id = "ol-hub"; document.body.append(h); } olVel(h); olKlav(1);
    const zpet = OL.on && db.userTeam ? `<button class="ne" onclick="olHubHide()">Zpět do ligy</button>` : `<button class="ne" onclick="olOdejdi()">Zpět do menu</button>`, kdo = OL.user && OL.name ? `<div class="ol-who">${olEsc(OL.name)} · <a onclick="olHub('name')">změnit jméno</a> · <a onclick="olLogout()">odhlásit</a></div>` : "";
    let b = "";
    if (scr === "load") b = "<p class='ol-dim'>Načítám…</p>";
    else if (scr === "err") b = `<p>${olEsc(OL.err)}</p><button onclick="olOpen()">Zkusit znovu</button>`;
    else if (scr === "login") b = `<p>Online ligu hraješ s kamarády přes internet. Přihlas se svým Google účtem. Kamarádi uvidí jen tvoje herní jméno.</p><button class="go" onclick="olLogin()">Přihlásit přes Google</button><div id="ol-msg" class="ol-dim"></div>`, olFb().catch(() => { });
    else if (scr === "name") b = `<p>${OL.name ? "Napiš nové herní jméno. Změní se i ve všech tvých ligách." : "Vyber si herní jméno. Pod ním tě uvidí kamarádi v lize."}</p><input id="ol-name" maxlength="16" placeholder="Herní jméno" value="${olEsc(OL.name || "")}"><button class="go" onclick="olSetName()">Uložit jméno</button>${OL.name ? `<button class="ne" onclick="olAuth()">Zpět</button>` : ""}<div id="ol-msg" class="ol-dim"></div>`;
    else if (scr === "inv") { b = `<div id="ol-invbox"><p class="ol-dim">Načítám pozvánku…</p></div>`; setTimeout(olInvInfo, 0); }
    else if (scr === "home") {
        const me = OL.user.uid, li = OL.leagues.map(l => `<div class="ol-lgr"><button class="ol-lg" onclick="olEnter('${l.id}')"><img src="${olEsc((TEAMS_DATA[(l.teams || {})[me]] || {}).logo || "")}"><div><b>${olEsc(l.name)}</b><small>${olEsc((l.teams || {})[me] || "bez týmu")} · ${(l.members || []).length} ${(l.members || []).length === 1 ? "hráč" : (l.members || []).length < 5 ? "hráči" : "hráčů"} · ${l.done ? "dohráno" : (l.day || 0) + ". den"}${l.owner === me ? " · zakladatel" : ""}</small></div></button><button class="ne ol-lgx" onclick="olPryc('${l.id}')">${l.owner === me ? "Smazat" : "Opustit"}</button></div>`).join("");
        b = `<h3>Moje ligy</h3>${li || "<p class='ol-dim'>Zatím nejsi v žádné lize. Založ novou, nebo počkej na pozvánku od kamaráda.</p>"}
            <h3>Založit novou ligu</h3><p class="ol-dim">Jedna sezóna, kolo každý den ve ${OL_HOD}:00. Ty zveš kamarády, každý si vezme jeden tým, zbytek hraje počítač.</p>
            <input id="ol-ln" maxlength="30" placeholder="Název ligy"><input id="ol-lt" type="hidden">${OL_CAR}<div id="ol-msg" class="ol-dim">Vyber si tým.</div><button class="go" onclick="olCreate()">Založit ligu</button>`;
    }
    else if (scr === "pick") { const S = OL.st, vol = Object.keys(TEAMS_DATA).filter(t => !(S && S.ol.hum[t]) && !(S && S.ol.start != null && S.teams[t].league !== 1)); b = `<h3>Vyber si tým v lize ${olEsc(OL.meta ? OL.meta.name : "")}</h3><p class="ol-dim">Ostatní týmy řídí počítač. Hraje se jen Extraliga.</p>${OL_CAR}<button class="go" id="ol-vyb">Vybrat tento tým</button>`; }
    h.innerHTML = `<div class="ol-card ol-big"><div class="ol-top"><h1>ONLINE</h1>${kdo}</div>${b}<div class="ol-btns">${zpet}</div></div>`;
    if (h.querySelector("#ol-cur")) olCar(h, scr); else OL.carKrok = null;

}
async function olOdejdi() { if (OL.on) { clearTimeout(OL.pt); if (OL.pending) await olPush(); try { mmReload(); } catch (e) { location.reload(); } return; } olHubHide(); }

const OL_HLAVA = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#b3b3b3"/><circle cx="12" cy="9.3" r="4" fill="#fff"/><path d="M6.6 19.5v-2.6c0-2.3 2.4-4.1 5.4-4.1s5.4 1.8 5.4 4.1v2.6z" fill="#fff"/></svg>';
function olJmenovky() {      // pod tým, který řídí člověk, napíše jeho herní jméno
    if (!OL.on || !OL.st || !OL.meta || (typeof arc !== "undefined" && arc)) return; const H = OL.st.ol.hum, N = OL.meta.names || {};
    const root = document.getElementById("app") || document.body, w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), hit = [];
    for (let n = w.nextNode(); n; n = w.nextNode()) { const tx = n.nodeValue.trim(); if (!tx || !H[tx]) continue; const p = n.parentElement; if (!p || p.closest("select,option,button.ol-team,#ol-hub,#ol-mod,.ol-pan,.ol-kdo,svg")) continue; const nx = n.nextSibling; if ((nx && nx.classList && nx.classList.contains("ol-kdo")) || p.classList.contains("ol-kdo-w")) continue;
        if (!p.closest("td") && ![...p.childNodes].every(c => c === n || (c.nodeType === 3 && !c.nodeValue.trim()) || (c.nodeType === 1 && /^(IMG|BR|SVG)$/i.test(c.tagName)))) continue;      // uprostřed věty („X versus Y“) jmenovku nedávat, rozbila by řádek
        hit.push([n, H[tx]]); }
    hit.forEach(([n, uid]) => { const e = document.createElement("span"); e.className = "ol-kdo"; e.innerHTML = OL_HLAVA + olEsc(N[uid] || "hráč"); n.parentNode.insertBefore(e, n.nextSibling);
        const td = n.parentElement.closest("td"); if (td) {      // v tabulce se řádek nezvětší: jméno se vejde do okraje buňky pod názvem týmu
            td.classList.add("ol-kdo-td"); const rg = document.createRange(), z = n.nodeValue.length - n.nodeValue.trimStart().length; rg.setStart(n, z); rg.setEnd(n, n.nodeValue.length); const a = rg.getBoundingClientRect(), b = td.getBoundingClientRect();
            e.classList.add("abs"); e.style.left = Math.max(0, (a.left - b.left) / ((b.width / td.offsetWidth) || 1)) + "px";      // přepočet, když je stránka zmenšená/zvětšená
        } else {      // jinde: název týmu a pod ním jméno člověka
            const wr = document.createElement("span"); wr.className = "ol-kdo-w"; n.parentNode.insertBefore(wr, n); wr.append(n, e);
        }
    });
}
let olJT = 0; new MutationObserver(() => { if (!OL.on || olJT) return; olJT = setTimeout(() => { olJT = 0; try { olJmenovky(); } catch (e) { console.error(e); } }, 60); }).observe(document.documentElement, { childList: true, subtree: true });

/* ---------- napojení na hru ---------- */
(function () {
    const st = document.createElement("style"); st.textContent = `
#ol-hub,#ol-mod{position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 50% 0,#1e3a6e,#0b1220 70%);color:#e2e8f0;font:500 calc(max(16px, 1.15vw) * var(--olx,1))/1.45 system-ui,sans-serif;overflow:auto;padding:2vh 2vw;box-sizing:border-box}
#ol-mod{background:rgba(2,6,23,.78)}
.ol-card{background:rgba(15,23,42,.94);border:1px solid #334155;border-radius:1em;padding:1.4em 1.8em;max-width:38em;width:100%;box-shadow:0 1em 3em rgba(0,0,0,.5);max-height:100%;overflow:auto;box-sizing:border-box}
.ol-big{max-width:min(62em, 92vw)}.ol-top{display:flex;justify-content:space-between;align-items:center;gap:.6em}.ol-top h1{margin:0;font:italic 800 3em/1 "Bebas Neue",Oswald,sans-serif;letter-spacing:.04em;color:#fff}
.ol-who{font-size:.95em;color:#b8c4d6}.ol-who a{color:#fb923c;cursor:pointer;text-decoration:underline}
.ol-card h2{color:#fff;margin:.2em 0 .5em;font-size:1.6em}.ol-card h3{color:#fff;margin:1.1em 0 .45em;font-size:1.25em}.ol-card p{margin:.4em 0}.ol-dim{color:#b8c4d6;font-size:.9em;margin:.35em 0}
.ol-card input{width:100%;box-sizing:border-box;padding:.6em .75em;border-radius:.5em;border:1px solid #475569;background:#0f172a;color:#fff;font:inherit;margin:.35em 0}
.ol-card button{padding:.6em 1.1em;border:0;border-radius:.5em;background:#334155;color:#fff;font:700 1em system-ui,sans-serif;cursor:pointer;margin:.4em .4em 0 0}
.ol-card button.go{background:linear-gradient(135deg,#f97316,#ea580c)}.ol-card button.ne{background:#1e293b;border:1px solid #475569}.ol-card button:hover{filter:brightness(1.15)}
.ol-btns{margin-top:.9em;display:flex;flex-wrap:wrap}
.ol-teams{display:grid;grid-template-columns:repeat(auto-fill,minmax(8.5em,1fr));gap:.5em}
.ol-card .ol-team{display:flex;flex-direction:column;align-items:center;gap:.25em;margin:0;padding:.6em .4em;background:#1e293b;border:2px solid transparent;font-size:.8em;font-weight:600;line-height:1.2}
.ol-team img{width:3.6em;height:3.6em;object-fit:contain}.ol-card .ol-team.sel{border-color:#f97316;background:#3b2414}.ol-card .ol-team.off{opacity:.35;cursor:default}.ol-team i{font-size:.85em;color:#f87171}
.ol-card .ol-lg{display:flex;align-items:center;gap:.7em;width:100%;text-align:left;margin:.35em 0;padding:.6em .8em;background:#1e293b}
.ol-car{display:flex;align-items:center;gap:.6em;margin:.5em 0 .2em}.ol-card .ol-ar{margin:0;flex:none;width:1.9em;height:3.4em;font-size:1.5em;line-height:1;background:#1e293b;border:1px solid #475569;border-radius:.4em}
.ol-cur{flex:1;min-width:0;overflow:hidden}.ol-tm{display:flex;flex-direction:column;align-items:center;gap:.2em;padding:.6em .5em;border-radius:.8em;background:radial-gradient(circle at 50% 25%,#26407a,#111c33 75%);text-align:center}
.ol-tm img{width:6em;height:6em;object-fit:contain;filter:drop-shadow(0 .4em .6em rgba(0,0,0,.5))}.ol-tm b{font-size:1.4em;line-height:1.15;color:#fff}.ol-tm small{color:#b8c4d6;font-size:.85em}.ol-st{font-size:.95em;color:#fde68a;font-weight:700;letter-spacing:.03em}
.ol-tm.off{background:#151b26}.ol-tm.off img{filter:grayscale(1) brightness(1.1) contrast(.8);opacity:.45}.ol-tm.off b,.ol-tm.off .ol-st,.ol-tm.off small{color:#64748b}.ol-tm i{font-style:normal;color:#f87171;font-weight:700;font-size:1.05em}
.ol-tm.zp{animation:olzp .22s ease-out}.ol-tm.zl{animation:olzl .22s ease-out}@keyframes olzp{from{transform:translateX(25%);opacity:0}}@keyframes olzl{from{transform:translateX(-25%);opacity:0}}
.ol-card button:disabled{opacity:.4;cursor:default;filter:none}
.ol-lgr{display:flex;align-items:center;gap:.5em}.ol-lgr .ol-lg{flex:1}.ol-card button.ol-lgx{margin:0;flex:none;font-size:.85em}
.ol-lg img{width:2.6em;height:2.6em;object-fit:contain}.ol-lg b{display:block;font-size:1.1em}.ol-lg small{color:#b8c4d6;font-weight:500;font-size:.85em}
.ol-nav{margin-bottom:8px;padding-bottom:8px;border-bottom:1px solid rgba(148,163,184,.3)}.ol-info{padding:6px 10px 8px}.ol-info b{display:block}.ol-info small{display:block;opacity:.75;font-size:12px;line-height:1.3}
.ol-pan{max-width:900px;margin:0 auto;padding:26px 28px;box-sizing:border-box;background:linear-gradient(180deg,#1e2533,#161b26);border:1px solid rgba(148,163,184,.18);border-radius:18px;box-shadow:0 10px 30px rgba(0,0,0,.35);font-size:15px}
.ol-pan h2{text-align:center;margin:0 0 14px}.ol-pan h3{margin:18px 0 8px;font-size:13px;letter-spacing:.06em;text-transform:uppercase;color:#94a3b8}
.ol-pan .ol-form{max-width:none;grid-template-columns:1fr 1fr;gap:12px}.ol-pan .ol-form button,.ol-pan .ol-form #ol-o-msg{grid-column:1/-1}.ol-pan .ol-form label{font-size:12px;font-weight:700;text-transform:uppercase}
.ol-pan .ol-form select,.ol-pan .ol-form input{background:#0f172a;color:#e2e8f0;border:1px solid #334155;padding:10px;font-size:14px;text-transform:none;font-weight:500}.ol-pan .ol-form button{padding:12px;font-size:15px}.ol-row{display:flex;align-items:center;gap:10px;padding:8px;border-bottom:1px solid rgba(148,163,184,.3)}.ol-row img{width:34px;height:34px;object-fit:contain}.ol-row span{color:#94a3b8}.ol-row i{margin-left:auto;font-size:12px;color:#ea580c}
.ol-nab{max-width:900px;margin:0 auto 14px;font-size:14px}.ol-nab h3{margin:0 0 6px;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#94a3b8;text-align:center}
.ol-off{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 12px;background:#1e2533;border:1px solid rgba(148,163,184,.25);border-radius:12px;margin:6px 0}.ol-off img{width:38px;height:38px;object-fit:contain}.ol-off div{flex:1;min-width:220px}
.ol-off button{padding:9px 14px;border:0;border-radius:8px;background:#ea580c;color:#fff;font-weight:700;cursor:pointer}.ol-off button.ne{background:#64748b}.ol-off button.pro{background:#2563eb}.ol-off div.ol-proti{flex-basis:100%;min-width:0;color:#93c5fd;font-size:.92em}.ol-proti a{color:#cbd5e1;margin-left:6px}
.ol-pocet{margin-left:auto;background:#ea580c;color:#fff;border-radius:9px;padding:0 7px;font-size:11px;line-height:18px}
.ol-pan button{padding:9px 14px;border:0;border-radius:8px;background:#ea580c;color:#fff;font-weight:700;cursor:pointer}.ol-pan button.ne{background:#64748b}
.ol-form{display:grid;gap:8px;max-width:460px}.ol-form label{display:grid;gap:3px;font-size:13px;color:#94a3b8}.ol-form select,.ol-form input{padding:8px;border-radius:8px;border:1px solid #cbd5e1;font-size:14px}
.ol-kdo-w{display:inline-flex;flex-direction:column;align-items:center;vertical-align:middle;line-height:1.15;margin:0 .25em}
.ol-kdo{display:inline-flex;align-items:center;gap:.35em;margin:1px 0 0;font-size:.78em;font-weight:600;color:#fb923c;line-height:1.1;white-space:nowrap}.ol-kdo svg{width:1.25em;height:1.25em;flex:none}
#ol-live{position:fixed;inset:0;z-index:100001;display:flex;align-items:center;justify-content:center;background:rgba(2,6,23,.85);color:#e2e8f0;font:500 calc(max(16px, 1.15vw) * var(--olx,1))/1.45 system-ui,sans-serif;padding:2vh 2vw;box-sizing:border-box}
.ol-lv{position:fixed;inset:0;background:#000}.ol-lv video{width:100%;height:100%;object-fit:contain;background:#000;display:block}
.ol-lv-sb{position:absolute;top:12px;left:50%;transform:translateX(-50%);background:rgba(6,12,26,.88);padding:.25em 1.1em .35em;border-radius:.5em;text-align:center;pointer-events:none}.ol-lv-sb b{display:block;font-size:1.4em;letter-spacing:.05em}.ol-lv-sb span{display:block;font-size:.75em;color:#b8c4d6}
.ol-lv-m{position:absolute;left:0;right:0;bottom:38%;text-align:center;font-size:1.3em;font-weight:700;text-shadow:0 2px 8px #000;pointer-events:none}.ol-lv-m small{display:block;font-size:.65em;font-weight:500;margin-top:.5em}
.ol-lv-x{position:absolute;right:14px;top:14px;padding:.45em 1em;border:1px solid #475569;border-radius:.5em;background:rgba(15,23,42,.85);color:#fff;font:700 .8em system-ui,sans-serif;cursor:pointer}
#ol-chyba{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:100000;max-width:min(900px,94vw);background:#7f1d1d;color:#fff;border:2px solid #f87171;border-radius:12px;padding:12px 16px;font:14px/1.4 system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.5)}#ol-chyba pre{white-space:pre-wrap;font-size:12px;margin:8px 0;max-height:40vh;overflow:auto}#ol-chyba button{padding:6px 14px;border:0;border-radius:8px;background:#fff;color:#7f1d1d;font-weight:700;cursor:pointer}
.ol-ozn p{margin:.5em 0;padding:.6em .8em;background:rgba(148,163,184,.12);border-radius:.5em;line-height:1.4}.ol-ozn small{display:block;opacity:.6;font-size:.75em;margin-top:.2em}
.ol-kdo-td{position:relative}.ol-kdo.abs{position:absolute;bottom:1px;margin:0;font-size:.68em;pointer-events:none}.mnu-online{width:auto!important;padding:0 18px!important;font:800 calc(15px * var(--tx,1)) system-ui,sans-serif!important;letter-spacing:1px;gap:8px!important;display:flex!important;flex-direction:row!important;align-items:center!important;justify-content:center;background:linear-gradient(135deg,#f97316,#ea580c)!important;color:#fff!important;border-radius:999px!important}
.mnu-online svg{width:20px!important;height:20px!important;flex:none}`;
    document.head.append(st);
    const m = location.hash.match(/^#pozvanka=([\w-]+\.[\w-]+)/);
    if (m) { sessionStorage.setItem("ol_inv", m[1]); try { history.replaceState(null, "", location.pathname + location.search); } catch (e) { } }
    OL.inv = sessionStorage.getItem("ol_inv");
    addEventListener("hashchange", () => {      // pozvánka otevřená v už otevřené kartě (Safari stránku znovu nenačte)
        const h = location.hash.match(/^#pozvanka=([\w-]+\.[\w-]+)/); if (!h) return;
        sessionStorage.setItem("ol_inv", h[1]); OL.inv = h[1]; try { history.replaceState(null, "", location.pathname + location.search); } catch (e) { }
        if (OL.on) { if (confirm("Otevřel jsi pozvánku do jiné ligy. Přejít na ni?")) { window.save = () => { }; location.reload(); } return; }
        olOpen();
    });
    addEventListener("DOMContentLoaded", () => {
        const w = window, wrap = (k, f) => { const o = w[k]; if (typeof o === "function") w[k] = f(o); };
        wrap("render", o => function () { if (OL.on && !db.userTeam) return; const r = o.apply(this, arguments); if (OL.on) try { olDecor(); } catch (e) { console.error(e); } return r; });
        wrap("renderButton", o => function () { return OL.on ? olPlayBtn() : o.apply(this, arguments); });
        wrap("showTradeMarket", o => function () {
            const r = o.apply(this, arguments); if (!OL.on) return r; const sel = document.getElementById("trade-partner-select"); if (!sel) return r;
            [...sel.querySelectorAll("option")].forEach(op => { if (OL.st.ol.hum[op.value]) op.textContent = op.value + " (" + olJm(OL.st.ol.hum[op.value]) + ")"; });
            const bx = document.getElementById("trade-box"); if (bx) { const d = document.createElement("div"); d.id = "ol-trh-nab"; d.innerHTML = olNabHtml(); bx.parentNode.insertBefore(d, bx); }
            try { updateTradeVerdict(); tradeFit(); } catch (e) { }
            return r;
        });
        wrap("updateTradeVerdict", o => function () { const r = o.apply(this, arguments); if (OL.on) olTrhKamos(); return r; });
        wrap("submitUserTrade", o => function () { const sel = document.getElementById("trade-partner-select"); if (OL.on && sel && OL.st.ol.hum[sel.value]) return olOfferNew(); return o.apply(this, arguments); });
        wrap("vjZTrhu", o => function () { const sel = document.getElementById("trade-partner-select"); if (OL.on && sel && OL.st.ol.hum[sel.value]) { const m = document.getElementById("trade-result-msg"); if (m) { m.style.color = "#f59e0b"; m.innerText = "S kamarádem se nevyjednává přes počítač. Pošli mu nabídku, on ji přijme nebo odmítne."; } return; } return o.apply(this, arguments); });
        ["mmOdejit", "mmUloz", "mmStash", "mmOpen"].forEach(k => wrap(k, o => function () { if (OL.on) { olHub("home"); return; } return o.apply(this, arguments); }));
        wrap("menuDomu", o => function () { const r = o.apply(this, arguments); olMenuBtn(); return r; });
        olMenuBtn(); setTimeout(olMenuBtn, 500);
        if (OL.inv) setTimeout(olOpen, 1800);
    });
    function olMenuBtn() {
        {
            const nav = document.querySelector(".mnu-prof"); if (nav && !nav.querySelector(".mnu-online")) { const b = mmB("mnu-gear mnu-online", undefined, olOpen); b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" style="width:20px;height:20px"><path fill="currentColor" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm6.900 6h-2.950a15.700 15.700 0 0 0-1.380-3.560A8.030 8.030 0 0 1 18.900 8zM12 4.040c.830 1.200 1.480 2.530 1.910 3.960h-3.820A13.900 13.900 0 0 1 12 4.040zM4.260 14a8.200 8.200 0 0 1 0-4h3.380a16.500 16.500 0 0 0 0 4H4.260zm.820 2h2.950c.320 1.250.780 2.450 1.380 3.560A7.990 7.990 0 0 1 5.080 16zm2.950-8H5.080a7.990 7.990 0 0 1 4.330-3.560A15.700 15.700 0 0 0 8.030 8zM12 19.960A14.100 14.100 0 0 1 10.090 16h3.820A14.100 14.100 0 0 1 12 19.960zM14.340 14H9.660a14.700 14.700 0 0 1 0-4h4.680a14.700 14.700 0 0 1 0 4zm.250 5.560c.600-1.110 1.060-2.310 1.380-3.560h2.950a8.030 8.030 0 0 1-4.330 3.560zM16.360 14a16.500 16.500 0 0 0 0-4h3.380a8.200 8.200 0 0 1 0 4h-3.380z"/></svg>ONLINE'; b.title = "Online liga s kamarády"; nav.insertBefore(b, nav.firstChild); }
        }
    }
})();
