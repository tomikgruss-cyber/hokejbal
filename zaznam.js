/* ZÁZNAM v pauze: přehraje posledních 30 sekund hry (všichni hráči i míček) s ovládáním jako u videa:
   ⏯ stop/přehrát, ⏪ ⏩ přetáčení po 5 s, ‹ › po snímku (když stojí), rychlost, posuvník, ✕ zpět do pauzy.
   Používá stejné snímky jako opakování gólu (A.rec, 30 za sekundu). Hra se při přehrávání nemění,
   po zavření se všechno vrátí přesně tam, kde se pauzlo.
   Klávesy: mezerník/Enter stop, ← → 2 s (když stojí po snímku), ↑ ↓ rychlost, Esc/P zpět. Ovladač: A stop. */
(function () {
    const MAX = 900, RYCHL = [0.25, 0.5, 1, 2];
    const zapas = () => (typeof arc !== "undefined" ? arc : null);
    const Z = { stop: false, rI: 2, bar: null };

    function uloz(A) {
        const rec = A.rec, fr = rec && rec[rec.length - 1]; if (!fr) return;
        const z = A.zz = A.zz || []; if (z[z.length - 1] !== fr) { z.push(fr); if (z.length > MAX) z.splice(0, z.length - MAX); }
    }
    window.zzMa = () => { const A = zapas(); return !!(A && A.zz && A.zz.length >= 45 && !A.train); };
    window.zzStart = function () {
        const A = zapas(); if (!A || A.state !== "pause") return;
        if (!zzMa()) { A.banner = { text: "ZÁZNAM", sub: "zatím není co přehrát", t: 1.6 }; return; }
        const F = A.zz.slice(), obj = new Set(); F.forEach(f => f.sk.forEach(e => obj.add(e[0]))); A.T.forEach(T => { T.sk.forEach(q => obj.add(q)); obj.add(T.g); });
        const P = A.puck, poz = new Map(); obj.forEach(o => poz.set(o, { x: o.x, y: o.y, fx: o.fx, fy: o.fy, ph: o.ph, vx: o.vx, vy: o.vy }));
        A.zzS = { rp: A.rp, rpT: A.rpT, prev: A.prev, sel: A.menuSel, sk: A.T.map(T => T.sk), poz, ang: A.ang, zoom: A.zoom, rcam: A.rcam, pk: { owner: P.owner, x: P.x, y: P.y, vx: P.vx, vy: P.vy } };
        A.rp = { frames: F, ti: 0, zz: true, rip: true, slow: false, cap: "", tm: "" }; A.rpT = 0; A.zoom = 0; A.banner = null;
        A.rcam = typeof arcScr === "function" ? arcScr(F[0].p[0], F[0].p[1]) : A.rcam; A.zzPlay = true; A.state = "replay";
        Z.stop = false; Z.skok = true; lista(true);
    };
    function konec() {
        const A = zapas(), S = A && A.zzS; lista(false); if (!S) return; A.zzPlay = false; A.zzS = null;
        A.T.forEach((T, i) => { T.sk = S.sk[i]; }); S.poz.forEach((v, o) => Object.assign(o, v));
        Object.assign(A.puck, S.pk); A.rp = S.rp; A.rpT = S.rpT; A.ang = S.ang; A.zoom = S.zoom; A.rcam = S.rcam; A.prev = S.prev; A.menuSel = S.sel; A.state = "pause"; A.stateT = 1;
    }
    const delka = A => (A.rp.frames.length - 1) / 30;
    function posun(s) { const A = zapas(); if (!A || !A.zzPlay) return; A.rpT = Math.max(0, Math.min(delka(A), A.rpT + s)); Z.skok = true; obnov(); }
    function prepni() { const A = zapas(); if (!A || !A.zzPlay) return; if (!Z.stop && A.rpT >= delka(A) - 0.01) { Z.stop = true; } else if (Z.stop && A.rpT >= delka(A) - 0.01) { A.rpT = 0; Z.skok = true; Z.stop = false; } else Z.stop = !Z.stop; obnov(); }
    function rychl(d) { Z.rI = Math.max(0, Math.min(RYCHL.length - 1, Z.rI + d)); obnov(); }

    function krok(dt) {
        const A = zapas(), R = A.rp, F = R.frames, n = F.length, L = delka(A);
        if (!Z.stop) { A.rpT += dt * RYCHL[Z.rI]; if (A.rpT >= L) { A.rpT = L; Z.stop = true; } }
        const fi = A.rpT * 30, i0 = Math.max(0, Math.min(n - 1, Math.floor(fi))), i1 = Math.min(n - 1, i0 + 1), k = Math.max(0, Math.min(1, fi - i0)), a = F[i0], b = F[i1];
        A.T.forEach(T => { T.sk = a.sk.map(e => e[0]).filter(o => !o.goalie && o.ti === T.ti && o !== T.g); });      // na ledě jsou ti, kdo tam tehdy byli (i po střídání)
        const v = Z.stop ? 0 : 30;      // stojí-li záznam, hráči nebruslí na místě
        a.sk.forEach((e, j) => {
            const o = e[0], e2 = b.sk[j] && b.sk[j][0] === o ? b.sk[j] : e;
            o.x = e[1] + (e2[1] - e[1]) * k; o.y = e[2] + (e2[2] - e[2]) * k; o.vx = (e2[1] - e[1]) * v; o.vy = (e2[2] - e[2]) * v;
            const fx = e[3] + (e2[3] - e[3]) * k, fy = e[4] + (e2[4] - e[4]) * k, m = Math.hypot(fx, fy) || 1; o.fx = fx / m; o.fy = fy / m; o.ph = e[5];
        });
        const P = A.puck; P.owner = null; P.x = a.p[0] + (b.p[0] - a.p[0]) * k; P.y = a.p[1] + (b.p[1] - a.p[1]) * k; P.vx = (b.p[0] - a.p[0]) * v; P.vy = (b.p[1] - a.p[1]) * v; A.ang = a.p[2];
        if (A.rcam && typeof arcScr === "function") { const q = arcScr(P.x, P.y), r = Z.skok ? 1 : Math.min(1, dt * 5); A.rcam.x += (q.x - A.rcam.x) * r; A.rcam.y += (q.y - A.rcam.y) * r; }
        Z.skok = false; obnov();
    }

    /* ---------- ovládací lišta ---------- */
    function css() {
        if (document.getElementById("zz-css")) return; const s = document.createElement("style"); s.id = "zz-css";
        s.textContent = "#zz-bar{position:fixed;left:50%;bottom:calc(14px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:2147483100;display:flex;flex-direction:column;gap:8px;width:min(720px,94vw);padding:10px 14px 12px;border-radius:16px;background:rgba(8,15,30,.88);border:1.5px solid rgba(250,204,21,.55);box-shadow:0 10px 40px rgba(0,0,0,.6);font-family:Oswald,'Arial Narrow',sans-serif;color:#e2e8f0;touch-action:none;user-select:none;-webkit-user-select:none}" +
            "body.zz-on :has(> #arc-pause){visibility:hidden!important}#zz-bar .r{display:flex;align-items:center;gap:8px}#zz-bar .t{font-size:15px;min-width:92px;text-align:center;font-variant-numeric:tabular-nums}" +
            "#zz-bar input{flex:1;accent-color:#facc15;height:26px;margin:0}" +
            "#zz-bar button{flex:0 0 auto;min-width:48px;height:44px;padding:0 10px;border:0;border-radius:12px;background:#334155;color:#fff;font:600 17px Oswald,'Arial Narrow',sans-serif;cursor:pointer}" +
            "#zz-bar button:active{transform:scale(.94)}#zz-bar .pp{min-width:64px;background:#ca8a04;font-size:20px}#zz-bar .x{background:#b91c1c;margin-left:auto}#zz-bar .sp{min-width:62px;background:#1e40af}" +
            "#zz-bar .lb{font-size:13px;color:#fde68a;letter-spacing:.5px;margin-right:4px}" +
            "@media (max-height:430px){#zz-bar{bottom:6px;padding:6px 10px 8px;gap:4px}#zz-bar button{height:38px;min-width:42px;font-size:15px}}";
        document.head.append(s);
    }
    function lista(on) {
        document.body.classList.toggle("zz-on", !!on); if (!on) { if (Z.bar) { Z.bar.remove(); Z.bar = null; } return; }
        css(); if (Z.bar) Z.bar.remove();
        const el = document.createElement("div"); el.id = "zz-bar";
        const b = (t, cls, fn, tip) => { const q = document.createElement("button"); q.textContent = t; if (cls) q.className = cls; if (tip) q.title = tip; q.addEventListener("click", e => { e.stopPropagation(); fn(); }); return q; };
        const r1 = document.createElement("div"), r2 = document.createElement("div"); r1.className = r2.className = "r";
        const sl = document.createElement("input"); sl.type = "range"; sl.min = 0; sl.max = 1000; sl.value = 0;
        sl.addEventListener("input", () => { const A = zapas(); if (!A || !A.zzPlay) return; A.rpT = delka(A) * sl.value / 1000; Z.skok = true; Z.drz = true; });
        sl.addEventListener("change", () => { Z.drz = false; });
        const t = document.createElement("span"); t.className = "t";
        const lb = document.createElement("span"); lb.className = "lb"; lb.textContent = "● ZÁZNAM";
        r1.append(lb, sl, t);
        const pp = b("⏸", "pp", prepni, "Stop / přehrát (mezerník)"), sp = b("1×", "sp", () => { Z.rI = (Z.rI + 1) % RYCHL.length; obnov(); }, "Rychlost (↑ ↓)");
        r2.append(b("⏮", "", () => posun(-99), "Na začátek"), b("⏪ 5", "", () => posun(-5), "5 s zpět"), b("‹", "", () => { Z.stop = true; posun(-1 / 30); }, "O snímek zpět"), pp, b("›", "", () => { Z.stop = true; posun(1 / 30); }, "O snímek dál"), b("5 ⏩", "", () => posun(5), "5 s dál"), sp, b("✕ Zpět", "x", konec, "Zpět do pauzy (Esc)"));
        el.append(r1, r2); ["pointerdown", "touchstart", "mousedown"].forEach(k => el.addEventListener(k, e => e.stopPropagation(), { passive: true }));
        document.body.append(el); Z.bar = el; Z.sl = sl; Z.t = t; Z.pp = pp; Z.sp = sp; obnov();
    }
    function obnov() {
        const A = zapas(); if (!Z.bar || !A || !A.zzPlay) return; const L = delka(A), z = Math.max(0, L - A.rpT);
        if (!Z.drz) Z.sl.value = String(Math.round(A.rpT / (L || 1) * 1000));
        const tx = "−" + z.toFixed(1).replace(".", ",") + " s"; if (Z.t.textContent !== tx) Z.t.textContent = tx;
        const p = Z.stop ? "▶" : "⏸"; if (Z.pp.textContent !== p) Z.pp.textContent = p;
        const r = String(RYCHL[Z.rI]).replace(".", ",") + "×"; if (Z.sp.textContent !== r) Z.sp.textContent = r;
    }

    addEventListener("keydown", e => {
        const A = zapas(); if (!A || !A.zzPlay) return; const c = e.code, sh = e.shiftKey;
        if (c === "Space" || c === "Enter" || c === "NumpadEnter" || c === "KeyK") { if (!e.repeat) prepni(); }
        else if (c === "ArrowLeft" || c === "KeyJ") Z.stop ? posun(sh ? -1 : -1 / 30) : posun(-2);
        else if (c === "ArrowRight" || c === "KeyL") Z.stop ? posun(sh ? 1 : 1 / 30) : posun(2);
        else if (c === "ArrowUp") rychl(1); else if (c === "ArrowDown") rychl(-1);
        else if (c === "Home") posun(-99);
        else if (c === "Escape" || c === "Backspace" || c === "KeyP") { if (!e.repeat) konec(); }
        else return;
        e.preventDefault(); e.stopImmediatePropagation();
    }, true);
    addEventListener("keyup", e => { const A = zapas(); if (A && A.zzPlay) e.stopImmediatePropagation(); }, true);

    addEventListener("DOMContentLoaded", () => {
        const w = window, wrap = (k, f) => { const o = w[k]; if (typeof o === "function") w[k] = f(o); };
        wrap("arcRecordTick", o => function () { const r = o.apply(this, arguments), A = zapas(); if (A && !A.headless && !A.zzPlay) uloz(A); return r; });
        wrap("arcReplayStep", o => function (dt) { const A = zapas(); if (A && A.zzPlay) return krok(dt); return o.apply(this, arguments); });
        wrap("arcSkip", o => function () { const A = zapas(); if (A && A.zzPlay) { prepni(); return true; } return o.apply(this, arguments); });      // klepnutí do hřiště / A na ovladači = stop
        wrap("arcTogglePause", o => function () { const A = zapas(); if (A && A.zzPlay) { konec(); return; } return o.apply(this, arguments); });
        setInterval(() => { const A = zapas(); if (Z.bar && (!A || !A.zzPlay || A.state !== "replay")) { if (A && A.zzPlay) konec(); else lista(false); } }, 300);
    });
})();
