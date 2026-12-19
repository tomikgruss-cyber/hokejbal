/* =====================================================================
   ALL-STAR GAME: druhá část (patří k allstar.js)
   1. hlasy fanoušků   2. hráči za stupni vítězů   3. náhodní soupeři
   4. přesné přihrávky a rychlopalba   5. animace před každou disciplínou
   ===================================================================== */

/* ---------- 1. hlasy fanoušků ----------
   Každý fanoušek je samostatný hlas: vlastní výška, samohláska a chvíle, kdy zakřičí. Připraví se jednou na pozadí. */
const AsHl = { c: null, jas: [], hej: null, tl: null, t: -9 }, AS_SAMO = { i: [310, 2250, 2950, 3600], e: [570, 1850, 2600, 3500], a: [840, 1300, 2650, 3500], o: [520, 900, 2500, 3300], u: [340, 720, 2400, 3300] };
const AS_POKRIK = [["i", "e"], ["i", "o"], ["u", "a"], ["e", "e"], ["a", "a"], ["o", "o"], ["u", "u"], ["e", "i"]];
function asHlas(c, vl, cil, t, d, f0, sl, v, hej) {      // jeden výkřik: hrtan (bohatá vlna) a čtyři rezonance, které dělají samohlásku
    const R = Math.random, o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(), l = c.createOscillator(), m = c.createGain(), n = hej ? 0.05 : 0.09 + R() * 0.1; o.setPeriodicWave(vl);
    o.frequency.setValueAtTime(f0 * 0.78, t); o.frequency.linearRampToValueAtTime(f0 * 1.16, t + n + 0.1); o.frequency.linearRampToValueAtTime(f0 * (0.98 + R() * 0.12), t + d * 0.6); o.frequency.linearRampToValueAtTime(f0 * 0.72, t + d);
    l.frequency.value = 4.5 + R() * 3; m.gain.value = f0 * (0.012 + R() * 0.02); l.connect(m); m.connect(o.frequency); p.pan.value = R() * 1.7 - 0.85;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + n); g.gain.setValueAtTime(v * 0.9, t + d * 0.62); g.gain.linearRampToValueAtTime(0.0001, t + d);
    const a = AS_SAMO[sl[0]], b = AS_SAMO[sl[1]], k = 0.9 + R() * 0.28; [1, 0.75, 0.4, 0.2].forEach((z, i) => { const f = c.createBiquadFilter(), q = c.createGain(); f.type = "bandpass"; f.Q.value = [6, 10, 12, 12][i]; f.frequency.setValueAtTime(a[i] * k, t); f.frequency.linearRampToValueAtTime(b[i] * k, t + (hej ? 0.2 : 0.16 + R() * 0.14)); q.gain.value = z; o.connect(f); f.connect(q); q.connect(g); });
    g.connect(p); p.connect(cil); o.start(t); l.start(t); o.stop(t + d + 0.02); l.stop(t + d + 0.02);
}
async function asHlasyPriprav() {
    const c = arsCtx(), OC = window.OfflineAudioContext; if (!c || !OC || AsHl.c === c) return; AsHl.c = c; const R = Math.random, sr = 32000;
    const delej = async (s, f) => {
        const q = new OC(2, sr * s, sr), re = new Float32Array(48), im = new Float32Array(48); for (let i = 1; i < 48; i++) im[i] = 1 / Math.pow(i, 1.05); const vl = q.createPeriodicWave(re, im), su = q.createGain(), od = q.createConvolver(), og = q.createGain(), ib = q.createBuffer(2, sr * 1.1, sr);
        for (let h = 0; h < 2; h++) { const d = ib.getChannelData(h); let y = 0; for (let i = 0; i < d.length; i++) { y += ((R() * 2 - 1) - y) * 0.35; d[i] = y * Math.exp(-i / sr * 5.5); } } od.buffer = ib; og.gain.value = 0.5; su.connect(q.destination); su.connect(od); od.connect(og); og.connect(q.destination); f(q, vl, su);
        const b = await q.startRendering(); let m = 0; for (let h = 0; h < 2; h++) b.getChannelData(h).forEach(v => { m = Math.max(m, Math.abs(v)); }); for (let h = 0; h < 2; h++) { const d = b.getChannelData(h); for (let i = 0; i < d.length; i++) d[i] *= 0.9 / (m || 1); } return b;
    }, vyska = () => R() < 0.62 ? 165 + R() * 130 : 300 + R() * 210;
    try {
        { const n = sr * 4, b = c.createBuffer(2, n, sr);      // potlesk: čtyřicet lidí, každý tleská svým tempem
            for (let k = 0; k < 44; k++) { const tp = 0.2 + R() * 0.09, l = 0.3 + R() * 0.7, pn = R(), f = 900 + R() * 1500, w = 2 * Math.PI * f / sr; for (let t = R() * tp; t < 3.96; t += tp * (0.93 + R() * 0.14)) { const z = Math.floor(t * sr), a = l * (0.7 + R() * 0.3); let y1 = 0, y2 = 0; for (let i = 0; i < 560 && z + i < n; i++) { const x = (R() * 2 - 1) * Math.exp(-i / 70), y = x + 2 * 0.86 * Math.cos(w) * y1 - 0.74 * y2; y2 = y1; y1 = y; b.getChannelData(0)[z + i] += y * a * (1 - pn) * 0.09; b.getChannelData(1)[z + i] += y * a * pn * 0.09; } } } AsHl.tl = b; }
        for (let k = 0; k < 2; k++) AsHl.jas.push(await delej(6, (q, vl, su) => { for (let i = 0; i < 42; i++) { const f = vyska(); let t = R() * 0.5; while (t < 4.6) { const d = 0.6 + R() * 1.3; asHlas(q, vl, su, t, d, f * (0.94 + R() * 0.12), AS_POKRIK[Math.floor(R() * AS_POKRIK.length)], 0.12 + R() * 0.2); t += d + 0.1 + R() * 1.1; } } }));
        AsHl.hej = await delej(5, (q, vl, su) => { for (let k = 0; k < 7; k++) for (let i = 0; i < 26; i++) asHlas(q, vl, su, 0.05 + k * 0.66 + R() * 0.06, 0.3 + R() * 0.1, vyska(), ["e", "i"], 0.15 + R() * 0.15, 1); });
    } catch (e) { console.warn("[allstar] hlasy", e); }
}
function asZvuk(b, k, t, o) { const c = AsHl.c, s = c.createBufferSource(), g = c.createGain(), z = Object.assign({ d: b.duration, r: 1, loop: false, a: 0.06, e: 0.7 }, o); s.buffer = b; s.loop = z.loop; s.playbackRate.value = z.r; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(k, t + z.a); g.gain.setValueAtTime(k, t + Math.max(z.a, z.d - z.e)); g.gain.linearRampToValueAtTime(0.0001, t + z.d); s.connect(g); g.connect(AsRev.g); s.start(t, z.loop ? Math.random() * b.duration : 0); s.stop(t + z.d + 0.05); }
// lidé křičí, tleskají a pískají; k = síla, dur = vteřiny, jen = "tl" jenom potlesk, "hej" skandování
function asRev(k, dur, jen) {
    const A = arc; if (!A || A.headless || !arsOn() || (A.train && A.train.mute)) return;
    try {
        const c = arsCtx(); if (!c) return; if (AsRev.c !== c) { const g = c.createGain(), q = c.createDynamicsCompressor(); q.threshold.value = -5; q.ratio.value = 14; q.attack.value = 0.004; q.release.value = 0.15; g.connect(q); q.connect(c.destination); AsRev.c = c; AsRev.g = g; } asRevHlas(0.02); if (AsHl.c !== c) { asHlasyPriprav(); return; }
        const t = c.currentTime + 0.02, R = Math.random; AsHl.t = A.time; if (AsHl.tl) asZvuk(AsHl.tl, 0.75 * k, t + 0.1, { loop: true, d: dur, a: 0.5, e: dur * 0.45 }); if (jen === "tl") return;
        if (jen === "hej") { if (AsHl.hej) asZvuk(AsHl.hej, 1.1 * k, t); return; }
        if (AsHl.jas.length) for (let s = 0, i = Math.floor(R() * 2); s < dur - 1; s += 3.6, i++) asZvuk(AsHl.jas[i % AsHl.jas.length], 1.25 * k * (s ? 0.8 : 1), t + s, { r: 0.95 + R() * 0.1, d: Math.min(5.8, dur - s), a: s ? 0.9 : 0.05, e: 1.4 });
        for (let i = 0; i < dur * k; i++) { const s = t + 0.2 + R() * dur * 0.7, d = 0.3 + R() * 0.4, o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(2000 + R() * 500, s); o.frequency.linearRampToValueAtTime(2700 + R() * 600, s + d); g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(0.05, s + 0.04); g.gain.exponentialRampToValueAtTime(0.0001, s + d); o.connect(g); g.connect(AsRev.g); o.start(s); o.stop(s + d + 0.02); }
    } catch (e) { console.warn("[allstar] zvuk", e); }
}
addEventListener("DOMContentLoaded", () => {
    const w = (n, f) => { const o = window[n]; if (typeof o === "function") window[n] = function () { return f.call(this, o, arguments); }; };
    w("arsRoar", (o, a) => { if (!asOn()) return o.apply(null, a); if (arc.time - AsHl.t > 0.6) asRev(0.5, 3); });      // v All-Star místo šumu křičí lidé
    w("arsFx", (o, a) => { if (!(asOn() && a[0] === "claps")) return o.apply(null, a); if (arc.time - AsHl.t > 0.6) asRev(0.5, 2.6, "tl"); });
    w("arsCrowdTick", (o, a) => { o.apply(null, a); if (asOn() && _arsCrowd && arc.state !== "pause") _arsCrowd.g.gain.setTargetAtTime(arc.train.ph === "cer" ? 0.1 : 0.3, _arsCtx.currentTime, 0.15); });
});

