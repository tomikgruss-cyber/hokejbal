/* =====================================================================
   VYJEDNÁVÁNÍ O TREJDU
   Otevírá se z trejdů a z nabídky, která přijde od soupeře. Částka m je v Kč: kladná = platíš ty, záporná = platí oni.
   Každý klub má povahu (jak nízko půjde) a trpělivost (kolik nabídek snese). Povaha i trpělivost platí do dalšího kola.
   ===================================================================== */
const VJ_POVAHY = [
    { n: "Tvrdý vyjednavač", k: 0.975, t: 3 },
    { n: "Férový obchodník", k: 0.96, t: 4 },
    { n: "Vstřícný manažer", k: 0.94, t: 5 }
];
/* ---------- jak klub přemýšlí ----------
   tradeK vrátí, kolikrát víc než hodnotu hráče klub chce, a důvody. Čísla jdou tady upravit. */
const TRADE_AI = { zaklad: 0.95, rival: 0.15, liga: 0.25, hvezda: 0.12, dvojka: 0.06, lavicka: -0.05, bezMista: 0.12, potreba: -0.06, kapitan: 0.05, titul: 0.05, novy: 0.15 };
const TRADE_MIST = { G: 1, D: 2, F: 3 };      // kolik hráčů na pozici hraje v základu
function tradeTeam(p) { return Object.keys(db.teams).find(t => db.teams[t].roster.includes(p)) || ""; }
function tradeRank(team, p, bez) { return db.teams[team].roster.filter(q => q !== p && q !== bez && q.p === p.p && q.ovr > p.ovr).length; }      // 0 = nejlepší na své pozici
function tradeRiv(a, b) { try { const r = window.rivOf ? rivOf(a, b) : null; return r ? r.lv : 0; } catch (e) { return 0; } }
function tradeK(my, their) {
    const C = TRADE_AI, team = tradeTeam(their), me = db.userTeam, why = []; let k = C.zaklad; if (!team || team === me) return { k, why }; const add = (n, t) => { k += n; if (t) why.push({ n, t }); };
    const lv = tradeRiv(team, me), mist = TRADE_MIST[their.p] || 3, r = tradeRank(team, their), rm = tradeRank(team, my, their);
    if (lv) add(C.rival * lv, "rival");
    if (db.teams[team].league === 1 && db.teams[me].league === 2) add(C.liga, "nechce do 1. ligy");
    if (r === 0) add(C.hvezda, their.p === "G" ? "jednička v brance" : "hvězda týmu"); else if (r === 1 && their.p !== "G") add(C.dvojka, "opora týmu"); else if (r >= mist) add(C.lavicka, "sedí na lavičce");
    if (r < mist && rm >= mist) add(C.bezMista, "tvůj hráč by tam nehrál"); else if (r >= mist && rm < mist) add(C.potreba, "tvého hráče potřebují");
    if (their.cap) add(C.kapitan, "kapitán");
    if (r < mist && db.currentRound > 3) { const i = leagueTable(db.teams[team].league).indexOf(team); if (i >= 0 && i < 3) add(C.titul, "hrají o titul"); }
    if (their.trd && their.trd.y === db.seasonYear && db.currentRound - their.trd.r < 4) add(C.novy, "zrovna ho získali");
    return { k: Math.max(0.85, Math.min(1.75, k)), why };
}
function tradeWhy(my, their) { return tradeK(my, their).why.map(w => `${w.t} ${w.n > 0 ? "+" : "−"}${Math.round(Math.abs(w.n) * 100)} %`).join(" · "); }
// výměna mezi dvěma soupeři: rivalové si hráče skoro nedávají, hvězda se neprodává jen tak a nikdo neplatí za náhradníka
function tradeAiOk(t1, t2, p1, p2, cash) {
    if (Math.random() < 0.3 * tradeRiv(t1, t2)) return false; const m = TRADE_MIST[p1.p] || 3;
    if (cash && (tradeRank(t2, p1, p2) >= m || (tradeRank(t1, p1) === 0 && Math.random() < 0.7))) return false;
    return tradeRank(t2, p1, p2) < m || tradeRank(t1, p2, p1) < m;
}
// které kluby se o tvého hráče přihlásí: první ty, kterým by nejvíc pomohl
function tradeSuitors(p, teams) {
    const me = db.userTeam, m = TRADE_MIST[p.p] || 3;
    return teams.filter(t => Math.random() >= 0.3 * tradeRiv(t, me) && !(db.teams[t].league === 1 && db.teams[me].league === 2 && Math.random() < 0.8)).map(t => ({ t, s: Math.max(0, m - tradeRank(t, p)) / m + Math.random() })).sort((a, b) => b.s - a.s).map(x => x.t);
}