/* ---------- 2. ostatní hráči stojí při vyhlášení za stupni a tleskají ----------
   Postavy se staví po jedné už u posledních výsledků, aby se vyhlášení nezaseklo. */
function asRada(A, dt) {
    const K = A.train, R = arc3dDebug, P = R.api, G = R.asG; if (!G) return; if (!G.rd || G.rk !== K) { asRadaOff(G, R); G.rk = K; G.rd = []; const l = asCelk(K).slice(3); G.rq = l.map((x, i) => ({ x, i })); G.rn = l.length; R.bench.splice(0).forEach(b => { const q = b.as && G.rq.findIndex(z => z.x === b.as); if (b.as && q >= 0) { const z = G.rq.splice(q, 1)[0]; b.i = z.i; G.rd.push(b); } else P.dropFig(b.f); }); }
    const cer = K.ph === "cer"; G.rf = (G.rf || 0) + 1; if (G.rq.length && (cer || G.rf % 4 === 0)) { const z = G.rq.shift(), o = { p: z.x.p, ti: z.x.vt, x: 0, y: 0, vx: 0, vy: 0, fx: 0, fy: 1 }, f = P.makeFig(o, A.colors[z.x.vt], "p", z.x.vt); f.mesh.castShadow = f.helm.castShadow = false; G.rd.push({ f, o, u: 0, as: z.x, i: z.i }); }
    const nr = Math.ceil(G.rn / 14), vr = Math.ceil(G.rn / nr), kr = R.q ? 2 : 4; G.rd.forEach((b, j) => {
        b.f.g.visible = cer; if (!cer) return; b.u += dt; if (b.ok && (j + G.rf) % kr) return; const r = b.i % nr, s = Math.floor(b.i / nr), n = Math.min(vr, Math.ceil((G.rn - r) / nr)), q = s - (n - 1) / 2, x = q * 1.0 + (q < 0 ? -0.35 : 0.35) + (r % 2 ? 0.3 : -0.1), zz = -2.5 - r * 1.05 + Math.abs(q) * 0.07;      // uprostřed zůstává ulička, kudy jde vítěz
        if (!b.ok) { b.ok = 1; b.o.act = { k: "clap", t0: -Math.random() * 9, on: 1 }; b.f.ak = "clap"; b.f.aw = 1; } const v = K.cer.t > 13.5 && b.i % 4 === 1; if (v !== b.v) { b.v = v; b.o.act = { k: v ? "cheer" : "clap", t0: -Math.random() * 9, on: 1 }; }
        P.seat(b.f, x, 0, zz, -Math.atan2(2 - zz, -x * 0.6)); P.animate(b.f, b.o, A, { swT: 0, fl: 0, fall: 0, wind: 0 }, Math.min(0.1, Math.max(b.u, 0.001))); b.u = 0; b.f.bones[P.BI.stk].scale.setScalar(0.001); b.f.bones[P.BI.bld].scale.setScalar(0.001);
    });
}
function asRadaOff(G, R) { if (G.rd) G.rd.forEach(b => R.api.dropFig(b.f)); G.rd = G.rq = G.rk = null; }

/* ---------- 3. náhodní soupeři: z jednoho týmu můžou být až tři ---------- */
function asNahodni(C, n, sk) {
    const kolik = n.length - (C.j ? 2 : 1), po = { [C.t]: 1 }, u = new Set([asN({ n: C.p })]), out = []; if (C.j) { po[C.j.t] = (po[C.j.t] || 0) + 1; u.add(asN({ n: C.j.p })); } for (let i = 0; i < 3000 && out.length < kolik; i++) { const t = n[Math.floor(Math.random() * n.length)]; if ((po[t] || 0) >= 3 || Math.random() < 0.35 * (po[t] || 0)) continue; const l = sk(t).slice(0, 8), p = l[Math.floor(Math.random() * l.length)]; if (!p || u.has(asN(p))) continue; u.add(asN(p)); po[t] = (po[t] || 0) + 1; out.push({ t, p: p.n }); } return out;
}

/* ---------- 4a. přesné přihrávky: kolem hráče je osm malých branek, vždycky svítí jedna ---------- */
const AS_PRIH = { n: 10, r: 205, h: 17 };
function asPrihHriste(K) { const g = Array.from({ length: 8 }, (_, i) => { const a = i * Math.PI / 4; return { a, x: ARC.CX + Math.cos(a) * AS_PRIH.r, y: ARC.CY + Math.sin(a) * AS_PRIH.r }; }), s = []; while (s.length < AS_PRIH.n) { const k = Math.floor(Math.random() * 8); if (k !== s[s.length - 1]) s.push(k); } K.pr = { g, s }; }      // pořadí branek je pro všechny stejné
const asPrihC = K => K.pr.g[K.pr.s[Math.min(K.gi, K.pr.s.length - 1)]], asUhel = a => Math.atan2(Math.sin(a), Math.cos(a));
function asPas() {
    const A = arc, K = A.train, s = K.me, P = A.puck; if (P.owner !== s || K.wait > 0) return; let a = Math.atan2(s.fy, s.fx), b = null, bd = 0.42; K.pr.g.forEach(g => { const d = Math.abs(asUhel(g.a - a)); if (d < bd) { bd = d; b = g; } }); if (b) a = b.a;
    a += (Math.random() + Math.random() - 1) * (1.5 + (99 - Math.min(99, s.ovr)) * 0.2) * Math.PI / 180 * (1 - 0.4 * Math.max(psV(s, "passer"), psV(s, "playmaker"))); A.wd = null; P.owner = null; P.x = P.px = s.x + Math.cos(a) * 15; P.y = P.py = s.y + Math.sin(a) * 15; P.vx = Math.cos(a) * 760; P.vy = Math.sin(a) * 760; P.hi = 0; P.shotBy = null; P.cdS = s; P.cd = 0.3; s.swD = 0.3; s.swT = 0.22; s.swA = 0.6; K.live = true; arsFx("pass");
}
function asPrih(s, dt) {
    const A = arc, K = A.train, P = A.puck, g = asPrihC(K);
    if (P.owner === s) {
        let a = Math.atan2(s.fy, s.fx); if (K.hum) { const w = K.sm; if (w && Math.hypot(w.x, w.y) > 0.4) a = Math.atan2(w.y, w.x); } else { const d = asUhel(g.a - a); a += Math.max(-13 * dt, Math.min(13 * dt, d)); K.aw -= dt; if (K.aw <= 0 && Math.abs(d) < 0.1) { s.fx = Math.cos(a); s.fy = Math.sin(a); K.aw = Math.max(0.2, 0.3 + Math.random() * 0.28 + (99 - s.ovr) * 0.014 - mmDiff() * 0.05); asPas(); return; } }
        s.fx = Math.cos(a); s.fy = Math.sin(a); arcPuckStep(dt); return;
    }
    if (K.wait > 0) { K.wait -= dt; if (!K.gz) arcPuckStep(dt); if (K.wait <= 0) { K.wait = 0; K.gz = 0; asDej(); } return; }
    arcPuckStep(dt);
    if (arcSegDist(g.x, g.y, P.px, P.py, P.x, P.y) < AS_PRIH.h) { P.x = P.px = g.x; P.y = P.py = g.y; P.vx = P.vy = 0; K.gz = 1; K.gi++; g.ok = A.time; asMezi(); arsFx("ding", Math.min(3, 1 + (K.gi >> 2))); arcFxRing(g.x, g.y, "#22c55e", 34); arcFxBurst(g.x, g.y, 14, ["#22c55e", "#ffffff", "#facc15"], 170, 0.5); K.wait = 0.2; if (K.gi === AS_PRIH.n && K.ph === "run") asEnd(K.t, asF(K.t)); }
    else if (Math.hypot(P.x - s.x, P.y - s.y) > AS_PRIH.r + 26) { K.wait = 0.45; asMsg("VEDLE", "#f87171"); }
}