let VJ = null;
const vjZa = a => a[Math.floor(Math.random() * a.length)], vjKolo = () => db.seasonYear + ":" + db.currentRound, vj5 = n => Math.round(n / 5000) * 5000;
// paměť jednání pro tohle kolo: zavření okna ani obnovení stránky trpělivost nevrátí
function vjMem(team, name) {
    if (!db.vj || db.vj.r !== vjKolo()) db.vj = { r: vjKolo(), d: {} };
    const k = team + "|" + name; return db.vj.d[k] || (db.vj.d[k] = { t: VJ_POVAHY[hashStr(team + ":gm") % 3].t, a: {}, o: {} });
}
function vjKonec(team, name) { return !!(db.vj && db.vj.r === vjKolo() && db.vj.d[team + "|" + name] && db.vj.d[team + "|" + name].x); }
// od kolika klub začíná a kam až je ochotný jít
function vjMeze(team, my, their, cash) {
    const V = VJ_POVAHY[hashStr(team + ":gm") % 3], mv = tradeValue(my), tv = tradeValue(their), K = tradeKof(my, their), k = K * (V.k + (hashStr(team + their.n + vjKolo()) % 5 - 2) / 200), bud = Math.floor(tradeBudget(team) / 5000) * 5000;
    if (cash) return { ask: -cash, min: -Math.min(bud, vj5(cash * (1.15 + (hashStr(team + my.n + vjKolo()) % 30) / 100))) };
    const need = tradeCashNeed(my, their); if (need > 0) return { ask: need, min: Math.max(0, tradeRound((tv * k - mv) * TRADE_KC)) };
    const m = vj5((tv * Math.max(1, K) * 1.02 - mv) * TRADE_KC); return { ask: 0, min: m < 0 ? Math.max(m, -bud) : 0 };
}
// náhradník z tvého týmu, se kterým by klub chtěl jen výměnu kus za kus
function vjNahrada(my, their) {
    const v = tradeValue(their), ok = p => { const q = tradeValue(p) / (v * tradeKof(p, their)); return q >= 0.99 && q <= 1.35; }; return db.teams[db.userTeam].roster.filter(p => p !== my && p.p === their.p && !p.loan && !p.bap && ok(p)).sort((a, b) => tradeValue(a) - tradeValue(b))[0] || null;
}
function vjOtevri(team, myName, theirName, cash) {
    const my = db.teams[db.userTeam].roster.find(p => p.n === myName), their = db.teams[team] && db.teams[team].roster.find(p => p.n === theirName); if (!my || !their || my.p !== their.p) return;
    const M = vjMem(team, theirName), z = vjMeze(team, my, their, cash || 0), key = myName + (cash ? "*" : ""), tv = tradeValue(their);
    if (M.a[key] === undefined) M.a[key] = z.ask;
    VJ = { team, my, their, cash: cash || 0, key, M, min: Math.min(z.min, M.a[key]), slaby: z.min > tradeCashMax(their), n: vjNahrada(my, their), log: [], done: false };
    VJ.hi = Math.max(0, Math.floor(Math.min(db.club.cash, tradeCashMax(their)) / 5000) * 5000);
    VJ.hi = Math.min(VJ.hi, Math.max(50000, vj5(M.a[key] * 1.3)));
    VJ.lo = Math.max(-Math.floor(tradeBudget(team) / 5000) * 5000, Math.min(0, cash ? -vj5(cash * 2) : vj5((tv * 0.8 - tradeValue(my)) * TRADE_KC)));
    const a = M.a[key];
    VJ.m = Math.max(VJ.lo, Math.min(VJ.hi, M.o[key] !== undefined ? M.o[key] : a));
    vjRekni(M.x ? "S tebou už o něm tohle kolo nemluvíme. Zkus to příště." : VJ.slaby ? `${my.n} nám za ${their.n} nestačí, ani s penězi.${VJ.n ? ` Ale za ${VJ.n.n} bychom si plácli hned.` : ""}` : cash ? `Za ${my.n} dáme ${their.n} a k tomu ${kc(-a)}. Co ty na to?` : a > 0 ? vjZa([`${their.n} není zadarmo. Chceme k tomu ${kc(a)}.`, `${my.n} je fajn, ale ${kc(a)} k němu přihodit musíš.`]) : a < 0 ? `Dáme ti k tomu ${kc(-a)}.` : `Kus za kus bereme. ${my.n} za ${their.n}.`);
    const w = M.x || cash || VJ.slaby && VJ.n ? null : tradeK(my, their).why.filter(q => q.n > 0).sort((p, q) => q.n - p.n)[0], T = { rival: "Rivalům hráče jen tak nedáváme.", "nechce do 1. ligy": "Z Extraligy se mu do 1. ligy nechce.", "jednička v brance": "Je to naše jednička v brance.", "hvězda týmu": "Je to naše hvězda.", "opora týmu": "Je to opora našeho týmu.", "tvůj hráč by tam nehrál": `${my.n} by se k nám do sestavy nedostal.`, "kapitán": "Je to náš kapitán.", "hrají o titul": "Hrajeme o titul a potřebujeme ho.", "zrovna ho získali": "Zrovna jsme ho získali." };
    if (w && T[w.t]) VJ.log[0].t = T[w.t] + " " + VJ.log[0].t;
    vjKresli();
}
function vjRekni(t, ja) { VJ.log.push({ t, ja }); if (VJ.log.length > 4) VJ.log.shift(); }
function vjCastka(m) { return m > 0 ? `Přihodíš ${kc(m)}` : m < 0 ? `Chceš od nich ${kc(-m)}` : "Bez doplatku"; }
function vjPodminka(a) { return a > 0 ? `zaplatíš ${kc(a)}` : a < 0 ? `dostaneš ${kc(-a)}` : "kus za kus"; }
function vjPosun(m) { if (!VJ) return; VJ.m = Math.max(VJ.lo, Math.min(VJ.hi, vj5(m))); const s = document.getElementById("vj-sl"), t = document.getElementById("vj-sum"); if (s) s.value = VJ.m; if (t) t.textContent = vjCastka(VJ.m); }
function vjNabidni() {
    const J = VJ; if (!J || J.done || J.M.x || J.slaby) return; const M = J.M, m = J.m, a = M.a[J.key], last = M.o[J.key];
    vjRekni(m > 0 ? `Dám ${J.my.n} a ${kc(m)}.` : m < 0 ? `Dám ${J.my.n}, ale chci k tomu ${kc(-m)}.` : `${J.my.n} za ${J.their.n}, bez peněz.`, true);
    if (m >= a) { vjDohoda(m); return; }
    M.o[J.key] = m; const size = Math.max(5000, a - J.min), drzost = J.min - m > tradeValue(J.their) * TRADE_KC * 0.15, stejne = last !== undefined && m <= last;
    if (M.t > 0 && !drzost && m >= J.min && Math.random() < 0.12 + 0.55 * (m - J.min) / size) { vjDohoda(m); return; }
    if (M.t <= 0) { M.x = 1; vjRekni("Řekli jsme poslední slovo. Končíme, hodně štěstí."); save(); vjKresli(); return; }
    M.t = Math.max(0, M.t - (drzost ? 2 : 1)); let b = a;
    if (!drzost && !stejne) b = Math.max(J.min, vj5(a - (a - Math.max(m, J.min)) * 0.45)); M.a[J.key] = b;
    const co = b > 0 ? `chceme ${kc(b)}` : b < 0 ? `dáme ti ${kc(-b)}` : "jen kus za kus";
    if (M.t === 0) vjRekni(`Poslední slovo: ${co}. Ber, nebo nech být.`);
    else if (drzost) vjRekni(vjZa(["To myslíš vážně? Takhle se bavit nebudeme.", "Tohle je skoro urážka. Zkus to znovu a pořádně."]));
    else if (stejne) vjRekni("Tohle už jsme slyšeli. Musíš se pohnout i ty.");
    else if (b < a) vjRekni(b < 0 ? `Dobře, trochu přidáme, ${co}.` : vjZa([`Dobře, trochu slevíme. Teď ${co}.`, `Jdeme ti naproti, ${co}.`, `Je to blíž, ale ještě ne. Pořád ${co}.`]));
    else vjRekni(b > 0 ? `Níž už nejdeme, ${co}.` : b < 0 ? `Víc už nedáme. Platí, že ${co}.` : "Nic k tomu nepřidáme, jen kus za kus.");
    save(); vjKresli();
}
function vjPrijmi() { const J = VJ; if (J && !J.done && !J.M.x && !J.slaby) vjDohoda(J.M.a[J.key]); }
function vjDejJineho() { const J = VJ; if (!J || J.done || J.M.x || !J.n) return; J.my = J.n; vjDohoda(0); }
function vjDohoda(m) {
    const J = VJ, A = db.teams[db.userTeam].roster, B = db.teams[J.team].roster, i = A.indexOf(J.my), j = B.indexOf(J.their); if (i < 0 || j < 0) return;
    if (m > 0 && m > db.club.cash) { vjRekni("Na to nemáš v pokladně dost peněz."); vjKresli(); return; }
    A[i] = J.their; B[j] = J.my; afterTrade(db.userTeam, J.team, J.my, J.their); if (m > 0) tradePay(db.userTeam, J.team, m); else tradePay(J.team, db.userTeam, -m);
    (db.tradeLogs = db.tradeLogs || []).unshift(`💬 <b>VYJEDNANÝ TREJD:</b> <b>${J.my.n}</b> (${Math.round(J.my.ovr)}) jde do ${J.team} za <b>${J.their.n}</b> (${Math.round(J.their.ovr)})${m > 0 ? ", doplatek " + kc(m) : m < 0 ? ", k tomu dostáváš " + kc(-m) : ""}`); if (db.tradeLogs.length > 40) db.tradeLogs.length = 40;
    J.done = true; J.res = `${J.their.n} je tvůj! ${m > 0 ? "Zaplaceno " + kc(m) + "." : m < 0 ? "Do pokladny přišlo " + kc(-m) + "." : "Bez doplatku."}`; vjRekni(vjZa(["Platí, plácneme si.", "Dohodnuto. Dobrý obchod.", "Beru. Těšilo mě."])); save(); vjKresli();
}
function vjZavri() {
    const J = VJ; if (!J) return; VJ = null; closeTradeModal(); if (document.getElementById("trade-box")) { const c = document.getElementById("trade-my-player").value; showTradeMarket(); document.getElementById("trade-partner-select").value = J.team; updateTradePartnerOptions(J.team); const s = (id, v) => { const e = document.getElementById(id); if ([...e.options].some(o => o.value === v)) e.value = v; }; if (!J.done) { s("trade-my-player", c); s("trade-their-player", J.their.n); } updateTradeVerdict(); } else render();
}
function vjZTrhu() {
    const v = i => document.getElementById(i).value, t = v("trade-partner-select"), a = v("trade-my-player"), b = v("trade-their-player"), m = document.getElementById("trade-result-msg"); if (!t || !a || !b) return;
    const x = db.teams[db.userTeam].roster.find(p => p.n === a), y = db.teams[t].roster.find(p => p.n === b); if (x.p !== y.p) { m.style.color = "#ef4444"; m.innerText = `Vyber hráče na stejné pozici (${x.p} za ${y.p} nejde).`; return; } m.innerText = ""; vjOtevri(t, a, b);
}
function vjKresli() {
    const J = VJ, M = J.M, V = VJ_POVAHY[hashStr(J.team + ":gm") % 3], a = M.a[J.key], box = document.getElementById("modal-container"), zije = !J.done && !M.x && !J.slaby, stav = J.done ? "vj-ok" : M.x ? "vj-no" : "";
    const hrac = (p, t, lab) => `<div class="vj-p"><small>${lab}</small><img src="${formatFileName(p.n)}" alt="" onerror="this.onerror=null;this.src='hraci/default.jpg'"><b>${p.n}</b><span>${p.p} · ${Math.round(p.ovr)} OVR · hodnota ${Math.round(tradeValue(p))}</span></div>`;
    box.innerHTML = `<div class="trade-modal-overlay"><div class="vj ${stav}" role="dialog" aria-label="Vyjednávání">
        <div class="vj-h"><img src="${db.teams[J.team].logo}" alt=""><div><b>${J.team}</b><small>${V.n}</small></div><div class="vj-t"><small>Trpělivost</small><span>${Array.from({ length: V.t }, (_, i) => `<i class="${i < M.t && !M.x ? "on" : ""}"></i>`).join("")}</span></div></div>
        <div class="vj-r">${hrac(J.my, db.userTeam, "Dáváš")}<div class="vj-s">⇄</div>${hrac(J.their, J.team, "Dostáváš")}</div>
        ${J.done ? "" : `<div class="vj-w">${tradeWhy(J.my, J.their)}</div>`}
        <div class="vj-l">${J.log.map(q => `<div class="${q.ja ? "ja" : ""}">${q.t}</div>`).join("")}</div>
        ${zije ? `<div class="vj-o"><b id="vj-sum">${vjCastka(J.m)}</b><div><button type="button" onclick="vjPosun(VJ.m - 5000)" aria-label="Ubrat 5 000">−</button><input id="vj-sl" type="range" min="${J.lo}" max="${J.hi}" step="5000" value="${J.m}" oninput="vjPosun(+this.value)" aria-label="Doplatek"><button type="button" onclick="vjPosun(VJ.m + 5000)" aria-label="Přidat 5 000">+</button></div><small>V pokladně máš ${kc(db.club.cash)}</small></div>` : ""}
        ${J.done ? `<div class="vj-res">${J.res}</div>` : ""}
        <div class="vj-b">${zije ? `<button type="button" class="hl" onclick="vjNabidni()">Nabídnout</button>${a <= db.club.cash || a <= 0 ? `<button type="button" onclick="vjPrijmi()">Přijmout: ${vjPodminka(a)}</button>` : ""}` : ""}${!J.done && !M.x && J.n && (J.slaby || a > 0) ? `<button type="button" onclick="vjDejJineho()">Dát radši ${J.n.n} (${Math.round(J.n.ovr)}), bez peněz</button>` : ""}<button type="button" onclick="vjZavri()">${J.done ? "Hotovo" : M.x ? "Zavřít" : "Odejít"}</button></div>
    </div></div>`;
    const f = box.querySelector(".vj-b button"); if (f) f.focus({ preventScroll: true });
}
addEventListener("keydown", e => { if (VJ && e.code === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); vjZavri(); } }, true);
{
    const s = document.createElement("style"); s.textContent = `
    .vj { zoom: calc(var(--ui-z, 1) * 1.15); width: min(94%, 680px); max-height: calc(96vh / (var(--ui-z, 1) * 1.15)); overflow-y: auto; box-sizing: border-box; padding: 22px 26px; border-radius: 16px; background: linear-gradient(180deg, #12224a, #080f22); border: 1px solid rgba(148,163,184,.28); color: #fff; box-shadow: 0 30px 80px rgba(0,0,0,.6); text-align: left; animation: modalPop .25s ease-out; }
    .vj.vj-ok { border-color: #22c55e; } .vj.vj-no { border-color: #ef4444; } .vj small { color: #B8C4D6; font-size: 13px; }
    .vj-h { display: flex; align-items: center; gap: 12px; } .vj-h > img { width: 46px; height: 46px; object-fit: contain; } .vj-h b { display: block; font-size: 19px; line-height: 1.2; } .vj-t { margin-left: auto; text-align: right; } .vj-t span { display: flex; gap: 5px; justify-content: flex-end; margin-top: 5px; }
    .vj-t i { width: 18px; height: 7px; border-radius: 4px; background: rgba(255,255,255,.16); } .vj-t i.on { background: #FFC400; }
    .vj-r { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin: 16px 0; } .vj-p { flex: 1; min-width: 0; text-align: center; } .vj-p img { display: block; width: 84px; height: 84px; margin: 6px auto; border-radius: 50%; object-fit: cover; object-position: top; background: #1c2f5c; } .vj-p b { display: block; font-size: 18px; } .vj-p span { font-size: 14px; color: #B8C4D6; } .vj-s { font-size: 30px; color: #FFC400; }
    .vj-l { display: flex; flex-direction: column; gap: 7px; min-height: 92px; justify-content: flex-end; } .vj-l div { align-self: flex-start; max-width: 82%; padding: 9px 14px; border-radius: 14px 14px 14px 3px; background: rgba(255,255,255,.1); font-size: 16px; line-height: 1.35; } .vj-l div.ja { align-self: flex-end; border-radius: 14px 14px 3px 14px; background: #1d4ed8; }
    .vj-o { margin-top: 16px; text-align: center; } .vj-o > b { font-size: 22px; } .vj-o > div { display: flex; align-items: center; gap: 12px; margin: 8px 0 4px; } .vj-o input { flex: 1; min-width: 0; height: 28px; accent-color: #FFC400; cursor: pointer; } .vj-o button { width: 42px; height: 42px; border: 0; border-radius: 50%; background: rgba(255,255,255,.12); color: #fff; font-size: 24px; line-height: 1; cursor: pointer; }
    .vj-w { margin: -6px 0 12px; text-align: center; font-size: 13px; color: #FFC400; }
    .vj-res { margin-top: 14px; padding: 12px; border-radius: 10px; background: rgba(34,197,94,.16); color: #86efac; font-size: 18px; font-weight: 700; text-align: center; }
    .vj-b { display: flex; flex-wrap: wrap; gap: 10px; justify-content: center; margin-top: 18px; } .vj-b button { padding: 13px 20px; border: 0; border-radius: 10px; background: rgba(255,255,255,.13); color: #fff; font-size: 16px; font-weight: 700; cursor: pointer; } .vj-b button.hl { background: #FFC400; color: #0b1224; } .vj button:hover { filter: brightness(1.2); } .vj button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }`;
    s.textContent += " body.phone .vj { zoom: .72; width: 96%; max-height: calc(96vh / .72); padding: 18px 16px; }"; document.head.appendChild(s);
}