/* ---------- 4b. rychlopalba: osm míčků v oblouku před brankářem ---------- */
const AS_PALBA = { n: 8, r: 265 };
function asPalbaHriste(K) { K.mc = Array.from({ length: AS_PALBA.n }, (_, i) => { const a = (i / (AS_PALBA.n - 1) - 0.5) * 2.15; return { x: ARC.GR - Math.cos(a) * AS_PALBA.r, y: ARC.CY + Math.sin(a) * AS_PALBA.r, st: 0 }; }); }
const asPalbaV = K => K.go ? 1000 - K.go * 100 + K.t : 5000 + K.t, asPalbaT = K => asGl(K.go) + " · " + asF(K.t);
function asPalba(s, dt) {
    const A = arc, K = A.train, P = A.puck, g = A.T[1].g; arcMoveGoalie(A.T[1], dt); if (!P.goalIn && !K.nob) { arcPuckStep(dt); arcInteract(dt); arcGoalCheck(); } if (K.ph !== "run" && K.ph !== "uvod") return;
    K.free = P.owner === s ? 0 : K.free + dt; if (P.owner === s) K.vzal = 1; else if (K.cur !== null && P.shotBy === s) K.vzal = 0;
    if (K.cur !== null && P.owner !== s) { const sp = Math.hypot(P.vx, P.vy); if (P.owner === g) { K.cur = null; g.hold = 9; asMsg("ZÁKROK", "#f87171"); arsOoh(-1, 0.5, 0.7); } else if (K.free > 0.45 && (sp < 60 || P.x > ARC.GR + 5 || K.free > 1.1)) { K.cur = null; if (P.x > ARC.GR) asMsg("VEDLE", "#cbd5e1"); } }
    if (P.owner !== s && (K.cur === null || K.free > 0.3)) { const i = K.mc.findIndex(q => !q.st && Math.hypot(q.x - s.x, q.y - s.y) < 28); if (i >= 0) { const q = K.mc[i]; q.st = 1; K.cur = i; K.nob = false; g.hold = 0; g.fool = 0; Object.assign(P, { owner: null, goalIn: false, shotBy: null, hi: 0, airT: 0, cd: 0, rebT: -9, vx: 0, vy: 0, x: q.x, y: q.y, px: q.x, py: q.y }); A.rip = null; arcGive(s); K.free = 0; K.aw = Math.max(0.1, 0.12 + Math.random() * 0.2 + (99 - s.ovr) * 0.008 - mmDiff() * 0.03); arsFx("drop"); } }
    if (K.ph === "run" && K.cur === null && K.mc.every(q => q.st)) asEnd(asPalbaV(K), asPalbaT(K));
}
function asPalbaAI(s, dt, go) {
    const A = arc, K = A.train, P = A.puck, g = A.T[1].g; if (P.owner === s) {
        K.aw -= dt; if (K.aw <= 0) { A.hiQ = [Math.random() < 0.4, false]; if (Math.random() < (s.ovr - 78) / 60) { g.fool = 0.45; g.biteDir = -Math.sign(s.y - g.y || 1); } if (Math.random() < (97 - s.ovr) * 0.018) arcShootAt(s, A.T[0], 0.8, (Math.random() < 0.5 ? -1 : 1) * 32); else arcShootAuto(s, A.T[0], 0, 0.75 + Math.random() * 0.25); return { x: 0, y: 0, look: 1 }; } return go(ARC.GR - 60, ARC.CY, false, 0.6);
    }
    const l = K.plan || (K.plan = { d: Math.random() < 0.5 ? 1 : -1 }), z = K.mc.filter(q => !q.st); if (!z.length) return { x: 0, y: 0, look: 1 }; const t = l.d > 0 ? z[0] : z[z.length - 1]; return go(t.x, t.y, Math.hypot(t.x - s.x, t.y - s.y) > 130, 1);
}

/* ---------- 3D: malé branky a míčky ---------- */
function asProstor(A, K, G, R, dt) {
    const P = R.api, T = P.T, l = K.ph === "wait" ? null : K.pr || K.mc; if (G.pl !== l) {
        asProstorOff(G); if (!l) return; G.pl = l; const g = G.pg = new T.Group(); R.scene.add(g);
        if (K.pr) {
            const ty = new T.CylinderGeometry(0.035, 0.035, 1, 10), si = new T.MeshBasicMaterial({ color: "#e8eef8", transparent: true, opacity: 0.28, wireframe: true }), sg = new T.PlaneGeometry(1.3, 0.62, 12, 6), rg = new T.RingGeometry(0.72, 0.9, 40).rotateX(-Math.PI / 2); G.pz = l.g.map(q => {
                const o = new T.Group(), m = new T.MeshStandardMaterial({ color: "#c81e2b", roughness: 0.4, emissive: "#000000" }), km = new T.MeshBasicMaterial({ color: "#facc15", transparent: true, opacity: 0, depthWrite: false, toneMapped: false }), w = P.toWorld(q.x, q.y), c = (x, y, z, d, r) => { const b = new T.Mesh(ty, m); b.position.set(x, y, z); b.scale.y = d; if (r) b.rotation[r] = Math.PI / 2; b.castShadow = true; o.add(b); };
                c(0, 0.31, -0.65, 0.62); c(0, 0.31, 0.65, 0.62); c(0, 0.62, 0, 1.34, "x"); c(0.4, 0.03, 0, 1.3, "x"); c(0.2, 0.03, -0.65, 0.4, "z"); c(0.2, 0.03, 0.65, 0.4, "z"); const n = new T.Mesh(sg, si), k = new T.Mesh(rg, km); n.rotation.set(0, Math.PI / 2, 0); n.position.set(0.3, 0.31, 0); k.position.y = 0.02; o.add(n, k); o.position.set(w.x, 0, w.z); o.rotation.y = -q.a; const bm = asKuzel(T, "#facc15", 0.75, 0.5, 4.5); bm.position.y = 4.5; o.add(bm); g.add(o); return { o, m, km, bm };
            });
        } else { const b = new T.SphereGeometry(0.115, 24, 16), m = new T.MeshStandardMaterial({ color: "#ff6a13", roughness: 0.4, emissive: "#ff6a13", emissiveIntensity: 0.35 }), rg = new T.RingGeometry(0.26, 0.33, 32).rotateX(-Math.PI / 2), km = new T.MeshBasicMaterial({ color: "#fbbf24", transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false }); G.pz = l.map(q => { const o = new T.Group(), w = P.toWorld(q.x, q.y), a = new T.Mesh(b, m), k = new T.Mesh(rg, km); a.castShadow = true; k.position.y = 0.02; o.add(a, k); o.position.set(w.x, 0, w.z); g.add(o); return { o, a }; }); }
    }
    if (!l) return; const uv = K.ph === "uvod";
    if (K.pr) { const c = asPrihC(K), pu = 0.5 + 0.5 * Math.sin(A.time * 7); l.g.forEach((q, i) => { const e = G.pz[i], kol = uv && K.ut < 3.9 && Math.floor(A.time * 11) % 8 === i, on = q === c && K.ph !== "end" || kol, z = q.ok && A.time - q.ok < 0.35 && A.time >= q.ok; e.m.emissive.set(z ? "#16a34a" : on ? "#eab308" : "#000000"); e.m.color.set(z ? "#22c55e" : on ? "#facc15" : "#c81e2b"); e.km.opacity = z ? 0.9 : on ? 0.45 + 0.5 * pu : 0; e.km.color.set(z ? "#22c55e" : "#facc15"); e.bm.visible = !!(on || z); }); }
    else l.forEach((q, i) => { const e = G.pz[i], v = uv ? K.ut - 0.35 - i * 0.12 : 9, h = v < 0 ? 9 : v < 0.4 ? 8 * (1 - v / 0.4) * (1 - v / 0.4) : v < 0.9 ? 0.9 * Math.abs(Math.sin((v - 0.4) * Math.PI / 0.25)) * (0.9 - v) * 2 : 0; e.o.visible = !q.st; e.a.position.y = 0.115 + h; if (uv && v > 0.4 && !q.dp) { q.dp = 1; arsFx("drop"); } });
}
function asProstorOff(G) { if (!G.pg) return; G.pg.parent && G.pg.parent.remove(G.pg); const z = new Set(); G.pg.traverse(o => { if (o.geometry) z.add(o.geometry); if (o.material) z.add(o.material); }); z.forEach(x => x.dispose()); G.pg = G.pz = G.pl = null; }
function asKuzel(T, c, r, o, h) { return new T.Mesh(new T.ConeGeometry(r, h || 10, 36, 1, true).translate(0, -(h || 10) / 2, 0), new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, uniforms: { uC: { value: new T.Color(c) }, uO: { value: o } }, vertexShader: "varying vec3 vN, vP; varying float vY; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vP = p.xyz; vY = uv.y; gl_Position = projectionMatrix * p; }", fragmentShader: "varying vec3 vN, vP; varying float vY; uniform vec3 uC; uniform float uO; void main(){ float d = abs(dot(normalize(vN), normalize(vP))); gl_FragColor = vec4(uC, uO * d * d * smoothstep(0.0, 0.35, vY) * (0.35 + 0.65 * vY)); }" })); }

/* ---------- 5. animace před disciplínou ----------
   0 až 1,9 s  pád kamery ze stropu a úder názvu
   1,9 až 4,1  zpomalený záběr na favorita, který disciplínu předvádí
   4,1 až 6,4  detail: branka, kužely, hvězdy, potom zadání */
const AS_HESLO = { lap: "Jedno kolo. Žádné brzdy.", tvrda: "Kdo má v ruce dělo?", prih: "Deset přihrávek. Osm branek. Jedna svítí.", targets: "Čtyři rohy. Čtyři rány.", hvezdy: "Deset hvězd. Jeden míček.", palba: "Osm míčků. Jeden brankář.", slalom: "Každá chyba stojí vteřiny.", so: "Jen ty a brankář." }, AS_UV = [1.9, 4.1, 6.4];
function asUvod() {
    const A = arc, K = A.train, m = K.mode, l = K.pl.slice().sort((a, b) => asUm(b.p, m) + b.df - asUm(a.p, m) - a.df), x = K.fav = l[Math.floor(Math.random() * 3)]; A.state = "play"; K.ph = "uvod"; K.hum = false; A.human = false; A.ctl = null; A.spr = null; K.x = null; K.ut = 0; K.ui = -1; K.dem = 0;
    const s = K.me = { p: x.p, idx: 3, ti: 0, vt: x.vt, role: "F", ovr: 99, x: 0, y: 0, vx: 0, vy: 0, fx: 1, fy: 0, anc: ARC_ANCH[4], hold: 0, nosteal: 0, rl: roleDef(x.p).arc }; A.T[0].sk = [s]; asNula(K); if (K.mode === "lap") K.dr = asDraha(); asMisto(); if (m === "so" || m === "palba") { s.x = ARC.GR - (m === "so" ? 400 : 345); K.px = s.x; if (m === "so") asDej(); }
    K.led = [AS_SOUTEZE[K.e].n.toUpperCase(), "★ ★ ★ ★ ★", AS_SOUTEZE[K.e].n.toUpperCase(), "★ ★ ★ ★ ★"]; asBan(); asClr(); ["as-hud", "as-side"].forEach(i => { asOv(i).style.display = "none"; }); asTlac(); asUvodStep(0);
}
function asNula(K) { Object.assign(K, { spl: [], hs: null, t: 0, gi: 0, si: 0, pen: 0, hits: 0, go: 0, gt: 0, tr: 0, best: 0, rv: 0, wt: 0, wait: 0, free: 0, live: false, shT: -9, pi: 0, dr: null, plan: null, aw: 0.4, tg: null, cur: null, gz: 0, sm: null, cil: null }); if (K.mode === "targets") K.tg = [[0, -1], [0, 1], [1, -1], [1, 1]].map(([hi, q]) => ({ hi, s: q, hit: 0 })); if (K.hv) K.hv.forEach(q => { q.ok = q.fx = 0; }); if (K.mc) K.mc.forEach(q => { q.st = 0; q.dp = 0; }); if (K.pr) K.pr.g.forEach(q => { q.ok = 0; }); K.nob = K.mode === "lap" || K.mode === "palba"; }
function asRana3(k) { arcFxShake(k); try { const c = arsCtx(); if (!c || !arsOn() || arc.train.mute) return; const t = c.currentTime + 0.01; arsTone(t, "sine", 120, 30, 0.9, 0.9); arsTone(t, "triangle", 70, 34, 0.5, 0.6); arsNoiseB(t, 0.22, "lowpass", 700, 0.7, 0.6); } catch (_) { } }
function asUvodStep(dt) {
    const A = arc, K = A.train, P = A.puck, s = K.me, E = AS_SOUTEZE[K.e], o = K.ut, u = K.ut += dt, bylo = t => o < t && u >= t, i = u < AS_UV[0] ? 0 : u < AS_UV[1] ? 1 : 2; if (u >= AS_UV[2]) { asZadani(); return; }
    if (!o && !dt) { asUvodCss(); arsFx("whoosh"); asUvodNazev(E); }
    if (bylo(0.55)) { asRana3(9); asRev(0.55, 4.2); K.jisk = 1; } if (bylo(AS_UV[0] - 0.25) || bylo(AS_UV[1] - 0.25) || bylo(AS_UV[2] - 0.45)) arsFx("whoosh");
    if (i !== K.ui) { K.ui = i; asShot("uv", [2, 2.4, 2.5][i], { m: ["pad", "sled", "det"][i] }); const e = asOv("as-uv"); if (i === 1) { e.classList.add("dock"); asCap(K.fav, "favorit disciplíny · " + asUm(K.fav.p, K.mode)); } if (i) { e.querySelector(".bl").style.animation = "none"; void e.offsetWidth; e.querySelector(".bl").style.animation = "asBl .4s ease-out"; } if (i === 2) { asCap(); asRana3(5); K.jisk = 1; } }
    // favorit disciplínu opravdu předvádí, jen zpomaleně
    if (u < 1.2) return; const sl = i === 1 ? (K.mode === "tvrda" ? 0.36 : 0.55) : i === 2 ? (K.mode === "tvrda" || K.mode === "so" ? 0.6 : 0.85) : 1, d = dt * sl; arcWindTick(d); ["swT", "celeb"].forEach(k => { if (s[k] > 0) s[k] -= k === "swT" && sl < 1 ? 0 : d; });
    if (K.mode === "targets" && K.tg.every(t => t.hit)) return; const w = asAI(s, d); if (K.mode === "prih") { s.vx = s.vy = 0; asPrih(s, d); return; } asMove(s, w, d); arcClampSkaters(); if (K.mode === "lap") { asNoBall(); K.px = s.x; K.py = s.y; return; } if (K.mode === "palba") { asPalba(s, d); return; }
    if (K.mode === "so") arcMoveGoalie(A.T[1], d); const bg = P.goalIn; if (!P.goalIn) { arcPuckStep(d); arcInteract(d); arcGoalCheck(); } if (P.shotBy === s && !P.owner && K.shT !== P.shotT) { K.shT = P.shotT; if (K.mode === "targets") asMir(); }
    if (!bg && P.goalIn) { arcFxBurst(ARC.GR, ARC.CY, 26, ["#facc15", "#ffffff", "#f97316"], 220, 0.8); if (K.mode === "targets" && K.cil) { K.cil.hit = A.time; arsFx("ding", 2); K.wait = 0.22; K.aw = 0.12; } } if (K.mode === "targets") { if (K.wait > 0) { K.wait -= d; if (K.wait <= 0) { K.wait = 0; asDej(); } } else if (P.owner === s) K.aw = Math.min(K.aw, 0.2); }
    if (K.mode === "slalom") asSla(s); if (K.hv) K.hv.forEach(q => { if (!q.ok && Math.hypot(s.x - q.x, s.y - q.y) < 27) { q.ok = A.time || 1; arsFx("ding", 2); } }); K.px = s.x; K.py = s.y;
}
function asUvodNazev(E) {
    const K = arc.train, e = asOv("as-uv"); e.className = ""; e.textContent = ""; e.style.display = ""; const p = mmE("div", "pr"), t = mmE("div", "tx"), h = mmE("h1"); let j = 0; E.n.split(" ").forEach(sl => { const w = mmE("span", "sl"); [...sl].forEach(z => { const b = mmE("b", "", z); b.style.animationDelay = 0.42 + j++ * 0.022 + "s"; w.append(b); }); h.append(w, " "); });
    t.append(mmE("h6", "", "DISCIPLÍNA " + (K.e + 1) + " / " + AS_SOUTEZE.length), h, mmE("p", "", AS_HESLO[E.k])); p.append(mmE("i"), mmE("i"), mmE("i")); e.append(p, mmE("div", "kr"), mmE("div", "bl"), mmE("div", "cp"), mmE("div", "cp d"), t);
}
function asUvodCss() {
    if (document.getElementById("as-css3")) return; const s = mmE("style"); s.id = "as-css3"; s.textContent = `
    #as-uv{position:absolute;inset:0;z-index:5;overflow:hidden;pointer-events:none;font-family:"Oswald","Arial Narrow",sans-serif;color:#fff;}
    #as-uv .cp{position:absolute;left:0;right:0;top:0;height:9%;background:#000;animation:asCp .35s ease-out;} #as-uv .cp.d{top:auto;bottom:0;} @keyframes asCp{from{height:0;}}
    #as-uv .bl{position:absolute;inset:0;background:#fff;opacity:0;animation:asBl .5s ease-out .55s;} @keyframes asBl{from{opacity:.85;}to{opacity:0;}}
    #as-uv .pr i{position:absolute;top:-20%;height:140%;width:46%;left:-70%;transform:skewX(-18deg);animation:asPr 1s cubic-bezier(.6,0,.3,1) both;background:linear-gradient(90deg,rgba(29,78,216,0),#1d4ed8);} #as-uv .pr i:nth-child(2){animation-delay:.09s;background:linear-gradient(90deg,rgba(251,191,36,0),#fbbf24);width:24%;} #as-uv .pr i:nth-child(3){animation-delay:.16s;background:linear-gradient(90deg,rgba(255,255,255,0),#fff);width:9%;} @keyframes asPr{to{left:130%;}}
    #as-uv .kr{position:absolute;left:50%;top:46%;width:60px;height:60px;margin:-30px;border-radius:50%;border:10px solid #fde68a;opacity:0;animation:asKr .75s ease-out .55s;} @keyframes asKr{from{opacity:1;transform:scale(.3);}to{opacity:0;transform:scale(26);border-width:1px;}}
    #as-uv .tx{position:absolute;left:0;right:0;top:46%;transform:translateY(-50%);text-align:center;zoom:var(--a3k,1);transition:all .45s cubic-bezier(.6,0,.2,1);}
    #as-uv h6{margin:0 0 4px;font-size:30px;font-weight:600;letter-spacing:.14em;color:#fbbf24;text-shadow:0 2px 10px #000;animation:asUv .35s ease-out .35s both;} #as-uv h1{margin:0;padding:0;border:0;font:400 150px/.95 "Bebas Neue",Oswald,sans-serif;color:#fff;text-align:center;} #as-uv .sl{display:inline-block;white-space:nowrap;margin:0 .12em;}
    #as-uv h1 b{display:inline-block;font-weight:400;text-shadow:0 5px 0 #12347a,0 14px 34px #000;animation:asBb .3s cubic-bezier(.2,.9,.3,1.25) both;} @keyframes asBb{from{opacity:0;transform:scale(5) rotate(-8deg);filter:blur(9px);}}
    #as-uv p{margin:8px 0 0;font-size:34px;font-weight:600;color:#fff;text-shadow:0 2px 12px #000,0 0 4px #000;animation:asUv .4s ease-out .95s both;} @keyframes asUv{from{opacity:0;transform:translateY(26px);}}
    #as-uv.dock .tx{top:17%;right:auto;left:44px;text-align:left;} #as-uv.dock h1{font-size:62px;text-align:left;transition:font-size .45s;} #as-uv.dock h1 b{text-shadow:0 3px 0 #12347a,0 6px 16px #000;} #as-uv.dock .sl{margin:0 .12em 0 0;} #as-uv.dock h6{font-size:20px;} #as-uv.dock p{font-size:21px;}
    #arc-ov.as-mob #as-uv h1{font-size:70px;} #arc-ov.as-mob #as-uv h6{font-size:18px;} #arc-ov.as-mob #as-uv p{font-size:20px;padding:0 14px;} #arc-ov.as-mob #as-uv.dock .tx{left:16px;top:20%;right:16px;} #arc-ov.as-mob #as-uv.dock h1{font-size:40px;} #arc-ov.as-mob #as-uv.dock p{padding:0;}
    @media (prefers-reduced-motion:reduce){#as-uv .pr,#as-uv .kr,#as-uv .bl{display:none;}}`; document.head.append(s);
}
function asUvodCam(s, aim, tall, asp) {
    const A = arc, K = A.train, R = arc3dDebug, P = R.api, u = s.u, e = u * u * (3 - 2 * u), far = asp < 1 ? 1.4 : 1, m = K.mode, f = R.figs.get(K.me), b = f ? f.g.position : new P.T.Vector3(), gx = (ARC.GR - ARC.CX) * P.S, at = (px, py, pz, x, y, z) => { aim.position.set(px, py, pz); aim.lookAt(x, y, z); };
    if (s.m === "pad") { const cx = /^(targets|so|palba|tvrda)$/.test(m) ? gx * 0.62 : 0, q = 1 - Math.pow(1 - Math.min(1, K.ut / 1.5), 3), r = (1 - q) * 1.1; aim.up.set(Math.sin(r), Math.cos(r), 0); at(cx + (1 - q) * 4, 7.9 - 4.4 * q - 0.5 * u, 15 - 5.2 * q - 0.8 * u, cx, 0.5 + 0.5 * q, 0); return tall(58, 60 - 12 * q); }
    if (s.m === "sled") {
        if (m === "prih" || m === "targets") { const a = s.sd * (0.9 - 0.9 * u), d = (3.6 - 0.8 * e) * far, h = (m === "targets" ? Math.PI : 0) - Math.PI / 2 + a; if (m === "targets") at(b.x + Math.sin(0.6 * s.sd + a * 0.4) * d, 0.75 + 0.25 * e, b.z + Math.cos(0.6 * s.sd + a * 0.4) * d, b.x + 0.4, 1.05, b.z); else at(b.x + Math.cos(h) * d, 0.8 + 0.5 * e, b.z - Math.sin(h) * d, b.x, 1.05, b.z); return tall(46, 42); }
        const a = (f && f.ang || 0) + s.sd * (0.35 + 0.75 * u), d = (3.1 + 0.5 * u) * far; s.q = s.q || new P.T.Vector3(b.x, 0, b.z); s.q.lerp(b, 0.25); at(s.q.x + Math.cos(a) * d, 0.62 + 0.5 * e, s.q.z - Math.sin(a) * d, s.q.x, 1.05, s.q.z); return tall(48, 44);
    }
    // detail podle disciplíny
    if (m === "tvrda") { at(gx + 2.9 - 0.4 * e, 0.8, 0.9 * s.sd, b.x * 0.35 + gx * 0.65, 0.95, b.z * 0.5); return tall(46, 44); }      // zpoza branky, rána letí do kamery
    if (m === "targets") { at(gx - 3.5 + 0.7 * e, 0.8 + 0.2 * e, s.sd * (1.5 - 0.9 * e), gx, 0.62, 0); return tall(42, 40); }
    if (m === "so" || m === "palba") { at(gx + 2.3, 1.75 - 0.5 * e, s.sd * (1.5 - 0.6 * u), gx - 5, 0.9, b.z * 0.4); return tall(58, 54); }
    if (m === "slalom") { const x = -11 + 18 * e; at(x - 3, 1.15 + 0.5 * e, 6.5 - 2 * e, x + 2.5, 0.35, 0); return tall(54, 46); }
    if (m === "hvezdy") { at(-13 + 11 * e, 1.5 + 2.6 * e, 9.5 * far, 1 + 4 * e, 0.7, -1.5); return tall(62, 50); }
    if (m === "prih") { const a = 0.4 + 1.5 * e; at(Math.sin(a) * 9 * far, 5.6 - 1.5 * e, Math.cos(a) * 9 * far, 0, 0.2, 0); return tall(62, 52); }
    { const h = f && f.ang || 0; const mz = (v, l) => Math.max(-l, Math.min(l, v)); s.p = s.p || [mz(b.x + Math.cos(h) * 9, P.HX - 5), mz(b.z - Math.sin(h) * 9, P.HZ - 3.2)]; at(s.p[0], 0.55, s.p[1], b.x, 0.95, b.z); return tall(44, 40); }      // kolo: kamera u podlahy, hráč proletí kolem
}
function asUvod3D(A, K, G, R, dt) {
    const P = R.api, T = P.T, on = K.ph === "uvod"; if (!on) { if (G.uk) { R.scene.remove(G.uk); G.uk.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); G.uk = null; } return; }
    if (!G.uk) { G.uk = new T.Group(); G.uk.visible = true; [-12, -7.2, -2.4, 2.4, 7.2, 12].forEach((x, i) => { const q = asKuzel(T, i % 2 ? "#7db4ff" : "#ffd98a", 1.1, 0.5); q.position.set(x, 9.6, -3); q.renderOrder = 5; G.uk.add(q); }); R.scene.add(G.uk); }
    const t = K.ut, r = Math.random, Q = [0.4, 0.7, 1][R.q]; G.uk.children.forEach((q, i) => { q.rotation.z = (t < 0.55 ? 1.2 * (1 - t / 0.55) : 0) * (i < 3 ? 1 : -1) + 0.42 * Math.sin(t * 2.6 + i * 1.3); q.rotation.x = 0.3 * Math.sin(t * 1.9 + i); q.material.uniforms.uO.value = t < 0.5 ? 0.15 + 0.6 * (Math.floor(t * 22) % 2) : 0.55; });
    const gx = /^(targets|so|palba|tvrda)$/.test(K.mode) ? (ARC.GR - ARC.CX) * P.S * 0.62 : 0, col = ["#ffd54a", "#fff3c4", "#ffffff", "#7db4ff"]; if (K.jisk) { K.jisk = 0; K.gt2 = t + 1.1; }
    if (K.gt2 > t) for (let k = 0; k < 2; k++) for (let i = 0; i < 5 * Q; i++) P.fxAdd(0, gx + (k ? 5 : -5), 0.1, -3, (r() - 0.5) * 1.6, 5 + r() * 4.5, (r() - 0.5) * 1.6, 0.05 + r() * 0.07, col[Math.floor(r() * 4)], 0.7 + r() * 0.5, { g: 8, dr: 0.6 });      // gejzíry jisker
    const s = K.me, f = R.figs.get(s); if (f && K.ui && Math.hypot(s.vx, s.vy) > 90 && r() < 0.8 * Q) P.fxAdd(0, f.g.position.x + (r() - 0.5) * 0.4, 0.3 + r() * 1.3, f.g.position.z + (r() - 0.5) * 0.4, -s.vx * 0.006, 0.1, -s.vy * 0.006, 0.05 + r() * 0.07, col[Math.floor(r() * 4)], 0.45, {});      // světelná stopa
}
