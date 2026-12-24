/* =====================================================================
   arc3d.js – 3D zobrazení arkádového zápasu (ETAPA 6: brankáři, předání poháru, trénink)
   ---------------------------------------------------------------------
   Vykreslování jen ČTE stav z objektu `arc`. Herní logiku nemění.
   Kličky, oslavy, nástup, sestřih, předání poháru a trénink jsou na konci souboru v části HERNÍ DOPLŇKY.
   Three.js se stahuje z CDN až při prvním zápasu. Když se to nepovede,
   kreslí se původní 2D arcDraw().

   PŘEVOD SOUŘADNIC
     hra:  x = 30..1430 (délka, tvůj tým útočí k větším x), y = 30..730 (šířka)
     3D:   X = délka, Y = výška, Z = šířka, v metrech, střed hřiště = [0, 0, 0]
     X = (x - ARC.CX) * S,   Z = (y - ARC.CY) * S,   S = 0.04 m na jednotku
   ===================================================================== */
(function () {
"use strict";

const THREE_URL = "https://cdn.jsdelivr.net/npm/three@0.170.0/";
const S = 0.04;                       // metrů na 1 herní jednotku
const HX = 28, HZ = 14, RC = 5;       // půlka délky, půlka šířky, poloměr rohu (m): skutečné hřiště 56 x 28 m
const HX0 = 18, HZ0 = 8.8, DN = HX0 / HX, FW = 2 * HX / S, FH = 2 * HZ / S;      // rozměry, pro které jsou rozkreslené areály (viz growArena); hřiště v herních jednotkách
const GLX = 24, GOALW = 0.915, GOALD = 0.96, GOALH = 1.22, BR = 0.08;   // branková čára, půlka šířky (183 cm), hloubka a výška branky (122 cm), poloměr míčku
const BOARDH = 1.15, FIG = 1.008;      // výška mantinelu, zvětšení postav
const FN = '"Bebas Neue","Oswald","Impact","Arial Narrow",sans-serif';
const FO = '"Oswald","Arial Narrow",sans-serif';

// úrovně kvality: Nízká, Střední, Vysoká (výběr v pauze, položka GRAFIKA). fx = násobek počtu částic
const QUAL = [
    { pr: 1, shadow: 0, bloom: false, msaa: 0, crowd: 0.35, floor: 2048, fx: 0.5 },
    { pr: 1.25, shadow: 1024, bloom: true, msaa: 2, crowd: 0.7, floor: 2048, fx: 0.8 },
    { pr: 1.75, shadow: 2048, bloom: true, msaa: 4, crowd: 1, floor: 4096, fx: 1 }
];

let T = null;          // knihovna THREE
let ADD = {};          // doplňky (bloom apod.)
const R = {            // vše, co patří rendereru
    status: "idle",    // idle | loading | ready | failed
    off: "",           // důvod dočasného vypnutí (pomalé, ztracený kontext…)
    active: false,     // kreslí se právě teď ve 3D?
    q: 2, last: 0, slowT: 0, warm: 0, avg: 16,
    match: null, mode: 1, side: true, kind: "", figs: new Map(), meta: new WeakMap(), logos: [null, null], w: 0, h: 0
};

/* ---------- převody souřadnic ---------- */
// hra -> 3D svět
function toWorld(x, y, h) { return { x: (x - ARC.CX) * S, y: h || 0, z: (y - ARC.CY) * S }; }
// 3D svět -> hra
function toGame(X, Z) { return { x: X / S + ARC.CX, y: Z / S + ARC.CY }; }
// Fyzika hry má hranaté rohy, hřiště je má kulaté. Jen pro zobrazení se proto poloha v rohu přitáhne dovnitř.
function roundCorner(x, y, margin) {
    const r = RC / S, cx = (ARC.X1 - ARC.X0) / 2 - r, cy = (ARC.Y1 - ARC.Y0) / 2 - r;
    const dx = x - ARC.CX, dy = y - ARC.CY, ex = Math.abs(dx) - cx, ey = Math.abs(dy) - cy;
    if (ex <= 0 || ey <= 0) return { x, y };
    const d = Math.hypot(ex, ey), lim = r - margin;
    if (d <= lim) return { x, y };
    return { x: ARC.CX + Math.sign(dx) * (cx + ex / d * lim), y: ARC.CY + Math.sign(dy) * (cy + ey / d * lim) };
}

/* ---------- drobnosti ---------- */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
function rng(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }
function canvas(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
function tex(cv, repeat) {
    const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; t.anisotropy = R.aniso || 4;
    if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping;
    return t;
}
function wanted() { return db.arcGfx !== "2d"; }
// telefon / iPad: lehčí zápas (nízká kvalita automaticky, menší textury, bez vyhlazování hran) - šetří paměť, aby se stránka nezavírala
// zkušební vzhled hráčů (zatím jen s ?novy=1 v adrese): nízký tenký límec, výstřih níž, kulatější ramena
const NOVY = /[?&]novy=1/.test(location.search);
const MOB = (() => { const u = navigator.userAgent || ""; return /iPhone|iPad|iPod|Android/i.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1); })();
function camMode() { const K = typeof arc !== "undefined" && arc && arc.train; if (K && K.cam !== undefined) return K.cam; return typeof db.arcCam === "number" ? db.arcCam : 1; }
const CAM_NHL = { dal: 14, vys: 10.2, pred: 3.6 };      // kamera za hráčem
function shown(col) { return col === "#ffffff" ? "#93c5fd" : col; }

/* =====================================================================
   NAČTENÍ KNIHOVNY
   ===================================================================== */
function load() {
    if (R.status !== "idle") return;
    R.status = "loading";
    try {
        const test = document.createElement("canvas").getContext("webgl2");
        if (!test) throw new Error("prohlížeč neumí WebGL 2");
        const lose = test.getExtension("WEBGL_lose_context"); if (lose) lose.loseContext();
        const im = document.createElement("script"); im.type = "importmap";
        im.textContent = JSON.stringify({ imports: { "three": THREE_URL + "build/three.module.js", "three/addons/": THREE_URL + "examples/jsm/" } });
        document.head.appendChild(im);
    } catch (e) { fail(e); return; }
    const fonts = Promise.race([
        Promise.all([document.fonts.load('30px "Bebas Neue"'), document.fonts.load('700 20px Oswald')]).catch(() => 0),
        new Promise(r => setTimeout(r, 2000))]);
    Promise.all([
        import("three"),
        import("three/addons/postprocessing/EffectComposer.js"),
        import("three/addons/postprocessing/RenderPass.js"),
        import("three/addons/postprocessing/UnrealBloomPass.js"),
        import("three/addons/postprocessing/OutputPass.js"),
        fonts
    ]).then(m => {
        T = m[0];
        ADD = { EffectComposer: m[1].EffectComposer, RenderPass: m[2].RenderPass, UnrealBloomPass: m[3].UnrealBloomPass, OutputPass: m[4].OutputPass };
        build(); R.status = "ready";
    }).catch(fail);
}
function fail(e) {
    console.error("[arc3d]", e); R.status = "failed"; R.off = "nedostupné";
    toast("3D grafika nejde spustit (" + (e && e.message || e) + "). Hraje se ve 2D.");
}
function toast(txt) {
    const ov = document.getElementById("arc-ov"); if (!ov) return;
    const d = document.createElement("div"); d.textContent = txt;
    d.style.cssText = "position:absolute;left:50%;bottom:70px;transform:translateX(-50%);z-index:20;zoom:var(--a3k,1);max-width:80%;background:rgba(8,15,30,.94);color:#fde68a;border:1px solid rgba(250,204,21,.6);border-radius:12px;padding:10px 16px;font:600 14px sans-serif;line-height:1.4;pointer-events:none;";
    ov.appendChild(d); setTimeout(() => d.remove(), 6000);
}

/* =====================================================================
   SCÉNA
   ===================================================================== */
function build() {
    const rn = new T.WebGLRenderer({ antialias: !MOB, powerPreference: "high-performance" });
    rn.outputColorSpace = T.SRGBColorSpace; rn.toneMapping = T.ACESFilmicToneMapping; rn.toneMappingExposure = 1.05;
    rn.shadowMap.enabled = true; rn.shadowMap.type = T.PCFSoftShadowMap;
    R.rn = rn; R.aniso = Math.min(8, rn.capabilities.getMaxAnisotropy());
    rn.domElement.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;";
    rn.domElement.addEventListener("webglcontextlost", e => { e.preventDefault(); R.off = "výpadek grafiky"; toast("Grafická karta přerušila 3D. Hraje se ve 2D."); });
    rn.domElement.addEventListener("webglcontextrestored", () => { if (R.off === "výpadek grafiky") R.off = ""; });

    // HTML vrstvy: 3D plátno, ztmavení pod menu, záblesk gólu, jmenovky
    const wrap = document.createElement("div"); wrap.className = "a3-wrap";
    wrap.innerHTML = `<style>
        .a3-wrap{position:absolute;inset:0;z-index:0;overflow:hidden;background:#05080f;}
        .a3-wrap>div{position:absolute;pointer-events:none;}
        .a3-derby{left:50%;bottom:5%;transform:translateX(-50%);display:none;text-align:center;padding:8px 34px 10px;white-space:nowrap;color:#fff;font-family:"Oswald","Arial Narrow",sans-serif;text-shadow:0 2px 6px rgba(0,0,0,.6);background:linear-gradient(90deg,rgba(220,38,38,0),rgba(220,38,38,.92) 18%,rgba(249,115,22,.92) 82%,rgba(249,115,22,0));} .a3-derby.on{display:block;} .a3-derby b{display:block;font-size:40px;line-height:1.1;text-transform:uppercase;letter-spacing:1px;} .a3-derby small{display:block;font-size:17px;letter-spacing:1px;} @media (max-width:37.5em){.a3-derby{bottom:auto;top:3%;} .a3-derby b{font-size:25px;} .a3-derby small{font-size:13px;}}
        .a3-derby,.a3-walk,.a3-low,.a3-goal,.a3-skip,.a3-cup,.a3-photo{zoom:var(--a3k,1);} .a3-me{zoom:var(--a3m,1);}
        .a3-vig{inset:0;background:radial-gradient(ellipse at 50% 52%,rgba(3,8,20,0) 55%,rgba(3,8,20,.5) 100%);}
        .a3-dim{inset:0;background:#040812;opacity:0;transition:opacity .3s;}
        .a3-flash{inset:0;background:#fff;opacity:0;}
        .a3-tag{left:0;top:0;display:none;align-items:center;gap:5px;white-space:nowrap;color:#fff;font:600 15px/1.2 Oswald,"Arial Narrow",sans-serif;letter-spacing:.3px;text-shadow:0 0 3px #000,0 1px 4px #000,0 0 8px rgba(0,0,0,.8);} .a3-tag i{display:block;width:26px;height:29px;flex:none;margin:-4px 0;} .a3-tag i svg{display:block;width:100%;height:100%;overflow:visible;} .a3-tag u{text-decoration:none;padding-bottom:1px;border-bottom:2.5px solid var(--c);} .a3-tag.ma i{transform:scale(1.35);}
        .a3-me{left:22px;bottom:22px;display:none;align-items:center;gap:11px;color:#fff;font-family:"Oswald","Arial Narrow",sans-serif;text-shadow:0 1px 3px rgba(0,0,0,.8);}
        .a3-me.r{left:auto;right:22px;flex-direction:row-reverse;text-align:right;}
        .a3-me img{width:50px;height:50px;object-fit:contain;filter:drop-shadow(0 2px 4px rgba(0,0,0,.6));}
        .a3-me .bx{min-width:196px;background:linear-gradient(90deg,rgba(6,12,26,.86),rgba(6,12,26,.5));}
        .a3-me.r .bx{background:linear-gradient(270deg,rgba(6,12,26,.86),rgba(6,12,26,.5));}
        .a3-me .en{height:3px;background:rgba(255,255,255,.16);} .a3-me .en i{display:block;height:100%;}
        .a3-me .nm{padding:4px 11px 2px;font-size:21px;font-weight:600;line-height:1.2;letter-spacing:.6px;text-transform:uppercase;white-space:nowrap;} .a3-me .nm b{font-weight:400;margin-left:7px;color:#cbd5e1;}
        .a3-me .st{padding:0 11px 5px;font-size:12px;line-height:1.3;color:#cbd5e1;white-space:nowrap;} .a3-me .st s{text-decoration:none;color:#4ade80;letter-spacing:1px;} .a3-me .st u{text-decoration:none;color:rgba(255,255,255,.25);letter-spacing:1px;}
        @media (max-width:37.5em){.a3-me{gap:7px;left:10px;} .a3-me.r{left:auto;right:10px;} .a3-me img{width:34px;height:34px;} .a3-me .bx{min-width:120px;} .a3-me .nm{font-size:15px;padding:3px 8px 1px;} .a3-me .st{font-size:10px;padding:0 8px 4px;}}
        #arc-ov.a3-cine #arc-cv{opacity:0;}
        .a3-walk,.a3-low,.a3-goal,.a3-skip{font-family:"Oswald","Arial Narrow",sans-serif;color:#fff;text-shadow:0 2px 6px rgba(0,0,0,.7);}
        .a3-walk{left:4%;top:50%;transform:translateY(-50%);width:300px;display:none;} .a3-walk.on{display:block;}
        .a3-walk .hd{display:flex;align-items:center;gap:12px;padding:8px 12px;margin-bottom:6px;background:rgba(5,10,22,.86);border-left:6px solid;font-size:23px;font-weight:700;line-height:1.15;text-transform:uppercase;animation:a3in .45s both cubic-bezier(.2,.9,.3,1);} .a3-walk img{width:52px;height:52px;object-fit:contain;} .a3-walk small{display:block;font-size:11px;font-weight:500;letter-spacing:2px;color:#cbd5e1;}
        .a3-walk .rw{display:flex;align-items:center;gap:10px;padding:5px 12px;margin-bottom:3px;background:linear-gradient(90deg,rgba(5,10,22,.82),rgba(5,10,22,.35));font-size:17px;line-height:1.25;animation:a3in .4s both cubic-bezier(.2,.9,.3,1);} .a3-walk .rw b{width:28px;color:#facc15;} .a3-walk .rw span{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;} .a3-walk .rw i{font-style:normal;font-size:11px;letter-spacing:1px;color:#94a3b8;} .a3-walk .rw u{text-decoration:none;width:24px;text-align:right;font-weight:600;}
        .a3-skip{right:20px;bottom:74px;font-size:13px;color:#cbd5e1;}
        .a3-low{left:4%;bottom:15%;display:none;align-items:center;gap:13px;padding:9px 22px 9px 12px;background:linear-gradient(90deg,rgba(5,10,22,.9),rgba(5,10,22,.55));border-left:6px solid;line-height:1.2;} .a3-low.on{display:flex;animation:a3in .4s both cubic-bezier(.2,.9,.3,1);} .a3-low img{width:54px;height:54px;object-fit:contain;} .a3-low small{display:block;font-size:13px;letter-spacing:1.5px;color:#cbd5e1;} .a3-low b{display:block;font-size:27px;font-weight:700;text-transform:uppercase;}
        .a3-goal{left:0;right:0;bottom:15%;display:none;text-align:center;line-height:1;} .a3-goal.on{display:block;} .a3-goal b{display:block;font:italic 900 118px "Oswald","Arial Black",sans-serif;letter-spacing:3px;text-shadow:0 0 2px #fff,0 4px 0 rgba(0,0,0,.55),0 10px 34px rgba(0,0,0,.75);animation:a3pop .55s both cubic-bezier(.2,1.5,.4,1);} .a3-goal span,.a3-goal small{display:inline-block;margin-top:10px;padding:5px 16px;background:rgba(5,10,22,.86);font-size:23px;font-weight:600;text-transform:uppercase;animation:a3in .4s .35s both;} .a3-goal small{color:#facc15;}
        .a3-wipe{display:none;inset:-5% -12%;z-index:3;} .a3-wipe i{position:absolute;top:0;bottom:0;left:0;width:100%;} .a3-wipe i+i{left:-9%;width:7%;} .a3-wipe img{position:absolute;left:50%;top:50%;width:210px;height:210px;object-fit:contain;transform:translate(-50%,-50%) skewX(14deg);filter:drop-shadow(0 6px 18px rgba(0,0,0,.5));}
        @keyframes a3in{from{opacity:0;transform:translateX(-44px);}to{opacity:1;transform:none;}} @keyframes a3pop{from{opacity:0;transform:scale(2.4);}to{opacity:1;transform:none;}}
        @media (max-width:37.5em){.a3-walk{left:10px;top:auto;bottom:128px;transform:none;width:232px;} .a3-walk .hd{font-size:17px;padding:5px 9px;} .a3-walk img{width:36px;height:36px;} .a3-walk .rw{font-size:13px;padding:3px 9px;} .a3-skip{right:12px;bottom:104px;} .a3-low{left:10px;bottom:150px;} .a3-low b{font-size:20px;} .a3-low img{width:40px;height:40px;} .a3-goal{bottom:160px;} .a3-goal b{font-size:74px;} .a3-goal span,.a3-goal small{font-size:16px;} .a3-wipe img{width:130px;height:130px;}}
        .a3-pre,.a3-bar{zoom:var(--a3k,1);font-family:"Oswald","Arial Narrow",sans-serif;color:#fff;text-transform:uppercase;display:none;}
        .a3-pre{left:0;right:0;bottom:11%;text-align:center;} .a3-pre.on{display:block;} .a3-pre small{display:inline-block;padding:4px 20px;background:#facc15;color:#0b1220;font-size:17px;font-weight:600;letter-spacing:2px;animation:a3up .45s both cubic-bezier(.2,.9,.3,1);} .a3-pre small.dn{background:rgba(5,10,22,.9);color:#e2e8f0;font-weight:500;animation-delay:.35s;} .a3-pre .rw{display:flex;justify-content:center;align-items:stretch;margin:0 auto;width:min(1060px,94%);background:rgba(5,10,22,.92);box-shadow:0 12px 34px rgba(0,0,0,.45);animation:a3wide .55s .1s both cubic-bezier(.2,.9,.3,1);} .a3-pre .tm{flex:1 1 0;min-width:0;display:flex;align-items:center;gap:18px;padding:10px 22px;border-left:10px solid var(--c);background:linear-gradient(90deg,color-mix(in srgb,var(--c) 45%,transparent),transparent 75%);} .a3-pre .tm.r{flex-direction:row-reverse;border-left:0;border-right:10px solid var(--c);background:linear-gradient(270deg,color-mix(in srgb,var(--c) 45%,transparent),transparent 75%);} .a3-pre img{width:84px;height:84px;object-fit:contain;filter:drop-shadow(0 3px 8px rgba(0,0,0,.6));} .a3-pre b{flex:1;min-width:0;font-size:29px;line-height:1.12;font-weight:700;} .a3-pre i{align-self:center;font-style:normal;font-size:22px;font-weight:600;color:#facc15;padding:0 6px;}
        .a3-bar{left:50%;bottom:7%;width:min(980px,94%);transform:translateX(-50%);height:132px;} .a3-bar.on{display:flex;} .a3-bar>div{position:relative;} .a3-bar .lg{flex:0 0 142px;display:flex;align-items:center;justify-content:center;background:linear-gradient(160deg,var(--c),color-mix(in srgb,var(--c) 62%,#000));border-bottom:6px solid var(--t);animation:a3up .4s both cubic-bezier(.2,.9,.3,1);} .a3-bar .lg img{width:104px;height:104px;object-fit:contain;filter:drop-shadow(0 3px 7px rgba(0,0,0,.55));} .a3-bar .ph{position:absolute;left:0;width:158px;bottom:50px;height:150px;display:flex;align-items:flex-end;justify-content:center;animation:a3up .5s .16s both cubic-bezier(.2,.9,.3,1);} .a3-bar .ph canvas,.a3-bar .ph img{width:148px;height:150px;object-fit:contain;object-position:50% 100%;filter:drop-shadow(0 4px 9px rgba(0,0,0,.55));} .a3-bar .ph .rd{width:124px;height:124px;object-fit:cover;border-radius:50%;margin-bottom:4px;} .a3-bar .mn{flex:1;min-width:0;display:flex;flex-direction:column;} .a3-bar .st{margin-left:158px;flex:1;animation:a3wide .5s .14s both cubic-bezier(.2,.9,.3,1);display:flex;align-items:stretch;background:linear-gradient(180deg,#f8fafc,#d5dde7);color:#0b1220;} .a3-bar .tt{display:flex;align-items:center;padding:0 18px;background:#0b1220;color:#facc15;font-size:19px;font-weight:600;letter-spacing:1px;} .a3-bar .c{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;border-left:1px solid rgba(11,18,32,.16);animation:a3in .35s both;} .a3-bar .c small{font-size:13px;letter-spacing:1px;color:#475569;font-weight:500;line-height:1.3;} .a3-bar .c b{font-size:33px;line-height:1.1;font-weight:700;white-space:nowrap;} .a3-bar .nm{position:relative;z-index:1;height:50px;box-sizing:border-box;animation:a3wide .5s .1s both cubic-bezier(.2,.9,.3,1);display:flex;align-items:center;gap:16px;padding:5px 20px;background:linear-gradient(90deg,var(--c),color-mix(in srgb,var(--c) 70%,#000));color:var(--i);border-bottom:6px solid var(--t);line-height:1.2;white-space:nowrap;} .a3-bar .nm b{font-size:27px;font-weight:500;opacity:.85;} .a3-bar .nm span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;font-size:32px;font-weight:700;letter-spacing:.5px;} .a3-bar .nm i{font-style:normal;font-size:17px;font-weight:500;letter-spacing:2px;} .a3-bar .sy{position:absolute;left:158px;right:0;bottom:100%;display:flex;align-items:stretch;background:rgba(5,10,22,.94);font-size:18px;line-height:1.25;text-transform:none;animation:a3wide .5s .7s both cubic-bezier(.2,.9,.3,1);} .a3-bar .sy i{display:flex;align-items:center;padding:0 12px;background:#facc15;color:#0b1220;font-style:normal;font-weight:700;font-size:15px;text-transform:uppercase;white-space:nowrap;} .a3-bar .sy span{padding:7px 14px;} @media (max-width:37.5em){.a3-bar .sy{left:92px;font-size:12px;} .a3-bar .sy i{font-size:9px;padding:0 6px;} .a3-bar .sy span{padding:4px 7px;}} .a3-bar.off{opacity:0;transition:opacity .28s;}
        @keyframes a3up{from{opacity:0;transform:translateY(60px);}to{opacity:1;transform:none;}} @keyframes a3wide{from{clip-path:inset(0 100% 0 0);}to{clip-path:inset(0 0 0 0);}}
        @media (max-width:37.5em){.a3-pre{bottom:150px;} .a3-pre small{font-size:12px;padding:3px 12px;} .a3-pre .tm{gap:7px;padding:7px 8px;border-left-width:5px;flex-direction:column;} .a3-pre .tm.r{border-right-width:5px;flex-direction:column;} .a3-pre img{width:50px;height:50px;} .a3-pre b{font-size:14px;} .a3-pre i{font-size:15px;padding:0 2px;} .a3-bar{bottom:150px;height:92px;} .a3-bar .lg{display:none;} .a3-bar .ph{width:92px;height:96px;bottom:34px;} .a3-bar .ph canvas,.a3-bar .ph img{width:88px;height:96px;} .a3-bar .ph .rd{width:72px;height:72px;} .a3-bar .st{margin-left:92px;} .a3-bar .tt{display:none;} .a3-bar .c small{font-size:9px;letter-spacing:0;} .a3-bar .c b{font-size:19px;} .a3-bar .nm{gap:7px;padding:3px 9px;height:34px;border-bottom-width:4px;} .a3-bar .nm b{font-size:16px;} .a3-bar .nm span{font-size:18px;} .a3-bar .nm i{font-size:10px;letter-spacing:.5px;}}
        .a3-cup{left:0;right:0;bottom:9%;display:none;justify-content:center;align-items:center;gap:16px;} .a3-cup.on{display:flex;} .a3-cup img{width:84px;height:84px;object-fit:contain;filter:drop-shadow(0 4px 10px #000);} .a3-cup div{padding:8px 24px 10px 18px;background:linear-gradient(90deg,rgba(5,10,22,.92),rgba(5,10,22,.6));border-left:7px solid;line-height:1.12;animation:a3in .5s both cubic-bezier(.2,.9,.3,1);} .a3-cup b{display:block;font-size:46px;font-weight:700;text-transform:uppercase;color:#ffd54a;} .a3-cup small{display:block;font-size:16px;letter-spacing:2px;color:#e2e8f0;} .a3-cup.k3{bottom:auto;top:34px;justify-content:flex-start;left:40px;} .a3-cup.k3 b{font-size:32px;} .a3-cup.k3 img{width:58px;height:58px;}
        .a3-vf{position:absolute;inset:5% 6%;display:none;pointer-events:none;font-family:"Oswald","Arial Narrow",sans-serif;color:#fff;zoom:var(--a3k,1);} .a3-vf.on{display:block;} .a3-vf::before{content:"";position:fixed;inset:0;box-shadow:inset 0 0 180px 60px rgba(0,0,0,.7);} .a3-vf::after{content:"+";position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);font-size:40px;font-weight:300;opacity:.7;} .a3-vf i{position:absolute;width:46px;height:46px;border:3px solid rgba(255,255,255,.85);} .a3-vf i:nth-child(1){left:0;top:0;border-right:0;border-bottom:0;} .a3-vf i:nth-child(2){right:0;top:0;border-left:0;border-bottom:0;} .a3-vf i:nth-child(3){left:0;bottom:0;border-right:0;border-top:0;} .a3-vf i:nth-child(4){right:0;bottom:0;border-left:0;border-top:0;} .a3-vf b{position:absolute;left:62px;top:8px;color:#ef4444;font-size:24px;letter-spacing:2px;animation:a3rec 1s steps(2) infinite;} .a3-vf span{position:absolute;left:62px;bottom:8px;font-size:22px;letter-spacing:1px;} .a3-vf img{position:absolute;right:14px;bottom:14px;width:96px;opacity:.92;border-radius:6px;} @keyframes a3rec{50%{opacity:.15;}}
        .a3-photo{display:none;inset:0;border:16px solid #f8fafc;border-bottom-width:30px;box-sizing:border-box;box-shadow:inset 0 0 60px rgba(0,0,0,.5);}
        @media (max-width:37.5em){.a3-cup{bottom:140px;gap:8px;} .a3-cup img{width:52px;height:52px;} .a3-cup b{font-size:25px;} .a3-cup small{font-size:12px;letter-spacing:1px;} .a3-cup.k3{bottom:auto;top:22px;left:18px;} .a3-cup.k3 b{font-size:20px;} .a3-cup.k3 img{width:40px;height:40px;} .a3-photo{border-width:9px;border-bottom-width:18px;}}
        .a3-post{left:0;top:0;display:none;color:#fde047;font:italic 900 34px sans-serif;text-shadow:0 0 4px #0b1220,0 2px 6px #0b1220,0 0 18px rgba(253,224,71,.6);}
        #arc-ov.a3>.arc-box,#arc-ov.a3>.arc-box~div{position:relative;z-index:2;}
        #arc-ov.a3 #arc-cv{box-shadow:none;}
    </style>`;
    wrap.appendChild(rn.domElement);
    const div = c => { const d = document.createElement("div"); d.className = c; wrap.appendChild(d); return d; };
    div("a3-vig"); R.tags = [div("a3-tag"), div("a3-tag")]; R.me = [div("a3-me"), div("a3-me r")]; R.sh = { cup: div("a3-cup"), photo: div("a3-photo"), goal: div("a3-goal"), low: div("a3-low"), walk: div("a3-walk"), skip: div("a3-skip"), wipe: div("a3-wipe"), wk: -1 }; R.sh.wipe.innerHTML = "<i></i><i></i><img alt=\"\">"; R.postEl = div("a3-post"); R.postEl.textContent = "TYČ!"; R.dim = div("a3-dim"); R.flash = div("a3-flash"); R.wrap = wrap;
    // dotyk mimo svislý herní panel (tablet na šířku) se předá původnímu ovládání
    ["pointerdown", "pointermove", "pointerup", "pointercancel"].forEach(n => rn.domElement.addEventListener(n, e => {
        const cv = document.getElementById("arc-cv"); if (!cv || e.pointerType === "mouse") return;
        e.preventDefault(); cv.dispatchEvent(new PointerEvent(e.type, e));
    }, { passive: false }));

    const sc = R.scene = new T.Scene(); sc.background = new T.Color("#070b14");
    R.cam = new T.PerspectiveCamera(32, 1, 0.1, 320);
    R.aim = new T.PerspectiveCamera();          // pomocná kamera pro výpočet natočení
    R.from = { p: new T.Vector3(), q: new T.Quaternion(), f: 32, t: 1 };
    R.focus = { x: 0, z: 0 };
    R.ray = new T.Raycaster(); R.v = new T.Vector3(); R.c = new T.Color();

    buildLights(); buildFloor(); buildBoards(); buildGoals(); buildHall(); buildStands(); buildBench(); buildFlags(); buildShow(); buildCube(); buildBall(); buildMarkers(); buildFx();

    const coarse = window.matchMedia && matchMedia("(pointer: coarse)").matches;
    R.autoQ = MOB ? 0 : coarse ? 1 : 2; setQuality(typeof db.arcQ === "number" ? clamp(db.arcQ, 0, 2) : R.autoQ);
}

/* ---------- světla ---------- */
function buildLights() {
    const sc = R.scene;
    sc.add(R.hemi = new T.HemisphereLight("#dbe8ff", "#31456b", 1.15));
    const sun = R.sun = new T.DirectionalLight("#fff6e6", 2.5);
    sun.castShadow = true; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 5;
    const c = sun.shadow.camera; c.left = -15; c.right = 15; c.top = 12; c.bottom = -12; c.near = 2; c.far = 36;
    sc.add(sun, sun.target);
    const fill = new T.DirectionalLight("#bcd4ff", 0.8); fill.position.set(-8, 14, -10); sc.add(R.fill = fill);
    // prostředí pro odlesky: tmavá hala se svítícími panely na stropě
    const es = new T.Scene(), box = new T.BoxGeometry(1, 1, 1);
    const room = new T.Mesh(box, new T.MeshBasicMaterial({ color: "#1a2436", side: T.BackSide })); room.scale.set(40, 14, 22); room.position.y = 6; es.add(room);
    const lamp = new T.MeshBasicMaterial({ color: new T.Color(9, 9, 9.4) });
    for (let i = -3; i <= 3; i++) for (const z of [-5, 5]) { const m = new T.Mesh(box, lamp); m.scale.set(3, 0.2, 1); m.position.set(i * 5, 12, z); es.add(m); }
    const pm = new T.PMREMGenerator(R.rn); sc.environment = pm.fromScene(es, 0.03).texture; sc.environmentIntensity = 0.45; pm.dispose();
}

/* ---------- podlaha ---------- */
function buildFloor() {
    const a = HX - RC, b = HZ - RC, sh = new T.Shape();
    sh.absarc(a, b, RC, 0, Math.PI / 2); sh.absarc(-a, b, RC, Math.PI / 2, Math.PI);
    sh.absarc(-a, -b, RC, Math.PI, Math.PI * 1.5); sh.absarc(a, -b, RC, Math.PI * 1.5, Math.PI * 2);
    const g = new T.ShapeGeometry(sh, 16), p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + HX) / (2 * HX), (p.getY(i) + HZ) / (2 * HZ));
    g.rotateX(-Math.PI / 2);
    // reliéf plastových dlaždic: spáry a protiskluzové body
    const cv = canvas(256, 256), c = cv.getContext("2d"); c.fillStyle = "#808080"; c.fillRect(0, 0, 256, 256);
    c.strokeStyle = "#202020"; c.lineWidth = 5; c.strokeRect(0, 0, 256, 256);
    c.fillStyle = "#a8a8a8"; for (let i = 1; i < 10; i++) for (let j = 1; j < 10; j++) { c.beginPath(); c.arc(i * 25.6, j * 25.6, 5, 0, 7); c.fill(); }
    const bump = new T.CanvasTexture(cv); bump.wrapS = bump.wrapT = T.RepeatWrapping; bump.repeat.set(2 * HX / 1.8, 2 * HZ / 1.8); bump.anisotropy = R.aniso;
    R.floorMat = new T.MeshStandardMaterial({ roughness: 0.46, metalness: 0, bumpMap: bump, bumpScale: 0.7 });
    const m = new T.Mesh(g, R.floorMat); m.receiveShadow = true; R.scene.add(m);
    const out = new T.Mesh(new T.PlaneGeometry(90, 64), R.outM = new T.MeshStandardMaterial({ color: "#1b2331", roughness: 0.85 }));
    out.rotation.x = -Math.PI / 2; out.position.y = -0.03; R.scene.add(out);
}
// textura hřiště: stejné čáry jako ve 2D, jen ve vysokém rozlišení
function floorTexture(A, logo) {
    const W = QUAL[R.q].floor, k = W / FW, cv = canvas(W, Math.round(FH * k)), c = cv.getContext("2d");
    c.scale(k, k); c.translate(-ARC.X0, -ARC.Y0);      // dál se kreslí přímo v herních souřadnicích
    const g = c.createRadialGradient(ARC.CX, ARC.CY, 40, ARC.CX, ARC.CY, 810);
    g.addColorStop(0, "#3f8fe0"); g.addColorStop(0.6, "#2f7acb"); g.addColorStop(1, "#235fa8");
    c.fillStyle = g; c.fillRect(ARC.X0, ARC.Y0, FW, FH);
    const r = rng(11), TS = 45;
    for (let x = ARC.X0; x < ARC.X1; x += TS) for (let y = ARC.Y0; y < ARC.Y1; y += TS) {
        const v = (r() - 0.5) * 0.1; c.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,20,70,${-v})`; c.fillRect(x, y, TS, TS);
    }
    c.fillStyle = "rgba(4,24,70,.3)";
    for (let x = ARC.X0; x <= ARC.X1; x += TS) c.fillRect(x - 0.4, ARC.Y0, 0.8, FH);
    for (let y = ARC.Y0; y <= ARC.Y1; y += TS) c.fillRect(ARC.X0, y - 0.4, FW, 0.8);
    // brankoviště
    [[ARC.GL, 1], [ARC.GR, -1]].forEach(([x, d]) => {
        c.beginPath(); c.arc(x, ARC.CY, 46, d > 0 ? -Math.PI / 2 : Math.PI / 2, d > 0 ? Math.PI / 2 : Math.PI * 1.5); c.closePath();
        c.fillStyle = "#8fc3ea"; c.fill(); c.strokeStyle = "#d3202a"; c.lineWidth = 2.6; c.stroke();
    });
    const line = (x, w, col) => { c.fillStyle = col; c.fillRect(x - w / 2, ARC.Y0, w, FH); };
    line(ARC.CX, 6, "#d3202a"); line(ARC.GL, 2.6, "#d3202a"); line(ARC.GR, 2.6, "#d3202a");
    line(ARC.CX - 178, 6, "#17307e"); line(ARC.CX + 178, 6, "#17307e");
    c.strokeStyle = c.fillStyle = "#d3202a"; c.lineWidth = 2.6;
    // střed s logem nebo zkratkou domácích
    c.fillStyle = "#c3d3e6"; c.beginPath(); c.arc(ARC.CX, ARC.CY, 112, 0, 7); c.fill(); c.stroke();
    if (logo) { const q = Math.min(172 / logo.width, 172 / logo.height); c.drawImage(logo, ARC.CX - logo.width * q / 2, ARC.CY - logo.height * q / 2, logo.width * q, logo.height * q); }
    else { c.fillStyle = "#17307e"; c.font = "100px " + FN; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(db.teams[A.teams[A.homeTi]].abbr, ARC.CX, ARC.CY + 2); }
    // kruhy pro buly v pásmech
    c.fillStyle = "#d3202a";
    [[ARC.GL + 150, -175], [ARC.GL + 150, 175], [ARC.GR - 150, -175], [ARC.GR - 150, 175]].forEach(([x, o]) => {
        const y = ARC.CY + o; c.lineWidth = 2.4; c.beginPath(); c.arc(x, y, 112, 0, 7); c.stroke(); c.beginPath(); c.arc(x, y, 4.5, 0, 7); c.fill();
        c.lineWidth = 1.8; [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(q => {
            c.beginPath(); c.moveTo(x + q[0] * 18, y + q[1] * 6); c.lineTo(x + q[0] * 8, y + q[1] * 6); c.lineTo(x + q[0] * 8, y + q[1] * 14); c.stroke();
            c.beginPath(); c.moveTo(x + q[0] * 5, y + q[1] * 112); c.lineTo(x + q[0] * 5, y + q[1] * 118); c.stroke();
        });
    });
    // body pro buly ve středním pásmu
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(q => { c.beginPath(); c.arc(ARC.CX + q[0] * 141, ARC.CY + q[1] * 175, 4, 0, 7); c.fill(); });
    // jemné opotřebení povrchu
    for (let i = 0; i < 2600; i++) { c.fillStyle = r() < 0.5 ? "rgba(255,255,255,.05)" : "rgba(0,20,70,.07)"; c.fillRect(ARC.X0 + r() * FW, ARC.Y0 + r() * FH, 1 + r() * 5, 0.5 + r()); }
    return tex(cv);
}

/* ---------- mantinely a plexisklo ---------- */
// úsek obvodu: roh 45°, rovná část, roh 45°. Vrací body s normálou ven a délkou podél mantinelu.
const SECT = { near: [[-1, 1, 135, 90], [1, 1, 90, 45]], right: [[1, 1, 45, 0], [1, -1, 0, -45]], far: [[1, -1, -45, -90], [-1, -1, -90, -135]], left: [[-1, -1, -135, -180], [-1, 1, -180, -225]] };
function section(name, off, start) {
    const pts = []; let len = start;
    SECT[name].forEach(([sx, sz, a0, a1]) => {
        for (let i = 0; i <= 8; i++) {
            const a = (a0 + (a1 - a0) * i / 8) * Math.PI / 180, nx = Math.cos(a), nz = Math.sin(a);
            const bx = sx * (HX - RC), bz = sz * (HZ - RC), p = { x: bx + nx * (RC + off), z: bz + nz * (RC + off), nx, nz, bx0: bx + nx * RC, bz0: bz + nz * RC };
            const q = pts[pts.length - 1]; if (q) len += Math.hypot(p.bx0 - q.bx0, p.bz0 - q.bz0);
            p.len = len; pts.push(p);
        }
    });
    return pts;
}
function strip(pts, y0, y1, uk, inside) {
    const pos = [], nor = [], uv = [], idx = [], s = inside ? -1 : 1;
    pts.forEach((p, i) => {
        for (const y of [y0, y1]) { pos.push(p.x, y, p.z); nor.push(p.nx * s, 0, p.nz * s); uv.push(p.len * uk * s, y === y0 ? 0 : 1); }
        if (i) { const a = (i - 1) * 2, b = i * 2; if (inside) idx.push(a, a + 1, b, a + 1, b + 1, b); else idx.push(a, b, a + 1, a + 1, b, b + 1); }
    });
    return geo(pos, nor, uv, idx);
}
function cap(inner, outer, y) {
    const pos = [], nor = [], uv = [], idx = [];
    inner.forEach((p, i) => {
        const o = outer[i]; pos.push(p.x, y, p.z, o.x, y, o.z); nor.push(0, 1, 0, 0, 1, 0); uv.push(0, 0, 0, 1);
        if (i) { const a = (i - 1) * 2, b = i * 2; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    });
    return geo(pos, nor, uv, idx);
}
function geo(pos, nor, uv, idx) {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new T.Float32BufferAttribute(nor, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}
function buildBoards() {
    R.boards = {}; let len = 0; const names = ["near", "right", "far", "left"];
    const total = names.reduce((l, n) => { const p = section(n, 0, l); return p[p.length - 1].len; }, 0), uk = 5 / total;
    R.adTex = []; R.capMats = [];
    names.forEach(n => {
        const p0 = section(n, 0, len), p1 = section(n, 0.14, len), pg = section(n, 0.07, len); len = p0[p0.length - 1].len;
        const face = new T.MeshStandardMaterial({ roughness: 0.35, transparent: true });
        const top = new T.MeshStandardMaterial({ color: "#1d4ed8", roughness: 0.4, transparent: true, side: T.DoubleSide });
        const glass = new T.MeshStandardMaterial({ color: "#cfe6ff", roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.1, depthWrite: false, side: T.DoubleSide, envMapIntensity: 2.2 });
        const post = new T.MeshStandardMaterial({ color: "#d5dde8", roughness: 0.35, metalness: 0.7, transparent: true });
        const grp = new T.Group(), gh = BOARDH + (n === "left" || n === "right" ? 2.1 : 1.5);
        const add = (g, m, o) => { const q = new T.Mesh(g, m); q.renderOrder = o; grp.add(q); return q; };
        add(strip(p0, 0, BOARDH, uk, true), face, 1).receiveShadow = true;
        add(strip(p1, 0, BOARDH, uk, false), face, 1);
        add(cap(p0, p1, BOARDH), top, 2);
        add(strip(pg, BOARDH, gh, 1, false), glass, 6);
        add(strip(pg, gh, gh + 0.05, 1, false), top, 6);
        // sloupky plexiskla po 2,4 m
        const spots = []; let next = p0[0].len;
        for (let i = 1; i < pg.length; i++) { const a = pg[i - 1], b = pg[i]; while (next <= b.len) { const k = (next - a.len) / ((b.len - a.len) || 1); spots.push([a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k, Math.atan2(a.nx, a.nz)]); next += 2.4; } }
        const im = new T.InstancedMesh(new T.BoxGeometry(0.07, gh - BOARDH, 0.05), post, spots.length), o = new T.Object3D();
        spots.forEach((s, i) => { o.position.set(s[0], (gh + BOARDH) / 2, s[1]); o.rotation.set(0, s[2], 0); o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
        im.renderOrder = 5; grp.add(im); R.scene.add(grp);
        R.boards[n] = { face, top, glass, post, a: 1 }; R.capMats.push(top);
    });
}
// reklamy vymyšlených firem + jména obou týmů
function adTexture(A) {
    const W = 4096, H = 144, cv = canvas(W, H), c = cv.getContext("2d");
    const t0 = A.colors[0], t1 = A.colors[1], lum = h => kitLum(h) > 0.55;
    const ads = [
        ["BUKOVKA UZENINY", "#b91c1c", "#ffffff"], [String(A.teams[0]).toUpperCase(), t0.body, lum(t0.body) ? "#0f172a" : "#ffffff"],
        ["KLADIVOSTAV", "#facc15", "#111827"], ["RYCHLOŠNEK KURÝR", "#ffffff", "#15803d"],
        ["GUMOKOL PNEU", "#111827", "#fb923c"], [String(A.teams[1]).toUpperCase(), t1.body, lum(t1.body) ? "#0f172a" : "#ffffff"],
        ["LIMOŇÁDA KAPKA", "#0ea5e9", "#ffffff"], ["BANKA POD POLŠTÁŘ", "#ffffff", "#1e3a8a"]];
    const own = R.arena && R.arena.ads; if (own) ads.splice(0, ads.length, ...own(A)); const w = W / ads.length; c.textAlign = "center"; c.textBaseline = "middle";
    ads.forEach(([txt, bg, fg], i) => {
        const x = i * w; c.fillStyle = "#f4f7fb"; c.fillRect(x, 0, w, H); c.fillStyle = bg; c.fillRect(x + 10, 12, w - 20, 100);
        c.fillStyle = "rgba(255,255,255,.1)"; c.fillRect(x + 10, 12, w - 20, 46);
        let fs = 78; c.font = fs + "px " + FN; while (c.measureText(txt).width > w - 60 && fs > 24) { fs -= 2; c.font = fs + "px " + FN; }
        c.fillStyle = fg; c.fillText(txt, x + w / 2, 66);
        c.fillStyle = "rgba(30,41,59,.5)"; c.fillRect(x - 1, 0, 2, H);
    });
    c.fillStyle = "#eab308"; c.fillRect(0, H - 22, W, 22); c.fillStyle = "rgba(0,0,0,.25)"; c.fillRect(0, H - 23, W, 2);
    return tex(cv, true);
}

/* ---------- branky ----------
   183 x 122 cm. Síť je pružina: každý bod má výchylku a rychlost, tahá ho zpátky klid i sousedé. Okraje drží rám. */
const DTOP = 0.5, RAD = 0.2;      // hloubka nahoře, zaoblení zadních rohů
const netDepth = y => GOALD + (DTOP - GOALD) * clamp(y / GOALH, 0, 1);
function netPath(u, v) {          // obrys sítě v půdorysu od tyče k tyči (u = 0..1) ve výšce v = 0..1
    const D = GOALD + (DTOP - GOALD) * v, W = GOALW, r = RAD, a = D - r, b = 2 * (W - r), q = Math.PI / 2 * r, L = 2 * a + 2 * q + b; let s = u * L;
    if (s < a) return [s, -W]; s -= a;
    if (s < q) { const t = s / r; return [a + Math.sin(t) * r, -W + r - Math.cos(t) * r]; } s -= q;
    if (s < b) return [D, -W + r + s]; s -= b;
    if (s < q) { const t = s / r; return [a + Math.cos(t) * r, W - r + Math.sin(t) * r]; } s -= q;
    return [a - s, W];
}
function buildGoals() {
    const red = new T.MeshStandardMaterial({ color: "#e01e26", roughness: 0.3, metalness: 0.25 }), white = new T.MeshStandardMaterial({ color: "#e8edf4", roughness: 0.4, metalness: 0.3 });
    const cv = canvas(64, 64), c = cv.getContext("2d"); c.strokeStyle = "#ffffff"; c.lineWidth = 13; c.strokeRect(0, 0, 64, 64);
    const nt = tex(cv, true), net = new T.MeshStandardMaterial({ map: nt, transparent: true, side: T.DoubleSide, roughness: 0.9, depthWrite: false, color: "#f6f8fc" });
    R.lamps = []; R.goals = {};
    [-1, 1].forEach(d => {
        const g = new T.Group(); g.position.x = d * GLX; R.scene.add(g); const W = GOALW, Hh = GOALH, post = red.clone(); post.emissive.set("#ffd75e"); post.emissiveIntensity = 0;
        const tube = (pts, r, m) => { const q = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p => new T.Vector3(p[0] * d, p[1], p[2])), false, "catmullrom", 0.05), Math.max(8, pts.length * 2), r, 10), m); q.castShadow = true; g.add(q); };
        [-W, W].forEach(z => tube([[0, 0, z], [0, Hh / 2, z], [0, Hh, z]], 0.034, post));
        tube([[0, Hh, -W - 0.03], [0, Hh, 0], [0, Hh, W + 0.03]], 0.034, post);
        const rail = (v, y, r) => { const p = []; for (let i = 0; i <= 30; i++) { const q = netPath(i / 30, v); p.push([q[0], y, q[1]]); } tube(p, r, white); };
        rail(0, 0.03, 0.03); rail(1, Hh, 0.02); tube([[DTOP, Hh, 0], [(GOALD + DTOP) / 2, Hh / 2, 0], [GOALD, 0.03, 0]], 0.014, white);
        const sheet = (nu, nv, f, ru, rv) => {      // síť z bodů, které se dají rozvlnit
            const pos = [], nor = [], uv = [], idx = [], N = (nu + 1) * (nv + 1), pin = new Float32Array(N);
            for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
                const p = f(i / nu, j / nv), k = j * (nu + 1) + i; pos.push(p[0] * d, p[1], p[2]); nor.push(0, 1, 0); uv.push(i / nu * ru, j / nv * rv); pin[k] = i && j && i < nu && j < nv ? 1 : 0;
                if (i && j) { const a = (j - 1) * (nu + 1) + i - 1; idx.push(a, a + 1, a + nu + 1, a + 1, a + nu + 2, a + nu + 1); }
            }
            const gg = geo(pos, nor, uv, idx); gg.computeVertexNormals(); const m = new T.Mesh(gg, net); m.renderOrder = 3; m.frustumCulled = false; g.add(m);
            const out = gg.attributes.normal.array.slice(); for (let k = 0; k < N; k++) { const o = out[k * 3] * d * 0.4 + out[k * 3 + 1] * 0.2 + out[k * 3 + 2] * Math.sign(pos[k * 3 + 2]); if (out[k * 3] * d + out[k * 3 + 1] + o < 0) for (let q = 0; q < 3; q++) out[k * 3 + q] *= -1; }
            return { gg, nu, nv, N, pin, out, base: new Float32Array(pos), z: new Float32Array(N), v: new Float32Array(N), on: false };
        };
        const wrapNet = sheet(44, 14, (u, v) => { const p = netPath(u, v); return [p[0], 0.03 + (Hh - 0.03) * v, p[1]]; }, 46, 20);
        const roof = sheet(26, 6, (u, v) => { const p = netPath(u, 1); return [p[0] * v, Hh, -W + 2 * W * u + (p[1] + W - 2 * W * u) * v]; }, 30, 8);
        R.goals[d] = { d, post, nets: [wrapNet, roof] };
        // červené světlo za brankou
        const lm = new T.MeshStandardMaterial({ color: "#7f1d1d", emissive: "#ff1a1a", emissiveIntensity: 0 });
        const lamp = new T.Mesh(new T.SphereGeometry(0.2, 16, 12), lm); lamp.position.set(d * (HX + 0.1), BOARDH + 2.35, 0); const pole = new T.Mesh(new T.CylinderGeometry(0.035, 0.035, 2.2, 8).translate(0, -1.25, 0), new T.MeshStandardMaterial({ color: "#4b5563", roughness: 0.5 })), foot = new T.Mesh(new T.CylinderGeometry(0.15, 0.17, 0.1, 16).translate(0, -0.18, 0), pole.material); lamp.add(pole, foot); R.scene.add(lamp); R.lamps.push({ d, m: lm, g: lamp });
    });
    R.goalLight = new T.PointLight("#ff2a1a", 0, 14, 1.4); R.goalLight.position.set(GLX, 3, 0); R.scene.add(R.goalLight);
}
// náraz do sítě: bod ve světě, směr a síla
function netHit(d, x, y, z, vx, vy, vz, rad) {
    const G = R.goals[d], lx = x - d * GLX, r2 = 2 * (rad || 0.28) * (rad || 0.28);
    G.nets.forEach(n => { for (let k = 0; k < n.N; k++) { if (!n.pin[k]) continue; const a = n.base[k * 3] - lx, b = n.base[k * 3 + 1] - y, c = n.base[k * 3 + 2] - z, e = Math.exp(-(a * a + b * b + c * c) / r2); if (e > 0.01) n.v[k] += e * (vx * n.out[k * 3] + vy * n.out[k * 3 + 1] + vz * n.out[k * 3 + 2]); } n.on = true; });
}
function updateNets(dt) {
    if (dt <= 0) return; const st = Math.min(8, Math.ceil(dt * 120)), h = Math.min(1 / 90, dt / st);
    [-1, 1].forEach(d => R.goals[d].nets.forEach(n => {
        if (!n.on) return; const w = n.nu + 1, z = n.z, v = n.v; let e = 0;
        for (let s = 0; s < st; s++) {
            for (let k = 0; k < n.N; k++) if (n.pin[k]) v[k] = (v[k] + h * (2600 * ((z[k - 1] + z[k + 1] + z[k - w] + z[k + w]) / 4 - z[k]) - 70 * z[k])) * (1 - 3.4 * h);
            for (let k = 0; k < n.N; k++) if (n.pin[k]) { z[k] = clamp(z[k] + v[k] * h, -0.3, 0.3); }
        }
        const p = n.gg.attributes.position.array; for (let k = 0; k < n.N; k++) { e = Math.max(e, Math.abs(z[k]), Math.abs(v[k]) * 0.05); for (let q = 0; q < 3; q++) p[k * 3 + q] = n.base[k * 3 + q] + n.out[k * 3 + q] * z[k]; }
        if (e < 0.0015) { n.on = false; z.fill(0); v.fill(0); p.set(n.base); }
        n.gg.attributes.position.needsUpdate = true; n.gg.computeVertexNormals();
    }));
}

/* ---------- míček v síti ----------
   Hra míček na brankové čáře zastaví. Pro oko ale doletí do sítě, rozvlní ji a spadne na podlahu. */
function netBall(A, dt) {
    const P = A.puck, b = R.ballPos;
    if (A.rip && A.rip !== R.rip) {
        R.rip = A.rip; const d = A.rip.x > ARC.CX ? 1 : -1, v = R.lastV || { x: 0, z: 0 }, sp = Math.hypot(v.x, v.z), k = clamp(sp, 11, 19) / (sp || 1);
        R.gb = { d, puck: P, st: A.state, x: d * GLX, y: clamp(R.ballY || BR, BR, GOALH - 0.12), z: clamp(toWorld(P.x, P.y).z, -GOALW + 0.14, GOALW - 0.14), vx: sp ? Math.abs(v.x * k) * d : 13 * d, vy: 0.6, vz: sp ? v.z * k : 0 };
    } else if (!A.rip) R.rip = null;
    const g = R.gb; if (!g) return false; if (g.puck !== P || P.owner || A.state !== g.st) { R.gb = null; return false; }
    let t = dt * (A.state === "replay" ? (A.rp && A.rp.slow ? 0.3 : 0.85) : 0.75);
    while (t > 1e-5) {
        const h = Math.min(0.006, t); t -= h; g.vy -= 9.8 * h; g.x += g.vx * h; g.y += g.vy * h; g.z += g.vz * h;
        const dep = netDepth(g.y) - BR * 0.6; let lx = g.x * g.d - GLX;
        if (lx > dep) { if (g.vx * g.d > 0.6) netHit(g.d, g.x, g.y, g.z, g.vx * 0.62, g.vy * 0.2, g.vz * 0.3); g.x = g.d * (GLX + dep); g.vx *= -0.1; g.vz *= 0.35; g.vy *= 0.4; }
        if (lx < 0.12) { g.x = g.d * (GLX + 0.12); g.vx = Math.abs(g.vx) * 0.3 * g.d; }
        const w = GOALW - BR; if (Math.abs(g.z) > w) { if (Math.abs(g.vz) > 0.6) netHit(g.d, g.x, g.y, g.z, 0, 0, g.vz * 0.6); g.z = Math.sign(g.z) * w; g.vz *= -0.15; }
        if (g.y > GOALH - BR) { g.y = GOALH - BR; if (g.vy > 0) g.vy *= -0.2; }
        if (g.y < BR) { g.y = BR; g.vy = Math.abs(g.vy) > 0.5 ? -g.vy * 0.4 : 0; const f = Math.exp(-5 * h); g.vx *= f; g.vz *= f; }
    }
    b.set(g.x, g.y, g.z); return true;
}
// střela zvenku do sítě (hra ji jen odrazí)
function netOutside(A) {
    const P = A.puck, v = R.lastV, n = { x: P.vx * S, z: P.vy * S };
    if (v && !P.owner && !P.goalIn && A.state !== "replay" && v.x * n.x + v.z * n.z < 0) { const b = R.ballPos, d = Math.sign(b.x), lx = b.x * d - GLX; if (lx > 0.02 && lx < GOALD + 0.35 && Math.abs(b.z) < GOALW + 0.35) netHit(d, b.x, clamp(b.y, 0.15, 1), b.z, v.x * 0.35, 0, v.z * 0.35); }
    if (Math.hypot(n.x, n.z) > 1 || P.owner) R.lastV = n;
}
/* ---------- hala: stěny, strop, světelné rampy ---------- */
function buildHall() {
    const sc = R.scene;
    const cv = canvas(512, 256), c = cv.getContext("2d"), g = c.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, "#1a2436"); g.addColorStop(1, "#3d506e"); c.fillStyle = g; c.fillRect(0, 0, 512, 256);
    c.fillStyle = "rgba(0,0,0,.25)"; for (let x = 0; x < 512; x += 32) c.fillRect(x, 0, 3, 256);
    const wt = tex(cv, true); wt.repeat.set(4, 1);
    const wall = new T.Mesh(new T.BoxGeometry(80, 14, 56), new T.MeshStandardMaterial({ map: wt, roughness: 0.95, side: T.BackSide })); wall.position.y = 6.9; sc.add(wall); R.wallMesh = wall; R.wallM = wall.material;
    const o = new T.Object3D(), beams = [], lamps = [], cases = [];
    for (let i = -3; i <= 3; i++) {                       // příhradové nosníky
        const x = i * 6.5; beams.push([x, 12.6, 0, 0.14, 0.14, 40], [x, 11.7, 0, 0.14, 0.14, 40]);
        for (let z = -19; z < 19; z += 2) beams.push([x, 12.15, z + 1, 0.07, 1.25, 0.07, (z / 2) % 2 ? 0.85 : -0.85]);
    }
    [-5.5, 5.5].forEach(z => { beams.push([0, 11.4, z, 40, 0.12, 0.12]); for (let i = -7; i <= 7; i++) { lamps.push([i * 2.5, 11.12, z, 1.5, 0.05, 0.55]); cases.push([i * 2.5, 11.22, z, 1.66, 0.16, 0.7]); } });
    const inst = (list, mat) => { const m = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), mat, list.length); list.forEach((b, i) => { o.position.set(b[0], b[1], b[2]); o.scale.set(b[3], b[4], b[5]); o.rotation.set(b[6] || 0, 0, 0); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); return m; };
    R.roof = new T.Group();
    R.roof.add(inst(beams, new T.MeshStandardMaterial({ color: "#46546b", roughness: 0.6, metalness: 0.5 })), inst(cases, new T.MeshStandardMaterial({ color: "#141a26" })), inst(lamps, R.lampM = new T.MeshBasicMaterial({ color: new T.Color(5, 5, 5.3) })));
    R.roof.scale.set(1.5, 1, 1.35); sc.add(R.roof);
}

/* =====================================================================
   HALY TÝMŮ: domácí tým může mít vlastní halu a povrch, ostatní hrají v obecné
   ===================================================================== */
const ARENAS = { "HBC Plzeň": { key: "plz", build: buildPlzen, floor: floorPlzen, paint: paintPlzen, cap: "#eef2f6", out: "#747a81", sky: "#f2f6fb", gnd: "#8f979f",
    ads: A => { const o = String(A.teams[1 - A.homeTi]).toUpperCase(), k = A.colors[1 - A.homeTi].body; return [["HBC PLZEŇ", "#10151f", "#ffffff"], ["LIMOŇÁDA KAPKA", "#f8fafc", "#0b6fb8"], ["BUKOVKA UZENINY", "#f8fafc", "#b91c1c"], [o, k, kitLum(k) > 0.55 ? "#0f172a" : "#ffffff"], ["GUMOKOL PNEU", "#10151f", "#fb923c"], ["BANKA POD POLŠTÁŘ", "#f8fafc", "#1e3a8a"], ["KLADIVOSTAV", "#facc15", "#111827"], ["RYCHLOŠNEK KURÝR", "#f8fafc", "#15803d"], ["PLZEŇ FANDÍ!", "#1c3f94", "#ffffff"], ["SÁDROVKA & SYN", "#f8fafc", "#475569"]]; } } };
/* ---------- areály ve skutečné velikosti ----------
   Areály jsou rozkreslené kolem původního hřiště 36 x 17,6 m. Tady se po postavení rozestoupí kolem hřiště 56 x 28 m:
   co stálo u mantinelu, stojí u mantinelu dál, dlouhé věci (tribuny, ploty, střechy) se prodlouží, lidé, domy, auta a nápisy si velikost nechají. */
const growV = (v, a, b) => Math.abs(v) <= a ? v * b / a : v + Math.sign(v) * (b - a);
function GX(v) { return growV(v, HX0, HX); }
function GZ(v) { return growV(v, HZ0, HZ); }
function growArena(N) {
    const W = p => { p.x = GX(p.x); p.z = GZ(p.z); return p; }, M = new T.Matrix4(), I = new T.Matrix4(), c = [0, 1, 2].map(() => new T.Vector3()), p = new T.Vector3(), q = new T.Vector3(), a = new T.Vector3(), b = new T.Vector3();
    N.g.updateMatrixWorld(true);
    const shift = o => { q.setFromMatrixPosition(o.matrixWorld); W(q); o.position.copy(o.parent.worldToLocal(q)); };
    const walk = o => {
        if (o.userData.raw) return; if (o.userData.unit) { shift(o); return; }
        if (o.isInstancedMesh) {
            const G = o.geometry.parameters || {}, bx = o.geometry.type === "BoxGeometry" && G.width === 1 && G.height === 1 && G.depth === 1; I.copy(o.matrixWorld).invert();
            for (let i = 0; i < o.instanceMatrix.count; i++) {
                o.getMatrixAt(i, M); M.premultiply(o.matrixWorld); M.extractBasis(c[0], c[1], c[2]); p.setFromMatrixPosition(M); q.copy(p); W(q); const mid = q.clone();
                if (bx) c.forEach(v => { if (Math.hypot(v.x, v.z) < 2.4) return; W(a.copy(p).addScaledVector(v, 0.5)); W(b.copy(p).addScaledVector(v, -0.5)); v.copy(a).sub(b); mid.add(a.add(b).multiplyScalar(0.5).sub(q)); });
                M.makeBasis(c[0], c[1], c[2]).setPosition(mid); M.premultiply(I); o.setMatrixAt(i, M);
            }
            o.instanceMatrix.needsUpdate = true;
        } else if (o.isMesh) {
            const m = Array.isArray(o.material) ? o.material[0] : o.material, rep = m.map && m.map.wrapS === T.RepeatWrapping, pl = o.geometry.type === "PlaneGeometry", A = o.geometry.attributes.position, bb = new T.Box3().setFromObject(o), s = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z);
            if (s > 120) return; if (s < 4 || (pl && m.map && !rep)) { shift(o); return; }
            const g = o.geometry = o.geometry.clone(), P = g.attributes.position, w0 = pl ? a.fromBufferAttribute(A, 0).applyMatrix4(o.matrixWorld).distanceTo(b.fromBufferAttribute(A, 1).applyMatrix4(o.matrixWorld)) : 0; I.copy(o.matrixWorld).invert();
            for (let i = 0; i < P.count; i++) { W(q.fromBufferAttribute(A, i).applyMatrix4(o.matrixWorld)); q.applyMatrix4(I); P.setXYZ(i, q.x, q.y, q.z); }
            g.boundingSphere = g.boundingBox = null;
            if (pl && rep) { const w1 = a.fromBufferAttribute(P, 0).applyMatrix4(o.matrixWorld).distanceTo(b.fromBufferAttribute(P, 1).applyMatrix4(o.matrixWorld)), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * w1 / w0); }
        }
        o.children.slice().forEach(walk);
    };
    walk(N.g); const done = new Set();
    Object.values(N.stands).forEach(st => { if (done.has(st.seats)) return; const C = Math.cos(st.rot), D = Math.sin(st.rot); st.seats = st.seats.map(s => { const X = GX(s[0] * C + s[2] * D), Z = GZ(s[2] * C - s[0] * D); return [X * C - Z * D, s[1], Z * C + X * D]; }); done.add(st.seats); });
    N.flags.forEach(f => { f.x = GX(f.x); f.z = GZ(f.z); });
}

function setArena(A) {
    const D = ARENAS[String(A.teams[A.homeTi]).replace(/ (JUN|STŽ) \d\d\/\d\d$/, "")] || null; R.arenas = R.arenas || {};
    if (!R.arenas.def) {      // obecná hala se jen zabalí do skupiny, aby šla schovat
        const g = new T.Group(); R.scene.add(g); Object.values(R.stands).forEach(s => g.add(s.grp)); g.add(R.wallMesh); const rg = new T.Group(); g.add(rg); rg.add(R.roof);
        R.arenas.def = { g, stands: R.stands, roof: R.roof, flags: R.flags.list, lit: null, mats: [[R.stepMat.color], [R.seatMat.color], [R.crowdM.color], [R.wallM.color], [R.floorMat.color, 0.5], [R.lampM.color, 0.97]], out: "#1b2331", sky: "#dbe8ff", gnd: "#31456b" };
    }
    if (R.lit) R.lit.forEach(q => q.c.copy(q.b));
    const key = D ? D.key : "def"; if (D && !R.arenas[key]) { R.arenas[key] = Object.assign({}, D, D.build()); growArena(R.arenas[key]); R.scene.add(R.arenas[key].g); }
    const N = R.arenas[key]; R.arena = N; Object.values(R.arenas).forEach(q => { q.g.visible = q === N; });
    if (!N.lit) N.lit = N.mats.map(([c, k]) => ({ c, k: k || 0.72, b: c.clone() })); R.lit = N.lit; R.darkV = -1; R.trE = undefined; R.stands = N.stands; R.roof = N.roof; R.flags.list = N.flags; R.outM.visible = !N.open; if (N.out) R.outM.color.set(N.out); R.sun.color.set(N.sun || "#fff6e6"); R.hemi.color.set(N.sky); R.hemi.groundColor.set(N.gnd);
    // v pamÄ›ti zĹŻstĂˇvajĂ­ jen tĹ™i poslednĂ­ haly, starĹˇĂ­ se uvolnĂ­ a pĹ™Ă­ĹˇtÄ› postavĂ­ znovu
    R.arenaQ = (R.arenaQ || []).filter(k => k !== key); if (key !== "def") R.arenaQ.push(key);
    while (R.arenaQ.length > 3) { const k = R.arenaQ.shift(), old = R.arenas[k], keep = new Set([R.cubeTex, ...(R.treeT || []), ...(R.treeG || []), ...R.logos]), ms = new Set(); delete R.arenas[k]; R.scene.remove(old.g); old.g.traverse(o => { if (o.isInstancedMesh) o.dispose(); if (o.geometry && !keep.has(o.geometry)) o.geometry.dispose(); if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => ms.add(m)); }); ms.forEach(m => { if (m === R.crowdM) return; if (m.map && !keep.has(m.map)) m.map.dispose(); m.dispose(); }); }
}

/* ---------- HBC Plzeň ---------- */
const PZ = { x: 21.6, n: 11.7, f: -15.6, eave: 6, top: 2.7, W: 27.3, H: 8.8 };
const pzRoof = z => PZ.eave + PZ.top * (1 - Math.pow((z - (PZ.n + PZ.f) / 2) / (PZ.W / 2), 2));
// povrch: světle šedé dlaždice, modré čáry, uprostřed velký znak s modrým kruhem
function floorPlzen(A, logo) {
    const W = QUAL[R.q].floor, k = W / FW, cv = canvas(W, Math.round(FH * k)), c = cv.getContext("2d"), r = rng(23), TS = 22.5, red = "#cf2a33", blue = "#1d4f9c"; c.scale(k, k); c.translate(-ARC.X0, -ARC.Y0);
    const g = c.createLinearGradient(ARC.X0, ARC.Y0, ARC.X1, ARC.Y1); g.addColorStop(0, "#8b949f"); g.addColorStop(0.5, "#979ea7"); g.addColorStop(1, "#88919d"); c.fillStyle = g; c.fillRect(ARC.X0, ARC.Y0, FW, FH);
    for (let x = ARC.X0; x < ARC.X1; x += TS) for (let y = ARC.Y0; y < ARC.Y1; y += TS) { const v = (r() - 0.5) * 0.07; c.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(30,45,70,${-v})`; c.fillRect(x, y, TS, TS); }
    c.fillStyle = "rgba(50,62,80,.17)"; for (let x = ARC.X0; x <= ARC.X1; x += TS) c.fillRect(x - 0.25, ARC.Y0, 0.5, FH); for (let y = ARC.Y0; y <= ARC.Y1; y += TS) c.fillRect(ARC.X0, y - 0.25, FW, 0.5);
    [[ARC.GL, 1], [ARC.GR, -1]].forEach(([x, d]) => { c.beginPath(); c.arc(x, ARC.CY, 46, d > 0 ? -Math.PI / 2 : Math.PI / 2, d > 0 ? Math.PI / 2 : Math.PI * 1.5); c.closePath(); c.fillStyle = "rgba(226,236,246,.5)"; c.fill(); c.strokeStyle = "#ffffff"; c.lineWidth = 3; c.stroke(); });
    const line = (x, w, col) => { c.fillStyle = col; c.fillRect(x - w / 2, ARC.Y0, w, FH); }; line(ARC.GL, 2.6, red); line(ARC.GR, 2.6, red); line(ARC.CX - 178, 8, blue); line(ARC.CX + 178, 8, blue); line(ARC.CX, 6, red);
    if (logo) { const q = 280 / logo.width, lg = canvas(logo.width, logo.height), e = lg.getContext("2d"); e.drawImage(logo, 0, 0); const I = e.getImageData(0, 0, lg.width, lg.height), D = I.data; for (let i = 0; i < D.length; i += 4) if (Math.abs(D[i] - 217) < 10 && Math.abs(D[i + 1] - 218) < 10 && Math.abs(D[i + 2] - 218) < 10) { D[i] = 128; D[i + 1] = 135; D[i + 2] = 143; } e.putImageData(I, 0, 0); c.drawImage(lg, ARC.CX - 0.4475 * 280, ARC.CY - 0.4475 * 280, 280, logo.height * q); }      // kruh je součást znaku, střed kruhu sedí na středu hřiště
    else { c.beginPath(); c.arc(ARC.CX, ARC.CY, 112, 0, 7); c.fillStyle = "#d9dada"; c.fill(); c.strokeStyle = "#0a53a0"; c.lineWidth = 6; c.stroke(); c.fillStyle = "#1c3f94"; c.font = "94px " + FN; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(db.teams[A.teams[A.homeTi]].abbr, ARC.CX, ARC.CY + 3); }
    c.globalAlpha = 0.5; line(ARC.CX, 5, red); c.globalAlpha = 1; c.strokeStyle = red; c.fillStyle = red;
    [[ARC.GL + 150, -175], [ARC.GL + 150, 175], [ARC.GR - 150, -175], [ARC.GR - 150, 175]].forEach(([x, o]) => { const y = ARC.CY + o; c.lineWidth = 1.6; c.beginPath(); c.arc(x, y, 112, 0, 7); c.stroke(); c.beginPath(); c.arc(x, y, 5, 0, 7); c.fill(); [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(q => { c.beginPath(); c.moveTo(x + q[0] * 18, y + q[1] * 7); c.lineTo(x + q[0] * 9, y + q[1] * 7); c.lineTo(x + q[0] * 9, y + q[1] * 14); c.stroke(); }); });
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(q => { const x = ARC.CX + q[0] * 141, y = ARC.CY + q[1] * 175; c.beginPath(); c.arc(x, y, 6, 0, 7); c.fill(); c.strokeStyle = "rgba(255,255,255,.75)"; c.lineWidth = 0.7; [-2.6, 2.6].forEach(d => { c.beginPath(); c.moveTo(x - 4, y + d); c.lineTo(x + 4, y + d); c.stroke(); }); });
    for (let i = 0; i < 2600; i++) { c.fillStyle = r() < 0.5 ? "rgba(255,255,255,.07)" : "rgba(40,50,70,.06)"; c.fillRect(ARC.X0 + r() * FW, ARC.Y0 + r() * FH, 1 + r() * 6, 0.4 + r()); }
    return tex(cv);
}
function buildPlzen() {
    const g = new T.Group(), P = PZ, o = new T.Object3D(), r = rng(41), L = (c, e) => new T.MeshLambertMaterial(Object.assign({ color: c }, e)), box = new T.BoxGeometry(1, 1, 1), mats = [], grp = {};
    ["far", "gal", "near", "left", "right"].forEach(n => { g.add(grp[n] = new T.Group()); });
    const M = { white: L("#dfe4e9"), conc: L("#a9adb0"), seat: L("#1f55b5"), steel: L("#c7cdd3"), dark: L("#22272e"), duct: new T.MeshStandardMaterial({ color: "#c9cfd6", roughness: 0.35, metalness: 0.75 }), rail: L("#2f62b8"), door: L("#eef1f4"), glass: new T.MeshBasicMaterial({ color: "#c4dbee" }), lamp: new T.MeshBasicMaterial({ color: new T.Color(4.2, 4.4, 4.8) }), truss: L("#b9bfc4") };
    // [x, y, z, šířka, výška, hloubka, otočení kolem x]
    const inst = (to, list, m) => { const q = new T.InstancedMesh(box, m, list.length); list.forEach((b, i) => { o.position.set(b[0], b[1], b[2]); o.scale.set(b[3], b[4], b[5]); o.rotation.set(b[6] || 0, 0, 0); o.updateMatrix(); q.setMatrixAt(i, o.matrix); }); q.frustumCulled = false; to.add(q); return q; };
    const sign = (to, w, h, x, y, z, ry, draw) => { const cv = canvas(1024, Math.round(1024 * h / w)); draw(cv.getContext("2d"), cv.width, cv.height); const q = new T.Mesh(new T.PlaneGeometry(w, h), L("#ffffff", { map: tex(cv) })); q.position.set(x, y, z); q.rotation.y = ry; to.add(q); mats.push([q.material.color]); };
    // trapézový plech
    const tin = (base, dark, n) => { const cv = canvas(256, 64), c = cv.getContext("2d"), w = 256 / n; c.fillStyle = base; c.fillRect(0, 0, 256, 64); for (let i = 0; i < n; i++) { c.fillStyle = dark; c.fillRect(i * w, 0, w * 0.22, 64); c.fillStyle = "rgba(255,255,255,.35)"; c.fillRect(i * w + w * 0.24, 0, w * 0.1, 64); } return tex(cv, true); };
    // střecha: oblouk z plechu, vaznice, bílé příhradové vazníky a řady zářivek
    const roof = new T.Group(), rr = new T.Group(); rr.add(roof); g.add(rr);
    {
        const pos = [], nor = [], uv = [], idx = [], n = 28;
        for (let i = 0; i <= n; i++) { const z = P.f + P.W * i / n, y = pzRoof(z), s = (pzRoof(z + 0.1) - pzRoof(z - 0.1)) / 0.2, l = Math.hypot(1, s); [-P.x, P.x].forEach((x, j) => { pos.push(x, y, z); nor.push(0, -1 / l, s / l); uv.push(j * 22, i); }); if (i) { const a = (i - 1) * 2, b = i * 2; idx.push(a, a + 1, b, a + 1, b + 1, b); } }
        const m = L("#8b9197", { map: tin("#9aa0a6", "#5f656b", 6) }); rr.add(new T.Mesh(geo(pos, nor, uv, idx), m));      // plech je vidět jen zespodu, TV kameře nevadí mats.push([m.color]);
        const pur = [], tr = [], lamps = [], cases = [], pm = L("#5b6168"); for (let i = 1; i < 12; i++) { const z = P.f + P.W * i / 12; pur.push([0, pzRoof(z) - 0.1, z, 2 * P.x, 0.2, 0.09]); } inst(roof, pur, pm); mats.push([pm.color]);
        for (let x = -18; x <= 18; x += 6) {
            const n2 = 14, pt = (i, d) => { const z = P.f + P.W * i / n2; return [z, pzRoof(z) - 0.28 - d * (0.35 + 0.75 * Math.sin(Math.PI * i / n2))]; }, seg = (a, b, w) => { const dz = b[0] - a[0], dy = b[1] - a[1]; tr.push([x, (a[1] + b[1]) / 2, (a[0] + b[0]) / 2, w, w, Math.hypot(dz, dy) + 0.03, -Math.atan2(dy, dz)]); };
            for (let i = 0; i < n2; i++) { seg(pt(i, 0), pt(i + 1, 0), 0.15); seg(pt(i, 1), pt(i + 1, 1), 0.15); seg(i % 2 ? pt(i, 1) : pt(i, 0), i % 2 ? pt(i + 1, 0) : pt(i + 1, 1), 0.07); }
        }
        inst(roof, tr, M.truss);
        for (let j = 0; j < 7; j++) { const z = P.f + 2.4 + j * 3.75, y = pzRoof(z) - 1.35 * Math.sin(Math.PI * (j + 1) / 8) - 0.3; for (let x = -19.2; x <= 19.3; x += 3.2) { lamps.push([x, y, z, 2.5, 0.05, 0.08]); cases.push([x, y + 0.06, z, 2.6, 0.07, 0.15]); } }
        const cut = 3 * 13; inst(rr, lamps.slice(0, cut), M.lamp); inst(rr, cases.slice(0, cut), M.white); inst(roof, lamps.slice(cut), M.lamp); inst(roof, cases.slice(cut), M.white);
    }
    // štítové zdi sledují oblouk střechy
    const endWall = (to, s, m) => {
        const pos = [], nor = [], uv = [], idx = [], n = 28;
        for (let i = 0; i <= n; i++) { const k = i / n, z = s < 0 ? P.n - P.W * k : P.f + P.W * k; [0, pzRoof(z)].forEach(y => { pos.push(s * P.x, y, z); nor.push(-s, 0, 0); uv.push(k, y / P.H); }); if (i) { const a = (i - 1) * 2, b = i * 2; idx.push(a, b, a + 1, a + 1, b, b + 1); } }
        to.add(new T.Mesh(geo(pos, nor, uv, idx), m)); mats.push([m.color]);
    };
    const mural = L("#ffffff"); endWall(grp.right, 1, mural);      // malba je za brankou, na kterou se útočí
    {
        const cv = canvas(2048, 660), c = cv.getContext("2d"), k = 2048 / P.W, X = v => v * k, Y = v => (P.H - v) * k; c.fillStyle = "#e6eaee"; c.fillRect(0, 0, 2048, 660); c.fillStyle = "rgba(90,105,120,.2)"; for (let x = 0; x < 2048; x += 14) c.fillRect(x, 0, 3, 660);
        const win = (x, y, w, h, lou) => {
            c.fillStyle = "#5b6670"; c.fillRect(X(x) - 4, Y(y + h) - 4, w * k + 8, h * k + 8); const q = c.createLinearGradient(0, Y(y + h), 0, Y(y)); q.addColorStop(0, "#a9cbe4"); q.addColorStop(1, "#dcebf6"); c.fillStyle = q; c.fillRect(X(x), Y(y + h), w * k, h * k);
            if (lou) for (let i = 0; i < 9; i++) { c.fillStyle = i % 2 ? "#e9efe9" : "#567a68"; c.fillRect(X(x), Y(y + h) + i * h * k / 9, w * k, h * k / 9); } else for (let i = 1; i < 4; i++) { c.fillStyle = "#6d7a86"; c.fillRect(X(x + w * i / 4) - 1, Y(y + h), 3, h * k); }
        };
        win(1.2, 4.4, 3.6, 1.2); win(6.2, 4.4, 3.6, 1.2); win(17.6, 4.5, 1.5, 1.1, 1); win(19.6, 4.5, 1.5, 1.1, 1); win(22.6, 4.4, 3.4, 1.2);
        const cols = ["#23406e", "#7a8794", "#b8c4cf", "#36597f", "#8d5f4a"];      // plakáty a týmové fotky
        for (let i = 0; i < 12; i++) { const x = 3 + (i % 6) * 1.5 + (i % 6 > 2 ? 11 : 0), y = i < 6 ? 2.95 : 1.85; c.fillStyle = "#fafafa"; c.fillRect(X(x), Y(y + 0.9), 1.25 * k, 0.9 * k); c.fillStyle = cols[i % 5]; c.fillRect(X(x) + 5, Y(y + 0.9) + 5, 1.25 * k - 10, 0.9 * k - 10); c.fillStyle = "rgba(255,255,255,.35)"; for (let j = 0; j < 5; j++) { const a = X(x + 0.2 + j * 0.21), b = Y(y + 0.38 + (j % 2) * 0.12); c.beginPath(); c.arc(a, b, 5, 0, 7); c.fill(); c.fillRect(a - 5, b + 6, 10, 18); } }
        endWall(grp.left, -1, L("#ffffff", { map: tex(cv) }));
    }
    // tabule s výsledkem místo kostky
    { const f = new T.Mesh(box, M.dark); f.scale.set(0.16, 2.1, 3.6); f.position.set(-P.x + 0.1, 5.5, -2); const t = new T.Mesh(new T.PlaneGeometry(3.36, 1.89), new T.MeshBasicMaterial({ map: R.cubeTex, color: new T.Color(1.25, 1.25, 1.25) })); t.position.set(-P.x + 0.2, 5.5, -2); t.rotation.y = Math.PI / 2; grp.left.add(f, t); }
    // podélné zdi
    const side = (to, z, dir, col, t, rep) => { t.repeat.set(rep, 1); const m = L(col, { map: t }), q = new T.Mesh(new T.PlaneGeometry(2 * P.x, P.eave), m); q.position.set(0, P.eave / 2, z); if (dir < 0) q.rotation.y = Math.PI; to.add(q); mats.push([m.color]); };
    side(grp.near, P.n, -1, "#e3e7eb", tin("#f2f4f6", "#c3cad1", 8), 20); side(grp.gal, P.f, 1, "#b9bfc4", tin("#e2e5e8", "#b4bac0", 4), 14);
    const colN = [], colF = [], colE = { left: [], right: [] }, gl = [], fr = [];
    for (let x = -18; x <= 18; x += 6) { colN.push([x, 3, P.n - 0.14, 0.3, 6, 0.26]); colF.push([x, 4.5, P.f + 0.14, 0.3, 3.2, 0.26]); }
    [-1, 1].forEach(s => [-9.6, -4.4, 0.8, 6].forEach(z => { if (s > 0 || z !== -4.4 && z !== 0.8) colE[s < 0 ? "left" : "right"].push([s * (P.x - 0.12), pzRoof(z) / 2, z, 0.22, pzRoof(z), 0.26]); }));
    for (let i = 0; i < 6; i++) { const x = -15 + i * 6; gl.push([x, 4.25, P.n - 0.06, 5, 1.5, 0.04]); [-2.5, -0.85, 0.85, 2.5].forEach(d => fr.push([x + d, 4.25, P.n - 0.1, 0.07, 1.5, 0.06])); [3.5, 5].forEach(y => fr.push([x, y, P.n - 0.1, 5.1, 0.08, 0.06])); }
    inst(grp.near, gl, M.glass); inst(grp.near, fr, M.steel); inst(grp.near, colN, M.white); inst(grp.gal, colF, M.white); inst(grp.left, colE.left, M.white); inst(grp.right, colE.right, M.white);
    // reproduktory na sloupech, dveře
    inst(grp.near, [-12, 0, 12].map(x => [x, 5.3, P.n - 0.45, 0.42, 0.7, 0.36]), M.dark); inst(grp.gal, [-12, 12].map(x => [x, 5.4, P.f + 0.45, 0.42, 0.7, 0.36]), M.dark); inst(grp.right, [[P.x - 0.04, 1.05, 8.2, 0.06, 2.1, 1], [P.x - 0.04, 1.05, 2.6, 0.06, 2.1, 1.1], [P.x - 0.04, 1.05, -8.4, 0.06, 2.1, 1]], M.door);
    // modrý nápis klubu nad vchodem (strana s okny) a černý kvádr mezi střídačkami
    const name = (bg, col) => (c, w, h) => { c.fillStyle = bg; c.fillRect(0, 0, w, h); c.fillStyle = "#ffffff"; c.font = Math.round(h * 0.78) + "px " + FN; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("HBC PLZEŇ", w / 2, h * 0.54); c.fillStyle = col; c.fillRect(0, h * 0.93, w, h * 0.07); };
    sign(grp.near, 4.2, 0.75, -12, 2.75, P.n - 0.62, Math.PI, name("#173f86", "#4aa3e0")); inst(grp.near, [[-12, 2.75, P.n - 0.4, 4.3, 0.85, 0.4], [-14, 1.2, P.n - 0.4, 0.12, 2.4, 0.4], [-10, 1.2, P.n - 0.4, 0.12, 2.4, 0.4]], M.white);
    sign(grp.far, 2.1, 0.5, 0, 1.98, -(HZ0 + 1.28), 0, name("#12161d", "#4aa3e0")); inst(grp.far, [[0, 1.98, -(HZ0 + 1.5), 2.16, 0.56, 0.42]], M.dark);
    // tribuna: betonové stupně, modré sedačky, nad ní ochoz se zábradlím
    const seats = { far: [], gal: [], near: [], left: [], right: [] }, steps = [], rails = [], LN = 34, gz = -(HZ0 + 5), gy = 3;
    for (let i = 0; i < 4; i++) { const y = 0.6 + i * 0.45, z = -(HZ0 + 2.1 + i * 0.8); steps.push([0, y / 2, z, LN, y, 0.8]); for (let x = -LN / 2 + 0.4; x < LN / 2 - 0.2; x += 0.54 * DN) if (Math.abs(((x + LN / 2) % 8.5) - 4.2) > 0.45 * DN) seats.far.push([x, y, z]); }
    steps.push([0, 0.62, -(HZ0 + 1.66), LN, 1.24, 0.08]); inst(grp.gal, [[0, gy / 2, (gz + P.f) / 2, 2 * P.x, gy, gz - P.f], [0, gy + 0.12, gz + 0.04, 2 * P.x, 0.28, 0.12]], M.conc);
    for (let x = -21; x <= 21; x += 1.5) rails.push([x, gy + 0.62, gz + 0.02, 0.05, 1.05, 0.05]); [0.45, 0.8, 1.12].forEach(h => rails.push([0, gy + h, gz + 0.02, 2 * P.x, 0.045, 0.045])); inst(grp.gal, rails, M.rail); inst(grp.far, steps, M.conc);
    for (let x = -16.6; x < 16.8; x += 0.62 * DN) { seats.gal.push([x + (r() - 0.5) * 0.3, gy, gz - 0.42 - r() * 0.12]); if (r() < 0.55) seats.gal.push([x + (r() - 0.5) * 0.4, gy, gz - 1.15 - r() * 0.3]); }
    for (let x = -8; x <= 17; x += 0.56 * DN) seats.near.push([-x, 0.12, -(P.n - 0.75)]);
    // vzduchotechnika nad ochozem
    const tube = (pts, rad) => { const c = new T.CatmullRomCurve3(pts.map(p => V(p[0], p[1], P.f + p[2])), false, "catmullrom", 0.08); grp.gal.add(new T.Mesh(new T.TubeGeometry(c, 80, rad, 14), M.duct)); };
    tube([[-20, 5.5, 0.7], [-6, 5.5, 0.7], [5, 5.5, 0.7], [5.5, 5.4, 0.7], [5.6, 4.9, 0.7], [6.1, 4.8, 0.7], [14, 4.8, 0.7], [14.5, 4.9, 0.7], [14.6, 6.2, 0.7]], 0.24); tube([[8, 6.1, 0.65], [8, 5.6, 0.65], [8.4, 5.5, 0.65], [20, 5.5, 0.65]], 0.17);
    // diváci: stejný model jako v obecné hale, na ochozu stojí
    const seatGeo = new T.BoxGeometry(0.42, 0.07, 0.36).translate(0, 0.28, 0.08), backGeo = new T.BoxGeometry(0.42, 0.36, 0.05).translate(0, 0.5, -0.12), tones = ["#f1c9a5", "#d9a77c", "#b9835a", "#f4d5b8"], stands = {};
    Object.keys(grp).forEach(n => {
        const list = seats[n], st = stands[n] = { grp: grp[n], seats: list, L: LN, rot: n === "near" ? Math.PI : 0, pe: null }; if (!list.length) return;
        for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)), t = list[i]; list[i] = list[j]; list[j] = t; }
        const hold = new T.Group(), up = n === "gal", pg = personGeo(), pe = st.pe = new T.InstancedMesh(pg, R.crowdM, list.length), ph = new Float32Array(list.length), skin = new Float32Array(list.length * 3); hold.rotation.y = st.rot; grp[n].add(hold);
        if (up) { const a = pg.attributes.position, q = pg.attributes.aPart; for (let i = 0; i < a.count; i++) if (q.getX(i) > 3.5 && q.getX(i) < 4.5) a.setXYZ(i, 0, 0.6, 0); }
        const legs = up ? new T.InstancedMesh(new T.BoxGeometry(0.3, 0.86, 0.2).translate(0, 0.43, 0), L("#2a3242"), list.length) : null, sm = up ? [] : [seatGeo, backGeo].map(q => new T.InstancedMesh(q, M.seat, list.length));
        list.forEach((s, i) => {
            o.rotation.set(0, 0, 0); o.scale.setScalar(1); o.position.set(s[0], s[1], s[2]); o.updateMatrix(); sm.forEach(q => q.setMatrixAt(i, o.matrix));
            o.rotation.y = (r() - 0.5) * 0.6; o.scale.setScalar(0.94 + r() * 0.16); o.updateMatrix(); if (legs) legs.setMatrixAt(i, o.matrix); if (up) o.position.y += 0.42; o.updateMatrix(); pe.setMatrixAt(i, o.matrix);
            ph[i] = r() * 6.283; R.c.set(tones[Math.floor(r() * 4)]).toArray(skin, i * 3); pe.setColorAt(i, R.c);
        });
        pg.setAttribute("aPh", new T.InstancedBufferAttribute(ph, 1)); pg.setAttribute("aSc", new T.InstancedBufferAttribute(ph.map(v => (v * 7.3) % 1 < 0.3 ? 1 : 0), 1)); pg.setAttribute("aSkin", new T.InstancedBufferAttribute(skin, 3));
        pe.frustumCulled = false; hold.add(pe); sm.forEach(q => { q.frustumCulled = false; hold.add(q); }); if (legs) { legs.frustumCulled = false; pe.add(legs); st.legs = legs; mats.push([legs.material.color]); }
    });
    // za brankami ochranné sítě, u zdi náhradní branky
    {
        const cv = canvas(64, 64), c = cv.getContext("2d"); c.strokeStyle = "#ffffff"; c.lineWidth = 5; c.strokeRect(0, 0, 64, 64); const t = tex(cv, true), t2 = tex(cv, true); t.repeat.set(90, 16); t2.repeat.set(20, 13);
        const m = new T.MeshBasicMaterial({ map: t, transparent: true, opacity: 0.16, color: "#2b3138", side: T.DoubleSide, depthWrite: false }), nm = L("#ffffff", { map: t2, transparent: true, side: T.DoubleSide, depthWrite: false }), bars = [], plane = (to, w, h, mm, x, y, z) => { const q = new T.Mesh(new T.PlaneGeometry(w, h), mm); q.rotation.y = Math.PI / 2; q.position.set(x, y, z); q.renderOrder = 6; to.add(q); };
        [-1, 1].forEach(s => plane(grp[s < 0 ? "left" : "right"], 15, 2.7, m, s * (HX0 + 0.1), BOARDH + 3.45, 0));
        [4.6, 6.7].forEach(z => { const x = P.x - 1.1; bars.push([x, 0.61, z - 0.91, 0.06, 1.22, 0.06], [x, 0.61, z + 0.91, 0.06, 1.22, 0.06], [x, 1.22, z, 0.06, 0.06, 1.88]); plane(grp.right, 1.8, 1.2, nm, x + 0.5, 0.6, z); }); inst(grp.right, bars, M.white);
    }
    Object.values(M).forEach(m => mats.push([m.color, m === M.lamp ? 0.97 : 0.72])); mats.push([R.crowdM.color], [R.floorMat.color, 0.5]);
    // vlajky: jen tam, kde někdo sedí
    const flags = []; [0, 1].forEach(ti => { for (let i = 0; i < 11; i++) { const nm = i % 3 === 2 ? "gal" : "far", ok = seats[nm].filter(q => q[1] > 1.3 && (ti ? q[0] > 3 : q[0] < -3)), q = ok[Math.floor(r() * ok.length)]; flags.push({ ti, i, nm, x: q[0], y: q[1] + 0.95, z: q[2], ph: r() * 6.28, sp: 1.5 + r() * 0.9, k: nm === "gal" ? 0.72 : 0.85 }); } });
    return { g, stands, roof, over: rr, flags, mats, lit: null, mural, low: true };
}
// malba na štítové zdi: modré tahy štětcem, nápis, mečoun ze znaku, brankář a hráč
function paintPlzen(A, N) {
    const logo = R.logos[A.homeTi], key = [!!logo, A.colors[A.homeTi].body, R.q].join("|"); if (N.mk === key) return; N.mk = key;
    const W = R.q ? 4096 : 2048, k = W / PZ.W, H = Math.round(PZ.H * k), cv = canvas(W, H), c = cv.getContext("2d"), r = rng(1990), X = v => v * k, Y = v => (PZ.H - v) * k;
    c.fillStyle = "#eef1f4"; c.fillRect(0, 0, W, H); c.fillStyle = "rgba(80,95,115,.13)"; for (let x = 0; x < PZ.W; x += 0.19) c.fillRect(X(x), 0, 0.045 * k, H);
    const tone = ["#7dbfe6", "#4a98d2", "#256fb0", "#174a80", "#eef4f8", "#10294a", "#5fb0e0"];
    const brush = (p, w, n) => {      // tah = svazek štětin podél křivky
        for (let i = 0; i < n; i++) {
            const d = (r() - 0.5) * w, t0 = r() < 0.3 ? r() * 0.6 : r() * 0.14, t1 = r() < 0.3 ? Math.min(1, t0 + 0.2 + r() * 0.5) : 1 - r() * 0.2; c.strokeStyle = tone[Math.floor(r() * 7)]; c.globalAlpha = 0.45 + r() * 0.5; c.lineWidth = (0.02 + r() * r() * 0.16) * k; c.lineCap = r() < 0.5 ? "butt" : "round"; c.beginPath();
            for (let j = 0; j <= 22; j++) { const t = t0 + (t1 - t0) * j / 22, u = 1 - t, a = [0, 1].map(q => u * u * u * p[0][q] + 3 * u * u * t * p[1][q] + 3 * u * t * t * p[2][q] + t * t * t * p[3][q]), b = [0, 1].map(q => 3 * u * u * (p[1][q] - p[0][q]) + 6 * u * t * (p[2][q] - p[1][q]) + 3 * t * t * (p[3][q] - p[2][q])), m = Math.hypot(b[0], b[1]) || 1, f = d * (0.55 + 0.6 * Math.sin(Math.PI * t)); c.lineTo(X(a[0] - b[1] / m * f), Y(a[1] + b[0] / m * f)); }
            c.stroke();
        } c.globalAlpha = 1;
    };
    brush([[3, 7], [6, 5.1], [9, 4], [13.4, 3.2]], 2.3, 120); brush([[0, 5.8], [2, 3.8], [4.2, 2.2], [8, 1.2]], 2.1, 100); brush([[6, 3], [8.5, 2.2], [11, 1.8], [14, 1.9]], 1, 45); brush([[14.6, 2.7], [18, 2.5], [22, 4], [27.3, 7.2]], 2.7, 150); brush([[14.4, 1.5], [18, 1.1], [22, 2], [27.3, 4]], 1.7, 90); brush([[10.5, 2.9], [12.2, 2.2], [14.5, 1.9], [17, 2.4]], 0.9, 40);
    const text = (s, x, y, h) => { c.save(); c.translate(X(x), Y(y)); c.scale(0.63, 1); c.font = Math.round(h * 1.36 * k) + "px " + FN; c.textAlign = "left"; c.textBaseline = "alphabetic"; c.lineJoin = "miter"; c.miterLimit = 3; c.strokeStyle = "#10151d"; c.lineWidth = h * 0.36 * k; c.strokeText(s, 0, 0); c.strokeStyle = c.fillStyle = "#f7fafc"; c.lineWidth = h * 0.06 * k; c.strokeText(s, 0, 0); c.fillText(s, 0, 0); c.restore(); };
    text("HBC", 5.9, 5.0, 0.95); text("PLZEŇ", 7.25, 3.7, 0.95); text("EST. 1990", 18.6, 5.55, 0.5);
    if (logo) { const f = marlin(logo), s = 6.9; c.drawImage(f, X(13.8 - s * 0.315), Y(0.95 + s), s * k * 0.63, s * k * f.height / f.width); }
    try { [["g", -0.6, 6.6, 0.75], ["p", 20.6, 6.2, 0.95]].forEach(([kind, x, h, y]) => { const f = figArt(A, kind); c.shadowColor = "#f7fafc"; c.shadowBlur = 0; for (let i = 0; i < 12; i++) { c.shadowOffsetX = Math.cos(i * 0.5236) * 0.07 * k; c.shadowOffsetY = Math.sin(i * 0.5236) * 0.07 * k; c.drawImage(f, X(x), Y(y + h), h * k * f.width / f.height, h * k); } c.shadowColor = "transparent"; c.drawImage(f, X(x), Y(y + h), h * k * f.width / f.height, h * k); }); } catch (e) { console.warn("[arc3d] malba postav", e); }
    const t = tex(cv); if (N.mural.map) N.mural.map.dispose(); N.mural.map = t; N.mural.needsUpdate = true;
}
// mečoun bez modrého kruhu a šedé výplně: výplň se odebere rozléváním, hrany se po zvětšení zaostří
function marlin(logo) {
    const w = logo.width, h = logo.height, a = canvas(w, h), c = a.getContext("2d"); c.drawImage(logo, 0, 0); const I = c.getImageData(0, 0, w, h), D = I.data, n = w * h, bg = new Uint8Array(n), seen = new Uint8Array(n), gr = i => { const q = i * 4; return Math.abs(D[q] - 217) < 8 && Math.abs(D[q + 1] - 218) < 8 && Math.abs(D[q + 2] - 218) < 8 || Math.abs(D[q] - 124) < 14 && Math.abs(D[q + 1] - 122) < 14 && Math.abs(D[q + 2] - 119) < 14; };
    for (let i = 0; i < n; i++) if (D[i * 4 + 3] < 120 || D[i * 4 + 2] - D[i * 4] > 7) bg[i] = 1;
    for (let i = 0; i < n; i++) if (!seen[i] && !bg[i] && gr(i)) { const st = [i], all = []; seen[i] = 1; while (st.length) { const p = st.pop(); all.push(p); [p - 1, p + 1, p - w, p + w].forEach(q => { if (q >= 0 && q < n && !seen[q] && !bg[q] && gr(q)) { seen[q] = 1; st.push(q); } }); } if (all.length > 60) all.forEach(p => { bg[p] = 1; }); }
    seen.fill(0); for (let i = 0; i < n; i++) if (!seen[i] && !bg[i]) { const st = [i], all = []; seen[i] = 1; while (st.length) { const p = st.pop(); all.push(p); [p - 1, p + 1, p - w, p + w].forEach(q => { if (q >= 0 && q < n && !seen[q] && !bg[q]) { seen[q] = 1; st.push(q); } }); } if (all.length < 90) all.forEach(p => { bg[p] = 1; }); }      // drobky po kruhu pryč
    for (let i = 0; i < n; i++) { const q = i * 4; if (!bg[i]) { D[q + 3] = 255; continue; } D[q + 3] = 0; if ([i - 1, i + 1, i - w, i + w].some(p => p >= 0 && p < n && !bg[p])) D[q] = D[q + 1] = D[q + 2] = 40; } c.putImageData(I, 0, 0);
    const z = canvas(1400, Math.round(1400 * h / w)), e = z.getContext("2d", { willReadFrequently: true }); e.imageSmoothingQuality = "high"; e.drawImage(a, 0, 0, z.width, z.height); const J = e.getImageData(0, 0, z.width, z.height), E = J.data;
    for (let i = 0; i < E.length; i += 4) { const l = smooth((E[i] - 105) / 50), y = Math.floor(i / 4 / z.width) / z.height, wt = [236 - 70 * y, 246 - 40 * y, 252 - 14 * y]; for (let j = 0; j < 3; j++) E[i + j] = [14, 24, 42][j] * (1 - l) + wt[j] * l; E[i + 3] = 255 * smooth((E[i + 3] - 95) / 70); } e.putImageData(J, 0, 0); return z;
}
// postava z vlastního modelu hry vykreslená jako malba (méně odstínů a tmavá obrysová linka)
function figArt(A, kind) {
    const ti = A.homeTi, g = kind === "g", o = { p: { n: g ? "Malba Brankář" : "Malba Hráč", p: g ? "G" : "F", ovr: 85, nr: g ? 1 : 19 }, ti, goalie: g, x: ARC.CX, y: ARC.CY, vx: g ? 0 : 150, vy: 0, fx: 1, fy: 0, act: null };
    R.m4 = R.m4 || new T.Matrix4(); R.q4 = R.q4 || new T.Quaternion(); R.vz = R.vz || new T.Vector3(0, 0, 1); let f; R.small = true; try { f = makeFig(o, A.colors[ti], kind, ti); } finally { R.small = false; }
    f.ang = 0; f.yaw = 0; if (!g) f.vx = 5.2; const sc = new T.Scene(), W = 900, H = 900, rt = new T.WebGLRenderTarget(W, H, { samples: 4 }), cam = new T.OrthographicCamera(-1.25, 1.25, 1.25, -1.25, 0.1, 20), rn = R.rn, B = new Uint8Array(W * H * 4);
    try {
        for (let i = 0; i < 46; i++) { if (g) f.drop = 0.75; animate(f, o, Object.assign(Object.create(A), { state: "play", time: 3 + i * 0.016 }), { swT: 0, fl: 0, fall: 0, wind: g ? 0 : 0.95 }, 0.016); }
        sc.add(f.g); f.g.position.set(0, 0, 0); f.g.rotation.set(0, g ? -1.15 : -2.2, 0); sc.add(new T.HemisphereLight("#ffffff", "#5b7fae", 2.2)); const s = new T.DirectionalLight("#ffffff", 3); s.position.set(-3, 5, 5); sc.add(s); cam.position.set(0, 1.12, 8); cam.lookAt(0, 1.12, 0);
        const old = rn.getRenderTarget(), cc = rn.getClearColor(new T.Color()), ca = rn.getClearAlpha(); rn.setRenderTarget(rt); rn.setClearColor(0, 0); rn.clear(); rn.render(sc, cam); rn.readRenderTargetPixels(rt, 0, 0, W, H, B); rn.setRenderTarget(old); rn.setClearColor(cc, ca);
    } finally { rt.dispose(); dropFig(f); sc.remove(f.g); }
    const cv = canvas(W, H), c = cv.getContext("2d"), I = c.createImageData(W, H), D = I.data, at = (x, y) => x < 0 || y < 0 || x >= W || y >= H ? 0 : B[((H - 1 - y) * W + x) * 4 + 3];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = ((H - 1 - y) * W + x) * 4, q = (y * W + x) * 4; if (B[p + 3] < 100) continue; const edge = at(x + 4, y) < 100 || at(x - 4, y) < 100 || at(x, y + 4) < 100 || at(x, y - 4) < 100; for (let j = 0; j < 3; j++) D[q + j] = edge ? [14, 24, 42][j] : Math.min(255, Math.round(Math.pow(B[p + j] / 255, 1 / 2.2) * 6) / 6 * 255); D[q + 3] = 255; }
    c.putImageData(I, 0, 0); return cv;
}

/* =====================================================================
   DALŠÍ HŘIŠTĚ: Dobřany (dřevěná hala), Jihlava, Heřmanův Městec, Letohrad, Hostivař (venku)
   Nové hřiště = jedna funkce build…, povrch (FL) a řádek v ARENAS
   ===================================================================== */
const adSet = (club, bg, fg, cheer) => A => { const o = String(A.teams[1 - A.homeTi]).toUpperCase(), k = A.colors[1 - A.homeTi].body; return [[club, bg, fg], ["LIMOŇÁDA KAPKA", "#f8fafc", "#0b6fb8"], ["GUMOKOL PNEU", "#f8fafc", "#c2410c"], [o, k, kitLum(k) > 0.55 ? "#0f172a" : "#ffffff"], ["BANKA POD POLŠTÁŘ", "#f8fafc", "#1e3a8a"], ["BUKOVKA UZENINY", "#f8fafc", "#b91c1c"], [cheer, bg, fg], ["KLADIVOSTAV", "#f8fafc", "#111827"], ["RYCHLOŠNEK KURÝR", "#f8fafc", "#15803d"], ["SÁDROVKA & SYN", "#f8fafc", "#475569"]]; };
const club = F => (A, logo) => floorClub(A, logo, F);
const FL_JIH = { c: ["#2b88b6", "#3795c2", "#2983b0"], ts: 15, seam: "rgba(10,70,110,.16)", sec: 90, red: "#dd3b4e", blue: "#1d5b98", bw: 5, cw: 9, circ: "#dd3b4e", crease: "#dd3b4e", cfill: "rgba(255,255,255,.22)", logo: 118, disk: "#b9c3ca", ring: "#15803d", panel: ["JIHLAVA", "#d32f3f"] };
Object.assign(ARENAS, {
    "TJ Snack Dobřany": { key: "dob", build: buildDobrany, cap: "#c9ced4", sky: "#fff3e0", gnd: "#8a7a66", lt: { h: 1.15, s: 0.95 }, tf: [2.65, -(HZ + 1.85), 0.62, -0.72], ads: adSet("TJ SNACK DOBŘANY", "#b91c1c", "#ffffff", "ŠNECI DO TOHO!"),
        floor: club({ c: ["#343a43", "#3e454e", "#31373f"], ts: 45, seam: "rgba(0,0,0,.28)", red: "#d8323a", blue: "#2c97dd", bw: 6, cw: 6, circ: "#e6e9c9", dbl: 1, crease: "#e8eef2", cfill: "rgba(160,200,230,.16)", logo: 128, disk: "#bcc2c8", ring: "#d8323a" }) },
    "SK Jihlava": { key: "jih", build: buildJihlava, cap: "#f1f5f9", sky: "#e3edf8", gnd: "#7d9a78", sun: "#fff4e2", lt: { h: 1.45, s: 1.1 }, tf: [1.75, -(HZ + 1.38), 0.56, 0], ads: adSet("SK JIHLAVA", "#b91c1c", "#ffffff", "JIHLAVA! JIHLAVA!"),
        floor: club(FL_JIH) },
    "Ježci Heřmanův Městec": { key: "jez", build: buildJezci, cap: "#f1f5f9", sky: "#dbe8f6", gnd: "#5f7a52", sun: "#fff6ea", lt: { h: 1.3, s: 1.05 }, tf: [1.75, -(HZ + 1.28), 0.56, 0], ads: adSet("JEŽCI HEŘMANŮV MĚSTEC", "#1d3158", "#ffffff", "BODLINY VEN!"),
        floor: club({ c: ["#5d6872", "#69747e", "#59646f"], ts: 15, seam: "rgba(25,35,50,.2)", sec: 150, red: "#c9303a", blue: "#2c74b8", bw: 5, cw: 5, circ: "#c9303a", crease: "#c9303a", cfill: "rgba(230,240,250,.3)", logo: 146, disk: "#a3adb7", ring: "#1d3158" }) },
    "SK Hokejbal Letohrad": { key: "let", build: buildLetohrad, cap: "#1d55b0", sky: "#d6e8ff", gnd: "#7f8f7a", sun: "#ffefd2", lt: { h: 1.25, s: 1.3 }, tf: [2.5, -(HZ + 1.95), 0.6, -0.72], ads: adSet("SK HOKEJBAL LETOHRAD", "#1d4fa8", "#ffffff", "JELENI DO TOHO!"),
        floor: club({ c: ["#5f666f", "#6b727b", "#5b626b"], ts: 11.25, seam: "rgba(30,38,50,.2)", dots: 1, sec: 112.5, red: "#d62f3c", blue: "#2f86cf", bw: 5, cw: 5, circ: "#d62f3c", crease: "#d62f3c", cfill: "rgba(60,150,225,.75)", logo: 138, ring2: "#1d4fa8" }) },
    "HBC Hostivař": { key: "hos", build: buildHostivar, cap: "#2b8fd6", sky: "#eef3f8", gnd: "#8f969c", sun: "#fff8ee", lt: { h: 1.55, s: 0.95 }, tf: [1.9, -(HZ + 1.75), 0.56, -0.1], ads: adSet("HBC HOSTIVAŘ", "#0b2748", "#f8e31c", "HOSTIVAŘ! HOSTIVAŘ!"),
        floor: club({ c: ["#3788bf", "#4395cb", "#3484bb"], ts: 22.5, seam: "rgba(235,248,255,.2)", red: "#e0184a", blue: "#2443bd", bw: 9, cw: 7, circ: "#e0184a", crease: "#e0184a", cfill: "rgba(255,255,255,.25)", logo: 124, ring2: "#0b2748" }) } });

// Flyers hrají na stejném hřišti jako SK Jihlava, mají jen vlastní logo a reklamy
ARENAS["HBC Flyers Jihlava"] = Object.assign({}, ARENAS["SK Jihlava"], { key: "fly", ads: adSet("HBC FLYERS JIHLAVA", "#111827", "#f97316", "FLYERS DO TOHO!"), floor: club(Object.assign({}, FL_JIH, { ring: "#f97316" })) });

function floorClub(A, logo, F) {
    const W = QUAL[R.q].floor, k = W / FW, cv = canvas(W, Math.round(FH * k)), c = cv.getContext("2d"), r = rng(31); c.scale(k, k); c.translate(-ARC.X0, -ARC.Y0);
    const g = c.createLinearGradient(ARC.X0, ARC.Y0, ARC.X1, ARC.Y1); F.c.forEach((q, i) => g.addColorStop(i / 2, q)); c.fillStyle = g; c.fillRect(ARC.X0, ARC.Y0, FW, FH);
    if (F.paw) { c.fillStyle = F.paw; for (let i = 0; i < 34; i++) { c.save(); c.translate(ARC.X0 + 40 + r() * (FW - 80), ARC.Y0 + 30 + r() * (FH - 60)); c.rotate(r() * 6.28); c.beginPath(); c.ellipse(0, 3, 8, 6.5, 0, 0, 7); c.fill(); [[-9, -5], [-3.4, -10], [3.4, -10], [9, -5]].forEach(q => { c.beginPath(); c.ellipse(q[0], q[1], 2.9, 4, q[0] * 0.04, 0, 7); c.fill(); }); c.restore(); } } if (F.wet) for (let i = 0; i < 34; i++) { const x = ARC.X0 + r() * FW, y = ARC.Y0 + r() * FH, q = 14 + r() * 46, h = c.createRadialGradient(0, 0, 0, 0, 0, q); h.addColorStop(0, "rgba(190,205,220,.2)"); h.addColorStop(1, "rgba(190,205,220,0)"); c.save(); c.translate(x, y); c.scale(1.8, 0.8); c.fillStyle = h; c.fillRect(-q, -q, q * 2, q * 2); c.restore(); } if (F.gran) for (let i = 0; i < 45000; i++) { c.fillStyle = r() < 0.5 ? "rgba(255,255,255,.13)" : "rgba(10,12,18,.17)"; c.fillRect(ARC.X0 + r() * FW, ARC.Y0 + r() * FH, 1, 1); } const P = Math.max(F.ts, 22.5); for (let x = ARC.X0; x < ARC.X1; x += P) for (let y = ARC.Y0; y < ARC.Y1; y += P) { const v = (r() - 0.5) * 0.08; c.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(10,25,45,${-v})`; c.fillRect(x, y, P, P); }
    c.fillStyle = F.seam; for (let x = ARC.X0; x <= ARC.X1; x += F.ts) c.fillRect(x - 0.25, ARC.Y0, 0.5, FH); for (let y = ARC.Y0; y <= ARC.Y1; y += F.ts) c.fillRect(ARC.X0, y - 0.25, FW, 0.5);
    if (F.dots) { c.fillStyle = "rgba(235,242,250,.2)"; for (let x = ARC.X0 + 5.6; x < ARC.X1; x += F.ts) for (let y = ARC.Y0 + 5.6; y < ARC.Y1; y += F.ts) c.fillRect(x - 0.5, y - 0.5, 1, 1); }
    if (F.secs) { const [k1, w1, s1] = F.secs; c.fillStyle = k1; for (let x = ARC.X0 + s1; x < ARC.X1; x += s1) c.fillRect(x - w1 / 2, ARC.Y0, w1, FH); [-233, 0, 233].forEach(d => c.fillRect(ARC.X0, ARC.CY + d - w1 / 2, FW, w1)); } if (F.tape) { c.fillStyle = F.tape; for (let i = 0; i < 70; i++) c.fillRect(ARC.X0 + r() * (FW - 10), ARC.Y0 + r() * (FH - 5), 3 + r() * 9, 1.5 + r() * 3); c.fillStyle = "rgba(60,130,165,.1)"; for (let i = 0; i < 26; i++) { c.beginPath(); c.ellipse(ARC.X0 + r() * FW, ARC.Y0 + r() * FH, 20 + r() * 50, 8 + r() * 22, r() * 3, 0, 7); c.fill(); } } if (F.sec) { c.fillStyle = "rgba(15,22,34,.34)"; for (let x = ARC.X0 + F.sec; x < ARC.X1; x += F.sec) c.fillRect(x - 0.5, ARC.Y0, 1, FH); c.fillRect(ARC.X0, ARC.CY - 117, FW, 1); c.fillRect(ARC.X0, ARC.CY + 116, FW, 1); }
    [[ARC.GL, 1], [ARC.GR, -1]].forEach(([x, d]) => { c.beginPath(); c.arc(x, ARC.CY, 46, d > 0 ? -Math.PI / 2 : Math.PI / 2, d > 0 ? Math.PI / 2 : Math.PI * 1.5); c.closePath(); c.fillStyle = F.cfill; c.fill(); c.strokeStyle = F.crease; c.lineWidth = 2.8; c.stroke(); });
    const line = (x, w, col) => { c.fillStyle = col; c.fillRect(x - w / 2, ARC.Y0, w, FH); }; line(ARC.GL, 2.6, F.red); line(ARC.GR, 2.6, F.red); line(ARC.CX - 178, F.bw, F.blue); line(ARC.CX + 178, F.bw, F.blue); line(ARC.CX, F.cw, F.cred || F.red);
    if (F.panel) [-1, 1].forEach(s => { c.save(); c.translate(ARC.CX + s * 250, ARC.CY); c.fillStyle = F.panel[1]; c.fillRect(-21, -78, 42, 156); c.rotate(s * Math.PI / 2); c.fillStyle = "#ffffff"; c.font = "36px " + FN; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(F.panel[0], 0, 2); c.restore(); });
    const ring = (x, y, q, col, w) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.arc(x, y, q, 0, 7); c.stroke(); }, cr = 106, LG = F.logo * 106 / (F.cr || F.logo * 0.56); if (logo && F.dim) { const lg = canvas(logo.width, logo.height), e = lg.getContext("2d"); e.drawImage(logo, 0, 0, lg.width, lg.height); e.globalCompositeOperation = "source-atop"; e.fillStyle = `rgba(28,38,54,${F.dim})`; e.fillRect(0, 0, lg.width, lg.height); logo = lg; }
    if (F.disk) { c.fillStyle = F.disk; c.beginPath(); c.arc(ARC.CX, ARC.CY, cr, 0, 7); c.fill(); ring(ARC.CX, ARC.CY, cr, F.ring, 4); } else if (F.ring2) ring(ARC.CX, ARC.CY, cr + 6, F.ring2, 3); else { ring(ARC.CX, ARC.CY, cr + 2, F.circ, 2); }
    if (logo) { const q = LG / Math.max(logo.width, logo.height); if (!F.disk) { c.shadowColor = F.dim ? "rgba(225,232,240,.4)" : "rgba(255,255,255,.85)"; c.shadowBlur = 5 * k; } c.drawImage(logo, ARC.CX - logo.width * q / 2, ARC.CY - logo.height * q / 2, logo.width * q, logo.height * q); c.shadowColor = "transparent"; }
    else { c.fillStyle = F.disk ? "#1f2937" : "#f8fafc"; c.font = "84px " + FN; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(db.teams[A.teams[A.homeTi]].abbr, ARC.CX, ARC.CY + 3); }
    [[ARC.GL + 150, -175], [ARC.GL + 150, 175], [ARC.GR - 150, -175], [ARC.GR - 150, 175]].forEach(([x, o]) => { const y = ARC.CY + o; ring(x, y, 112, F.circ, F.dbl ? 1.1 : 2); if (F.dbl) ring(x, y, 114.6, F.circ, 1.1); c.fillStyle = c.strokeStyle = F.red; c.lineWidth = 1.7; c.beginPath(); c.arc(x, y, 5, 0, 7); c.fill(); [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(q => { c.beginPath(); c.moveTo(x + q[0] * 19, y + q[1] * 6.5); c.lineTo(x + q[0] * 9, y + q[1] * 6.5); c.lineTo(x + q[0] * 9, y + q[1] * 14); c.stroke(); }); });
    c.fillStyle = F.red; [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(q => { c.beginPath(); c.arc(ARC.CX + q[0] * 141, ARC.CY + q[1] * 175, 5, 0, 7); c.fill(); });
    for (let i = 0; i < 2600; i++) { c.fillStyle = r() < 0.5 ? "rgba(255,255,255,.05)" : "rgba(15,25,40,.07)"; c.fillRect(ARC.X0 + r() * FW, ARC.Y0 + r() * FH, 1 + r() * 6, 0.4 + r()); }
    return tex(cv);
}

/* ---------- stavebnice: skupiny, kvádry, cedule, diváci, stromy, domy, obloha ---------- */
function arenaKit(seed) {
    const g = new T.Group(), grp = {}, mats = [], r = rng(seed), o = new T.Object3D(), box = new T.BoxGeometry(1, 1, 1), stands = {}, all = {}; ["far", "gal", "near", "left", "right"].forEach(n => { g.add(grp[n] = new T.Group()); stands[n] = { grp: grp[n], seats: [], L: 34, rot: 0, pe: null }; });
    const K = { g, grp, mats, r, stands, all };
    K.L = (c, e, k) => { const m = new T.MeshLambertMaterial(Object.assign({ color: c }, e)); mats.push([m.color, k]); return m; };
    K.B = (c, e, k) => { const m = new T.MeshBasicMaterial(Object.assign({ color: c }, e)); mats.push([m.color, k]); return m; };
    // [x, y, z, šířka, výška, hloubka, otočení x, y, z]
    K.inst = (to, list, m) => { const q = new T.InstancedMesh(box, m, list.length); list.forEach((b, i) => { o.position.set(b[0], b[1], b[2]); o.scale.set(b[3], b[4], b[5]); o.rotation.set(b[6] || 0, b[7] || 0, b[8] || 0); o.updateMatrix(); q.setMatrixAt(i, o.matrix); }); q.frustumCulled = false; to.add(q); return q; };
    // tyče z bodu do bodu: [[x,y,z],[x,y,z],tloušťka,výška]
    K.bars = (to, list, m) => { const q = new T.InstancedMesh(box, m, list.length); list.forEach(([a, b, w, h], i) => { const p = V(a[0], a[1], a[2]).clone(), e = V(b[0], b[1], b[2]).clone(); o.position.copy(p).add(e).multiplyScalar(0.5); o.scale.set(w, h || w, p.distanceTo(e)); o.lookAt(e); o.updateMatrix(); q.setMatrixAt(i, o.matrix); }); o.rotation.set(0, 0, 0); q.frustumCulled = false; to.add(q); return q; };
    K.pic = (to, w, h, x, y, z, ry, draw, px, basic) => { const cv = canvas(px || 1024, Math.max(8, Math.round((px || 1024) * h / w))); draw(cv.getContext("2d"), cv.width, cv.height); const q = new T.Mesh(new T.PlaneGeometry(w, h), (basic ? K.B : K.L)("#ffffff", { map: tex(cv), transparent: !!basic })); q.position.set(x, y, z); q.rotation.y = ry || 0; to.add(q); return q; };
    K.text = (s, bg, fg, edge) => (c, w, h) => { c.fillStyle = bg; c.fillRect(0, 0, w, h); if (edge) { c.strokeStyle = edge; c.lineWidth = h * 0.12; c.strokeRect(0, 0, w, h); } let f = h * 0.74; c.font = Math.round(f) + "px " + FN; const m = c.measureText(s).width; if (m > w * 0.92) f *= w * 0.92 / m; c.font = Math.round(f) + "px " + FN; c.fillStyle = fg; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(s, w / 2, h * 0.54); };
    K.tin = (base, dark, n, rx, ry) => { const cv = canvas(256, 64), c = cv.getContext("2d"), w = 256 / n; c.fillStyle = base; c.fillRect(0, 0, 256, 64); for (let i = 0; i < n; i++) { c.fillStyle = dark; c.fillRect(i * w, 0, w * 0.25, 64); c.fillStyle = "rgba(255,255,255,.3)"; c.fillRect(i * w + w * 0.28, 0, w * 0.12, 64); } const t = tex(cv, true); t.repeat.set(rx || 1, ry || 1); return t; };
    K.board = (to, x, y, z, ry, w) => { const f = new T.Mesh(box, K.L("#1b2027")), t = new T.Mesh(new T.PlaneGeometry(w * 0.94, w * 0.53), K.B(new T.Color(1.25, 1.25, 1.25), { map: R.cubeTex })), q = new T.Group(); f.scale.set(w, w * 0.59, 0.2); t.position.z = 0.12; q.add(f, t); q.position.set(x, y, z); q.rotation.y = ry; q.userData.unit = 1; to.add(q); };
    const netC = canvas(64, 64), nc = netC.getContext("2d"); nc.strokeStyle = "#ffffff"; nc.lineWidth = 6; nc.strokeRect(0, 0, 64, 64);
    K.net = (to, w, h, x, y, z, ry, col, a, cell) => { const t = tex(netC, true); t.repeat.set(w / (cell || 0.17), h / (cell || 0.17)); const q = new T.Mesh(new T.PlaneGeometry(w, h), K.B(col || "#39424c", { map: t, transparent: true, opacity: a || 0.2, side: T.DoubleSide, depthWrite: false })); q.position.set(x, y, z); q.rotation.y = ry || 0; q.renderOrder = 6; to.add(q); };
    // diváci: seats v místních souřadnicích (dívají se k +z), rot otočí celý blok
    K.crowd = (n, list, e) => {
        e = e || {}; const st = stands[n]; st.seats = list; st.rot = e.rot || 0; for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)), t = list[i]; list[i] = list[j]; list[j] = t; }
        const hold = new T.Group(), up = !!e.up, pg = personGeo(), N = list.length, pe = st.pe = new T.InstancedMesh(pg, R.crowdM, N), ph = new Float32Array(N), skin = new Float32Array(N * 3), tones = ["#f1c9a5", "#d9a77c", "#b9835a", "#f4d5b8"]; hold.rotation.y = st.rot; grp[n].add(hold);
        if (up) { const a = pg.attributes.position, q = pg.attributes.aPart; for (let i = 0; i < a.count; i++) if (q.getX(i) > 3.5 && q.getX(i) < 4.5) a.setXYZ(i, 0, 0.6, 0); }
        const legs = up ? new T.InstancedMesh(new T.BoxGeometry(0.3, 0.86, 0.2).translate(0, 0.43, 0), K.L("#2a3242"), N) : null, sm = up || !e.seat ? [] : [new T.BoxGeometry(0.42, 0.07, 0.36).translate(0, 0.28, 0.08), new T.BoxGeometry(0.42, 0.36, 0.05).translate(0, 0.5, -0.12)].map(q => new T.InstancedMesh(q, e.seat, N));
        list.forEach((s, i) => {
            o.rotation.set(0, 0, 0); o.scale.setScalar(1); o.position.set(s[0], s[1], s[2]); o.updateMatrix(); sm.forEach(q => { q.setMatrixAt(i, o.matrix); if (e.seatCol) q.setColorAt(i, R.c.set(e.seatCol(s))); });
            o.rotation.y = (r() - 0.5) * 0.6; o.scale.setScalar(0.94 + r() * 0.16); o.updateMatrix(); if (legs) legs.setMatrixAt(i, o.matrix); if (up) o.position.y += 0.42; o.updateMatrix(); pe.setMatrixAt(i, o.matrix); ph[i] = r() * 6.283; R.c.set(tones[Math.floor(r() * 4)]).toArray(skin, i * 3); pe.setColorAt(i, R.c);
        });
        pg.setAttribute("aPh", new T.InstancedBufferAttribute(ph, 1)); pg.setAttribute("aSc", new T.InstancedBufferAttribute(ph.map(v => (v * 7.3) % 1 < 0.3 ? 1 : 0), 1)); pg.setAttribute("aSkin", new T.InstancedBufferAttribute(skin, 3)); pe.frustumCulled = false; hold.add(pe); sm.forEach(q => { q.frustumCulled = false; hold.add(q); }); if (legs) { legs.frustumCulled = false; pe.add(legs); st.legs = legs; }
    };
    K.rows = (n, y0, dy, z0, dz, len, gap, m, step) => { const list = [], b = []; for (let i = 0; i < n; i++) { const y = y0 + i * dy, z = z0 - i * dz; b.push([0, y / 2, z, len, y, dz]); for (let x = -len / 2 + 0.4; x < len / 2 - 0.2; x += (step || 0.54) * DN) if (!gap || Math.abs(((x + len / 2) % gap) - gap / 2) > 0.45 * DN) list.push([x, y, z]); } if (m) K.inst(grp.far, b, m); return list; };
    K.flags = names => { const f = []; [0, 1].forEach(ti => { for (let i = 0; i < 11; i++) { const nm = names[i % names.length], ok = stands[nm].seats.filter(q => ti ? q[0] > 3 : q[0] < -3); if (!ok.length) continue; const q = ok[Math.floor(r() * ok.length)]; f.push({ ti, i, nm, x: q[0], y: q[1] + 0.95, z: q[2], ph: r() * 6.28, sp: 1.5 + r() * 0.9, k: 0.8 }); } }); return f; };
    // stromy: karty s listím kolem koruny, normály míří ven, takže se stínují jako jeden objem
    const leafTex = kind => { const cv = canvas(256, 256), c = cv.getContext("2d"); c.fillStyle = "rgba(150,150,150,.02)"; c.fillRect(0, 0, 256, 256); const q = rng(kind ? 5 : 9); if (!kind) { c.fillStyle = "#a8a8a8"; c.beginPath(); c.arc(128, 128, 30, 0, 7); c.fill(); for (let i = 0; i < 340; i++) { const a = q() * 6.283, d = Math.pow(q(), 0.7) * 116, v = 130 + Math.floor(q() * 125); c.fillStyle = `rgb(${v},${v},${v})`; c.save(); c.translate(128 + Math.cos(a) * d, 128 + Math.sin(a) * d); c.rotate(q() * 6.283); c.beginPath(); c.ellipse(0, 0, 7 + q() * 8, 3.5 + q() * 4, 0, 0, 7); c.fill(); c.restore(); } } else { for (let i = 0; i < 900; i++) { const y = q(), w = (0.16 + 0.84 * Math.sin(Math.PI * Math.min(1, y * 0.85 + 0.12))) * 112, x = (q() - 0.5) * 2, v = 120 + Math.floor(q() * 130); c.strokeStyle = `rgb(${v},${v},${v})`; c.lineWidth = 3 + q() * 4; c.beginPath(); c.moveTo(128 + x * w * 0.7, 250 - y * 225); c.lineTo(128 + x * w, 250 - y * 225 - 14 + Math.abs(x) * 26); c.stroke(); } c.fillStyle = "#909090"; c.fillRect(108, 108, 40, 40); } return tex(cv); };
    const treeGeo = kind => {
        const pos = [], nor = [], uv = [], col = [], idx = [], q = rng(kind ? 77 : 44), N = new T.Vector3(), A1 = new T.Vector3(), B1 = new T.Vector3(), quad = (p, n, sh, u) => { const b = pos.length / 3; p.forEach((v, i) => { pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); uv.push(...(u || [[0, 0], [1, 0], [1, 1], [0, 1]][i])); col.push(sh, sh, sh); }); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); };
        if (!kind) {
            const bl = [[0.1, 6.9, 0, 1.7], [1.3, 5.6, 0.5, 1.6], [-1.3, 5.3, -0.7, 1.7], [0.4, 4.5, -1.6, 1.5], [-0.5, 4.3, 1.5, 1.6], [0.2, 5.4, 0.1, 1.9], [1.7, 4, -0.5, 1.1], [-1.8, 3.8, 0.4, 1.1]]; bl.forEach(([x, y, z, R0]) => { for (let i = 0; i < 34; i++) { const th = q() * 6.283, cy = q() * 1.75 - 0.75, sr = Math.sqrt(Math.max(0, 1 - cy * cy)); N.set(Math.cos(th) * sr, cy, Math.sin(th) * sr); const p = new T.Vector3(x, y, z).addScaledVector(N, R0 * (0.55 + q() * 0.58)), s = 0.62 + q() * 0.62; A1.set(q() - 0.5, q() - 0.5, q() - 0.5).cross(N).normalize().multiplyScalar(s); B1.copy(N).cross(A1).normalize().multiplyScalar(s); const nn = p.clone().sub(new T.Vector3(0, 4.2, 0)).normalize().add(new T.Vector3(q() - 0.5, q() - 0.5, q() - 0.5).multiplyScalar(0.9)).normalize(); quad([p.clone().sub(A1).sub(B1), p.clone().add(A1).sub(B1), p.clone().add(A1).add(B1), p.clone().sub(A1).add(B1)], nn, clamp(0.42 + (p.y - 3) * 0.13 + (q() - 0.5) * 0.34, 0.28, 1.05)); } const n = 7; for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) { const P = (a, b) => new T.Vector3(x + Math.cos(a / n * 6.283) * Math.sin(b / 4 * Math.PI) * R0 * 0.52, y + Math.cos(b / 4 * Math.PI) * R0 * 0.52, z + Math.sin(a / n * 6.283) * Math.sin(b / 4 * Math.PI) * R0 * 0.52), m = P(i + 0.5, j + 0.5).sub(new T.Vector3(x, y, z)).normalize(); quad([P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], m, 0.42, [0.5, 0.5]); } });
        } else {
            for (let l = 0; l < 11; l++) { const t = l / 10, y = 1.5 + t * 9, rr = 2.5 * (1 - t) + 0.3, n = 8 - Math.floor(t * 3); for (let i = 0; i < n; i++) { const a = (i + q() * 0.6 + l * 0.5) / n * 6.283, d = new T.Vector3(Math.cos(a), 0, Math.sin(a)), w = new T.Vector3(-d.z, 0, d.x).multiplyScalar(rr * 0.62), p0 = new T.Vector3(0, y + rr * 0.42, 0), p1 = d.clone().multiplyScalar(rr * (0.85 + q() * 0.25)).add(new T.Vector3(0, y - rr * 0.2, 0)); quad([p0.clone().sub(w), p0.clone().add(w), p1.clone().add(w), p1.clone().sub(w)], d.clone().add(new T.Vector3(0, 0.6, 0)).normalize(), 0.55 + 0.45 * t + q() * 0.1); } }
            const n = 8; for (let i = 0; i < n; i++) { const P = (a, y, q2) => new T.Vector3(Math.cos(a / n * 6.283) * q2, y, Math.sin(a / n * 6.283) * q2), m = P(i + 0.5, 0.3, 1).normalize(); quad([P(i, 1.5, 1.5), P(i + 1, 1.5, 1.5), P(i + 1, 10.6, 0.05), P(i, 10.6, 0.05)], m, 0.38, [0.5, 0.5]); }
        }
        const e = geo(pos, nor, uv, idx); e.setAttribute("color", new T.Float32BufferAttribute(col, 3)); return e;
    };
    // list: [x, z, měřítko], barvy se losují
    K.trees = (to, kind, list, cols) => { if (!R.treeG) { R.treeG = [0, 1].map(treeGeo); R.treeT = [0, 1].map(leafTex); } const m = K.L("#ffffff", { map: R.treeT[kind], alphaTest: 0.4, side: T.DoubleSide, vertexColors: true }, 0.8); m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace("#include <normal_fragment_begin>", T.ShaderChunk.normal_fragment_begin.replace(/gl_FrontFacing \? 1\.0 : - ?1\.0/, "1.0") + (kind ? "" : "\nvec3 lfN = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))); if (abs(dot(lfN, normalize(vViewPosition))) < 0.32) discard;")); }; const q = new T.InstancedMesh(R.treeG[kind], m, list.length), t = new T.InstancedMesh(new T.CylinderGeometry(0.1, 0.22, 4.4, 7).translate(0, 2.2, 0), K.L("#5d4a38"), list.length); list.forEach((b, i) => { o.position.set(b[0], -0.1 + (b[3] || 0), b[1]); o.rotation.set(0, r() * 6.283, 0); o.scale.set(b[2] * (0.9 + r() * 0.25), b[2] * (0.9 + r() * 0.3), b[2] * (0.9 + r() * 0.25)); o.updateMatrix(); q.setMatrixAt(i, o.matrix); t.setMatrixAt(i, o.matrix); q.setColorAt(i, R.c.set(cols[Math.floor(r() * cols.length)]).multiplyScalar(0.8 + r() * 0.35)); }); o.rotation.set(0, 0, 0); to.add(q, t); };
    K.scatter = (n, x0, x1, z0, z1, s0, s1, y) => { const l = []; for (let i = 0; i < n; i++) l.push([x0 + (i + r()) / n * (x1 - x0), z0 + r() * (z1 - z0), s0 + r() * (s1 - s0), y || 0]); return l; };
    // dům: fasáda s okny, plochá, sedlová nebo valbová střecha
    K.house = (to, x, z, w, h, d, ry, e) => {
        const face = (W, cols) => { const cv = canvas(512, Math.round(clamp(512 * h / W, 64, 1400))), c = cv.getContext("2d"), H = cv.height; c.fillStyle = e.wall; c.fillRect(0, 0, 512, H); if (e.base) { c.fillStyle = e.base; c.fillRect(0, H * (1 - 0.7 / h), 512, H); } const cw = 512 / cols, ch = H / e.rows; for (let i = 0; i < cols; i++) for (let j = 0; j < e.rows; j++) { const ww = cw * (e.ww || 0.42), wh = ch * (e.wh || 0.5), a = i * cw + (cw - ww) / 2, b = j * ch + (ch - wh) * 0.45; if (e.band) { c.fillStyle = e.band; c.fillRect(i * cw, b - wh * 0.1, cw, wh * 1.2); } c.fillStyle = "#f4f6f8"; c.fillRect(a - 2, b - 2, ww + 4, wh + 4); const v = r(); c.fillStyle = v < 0.2 ? "#b9cad8" : v < 0.6 ? "#5f7385" : "#43525f"; c.fillRect(a, b, ww, wh); c.fillStyle = "#f4f6f8"; c.fillRect(a + ww / 2 - 1, b, 2, wh); if (e.bal && (i + 1) % e.bal === 0) { c.fillStyle = e.balc || "#d8dcdf"; c.fillRect(i * cw + 2, b + wh * 0.55, cw - 4, wh * 0.6); c.fillStyle = "rgba(0,0,0,.18)"; c.fillRect(i * cw + 2, b + wh * 1.15, cw - 4, 3); } } return K.L("#ffffff", { map: tex(cv) }); };
        const top = K.L(e.roof || "#8d949b"), f = face(w, e.cols), s = face(d, Math.max(1, Math.round(e.cols * d / w))), q = new T.Mesh(box, [s, s, top, top, f, f]), G = new T.Group(); q.scale.set(w, h, d); q.position.y = h / 2; G.add(q);
        if (e.pitch) { const a = w / 2 + 0.4, b = d / 2 + 0.4, p = e.pitch, t = e.hip ? Math.max(0, a - b) : a, v = [[-a, 0, b], [a, 0, b], [a, 0, -b], [-a, 0, -b], [-t, p, 0], [t, p, 0]], tri = [[0, 1, 5], [0, 5, 4], [2, 3, 4], [2, 4, 5], [1, 2, 5], [3, 0, 4]], pos = [], nor = []; tri.forEach(([i, j, k]) => { const P = [v[i], v[j], v[k]].map(u => new T.Vector3(...u)), n = P[1].clone().sub(P[0]).cross(P[2].clone().sub(P[0])).normalize(); P.forEach(u => { pos.push(u.x, u.y, u.z); nor.push(n.x, n.y, n.z); }); }); const m = new T.Mesh(geo(pos, nor, pos.map(() => 0).slice(0, pos.length / 3 * 2), [...Array(18).keys()]), top); m.position.y = h; G.add(m); if (e.chim) e.chim.forEach(cx => { const u = new T.Mesh(box, K.L("#9a5a45")); u.scale.set(0.8, 1.6, 0.8); u.position.set(cx, h + p * 0.9, 0.6); G.add(u); }); }
        G.position.set(x, 0, z); G.rotation.y = ry || 0; G.userData.unit = 1; to.add(G); return G;
    };
    K.poles = (list, col, h) => { const m = K.L(col), d = K.L("#2b3138"), l = K.B("#eef4ff"); list.forEach(([n, x, z]) => { const s = z < 0 ? 1 : -1, q = new T.Mesh(new T.CylinderGeometry(0.09, 0.15, h, 10), m); q.position.set(x, h / 2, z); grp[n].add(q); K.inst(grp[n], [[x, h - 0.2, z, 1.7, 0.08, 0.08], [x, h - 1, z, 1.7, 0.08, 0.08]], m); K.inst(grp[n], [-0.6, 0, 0.6].flatMap(a => [0, -0.8].map(b => [x + a, h + b, z + s * 0.12, 0.42, 0.34, 0.16, s * 0.5])), d); K.inst(grp[n], [-0.6, 0, 0.6].flatMap(a => [0, -0.8].map(b => [x + a, h + b - 0.04, z + s * 0.2, 0.36, 0.27, 0.06, s * 0.5])), l); }); };
    // obloha: přechod, mraky ze šumu v perspektivě, kopce na obzoru; pod ní velká louka
    K.sky = e => {
        const W = 1024, H = 512, cv = canvas(W, H), c = cv.getContext("2d"), I = c.createImageData(W, H), D = I.data, q = rng(e.seed || 3), P = new Float32Array(65536); for (let i = 0; i < 65536; i++) P[i] = q(); const hsh = (x, y) => P[((x & 255) << 8) | (y & 255)], vn = (x, y) => { const a = Math.floor(x), b = Math.floor(y), u = smooth(x - a), v = smooth(y - b); return (hsh(a, b) * (1 - u) + hsh(a + 1, b) * u) * (1 - v) + (hsh(a, b + 1) * (1 - u) + hsh(a + 1, b + 1) * u) * v; }, fb = (x, y) => vn(x, y) * 0.5 + vn(x * 2.1 + 7, y * 2.1) * 0.26 + vn(x * 4.3, y * 4.3 + 9) * 0.14 + vn(x * 8.7, y * 8.7) * 0.1;
        const rgb = s => [1, 3, 5].map(i => parseInt(s.substr(i, 2), 16)), t = rgb(e.top), h = rgb(e.hor), w = rgb(e.cl || "#ffffff"), dk = rgb(e.cd || "#9fb0c2");
        for (let y = 0; y < H; y++) { const el = (0.5 - y / H) * Math.PI, s = Math.max(0, Math.sin(el)), m = Math.pow(1 - s, 2.6); for (let x = 0; x < W; x++) { const az = x / W * 6.28318, u = 3.1 / (s + 0.16), n = fb(Math.cos(az) * u + 40, Math.sin(az) * u * 1.25 + 40), a = s > 0 ? smooth(clamp((n - e.cov) / 0.2, 0, 1)) * Math.min(1, s * 9) * (e.ca || 0.95) : 0, sh = clamp((n - e.cov - 0.1) / 0.28, 0, 1), i = (y * W + x) * 4; for (let j = 0; j < 3; j++) { const base = t[j] * (1 - m) + h[j] * m, cl = w[j] * (1 - sh * 0.75) + dk[j] * sh * 0.75; D[i + j] = base * (1 - a) + cl * a; } D[i + 3] = 255; } } c.putImageData(I, 0, 0);
        (e.hills || []).forEach(([col, amp, base, f], k) => { c.fillStyle = col; c.beginPath(); c.moveTo(0, H); for (let x = 0; x <= W; x += 3) { const a = x / W * 6.28318; c.lineTo(x, H / 2 - base - amp * (0.5 + 0.5 * Math.sin(a * f + k * 2)) - amp * 0.4 * Math.sin(a * f * 3 + k) - (e.rough || 1.5) * q()); } c.lineTo(W, H); c.fill(); });
        const s = new T.Mesh(new T.SphereGeometry(150, 40, 24), K.B("#ffffff", { map: tex(cv), side: T.BackSide, depthWrite: false, toneMapped: false }, 0.8)); s.renderOrder = -10; s.frustumCulled = false; s.position.y = -2; g.add(s);
        const gv = canvas(256, 256), gc = gv.getContext("2d"); gc.fillStyle = e.grass || "#5f7f45"; gc.fillRect(0, 0, 256, 256); for (let i = 0; i < 5200; i++) { const v = q(); gc.fillStyle = v < 0.5 ? "rgba(20,40,10,.16)" : "rgba(220,235,150,.13)"; gc.fillRect(q() * 256, q() * 256, 1 + q() * 2, 2 + q() * 4); } const gt = tex(gv, true); gt.repeat.set(46, 46); const p = new T.Mesh(new T.PlaneGeometry(290, 290), K.L("#ffffff", { map: gt }, 0.75)); p.rotation.x = -Math.PI / 2; p.position.y = e.low || -0.09; g.add(p);
        const a = new T.Mesh(new T.PlaneGeometry(...(e.apron || [43, 25])), K.L(e.pave || "#9a9c9b")); a.rotation.x = -Math.PI / 2; a.position.set(0, -0.035, e.az || 0); g.add(a);
    };
    K.done = e => { mats.push([R.crowdM.color], [R.floorMat.color, 0.5]); const z = new T.Group(); return Object.assign({ g, stands, roof: z, over: z, flags: K.flags(e.fl || ["far"]), mats, lit: null, low: true, open: true }, e); };
    return K;
}

/* ---------- Dobřany: hala s lepenými dřevěnými trámy, světlíky a žlutými sedačkami ---------- */
function buildDobrany() {
    const K = arenaKit(51), { grp, inst, bars, L, B, r } = K, X = 21.5, N = 12.4, F = -15.8, TOP = 7.6; K.sky({ top: "#6fa3d8", hor: "#dfe9f0", cov: 0.5, seed: 4, hills: [["#8fa4a0", 12, 6, 2], ["#6d8468", 8, 2, 3]], grass: "#75894f", pave: "#8e8f8d", apron: [2 * X, N - F], az: (N + F) / 2 });
    const wc = canvas(512, 64), w = wc.getContext("2d"); w.fillStyle = "#d9a85f"; w.fillRect(0, 0, 512, 64); for (let i = 0; i < 8; i++) { w.fillStyle = i % 2 ? "rgba(120,72,20,.16)" : "rgba(255,225,160,.2)"; w.fillRect(0, i * 8, 512, 8); w.fillStyle = "rgba(90,50,10,.35)"; w.fillRect(0, i * 8, 512, 1); } for (let i = 0; i < 90; i++) { w.fillStyle = `rgba(110,62,16,${0.06 + r() * 0.14})`; w.fillRect(r() * 512, r() * 64, 30 + r() * 120, 1); } const wood = L("#ffffff", { map: tex(wc, true) }), wood2 = L("#cf9c55"), steel = L("#c3c9cf"), conc = L("#a3a4a2"), dark = L("#3d444b"), seat = L("#f5b800"), white = L("#e8ebee");
    const roof = new T.Group(), over = new T.Group(); K.g.add(over); over.add(roof);
    { const m = L("#8f969c", { map: K.tin("#a7adb2", "#757c83", 8, 40, 1) }), q = new T.Mesh(new T.PlaneGeometry(2 * X, N - F), m); q.rotation.x = Math.PI / 2; q.position.set(0, TOP, (N + F) / 2); over.add(q); }
    const beams = [], pur = [], sky = [], lc = [], lm = [], colF = [], colN = []; for (let x = -20; x <= 20.1; x += 5) { beams.push([x, TOP - 0.62, (N + F) / 2, N - F, 1.12, 0.4, 0, Math.PI / 2]); colF.push([x, TOP / 2, F + 0.35, 0.42, TOP, 0.62]); colN.push([x, TOP / 2, N - 0.35, 0.42, TOP, 0.62]); }
    for (let z = F + 1.6; z < N; z += 3.1) pur.push([0, TOP - 0.14, z, 2 * X, 0.26, 0.16]); for (let x = -17.5; x <= 17.6; x += 5) { [-11.2, -3.4, 4.4].forEach(z => sky.push([x, TOP - 0.03, z, 3.4, 0.04, 2.1])); [-8, -0.5, 7].forEach(z => { lc.push([x, TOP - 0.75, z, 0.55, 0.14, 2.1]); lm.push([x, TOP - 0.83, z, 0.4, 0.04, 1.9]); }); } const sb = []; sky.forEach(s => { for (let i = -3; i <= 3; i++) sb.push([s[0] + i * 0.48, TOP - 0.07, s[2], 0.05, 0.06, 2.1]); sb.push([s[0], TOP - 0.07, s[2], 3.4, 0.06, 0.05]); });
    inst(roof, beams, wood); inst(roof, pur, wood2); inst(roof, sky, B(new T.Color(1.05, 1.1, 1.14))); inst(roof, sb, steel); inst(roof, lc, white); inst(roof, lm, B(new T.Color(3, 3, 3.1), {}, 0.97)); inst(grp.gal, colF, wood); inst(grp.near, colN, wood);
    // tribuna: beton, žluté sedačky, ocelové zábradlí
    K.crowd("far", K.rows(5, 0.75, 0.42, -(HZ0 + 2.3), 0.84, 40, 10, conc), { seat }); const rl = []; for (let x = -20; x <= 20; x += 2) rl.push([x, 1.22, -(HZ0 + 1.72), 0.07, 1, 0.07]); [0.95, 1.15, 1.35, 1.55, 1.74].forEach(y => rl.push([0, y, -(HZ0 + 1.72), 40, 0.05, 0.05])); inst(grp.far, rl, steel); inst(grp.far, [[0, 0.37, -(HZ0 + 1.8), 40, 0.75, 0.14]], conc); inst(grp.far, [-15, -5, 5, 15].map(x => [x, 1.6, -(HZ0 + 4), 0.06, 0.06, 3.6, 0.46]), steel);
    inst(grp.gal, [[0, 1.6, F + 0.1, 2 * X, 3.2, 0.12], [0, 2.6, F + 0.9, 2 * X, 0.1, 1.4]], conc); inst(grp.gal, [[0, 4.1, F + 0.02, 2 * X, 1.9, 0.06]], L("#b7b9b6", { map: K.tin("#cdcfcb", "#a3a5a1", 10, 30, 1) })); K.pic(grp.gal, 9, 0.9, 0, 4.1, F + 0.12, 0, K.text("TJ SNACK DOBŘANY", "#b91c1c", "#ffffff"));
    // šikmé ocelové vzpěry do V v otevřených stěnách
    const vb = [[], [], [], []]; for (let x = -20; x < 20; x += 5) { vb[0].push([[x, 5.1, F + 0.3], [x + 2.5, TOP, F + 0.3], 0.09], [[x + 2.5, TOP, F + 0.3], [x + 5, 5.1, F + 0.3], 0.09]); vb[1].push([[x, 1.6, N - 0.1], [x + 2.5, TOP, N - 0.1], 0.09], [[x + 2.5, TOP, N - 0.1], [x + 5, 1.6, N - 0.1], 0.09]); } for (let z = F; z < N - 1; z += 4.7) [2, 3].forEach(i => { const x = i === 2 ? -X : X; vb[i].push([[x, 1.5, z], [x, TOP, z + 2.35], 0.1], [[x, TOP, z + 2.35], [x, 1.5, z + 4.7], 0.1]); }); ["gal", "near", "left", "right"].forEach((n, i) => bars(grp[n], vb[i], steel));
    inst(grp.near, [[0, 0.8, N, 2 * X, 1.6, 0.14]], dark); const mu = []; for (let x = -20; x <= 20; x += 1.25) mu.push([x, 2.4, N - 0.05, 0.05, 1.6, 0.05]); mu.push([0, 3.2, N - 0.05, 2 * X, 0.08, 0.08], [0, 2.4, N - 0.05, 2 * X, 0.05, 0.05]); inst(grp.near, mu, steel); K.board(grp.near, -7.5, 4.9, N - 0.75, Math.PI, 3.4);
    [["left", -1], ["right", 1]].forEach(([n, s]) => { inst(grp[n], [[s * X, 0.75, (N + F) / 2, 0.14, 1.5, N - F]], dark); inst(grp[n], [[s * X, TOP - 0.3, (N + F) / 2, 0.4, 0.8, N - F]], wood2); const p = []; for (let z = F; z < N; z += 1.4) p.push([s * (X - 0.1), 0.75, z, 0.05, 1.5, 0.05]); inst(grp[n], p, steel); K.net(grp[n], 15, 2.6, s * (HX0 + 0.1), BOARDH + 3.4, 0, Math.PI / 2, "#30363d", 0.22); }); K.board(grp.right, X - 0.6, 5.3, 5.2, -Math.PI / 2, 3.2);
    // okolí: hromada hlíny, domky a stromy za prosklenou stěnou
    const mound = new T.Mesh(new T.SphereGeometry(1, 20, 10), L("#a8814f")); mound.scale.set(9, 4.2, 12); mound.position.set(46, -0.6, -4); K.g.add(mound); K.house(K.g, 58, 14, 12, 6, 10, -1.4, { wall: "#f0e7d6", rows: 2, cols: 4, pitch: 4, roof: "#9b4a38" }); K.house(K.g, 60, -22, 13, 6, 10, -1.7, { wall: "#d8dfe4", rows: 2, cols: 4, pitch: 4, hip: 1, roof: "#4e6c86" }); K.house(K.g, -60, 6, 14, 6, 10, 1.5, { wall: "#e7d9b8", rows: 2, cols: 4, pitch: 4, roof: "#8d4434" });
    const gr = ["#7fa04a", "#6b8f3f", "#8fae55", "#5f8238"]; K.trees(K.g, 0, [...K.scatter(9, 34, 48, 12, 30, 0.8, 1.2), ...K.scatter(9, 38, 64, -34, -18, 0.8, 1.3), ...K.scatter(12, -55, -32, -30, 30, 0.8, 1.3), ...K.scatter(14, -45, 45, 26, 40, 0.9, 1.4), ...K.scatter(16, -45, 45, -42, -28, 0.9, 1.5)], gr);
    return K.done({ roof, over });
}

/* ---------- Jihlava: modrý povrch, dlouhý přístřešek s cedulí, žlutý dům s valbovou střechou ---------- */
function buildJihlava() {
    const K = arenaKit(61), { grp, inst, L, r } = K; K.sky({ top: "#5f7f9f", hor: "#e6ecef", cov: 0.4, ca: 0.92, cd: "#6f7c8a", seed: 12, hills: [["#8a9a9c", 10, 5, 2], ["#5f7a52", 7, 2, 4]], grass: "#5c8440", pave: "#a5a49e" });
    const white = L("#eef1f3"), steel = L("#8b949c"), conc = L("#a9aaa6"), rf = L("#6f8796", { map: K.tin("#8fa4b1", "#5d7382", 8, 30, 1) });
    // přístřešek podél celé strany
    const z0 = -(HZ0 + 1.95), z1 = -(HZ0 + 5.2); K.crowd("far", K.rows(3, 0.45, 0.4, -(HZ0 + 2.4), 0.85, 34, 8.5, conc), { seat: L("#b91c1c"), seatCol: s => Math.floor((s[0] + 17) / 8.5) % 2 ? "#ffffff" : "#c9d2da" });
    inst(grp.gal, [[0, 1.7, z1, 36, 3.4, 0.1]], L("#ffffff", { map: K.tin("#eceff1", "#c2c9ce", 6, 26, 1) })); inst(grp.gal, [[0, 3.78, (z0 + z1) / 2, 37, 0.1, z0 - z1 + 0.9, 0.12]], rf); const ps = []; for (let x = -18; x <= 18; x += 4.5) ps.push([x, 1.85, z0 - 0.1, 0.11, 3.7, 0.11]); inst(grp.far, ps, steel); inst(grp.gal, [[0, 3.92, z0 + 0.42, 37, 0.24, 0.08]], L("#50697a"));
    K.pic(grp.gal, 7.4, 0.75, -2, 4.42, z0 + 0.45, 0, K.text("SK JIHLAVA - HOKEJBAL", "#f7faf8", "#14532d", "#15803d")); [["KLADIVOSTAV", "#f3e9c6", "#1f2937", -13], ["LIMOŇÁDA KAPKA", "#1e3a8a", "#ffffff", 8], ["GUMOKOL PNEU", "#111827", "#fb923c", 14]].forEach(([s, a, b, x]) => K.pic(grp.gal, 4, 0.8, x, 2.85, z1 + 0.08, 0, K.text(s, a, b)));
    // druhá strana: střídačky s červenomodrou střechou jako na leteckém snímku
    inst(grp.near, [[0, 1.25, HZ0 + 3.3, 25, 2.5, 0.12], ...[-12.4, -4.2, 4.2, 12.4].map(x => [x, 1.25, HZ0 + 2.3, 0.12, 2.5, 2])], white); [["#b4513f", -10], ["#5f9fd0", -5], ["#b4513f", 0], ["#5f9fd0", 5], ["#b4513f", 10]].forEach(([c, x]) => inst(grp.near, [[x, 2.62, HZ0 + 2.3, 5, 0.1, 2.9, 0.1]], L(c))); const nb = []; for (let x = -11.5; x <= 11.5; x += 0.6) nb.push([x, 0.35, -(HZ0 + 2.5)]); K.crowd("near", nb, { rot: Math.PI }); inst(grp.near, [[0, 0.2, HZ0 + 2.5, 24, 0.4, 0.5]], L("#8a5a34"));
    K.poles([["gal", -19.5, -11.5], ["gal", 19.5, -11.5], ["near", -19.5, 11.5], ["near", 19.5, 11.5]], "#c6ccd2", 10);
    [["left", -1], ["right", 1]].forEach(([n, s]) => { K.net(grp[n], 16, 2.8, s * (HX0 + 0.1), BOARDH + 3.4, 0, Math.PI / 2, "#4b5560", 0.24); inst(grp[n], [-8, -4, 0, 4, 8].map(z => [s * (HX0 + 0.14), 3, z, 0.07, 6, 0.07]), steel); }); K.board(grp.right, HX0 + 2.3, 4.6, -6.6, -Math.PI / 2 + 0.25, 3); inst(grp.right, [[HX0 + 2.45, 1.8, -7.6, 0.14, 3.6, 0.14], [HX0 + 2.35, 1.8, -5.7, 0.14, 3.6, 0.14]], steel);
    // okolí: žlutý dům, škola s hnědým patrem, domky, stromy
    K.house(K.g, 25, -36, 34, 9.5, 12, -0.12, { wall: "#e3cf7a", rows: 3, cols: 9, pitch: 5, hip: 1, roof: "#7c4536", base: "#b9ab86", chim: [-9, 1, 8], ww: 0.36 }); K.house(K.g, 46, 6, 34, 6.6, 11, -1.57, { wall: "#eceeee", rows: 2, cols: 12, band: "#a9603c", roof: "#8f9498", ww: 0.6 }); K.house(K.g, 44, 30, 13, 6, 10, -0.8, { wall: "#e9d9a8", rows: 2, cols: 4, pitch: 4.5, hip: 1, roof: "#a23e2c" }); K.house(K.g, -48, -34, 20, 18, 12, 0.5, { wall: "#e6e2da", rows: 6, cols: 7, roof: "#8d949b" }); K.house(K.g, -30, -44, 14, 6, 10, 0.2, { wall: "#f1ede2", rows: 2, cols: 4, pitch: 4.5, roof: "#8e4032" });
    const gr = ["#6f9c43", "#7fae4e", "#5d8a3a", "#8ab859"]; K.trees(K.g, 0, [...K.scatter(7, 4, 44, -27, -22, 0.55, 0.85), ...K.scatter(12, -40, 2, -36, -20, 0.8, 1.2), ...K.scatter(8, 30, 38, -16, 26, 0.6, 1)], gr); K.trees(K.g, 1, [...K.scatter(8, -38, -27, -20, 20, 1, 1.5), ...K.scatter(5, -28, -14, -26, -20, 0.9, 1.2)], ["#3f5f3a", "#36543a", "#486b40"]); K.trees(grp.near, 0, K.scatter(14, -34, 34, 24, 34, 0.8, 1.2), gr);
    return K.done({});
}

/* ---------- Heřmanův Městec: hřiště v lese, dřevěná bouda, zelená budova, stromy na svahu ---------- */
function buildJezci() {
    const K = arenaKit(71), { grp, inst, L, r } = K; K.sky({ top: "#37608f", hor: "#dfe9ee", cov: 0.42, cd: "#7d8fa3", seed: 21, hills: [["#4c6a4c", 18, 14, 3], ["#35543a", 10, 8, 5]], rough: 5, grass: "#557a36", pave: "#8f8d84", apron: [40, 22.5] });
    const wd = canvas(256, 256), w = wd.getContext("2d"); w.fillStyle = "#8a5a34"; w.fillRect(0, 0, 256, 256); for (let i = 0; i < 16; i++) { w.fillStyle = `rgba(${r() < 0.5 ? "40,20,5" : "220,160,100"},${0.08 + r() * 0.16})`; w.fillRect(i * 16, 0, 16, 256); w.fillStyle = "rgba(25,12,4,.6)"; w.fillRect(i * 16, 0, 1.5, 256); } const wt = tex(wd, true); wt.repeat.set(3, 1);
    const wood = L("#ffffff", { map: wt }), plank = L("#9c6a3e"), steel = L("#6d7780"), white = L("#eceff0"), dark = L("#2c3238"), conc = L("#9b9a92"), blue = L("#2c5c9c");
    // diváci na dřevěných lavicích podél hřiště, za nimi na svahu další stojí
    K.crowd("far", K.rows(3, 0.4, 0.38, -(HZ0 + 2.3), 0.9, 30, 10, conc, 0.6), {}); inst(grp.far, [0, 1, 2].flatMap(i => [-10, 0, 10].map(x => [x, 0.4 + i * 0.38 + 0.26, -(HZ0 + 2.2 + i * 0.9), 8.8, 0.07, 0.36])), plank); const sl = []; for (let x = -15; x < 15; x += 0.75) sl.push([x + (r() - 0.5) * 0.4, 1.35 + r() * 0.1, -(HZ0 + 5.3 + r() * 1.1)]); K.crowd("gal", sl, { up: 1 }); { const s = new T.Mesh(new T.BoxGeometry(60, 0.2, 13), L("#5f8040")); s.rotation.x = 0.2; s.position.set(0, 2, -(HZ0 + 11)); grp.gal.add(s); inst(grp.gal, [[0, 0.65, -(HZ0 + 5.9), 32, 1.35, 1.9]], L("#5c7b3c")); }
    // dřevěná bouda s plachtou, vedle modrý kontejner a tmavé přístřešky
    inst(grp.left, [[-HX0 - 4.4, 1.9, -6.5, 5, 3.8, 7]], wood); inst(grp.left, [[-HX0 - 4.4, 3.95, -6.5, 5.8, 0.16, 7.8, 0, 0, -0.08]], dark); K.pic(grp.left, 3.2, 1.2, -HX0 - 1.87, 2.7, -6.5, Math.PI / 2, K.text("JEŽCI HM", "#1d3158", "#ffffff", "#ffffff")); inst(grp.left, [[-HX0 - 4, 1.3, 1.6, 2.6, 2.6, 6]], blue);
    const sh = []; [-13.4, 13.4].forEach(x => { inst(grp.gal, [[x, 2.95, -(HZ0 + 2.9), 7.6, 0.1, 3.1, 0.1]], dark); [-3.6, 3.6].forEach(a => sh.push([x + a, 1.5, -(HZ0 + 1.75), 0.1, 3, 0.1], [x + a, 1.45, -(HZ0 + 4.1), 0.1, 2.9, 0.1])); }); inst(grp.gal, sh, steel);
    // bílá budka s nápisem naproti
    inst(grp.near, [[6, 1.3, HZ0 + 3.6, 13, 2.6, 2.6]], white); inst(grp.near, [[6, 2.72, HZ0 + 3.2, 14, 0.14, 4]], dark); K.pic(grp.near, 11, 0.6, 6, 3.1, HZ0 + 1.3, Math.PI, K.text("JEŽCI HEŘMANŮV MĚSTEC", "#f8fafc", "#1d3158")); K.pic(grp.near, 4, 1.1, 2, 1.7, HZ0 + 2.28, Math.PI, K.text("OBČERSTVENÍ", "#b45309", "#ffffff")); const nb = []; for (let x = -14; x < -1; x += 0.7) nb.push([-x, 0.1, -(HZ0 + 2.2)]); K.crowd("near", nb, { rot: Math.PI, up: 1 }); inst(grp.near, [-12, -8, -4].flatMap(x => [[x, 0.75, HZ0 + 4, 2.2, 0.08, 0.9], [x, 0.45, HZ0 + 3.2, 2.2, 0.07, 0.35], [x, 0.45, HZ0 + 4.8, 2.2, 0.07, 0.35], [x, 0.38, HZ0 + 4, 0.1, 0.76, 1.5]]), plank);
    // zelená budova za brankou, plot, živý plot
    K.house(grp.right, 38, -7, 13, 5, 9, -1.5, { wall: "#b9d3b4", rows: 2, cols: 4, roof: "#7d8588", ww: 0.3 }); inst(grp.right, [[31.4, 2.2, -3, 0.2, 3.4, 2.6]], L("#c2412f")); inst(grp.right, [[27, 0.9, 0, 1.2, 2, 26]], L("#3c5a2c")); K.net(grp.right, 26, 3, 24.5, 1.5, 0, Math.PI / 2, "#5c666f", 0.35, 0.3); inst(grp.right, [-12, -8, -4, 0, 4, 8, 12].map(z => [24.5, 1.5, z, 0.08, 3, 0.08]), steel); K.board(grp.right, HX0 + 2.6, 4.5, 6.2, -Math.PI / 2 - 0.25, 2.8); inst(grp.right, [[HX0 + 2.8, 1.8, 5.5, 0.12, 3.6, 0.12], [HX0 + 2.6, 1.8, 6.9, 0.12, 3.6, 0.12]], steel);
    [["left", -1], ["right", 1]].forEach(([n, s]) => { K.net(grp[n], 17, 3.2, s * (HX0 + 0.1), BOARDH + 3.4, 0, Math.PI / 2, "#20262c", 0.3); inst(grp[n], [-8.5, -5.1, -1.7, 1.7, 5.1, 8.5].map(z => [s * (HX0 + 0.14), 3, z, 0.08, 6, 0.08]), dark); }); K.poles([["gal", -19.8, -11.5], ["gal", 19.8, -11.5], ["near", -19.8, 11.5], ["near", 19.8, 11.5]], "#b59a78", 10);
    K.trees(K.g, 0, [...K.scatter(34, -46, 46, -27, -20.5, 0.4, 0.62, -0.6), ...K.scatter(14, 36, 46, -24, 26, 0.45, 0.7, -1.1), ...K.scatter(16, -44, -29, -26, 26, 0.45, 0.65, -1.1)], ["#426b2a", "#55803a", "#385c26"]); K.trees(grp.near, 0, K.scatter(26, -42, 42, 18.5, 22, 0.4, 0.62, -1), ["#426b2a", "#55803a", "#385c26"]);
    // les ze všech stran
    const gr = ["#4f7a2e", "#5f8d37", "#456c2b", "#6b9a42", "#3f6429"], cn = ["#2f4f33", "#274530", "#38593a"]; K.trees(K.g, 0, [...K.scatter(26, -48, 48, -30, -22, 1, 1.5, 1.6), ...K.scatter(22, -55, 55, -44, -32, 1.3, 1.9, 3), ...K.scatter(13, 46, 62, -24, 28, 1.1, 1.7), ...K.scatter(8, 28, 36, 7, 24, 0.9, 1.4), ...K.scatter(18, -52, -30, -28, 28, 1.1, 1.7)], gr); K.trees(K.g, 1, [...K.scatter(16, -50, 50, -40, -28, 1.1, 1.6, 2.4), ...K.scatter(11, 44, 58, -26, 26, 1.1, 1.7), ...K.scatter(6, -44, -31, -24, 24, 1, 1.5)], cn); K.trees(grp.near, 0, [...K.scatter(20, -44, 44, 21, 27, 1, 1.5), ...K.scatter(14, -44, 44, 30, 40, 1.3, 1.8)], gr); K.trees(grp.near, 1, K.scatter(9, -44, 44, 26, 36, 1.1, 1.5), cn);
    return K.done({ fl: ["far", "far", "gal"] });
}

/* ---------- Letohrad: modrá krytá tribuna, bílá střídačka s nápisem, podzimní stromy ---------- */
function buildLetohrad() {
    const K = arenaKit(81), { grp, inst, bars, L, r } = K; K.sky({ top: "#2d6fbe", hor: "#cfe3f2", cov: 0.56, ca: 0.8, seed: 33, hills: [["#7f958f", 12, 6, 2], ["#647d52", 8, 3, 4]], rough: 3, grass: "#5d8a3c", pave: "#a3a39e", apron: [44, 25] });
    const white = L("#e9ecee"), blue = L("#1f5ab8"), dk = L("#173f86"), seat = L("#1c4fae"), steel = L("#9aa3ab"), conc = L("#a7a8a5"), dark = L("#2a3037"), LEN = 34, zf = -(HZ0 + 1.9), y0 = 1.75;
    // sokl tribuny s okénky a schodišti
    inst(grp.far, [[0, y0 / 2, zf - 0.1, LEN, y0, 0.2], [0, y0 / 2, zf - 3, LEN, y0 - 0.1, 5.6]], white); inst(grp.far, [-14, -11, 11, 14, 5, -5].map(x => [x, 1.3, zf + 0.02, 1.2, 0.34, 0.06]), dark); inst(grp.far, [[0, 0.95, zf + 0.02, 2.2, 1.9, 0.08]], L("#b9d3e4"));
    const list = K.rows(6, y0 + 0.1, 0.4, zf - 0.75, 0.8, LEN, 11.3, conc, 0.52); K.crowd("far", list, { seat }); inst(grp.far, [[0, y0 + 0.35, zf - 0.02, LEN, 0.7, 0.07]], blue); inst(grp.gal, [[0, 3.7, zf - 5.6, LEN + 0.6, 7.4, 0.2], ...[-1, 1].map(s => [s * (LEN / 2 + 0.2), 2.5, zf - 2.9, 0.2, 5, 5.4])], dk); K.pic(grp.gal, 12, 0.9, 0, 5.05, zf - 5.47, 0, K.text("SK HOKEJBAL LETOHRAD", "#173f86", "#ffffff"));
    // střecha: vyložená konzola, vlnitý plech, modré vzpěry
    const A = [6.75, zf + 0.5], C = [6.1, zf - 5.9], ang = -Math.atan2(A[0] - C[0], A[1] - C[1]), ln = Math.hypot(A[0] - C[0], A[1] - C[1]); const rf = L("#5c7fb4", { map: K.tin("#86a3cf", "#4c6da0", 8, 34, 1) }); inst(grp.gal, [[0, (A[0] + C[0]) / 2, (A[1] + C[1]) / 2, LEN + 1.6, 0.12, ln, ang]], rf); inst(grp.gal, [[0, A[0] - 0.12, A[1], LEN + 1.7, 0.36, 0.12]], blue); const tr = []; for (let x = -16.5; x <= 16.6; x += 4.71) { tr.push([[x, A[0] - 0.25, A[1] - 0.1], [x, C[0] - 0.25, C[1] + 0.3], 0.16, 0.26], [[x, 5.0, zf - 5.3], [x, A[0] - 0.4, zf - 1.9], 0.13], [[x, C[0], C[1] + 0.2], [x, 7.9, C[1] + 0.3], 0.18], [[x, 7.9, C[1] + 0.3], [x, A[0] + 0.05, zf - 1.6], 0.07]); } [-0.6, -2.2, -3.9].forEach(d => tr.push([[-LEN / 2 - 0.6, A[0] - 0.3 + d * 0.1, zf + d], [LEN / 2 + 0.6, A[0] - 0.3 + d * 0.1, zf + d], 0.09])); bars(grp.gal, tr, blue); inst(grp.gal, [-12, -4, 4, 12].map(x => [x, 6.1, zf - 1.2, 0.5, 0.5, 0.4]), dark);
    // klubovna s modrým obložením vlevo, střídačky s nápisem naproti
    inst(grp.left, [[-HX0 - 5.5, 1.5, -9, 6.5, 3, 9]], white); inst(grp.left, [[-HX0 - 5.5, 4.4, -9, 7, 2.8, 9.4]], L("#1f5ab8", { map: K.tin("#ffffff", "#b8c8e2", 10, 1, 8) })); inst(grp.left, [[-HX0 - 1.97, 4.7, -9, 0.08, 1.5, 7.6]], L("#31404d")); inst(grp.left, [-12.4, -10.7, -9, -7.3, -5.6].map(z => [-HX0 - 1.9, 4.7, z, 0.1, 1.6, 0.12]), white); inst(grp.left, [[-HX0 - 5.5, 5.95, -9, 8, 0.2, 10.4]], dk);
    inst(grp.near, [[0, 1.35, HZ0 + 4, 27, 2.7, 0.14], ...[-13.4, -6.7, 0, 6.7, 13.4].map(x => [x, 1.35, HZ0 + 2.9, 0.14, 2.7, 2.2]), [0, 2.95, HZ0 + 1.75, 27.4, 1, 0.12]], white); inst(grp.near, [[0, 2.75, HZ0 + 2.9, 27.4, 0.14, 2.6]], steel); K.pic(grp.near, 17, 0.95, 0, 2.96, HZ0 + 1.52, Math.PI, K.text("SK HOKEJBAL LETOHRAD", "#f8fafc", "#1d4fa8")); const nb = []; for (let x = -12.6; x < 12.6; x += 0.62) if (Math.abs((x + 13.4) % 6.7) > 0.5) nb.push([x, 0.2, -(HZ0 + 3.2)]); K.crowd("near", nb, { rot: Math.PI, seat });
    [["left", -1], ["right", 1]].forEach(([n, s]) => { K.net(grp[n], 17, 3.2, s * (HX0 + 0.1), BOARDH + 3.4, 0, Math.PI / 2, "#59636d", 0.3); inst(grp[n], [-8.5, -5.1, -1.7, 1.7, 5.1, 8.5].map(z => [s * (HX0 + 0.14), 3, z, 0.08, 6, 0.08]), steel); inst(grp[n], [[s * (HX0 + 4), 0.6, 2, 0.1, 1.2, 22]], blue); }); K.board(grp.right, HX0 + 2.8, 4.8, -6, -Math.PI / 2 + 0.25, 3.1); inst(grp.right, [[HX0 + 2.9, 1.9, -6.8, 0.14, 3.8, 0.14], [HX0 + 2.7, 1.9, -5.2, 0.14, 3.8, 0.14]], blue);
    K.poles([["gal", -20.5, -10.4], ["gal", 20.5, -10.4], ["near", -19.5, 13.5], ["near", 19.5, 13.5]], "#1f5ab8", 11);
    const at = ["#6f8f3a", "#86993c", "#b9892f", "#c9701f", "#7d9440", "#5f8238", "#d08a2a"]; K.trees(K.g, 0, [...K.scatter(17, 27, 36, -24, 26, 1, 1.5), ...K.scatter(15, 40, 54, -32, 32, 1.4, 1.9), ...K.scatter(16, -48, 48, -38, -27, 1, 1.6), ...K.scatter(12, -48, -32, -26, 28, 1, 1.6)], at); K.trees(K.g, 1, [...K.scatter(5, 34, 44, -20, 24, 1, 1.4), ...K.scatter(4, -44, -32, -18, 20, 1, 1.4)], ["#3d5c3a", "#33523a"]); K.trees(grp.near, 0, K.scatter(22, -42, 42, 23, 32, 1, 1.6), at); K.house(K.g, 52, -44, 16, 7, 11, -0.6, { wall: "#efe6d0", rows: 2, cols: 5, pitch: 5, roof: "#9b4a38" });
    return K.done({});
}

/* ---------- Hostivař: sídliště, bílá klubovna se štíty, prosklené střídačky, stan a kontejnery ---------- */
function buildHostivar() {
    const K = arenaKit(91), { grp, inst, L, r } = K; K.sky({ top: "#b9c9d8", hor: "#f2f4f5", cov: 0.34, ca: 0.85, cl: "#f7f9fa", cd: "#b9c3cc", seed: 41, hills: [["#b3b9ba", 10, 5, 3], ["#8e8a78", 7, 2, 5]], rough: 3, grass: "#6f8a4c", pave: "#a9aaa8", apron: [44, 26] });
    const white = L("#f2f4f5"), steel = L("#aab2b9"), dark = L("#2d343b"), conc = L("#b1b2b0"), blue = L("#2b8fd6"), green = L("#2f7a4b"), seatC = L("#ffffff"), bic = s => Math.floor((s[0] + 40) / 1.62) % 2 ? "#f2c500" : "#1b55ab";
    // hlavní strana: nízká tribunka, lidi u plotu, kontejnery, stan a tabule
    K.crowd("far", K.rows(3, 0.45, 0.4, -(HZ0 + 2.3), 0.85, 32, 8, conc), { seat: seatC, seatCol: bic }); const st = []; for (let x = -16; x < 16; x += 0.8) st.push([x + (r() - 0.5) * 0.4, 1.5, -(HZ0 + 5.1 + r() * 0.5)]); K.crowd("gal", st, { up: 1 }); inst(grp.gal, [[0, 0.75, -(HZ0 + 5.4), 34, 1.5, 1.6]], conc); K.net(grp.gal, 44, 3.4, 0, 2.9, -(HZ0 + 6.3), 0, "#4e5962", 0.42, 0.26); inst(grp.gal, Array.from({ length: 12 }, (_, i) => [-22 + i * 4, 2.4, -(HZ0 + 6.3), 0.09, 4.8, 0.09]), steel);
    const cont = (n, x, z, w, d) => { inst(grp[n], [[x, 1.35, z, w, 2.7, d]], white); inst(grp[n], [[x, 2.75, z, w + 0.2, 0.1, d + 0.2]], steel); }; cont("gal", -14, -(HZ0 + 9), 7, 2.8); cont("gal", -5.5, -(HZ0 + 9), 7, 2.8); cont("gal", 14, -(HZ0 + 9), 9, 2.8); inst(grp.gal, [-16, -12.4, -7.5, -3.8, 11.5, 16.5].map(x => [x, 1.65, -(HZ0 + 7.58), 1.3, 0.9, 0.06]), dark);
    { const c = new T.Mesh(new T.ConeGeometry(3.4, 1.5, 4), white); c.rotation.y = Math.PI / 4; c.position.set(4, 3.4, -(HZ0 + 9.5)); grp.gal.add(c); inst(grp.gal, [[-2.3, -2.3], [2.3, -2.3], [-2.3, 2.3], [2.3, 2.3]].map(([a, b]) => [4 + a, 1.35, -(HZ0 + 9.5) + b, 0.09, 2.7, 0.09]), steel); } K.board(grp.gal, 9, 5.1, -(HZ0 + 6.5), 0, 3.4); inst(grp.gal, [[7.6, 2.1, -(HZ0 + 6.7), 0.16, 4.2, 0.16], [10.4, 2.1, -(HZ0 + 6.7), 0.16, 4.2, 0.16]], dark);
    // klubovna za brankou: okna, dva štíty, pruh s bannery a sedačky
    inst(grp.right, [[HX0 + 8.2, 2.9, -1, 5, 5.8, 17]], white); inst(grp.right, [[HX0 + 8.2, 5.86, -1, 5.4, 0.14, 17.4]], green); inst(grp.right, [-6, -3.6, -1.2, 1.2].map(z => [HX0 + 5.68, 4.2, z, 0.06, 1.1, 1.3]), dark); K.shield = [[HX0 + 5.62, 4.2, 4.6, 1.9], [HX0 + 5.62, 4.2, -8.3, 1.5]].map(([x, y, z, w]) => { const m = K.B("#ffffff", { transparent: true, visible: false }), q = new T.Mesh(new T.PlaneGeometry(w, w), m); q.position.set(x, y, z); q.rotation.y = -Math.PI / 2; grp.right.add(q); return m; });
    [["HBC HOSTIVAŘ", "#0b2748", "#f8e31c", 5], ["LIMOŇÁDA KAPKA", "#1d4fa8", "#ffffff", 1], ["BANKA POD POLŠTÁŘ", "#f8fafc", "#1e3a8a", -3], ["GUMOKOL PNEU", "#c81e3a", "#ffffff", -7]].forEach(([s, a, b, z]) => K.pic(grp.right, 3.9, 0.6, HX0 + 5.6, 2.75, z, -Math.PI / 2, K.text(s, a, b))); const rs = [], rb = []; for (let i = 0; i < 3; i++) { rb.push([HX0 + 2.9 + i * 0.85, (0.5 + i * 0.4) / 2, -1, 0.85, 0.5 + i * 0.4, 15]); for (let z = -8.2; z < 6.3; z += 0.54) rs.push([z, 0.5 + i * 0.4, -(HX0 + 2.9 + i * 0.85)]); } inst(grp.right, rb, conc); K.crowd("right", rs, { rot: -Math.PI / 2, seat: seatC, seatCol: bic });
    // prosklené střídačky s průsvitnou střechou
    const gl = L("#cfe4ee", { transparent: true, opacity: 0.28, depthWrite: false }), fr = []; for (let x = -12; x <= 12; x += 2.4) fr.push([x, 1.3, HZ0 + 1.6, 0.07, 2.6, 0.07], [x, 1.2, HZ0 + 3.4, 0.07, 2.4, 0.07], [x, 2.52, HZ0 + 2.5, 0.06, 0.06, 2]); inst(grp.near, fr, steel); inst(grp.near, [[0, 1.3, HZ0 + 3.4, 24, 2.2, 0.04]], gl); inst(grp.near, [[0, 2.62, HZ0 + 2.5, 24.6, 0.05, 2.3, 0.08]], L("#dfe6ea", { transparent: true, opacity: 0.75 })); inst(grp.near, [[0, 0.12, HZ0 + 2.5, 24.6, 0.24, 2.2]], blue); const nb = []; for (let x = -11.5; x < 11.6; x += 0.62) nb.push([x, 0.3, -(HZ0 + 2.7)]); K.crowd("near", nb, { rot: Math.PI }); inst(grp.near, [[0, 0.4, HZ0 + 2.75, 23.6, 0.3, 0.5]], L("#e6d94a"));
    [["left", -1], ["right", 1]].forEach(([n, s]) => { K.net(grp[n], 16, 2.6, s * (HX0 + 0.1), BOARDH + 3.2, 0, Math.PI / 2, "#59636d", 0.24); inst(grp[n], [-8, -4, 0, 4, 8].map(z => [s * (HX0 + 0.14), 2.8, z, 0.07, 5.6, 0.07]), steel); }); K.net(grp.left, 26, 3.4, -HX0 - 5, 1.7, 0, Math.PI / 2, "#4e5962", 0.42, 0.26); K.poles([["gal", -19.8, -11.8], ["gal", 19.8, -11.8], ["near", -19.8, 11.8], ["near", 19.8, 11.8]], "#9aa2a9", 10);
    // sídliště
    const P = (x, z, w, h, d, ry, e) => K.house(K.g, x, z, w, h, d, ry, Object.assign({ rows: Math.round(h / 2.8), bal: 3, roof: "#9da3a8", ww: 0.5, cols: Math.round(w / 2.4) }, e)); P(-20, -58, 17, 31, 14, 0.1, { wall: "#efe9da" }); P(4, -62, 19, 34, 15, -0.06, { wall: "#f1efe9", balc: "#e4dfd2" }); P(26, -56, 16, 25, 13, -0.15, { wall: "#e9ecec", balc: "#cdd4d8" }); P(48, -50, 19, 29, 14, -0.4, { wall: "#e9b85a", balc: "#f3ead6" }); P(60, -18, 24, 20, 13, -1.3, { wall: "#d5dcc0" }); P(62, 16, 24, 17, 13, -1.6, { wall: "#f0ece2", balc: "#c98d4f" }); P(-50, -44, 22, 22, 13, 0.6, { wall: "#e6dfcf" }); P(-64, -8, 26, 20, 13, 1.45, { wall: "#e8eaec", balc: "#8fb0cc" });
    const br = ["#8a7458", "#7d6a50", "#9a8462", "#83764f", "#8f8a55"]; K.trees(K.g, 0, [...K.scatter(24, -46, 46, -36, -27, 0.5, 0.95), ...K.scatter(10, 32, 42, -26, 28, 0.6, 1), ...K.scatter(12, -42, -28, -26, 28, 0.6, 1.1)], br); K.trees(grp.near, 0, K.scatter(16, -40, 40, 24, 32, 0.6, 1), br);
    return K.done({ fl: ["far", "far", "gal"], shield: K.shield, paint: (A, N) => { const l = R.logos[A.homeTi]; if (!l || N.shk === l) return; N.shk = l; const t = tex(l); N.shield.forEach(m => { m.map = t; m.visible = true; m.needsUpdate = true; }); } });
}

/* =====================================================================
   HŘIŠTĚ OSTATNÍCH TÝMŮ (podle fotek skutečných areálů; Krasavci mají vymyšlené)
   kitMore = společné díly: sítě, auta, přístřešky, tribuny, loga na budovách
   ===================================================================== */
function kitMore(K) {
    const { grp, inst, bars, L, B, r } = K, Q = { sh: [] }, U = {}, M = (c, e) => e ? L(c, e) : (U[c] = U[c] || L(c)); Q.M = M;
    Q.tint = (q, cols) => { cols.forEach((c, i) => q.setColorAt(i, R.c.set(c))); return q; };
    // sítě za brankami na sloupcích, lean = sloupky nakloněné ven
    Q.ends = (net, post, h, a, e) => [["left", -1], ["right", 1]].forEach(([n, s]) => {
        e = e || {}; K.net(grp[n], 17, h, s * (HX0 + 0.1), BOARDH + 1.8 - 0.9 + h / 2 + 0.6, 0, Math.PI / 2, net, a || 0.26); const z = [-8.5, -5.1, -1.7, 1.7, 5.1, 8.5], H = BOARDH + h + 1.5;
        if (e.lean) bars(grp[n], z.map(q => [[s * (HX0 + 0.14), 0, q], [s * (HX0 + 0.14 + e.lean), H, q], 0.08]), M(post)); else inst(grp[n], z.map(q => [s * (HX0 + 0.14), H / 2, q, 0.07, H, 0.07]), M(post));
        if (e.rope) inst(grp[n], [[s * (HX0 + 0.12), H - 0.1, 0, 0.07, 0.07, 17]], M(e.rope));
    });
    Q.cars = (to, list) => { const b = [], c = [], t = [], w = [], col = []; list.map(([x, z, ry, k]) => [GX(x), GZ(z), ry, k]).forEach(([x, z, ry, k]) => { const C = Math.cos(ry), S1 = Math.sin(ry), P = (u, v) => [x + u * C + v * S1, z - u * S1 + v * C]; b.push([x, 0.62, z, 4.3, 0.66, 1.76, 0, ry]); let p = P(-0.2, 0); c.push([p[0], 1.18, p[1], 2.5, 0.5, 1.56, 0, ry]); t.push([p[0], 1.46, p[1], 2.1, 0.07, 1.5, 0, ry]); [[-1.35, -0.8], [1.35, -0.8], [-1.35, 0.8], [1.35, 0.8]].forEach(([u, v]) => { p = P(u, v); w.push([p[0], 0.32, p[1], 0.62, 0.62, 0.2, 0, ry]); }); col.push(k); }); [Q.tint(inst(to, b, L("#ffffff")), col), Q.tint(inst(to, t, L("#ffffff")), col), inst(to, c, M("#28323c")), inst(to, w, M("#15181c"))].forEach(q => { q.userData.raw = 1; }); };
    // přístřešek za mantinelem: střecha, zadní stěna, boky; side -1 = u televizní strany, 1 = blíž k nám
    Q.shed = (n, side, x, len, e) => { const z = side * (HZ0 + (e.off || 1.9)), d = e.d || 1.9, h = e.h || 2.45, m = e.wm || M(e.wall || "#2d343b"), zc = z + side * d / 2; inst(grp[n], [[x, h / 2, z + side * d, len, h, 0.1], [x - len / 2, h / 2, zc, 0.1, h, d], [x + len / 2, h / 2, zc, 0.1, h, d]], m); inst(grp[n], [[x, h + 0.12, zc - side * 0.15, len + 0.4, 0.12, d + 0.7, side * (e.tilt === undefined ? 0.1 : e.tilt)]], e.rm || M(e.roof || "#3f4850")); const p = []; for (let a = -len / 2; a <= len / 2 + 0.01; a += len / Math.max(1, Math.round(len / 4))) p.push([x + a, h / 2, z, 0.09, h, 0.09]); inst(grp[n], p, M(e.post || "#8b949c")); if (e.bench) inst(grp[n], [[x, 0.42, z + side * (d - 0.5), len - 0.3, 0.1, 0.42]], M(e.bench)); if (e.text) K.pic(grp[n], Math.min(len, e.tw || 8), e.th || 0.7, x, h + (e.ty || 0.55), z - side * 0.1, side > 0 ? Math.PI : 0, K.text(e.text, e.bg, e.fg, e.edge)); };
    Q.bench = (x0, x1, off, e) => { const l = []; for (let x = x0; x <= x1; x += 0.62 * DN) l.push([x, 0.15, -(HZ0 + off)]); K.crowd("near", l, Object.assign({ rot: Math.PI }, e)); };
    // krytá tribuna: řady, zadní stěna, střecha vyložená dopředu
    Q.stand = e => { const zf = -(HZ0 + 1.95), z1 = zf - 0.65 - e.n * e.dz, H = e.y0 + e.n * e.dy + (e.up || 2.1), A = [H + 0.45, zf + (e.out || 0.4)], C = [H, z1 - 0.3], an = -Math.atan2(A[0] - C[0], A[1] - C[1]), ln = Math.hypot(A[0] - C[0], A[1] - C[1]), ps = []; K.crowd("far", K.rows(e.n, e.y0, e.dy, zf - 0.6, e.dz, e.len, e.gap || 10, e.conc, e.step), { seat: e.seat, seatCol: e.seatCol }); inst(grp.far, [[0, e.y0 / 2, zf - 0.05, e.len, e.y0, 0.14], [0, e.y0 + 0.4, zf - 0.02, e.len, 0.09, 0.09]], e.base); inst(grp.gal, [[0, H / 2, z1, e.len + 0.4, H, 0.14], ...[-1, 1].map(s => [s * (e.len / 2 + 0.2), H * 0.36, (zf + z1) / 2, 0.12, H * 0.72, zf - z1])], e.wall); inst(grp.gal, [[0, (A[0] + C[0]) / 2, (A[1] + C[1]) / 2, e.len + 1.4, 0.13, ln, an]], e.roof); inst(grp.gal, [[0, A[0] - 0.08, A[1], e.len + 1.5, e.edge || 0.32, 0.12]], e.trim || e.base); for (let x = -e.len / 2; x <= e.len / 2 + 0.1; x += e.len / 8) ps.push([[x, e.y0 + e.dy, zf - 0.9], [x, A[0] - 0.25, zf - 0.9], 0.11], [[x, H - 0.4, z1 + 0.2], [x, A[0] - 0.2, A[1] - 0.2], 0.1, 0.18]); bars(grp.gal, ps, e.steel); return { zf, z1, H, front: A }; };
    // stojící diváci v pruzích [od, do, rozteč, výška, vzdálenost od mantinelu, rozptyl]
    Q.folk = (n, strips, side) => { const l = []; strips.forEach(([a, b, st, y, off, j]) => { for (let x = a; x < b; x += st * DN) if (r() < 0.9) l.push([x + (r() - 0.5) * 0.5, y, -(HZ0 + off + r() * (j || 0.4))]); }); K.crowd(n, l, { up: 1, rot: side > 0 ? Math.PI : 0 }); };
    Q.flat = (x, z, w, h, d, ry, e) => K.house(K.g, x, z, w, h, d, ry, Object.assign({ rows: Math.round(h / 2.8), bal: 3, roof: "#9da3a8", ww: 0.5, cols: Math.round(w / 2.4) }, e));
    Q.logo = (n, x, y, z, ry, w, to) => { const m = B("#ffffff", { transparent: true, visible: false, side: T.DoubleSide }), q = new T.Mesh(new T.PlaneGeometry(1, 1), m); q.position.set(x, y, z); q.rotation.y = ry; q.userData.w = w; q.renderOrder = 4; (to || grp[n]).add(q); Q.sh.push(q); return q; };
    Q.score = (n, x, z, ry, w, col, y) => { K.board(grp[n], x, y || 4.8, z, ry, w); x = GX(x); z = GZ(z); const c = Math.cos(ry) * w * 0.36, s = Math.sin(ry) * w * 0.36; inst(grp[n], [-1, 1].map(i => [x + i * c - Math.sin(ry) * 0.2, (y || 4.8) / 2, z - i * s - Math.cos(ry) * 0.2, 0.13, y || 4.8, 0.13]), M(col || "#5b646d")).userData.raw = 1; };
    Q.fence = (to, w, h, x, z, ry, col, post, a) => { K.net(to, w, h, x, h / 2, z, ry, col, a || 0.42, 0.26); const l = [], n = Math.round(w / 3.4); for (let i = 0; i <= n; i++) { const u = -w / 2 + w * i / n; l.push([x + Math.cos(ry || 0) * u, h / 2, z - Math.sin(ry || 0) * u, 0.08, h, 0.08]); } inst(to, l, M(post)); };
    // zelená plachta na plotě
    Q.screen = (to, w, h, x, y, z, ry, col) => { const q = new T.Mesh(new T.PlaneGeometry(w, h), L("#ffffff", { map: K.tin(col[0], col[1], 12, w / 9, 1), side: T.DoubleSide, transparent: true, opacity: 0.93 })); q.position.set(x, y, z); q.rotation.y = ry || 0; to.add(q); };
    Q.slab = (to, x, z, w, d, col, y) => inst(to, [[x, (y || 0) - 0.04, z, w, 0.06, d]], M(col));
    Q.hill = (to, x, y, z, w, d, rx, col) => { const m = new T.Mesh(new T.BoxGeometry(w, 0.3, d), M(col)); m.rotation.x = rx; m.position.set(x, y, z); to.add(m); return m; };
    Q.flagp = (n, list, h) => { inst(grp[n], list.map(([x, z]) => [x, h / 2, z, 0.07, h, 0.07]), M("#cfd5da")); list.forEach(([x, z, c]) => { const cv = canvas(64, 160), k = cv.getContext("2d"); c.forEach((q, i) => { k.fillStyle = q; k.fillRect(0, i * 160 / c.length, 64, 160 / c.length + 1); }); const f = new T.Mesh(new T.PlaneGeometry(0.95, 2.5, 4, 1), L("#ffffff", { map: tex(cv), side: T.DoubleSide })), p = f.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 5) * 0.12); f.geometry.computeVertexNormals(); f.position.set(x + 0.5, h - 1.35, z); grp[n].add(f); }); };
    Q.bare = (to, list, col) => { const b = []; list.map(([x, z, s]) => [GX(x), GZ(z), s]).forEach(([x, z, s]) => { const tip = (p, d, l, w, n) => { const q = [p[0] + d[0] * l, p[1] + d[1] * l, p[2] + d[2] * l]; b.push([p, q, w]); if (!n) return; for (let i = 0; i < (n > 1 ? 4 : 3); i++) { const a = (i + r()) * 6.283 / (n > 1 ? 4 : 3), k = 0.34 + r() * 0.3, t0 = 0.45 + i * 0.18, e = [d[0] * 0.7 + Math.cos(a) * k, d[1] * 0.85 + 0.12, d[2] * 0.7 + Math.sin(a) * k], m = Math.hypot(...e); tip([p[0] + d[0] * l * Math.min(1, t0), p[1] + d[1] * l * Math.min(1, t0), p[2] + d[2] * l * Math.min(1, t0)], e.map(v => v / m), l * (0.55 + r() * 0.14), w * 0.5, n - 1); } }; tip([x, -0.1, z], [(r() - 0.5) * 0.08, 1, (r() - 0.5) * 0.08], 5.4 * s, 0.26 * s, 3); }); bars(to, b, M(col || "#5f5348")).userData.raw = 1; };
    Q.done = e => K.done(Object.assign({ shield: Q.sh, paint: (A, N) => { const l = R.logos[A.homeTi]; if (!l || N.shk === l) return; N.shk = l; const t = tex(l), m = Math.max(l.width, l.height); N.shield.forEach(q => { q.scale.set(q.userData.w * l.width / m, q.userData.w * l.height / m, 1); q.material.map = t; q.material.visible = true; q.material.needsUpdate = true; }); } }, e));
    return Q;
}
const AUT = ["#6f8f3a", "#86993c", "#b9892f", "#c9701f", "#7d9440", "#5f8238", "#b5622a"], GRN = ["#4f7a2e", "#5f8d37", "#456c2b", "#6b9a42"], PIN = ["#2f4f33", "#274530", "#38593a"], BARE = ["#8a7458", "#7d6a50", "#9a8462", "#83764f"];

/* ---------- Jihlava: vybledlý světle modrý povrch, za střídačkami budova s hnědými panely a lodžiemi ---------- */
function buildJihlava2() {
    const K = arenaKit(61), Q = kitMore(K), { grp, inst, L, r } = K, M = Q.M; K.sky({ top: "#7f93a6", hor: "#e6eaec", cov: 0.36, ca: 0.9, cd: "#7c8894", seed: 12, hills: [["#8a9a9c", 10, 5, 2], ["#6d6b45", 7, 2, 4]], rough: 3, grass: "#6b8046", pave: "#9c9b95", apron: [44, 25] });
    const zb = -(HZ0 + 6.1), conc = M("#a9aaa6"), beige = M("#bfb6a2"), steel = M("#7c868e");
    K.crowd("far", K.rows(2, 0.4, 0.38, -(HZ0 + 2.5), 0.85, 30, 7.5, conc), { seat: L("#ffffff"), seatCol: s => Math.floor((s[0] + 15) / 7.5) % 2 ? "#e8ecef" : "#2f6b4a" });
    inst(grp.gal, [[0, 2.95, -(HZ0 + 3.3), 31, 0.14, 3.3, 0.05]], M("#3c4a46")); inst(grp.gal, Array.from({ length: 9 }, (_, i) => [-15 + i * 3.75, 1.45, -(HZ0 + 1.95), 0.09, 2.9, 0.09]), steel); inst(grp.gal, [[0, 1.1, -(HZ0 + 4.9), 31, 2.2, 0.1]], M("#b9bcba"));
    [["DOMÁCÍ", -7.5], ["HOSTÉ", 7.5]].forEach(([s, x]) => K.pic(grp.gal, 2.3, 0.5, x, 3.2, -(HZ0 + 1.6), 0, K.text(s, "#1f7a50", "#ffffff"), 256)); [["KLADIVOSTAV", "#c62f36", "#ffffff", -12.3], ["LIMOŇÁDA KAPKA", "#1d3f86", "#ffffff", 0], ["GUMOKOL PNEU", "#f2d23a", "#1f2937", 12.3]].forEach(([s, a, b, x]) => K.pic(grp.gal, 3.4, 0.7, x, 1.7, -(HZ0 + 4.83), 0, K.text(s, a, b), 512));
    // hlavní budova: pásy s hnědými panely, vedle lodžie v růžové a zelené
    inst(grp.gal, [[8, 4.1, zb - 5.1, 34, 8.2, 10]], beige); inst(grp.gal, [[8, 8.3, zb - 5, 34.6, 0.3, 10.6]], M("#d6d3ca"));
    K.pic(grp.gal, 16, 8.1, -1, 4.1, zb + 0.02, 0, (c, w, h) => { const u = h / 8.1; c.fillStyle = "#bfb6a2"; c.fillRect(0, 0, w, h); c.fillStyle = "#43352f"; c.fillRect(0, 1.5 * u, w, 2.3 * u); for (let i = 0; i < 6; i++) { const x = (i + 0.5) * w / 6; c.fillStyle = "#f2f3f2"; c.fillRect(x - 0.62 * u, 1.5 * u, 1.24 * u, 2.3 * u); c.fillStyle = "#39464f"; c.fillRect(x - 0.5 * u, 1.62 * u, 1 * u, 1.45 * u); c.fillStyle = "#59666f"; c.fillRect(x - 0.5 * u, 3.2 * u, 1 * u, 0.5 * u); } c.fillStyle = "#a59c88"; c.fillRect(0, 4.9 * u, w, 0.12 * u); c.fillStyle = "#4a4a48"; c.fillRect(0, 5.3 * u, w, 2.8 * u); for (let i = 0; i < 7; i++) { c.fillStyle = "#b3ab99"; c.fillRect(i * w / 6 - 0.2 * u, 5 * u, 0.4 * u, 3.1 * u); } });
    K.pic(grp.gal, 17.4, 8.1, 15.9, 4.1, zb + 0.02, 0, (c, w, h) => { const u = h / 8.1, n = 6; c.fillStyle = "#bfb6a2"; c.fillRect(0, 0, w, h); for (let i = 0; i < n; i++) { const x = i * w / n + 0.14 * u, W = w / n - 0.28 * u; [[0.9, 3.1, i % 2 ? "#7fb39a" : "#cf9487"], [4.7, 2.9, "#6c685f"]].forEach(([y, H, k], j) => { c.fillStyle = k; c.fillRect(x, y * u, W, H * u); c.fillStyle = "rgba(20,20,25,.28)"; c.fillRect(x, y * u, W, 0.5 * u); c.fillStyle = "#333b40"; c.fillRect(x + 0.2 * u, (y + 0.9) * u, 0.65 * u, (H - 0.9) * u); c.fillStyle = "#d8dee2"; c.fillRect(x + 1.2 * u, (y + 0.9) * u, 1 * u, 1.1 * u); c.fillStyle = "#4b5962"; c.fillRect(x + 1.28 * u, (y + 0.98) * u, 0.84 * u, 0.94 * u); if (!j) { c.fillStyle = "#6b5044"; c.fillRect(x, (y + H - 1) * u, W, 0.8 * u); c.fillStyle = ["#b8443c", "#e3e3de", "#3f6d8d"][i % 3]; c.fillRect(x + 0.8 * u, (y + H - 1) * u, 0.7 * u, 0.55 * u); } }); } });
    inst(grp.gal, Array.from({ length: 7 }, (_, i) => [7.2 + i * 2.9, 4.1, zb + 0.3, 0.34, 8.2, 0.7]), beige); inst(grp.gal, [[15.9, 4.35, zb + 0.3, 17.4, 0.22, 0.7]], beige);
    // věžička se šesti okny, smrk a červená střecha vlevo
    K.house(grp.gal, -15, zb - 3.6, 7.6, 6.9, 7, 0, { wall: "#bdb5a3", rows: 2, cols: 3, roof: "#8f9190", ww: 0.5, wh: 0.52 }); K.trees(grp.gal, 1, [[-9.9, zb - 0.6, 0.95], [-9.2, zb - 3, 1.1]], ["#35483a"]); K.house(K.g, -31, -24, 12, 3.6, 8, 0.1, { wall: "#c9b184", rows: 1, cols: 4, pitch: 2.4, hip: 1, roof: "#7c352c" }); K.house(K.g, -10, -52, 9, 22, 9, 0.1, { wall: "#dfe6e6", rows: 7, cols: 3, bal: 3, balc: "#3fa08e", roof: "#9aa1a5" }); Q.hill(grp.gal, -32, 0.6, -14.5, 26, 8, 0.16, "#8a8657"); inst(grp.left, [[-HX0 - 3.4, 2.6, -7.2, 4.6, 0.1, 3, 0, 0, 0.1]], M("#a9b0b4")); inst(grp.left, [[-HX0 - 5.4, 1.3, -8.4, 0.08, 2.6, 0.08], [-HX0 - 1.4, 1.2, -8.4, 0.08, 2.4, 0.08], [-HX0 - 5.4, 1.3, -6, 0.08, 2.6, 0.08], [-HX0 - 1.4, 1.2, -6, 0.08, 2.4, 0.08]], steel);
    // strana za brankou: zelený altán, olivové domy, auta, sítě se žlutým lanem
    Q.ends("#4b5560", "#98a0a6", 3.6, 0.26, { rope: "#d9b92f" }); Q.fence(grp.gal, 13, 3.6, 25, -(HZ0 + 1.7), 0, "#59636d", "#98a0a6", 0.3); K.house(grp.right, 30, -8.5, 6, 3, 6, -1.57, { wall: "#6f5a41", rows: 1, cols: 2, pitch: 2.4, hip: 1, roof: "#2f5a43" }); K.house(K.g, 48, -15, 14, 8.5, 11, -1.4, { wall: "#8c9a68", rows: 3, cols: 4, pitch: 5, hip: 1, roof: "#6d6059" }); K.house(K.g, 49, 5, 13, 8, 11, -1.6, { wall: "#9aa571", rows: 3, cols: 4, pitch: 5, hip: 1, roof: "#7a4a3c" }); K.house(K.g, 50, 24, 13, 7, 10, -1.7, { wall: "#d8c58a", rows: 2, cols: 4, pitch: 4.5, hip: 1, roof: "#8e4032" }); inst(grp.right, [[27, 1.2, -12.2, 2.2, 2.4, 5]], M("#dfe3e4"));
    Q.cars(grp.right, [[24.5, -15, 0.1, "#dfe3e6"], [29.6, -15.4, 0.1, "#3a4148"], [34, -14.6, -0.2, "#8a2f2f"]]); K.pic(grp.right, 3.6, 1.9, HX0 + 0.3, 4.6, 5.2, -Math.PI / 2, (c, w, h) => { K.text("KLADIVOSTAV", "#c62f36", "#ffffff")(c, w, h * 0.72); c.fillStyle = "#c62f36"; c.fillRect(0, h * 0.7, w, h); c.fillStyle = "#ffffff"; c.fillRect(w * 0.06, h * 0.74, w * 0.88, h * 0.03); }); K.pic(grp.right, 2.8, 1.3, HX0 + 0.3, 4.2, -6.6, -Math.PI / 2, K.text("AUTODÍLNA U KOLA", "#1f3f7c", "#ffffff"), 512); Q.score("right", HX0 + 2.6, -1.5, -Math.PI / 2, 3, "#8b949c", 5.4);
    // bližší strana: střídačky s červenomodrou střechou
    inst(grp.near, [[0, 1.25, HZ0 + 3.3, 25, 2.5, 0.12], ...[-12.4, -4.2, 4.2, 12.4].map(x => [x, 1.25, HZ0 + 2.3, 0.12, 2.5, 2])], M("#eef1f3")); [["#b4513f", -10], ["#5f9fd0", -5], ["#b4513f", 0], ["#5f9fd0", 5], ["#b4513f", 10]].forEach(([c, x]) => inst(grp.near, [[x, 2.62, HZ0 + 2.3, 5, 0.1, 2.9, 0.1]], M(c))); Q.bench(-11.5, 11.5, 2.5); K.pic(grp.near, 7.4, 0.75, 0, 3.2, HZ0 + 1, Math.PI, K.text("SK JIHLAVA - HOKEJBAL", "#f7faf8", "#14532d", "#15803d"));
    K.poles([["gal", -19.8, -11.2], ["gal", 19.8, -11.2], ["near", -19.5, 11.5], ["near", 19.5, 11.5]], "#b8bec4", 10);
    K.trees(K.g, 0, [...K.scatter(13, -48, -20, -34, -19, 0.9, 1.3), ...K.scatter(10, 33, 42, -20, 24, 0.7, 1.1), ...K.scatter(12, -10, 40, -40, -30, 1.1, 1.5), ...K.scatter(9, -42, -30, -14, 24, 0.9, 1.3)], AUT); K.trees(K.g, 1, K.scatter(7, -44, -24, -30, -19, 1, 1.5), ["#3b4f3a", "#33463a"]); K.trees(grp.near, 0, K.scatter(14, -36, 36, 22, 32, 0.8, 1.3), AUT);
    return Q.done({});
}

/* ---------- Kladno: dlouhá krytá tribuna s nápisem na střeše, vysoké borovice, oranžová budova ---------- */
function buildKladno() {
    const K = arenaKit(101), Q = kitMore(K), { grp, inst, L } = K, M = Q.M; K.sky({ top: "#3f86cc", hor: "#e2edf4", cov: 0.46, ca: 0.95, seed: 7, hills: [["#3d5b45", 16, 12, 3], ["#2c4636", 8, 8, 6]], rough: 5, grass: "#5c7a40", pave: "#9b9a95", apron: [44, 26] });
    const s = Q.stand({ n: 7, y0: 0.95, dy: 0.4, dz: 0.78, len: 33, gap: 8.25, conc: M("#8f908d"), seat: M("#b5643a"), base: M("#7d8285"), wall: M("#34393f"), roof: L("#4a525a", { map: K.tin("#707982", "#454d55", 8, 30, 1) }), trim: M("#20262d"), steel: M("#59636c"), edge: 0.5, up: 2.2, out: 0.9 });
    K.pic(grp.gal, 22, 1.05, 0, s.front[0] + 0.42, s.front[1] + 0.12, 0, (c, w, h) => { c.fillStyle = "#1b2a6b"; c.fillRect(0, 0, w, h); c.fillStyle = "#ffffff"; c.font = Math.round(h * 0.62) + "px " + FN; c.textAlign = "center"; c.textBaseline = "middle"; const t = "MĚSTSKÁ HOKEJBALOVÁ ARÉNA", st = w * 0.94 / t.length; [...t].forEach((q, i) => c.fillText(q, w * 0.03 + st * (i + 0.5), h * 0.54)); }, 2048); [[-13.6, "BUKOVKA", "#b91c1c"], [13.6, "KAPKA", "#0b6fb8"]].forEach(([x, t, c]) => K.pic(grp.gal, 4.4, 1.05, x, s.front[0] + 0.42, s.front[1] + 0.12, 0, K.text(t, "#20262d", "#f3f5f7", c), 512)); Q.logo("gal", 0, s.H - 0.95, s.z1 + 0.12, 0, 1.7);
    // klubovna: oranžová fasáda, bílé římsy, modré dveře
    K.house(grp.right, 33, 9, 20, 5.6, 8, -1.35, { wall: "#e2703a", rows: 1, cols: 9, roof: "#cfd3d5", base: "#d9d4c8", ww: 0.5, wh: 0.26 }); inst(grp.right, [[29, 5.9, 8.1, 0.4, 0.9, 20, 0, -1.35 + Math.PI / 2]], M("#eceae4")); Q.ends("#9aa5ad", "#59636c", 4.6, 0.36); Q.fence(grp.right, 30, 5, 23, 0, Math.PI / 2, "#6d7881", "#5b646c", 0.34); Q.score("right", HX0 + 2.6, -6.2, -Math.PI / 2 + 0.25, 3.2, "#59636c");
    Q.shed("near", 1, -6.5, 11, { wall: "#243a6b", roof: "#dfe4e7", text: "DOMÁCÍ", bg: "#1b2a6b", fg: "#ffffff", tw: 3 }); Q.shed("near", 1, 6.5, 11, { wall: "#243a6b", roof: "#dfe4e7", text: "HOSTÉ", bg: "#1b2a6b", fg: "#ffffff", tw: 3 }); Q.bench(-11.4, 11.4, 2.9, { seat: M("#b5643a") });
    K.poles([["gal", -20.4, -11.4], ["gal", 20.4, -11.4], ["near", -19.8, 12], ["near", 19.8, 12]], "#aeb6bc", 12);
    K.trees(K.g, 1, [...K.scatter(26, -44, 44, -32, -21.5, 1.2, 1.8), ...K.scatter(14, 40, 54, -28, 30, 1.2, 1.8), ...K.scatter(12, -46, -28, -24, 26, 1.1, 1.7)], PIN); K.trees(K.g, 0, [...K.scatter(18, -46, 46, -36, -22, 1.1, 1.6), ...K.scatter(10, 34, 46, -26, 2, 1, 1.5), ...K.scatter(10, -42, -26, -26, 28, 1, 1.5)], ["#3f6429", "#4d7431", "#5b8237", "#38592a"]); K.trees(grp.near, 1, K.scatter(12, -40, 40, 22, 34, 1.1, 1.6), PIN); K.trees(grp.near, 0, K.scatter(12, -40, 40, 20, 28, 0.9, 1.3), GRN);
    return Q.done({});
}

/* ---------- Pardubice: šedý děrovaný povrch, dvě plechové tribunky s vlajkami, oranžová budova, modré buňky ---------- */
function buildPardubice() {
    const K = arenaKit(111), Q = kitMore(K), { grp, inst, L, r } = K, M = Q.M; K.sky({ top: "#8296aa", hor: "#eceff0", cov: 0.33, ca: 0.92, cl: "#f5f6f6", cd: "#8d979f", seed: 19, hills: [["#9aa7a2", 7, 4, 2], ["#60784f", 5, 2, 5]], rough: 3, grass: "#5f8a3f", pave: "#8e8f90", apron: [44, 25] });
    const tin = L("#ffffff", { map: K.tin("#5d656c", "#3f464d", 10, 5, 1) }), st = M("#aab2b8"), bl = M("#1f5cae"), list = [], rows = []; [-10.6, 10.6].forEach(cx => { for (let i = 0; i < 4; i++) { const y = 0.6 + i * 0.42, z = -(HZ0 + 2.5 + i * 0.8); rows.push([cx, y - 0.06, z, 11, 0.12, 0.7], [cx, y / 2 - 0.05, z - 0.3, 11, 0.05, 0.05]); for (let x = cx - 5.1; x < cx + 5.2; x += 0.55) list.push([x, y, z]); } inst(grp.gal, [[cx, 3.1, -(HZ0 + 5.35), 11.4, 1.7, 0.1]], tin); inst(grp.gal, [-5.6, -2.8, 0, 2.8, 5.6].flatMap(a => [[cx + a, 1.95, -(HZ0 + 5.45), 0.1, 3.9, 0.1], [cx + a, 1.2, -(HZ0 + 3.7), 0.07, 0.07, 3.4, 0.48]]), st); inst(grp.far, [-5.7, 5.7].flatMap(a => [0, 1, 2, 3].map(i => [cx + a, 1.1 + i * 0.4, -(HZ0 + 2.5 + i * 0.8), 0.06, 1, 0.06])), st); }); K.crowd("far", list, {}); inst(grp.far, rows, M("#9299a0"));
    // prostřední přístřešek časomíry
    Q.shed("gal", -1, 0, 8.6, { off: 2.3, d: 2.4, h: 2.6, wall: "#3c444b", roof: "#2a3036", tilt: 0 }); K.pic(grp.gal, 3.4, 0.95, 0, 2, -(HZ0 + 4.58), 0, K.text("HBC PARDUBICE", "#1f5cae", "#ffffff"), 512); Q.logo("gal", -2.9, 1.75, -(HZ0 + 4.56), 0, 1.35); inst(grp.gal, [[0, 0.5, -(HZ0 + 2.9), 5, 1, 0.5]], bl); Q.flagp("gal", [[-17, -(HZ0 + 5.9), ["#ffffff", "#d7262e", "#1d4fa8"]], [-13.4, -(HZ0 + 5.9), ["#1f5cae", "#1f5cae"]], [-7, -(HZ0 + 5.9), ["#ffffff", "#f3f4f6", "#d7262e"]], [7, -(HZ0 + 5.9), ["#f8fafc", "#f8fafc"]], [10.6, -(HZ0 + 5.9), ["#1f5cae", "#ffffff"]], [16.4, -(HZ0 + 5.9), ["#ffffff", "#d7262e", "#1d4fa8"]]], 7.6);
    // oranžovo-béžová budova, sídliště, auta
    K.house(K.g, -9, -33, 36, 8.6, 11, 0.03, { wall: "#cfae86", rows: 3, cols: 15, band: "#c9502f", roof: "#8e9499", ww: 0.62 }); inst(K.g, [[-9, 8.9, -33, 36.6, 0.5, 11.6, 0, 0.03]], M("#c9502f")); Q.cars(K.g, [[-20, -22.5, 0, "#c9ced2"], [-14.5, -22.6, 0, "#7d2330"], [-8, -22.4, 0, "#2c333a"], [-2.6, -22.6, 0, "#e9ecee"], [4, -22.5, 0, "#3f617f"], [11, -22.4, 0, "#9aa2a8"]]); Q.flat(34, -58, 24, 18, 12, -0.2, { wall: "#e3e1d8", balc: "#d98e5a" }); Q.flat(14, -64, 26, 15, 12, 0, { wall: "#dfe3e6", balc: "#b7c4cf" }); Q.flat(54, -34, 24, 17, 12, -0.8, { wall: "#e7c65f", balc: "#b5573f" }); Q.flat(-52, -40, 22, 17, 12, 0.6, { wall: "#e6dfcf" });
    // za brankou dvoupatrové modré buňky a plechový sklad, mantinel s dresy legend
    const cell = (x, y, z, d) => { inst(grp.right, [[x, y, z, 2.6, 2.6, d]], bl); inst(grp.right, [[x, y + 1.3, z, 2.75, 0.14, d + 0.15], [x, y - 1.28, z, 2.75, 0.14, d + 0.15]], M("#e8ebed")); K.pic(grp.right, 1.3, 1.1, x - 1.34, y + 0.2, z, -Math.PI / 2, (c, w, h) => { c.fillStyle = "#eef1f3"; c.fillRect(0, 0, w, h); c.fillStyle = "#4b5c6b"; c.fillRect(w * 0.08, h * 0.1, w * 0.4, h * 0.8); c.fillRect(w * 0.54, h * 0.1, w * 0.38, h * 0.8); }, 128); }; [[-7.6, 5], [-2.4, 5]].forEach(([z, d]) => { cell(26, 1.35, z, d); cell(26, 4.05, z, d); }); cell(26, 1.35, 4, 6); inst(grp.right, [[24, 1.2, 9.4, 0.12, 2.4, 5]], tin); K.pic(grp.right, 5.6, 1.5, 24.6, 1.4, 3.9, -Math.PI / 2, K.text("HBC PARDUBICE", "#1f3f8c", "#ffffff"), 1024); Q.logo("right", 24.55, 4.2, -5, -Math.PI / 2, 2.1);
    ["50", "57", "71", "30"].forEach((n, i) => K.pic(grp.right, 0.78, 1, HX0 + 0.16, 1.75, -3.4 - i * 1.15, -Math.PI / 2, (c, w, h) => { c.clearRect(0, 0, w, h); c.fillStyle = "#1f4fa8"; c.beginPath(); c.moveTo(0, 0); c.lineTo(w, 0); c.lineTo(w, h * 0.8); c.lineTo(w / 2, h); c.lineTo(0, h * 0.8); c.fill(); c.fillStyle = "#ffffff"; c.font = Math.round(h * 0.5) + "px " + FN; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(n, w / 2, h * 0.5); }, 160, 1));
    Q.ends("#59636d", "#aab2b8", 3.2, 0.2); Q.fence(grp.right, 30, 3.4, 22.4, 0, Math.PI / 2, "#2e6e62", "#8b949c", 0.36); Q.score("right", HX0 + 2.4, 6.4, -Math.PI / 2 - 0.22, 3, "#5b646c");
    // bližší strana: dřevěné lavice
    inst(grp.near, Array.from({ length: 4 }, (_, i) => [0, 0.5 + i * 0.36, HZ0 + 2.6 + i * 0.75, 27, 0.1, 0.62]), M("#6d4734")); inst(grp.near, [-13, -6.5, 0, 6.5, 13].map(x => [x, 0.75, HZ0 + 3.7, 0.1, 0.1, 3.4, -0.44]), st); const nb = []; for (let i = 0; i < 4; i++) for (let x = -13; x < 13; x += 0.62) if (r() < 0.55) nb.push([x, 0.5 + i * 0.36, -(HZ0 + 2.6 + i * 0.75)]); K.crowd("near", nb, { rot: Math.PI });
    K.poles([["gal", -19.6, -11.4], ["gal", 4.9, -(HZ0 + 6.2)], ["gal", 19.6, -11.4], ["near", -19.6, 12.6], ["near", 19.6, 12.6]], "#c3c9ce", 11);
    K.trees(K.g, 0, [[-14, -20, 0.62], [-6.6, -20.4, 0.68], [0.5, -20, 0.6], [7.6, -20.6, 0.75], [15, -20, 0.7], [21, -20.8, 0.8], ...K.scatter(16, 36, 50, -26, 30, 1, 1.5), ...K.scatter(11, -46, -26, -26, 26, 0.9, 1.4), ...K.scatter(8, 20, 46, -44, -30, 0.9, 1.3)], GRN); K.trees(grp.near, 0, K.scatter(16, -40, 40, 23, 33, 0.9, 1.4), GRN);
    return Q.done({});
}

/* ---------- Kert Park: sytě modrý povrch mezi paneláky, podzimní val, žlutomodré střídačky ---------- */
function buildKert() {
    const K = arenaKit(121), Q = kitMore(K), { grp, inst, L } = K, M = Q.M; K.sky({ top: "#3c7fc4", hor: "#dbe7ef", cov: 0.4, ca: 0.95, cd: "#7a8894", seed: 27, hills: [["#8d9c94", 9, 5, 3], ["#7a7a4a", 7, 3, 5]], rough: 3, grass: "#6d8b42", pave: "#a2a39f", apron: [44, 25] });
    const conc = M("#adaea9"), sc = s => Math.floor((s[0] + 40) / 2.16) % 3 ? "#1d3f9c" : "#ffd91a"; K.crowd("far", K.rows(4, 0.5, 0.42, -(HZ0 + 2.35), 0.82, 33, 8.25, conc), { seat: L("#ffffff"), seatCol: sc }); Q.folk("gal", [[-15.5, 15.5, 0.85, 1.9, 5.9, 0.4]]); inst(grp.gal, [[0, 0.95, -(HZ0 + 6.1), 33, 1.9, 1.3]], conc); Q.fence(grp.gal, 40, 4.6, 0, -(HZ0 + 7), 0, "#3f4a54", "#8b949c", 0.36); K.pic(grp.gal, 11, 1.1, 0, 4, -(HZ0 + 6.94), 0, K.text("HC KERT PARK PRAHA", "#1b2f7a", "#ffe21a")); Q.logo("gal", -8.6, 4.1, -(HZ0 + 6.9), 0, 2.3); Q.logo("gal", 8.6, 4.1, -(HZ0 + 6.9), 0, 2.3);
    // zatravněný val s podzimními stromy
    Q.hill(grp.gal, 0, 1.6, -(HZ0 + 13.5), 74, 12, 0.26, "#74873f"); K.trees(K.g, 0, [...K.scatter(22, -42, 42, -27, -22, 0.6, 1, 1.6), ...K.scatter(12, 30, 42, -20, 26, 0.7, 1.1), ...K.scatter(12, -44, -28, -22, 26, 0.8, 1.2)], AUT); K.trees(grp.near, 0, K.scatter(18, -40, 40, 22, 30, 0.8, 1.2), AUT);
    [[-38, -56, 26, 23, 0.25, "#e8e2d2", "#c9795a"], [-10, -62, 30, 34, 0.04, "#efeee8", "#d9b25a"], [21, -60, 24, 26, -0.1, "#dfe5ea", "#7fa0bb"], [48, -50, 24, 34, -0.45, "#ece3cf", "#b8644a"], [62, -20, 26, 23, -1.25, "#e6e9ea", "#8fb07f"], [64, 14, 28, 34, -1.57, "#f0eadb", "#6d96b8"], [58, 44, 24, 23, -2, "#e2e6e8", "#c98d4f"], [-62, -12, 28, 34, 1.4, "#e9ebec", "#cf9a52"], [-60, 24, 24, 23, 1.7, "#efe8d8", "#7fa0bb"]].forEach(([x, z, w, h, ry, wall, balc]) => Q.flat(x, z, w, h, 13, ry, { wall, balc, bal: 2 }));
    Q.ends("#2f3a45", "#8b949c", 4.2, 0.26); Q.fence(grp.right, 28, 4, 23, 0, Math.PI / 2, "#4a555f", "#8b949c", 0.36); inst(grp.right, [[29, 1.5, -7.5, 5, 3, 9], [29, 1.5, 4.5, 5, 3, 8]], M("#e9ecee")); inst(grp.right, [[29, 3.1, -7.5, 5.5, 0.18, 9.6], [29, 3.1, 4.5, 5.5, 0.18, 8.6]], M("#1b3f9c")); Q.logo("right", 26.45, 1.7, -7.5, -Math.PI / 2, 2); K.pic(grp.right, 6, 1, 26.46, 2, 4.5, -Math.PI / 2, K.text("OBČERSTVENÍ", "#ffd91a", "#1b2f7a"), 512); Q.score("right", HX0 + 2.4, 0.2, -Math.PI / 2, 3.1, "#1b3f9c", 5.6);
    [-6.6, 6.6].forEach((x, i) => Q.shed("near", 1, x, 12, { wall: "#1b3f9c", roof: "#ffd91a", post: "#e9ecee", text: i ? "HOSTÉ" : "KERT PARK", bg: "#1b2f7a", fg: "#ffe21a", tw: 4 })); Q.bench(-12, 12, 2.9, { seat: M("#ffd91a") }); K.poles([["gal", -19.8, -11.6], ["gal", 19.8, -11.6], ["near", -19.8, 12], ["near", 19.8, 12]], "#9aa3ab", 11);
    return Q.done({ fl: ["far", "far", "gal"] });
}

/* ---------- Hradec Králové: tmavý povrch, černočervená tribuna pirátů, Bílá věž a katedrála na obzoru ---------- */
function buildHradec() {
    const K = arenaKit(131), Q = kitMore(K), { grp, inst, L } = K, M = Q.M; K.sky({ top: "#3a78b8", hor: "#f0e6d8", cov: 0.5, ca: 0.85, cl: "#fff8f0", cd: "#a59c9c", seed: 31, hills: [["#93a29c", 7, 4, 2], ["#647e52", 6, 2, 4]], rough: 3, grass: "#5f8a42", pave: "#94938f", apron: [44, 26] });
    const blk = M("#23262b"), s = Q.stand({ n: 6, y0: 0.9, dy: 0.42, dz: 0.8, len: 33, gap: 11, conc: M("#8e8e8c"), seat: L("#ffffff"), seatCol: q => Math.abs(q[0]) < 5.4 ? "#1c1e22" : "#b81f2c", base: M("#b81f2c"), wall: blk, roof: L("#3a3e44", { map: K.tin("#5a5f66", "#33373c", 8, 30, 1) }), trim: M("#b81f2c"), steel: M("#b9bfc4"), edge: 0.42, out: 0.7 });
    K.pic(grp.gal, 15, 1.1, 0, s.front[0] + 0.5, s.front[1] + 0.1, 0, K.text("PIRÁTI HRADEC KRÁLOVÉ", "#17191d", "#f0f2f4", "#b81f2c"), 1536); Q.logo("gal", -10.5, s.H - 0.9, s.z1 + 0.12, 0, 1.8); Q.logo("gal", 10.5, s.H - 0.9, s.z1 + 0.12, 0, 1.8); Q.flagp("gal", [[-18, s.z1, ["#17191d", "#17191d"]], [18, s.z1, ["#17191d", "#17191d"]], [-19.2, s.z1, ["#b81f2c", "#ffffff"]], [19.2, s.z1, ["#b81f2c", "#ffffff"]]], 9);
    // silueta starého města
    const ol = new T.Group(); ol.position.set(6, 0, -62); K.g.add(ol); K.house(ol, 0, 0, 8, 30, 8, 0, { wall: "#ebe5d6", rows: 5, cols: 2, pitch: 6, hip: 1, roof: "#4f7a6c", ww: 0.22, wh: 0.4 }); inst(ol, [[0, 36.5, 0, 2.4, 4, 2.4]], M("#ebe5d6")); K.house(ol, 0, 0.01, 2.4, 39, 2.4, 0, { wall: "#ebe5d6", rows: 1, cols: 1, pitch: 5, hip: 1, roof: "#4f7a6c", ww: 0.1, wh: 0.02 }); [-18, -27].forEach(x => K.house(ol, x, 2, 5.5, 24, 5.5, 0, { wall: "#a9553c", rows: 5, cols: 1, pitch: 8, hip: 1, roof: "#5a4a44", ww: 0.22, wh: 0.5 })); K.house(ol, -22.5, -6, 14, 15, 18, 0, { wall: "#a9553c", rows: 1, cols: 4, pitch: 8, roof: "#6b4136", ww: 0.3, wh: 0.7 }); [[14, "#e8d3a0"], [25, "#d9b7a0"], [36, "#e6e0cf"], [-40, "#e2d6b0"], [-52, "#d5dfe0"]].forEach(([x, c], i) => K.house(ol, x, 8 + i, 10, 11, 9, 0, { wall: c, rows: 3, cols: 4, pitch: 5, roof: "#a04a34" }));
    Q.ends("#2f363d", "#b81f2c", 3.6, 0.24); K.house(grp.right, 31, -4, 22, 4.6, 8, -1.57, { wall: "#e4e2dc", rows: 1, cols: 8, roof: "#b81f2c", base: "#b81f2c", ww: 0.5, wh: 0.4 }); Q.logo("right", 26.9, 3, 1.6, -Math.PI / 2, 2.2); K.pic(grp.right, 7, 0.9, 26.9, 5.2, -6, -Math.PI / 2, K.text("HBC HRADEC KRÁLOVÉ", "#17191d", "#ffffff"), 1024); Q.fence(grp.right, 30, 3, 23.4, 0, Math.PI / 2, "#59636d", "#8b949c", 0.34); Q.score("right", HX0 + 2.5, 6.2, -Math.PI / 2 - 0.25, 3.2, "#23262b");
    [-6.6, 6.6].forEach((x, i) => Q.shed("near", 1, x, 12, { wall: i ? "#b81f2c" : "#23262b", roof: "#3a3e44", text: i ? "HOSTÉ" : "PIRÁTI", bg: "#17191d", fg: "#ffffff", tw: 3.4 })); Q.bench(-12, 12, 2.9, { seat: blk }); K.poles([["gal", -20.6, -11.2], ["gal", 20.6, -11.2], ["near", -19.8, 12], ["near", 19.8, 12]], "#2a2e33", 11);
    K.trees(K.g, 0, [...K.scatter(26, -50, 50, -36, -24, 0.8, 1.2), ...K.scatter(13, 38, 50, -26, 28, 1, 1.5), ...K.scatter(12, -46, -28, -24, 26, 0.9, 1.4)], ["#5f8d37", "#6f9c43", "#7fa84c", "#517b33"]); K.trees(grp.near, 0, K.scatter(18, -40, 40, 22, 32, 0.9, 1.4), GRN);
    return Q.done({});
}

/* ---------- Svítkov: tyrkysový povrch, dlouhá bílá budova s okrovou střechou, osamělý smrk, těžké mraky ---------- */
function buildSvitkov() {
    const K = arenaKit(141), Q = kitMore(K), { grp, inst, L } = K, M = Q.M; K.sky({ top: "#68788a", hor: "#dfe4e8", cov: 0.28, ca: 0.96, cl: "#eef1f4", cd: "#626e7c", seed: 14, hills: [["#8f9b9c", 6, 4, 2], ["#5f7050", 6, 2, 5]], rough: 4, grass: "#617f40", pave: "#8f9294", apron: [44, 25] });
    const tan = M("#b89a6a"), wh = M("#e6e7e4"), dk = M("#23282d"), star = s => Math.floor((s[0] + 40) / 1.62) % 2 ? "#1c1f24" : "#d5dade"; K.crowd("far", K.rows(3, 0.5, 0.4, -(HZ0 + 2.35), 0.85, 33, 8.25, M("#a5a7a8")), { seat: L("#ffffff"), seatCol: star }); inst(grp.gal, [[0, 1.4, -(HZ0 + 5), 34, 2.8, 0.14]], wh); inst(grp.gal, [[0, 2.85, -(HZ0 + 5), 34.2, 0.14, 0.3]], M("#8d4a44")); K.pic(grp.gal, 12, 1, 0, 2.15, -(HZ0 + 4.9), 0, K.text("HBC SVÍTKOV STARS", "#17191d", "#f2f4f6"), 1400); Q.logo("gal", -9, 2.1, -(HZ0 + 4.9), 0, 3.2); Q.logo("gal", 9, 2.1, -(HZ0 + 4.9), 0, 3.2);
    // areál šaten: mansardové střechy se štíty
    [[-14, 16], [6, 20], [25, 14]].forEach(([x, w], i) => { K.house(K.g, x, -31, w, 4.6, 10, 0, { wall: "#dfe0da", rows: 1, cols: Math.round(w / 2.4), pitch: 3.6, hip: i !== 1, roof: "#b89a6a", ww: 0.45, wh: 0.36 }); inst(K.g, [[x - w * 0.2, 6.6, -26.4, 2.4, 2, 2.2], [x + w * 0.2, 6.6, -26.4, 2.4, 2, 2.2]], tan); }); inst(K.g, [[-5, 10, -31, 0.9, 6, 0.9]], M("#8c5a48")); K.trees(K.g, 1, [[-19, -23.5, 1.35], [-21.5, -26, 1]], ["#22372a"]);
    Q.ends("#3c4650", "#9aa3ab", 3.4, 0.22); Q.screen(grp.right, 18, 1.5, HX0 + 0.22, BOARDH + 1, 0, Math.PI / 2, ["#9ba3a8", "#858d93"]); K.house(grp.right, 33, -3, 24, 5, 9, -1.57, { wall: "#e6e4dc", rows: 1, cols: 8, pitch: 3.4, hip: 1, roof: "#a48a60", ww: 0.4, wh: 0.4 }); Q.logo("right", 28.4, 3, -3, -Math.PI / 2, 3.4); Q.fence(grp.right, 28, 3, 24, 0, Math.PI / 2, "#59636d", "#8b949c", 0.36); Q.score("right", HX0 + 2.4, 6.3, -Math.PI / 2 - 0.22, 3.1, "#23282d"); Q.cars(grp.right, [[26, 12, 1.5, "#d8dcdf"], [28.6, 12.4, 1.5, "#37506b"]]);
    [-6.6, 6.6].forEach((x, i) => Q.shed("near", 1, x, 12, { wall: "#23282d", roof: "#c9ced2", text: i ? "HOSTÉ" : "STARS", bg: "#17191d", fg: "#ffffff", edge: "#c9ced2", tw: 3.2 })); Q.bench(-12, 12, 2.9, { seat: dk }); K.poles([["gal", -19.8, -11.6], ["gal", 19.8, -11.6], ["near", -19.8, 12], ["near", 19.8, 12]], "#767f87", 11);
    K.trees(K.g, 0, [...K.scatter(16, -52, 52, -46, -38, 0.9, 1.4), ...K.scatter(10, 42, 52, -24, 28, 0.9, 1.3), ...K.scatter(11, -46, -28, -22, 26, 0.8, 1.3)], ["#5d7040", "#6d7d46", "#7c7a4a", "#54693a"]); K.trees(grp.near, 0, K.scatter(16, -40, 40, 22, 32, 0.8, 1.3), ["#5d7040", "#6d7d46", "#54693a"]);
    return Q.done({});
}

/* ---------- Kelti: modré plachty, tenisový a červený kurt, zelenobílá budova s mansardou, auta a garáže ---------- */
function buildKelti() {
    const K = arenaKit(151), Q = kitMore(K), { grp, inst, L, r } = K, M = Q.M; K.sky({ top: "#8c9aa6", hor: "#e4e8e8", cov: 0.35, ca: 0.85, cd: "#8c959c", seed: 23, hills: [["#6c7752", 14, 9, 3], ["#5a5f38", 9, 6, 5]], rough: 5, grass: "#5f7f3a", pave: "#96968f", apron: [44, 24] });
    const tarp = L("#2c4fa8"), top = M("#3f72b8"), st = M("#8b949c");
    // střídačky s modrými plachtami, mezi nimi a před nimi lidi
    [-9.6, 9.6].forEach(cx => { inst(grp.gal, [[cx, 1.15, -(HZ0 + 4.5), 11.6, 2.3, 0.06], ...[-5.8, -1.93, 1.93, 5.8].map(a => [cx + a, 1.15, -(HZ0 + 3.7), 0.06, 2.3, 1.6])], tarp); inst(grp.gal, [[cx, 2.42, -(HZ0 + 3.6), 11.9, 0.07, 2.1, 0.12]], top); inst(grp.gal, [[cx, 2.2, -(HZ0 + 2.6), 11.8, 0.3, 0.05]], tarp); inst(grp.gal, [-1, 1].map(i => [cx + i * 3.86, 1.35, -(HZ0 + 4.42), 1.6, 1.1, 0.04]), M("#b9bec2")); });
    const sl = []; [-9.6, 9.6].forEach(cx => { for (let x = cx - 5.4; x < cx + 5.5; x += 0.6) if (r() < 0.85) sl.push([x, 0.2, -(HZ0 + 3.9)]); }); K.crowd("far", sl, { seat: M("#e6e9ec") }); Q.folk("gal", [[-18, 18, 0.8, 0, 2, 0.5], [-3, 3, 0.8, 0, 3.2, 0.8], [-19, -15.8, 0.7, 0, 3.4, 1], [15.8, 19, 0.7, 0, 3.4, 1]]);
    inst(grp.gal, [-20, -17.4, 0].map(x => [x, 0.5, -(HZ0 + 4.9), 2.2, 0.1, 0.45]), M("#eef1f3"));
    // kurty
    Q.slab(K.g, -15, -20.6, 25, 11, "#1f3f9a", 0.02); Q.slab(K.g, 15, -20.4, 27, 10.5, "#b03a34", 0.02); inst(K.g, [[-15, 0.04, -16.4, 19, 0.02, 0.1], [-15, 0.04, -24.8, 19, 0.02, 0.1], [-24.5, 0.04, -20.6, 0.1, 0.02, 8.4], [-5.5, 0.04, -20.6, 0.1, 0.02, 8.4], [-15, 0.04, -20.6, 0.1, 0.02, 8.4], [15, 0.05, -16, 22, 0.02, 0.1], [15, 0.05, -20.4, 0.1, 0.02, 9], [15, 0.05, -24.8, 22, 0.02, 0.1]], M("#e8eef2")); K.net(K.g, 8.6, 1, -15, 0.5, -20.6, Math.PI / 2, "#20262c", 0.5); [[5, 0], [25.5, Math.PI]].forEach(([x]) => { inst(K.g, [[x, 1.8, -20.4, 0.14, 3.6, 0.14], [x, 3.4, -19.4, 0.12, 0.12, 2]], M("#2f7fc4")); inst(K.g, [[x, 3.4, -18.4, 1.4, 1, 0.06]], M("#eef1f3")); });
    Q.fence(K.g, 30, 3.2, -17, -26.6, 0, "#59636d", "#8b949c", 0.36); Q.fence(K.g, 28, 3.2, 15, -26, 0, "#59636d", "#8b949c", 0.36); inst(K.g, [[-17, 0.6, -27, 32, 1.2, 0.3]], M("#8d9088")); inst(K.g, [[-3, 1.3, -24.4, 5, 2.6, 2.4]], M("#d9dcd8"));
    // budova: bílá se zelenými poli, břidlicová mansarda se střešními okny
    const fc = (to, w, x, z, ry) => K.pic(to, w, 8.6, x, 4.3, z, ry, (c, W, H) => { const u = H / 8.6, n = Math.round(w / 3); c.fillStyle = "#4c4f54"; c.fillRect(0, 0, W, 3 * u); for (let i = 0; i < 260; i++) { c.fillStyle = r() < 0.5 ? "rgba(255,255,255,.05)" : "rgba(0,0,0,.1)"; c.fillRect(r() * W, Math.floor(r() * 10) * 0.3 * u, 0.5 * u, 0.28 * u); } c.fillStyle = "#e6eee2"; c.fillRect(0, 3 * u, W, 6 * u); for (let i = 0; i < n * 2; i++) for (let j = 0; j < 4; j++) if (r() < 0.36) { c.fillStyle = "#a9cfa4"; c.fillRect(i * W / n / 2, (3 + j * 1.4) * u, W / n / 2, 1.4 * u); } for (let i = 0; i < n; i++) { const a = (i + 0.5) * W / n; c.fillStyle = "#c9d6de"; c.fillRect(a - 0.5 * u, 1.1 * u, 1 * u, 1.1 * u); c.fillStyle = "#7d93a3"; c.fillRect(a - 0.4 * u, 1.2 * u, 0.8 * u, 0.9 * u); [3.6, 6.3].forEach(y => { c.fillStyle = "#f7f9f8"; c.fillRect(a - 0.95 * u, (y - 0.08) * u, 1.9 * u, 1.46 * u); c.fillStyle = "#34404a"; c.fillRect(a - 0.87 * u, y * u, 0.8 * u, 1.3 * u); c.fillRect(a + 0.07 * u, y * u, 0.8 * u, 1.3 * u); }); } c.fillStyle = "#3c3f44"; c.fillRect(0, 2.9 * u, W, 0.14 * u); }, 1536);
    inst(K.g, [[20, 4.2, -35.2, 30, 8.4, 9.8]], M("#54575c")); fc(K.g, 30, 20, -30.2, 0); K.pic(K.g, 5, 1.7, 17, 5.4, -30.1, 0, (c, w, h) => { c.strokeStyle = "#23282d"; c.lineWidth = h * 0.05; c.beginPath(); c.moveTo(w * 0.04, h * 0.92); c.lineTo(w * 0.2, h * 0.08); c.lineTo(w * 0.36, h * 0.92); c.closePath(); c.stroke(); c.fillStyle = "#23282d"; c.font = Math.round(h * 0.46) + "px " + FN; c.textBaseline = "middle"; c.fillText("PRIZMA", w * 0.3, h * 0.66); }, 512, 1);
    // pravý konec: parkoviště, pytle, kontejner, garáže, vysoké sítě na šikmých sloupcích
    Q.ends("#7d8890", "#9aa3ab", 4.4, 0.34, { lean: 0.9, rope: "#c3403c" }); Q.slab(grp.right, 30, -3, 18, 26, "#5b5d60", 0.02); Q.cars(grp.right, [[24.8, -14.5, 1.57, "#b9bfc4"], [27.8, -14.2, 1.57, "#d5d9dc"], [30.8, -14.6, 1.57, "#e6e8ea"], [33.8, -14.2, 1.57, "#3a4148"], [33, -6.8, 0.1, "#2f4a66"], [33.4, -4, 0.1, "#4a5158"], [32.8, -1.2, 0.1, "#c9ced2"]]); inst(grp.right, [0, 1.5, 3].flatMap(i => [0, 1].map(j => [22.6, 0.4 + j * 0.62, -8.4 + i, 1.2, 0.56, 1.25])), M("#b4b3aa")); inst(grp.right, [[26, 1.35, 3.4, 2.7, 2.7, 7]], M("#dcdad0")); K.house(grp.right, 40, -5, 18, 3.4, 6, -1.57, { wall: "#b0654f", rows: 1, cols: 5, roof: "#7f8f97", ww: 0.6, wh: 0.7, pitch: 1.2 }); inst(grp.right, [[22.6, 0.7, 0.6, 1.1, 1.4, 1.2]], M("#2c5aa8")); inst(grp.right, [[22.6, 1.45, 0.6, 1.2, 0.14, 1.3]], M("#d8c52c")); K.pic(grp.right, 5, 1.2, HX0 + 0.5, 2, 5.6, -Math.PI / 2, K.text("DISCIPLÍNA", "#1f2a2e", "#f3f5f6"), 512); Q.score("right", HX0 + 2.7, 6.8, -Math.PI / 2 - 0.2, 3, "#5b646c", 5.6);
    // bližší strana: velké modré plachty a diváci u zábradlí
    [-11, -3.6, 3.8].forEach(x => { inst(grp.near, [[x, 2.35, HZ0 + 3, 7, 0.08, 2.7, -0.16]], M("#4f86c6")); inst(grp.near, [[x, 1.1, HZ0 + 4.2, 7, 2.2, 0.06], [x - 3.5, 1.1, HZ0 + 3, 0.06, 2.2, 2.4], [x + 3.5, 1.1, HZ0 + 3, 0.06, 2.2, 2.4]], tarp); }); Q.bench(-14, 7, 3); K.poles([["gal", -13.5, -(HZ0 + 5.4)], ["gal", 13.5, -(HZ0 + 5.4)], ["near", -19.8, 12], ["near", 19.8, 12]], "#c9ced2", 11);
    Q.hill(K.g, -16, 1.4, -34, 60, 14, 0.24, "#4f6a30"); K.trees(K.g, 0, [...K.scatter(24, -50, 4, -34, -28.5, 0.9, 1.4, 0.8), ...K.scatter(26, -54, 54, -50, -41, 1.3, 1.9, 1.5), ...K.scatter(12, 44, 56, -22, 28, 1, 1.6), ...K.scatter(12, -46, -28, -18, 26, 0.9, 1.4)], ["#4f7a2e", "#5f8d37", "#456c2b", "#b9702a", "#86993c", "#5b7d33"]); Q.flat(8, -70, 24, 27, 12, 0, { wall: "#d9a05c", balc: "#f1ede2", bal: 2 }); K.trees(grp.near, 0, K.scatter(18, -40, 40, 22, 32, 0.9, 1.4), AUT);
    return Q.done({ fl: ["gal", "far"] });
}

/* ---------- Ústí: travnatý svah s terasami, dřevěná tribuna, topoly u plotu, kopce středohoří ---------- */
function buildUsti() {
    const K = arenaKit(161), Q = kitMore(K), { grp, inst, L, r } = K, M = Q.M; K.sky({ top: "#3f88cf", hor: "#dceaf2", cov: 0.52, ca: 0.85, seed: 37, hills: [["#8aa3ac", 26, 8, 2], ["#6a8a6a", 20, 4, 3], ["#587a44", 8, 2, 5]], rough: 3, grass: "#6b9a3f", pave: "#a3a29b", apron: [44, 25] });
    const wood = M("#a3744a"), st = M("#8b949c"), green = M("#2f7d46"), list = []; for (let i = 0; i < 5; i++) { const y = 0.55 + i * 0.5, z = -(HZ0 + 2.5 + i * 1.02); inst(grp.far, [[0, y / 2, z, 34, y, 1.02]], i % 2 ? M("#6d9a40") : M("#78a548")); inst(grp.far, [-11.4, 0, 11.4].map(x => [x, y + 0.3, z, 10, 0.08, 0.4]), wood); for (let x = -16.4; x < 16.5; x += 0.56) if (Math.abs(Math.abs(x) - 5.7) > 0.7) list.push([x, y, z]); } K.crowd("far", list, {});
    Q.hill(grp.gal, 0, 4.3, -(HZ0 + 13.8), 70, 14, 0.24, "#6d9a40"); Q.folk("gal", [[-16, 16, 0.75, 2.75, 7.5, 0.7]]); inst(grp.gal, [[0, 1.35, -(HZ0 + 7.7), 35, 2.7, 1.9]], M("#648f3a")); K.pic(grp.far, 8, 0.95, 0, 1.75, -(HZ0 + 2.02), 0, (c, w, h) => { c.fillStyle = "#e9ecee"; c.fillRect(0, 0, w, h); c.fillStyle = "#1d2a4d"; c.font = Math.round(h * 0.6) + "px " + FN; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("ELBA ÚSTÍ NAD LABEM", w / 2, h * 0.54); }, 1024); inst(grp.far, [[0, 0.65, -(HZ0 + 2.08), 8, 1.3, 0.06]], st);
    inst(grp.gal, [[-12, 4.1, -(HZ0 + 9.6), 6, 2.6, 2.6], [12, 4.1, -(HZ0 + 9.6), 6, 2.6, 2.6]], green); Q.logo("gal", -12, 4.2, -(HZ0 + 8.26), 0, 2.2); Q.logo("gal", 12, 4.2, -(HZ0 + 8.26), 0, 2.2); inst(grp.gal, [[0, 5.6, -(HZ0 + 9.4), 14, 0.12, 3.2, 0.1]], L("#ffffff", { map: K.tin("#d6dadd", "#a9b0b5", 8, 12, 1) })); inst(grp.gal, [-6.8, -2.3, 2.3, 6.8].map(x => [x, 4.1, -(HZ0 + 8.2), 0.12, 3, 0.12]), wood); K.pic(grp.gal, 8, 0.8, 0, 5.15, -(HZ0 + 7.85), 0, K.text("HOKEJBAL ELBA DDM", "#1d2a6b", "#ff8a3c"), 1024);
    Q.ends("#2b333b", "#8b949c", 4.8, 0.32); K.house(grp.right, 33, -4, 20, 5.4, 9, -1.57, { wall: "#e9c9a0", rows: 2, cols: 7, pitch: 3.4, roof: "#a5452f" }); Q.logo("right", 28.4, 3, -4, -Math.PI / 2, 2.6); Q.fence(grp.right, 30, 3.4, 23.6, 0, Math.PI / 2, "#3f7a5a", "#8b949c", 0.4); Q.score("right", HX0 + 2.4, 6.4, -Math.PI / 2 - 0.22, 3.1, "#2b3f8c"); inst(grp.right, [[25.6, 1.3, 9, 2.6, 2.6, 6]], M("#f26a21"));
    [-6.6, 6.6].forEach((x, i) => Q.shed("near", 1, x, 12, { wall: i ? "#f26a21" : "#2b3f8c", roof: "#dfe4e7", text: i ? "HOSTÉ" : "ELBA", bg: "#1d2a6b", fg: "#ff8a3c", tw: 3 })); Q.bench(-12, 12, 2.9, { seat: M("#f26a21") }); K.poles([["gal", -20, -11.6], ["gal", 20, -11.6], ["near", -19.8, 12], ["near", 19.8, 12]], "#9aa3ab", 12);
    Q.flat(-44, -54, 24, 20, 12, 0.4, { wall: "#ece6d6", balc: "#8fb0cc" }); Q.flat(46, -56, 26, 23, 12, -0.4, { wall: "#e4e8ea", balc: "#d98e5a" }); K.trees(K.g, 0, [...K.scatter(20, -44, 44, -37, -29, 0.8, 1.3, 3.4), ...K.scatter(12, 42, 54, -26, 28, 0.9, 1.5), ...K.scatter(10, -46, -28, -18, 26, 0.9, 1.4)], ["#6b9a42", "#7fae4e", "#5f8d37", "#8ab859"]); K.trees(grp.near, 0, K.scatter(16, -40, 40, 22, 32, 0.9, 1.4), GRN);
    return Q.done({ fl: ["far", "far", "gal"] });
}

/* ---------- Mladá Boleslav: šedý povrch, zelené plachty kolem celého hřiště, holé stromy, zelený kontejner ---------- */
function buildBoleslav() {
    const K = arenaKit(171), Q = kitMore(K), { grp, inst, L, r } = K, M = Q.M; K.sky({ top: "#4a8acb", hor: "#e8ecea", cov: 0.56, ca: 0.7, seed: 43, hills: [["#a7a794", 8, 4, 2], ["#84805c", 7, 2, 5]], rough: 4, grass: "#8a8a50", pave: "#a09e96", apron: [44, 25] });
    const scr = ["#2f7a56", "#276a4a"], wood = M("#96683f"), org = M("#ee8122"); K.crowd("far", K.rows(3, 0.45, 0.4, -(HZ0 + 2.35), 0.85, 33, 8.25, M("#a09f9a")), { seat: L("#ffffff"), seatCol: s => Math.floor((s[0] + 40) / 4) % 2 ? "#23262b" : "#ee8122" }); Q.screen(grp.gal, 42, 3.1, 0, 2.2, -(HZ0 + 5.3), 0, scr); Q.fence(grp.gal, 42, 5.2, 0, -(HZ0 + 5.35), 0, "#39424c", "#8b949c", 0.3); Q.logo("gal", 0, 2.6, -(HZ0 + 5.2), 0, 2.4); K.pic(grp.gal, 8, 1, -7.6, 2.6, -(HZ0 + 5.2), 0, K.text("HBC TYGŘI", "#17191d", "#ff9a3c"), 768); K.pic(grp.gal, 8, 1, 7.6, 2.6, -(HZ0 + 5.2), 0, K.text("MLADÁ BOLESLAV", "#17191d", "#ffffff"), 768);
    Q.folk("gal", [[-17, -12.6, 0.7, 1.3, 4.7, 0.2], [12.6, 17, 0.7, 1.3, 4.7, 0.2]]); inst(grp.gal, [[-15, 0.65, -(HZ0 + 4.8), 5, 1.3, 0.7], [15, 0.65, -(HZ0 + 4.8), 5, 1.3, 0.7]], M("#8d8c86"));
    // hospůdka a zelený kontejner za plotem
    K.house(K.g, -17, -22, 11, 3.4, 6, 0.05, { wall: "#c79a5e", rows: 1, cols: 5, pitch: 2, roof: "#6d4a35", ww: 0.5, wh: 0.4 }); inst(K.g, [[14, 1.5, -19.5, 8, 3, 2.8]], L("#ffffff", { map: K.tin("#3f9a52", "#2c7a3e", 10, 3, 1) })); K.house(K.g, 44, -38, 14, 7, 10, -0.5, { wall: "#e7d3a6", rows: 2, cols: 4, pitch: 4.5, roof: "#9b4a38" }); Q.flat(-40, -54, 26, 20, 12, 0.3, { wall: "#e3ded0", balc: "#c98d4f" }); Q.flat(6, -62, 30, 23, 12, 0, { wall: "#dfe3e4", balc: "#d9b25a" });
    Q.ends("#2b333b", "#8b949c", 4.2, 0.26); Q.screen(grp.right, 17, 2.2, HX0 + 0.3, BOARDH + 1.4, 0, Math.PI / 2, scr); Q.screen(grp.left, 17, 2.2, -HX0 - 0.3, BOARDH + 1.4, 0, Math.PI / 2, scr); K.house(grp.right, 31, -7, 12, 4, 7, -1.57, { wall: "#b98a55", rows: 1, cols: 5, pitch: 2.6, roof: "#5d4436", ww: 0.5, wh: 0.4 }); K.house(grp.right, 34, 8, 13, 7, 9, -1.57, { wall: "#ecd9b4", rows: 2, cols: 4, pitch: 4, roof: "#a5452f" }); Q.score("right", HX0 + 2.6, 5.8, -Math.PI / 2 - 0.22, 3.1, "#23262b"); Q.logo("right", HX0 + 0.45, 2.6, -5, -Math.PI / 2, 2);
    [-6.6, 6.6].forEach((x, i) => Q.shed("near", 1, x, 12, { wm: wood, roof: "#3a3f45", text: i ? "HOSTÉ" : "TYGŘI", bg: "#17191d", fg: "#ff9a3c", tw: 3.2 })); Q.bench(-12, 12, 2.9, { seat: org }); K.poles([["gal", -19.8, -11.8], ["gal", 19.8, -11.8], ["near", -19.8, 12], ["near", 19.8, 12]], "#9aa3ab", 10);
    Q.bare(K.g, [...K.scatter(14, -44, 44, -26, -20, 1, 1.4), ...K.scatter(7, 36, 41, -22, 24, 1, 1.4)]); K.trees(K.g, 0, [...K.scatter(26, -50, 50, -36, -29, 0.7, 1.2), ...K.scatter(16, 40, 52, -28, 28, 0.9, 1.5), ...K.scatter(12, -46, -28, -22, 26, 0.9, 1.4)], [...BARE, "#a58a52"]); K.trees(grp.near, 0, K.scatter(18, -40, 40, 22, 32, 0.8, 1.3), BARE);
    return Q.done({});
}

/* ---------- Blatná: bledý povrch, zelený stan, dřevěné přístřešky, vesnice, louka a rybník ---------- */
function buildBlatna() {
    const K = arenaKit(181), Q = kitMore(K), { grp, inst, L, r } = K, M = Q.M; K.sky({ top: "#4c90d6", hor: "#dfecf3", cov: 0.5, ca: 0.9, seed: 47, hills: [["#8fa9a0", 9, 5, 2], ["#5c7f4a", 8, 3, 4]], rough: 4, grass: "#6fa043", pave: "#aca699", apron: [43, 24] });
    const wood = L("#a8713f"), dw = M("#6f4a2c"), gr = M("#16794a"), wh = M("#eef1f0"); K.crowd("far", K.rows(3, 0.45, 0.4, -(HZ0 + 2.35), 0.85, 20, 10, wood), {}); inst(grp.gal, [[0, 1.75, -(HZ0 + 5.1), 20.6, 3.5, 0.14], [-10.2, 1.7, -(HZ0 + 3.6), 0.12, 3.4, 3], [10.2, 1.7, -(HZ0 + 3.6), 0.12, 3.4, 3]], wood); inst(grp.gal, [[0, 3.75, -(HZ0 + 3.5), 21.6, 0.14, 4.4, 0.1]], M("#2f5a43")); inst(grp.gal, [-10, -5, 5, 10].map(x => [x, 1.9, -(HZ0 + 1.9), 0.16, 3.8, 0.16]), dw); K.pic(grp.gal, 10, 0.85, 0, 4.35, -(HZ0 + 1.5), 0, K.text("TJ BLATNÁ DATELS", "#0f6b3c", "#ffffff", "#ffffff"), 1200); Q.logo("gal", 0, 2.6, -(HZ0 + 5), 0, 1.5);
    // zelené stany s občerstvením, lidi u stolů
    [-15, 15].forEach(x => { const c = new T.Mesh(new T.ConeGeometry(3.1, 1.5, 4), gr); c.rotation.y = Math.PI / 4; c.position.set(x, 3.2, -(HZ0 + 4.5)); grp.gal.add(c); inst(grp.gal, [[-2, -2], [2, -2], [-2, 2], [2, 2]].map(([a, b]) => [x + a, 1.25, -(HZ0 + 4.5) + b, 0.09, 2.5, 0.09]), wh); inst(grp.gal, [[x, 2.35, -(HZ0 + 2.48), 4.2, 0.36, 0.04]], wh); inst(grp.gal, [[x, 0.95, -(HZ0 + 4.6), 2.6, 0.09, 0.9]], wood); }); Q.folk("gal", [[-18, -11.2, 0.62, 0, 2, 0.6], [11.2, 18, 0.62, 0, 2, 0.6], [-17.5, -12, 0.9, 0, 5.4, 0.6], [12, 17.5, 0.9, 0, 5.4, 0.6]]);
    // dřevěný plot, domky, kostel, rybník
    inst(grp.gal, [[0, 0.75, -(HZ0 + 7.4), 46, 0.12, 0.08], [0, 1.2, -(HZ0 + 7.4), 46, 0.12, 0.08], ...Array.from({ length: 20 }, (_, i) => [-23 + i * 2.42, 0.7, -(HZ0 + 7.4), 0.14, 1.5, 0.12])], wood); Q.slab(K.g, 8, -27, 46, 12, "#6f9fbe", 0); [[-32, -38, "#f0e4c4", "#a5452f", 0.3], [-18, -42, "#e4e8e4", "#8e4032", 0.1], [-4, -44, "#f2d9a8", "#a5452f", 0], [24, -42, "#eef0ec", "#9b4a38", -0.2], [38, -36, "#e9d3b0", "#8e4032", -0.4]].forEach(([x, z, wall, roof, ry]) => K.house(K.g, x, z, 11, 5, 9, ry, { wall, roof, rows: 2, cols: 4, pitch: 4.5, chim: [2] })); K.house(K.g, 11, -50, 5, 15, 5, 0, { wall: "#f3efe2", rows: 3, cols: 1, pitch: 7, hip: 1, roof: "#7a3b30", ww: 0.3 }); K.house(K.g, 11, -57, 10, 9, 14, 0, { wall: "#f3efe2", rows: 1, cols: 3, pitch: 6, roof: "#a5452f", ww: 0.3, wh: 0.6 });
    Q.ends("#59636d", "#8b949c", 3.4, 0.28); K.house(grp.right, 30, -7, 11, 4, 7, -1.57, { wall: "#c99a62", rows: 1, cols: 4, pitch: 2.6, roof: "#2f5a43", ww: 0.5, wh: 0.42 }); Q.logo("right", 26.4, 2.4, -7, -Math.PI / 2, 2); K.house(grp.right, 42, 8, 11, 5, 9, -1.4, { wall: "#f0e4c4", rows: 2, cols: 4, pitch: 4.5, roof: "#a5452f" }); Q.fence(grp.right, 22, 1.4, 24, 3, Math.PI / 2, "#8a6a42", "#a8713f", 0.7); Q.score("right", HX0 + 2.4, 5.6, -Math.PI / 2 - 0.22, 3, "#6f4a2c");
    [-6.6, 6.6].forEach((x, i) => Q.shed("near", 1, x, 12, { wm: wood, roof: "#2f5a43", post: "#6f4a2c", text: i ? "HOSTÉ" : "DATELS", bg: "#0f6b3c", fg: "#ffffff", tw: 3.4 })); Q.bench(-12, 12, 2.9, { seat: dw }); K.poles([["gal", -19.8, -11.6], ["gal", 19.8, -11.6], ["near", -19.8, 12], ["near", 19.8, 12]], "#b59a78", 10);
    K.trees(K.g, 0, [...K.scatter(22, -54, 54, -40, -33, 0.7, 1.2), ...K.scatter(13, 36, 52, -26, 30, 0.9, 1.5), ...K.scatter(12, -46, -28, -24, 26, 0.9, 1.4)], ["#6f9c43", "#7fae4e", "#5d8a3a", "#8ab859"]); K.trees(K.g, 1, K.scatter(8, -50, 50, -56, -46, 1, 1.6), PIN); K.trees(grp.near, 0, K.scatter(16, -40, 40, 22, 32, 0.9, 1.4), GRN);
    return Q.done({ fl: ["far", "gal"] });
}

/* ---------- Třinec: zrnitý asfalt, hustý les nad zelenou plachtou, starý růžový dům, komíny hutí a Beskydy ---------- */
function buildTrinec() {
    const K = arenaKit(191), Q = kitMore(K), { grp, inst, L, r } = K, M = Q.M; K.sky({ top: "#5c93c8", hor: "#e6ecec", cov: 0.45, ca: 0.9, seed: 53, hills: [["#8299a5", 26, 12, 2], ["#5f7f66", 18, 6, 3], ["#476a3c", 8, 3, 5]], rough: 4, grass: "#5a8a38", pave: "#8a8b8b", apron: [44, 25] });
    const scr = ["#2b8a72", "#22735f"], blk = M("#22262b"), st = M("#8b949c"); K.crowd("far", K.rows(3, 0.45, 0.4, -(HZ0 + 2.35), 0.85, 33, 11, M("#8e908f")), { seat: L("#ffffff"), seatCol: s => Math.floor((s[0] + 40) / 3.3) % 2 ? "#e9ecee" : "#0f6b4c" }); Q.screen(grp.gal, 44, 2.4, 0, 3.7, -(HZ0 + 5.4), 0, scr); Q.fence(grp.gal, 44, 5.2, 0, -(HZ0 + 5.45), 0, "#39424c", "#7c868e", 0.34); Q.shed("gal", -1, 0, 9, { off: 5, d: 1.6, h: 2.5, wall: "#22262b", roof: "#0f6b4c" }); K.pic(grp.gal, 10, 1.1, 0, 3.7, -(HZ0 + 5.3), 0, K.text("HBC TŘINEC", "#0f6b4c", "#ffffff", "#ffffff"), 1024); Q.logo("gal", -8, 3.8, -(HZ0 + 5.3), 0, 2.2); Q.logo("gal", 8, 3.8, -(HZ0 + 5.3), 0, 2.2);
    Q.cars(K.g, [[-19, -18, 0, "#2f3f5a"], [-12.5, -18.2, 0, "#c9ced2"], [13, -18, 0, "#8a2f2f"], [19.6, -18.2, 0, "#e6e8ea"], [26, -18, 0, "#3a4148"]]);
    // hutě na obzoru: komíny s pruhy a haly
    const hut = new T.Group(); hut.position.set(62, 0, -44); hut.rotation.y = -0.7; K.g.add(hut); inst(hut, [[0, 6, 0, 34, 12, 12], [22, 9, 2, 12, 18, 12]], L("#ffffff", { map: K.tin("#8c7d74", "#6f625b", 12, 6, 1) })); [[-12, 38], [-4, 46], [5, 34], [14, 42]].forEach(([x, h]) => { const c = new T.Mesh(new T.CylinderGeometry(1, 1.5, h, 12), M("#b9aea6")); c.position.set(x, h / 2, -6); hut.add(c); [0.9, 0.78].forEach(k => { const q = new T.Mesh(new T.CylinderGeometry(1.14, 1.18, h * 0.05, 12), M("#b03a34")); q.position.set(x, h * k, -6); hut.add(q); }); });
    Q.ends("#2b333b", "#7c868e", 3.8, 0.26); Q.screen(grp.right, 17, 1.7, HX0 + 0.3, BOARDH + 1.1, 0, Math.PI / 2, scr); K.house(grp.right, 33, -3, 24, 9.5, 10, -1.57, { wall: "#e3b7a0", rows: 3, cols: 8, pitch: 4.6, hip: 1, roof: "#7d4a3c", base: "#8a5347", ww: 0.36, chim: [-6, 5] }); inst(grp.right, [0.02, 3.2, 6.3, 9.3].map(y => [27.9, y + 0.12, -3, 0.22, 0.26, 24.2]), M("#9a5a4a")); inst(grp.right, [-15, -9, -3, 3, 9].map(z => [27.9, 4.7, z, 0.2, 9.4, 0.5]), M("#9a5a4a")); Q.score("right", HX0 + 2.5, 6.2, -Math.PI / 2 - 0.24, 3.1, "#22262b"); Q.logo("right", HX0 + 0.45, 2.5, -5, -Math.PI / 2, 1.9);
    [-6.6, 6.6].forEach((x, i) => Q.shed("near", 1, x, 12, { wall: "#22262b", roof: "#33383e", text: i ? "HOSTÉ" : "TŘINEC", bg: "#0f6b4c", fg: "#ffffff", tw: 3.2 })); Q.bench(-12, 12, 2.9, { seat: blk }); K.poles([["gal", -19.8, -11.8], ["gal", 19.8, -11.8], ["near", -19.8, 12], ["near", 19.8, 12]], "#9aa3ab", 11); inst(grp.gal, [[-19.5, 1.2, -(HZ0 + 4.8), 3, 2.4, 0.1]], st);
    K.trees(K.g, 0, [...K.scatter(28, -50, 44, -25, -21, 1, 1.5), ...K.scatter(24, -54, 46, -36, -28, 1.4, 1.9, 1), ...K.scatter(12, 42, 52, -18, 30, 1, 1.5), ...K.scatter(13, -48, -28, -22, 26, 1, 1.5)], ["#3f7030", "#4d8238", "#376428", "#5b8f3f", "#467a33"]); K.trees(grp.near, 0, K.scatter(20, -40, 40, 22, 32, 1, 1.5), ["#3f7030", "#4d8238", "#467a33"]);
    return Q.done({});
}

/* ---------- Hodonín: tmavý asfalt, travnatý břeh s modrým zábradlím, vysoké sloupy, staré stromy ---------- */
function buildHodonin() {
    const K = arenaKit(201), Q = kitMore(K), { grp, inst, L, r } = K, M = Q.M; K.sky({ top: "#8fa0ae", hor: "#eceeea", cov: 0.3, ca: 0.8, cl: "#f2f3f1", cd: "#a0a9ae", seed: 59, hills: [["#8a9c7c", 5, 4, 2], ["#4f6b3c", 6, 3, 5]], rough: 4, grass: "#587f38", pave: "#85877f", apron: [42, 23] });
    const bl = M("#2a5f9c"), st = M("#7c868e"), list = []; inst(grp.far, [[0, 0.3, -(HZ0 + 2.6), 44, 0.6, 1.4], [0, 0.65, -(HZ0 + 3.9), 44, 1.3, 1.4], [0, 1, -(HZ0 + 5.2), 44, 2, 1.4]], M("#5f8a3c")); [[0.6, 2.6], [1.3, 3.9], [2, 5.2]].forEach(([y, o]) => { for (let x = -16.5; x < 16.6; x += 0.72) if (r() < 0.88) list.push([x + (r() - 0.5) * 0.3, y, -(HZ0 + o + (r() - 0.5) * 0.4)]); }); K.crowd("far", list, { up: 1 });
    const ra = []; for (let x = -21; x <= 21; x += 1.75) ra.push([x, 0.95, -(HZ0 + 1.9), 0.07, 1, 0.07], [x, 2.45, -(HZ0 + 6), 0.07, 1, 0.07]); [0.9, 1.15, 1.42].forEach(y => ra.push([0, y, -(HZ0 + 1.9), 42, 0.06, 0.06], [0, y + 1.5, -(HZ0 + 6), 42, 0.06, 0.06])); inst(grp.gal, ra, bl);
    // klubovna, modrobílá tabule a červená terasa pod lampami
    K.house(K.g, -13, -27, 20, 3.6, 8, 0, { wall: "#dfe2e0", rows: 1, cols: 8, pitch: 1.8, roof: "#8b3a34", ww: 0.5, wh: 0.4 }); K.house(K.g, 18, -29, 14, 5, 9, -0.1, { wall: "#e9dcc0", rows: 2, cols: 5, pitch: 3, hip: 1, roof: "#7d4a3c" }); K.pic(grp.gal, 10, 1.2, 0, 4.2, -(HZ0 + 6.4), 0, K.text("HBC HODONÍN", "#1f3f9a", "#ffffff", "#ffffff"), 1024); inst(grp.gal, [-4.8, 4.8].map(x => [x, 2.4, -(HZ0 + 6.5), 0.14, 4.8, 0.14]), st); Q.logo("gal", -7.4, 4.4, -(HZ0 + 6.4), 0, 2.6); Q.logo("gal", 7.4, 4.4, -(HZ0 + 6.4), 0, 2.6); inst(grp.gal, Array.from({ length: 8 }, (_, i) => [-21 + i * 6, 4, -(HZ0 + 1.75), 0.08, 8, 0.08]), st); K.net(grp.gal, 42, 3.6, 0, 6.2, -(HZ0 + 1.75), 0, "#59636d", 0.14);
    Q.ends("#2b333b", "#7c868e", 6, 0.26); Q.hill(grp.right, 27, 0.9, 0, 12, 34, 0, "#5f8a3c"); inst(grp.right, Array.from({ length: 12 }, (_, i) => [21.6, 1.5, -11 + i * 2, 0.07, 1, 0.07]), bl); inst(grp.right, [1.45, 1.98].map(y => [21.6, y, 0, 0.06, 0.06, 23]), bl); K.house(grp.right, 34, -8, 13, 4.4, 8, -1.5, { wall: "#f0eee6", rows: 1, cols: 5, pitch: 2.6, roof: "#2a5f9c", ww: 0.4, wh: 0.4 }); Q.score("right", HX0 + 2.4, 6, -Math.PI / 2 - 0.22, 3.1, "#2a5f9c", 5.2); K.pic(grp.right, 5, 1, HX0 + 0.4, 3.2, -5, -Math.PI / 2, K.text("HBC HODONÍN", "#f3f5f6", "#1f3f9a"), 512);
    [-6.6, 6.6].forEach((x, i) => Q.shed("near", 1, x, 12, { wall: "#2a5f9c", roof: "#dfe4e7", text: i ? "HOSTÉ" : "HODONÍN", bg: "#1f3f9a", fg: "#ffffff", tw: 3.6 })); Q.bench(-12, 12, 2.9, { seat: M("#dfe4e7") }); K.poles([["gal", -20.4, -12.2], ["gal", 20.4, -12.2], ["near", -19.8, 12], ["near", 19.8, 12]], "#59636d", 12);
    K.trees(K.g, 0, [...K.scatter(24, -50, 50, -40, -33, 1.1, 1.7), ...K.scatter(7, -30, 32, -24, -20, 0.8, 1.1), ...K.scatter(16, 38, 52, -28, 30, 1.1, 1.7), ...K.scatter(13, -48, -27, -22, 26, 1, 1.5)], ["#4a6f30", "#587f38", "#3f6229", "#668c44"]); K.trees(grp.near, 0, K.scatter(18, -40, 40, 22, 32, 1, 1.5), GRN);
    return Q.done({});
}

/* ---------- Kyjov: hřiště v parku pod borovicemi, lososová budova, černý přístřešek se světlou střechou ---------- */
function buildKyjov() {
    const K = arenaKit(211), Q = kitMore(K), { grp, inst, L, r } = K, M = Q.M; K.sky({ top: "#9aa39a", hor: "#eee9d6", cov: 0.42, ca: 0.75, cl: "#f4f1e4", cd: "#a8a695", seed: 61, hills: [["#6d6f4c", 14, 10, 3], ["#474c32", 9, 8, 5]], rough: 6, grass: "#5d7a38", pave: "#6f6d6a", apron: [42, 23.5] });
    const blk = M("#2a2624"), st = M("#8b949c"), wood = M("#6d3d2e"), glass = L("#d6e6ea", { transparent: true, opacity: 0.2, depthWrite: false, side: T.DoubleSide });
    Q.folk("far", [[-18, -8.4, 0.62, 0, 2, 0.9], [8.4, 18, 0.62, 0, 2, 0.9], [-17.5, -8.6, 0.9, 0, 3.4, 0.9], [8.6, 17.5, 0.9, 0, 3.4, 0.9]]); const tr = []; for (let x = -7; x < 7.1; x += 0.62) tr.push([x, 0.25, -(HZ0 + 3.2)]); Q.shed("gal", -1, 0, 15.4, { off: 2.3, d: 1.9, h: 2.1, wall: "#2a2624", roof: "#4a4b4a", tilt: 0.08 }); K.crowd("gal", tr, {}); inst(grp.gal, [[0, 0.45, -(HZ0 + 3.2), 15, 0.1, 0.5]], wood); Q.score("gal", 0, -(HZ0 + 5.2), 0, 3.4, "#59636c", 4.3); Q.logo("gal", -4.6, 3.9, -(HZ0 + 5), 0, 3); Q.logo("gal", 4.6, 3.9, -(HZ0 + 5), 0, 3); inst(grp.gal, [-6, -3.2, 3.2, 6].map(x => [x, 2, -(HZ0 + 5.1), 0.1, 4, 0.1]), st);
    // zídka z divokého zdiva, parkové cesty, lavičky
    inst(grp.gal, [[-16, 0.55, -(HZ0 + 6.2), 24, 1.1, 0.4], [18, 0.55, -(HZ0 + 6.2), 20, 1.1, 0.4]], M("#7b6253")); Q.slab(K.g, 0, -20.5, 60, 2.4, "#a28c6c", 0); Q.slab(K.g, 22.5, 2, 3, 46, "#b08c66", 0); inst(grp.right, [-6, 6].flatMap(z => [[22.5, 0.48, z, 0.5, 0.08, 2.2]]), wood); inst(grp.right, [-6.8, -5.2, 5.2, 6.8].map(z => [22.5, 0.22, z, 0.4, 0.44, 0.08]), M("#2c5aa8"));
    // lososová budova za brankou, vpředu skla na mantinelech
    K.house(grp.right, 32.5, -5, 26, 3.8, 9, -1.57, { wall: "#e0937c", rows: 1, cols: 8, roof: "#5f5552", ww: 0.36, wh: 0.4 }); inst(grp.right, [[27.6, 3.95, -5, 1, 0.3, 26.6]], M("#efe6d4")); Q.logo("right", 27.85, 2.3, 6, -Math.PI / 2, 2.6); K.pic(grp.right, 7, 0.8, 27.2, 4.5, -5, -Math.PI / 2, K.text("HBK KYJOV", "#23388c", "#ffd23a"), 700); [["left", -1], ["right", 1]].forEach(([n, s]) => { const q = new T.Mesh(new T.PlaneGeometry(17, 1.5), glass); q.rotation.y = Math.PI / 2; q.position.set(s * (HX0 + 0.12), BOARDH + 0.75, 0); q.renderOrder = 5; grp[n].add(q); }); Q.ends("#b9c0c4", "#9aa3ab", 4.4, 0.4); inst(grp.right, [[HX0 + 2.2, 0.55, 8.6, 0.6, 1.1, 0.6]], M("#2460c4"));
    // bližší strana: dlouhý černý přístřešek se světlou vlnitou střechou
    Q.shed("near", 1, 0, 25, { off: 1.8, d: 2.3, h: 2.6, wall: "#2a2624", rm: L("#ffffff", { map: K.tin("#efe9d8", "#cfc8b4", 10, 12, 1) }), post: "#d9d6cb", tilt: 0.14, text: "HBK KYJOV", bg: "#23388c", fg: "#ffd23a", tw: 6, ty: 0.6 }); Q.bench(-12, 12, 3.2, { seat: wood }); K.poles([["gal", -19.6, -11.4], ["gal", 19.6, -11.4], ["near", -19.6, 12.6], ["near", 19.6, 12.6]], "#7c868e", 10);
    K.trees(K.g, 1, [...K.scatter(14, -44, 14, -30, -19, 1.3, 2), ...K.scatter(9, -46, -28, -16, 24, 1.3, 1.9), ...K.scatter(5, 40, 50, -26, 24, 1.3, 1.8)], ["#26382a", "#2f4430", "#21332a"]); K.trees(K.g, 0, [...K.scatter(26, -50, 54, -40, -28, 1.2, 1.8), ...K.scatter(8, -20, 34, -25, -19, 0.8, 1.2), ...K.scatter(16, 38, 54, -28, 30, 1.1, 1.8)], ["#8a6a34", "#b5762a", "#6c6f38", "#7d4a30", "#566b34", "#93502f", "#c08a34"]); K.trees(grp.near, 0, K.scatter(18, -40, 40, 22, 32, 1, 1.5), ["#8a6a34", "#b5762a", "#6c6f38", "#566b34"]); K.trees(grp.near, 1, K.scatter(7, -38, 38, 24, 34, 1.2, 1.7), ["#26382a", "#2f4430"]);
    return Q.done({ fl: ["far", "gal"] });
}

/* ---------- Sudoměřice: mokrý asfalt, za brankou antuka a žluté domky, vzadu fotbalové hřiště, řada holých stromů ---------- */
function buildSudomerice() {
    const K = arenaKit(221), Q = kitMore(K), { grp, inst, bars, L, r } = K, M = Q.M; K.sky({ top: "#7f95ab", hor: "#eef0ee", cov: 0.34, ca: 0.92, cl: "#f7f8f7", cd: "#8d98a3", seed: 67, hills: [["#8b97a0", 12, 8, 2], ["#6d8a52", 9, 4, 3]], rough: 2, grass: "#71964a", pave: "#8f8d86", apron: [42, 23.5] });
    const wood = M("#8a6238"), wh = M("#f1f3f2"), gr = M("#2f9140"), st = M("#8b949c"); K.crowd("far", K.rows(2, 0.45, 0.4, -(HZ0 + 2.35), 0.85, 33, 8.25, M("#a5a49e")), { seat: L("#ffffff"), seatCol: s => Math.floor((s[0] + 40) / 2.7) % 3 === 0 ? "#f4f2ea" : "#2f9140" }); Q.folk("gal", [[-17, 17, 0.8, 0.45, 4.6, 0.5]]); inst(grp.gal, [[0, 0.22, -(HZ0 + 4.8), 35, 0.45, 1.4]], M("#8b8a84"));
    // ocelové zábradlí kolem fotbalového hřiště
    const zr = -(HZ0 + 6.6); inst(grp.gal, [[0, 1.05, zr, 70, 0.07, 0.07], ...Array.from({ length: 29 }, (_, i) => [-35 + i * 2.5, 0.52, zr, 0.06, 1.05, 0.06])], wh);
    // fotbalové hřiště: pruhy trávníku, lajny, branky, střídačky
    { const cv = canvas(1400, 760), c = cv.getContext("2d"); for (let i = 0; i < 14; i++) { c.fillStyle = i % 2 ? "#5b9a3c" : "#68a945"; c.fillRect(i * 100, 0, 100, 760); } for (let i = 0; i < 9000; i++) { c.fillStyle = r() < 0.5 ? "rgba(255,255,220,.06)" : "rgba(10,40,5,.09)"; c.fillRect(r() * 1400, r() * 760, 2, 4); } c.strokeStyle = "#f3f7f0"; c.lineWidth = 5; c.strokeRect(30, 30, 1340, 700); c.beginPath(); c.moveTo(700, 30); c.lineTo(700, 730); c.moveTo(800, 380); c.arc(700, 380, 100, 0, 7); c.stroke(); [[30, 1], [1370, -1]].forEach(([x, s]) => { c.strokeRect(Math.min(x, x + s * 190), 180, 190, 400); c.strokeRect(Math.min(x, x + s * 70), 290, 70, 180); c.beginPath(); c.arc(x + s * 135, 380, 100, s > 0 ? -0.95 : Math.PI - 0.95, s > 0 ? 0.95 : Math.PI + 0.95); c.stroke(); }); const q = new T.Mesh(new T.PlaneGeometry(66, 36), L("#ffffff", { map: tex(cv) })); q.rotation.x = -Math.PI / 2; q.position.set(0, -0.02, -36.5); K.g.add(q); }
    const gb = [], goalAt = (x, s) => { const z = -36.5; gb.push([[x, 0, z - 2.6], [x, 2.2, z - 2.6], 0.14], [[x, 0, z + 2.6], [x, 2.2, z + 2.6], 0.14], [[x, 2.2, z - 2.6], [x, 2.2, z + 2.6], 0.14], [[x, 2.2, z - 2.6], [x + s * 1.6, 0, z - 2.6], 0.07], [[x, 2.2, z + 2.6], [x + s * 1.6, 0, z + 2.6], 0.07]); K.net(K.g, 5.2, 2.6, x + s * 0.8, 1.1, z, Math.PI / 2, "#f4f6f8", 0.45, 0.3); }; goalAt(-31.5, -1); goalAt(31.5, 1); bars(K.g, gb, wh);
    [-8, 8].forEach(x => { inst(K.g, [[x, 1, -56.4, 6, 2, 0.1], [x, 2.05, -55.8, 6.2, 0.1, 1.6], [x - 3, 1, -55.8, 0.1, 2, 1.4], [x + 3, 1, -55.8, 0.1, 2, 1.4]], gr); }); inst(K.g, [[-31, 1.5, -18.5, 0.06, 3, 0.06], [31, 1.5, -18.5, 0.06, 3, 0.06], [-31, 1.5, -54.5, 0.06, 3, 0.06], [31, 1.5, -54.5, 0.06, 3, 0.06]], M("#e8b923"));
    { const s = []; for (let i = 0; i < 12; i++) s.push([-24 + r() * 48, 0.85, -22 - r() * 28, 0.42, 0.75, 0.3]); Q.tint(inst(K.g, s, L("#ffffff")), s.map((_, i) => i % 2 ? "#c8322f" : "#f0d23a")); inst(K.g, s.map(q => [q[0], 0.28, q[2], 0.3, 0.56, 0.22]), M("#23282d")); inst(K.g, s.map(q => [q[0], 1.36, q[2], 0.22, 0.26, 0.22]), M("#d9a77c")); }
    // pole za hřištěm a vesnice v dálce
    Q.hill(K.g, 10, 3.2, -84, 190, 44, 0.16, "#6f9c44"); [[-46, -52, "#f2e2b0", "#8e4032"], [-57, -40, "#e9e4d6", "#a03f2b"], [50, -56, "#e8dfc6", "#8e4032"], [62, -46, "#f3efe2", "#a5452f"]].forEach(([x, z, wall, roof]) => K.house(K.g, x, z, 11, 4.4, 9, x < 0 ? 0.7 : -0.7, { wall, roof, rows: 1, cols: 4, pitch: 4, ww: 0.34, wh: 0.36 })); K.house(K.g, -38, -66, 4.6, 14, 4.6, 0.2, { wall: "#f6f0da", rows: 3, cols: 1, pitch: 6.5, hip: 1, roof: "#5a3a34", ww: 0.3 });
    // pravý konec: antukový kurt za plotem, žlutý dům, žlutá budka, plechové ohrazení
    Q.ends("#59636d", "#6d767e", 2.6, 0.16); Q.slab(grp.right, 32, 1.5, 17, 25, "#b9998a", 0.02); inst(grp.right, [[25, 0.06, 1.5, 0.1, 0.02, 20], [39, 0.06, 1.5, 0.1, 0.02, 20], [32, 0.06, -8.5, 14, 0.02, 0.1], [32, 0.06, 11.5, 14, 0.02, 0.1], [32, 0.06, 1.5, 14, 0.02, 0.1]], wh); Q.fence(grp.right, 27, 3.8, 22.8, 1.5, Math.PI / 2, "#4b545c", "#5b646c", 0.34); Q.fence(grp.right, 17, 3.8, 32, -12, 0, "#4b545c", "#5b646c", 0.34); Q.fence(grp.right, 27, 3.8, 41, 1.5, Math.PI / 2, "#4b545c", "#5b646c", 0.34);
    K.house(grp.right, 33, -20, 11, 3.2, 8, -0.35, { wall: "#ecd98c", rows: 1, cols: 4, pitch: 2.8, hip: 1, roof: "#6e4436", ww: 0.36, wh: 0.4 }); inst(grp.right, [[25.4, 1.5, -11.6, 4.2, 3, 3.6]], M("#ecd66e")); inst(grp.right, [[25.4, 3.08, -11.6, 4.6, 0.16, 4]], M("#c9b65a")); inst(grp.right, [[23.28, 1, -11.2, 0.05, 2, 0.9]], M("#7a4a36")); Q.score("right", HX0 + 2.6, -7.4, -Math.PI / 2 + 0.28, 3.1, "#5b646c", 4.4); inst(grp.right, [[34, 1.1, 14.6, 24, 2.2, 0.1]], L("#ffffff", { map: K.tin("#aeb6ba", "#899298", 10, 16, 1) })); inst(grp.right, [[45.5, 1.3, 18.4, 5, 2.6, 6]], M("#5d8f6f")); Q.logo("right", 23.22, 2.5, -13, -Math.PI / 2, 0.01);
    Q.logo("gal", -19.4, 2.6, -(HZ0 + 4.6), 0.2, 2.6); Q.logo("gal", 19.4, 2.6, -(HZ0 + 4.6), -0.2, 2.6); inst(grp.gal, [[-19.4, 1.3, -(HZ0 + 4.75), 0.12, 2.8, 0.12], [19.4, 1.3, -(HZ0 + 4.75), 0.12, 2.8, 0.12]], st);
    // bližší strana: dlouhý přístřešek s červenou plechovou střechou
    Q.shed("near", 1, 0, 25, { off: 1.7, d: 2.4, h: 2.5, wall: "#d8d9d4", rm: L("#ffffff", { map: K.tin("#c0473d", "#8a2c27", 10, 12, 1) }), tilt: 0.16, text: "SK SUDOMĚŘICE", bg: "#2f9140", fg: "#ffffff", tw: 7, ty: 0.6 }); Q.bench(-12, 12, 3.1, { seat: gr }); K.poles([["gal", -20.6, -12], ["gal", 20.6, -12], ["near", -19.8, 12], ["near", 19.8, 12]], "#9aa3ab", 10);
    Q.bare(K.g, [...K.scatter(26, -58, 58, -61, -58, 1.1, 1.6), ...K.scatter(15, 43, 47, -24, 30, 1, 1.5), ...K.scatter(9, -46, -30, -14, 26, 1, 1.4)]); K.trees(K.g, 0, K.scatter(16, -70, 70, -66, -63, 0.4, 0.6), [...BARE, "#8f8a5c"]); K.trees(grp.near, 0, K.scatter(14, -40, 40, 22, 32, 0.8, 1.2), BARE);
    return Q.done({ fl: ["far", "far", "gal"] });
}

/* ---------- Okříšky: světlý povrch s modrým madlem, červený stan, žluté bytovky, smrky Vysočiny ---------- */
function buildOkrisky() {
    const K = arenaKit(231), Q = kitMore(K), { grp, inst, L, r } = K, M = Q.M; K.sky({ top: "#9fb0bf", hor: "#eef0f0", cov: 0.3, ca: 0.85, cl: "#f6f7f7", cd: "#9ba6af", seed: 71, hills: [["#7c8f84", 12, 8, 2], ["#42593f", 9, 5, 5]], rough: 7, grass: "#7a8a4c", pave: "#a3a29d", apron: [43, 24] });
    const red = M("#b92b2f"), blk = M("#22252a"), wood = M("#7a5638"); Q.folk("far", [[-18, 18, 0.58, 0, 2, 0.6], [-18, 18, 0.72, 0.45, 3.1, 0.5], [-18, 18, 0.8, 0.9, 4.2, 0.4]]); inst(grp.far, [[0, 0.22, -(HZ0 + 3.4), 37, 0.45, 1], [0, 0.45, -(HZ0 + 4.5), 37, 0.9, 1.2]], M("#8c7a5c"));
    [-12, 0, 12].forEach((x, i) => { const c = new T.Mesh(new T.ConeGeometry(3.5, 1.6, 4), i === 1 ? blk : red); c.rotation.y = Math.PI / 4; c.position.set(x, 3.5, -(HZ0 + 7.6)); grp.gal.add(c); inst(grp.gal, [[-2.3, -2.3], [2.3, -2.3], [-2.3, 2.3], [2.3, 2.3]].map(([a, b]) => [x + a, 1.4, -(HZ0 + 7.6) + b, 0.09, 2.8, 0.09]), M("#dfe3e6")); inst(grp.gal, [[x, 2.65, -(HZ0 + 5.28), 4.8, 0.4, 0.05]], i === 1 ? red : M("#f3f5f6")); }); K.pic(grp.gal, 4.6, 0.42, 0, 2.65, -(HZ0 + 5.24), 0, K.text("SLZA OKŘÍŠKY", "#b92b2f", "#ffffff"), 512); Q.logo("gal", -6, 3.2, -(HZ0 + 6), 0, 2.7); Q.logo("gal", 6, 3.2, -(HZ0 + 6), 0, 2.7); inst(grp.gal, [-6, 6].map(x => [x, 1.2, -(HZ0 + 6.1), 0.12, 2.6, 0.12]), wood); Q.folk("gal", [[-14, -10, 0.8, 0, 7.4, 1], [-2, 2, 0.8, 0, 7.4, 1], [10, 14, 0.8, 0, 7.4, 1]]);
    Q.flat(-24, -38, 26, 11.4, 11, 0.12, { wall: "#e8cf7a", balc: "#f3efe2", bal: 2 }); Q.flat(6, -42, 26, 11.4, 11, 0, { wall: "#ece9e0", balc: "#c98d4f", bal: 2 }); Q.flat(35, -38, 24, 11.4, 11, -0.2, { wall: "#e8cf7a", balc: "#f3efe2", bal: 2 }); K.house(K.g, 51, -14, 12, 5.4, 9, -1.3, { wall: "#e9e4d6", rows: 2, cols: 4, pitch: 4.5, roof: "#8e4032" });
    Q.ends("#3f4a54", "#8b949c", 3.4, 0.28); K.house(grp.right, 31, -6, 15, 4.2, 8, -1.57, { wall: "#e6e4dc", rows: 1, cols: 5, pitch: 2.8, roof: "#5f6468", base: "#b92b2f", ww: 0.4, wh: 0.4 }); Q.logo("right", 26.9, 2.5, -6, -Math.PI / 2, 2.2); K.house(grp.right, 42, 12, 11, 5.4, 9, -1.5, { wall: "#efe0b4", rows: 2, cols: 4, pitch: 4.5, roof: "#9b4a38" }); Q.fence(grp.right, 28, 2.4, 23.2, 0, Math.PI / 2, "#59636d", "#8b949c", 0.4); Q.score("right", HX0 + 2.4, 5.8, -Math.PI / 2 - 0.22, 3, "#22252a"); Q.cars(grp.right, [[25.6, 8, 1.57, "#c9ced2"], [28.4, 8.4, 1.57, "#7d2330"]]);
    [-6.6, 6.6].forEach((x, i) => Q.shed("near", 1, x, 12, { wall: i ? "#b92b2f" : "#22252a", roof: "#9fb9cf", text: i ? "HOSTÉ" : "SLZA", bg: "#f3f5f6", fg: "#b92b2f", tw: 3 })); Q.bench(-12, 12, 2.9, { seat: wood }); K.poles([["gal", -19.8, -11.6], ["gal", 19.8, -11.6], ["near", -19.8, 12], ["near", 19.8, 12]], "#9aa3ab", 10);
    K.trees(K.g, 1, [...K.scatter(22, -54, 54, -56, -47, 1.3, 1.9), ...K.scatter(9, 38, 50, -26, 30, 1, 1.5), ...K.scatter(10, -46, -28, -22, 26, 1, 1.6), [-9, -29, 0.9], [20, -28, 0.9]], PIN); K.trees(K.g, 0, [...K.scatter(10, -42, 42, -30, -25, 0.5, 0.85), ...K.scatter(8, -44, -28, -22, 26, 0.7, 1.1)], ["#93803f", "#7f7d45", "#a5793a", "#6d7a40"]); K.trees(grp.near, 1, K.scatter(12, -40, 40, 22, 34, 1, 1.5), PIN);
    return Q.done({ fl: ["far", "far", "gal"] });
}

/* ---------- Brno (Bulldogs i Eagles): hřiště na kopci s výhledem na město, Petrov a Špilberk ---------- */
function buildBrno() {
    const K = arenaKit(241), Q = kitMore(K), { grp, inst, L, r } = K, M = Q.M, DEEP = -16; K.sky({ top: "#2a6ec0", hor: "#d7e5ee", cov: 0.62, ca: 0.9, seed: 73, low: DEEP, hills: [["#93a9bb", 9, 2, 2], ["#7f979c", 7, -6, 3]], rough: 1.5, grass: "#6f8452", pave: "#a5a49c", apron: [50, 25.5] });
    const st = M("#9aa3ab"), conc = M("#b0b0aa"), dk = M("#3c444b"), wood = M("#b08a5a");
    // kopec pod hřištěm
    { const m = new T.Mesh(new T.CylinderGeometry(31, 58, -DEEP, 40, 1, true), L("#6d7c46", { side: T.DoubleSide })); m.scale.z = 0.72; m.position.y = DEEP / 2 - 0.06; K.g.add(m); const t = new T.Mesh(new T.CircleGeometry(31, 40), M("#72834a")); t.rotation.x = -Math.PI / 2; t.scale.y = 0.72; t.position.y = -0.08; K.g.add(t); }
    // dřevěné lavice pro fanoušky, uprostřed budka časomíry a tabule na stožáru
    const list = [], rows = []; [-10.8, 10.8].forEach(cx => { for (let i = 0; i < 4; i++) { const y = 0.5 + i * 0.42, z = -(HZ0 + 2.4 + i * 0.82); rows.push([cx, y / 2, z, 12, y, 0.82]); for (let x = cx - 5.7; x < cx + 5.8; x += 0.56) list.push([x, y, z]); } }); inst(grp.far, rows, conc); K.crowd("far", list, { seat: wood }); Q.shed("gal", -1, 0, 8, { off: 2.3, d: 2.2, h: 2.4, wall: "#c9cfd3", roof: "#3c444b", tilt: 0.05 }); inst(grp.gal, [[0, 4.4, -(HZ0 + 4.9), 0.16, 8.8, 0.16]], st); K.board(grp.gal, 0, 4.3, -(HZ0 + 4.7), 0, 3.2); Q.fence(grp.gal, 50, 3.2, 0, -(HZ0 + 6.2), 0, "#6d7881", "#9aa3ab", 0.24); Q.logo("gal", -4.4, 1.5, -(HZ0 + 4.45), 0, 0.01);
    [-10.8, 10.8].forEach(x => { Q.logo("gal", x, 3.6, -(HZ0 + 6.1), 0, 2.4); });
    // keře na hraně svahu
    K.trees(K.g, 0, [...K.scatter(26, -27, 27, -18.4, -16.4, 0.18, 0.3, -0.5), ...K.scatter(10, 25, 29, -13, 13, 0.18, 0.3, -0.5), ...K.scatter(8, 12, 19, -20, -18, 0.3, 0.45, -0.8)], ["#8c6a4a", "#7a5a44", "#93704e", "#5c7036"]);
    // město pod kopcem
    const tw = [], tc = [], rf = [], rc = [], pal = ["#e8e2d4", "#dcd6c6", "#e9d9b4", "#d5dade", "#e4c9a8", "#cfd6d2", "#f0ece2"], rp = ["#a8503a", "#9b4a38", "#8e8f90", "#b05c42", "#7d4a3c"]; for (let i = 0; i < 420; i++) { const a = r() * 6.283, d = 62 + Math.pow(r(), 0.8) * 74, x = Math.cos(a) * d, z = Math.sin(a) * d, w = 3 + r() * 5, h = 1.6 + r() * 3.4, e = 3 + r() * 4, ry = r() * 3; tw.push([x, DEEP + h / 2, z, w, h, e, 0, ry]); tc.push(pal[Math.floor(r() * 7)]); rf.push([x, DEEP + h + 0.25, z, w + 0.3, 0.6, e * 0.7, 0, ry]); rc.push(rp[Math.floor(r() * 5)]); } Q.tint(inst(K.g, tw, L("#ffffff")), tc); Q.tint(inst(K.g, rf, L("#ffffff")), rc);
    const city = new T.Group(); city.position.y = DEEP; K.g.add(city); K.trees(city, 0, [...K.scatter(40, -70, 70, -74, -50, 0.7, 1.2), ...K.scatter(26, 52, 80, -50, 50, 0.7, 1.2), ...K.scatter(18, -80, -54, -50, 50, 0.7, 1.2)], ["#5c7a3c", "#6d8544", "#8a7a3c", "#4f6b34"]);
    // Petrov: dvě štíhlé věže, Špilberk na zalesněném kopci, vysoké domy
    const P = new T.Group(); P.position.set(-34, DEEP, -104); city.parent.add(P); { const h = new T.Mesh(new T.SphereGeometry(1, 20, 10), M("#6f7f4c")); h.scale.set(20, 9, 12); P.add(h); } K.house(P, 0, 0, 13, 15, 8, 0, { wall: "#8f8a80", rows: 1, cols: 5, pitch: 5, roof: "#4c5a55", ww: 0.3, wh: 0.5 }); [-5, -1.5].forEach(x => K.house(P, x, 4, 2.6, 21, 2.6, 0, { wall: "#857f75", rows: 4, cols: 1, pitch: 12, hip: 1, roof: "#3f4c49", ww: 0.3 }));
    const S0 = new T.Group(); S0.position.set(24, DEEP, -112); K.g.add(S0); { const h = new T.Mesh(new T.SphereGeometry(1, 24, 12), M("#4f6b38")); h.scale.set(32, 15, 18); S0.add(h); } K.house(S0, 0, 0, 26, 19, 10, 0, { wall: "#eadfc4", rows: 4, cols: 13, pitch: 3, hip: 1, roof: "#a8503a", ww: 0.3 }); K.house(S0, 9, 3, 5, 24, 5, 0, { wall: "#eadfc4", rows: 5, cols: 2, pitch: 4, hip: 1, roof: "#a8503a", ww: 0.3 });
    [[58, -84, 7, 36, "#8fa6b8"], [67, -78, 6, 28, "#b9c6cf"], [-72, -70, 26, 21, "#e6e1d4"], [-84, -44, 26, 23, "#e9e6dc"], [82, -36, 24, 19, "#b7c9a8"], [86, -4, 26, 20, "#e9e4d6"], [80, 30, 24, 22, "#e3d3b0"], [-84, 10, 26, 22, "#dfe4e6"]].forEach(([x, z, w, h, c], i) => K.house(city, x, z, w, h, 9, Math.atan2(x, z) + Math.PI, { wall: c, rows: Math.round(h / 2.8), cols: Math.round(w / 2.2), roof: "#8f959a", ww: 0.5, bal: i > 1 ? 3 : 0 }));
    Q.ends("#59636d", "#9aa3ab", 4.2, 0.22); Q.fence(grp.right, 24, 3, 22.6, 0, Math.PI / 2, "#6d7881", "#9aa3ab", 0.22); Q.logo("right", 22.5, 2.6, -5.5, -Math.PI / 2, 2.6); K.pic(grp.right, 6, 1, 22.5, 2.6, 4.8, -Math.PI / 2, K.text("BRNO NA KOPCI", "#c8202f", "#ffffff"), 512);
    // bližší strana: průsvitná vlnitá střecha nad střídačkami
    Q.shed("near", 1, 0, 25, { off: 1.7, d: 2.3, h: 2.4, wall: "#3c444b", rm: L("#ffffff", { map: K.tin("#f2f4f4", "#c2c8ca", 10, 14, 1) }), tilt: 0.16 }); Q.bench(-12, 12, 3.1, { seat: wood }); K.poles([["gal", -19.8, -11.8], ["gal", 19.8, -11.8], ["near", -19.8, 12], ["near", 19.8, 12]], "#b4bbc1", 11); K.trees(grp.near, 0, K.scatter(22, -27, 27, 16, 18.5, 0.2, 0.34, -0.5), ["#8c6a4a", "#7a5a44", "#93504a"]); inst(grp.gal, [-21.5, 21.5].map(x => [x, 0.45, -(HZ0 + 4), 2.4, 0.1, 0.5]), dk);
    return Q.done({});
}

/* ---------- Chopped Krasavci: vymyšlené hřiště na střeše mrakodrapu při západu slunce, kočičí neony ---------- */
function buildKrasavci() {
    const K = arenaKit(251), Q = kitMore(K), { grp, inst, bars, L, B, r } = K, M = Q.M, DEEP = -46; K.sky({ top: "#1d2456", hor: "#ff9d6b", cov: 0.5, ca: 0.75, cl: "#ffb9a0", cd: "#6a4a86", seed: 79, low: DEEP, hills: [["#6a4f86", 12, 2, 2], ["#463a6c", 9, -6, 3]], rough: 2, grass: "#2b2f4a", pave: "#454a5c", apron: [46, 29] });
    const glow = (c, k) => B(new T.Color(c).multiplyScalar(k || 1.8), {}, 0.97), ice = glow("#7cc7ff", 1.7), pink = glow("#ff6f9c", 1.7), dk = M("#23283a"), md = M("#39405a"), st = M("#7e88a6");
    // střecha budovy: atika, tělo věže, vzduchotechnika
    inst(K.g, [[0, DEEP / 2 - 0.1, 0, 46, -DEEP - 0.1, 29]], M("#2b3048")); inst(K.g, [[0, 0.5, -14.5, 46.4, 1.1, 0.4], [0, 0.5, 14.5, 46.4, 1.1, 0.4], [-23, 0.5, 0, 0.4, 1.1, 29], [23, 0.5, 0, 0.4, 1.1, 29]], md); inst(K.g, [[0, 1.1, -14.5, 46.4, 0.08, 0.42], [-23, 1.1, 0, 0.42, 0.08, 29], [23, 1.1, 0, 0.42, 0.08, 29]], ice);
    K.crowd("far", K.rows(4, 0.6, 0.42, -(HZ0 + 2.35), 0.72, 33, 11, M("#4a5168")), { seat: L("#ffffff"), seatCol: s => Math.floor((s[0] + 40) / 2.2) % 2 ? "#8fc6f2" : "#2b3350" }); [0, 1, 2, 3].forEach(i => inst(grp.far, [[0, 0.56 + i * 0.42, -(HZ0 + 2.35 + i * 0.72) + 0.38, 33, 0.05, 0.04]], i % 2 ? pink : ice));
    // brána s kočičíma ušima, logem a neonovým nápisem
    const zb = -(HZ0 + 5.3); inst(grp.gal, [[0, 4.2, zb, 15, 3.6, 0.4]], dk); bars(grp.gal, [[[-7.4, 0, zb], [-7.4, 6, zb], 0.3], [[7.4, 0, zb], [7.4, 6, zb], 0.3]], md); [-1, 1].forEach(s => { const ear = (w, h, m, z) => { const q = new T.Mesh(geo([-w, 0, 0, w, 0, 0, s * w * 0.35, h, 0], [0, 0, 1, 0, 0, 1, 0, 0, 1], [0, 0, 1, 0, 0.5, 1], [0, 1, 2]), m); m.side = T.DoubleSide; q.position.set(s * 5.2, 6, zb + z); grp.gal.add(q); }; ear(1.9, 3, L("#2b3350"), 0); ear(1.2, 2, glow("#ff9dbb", 1.2), 0.04); bars(grp.gal, [[[s * 5.2 - 1.9, 6, zb + 0.06], [s * (5.2 + 0.66), 9, zb + 0.06], 0.1], [[s * 5.2 + 1.9, 6, zb + 0.06], [s * (5.2 + 0.66), 9, zb + 0.06], 0.1]], ice); }); bars(grp.gal, [[[-7.5, 6, zb + 0.24], [7.5, 6, zb + 0.24], 0.1], [[-7.5, 2.4, zb + 0.24], [7.5, 2.4, zb + 0.24], 0.1], [[-7.5, 2.4, zb + 0.24], [-7.5, 6, zb + 0.24], 0.1], [[7.5, 2.4, zb + 0.24], [7.5, 6, zb + 0.24], 0.1]], ice); [-1, 1].forEach(s => bars(grp.gal, [0, 1, 2].map(i => [[s * 7.8, 4.2 + (i - 1) * 0.5, zb + 0.2], [s * 11, 4.2 + (i - 1) * 1.15, zb + 0.2], 0.07]), pink));
    K.pic(grp.gal, 8.6, 1.9, 2.2, 4.2, zb + 0.23, 0, (c, w, h) => { c.textAlign = "center"; c.textBaseline = "middle"; c.font = Math.round(h * 0.5) + "px " + FN; c.shadowColor = "#7cc7ff"; c.shadowBlur = h * 0.14; c.fillStyle = "#e8f6ff"; c.fillText("CHOPPED", w / 2, h * 0.32); c.shadowColor = "#ff5d8f"; c.fillStyle = "#ffd0de"; c.font = Math.round(h * 0.36) + "px " + FN; c.fillText("KRASAVCI", w / 2, h * 0.76); }, 1024, 1); Q.logo("gal", -4.7, 4.2, zb + 0.24, 0, 3.2);
    // světelné řetězy nad tribunou
    const bulb = []; [-1, 1].forEach(s => { for (let i = 0; i <= 22; i++) { const t = i / 22, x = s * (7.4 + t * 13.4), y = 6 + t * 3 - Math.sin(t * Math.PI) * 1.6; bulb.push([x, y, zb + 0.3 + t * 1.2, 0.15, 0.19, 0.15]); } }); inst(grp.gal, bulb, glow("#ffd9a0", 2.2));
    // město kolem: věže s rozsvícenými okny
    const wt = (b, on, seed) => { const q = rng(seed), cv = canvas(128, 512), c = cv.getContext("2d"); c.fillStyle = b; c.fillRect(0, 0, 128, 512); for (let y = 6; y < 506; y += 10) for (let x = 5; x < 122; x += 10) { const v = q(); c.fillStyle = v < 0.42 ? on[Math.floor(q() * on.length)] : "rgba(10,12,30,.55)"; c.fillRect(x, y, 6, 6); } return tex(cv); }, TW = [["#2c3154", ["#ffdf9e", "#ffc56b", "#fff0c8"], 3], ["#3a2f55", ["#ffd08a", "#a8d8ff", "#ffe6b8"], 5], ["#25344f", ["#bfe4ff", "#ffe0a0", "#8fc6f2"], 7]], lists = [[], [], []]; for (let i = 0; i < 130; i++) { const a = r() * 6.283, d = 48 + r() * 84, x = Math.cos(a) * d, z = Math.sin(a) * d * 0.95, h = 24 + r() * 36 + (d > 80 ? 10 : 0), w = 6 + r() * 8; lists[i % 3].push([x, DEEP + h / 2, z, w, h, 6 + r() * 8, 0, r() < 0.5 ? 0 : 0.4]); } TW.forEach(([b, on, s], i) => inst(K.g, lists[i], B("#d8d0e8", { map: wt(b, on, s) }, 0.8)));
    [[-62, -84, 92], [8, -108, 84], [74, -72, 100], [98, 6, 88]].forEach(([x, z, h], i) => { const b = new T.Mesh(new T.CylinderGeometry(4.6, 6.4, h, 8), B("#d8d0e8", { map: wt(["#33305c", "#243a5c"][i % 2], ["#ffdf9e", "#bfe4ff"], 11 + i) }, 0.8)), n = new T.Mesh(new T.ConeGeometry(1, 16, 6), st); b.position.set(x, DEEP + h / 2, z); n.position.set(x, DEEP + h + 8, z); K.g.add(b, n); inst(K.g, [[x, DEEP + h + 16, z, 0.8, 0.8, 0.8]], glow("#ff4a5e", 2.4)); });
    // konce: velká obrazovka s logem, kočičí tlapky, sítě s neonem
    Q.ends("#8fa6d8", "#5a6484", 4, 0.2); inst(grp.right, [[HX0 + 4, 4.6, -4.6, 0.4, 4.4, 6.4]], dk); inst(grp.right, [[HX0 + 4, 1.2, -6.8, 0.3, 2.6, 0.3], [HX0 + 4, 1.2, -2.4, 0.3, 2.6, 0.3]], md); Q.logo("right", HX0 + 3.76, 4.6, -4.6, -Math.PI / 2, 3.8); inst(grp.right, [[HX0 + 3.78, 6.85, -4.6, 0.1, 0.1, 6.5], [HX0 + 3.78, 2.35, -4.6, 0.1, 0.1, 6.5], [HX0 + 3.78, 4.6, -7.85, 0.1, 4.6, 0.1], [HX0 + 3.78, 4.6, -1.35, 0.1, 4.6, 0.1]], pink); Q.score("right", HX0 + 3.4, 5.2, -Math.PI / 2 - 0.2, 3.4, "#5a6484", 5); ["left", "right"].forEach((n, i) => inst(grp[n], [[(i ? 1 : -1) * (HX0 + 0.14), BOARDH + 5.4, 0, 0.09, 0.09, 17]], i ? pink : ice));
    inst(grp.gal, [[-19.5, 1.2, -(HZ0 + 3.6), 3, 2.4, 2.6], [19.5, 1.2, -(HZ0 + 3.6), 3, 2.4, 2.6]], st); inst(grp.gal, [-19.5, 19.5].flatMap(x => [0.7, 1.2, 1.7].map(y => [x, y, -(HZ0 + 2.28), 2.5, 0.12, 0.05])), dk);
    [-6.6, 6.6].forEach((x, i) => Q.shed("near", 1, x, 12, { off: 1.7, wall: "#2b3350", roof: "#39405a", text: i ? "HOSTÉ" : "KRASAVCI", bg: "#1a2036", fg: i ? "#ffb9cd" : "#bfe4ff", edge: i ? "#ff6f9c" : "#7cc7ff", tw: 4.4 })); Q.bench(-12, 12, 2.7, { seat: M("#8fc6f2") }); K.poles([["gal", -20.8, -11.6], ["gal", 20.8, -11.6], ["near", -20.8, 12], ["near", 20.8, 12]], "#5a6484", 10);
    return Q.done({});
}

/* ---------- Česko: velká pražská aréna, dva ochozy dokola, skyboxy, LED pásy, vlajky pod stropem ---------- */
function buildCesko() {
    const K = arenaKit(261), Q = kitMore(K), { grp, inst, bars, L, B, r } = K, M = Q.M, CR = 3, AX = HX0 - CR, AZ = HZ0 - CR, roof = new T.Group(); K.g.add(roof);
    // obrys mísy: zaoblený obdélník odsazený o off; část = strana včetně přilehlých rohů
    const path = (part, off) => { const R0 = CR + off, p = [], arc1 = (cx, cz, a0) => { for (let i = 0; i <= 8; i++) { const a = a0 + i / 8 * Math.PI / 2; p.push([cx + Math.cos(a) * R0, cz + Math.sin(a) * R0]); } }; if (part === "gal") { arc1(-AX, -AZ, Math.PI); arc1(AX, -AZ, Math.PI * 1.5); } else if (part === "near") { arc1(AX, AZ, 0); arc1(-AX, AZ, Math.PI / 2); } else if (part === "right") p.push([AX + R0, -AZ], [AX + R0, AZ]); else p.push([-AX - R0, AZ], [-AX - R0, -AZ]); return p; };
    const bowl = (part, prof, m, unit, only) => { const P = prof.map(q => path(part, q[0])), n = P[0].length, pos = [], uv = [], idx = [], cs = prof.map((q, i) => 0); for (let i = 1; i < prof.length; i++) cs[i] = cs[i - 1] + Math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1]); let s = 0; for (let j = 0; j < n; j++) { const mid = P[P.length >> 1]; if (j) s += Math.hypot(mid[j][0] - mid[j - 1][0], mid[j][1] - mid[j - 1][1]); prof.forEach((q, i) => { pos.push(P[i][j][0], q[1], P[i][j][1]); uv.push(s / unit, cs[i] / cs[cs.length - 1]); }); } const k = prof.length; for (let j = 0; j < n - 1; j++) { if (only === "corner" && j === 8) continue; for (let i = 0; i < k - 1; i++) { const a = j * k + i, b = a + k; idx.push(a, b, a + 1, a + 1, b, b + 1); } } const G = new T.BufferGeometry(); G.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); G.setAttribute("uv", new T.Float32BufferAttribute(uv, 2)); G.setIndex(idx); G.computeVertexNormals(); const q = new T.Mesh(G, m); q.frustumCulled = false; grp[part].add(q); };
    // diváci v textuře: řady sedaček, hlavy, dresy, schodiště
    const crowdTex = (rows, seed) => { const W = 1024, H = rows * 34, cv = canvas(W, H), c = cv.getContext("2d"), q = rng(seed), jer = ["#c8202f", "#c8202f", "#d8323f", "#e9ecf2", "#e9ecf2", "#1d4590", "#23386b", "#4b5568", "#7c8796"]; c.fillStyle = "#141c3a"; c.fillRect(0, 0, W, H); for (let j = 0; j < rows; j++) { const y = j * 34; c.fillStyle = "#1c2a63"; c.fillRect(0, y + 12, W, 20); c.fillStyle = "#0c1228"; c.fillRect(0, y + 31, W, 3); for (let x = 0; x < W; x += 16) { if (q() < 0.07) continue; const v = jer[Math.floor(q() * jer.length)], o = q() * 3, h = q() * 5; c.fillStyle = v; c.beginPath(); c.ellipse(x + 8 + o, y + 27 - h * 0.3, 7, 11, 0, 0, 7); c.fill(); if (q() < 0.16) { c.fillStyle = v; c.fillRect(x + 1 + o, y + 3, 3, 14); c.fillRect(x + 12 + o, y + 3, 3, 14); } c.fillStyle = ["#e8bd98", "#d2a077", "#f0cfae"][Math.floor(q() * 3)]; c.beginPath(); c.arc(x + 8 + o, y + 12 - h * 0.3, 4.6, 0, 7); c.fill(); c.fillStyle = ["#3a2a1e", "#1e1a18", "#8a6a42", "#c8202f"][Math.floor(q() * 4)]; c.beginPath(); c.arc(x + 8 + o, y + 10.4 - h * 0.3, 4.7, Math.PI, 0); c.fill(); } [0, 512].forEach(x => { c.fillStyle = "#59617a"; c.fillRect(x, y, 26, 34); c.fillStyle = "#c9cfdd"; c.fillRect(x, y, 26, 3); }); } const t = tex(cv, true); t.wrapS = T.RepeatWrapping; return t; };
    const lowT = L("#ffffff", { map: crowdTex(10, 5), side: T.DoubleSide }), upT = L("#ffffff", { map: crowdTex(17, 8), side: T.DoubleSide }), dk = L("#1a2238", { side: T.DoubleSide }), mid = L("#26314f", { side: T.DoubleSide });
    const ledT = (bg, parts) => { const cv = canvas(2048, 64), c = cv.getContext("2d"); c.fillStyle = bg; c.fillRect(0, 0, 2048, 64); c.font = "46px " + FN; c.textBaseline = "middle"; c.textAlign = "center"; const w = 2048 / parts.length; parts.forEach(([s, col, b], i) => { if (b) { c.fillStyle = b; c.fillRect(i * w, 0, w, 64); } c.fillStyle = col; c.fillText(s, (i + 0.5) * w, 35); }); const t = tex(cv, true); return B(new T.Color(1.5, 1.5, 1.5), { map: t, side: T.DoubleSide }, 0.35); };
    const led1 = ledT("#12347a", [["ČESKO DO TOHO!", "#ffffff"], ["★ ★ ★", "#ffd23a", "#c8202f"], ["ARÉNA PRAHA", "#ffffff"], ["KDO NESKÁČE, NENÍ ČECH!", "#ffffff", "#c8202f"]]), led2 = ledT("#c8202f", [["ČESKO", "#ffffff"], ["ČESKO", "#12347a", "#f4f6fa"], ["ČESKO", "#ffffff", "#12347a"], ["ČESKO", "#ffffff"], ["ČESKO", "#12347a", "#f4f6fa"], ["ČESKO", "#ffffff", "#12347a"]]);
    const sv = canvas(1024, 96), sc = sv.getContext("2d"); sc.fillStyle = "#10162a"; sc.fillRect(0, 0, 1024, 96); for (let i = 0; i < 16; i++) { const g = sc.createLinearGradient(0, 10, 0, 86); g.addColorStop(0, "#ffd9a0"); g.addColorStop(1, "#8a5a36"); sc.fillStyle = g; sc.fillRect(i * 64 + 4, 12, 56, 70); for (let j = 0; j < 4; j++) { sc.fillStyle = ["#22242e", "#3b2a2a", "#2a3350"][j % 3]; const x = i * 64 + 10 + j * 13; sc.fillRect(x, 50, 9, 32); sc.beginPath(); sc.arc(x + 4.5, 45, 4.5, 0, 7); sc.fill(); } } const box = B(new T.Color(1.15, 1.1, 1.05), { map: tex(sv, true), side: T.DoubleSide }, 0.5);
    ["gal", "near", "left", "right"].forEach(n => { bowl(n, [[1.55, 0], [1.55, 1.1]], mid, 10); bowl(n, [[1.9, 0.5], [10, 5.85]], lowT, 16, "corner"); bowl(n, [[10.05, 0], [10.05, 6.5]], dk, 10); bowl(n, [[9.95, 6.3], [9.95, 7.15]], led1, 34); bowl(n, [[10.3, 7.15], [10.3, 9.1]], box, 22); bowl(n, [[9.7, 9.1], [9.7, 9.8]], led2, 30); bowl(n, [[9.95, 7.15], [10.3, 7.15]], mid, 10); bowl(n, [[9.7, 9.8], [10, 9.8], [21.5, 17.8]], upT, 16); bowl(n, [[21.5, 17.8], [21.5, 21.5]], dk, 10); });
    // spodní ochoz se živými diváky na všech stranách
    const seat = M("#1f3a94"), conc = M("#46506a"), rows = (n, len, edge, rot, cnt) => { const l = [], b = []; for (let i = 0; i < cnt; i++) { const y = 0.65 + i * 0.52, z = -(edge + 2.1 + i * 0.8); b.push([0, y / 2, z, len, y, 0.8]); for (let x = -len / 2 + 0.35; x < len / 2 - 0.1; x += 0.56 * DN) if (Math.abs(((x + len / 2) % 7.7) - 3.85) > 0.42 * DN) l.push([x, y, z]); } const h = new T.Group(); h.rotation.y = rot; grp[n].add(h); inst(h, b, conc); inst(h, [[0, 1.45, -(edge + 1.6), len, 0.06, 0.06]], M("#b9c2d4")); K.crowd(n, l, { rot, seat }); };
    rows("far", 2 * AX, HZ0, 0, 10); rows("near", 2 * AX, HZ0, Math.PI, 10); rows("right", 2 * AZ, HX0, -Math.PI / 2, 9); rows("left", 2 * AZ, HX0, Math.PI / 2, 9);
    // strop: příhradové vazníky, lávky, světla, reproduktory
    { const q = new T.Mesh(new T.PlaneGeometry(96, 74), L("#0d1322", { side: T.DoubleSide })); q.rotation.x = Math.PI / 2; q.position.y = 22; roof.add(q); } const tr = [], st = M("#414d69"); for (let x = -32; x <= 32; x += 8) { tr.push([[x, 20.6, -30], [x, 20.6, 30], 0.3], [[x, 18.8, -30], [x, 18.8, 30], 0.22]); for (let z = -30; z < 30; z += 5) tr.push([[x, 18.8, z], [x, 20.6, z + 2.5], 0.12], [[x, 20.6, z + 2.5], [x, 18.8, z + 5], 0.12]); } [-20, -8, 8, 20].forEach(z => tr.push([[-34, 19.6, z], [34, 19.6, z], 0.2])); bars(roof, tr, st);
    const ca = [], la = []; for (let x = -16; x <= 16; x += 4) [-7.4, 7.4].forEach(z => { ca.push([x, 17.4, z, 2.6, 0.5, 0.9]); la.push([x, 17.12, z, 2.3, 0.06, 0.7]); }); inst(roof, ca, M("#141a26")); inst(roof, la, B(new T.Color(4, 4, 4.3), {}, 0.97)); inst(roof, [[0, 17.7, -7.4, 36, 0.14, 0.5], [0, 17.7, 7.4, 36, 0.14, 0.5], ...[-13, 13].flatMap(x => [-4, 4].map(z => [x, 15.6, z, 1, 2.2, 1]))], M("#1a2130"));
    // vlajky: velká státní nad ochozem, prapory mistrů
    const flag = (w, h, d) => { const cv = canvas(384, Math.round(384 * h / w)); d(cv.getContext("2d"), cv.width, cv.height); return L("#ffffff", { map: tex(cv), side: T.DoubleSide }); }, cz = (c, w, h) => { c.fillStyle = "#f4f6fa"; c.fillRect(0, 0, w, h / 2); c.fillStyle = "#c8202f"; c.fillRect(0, h / 2, w, h / 2); c.fillStyle = "#12407e"; c.beginPath(); c.moveTo(0, 0); c.lineTo(w / 2, h / 2); c.lineTo(0, h); c.fill(); }, hang = (n, w, h, x, y, z, ry, m) => { const q = new T.Mesh(new T.PlaneGeometry(w, h), m); q.position.set(x, y, z); q.rotation.y = ry; grp[n].add(q); }; const fm = flag(6, 4, cz); [["gal", 0, 14, -14.5, 0], ["right", 24, 14, 0, -Math.PI / 2], ["left", -24, 14, 0, Math.PI / 2]].forEach(([n, x, y, z, ry]) => hang(n, 7.2, 4.8, x, y, z, ry, fm)); ["1", "2", "3", "4", "5", "6"].forEach((s, i) => { const m = flag(1.8, 3.4, (c, w, h) => { c.fillStyle = i % 2 ? "#c8202f" : "#12407e"; c.fillRect(0, 0, w, h); c.strokeStyle = "#ffd23a"; c.lineWidth = w * 0.05; c.strokeRect(w * 0.05, w * 0.05, w * 0.9, h - w * 0.1); c.fillStyle = "#ffffff"; c.textAlign = "center"; c.textBaseline = "middle"; c.font = Math.round(w * 0.2) + "px " + FN; c.fillText("MISTŘI", w / 2, h * 0.2); c.fillText("SVĚTA", w / 2, h * 0.33); c.fillStyle = "#ffd23a"; c.font = Math.round(w * 0.5) + "px " + FN; c.fillText("★", w / 2, h * 0.66); }), x = (i < 3 ? -17 + i * 4 : 9 + (i - 3) * 4); hang("gal", 1.8, 3.4, x, 14.4, -14.5, 0, m); });
    Q.logo("right", HX0 + 9.6, 3.2, 0, -Math.PI / 2, 0.01); [-4.6, 4.6].forEach(z => K.board(grp.right, 24.5, 14, z * 1.75, -Math.PI / 2, 5.4));
    return Q.done({ roof, over: roof, low: false, open: false, fl: ["far", "far", "right"] });
}

/* ---------- zápis hřišť k týmům: okolí, povrch, světlo, reklamy ---------- */
const TF1 = [1.75, -(HZ + 1.38), 0.56, 0], TF2 = [2.1, -(HZ + 1.7), 0.58, -0.3], GREY = { ts: 11.25, seam: "rgba(30,38,50,.18)", sec: 112.5, red: "#d62f3c", blue: "#2f86cf", bw: 6, cw: 5, circ: "#c9323e", crease: "#d62f3c", cfill: "rgba(60,150,225,.75)" };
const FL_JI2 = { c: ["#8db0c0", "#9bbcc9", "#86a9ba"], ts: 11.25, seam: "rgba(40,110,150,.14)", secs: ["#3283be", 1.5, 112.5], tape: "#2f95d8", red: "#cf4148", cred: "#cf9196", blue: "#3558a6", bw: 8, cw: 12, circ: "#8d6f78", crease: "#cf6a70", cfill: "rgba(110,180,220,.4)", logo: 118, disk: "#a9b7be", ring: "#15803d", panel: ["JIHLAVA", "#cb8388"] };
const rink = (key, build, o, ads, fl) => Object.assign({ key, build, cap: "#eef2f5", sky: "#e1ebf6", gnd: "#7d8a78", sun: "#fff6ea", lt: { h: 1.4, s: 1.08 }, tf: TF1, ads: adSet(...ads), floor: club(Object.assign({ dim: 0.24 }, GREY, fl)) }, o);
Object.assign(ARENAS["SK Jihlava"], { build: buildJihlava2, floor: club(FL_JI2), lt: { h: 1.5, s: 0.9 }, sky: "#e6ecf1", gnd: "#8a8f86", tf: TF1 }); Object.assign(ARENAS["HBC Flyers Jihlava"], { build: buildJihlava2, floor: club(Object.assign({}, FL_JI2, { ring: "#f97316" })), lt: { h: 1.5, s: 0.9 }, sky: "#e6ecf1", gnd: "#8a8f86", tf: TF1 });
Object.assign(ARENAS, {
    "Nedělní Odreagování": Object.assign({}, ARENAS["SK Jihlava"], { key: "nod", ads: adSet("NEDĚLNÍ ODREAGOVÁNÍ", "#14532d", "#a3e635", "PO ZÁPASE NA JEDNO!"), floor: club(Object.assign({}, FL_JI2, { ring: "#4d9a1f" })) }),
    "HBC Kladno": rink("kla", buildKladno, { gnd: "#66785f", tf: TF2 }, ["HBC KLADNO", "#0f2d4a", "#ffffff", "KLADNO DO TOHO!"], { c: ["#89a5ba", "#95b1c4", "#83a0b5"], ts: 15, red: "#d8394a", blue: "#2f86d8", bw: 7, logo: 140, disk: "#a9b5be", ring: "#0f3d5c" }),
    "HBC Pardubice": rink("pce", buildPardubice, { sky: "#e8eef3", lt: { h: 1.5, s: 0.95 } }, ["HBC PARDUBICE", "#1f4fa8", "#ffffff", "PARDUBICE! PARDUBICE!"], { c: ["#6f757b", "#7a8086", "#6a7076"], dots: 1, red: "#e0453c", blue: "#2596e0", bw: 9, cw: 5, logo: 136, ring2: "#1f4fa8" }),
    "HC Kert Park Praha": rink("ker", buildKert, { cap: "#1b3f9c" }, ["HC KERT PARK PRAHA", "#1b2f7a", "#ffe21a", "KERT DO TOHO!"], { c: ["#1c70b0", "#2880c2", "#196aaa"], ts: 15, seam: "rgba(200,230,255,.12)", red: "#d8394a", blue: "#173a94", circ: "#d8394a", cfill: "rgba(255,255,255,.22)", logo: 132, ring2: "#ffe21a" }),
    "HBC Hradec Králové 1988": rink("hra", buildHradec, { cap: "#b81f2c", tf: TF2, sun: "#ffefd8" }, ["HBC HRADEC KRÁLOVÉ", "#17191d", "#ffffff", "PIRÁTI NA PALUBU!"], { c: ["#565b6c", "#616678", "#525767"], red: "#d42436", logo: 140, ring2: "#c58a3a" }),
    "HBC Svítkov Stars Pardubice": rink("svi", buildSvitkov, { cap: "#8d4a44", sky: "#dfe7ee", lt: { h: 1.45, s: 0.8 } }, ["SVÍTKOV STARS", "#17191d", "#ffffff", "HVĚZDY DO TOHO!"], { c: ["#2689ad", "#3297bb", "#2283a6"], ts: 15, seam: "rgba(10,60,90,.16)", sec: 0, red: "#d8394a", blue: "#1d4f9c", cfill: "rgba(255,255,255,.24)", logo: 146, disk: "#9aa5ab", ring: "#17191d" }),
    "SK Kelti 2008": rink("kel", buildKelti, { sky: "#e4eaee", lt: { h: 1.5, s: 0.92 } }, ["SK KELTI 2008", "#1d4fa0", "#ffffff", "KELTI! KELTI!"], { c: ["#7a7f82", "#858a8d", "#757a7d"], sec: 150, red: "#d92c48", blue: "#3fa4d8", bw: 10, cw: 10, circ: "#b52f45", crease: "#b52f45", logo: 138, ring2: "#1f5fb0" }),
    "Elba DDM Ústí nad Labem": rink("unl", buildUsti, { sun: "#fff3dc" }, ["ELBA ÚSTÍ NAD LABEM", "#1d2a6b", "#ff8a3c", "ELBA DO TOHO!"], { c: ["#82898f", "#8d949a", "#7d848a"], ts: 15, red: "#dc3c3c", blue: "#3f9fd8", bw: 7, logo: 140, ring2: "#f26a21" }),
    "HBC Tygři Mladá Boleslav": rink("mlb", buildBoleslav, { gnd: "#8c8a70", sun: "#fff0d6" }, ["HBC TYGŘI", "#17191d", "#ff9a3c", "TYGŘI, TRHEJTE!"], { c: ["#686e72", "#73797d", "#63696d"], sec: 150, blue: "#5fb2dc", bw: 9, cfill: "rgba(60,185,225,.8)", logo: 142, ring2: "#f08a24" }),
    "TJ Blatná Datels": rink("bla", buildBlatna, {}, ["TJ BLATNÁ DATELS", "#0f6b3c", "#ffffff", "DATLOVÉ, KLOVAT!"], { c: ["#86a0af", "#92acba", "#819baa"], ts: 15, red: "#d8394a", blue: "#2f7fc4", logo: 138, ring2: "#15803d" }),
    "HBC Třinec": rink("tri", buildTrinec, {}, ["HBC TŘINEC", "#0f6b4c", "#ffffff", "TŘINEC! TŘINEC!"], { c: ["#70757a", "#7a7f83", "#6b7074"], ts: 22.5, seam: "rgba(0,0,0,0)", sec: 0, gran: 1, blue: "#3f8fd6", bw: 7, circ: "#3f8fd6", logo: 140, ring2: "#0f6b4c" }),
    "HBC Hodonín": rink("hod", buildHodonin, { sky: "#e6ebec", lt: { h: 1.5, s: 0.9 } }, ["HBC HODONÍN", "#1f3f9a", "#ffffff", "HODONÍN DO TOHO!"], { c: ["#4c5156", "#565b60", "#484d52"], ts: 22.5, seam: "rgba(0,0,0,0)", sec: 0, gran: 1, blue: "#3b86cc", logo: 132, disk: "#a3abb2", ring: "#2b4a9f" }),
    "HBK Kyjov": rink("kyj", buildKyjov, { cap: "#2c5fb4", sky: "#ece8da", gnd: "#75745c", sun: "#fff1d4", lt: { h: 1.4, s: 0.95 } }, ["HBK KYJOV", "#23388c", "#ffd23a", "KYJOV! KYJOV!"], { c: ["#83878a", "#8e9294", "#7e8285"], sec: 75, blue: "#2f86cf", bw: 5, cw: 5, logo: 146, disk: "#9ba5ad", ring: "#23388c" }),
    "SK Sudoměřice": rink("sud", buildSudomerice, { sky: "#e6ecef", gnd: "#83906c", lt: { h: 1.45, s: 0.92 } }, ["SK SUDOMĚŘICE", "#2f9140", "#ffffff", "SUDY SE VALÍ!"], { c: ["#4b4f54", "#555a5f", "#474b50"], ts: 22.5, seam: "rgba(0,0,0,0)", sec: 0, gran: 1, wet: 1, red: "#d62f3c", blue: "#4aa8dc", bw: 8, logo: 138, ring2: "#2f9140" }),
    "JVSK Slza Okříšky": rink("okr", buildOkrisky, { cap: "#8fb9dc", sky: "#e8eef2", lt: { h: 1.5, s: 0.9 } }, ["SLZA OKŘÍŠKY", "#b92b2f", "#ffffff", "SOUPEŘ BUDE BREČET!"], { c: ["#8c959b", "#979fa5", "#879096"], blue: "#2f55b4", bw: 9, logo: 136, ring2: "#b92b2f" }),
    "HBK Bulldogs Brno": rink("bul", buildBrno, { sun: "#fff4de" }, ["HBK BULLDOGS BRNO", "#17191d", "#ffffff", "BULDOCI, KOUSAT!"], { c: ["#7f868d", "#8a9198", "#7a8188"], sec: 75, red: "#cf2f48", blue: "#2c8ee0", bw: 9, cw: 11, logo: 136, disk: "#a5aeb6", ring: "#17191d" }),
    "Eagles Brno": rink("eag", buildBrno, { sun: "#fff4de" }, ["EAGLES BRNO", "#17191d", "#ffe21a", "ORLI, VZHŮRU!"], { c: ["#7f868d", "#8a9198", "#7a8188"], sec: 75, red: "#cf2f48", blue: "#2c8ee0", bw: 9, cw: 11, logo: 168, disk: "#39424b", ring: "#e8cf12" }),
    "Česko": rink("cze", buildCesko, { cap: "#c8202f", out: "#20283c", sky: "#e3ebff", gnd: "#4a5674", sun: "#fffaf2", lt: { h: 1.2, s: 1 }, tf: undefined }, ["ČESKO", "#12407e", "#ffffff", "ČEŠI, DO TOHO!"], { c: ["#8398b0", "#8fa3ba", "#7e93ac"], ts: 15, sec: 0, red: "#d8303c", blue: "#1f4fa8", bw: 8, cw: 8, circ: "#d8303c", logo: 124, cr: 88, ring2: "#12407e" }),
    "HBC Chopped Krasavci": rink("cho", buildKrasavci, { cap: "#7cc7ff", sky: "#c9c4f0", gnd: "#6a5a86", sun: "#ffc09a", lt: { h: 1.25, s: 1 } }, ["CHOPPED KRASAVCI", "#1a2036", "#9fd4ff", "MŇAU! MŇAU! MŇAU!"], { c: ["#2b3a60", "#34456f", "#27355a"], ts: 22.5, seam: "rgba(140,200,255,.14)", sec: 0, paw: "rgba(150,205,255,.2)", red: "#ff5d8f", blue: "#6fbdf5", circ: "#8fd0ff", crease: "#8fd0ff", cfill: "rgba(120,190,255,.3)", logo: 146, ring2: "#8fd0ff" })
});

/* ---------- tribuny a diváci ---------- */
function personGeo() {
    const parts = [
        [new T.CapsuleGeometry(0.17, 0.3, 3, 7).scale(1.25, 1, 0.85).translate(0, 0.62, 0), 0],
        [new T.SphereGeometry(0.115, 8, 6).translate(0, 1.08, 0.01), 1], [new T.SphereGeometry(0.125, 8, 5, 0, 7, 0, 1.45).translate(0, 1.1, -0.015), 3],
        [new T.BoxGeometry(0.36, 0.16, 0.42).translate(0, 0.36, 0.2), 4],
        [new T.CapsuleGeometry(0.05, 0.36, 2, 5).translate(-0.25, 1.06, 0.04), 2], [new T.CapsuleGeometry(0.05, 0.36, 2, 5).translate(0.25, 1.06, 0.04), 2], [new T.PlaneGeometry(0.66, 0.13, 4, 1).translate(0, 1.33, 0.07), 5]];
    const pos = [], nor = [], prt = [];
    parts.forEach(([g, id]) => { const q = g.index ? g.toNonIndexed() : g, p = q.attributes.position, n = q.attributes.normal; for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); prt.push(id); } });
    const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new T.Float32BufferAttribute(nor, 3)); g.setAttribute("aPart", new T.Float32BufferAttribute(prt, 1)); return g;
}
function buildStands() {
    const sc = R.scene, o = new T.Object3D(), person = personGeo(), r = rng(77);
    R.crowdU = { uPh: { value: 0 }, uE: { value: 0.1 } };
    const pm = new T.MeshLambertMaterial({ color: "#a9b0bd", side: T.DoubleSide });
    pm.onBeforeCompile = s => {
        s.uniforms.uPh = R.crowdU.uPh; s.uniforms.uE = R.crowdU.uE;
        s.vertexShader = "attribute float aPart; attribute float aPh; attribute float aSc; attribute vec3 aSkin; uniform float uPh; uniform float uE;\n" + s.vertexShader
            .replace("#include <color_vertex>", "#include <color_vertex>\n if (aPart > 4.5) vColor.xyz = mix(vColor.xyz, vec3(0.9), step(0.5, abs(position.x) * 3.1)); else if (aPart > 3.5) vColor.xyz = vec3(0.05, 0.06, 0.1); else if (aPart > 2.5) vColor.xyz = aSkin * 0.16; else if (aPart > 0.5 && aPart < 1.5) vColor.xyz = aSkin;")
            .replace("#include <begin_vertex>", `#include <begin_vertex>
                float up = smoothstep(0.35, 0.75, uE + sin(aPh * 7.0) * 0.28);
                if (aPart > 4.5) {      // šála: kolem krku, při radosti nad hlavou
                    vec3 nk = vec3(transformed.x * 0.4, 0.93 + (transformed.y - 1.33) * 0.8, 0.13); transformed = mix(nk, transformed, up) ; transformed.y += sin(uPh * 1.3 + aPh) * 0.05 * up; transformed = mix(vec3(0.0, 0.6, 0.0), transformed, aSc); }
                  if (aPart > 1.5 && aPart < 2.5) { transformed.y = mix(1.5 - transformed.y, transformed.y + sin(uPh * 1.3 + aPh) * 0.05, up); }
                transformed.y += max(0.0, sin(uPh + aPh)) * (0.015 + 0.2 * uE) ;
                transformed.x += sin(uPh * 0.35 + aPh * 3.0) * 0.025 * transformed.y;`);
    };
    const stepMat = new T.MeshStandardMaterial({ color: "#2c3749", roughness: 0.9 }), seatMat = new T.MeshLambertMaterial({ color: "#23509c" });
    R.stepMat = stepMat; R.seatMat = seatMat; R.crowdM = pm; const seatGeo = new T.BoxGeometry(0.42, 0.07, 0.36).translate(0, 0.28, 0.08);
    R.stands = {};
    [["far", 51, 9, HZ, 0], ["near", 51, 9, HZ, Math.PI], ["right", 25.5, 6, HX, -Math.PI / 2], ["left", 25.5, 6, HX, Math.PI / 2]].forEach(([name, L, rows, edge, rot]) => {
        // každá tribuna se staví jako "far" (kouká k +Z) a pak se otočí
        const grp = new T.Group(); grp.rotation.y = rot; sc.add(grp);
        const steps = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), stepMat, rows + 1), seats = [];
        for (let i = 0; i < rows; i++) {
            const y = 0.75 + i * 0.5, z = -(edge + 2 + i * 0.8);
            o.position.set(0, y / 2, z); o.scale.set(L, y, 0.8); o.rotation.set(0, 0, 0); o.updateMatrix(); steps.setMatrixAt(i, o.matrix);
            for (let x = -L / 2 + 0.4; x < L / 2 - 0.2; x += 0.56) { const aisle = Math.abs(((x + L / 2) % 8.5) - 4.2) < 0.45; if (!aisle) seats.push([x, y, z]); }
        }
        o.position.set(0, 0.72, -(edge + 1.56)); o.scale.set(L, 1.44, 0.08); o.updateMatrix(); steps.setMatrixAt(rows, o.matrix);
        for (let i = seats.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)), t = seats[i]; seats[i] = seats[j]; seats[j] = t; }   // promíchat, aby šel počet diváků plynule ubrat
        const sm = new T.InstancedMesh(seatGeo, seatMat, seats.length), pg = person.clone(), pe = new T.InstancedMesh(pg, pm, seats.length);
        const ph = new Float32Array(seats.length), skin = new Float32Array(seats.length * 3), tones = ["#f1c9a5", "#d9a77c", "#b9835a", "#f4d5b8"];
        o.scale.set(1, 1, 1);
        seats.forEach((s, i) => {
            o.position.set(s[0], s[1], s[2]); o.rotation.set(0, 0, 0); o.scale.setScalar(1); o.updateMatrix(); sm.setMatrixAt(i, o.matrix);
            o.position.x += (r() - 0.5) * 0.08; o.rotation.y = (r() - 0.5) * 0.5; o.scale.setScalar(0.94 + r() * 0.16); o.updateMatrix(); pe.setMatrixAt(i, o.matrix);
            ph[i] = r() * 6.283; R.c.set(tones[Math.floor(r() * 4)]).toArray(skin, i * 3); pe.setColorAt(i, R.c);
        });
        pg.setAttribute("aPh", new T.InstancedBufferAttribute(ph, 1)); pg.setAttribute("aSc", new T.InstancedBufferAttribute(ph.map(v => (v * 7.3) % 1 < 0.34 ? 1 : 0), 1)); pg.setAttribute("aSkin", new T.InstancedBufferAttribute(skin, 3));
        pe.frustumCulled = sm.frustumCulled = false; grp.add(steps, sm, pe);
        // světelný pás na zábradlí tribuny
        const led = new T.Mesh(new T.PlaneGeometry(L, 0.5), new T.MeshBasicMaterial({ color: new T.Color(1.35, 1.35, 1.35) })); led.position.set(0, 1.16, -(edge + 1.5)); grp.add(led);
        R.stands[name] = { grp, pe, seats, L, led, rot };
    });
}
function paintCrowd(A) {
    const r = rng(1234), k = [shown(A.colors[0].body), shown(A.colors[1].body)].map(arcLiten), neutral = ["#cbd5e1", "#475569", "#7c3f3f", "#e2e8f0", "#334155", "#4b6b57"];
    Object.values(R.stands).forEach(st => {
        if (st.pe) st.seats.forEach((s, i) => {
            const X = s[0] * Math.cos(st.rot) + s[2] * Math.sin(st.rot), team = Math.abs(X) < 2 ? (r() < 0.5 ? 0 : 1) : (X < 0 ? 0 : 1);
            st.pe.setColorAt(i, R.c.set(r() < (derbyOf(A) ? 0.12 : 0.36) ? neutral[Math.floor(r() * neutral.length)] : A.train && A.train.as ? arcLiten(shown(A.colors[Math.floor(r() * A.colors.length)].body)) : k[team]));
        });
        if (st.pe) st.pe.instanceColor.needsUpdate = true;
    });
}
function crowdCount() {
    const fill = clamp(R.match && R.match.hall ? R.match.hall.fill : 0.8, 0.15, 1);
    Object.values(R.stands).forEach(s => { if (!s.pe) return; s.pe.count = Math.round(s.seats.length * fill * QUAL[R.q].crowd); if (s.legs) s.legs.count = s.pe.count; });
}

/* ---------- kostka nad hřištěm a světelné pásy ---------- */
function buildCube() {
    R.cubeCv = canvas(512, 288); R.cubeTex = tex(R.cubeCv); R.cubeKey = "";
    const g = R.cube = new T.Group(); g.position.y = 8.5;
    const face = new T.MeshBasicMaterial({ map: R.cubeTex, color: new T.Color(1.4, 1.4, 1.4) }), dark = new T.MeshStandardMaterial({ color: "#0b101b", roughness: 0.5, metalness: 0.4 });
    g.add(new T.Mesh(new T.BoxGeometry(4.4, 2.3, 3.4), [face, face, dark, dark, face, face]));
    [-1.2, 1.35].forEach(y => { const m = new T.Mesh(new T.BoxGeometry(4.6, 0.16, 3.6), dark); m.position.y = y; g.add(m); });
    [[-2, -1.5], [2, -1.5], [-2, 1.5], [2, 1.5]].forEach(p => { const m = new T.Mesh(new T.CylinderGeometry(0.02, 0.02, 2.2), dark); m.position.set(p[0], 2.4, p[1]); g.add(m); });
    R.scene.add(g);
    R.ledCv = canvas(2048, 64); R.ledTex = tex(R.ledCv, true); R.ledKey = "";
    Object.values(R.stands).forEach(s => {
        const uv = s.led.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * s.L / 16);   // 2048×64 px = pás 16 × 0,5 m
        s.led.material.map = R.ledTex; s.led.material.needsUpdate = true;
    });
}
function updateBoards2D(A) {
    const goal = A.state === "goal" || A.state === "replay", gs = Math.max(0, A.clock) / ARC.PER * 900;
    const tm = String(Math.floor(gs / 60)).padStart(2, "0") + ":" + String(Math.floor(gs % 60)).padStart(2, "0"), a0 = db.teams[A.teams[0]].abbr, a1 = db.teams[A.teams[1]].abbr;
    const key = [tm, A.score, arcPerTxt(A), goal && A.state].join("|");
    if (A.train && A.train.as) asCube(A, R.cubeCv.getContext("2d")); else if (key !== R.cubeKey) {
        R.cubeKey = key; const c = R.cubeCv.getContext("2d"), W = 512, H = 288;
        c.fillStyle = "#05080f"; c.fillRect(0, 0, W, H); c.textAlign = "center"; c.textBaseline = "alphabetic";
        if (A.state === "goal" || A.train) { c.fillStyle = "#facc15"; c.font = (A.train ? "130px " : "200px ") + FN; c.fillText(A.train ? A.train.lab || "TRÉNINK" : "GÓL!", W / 2, A.train ? 190 : 215, 480); }
        else {
            [[a0, A.score[0], 110, A.colors[0]], [a1, A.score[1], W - 110, A.colors[1]]].forEach(([ab, sc, x, k]) => {
                c.fillStyle = k.body; c.fillRect(x - 90, 14, 180, 58); c.strokeStyle = "rgba(255,255,255,.5)"; c.lineWidth = 3; c.strokeRect(x - 90, 14, 180, 58);
                c.fillStyle = kitLum(k.body) > 0.55 ? "#0f172a" : "#fff"; c.font = "52px " + FN; c.fillText(ab, x, 62); c.fillStyle = "#fff"; c.font = "150px " + FN; c.fillText(String(sc), x, 200);
            });
            c.fillStyle = "#fbbf24"; c.font = "66px " + FN; c.fillText(tm, W / 2, 266); c.fillStyle = "#94a3b8"; c.font = "28px " + FN; c.fillText(arcPerTxt(A), W / 2, 130);
        }
        R.cubeTex.needsUpdate = true;
    }
    const lk = [A.score, A.state === "goal", A.per, A.state === "walk", A.state === "cup", !!A.train, A.train && A.train.led && A.train.led[1]].join("|");
    if (lk !== R.ledKey) {
        R.ledKey = lk; const c = R.ledCv.getContext("2d"), on = A.state === "goal";
        c.fillStyle = on ? "#3b0a0a" : "#04070e"; c.fillRect(0, 0, 2048, 64); c.textBaseline = "middle"; c.textAlign = "center"; c.font = "52px " + FN;
        const msg = A.train ? A.train.led || ["TRÉNINK", A.teams[0].toUpperCase(), "TRÉNINK", A.teams[0].toUpperCase()] : A.state === "cup" && A.cup ? [A.cup.lg === 2 ? "VÍTĚZ 1. LIGY" : "MISTŘI EXTRALIGY", A.teams[A.cup.ti].toUpperCase(), A.cup.lg === 2 ? "VÍTĚZ 1. LIGY" : "MISTŘI EXTRALIGY", A.teams[A.cup.ti].toUpperCase()] : on ? ["GÓL!", "GÓL!", "GÓL!", "GÓL!"] : A.state === "walk" ? ["VÍTEJTE", A.teams[A.homeTi].toUpperCase(), (derbyOf(A) ? A.derby.nm.toUpperCase() : "NÁSTUP TÝMŮ"), A.teams[1 - A.homeTi].toUpperCase()] : [a0 + "  " + A.score[0] + " : " + A.score[1] + "  " + a1, teamChant(A.h), derbyOf(A) ? A.derby.nm.toUpperCase() : "HOKEJBAL", "DIVÁKŮ " + (A.hall ? A.hall.att : "")], col = on ? ["#fde047", "#ffffff"] : ["#fde047", "#4ade80", "#38bdf8", "#f472b6"];
        msg.forEach((t, i) => { c.fillStyle = col[i % col.length]; c.fillText(String(t), 256 + i * 512, 35, 480); });
        R.ledTex.needsUpdate = true;
    }
}

/* ---------- míček ---------- */
// potisk podle skutečného míčku: nápis do oblouku, K s šikmou čarou, 15° a TOUR
function ballPrint(c, x, y, r) {
    c.save(); c.translate(x, y); c.scale(r / 100, r / 100); c.fillStyle = c.strokeStyle = "#1c0a14"; c.textAlign = "center"; c.textBaseline = "middle"; c.font = "bold 21px Arial, sans-serif";
    [..."KNAPPER OFFICIAL"].forEach((s, i, a) => { const w = -3.42 + i * 2.4 / (a.length - 1); c.save(); c.rotate(w + Math.PI / 2 - 0.02); c.translate(0, -88); c.fillText(s, 0, 0); c.restore(); });
    c.lineJoin = "miter"; c.lineWidth = 6; c.beginPath(); [[-22, -38], [2, -38], [-8, -4], [34, -38], [58, -38], [14, 4], [34, 46], [8, 46], [-8, 16], [-20, 46], [-46, 46]].forEach((q, i) => c[i ? "lineTo" : "moveTo"](q[0] - 12, q[1])); c.closePath(); c.stroke();
    [[17, "#ff6410"], [5, "#1c0a14"]].forEach(([w, k]) => { c.lineWidth = w; c.strokeStyle = k; c.beginPath(); c.moveTo(-66, 76); c.lineTo(62, -66); c.stroke(); }); c.font = "bold 34px Arial, sans-serif"; c.fillText("15°-", 70, 12); c.font = "bold 22px Arial, sans-serif"; c.fillText("TOUR", 28, 72); c.restore();
}
// Míček má ve hře pevnou velikost 16 cm (skutečných 7 cm nebylo vidět). Zvětší se jen při hodně vzdálené kameře shora.
function ballZoom(x, y, z) { const H = R.h || 800, d = Math.hypot(R.cam.position.x - x, R.cam.position.y - y, R.cam.position.z - z); return Math.max(1, clamp(Math.min(H, (R.w || 1280) * 0.75) * 0.011, 6, 15) * 2 * d * Math.tan(R.cam.fov * Math.PI / 360) / H / (2 * BR)); }
function updateBall(A) {
    const b = R.ball.position, P = A.puck, k = P.owner && P.owner.goalie ? 1 : ballZoom(b.x, b.y, b.z), s = k, far = Math.hypot(R.cam.position.x - b.x, R.cam.position.y - b.y, R.cam.position.z - b.z); R.ball.scale.setScalar(s); if (s > 1) b.y += BR * (s - 1);
    const on = /^(play|so|faceoff|replay|goal|stop|pause)$/.test(A.state) && far > 6 && !A.cele; R.halo.visible = on; if (!on) return; R.halo.position.copy(b); R.halo.scale.setScalar(2 * BR * s * 2.6); R.halo.material.opacity = clamp((far - 6) / 3, 0, 1);
}
function buildHalo() {      // bílý obrys s tmavým lemem: je vidět na světlém i tmavém povrchu a prosvítá i přes hráče
    const cv = canvas(128, 128), c = cv.getContext("2d"), g = c.createRadialGradient(64, 64, 26, 64, 64, 64); g.addColorStop(0, "rgba(255,106,19,.6)"); g.addColorStop(1, "rgba(255,106,19,0)"); c.fillStyle = g; c.fillRect(0, 0, 128, 128);
    c.globalCompositeOperation = "destination-out"; c.beginPath(); c.arc(64, 64, 25, 0, 7); c.fill(); c.globalCompositeOperation = "source-over"; c.strokeStyle = "rgba(20,6,14,.75)"; c.lineWidth = 3; c.beginPath(); c.arc(64, 64, 33, 0, 7); c.stroke(); c.strokeStyle = "#ffffff"; c.lineWidth = 6; c.beginPath(); c.arc(64, 64, 28.5, 0, 7); c.stroke();
    R.halo = new T.Sprite(new T.SpriteMaterial({ map: tex(cv), transparent: true, depthTest: false, depthWrite: false, toneMapped: false })); R.halo.renderOrder = 5; R.halo.visible = false; R.scene.add(R.halo);
}
function buildBall() {
    buildHalo();
    const cv = canvas(1024, 512), c = cv.getContext("2d"); c.fillStyle = "#ff6410"; c.fillRect(0, 0, 1024, 512); [256, 768].forEach(x => ballPrint(c, x, 256, 112));
    R.ball = new T.Mesh(new T.SphereGeometry(BR, 24, 16), new T.MeshStandardMaterial({ map: tex(cv), roughness: 0.5, emissive: "#ffffff", emissiveMap: tex(cv), emissiveIntensity: 0.45 }));
    R.ball.castShadow = true; R.scene.add(R.ball); R.ballPos = new T.Vector3(); R.ballPrev = new T.Vector3();
}
// Hra má jen plochu (x, y). Výška letu je proto čistě vizuální: zvednutá střela, jinak se míček kutálí.
function ballHeight(A) {
    const P = A.puck, r = BR; if (A.state === "replay") { const m = replayMeta(A); return m ? m.y : r; } if (P.owner) return r;
    const sp = Math.hypot(P.vx, P.vy), t = A.time - (P.shotT === undefined ? -9 : P.shotT);
    if (P.hi && P.hi === P.shotT && P.vx * P.hiD > 0) {      // střela nahoru: u branky má výšku P.hz (1 = břevno), za ní padá
        const gx = P.hiD > 0 ? ARC.GR : ARC.GL, k = (P.x - P.sx) / ((gx - P.sx) || 1), top = P.hz * GOALH;
        return k <= 1 ? r + (top - r) * Math.sin(Math.PI / 2 * clamp(k, 0, 1)) : Math.max(r, top - (P.x - gx) * P.hiD * S * 0.25);
    }
    if (P.airT > 0) return r + 0.75 * Math.sin(Math.PI * clamp(P.airT / 0.5, 0, 1));
    if (P.shotBy && t < 0.75 && sp > 300) return r + 0.4 * Math.sin(Math.PI * clamp(t / 0.75, 0, 1));
    return r;
}

/* ---------- značky na podlaze: ovládaný hráč, cíl přihrávky, nabíjení ---------- */
function buildMarkers() {
    const g = new T.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2); R.marks = [];
    for (let i = 0; i < 16; i++) {
        const m = new T.Mesh(g, new T.ShaderMaterial({
            transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
            uniforms: { uCol: { value: new T.Color() }, uOp: { value: 1 }, uLine: { value: 0 }, uProg: { value: 1 }, uLen: { value: 1 }, uW: { value: 0.12 }, uFill: { value: 0 }, uT: { value: 0 } },
            vertexShader: "varying vec2 vP; void main(){ vP = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
            fragmentShader: `varying vec2 vP; uniform vec3 uCol; uniform float uOp, uLine, uProg, uLen, uW, uFill, uT;
                void main(){ float a;
                    if (uLine > 0.5) { float s = fract((vP.x * 0.5 + 0.5) * uLen / 0.52 - uT * 2.3); a = smoothstep(0.0, 0.08, s) * smoothstep(0.55, 0.47, s) * smoothstep(1.0, 0.5, abs(vP.y)); }
                    else { float r = length(vP), w = fwidth(r) * 1.5; a = smoothstep(1.0, 1.0 - w, r) * smoothstep(1.0 - uW - w, 1.0 - uW, r);
                        float an = atan(vP.y, vP.x) / 6.28319; an = fract(0.25 - an); a *= step(an, uProg); a = max(a, uFill * step(r, 1.0)); }
                    gl_FragColor = vec4(uCol, a * uOp);
                    #include <tonemapping_fragment>
                    #include <colorspace_fragment>
                }`
        })); m.renderOrder = 2; m.visible = false; R.scene.add(m); R.marks.push(m);
    }
}
function mark(x, y, r, col, op, o) {
    const m = R.marks[R.mi++]; if (!m) return null; const u = m.material.uniforms, w = toWorld(x, y, 0.015 + R.mi * 0.001);
    m.visible = true; m.position.set(w.x, w.y, w.z); m.rotation.y = 0; m.scale.set(r * 2 * S, 1, r * 2 * S);
    u.uCol.value.set(col); u.uOp.value = op; u.uLine.value = 0; u.uProg.value = o && o.prog !== undefined ? o.prog : 1; u.uW.value = o && o.w || 0.12; u.uFill.value = o && o.fill || 0; return m;
}
function dash(x1, y1, x2, y2, col, op) {
    const m = mark((x1 + x2) / 2, (y1 + y2) / 2, 1, col, op); if (!m) return; const L = Math.hypot(x2 - x1, y2 - y1) * S, u = m.material.uniforms;
    m.scale.set(L, 1, 0.11); m.rotation.y = -Math.atan2(y2 - y1, x2 - x1); u.uLine.value = 1; u.uLen.value = L; u.uT.value = R.match.time;
}
function updateMarkers(A) {
    R.mi = 0; const P = A.puck, live = A.state !== "replay" && A.state !== "stars" && A.state !== "stats" && A.state !== "intro" && A.state !== "walk" && A.state !== "tv" && A.state !== "end" && A.state !== "cup" && !A.cele && !A.svShow; markTrain(A);
    if (live && R.ballPos.y < 0.3 && !P.owner && !(A.train && A.train.nob)) mark(R.ballPos.x / S + ARC.CX, R.ballPos.z / S + ARC.CY, 11 + 1.5 * Math.sin(A.time * 9), "#ff6a13", 0.8, { w: 0.14, fill: 0.14 });      // kroužek na zemi ho pomáhá najít
    if (live) A.T.forEach((TT, ti) => {
        const s = arcCtl(ti); if (!arcHumT(ti) || !s) return; const p = roundCorner(s.x, s.y, 12), col = ti ? "#38bdf8" : "#facc15";
        mark(p.x, p.y, 21 * (1 + Math.sin(A.time * 7) * 0.05), col, 0.95, { w: 0.14, fill: 0.14 });
        const wd = A.wd && A.wd[ti]; if (wd && wd.s === s) { const k = clamp((wd.t - 0.1) / 0.7, 0.04, 1); mark(p.x, p.y, 27, k >= 1 ? "#fde047" : "#f97316", 1, { prog: k, w: 0.15 }); }
        const ph = A.ph && A.ph[ti]; if (ph) mark(p.x, p.y, 26, "#fde047", 1, { prog: Math.min(1, ph.t / 0.45), w: 0.13 });
        if (A.bap && A.bapAsk && A.time < A.bapAsk.t) mark(p.x, p.y, 29 + Math.sin(A.time * 14) * 2.5, "#facc15", 0.9, { w: 0.08 });
    });
    if (live && A.aimPt && A.time - A.aimPt.t < 0.8 && A.time >= A.aimPt.t) { const k = 1 - (A.time - A.aimPt.t) / 0.8; mark(A.aimPt.x, A.aimPt.y, 8 + 7 * (1 - k), "#fde047", 0.95 * k, { w: 0.22, fill: 0.3 * k }); }      // místo, kam hráč mířil
    const o = P.owner;
    if (o && A.state === "play" && arcHumT(o.ti)) {       // stejná nápověda přihrávky jako ve 2D
        const T0 = A.T[o.ti], iv = arcInputVec(o.ti), im = Math.hypot(iv.x, iv.y), gk = !!o.goalie;
        const hint = im > 0.1 ? { x: iv.x / im, y: iv.y / im } : (gk ? { x: T0.dir, y: 0 } : { x: o.fx, y: o.fy });
        const pk = gk && im <= 0.1 ? arcGoaliePick(o, T0, false) : arcPickDir(o, T0, hint), pul = 0.5 + 0.5 * Math.sin(A.time * 8);
        if (gk) T0.sk.forEach(m => mark(m.x, m.y, 17, "#facc15", 0.3 + 0.2 * pul));
        if (pk) { dash(o.x, o.y, pk.x, pk.y, "#ffffff", 0.75); mark(pk.x, pk.y, 19 + 2 * pul, "#22c55e", 1, { w: 0.15, fill: 0.2 }); }
        else dash(o.x + hint.x * 20, o.y + hint.y * 20, o.x + hint.x * 130, o.y + hint.y * 130, "#facc15", 0.7);
    }
    for (let i = R.mi; i < R.marks.length; i++) R.marks[i].visible = false;
}

/* ---------- částice ----------
   Všechny efekty kreslí jedna sada čtverců na jedno vykreslení: 0 jiskra/záře, 1 prach, 2 konfety, 3 kruh na podlaze, 4 stín pod postavou.
   Výbuchy a kruhy vymýšlí hra (arc.parts), tady dostanou jen výšku a prostor. */
const FXN = 900;
function buildFx() {
    const q = new T.PlaneGeometry(2, 2), g = new T.InstancedBufferGeometry(); g.index = q.index; g.setAttribute("position", q.attributes.position);
    R.fxA = ["aP", "aC", "aK"].map(n => { const a = new T.InstancedBufferAttribute(new Float32Array(FXN * 4), 4); a.setUsage(T.DynamicDrawUsage); g.setAttribute(n, a); return a; });
    const m = R.fx = new T.Mesh(g, new T.ShaderMaterial({
        transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
        vertexShader: `attribute vec4 aP, aC, aK; varying vec2 vP; varying vec4 vC; varying float vK;
            void main(){ vP = position.xy; vC = aC; vK = aK.x; float s = sin(aK.y), c = cos(aK.y); vec2 q = position.xy; vec4 mv;
                if (aK.x < 1.5) { mv = modelViewMatrix * vec4(aP.xyz, 1.0); mv.xy += q * aP.w; }
                else if (aK.x < 2.5) { vec3 p = vec3(q.x * 0.6, q.y, 0.0); p = vec3(p.x, p.y * c, p.y * s); float a = sin(aK.z), b = cos(aK.z); p = vec3(p.x * b + p.z * a, p.y, p.z * b - p.x * a); mv = modelViewMatrix * vec4(aP.xyz + p * aP.w, 1.0); }
                else mv = modelViewMatrix * vec4(aP.xyz + vec3(q.x, 0.0, -q.y) * aP.w, 1.0);
                gl_Position = projectionMatrix * mv; }`,
        fragmentShader: `varying vec2 vP; varying vec4 vC; varying float vK;
            void main(){ float r = length(vP), a = vC.a, k = 1.0; vec3 col = vC.rgb;
                if (vK < 0.5) { a *= pow(max(0.0, 1.0 - r), 2.0); col *= 2.6; k = 0.0; }
                else if (vK < 1.5) a *= smoothstep(1.0, 0.1, r);
                else if (vK < 2.5) { if (!gl_FrontFacing) col *= 0.6; }
                else if (vK < 3.5) a *= smoothstep(1.0, 0.93, r) * smoothstep(0.78, 0.9, r);
                else a *= smoothstep(1.0, 0.2, r);
                if (a < 0.004) discard; gl_FragColor = vec4(col, 1.0);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
                gl_FragColor = vec4(gl_FragColor.rgb * a, a * k); }`
    })); m.frustumCulled = false; m.renderOrder = 4; R.scene.add(m); R.parts = []; R.seen = new WeakSet(); R.cols = {};
}
const fxCol = s => R.cols[s] || (R.cols[s] = new T.Color(s[0] === "#" ? s : s.replace(/rgba?\(([^,]+),([^,]+),([^,)]+).*/, "rgb($1,$2,$3)")));
function fxAdd(k, x, y, z, vx, vy, vz, size, col, life, o) { if (R.parts.length < FXN - 60) R.parts.push(Object.assign({ k, x, y, z, vx, vy, vz, size, col: fxCol(col), life, max: life, g: 0, dr: 0, grow: 0, a: 1, rot: Math.random() * 6, vr: 0, tl: Math.random() * 6 }, o)); }
const DUST = { "#e2e8f0": 1, "#cbd5e1": 1, "#94a3b8": 1, "#e0f2fe": 1 };
function updateFx(A, dt) {
    const Q = QUAL[R.q], r = Math.random, live = A.state === "play" || A.state === "so" || A.state === "stop", near = A.lampX || 0; if (A.state !== R.fxS) { if (A.state === "replay" || A.state === "faceoff") R.parts = []; R.fxS = A.state; }
    if (dt > 0) {
        (A.parts || []).forEach(p => {
            if (R.seen.has(p)) return; R.seen.add(p); const w = toWorld(p.x, p.y), col = p.col || "#ffffff";
            if (p.type === "r") { fxAdd(3, w.x, 0.03, w.z, 0, 0, 0, 0.15, col, 0.5, { grow: p.size * S * 2.1, a: 0.9 }); return; }
            if (r() > Q.fx) return;
            if (live && DUST[col] && Math.hypot(p.vx, p.vy) < 160) fxAdd(1, w.x, 0.08, w.z, p.vx * S * 0.4, 0.25 + r() * 0.3, p.vy * S * 0.4, 0.07 + r() * 0.06, "#c9d6e6", 0.35 + r() * 0.3, { grow: 0.4, a: 0.16, dr: 2 });
            else if (live || A.state === "replay") fxAdd(0, w.x, A.post ? 0.3 + r() * 0.8 : Math.max(0.2, R.ballPos.y), w.z, p.vx * S * 0.7, 1 + r() * 2.5, p.vy * S * 0.7, (A.state === "replay" ? 0.02 : 0.045) + r() * 0.035, col, 0.25 + r() * 0.35, { g: 9, dr: 1.5 });
            else {      // gól: konfety od branky nahoru, ostatní výbuchy padají od stropu
                const at = Math.abs(p.x - near) < 60 || Math.abs(Math.abs(w.x) - GLX) < 0.5; fxAdd(2, w.x + (r() - 0.5) * (at ? 0.4 : 2), at ? 0.9 : 5.5 + r() * 2.5, w.z + (r() - 0.5) * (at ? 1 : 2), p.vx * S * 0.45, at ? 3 + r() * 5 : 0, p.vy * S * 0.45, 0.045 + r() * 0.035, col, at ? 2.2 + r() * 1.4 : 3 + r() * 1.5, { g: 5, dr: 1.4, vr: 5 + r() * 9, flut: 1 });
            }
        });
        // stopa za rychlým míčkem
        const b = R.ballPos, a = R.ballPrev, L = b.distanceTo(a), sp = L / dt, slow = A.state === "replay" && A.rp && A.rp.slow;
        if (L < 4 && (sp > 6 || (slow && sp > 4)) && !A.puck.owner) { const n = Math.min(14, Math.ceil(L / 0.09)), hot = clamp((sp - 15) / 20, 0.25, 1); for (let i = 0; i < n; i++) { const t = i / n; fxAdd(1, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t, 0, 0, 0, 0.1, hot > 0.7 ? "#ff9a45" : "#ff6a13", slow ? 0.4 : 0.3, { a: 0.35 + 0.3 * hot, grow: -0.06 }); } }
        // blesky foťáků v hledišti
        const ex = A.state === "goal" ? 26 : A.state === "walk" ? 20 : A.state === "replay" ? 5 : (A.exc || 0) > 0.7 ? 5 : 0.7; R.flT = A.train && !A.train.as ? 0 : (R.flT || 0) + dt * (A.state === "cup" ? 22 : ex) * Q.fx;
        while (R.flT > 1) { R.flT--; const ks = Object.keys(R.stands).filter(n => R.stands[n].pe), st = R.stands[ks[Math.floor(r() * ks.length)]]; if (!st.grp.visible) continue; const s = st.seats[Math.floor(r() * st.seats.length)], c = Math.cos(st.rot), n = Math.sin(st.rot); fxAdd(0, s[0] * c + s[2] * n, s[1] + 1.1, s[2] * c - s[0] * n, 0, 0, 0, 0.5 + r() * 0.4, "#eaf2ff", 0.09 + r() * 0.08, { a: 1 }); }
    }
    const [P, C, K] = R.fxA; let n = 0;
    const put = (k, x, y, z, s, c, a, rot, tl) => { const i = n++ * 4; P.array[i] = x; P.array[i + 1] = y; P.array[i + 2] = z; P.array[i + 3] = s; C.array[i] = c.r; C.array[i + 1] = c.g; C.array[i + 2] = c.b; C.array[i + 3] = a; K.array[i] = k; K.array[i + 1] = rot; K.array[i + 2] = tl; };
    if (!Q.shadow) { const bl = fxCol("#020814"); R.figs.forEach(f => { if (f.g.visible) put(4, f.g.position.x, 0.02, f.g.position.z, 0.62 + f.fall * 0.3, bl, 0.5, 0, 0); }); put(4, R.ballPos.x, 0.021, R.ballPos.z, 0.17 + R.ballPos.y * 0.15, bl, 0.5, 0, 0); }
    R.parts = R.parts.filter(p => {
        if (dt > 0) { p.life -= dt; if (p.life <= 0) return false; const f = Math.exp(-p.dr * dt); p.vx *= f; p.vz *= f; p.vy = p.vy * (p.flut ? f : 1) - p.g * dt; if (p.flut && p.vy < -1.5) p.vy = -1.5; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.size = Math.max(0.01, p.size + p.grow * dt); p.rot += p.vr * dt; if (p.y < 0.03 && p.k !== 3) { p.y = 0.03; p.vx = p.vz = p.vy = 0; if (p.flut) { p.vr = 0; p.rot = 1.57; } } }
        if (n < FXN) put(p.k, p.x, p.y, p.z, p.size, p.col, p.a * Math.min(1, p.life / p.max * (p.k === 2 ? 4 : 1.2)), p.rot, p.tl); return true;
    });
    R.fx.geometry.instanceCount = n; R.fx.visible = n > 0; R.fxA.forEach(a => { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; });
    // světla: maják při gólu zalije okolí branky, trefená tyč se rozzáří
    const on = A.state === "goal" && A.lampX, pul = on && Math.sin(A.time * 22) > -0.2 ? 1 : 0; R.goalLight.intensity = damp(R.goalLight.intensity, pul * 42, 24, dt || 0.016); if (on) R.goalLight.position.x = Math.sign(A.lampX - ARC.CX) * (GLX + 1.2);
    [-1, 1].forEach(d => { const h = A.post && Math.sign(A.post.x - ARC.CX) === d; R.goals[d].post.emissiveIntensity = h ? 1.6 * (1 - A.post.t / 0.9) : 0; });
    const e = R.postEl, sh = false; if (sh) { const q = project(A.post.x, A.post.y, 1.7); e.style.display = "block"; e.style.opacity = Math.min(1, (0.9 - A.post.t) * 3); const k = arcUiK.k; e.style.transformOrigin = "0 0"; e.style.transform = `translate(${(q.x - 35 * k).toFixed(1)}px,${(q.y - (40 + A.post.t * 22) * k).toFixed(1)}px) scale(${k.toFixed(3)})`; } else if (e.style.display !== "none") e.style.display = "none";
}
/* =====================================================================
   HRÁČI, BRANKÁŘI A ROZHODČÍ
   Každá postava je jedna hladká síť s kostrou. Model kouká k +X, Y je nahoru, +Z je jeho pravá strana.
   Síť je společná pro všechny hráče stejného typu, vlastní mají jen texturu (dres, jméno, číslo) a obličej.
   Textura 1024×1024:  trup (nahoře) | rukáv P, rukáv L, kalhoty, štulpny (uprostřed) | vzorník barev, maska, betony (dole)
   ===================================================================== */
const BONES = ["hip", "spn", "chs", "hed", "uaR", "faR", "haR", "uaL", "faL", "haL", "thR", "shR", "ftR", "thL", "shL", "ftL", "stk", "bld", "lap"];      // lap = prsty lapačky (kloub, kterým se zavírá)
const BI = {}; BONES.forEach((b, i) => BI[b] = i);
const SH = 0.205, HP = 0.095, L_UA = 0.28, L_FA = 0.25, L_HD = 0.07, L_TH = 0.43, L_SH = 0.41, STICK = 1.3;
const REST = { hip: [0, 0.96, 0], spn: [0, 1.08, 0], chs: [0, 1.27, 0], hed: [0, 1.53, 0], uaR: [0, 1.43, SH], faR: [0, 1.15, SH], haR: [0, 0.9, SH], uaL: [0, 1.43, -SH], faL: [0, 1.15, -SH], haL: [0, 0.9, -SH],
    thR: [0, 0.93, HP], shR: [0, 0.5, HP], ftR: [0, 0.09, HP], thL: [0, 0.93, -HP], shL: [0, 0.5, -HP], ftL: [0, 0.09, -HP], stk: [0, 0, 0], bld: [0, -STICK, 0], lap: [0, 0.9, -SH] };
const UV = { torso: [0, 0, 1024, 512], slR: [0, 512, 256, 256], slL: [256, 512, 256, 256], pants: [512, 512, 256, 256], sock: [768, 512, 256, 256], pad: [512, 768, 512, 256], blk: [0, 896, 512, 128], strap: [512, 768, 512, 64], gplate: [512, 832, 128, 128], gcuff: [640, 832, 128, 128] };      // betony a vyrážečka mají vlastní kresbu
const SW = ["skin", "glove", "shoe", "sole", "black", "helm", "white", "wood", "tape", "trim", "steel", "dark", "body", "gmain", "gacc", "glace"];   // políčka (gmain a gacc: u hráče dlaň a manžeta rukavice) vzorníku barev

/* ---------- stavba sítě ---------- */
function Geo3() { this.p = []; this.n = []; this.u = []; this.si = []; this.sw = []; this.idx = [[], [], [], []]; }
function swUV(name) { const i = SW.indexOf(name); return [((i % 8) * 64 + 32) / 1024, 1 - (768 + Math.floor(i / 8) * 64 + 32) / 1024]; }
Geo3.prototype.vert = function (p, n, u, b) {
    this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.u.push(u[0], u[1]);
    const w = [0, 0, 0, 0], k = [0, 0, 0, 0]; let s = 0; b.forEach(q => s += q[1]); b.forEach((q, i) => { k[i] = BI[q[0]]; w[i] = q[1] / s; }); this.si.push(...k); this.sw.push(...w);
    return this.p.length / 3 - 1;
};
// plášť z mřížky bodů f(i, j) -> { p, u, b }; normály se spočítají a na švu spojí. skip(i, j) vynechá políčko.
Geo3.prototype.grid = function (mat, nu, nv, f, closed, skip) {
    const P = [], N = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { P.push(f(i, j)); N.push([0, 0, 0]); }
    const at = (i, j) => j * (nu + 1) + i, tri = []; let vol = 0, mid = [0, 0, 0]; P.forEach(q => q.p.forEach((v, k) => mid[k] += v / P.length));
    const add = (a, b, c) => {
        const A = P[a].p, B = P[b].p, C = P[c].p, e = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], g = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
        const n = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]]; [a, b, c].forEach(v => n.forEach((q, k) => N[v][k] += q));
        const r = P[a].o || mid; vol += n[0] * (A[0] - r[0]) + n[1] * (A[1] - r[1]) + n[2] * (A[2] - r[2]); tri.push([a, b, c]);
    };
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { if (skip && skip(i, j)) continue; const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1); add(a, b, c); add(b, d, c); }
    if (closed) for (let j = 0; j <= nv; j++) { const a = N[at(0, j)], b = N[at(nu, j)]; for (let k = 0; k < 3; k++) a[k] = b[k] = a[k] + b[k]; }
    const s = vol < 0 ? -1 : 1, base = this.p.length / 3;
    P.forEach((q, i) => { const n = N[i], l = Math.hypot(n[0], n[1], n[2]) || 1; this.vert(q.p, [n[0] / l * s, n[1] / l * s, n[2] / l * s], q.u, q.b); });
    tri.forEach(t => s > 0 ? this.idx[mat].push(base + t[0], base + t[1], base + t[2]) : this.idx[mat].push(base + t[0], base + t[2], base + t[1]));
};
// mezi prstence vloží další: tvar je hladký (monotónní křivka), váhy kostí se plynule míchají
function finer(R0, n) {
    const L = [0], K = [r => r.c[0], r => r.c[1], r => r.c[2], r => r.a, r => r.b], wf = (r, c, s) => typeof r.w === "function" ? r.w(c, s) : r.w, N = R0.length, out = [];
    for (let j = 1; j < N; j++) L.push(L[j - 1] + Math.max(1e-4, Math.hypot(R0[j].c[0] - R0[j - 1].c[0], R0[j].c[1] - R0[j - 1].c[1], R0[j].c[2] - R0[j - 1].c[2])));
    const M = K.map(k => { const d = [], m = []; for (let j = 0; j < N - 1; j++) d.push((k(R0[j + 1]) - k(R0[j])) / (L[j + 1] - L[j])); for (let j = 0; j < N; j++) m.push(j === 0 ? d[0] : j === N - 1 ? d[N - 2] : d[j - 1] * d[j] <= 0 ? 0 : 2 * d[j - 1] * d[j] / (d[j - 1] + d[j])); return m; });
    for (let j = 0; j < N - 1; j++) {
        const h = L[j + 1] - L[j], q = h < 0.02 ? 1 : n, a = R0[j], b = R0[j + 1]; out.push(a);
        for (let i = 1; i < q; i++) { const t = i / q, t2 = t * t, t3 = t2 * t, v = K.map((k, x) => (2 * t3 - 3 * t2 + 1) * k(a) + (t3 - 2 * t2 + t) * h * M[x][j] + (3 * t2 - 2 * t3) * k(b) + (t3 - t2) * h * M[x][j + 1]); out.push({ c: [v[0], v[1], v[2]], a: v[3], b: v[4], w: (c, s) => { const m = {}; wf(a, c, s).forEach(e => m[e[0]] = (m[e[0]] || 0) + e[1] * (1 - t)); wf(b, c, s).forEach(e => m[e[0]] = (m[e[0]] || 0) + e[1] * t); return Object.entries(m).sort((x, y) => y[1] - x[1]).slice(0, 4); } }); }
    }
    out.push(R0[N - 1]); return out;
}
// záhyby látky a tvar chráničů pod ní (metry ven od těla); a = úhel, y = výška, c > 0 vpředu, s = do strany
const gs1 = (x, w) => Math.exp(-x * x / (2 * w * w)), FOLD = {
    torso: (a, y, c, s) => { const lo = smooth((1.2 - y) / 0.26) * smooth((y - 0.825) / 0.02), arm = gs1(y - 1.3, 0.055) * s * s * s * s; return lo * (0.0052 * Math.sin(7 * a + 21 * y + 1.4 * Math.sin(3 * a)) + 0.003 * Math.sin(12 * a - 33 * y)) + arm * 0.0055 * Math.sin(64 * y + 5 * c) + 0.007 * smooth((0.95 - y) / 0.12) * Math.sin(5 * a + 0.8) + 0.008 * gs1(y - 1.44, 0.03) * Math.pow(Math.abs(s), 3) - 0.005 * gs1(y - 1.4, 0.05) * gs1(s, 0.18) * (c < 0 ? 1 : 0); },
    sleeve: (a, y, c, s) => gs1(y - 1.155, 0.055) * (0.0048 * Math.sin(98 * y + 1.8 * s) * (0.55 + 0.45 * c) + 0.009 * Math.max(0, -c) * gs1(y - 1.15, 0.035)) + 0.0032 * Math.sin(4 * a + 26 * y) * gs1(y - 1.33, 0.07) + 0.0028 * Math.sin(9 * a) * smooth((1.0 - y) / 0.05) + 0.003 * Math.sin(75 * y + 2 * a) * gs1(y - 1.02, 0.03),
    pants: (a, y, c, s) => 0.0055 * smooth((c - 0.1) / 0.5) * gs1(y - 0.79, 0.055) - 0.0045 * gs1(y - 0.715, 0.008) * smooth((c + 0.2) / 0.4) + 0.005 * smooth((c - 0.1) / 0.5) * gs1(y - 0.665, 0.03) + 0.0035 * Math.sin(6 * a + 1) * smooth((0.68 - y) / 0.08) + 0.0025 * Math.sin(5 * a + 30 * y) * (c < 0 ? -c : 0),
    sock: (a, y, c, s) => { const f = Math.max(0, c); return 0.0095 * f * f * gs1(y - 0.515, 0.032) - 0.0045 * f * gs1(y - 0.452, 0.009) + 0.0055 * Math.pow(f, 5) * gs1(y - 0.31, 0.09) + 0.0075 * Math.max(0, -c) * gs1(y - 0.36, 0.06) + 0.0022 * Math.sin(120 * y + 2 * s) * gs1(y - 0.15, 0.03); }
};
// zkušební vzhled: záhyby zhruba dvakrát hlubší a dres svisle splývá od hrudi dolů (zvlní se, jak visí přes chrániče)
const FOLD2 = {
    torso: (a, y, c, s) => 1.9 * FOLD.torso(a, y, c, s) + smooth((1.3 - y) / 0.35) * smooth((y - 0.83) / 0.03) * (0.007 * Math.sin(8 * a + 0.6 * Math.sin(3 * a) + 3 * y) + 0.0035 * Math.sin(15 * a - 9 * y)) + 0.006 * gs1(y - 1.34, 0.06) * Math.pow(Math.abs(s), 6) * Math.sin(70 * y),
    sleeve: (a, y, c, s) => 1.8 * FOLD.sleeve(a, y, c, s) + 0.003 * Math.sin(5 * a + 40 * y) * gs1(y - 1.25, 0.08),
    pants: (a, y, c, s) => 1.6 * FOLD.pants(a, y, c, s),
    sock: (a, y, c, s) => 1.3 * FOLD.sock(a, y, c, s)
};
// trubka z prstenců: r = { c:[x,y,z], a:poloměr ve směru A, b:ve směru B, w:váhy kostí nebo funkce(cos, sin) }
Geo3.prototype.loft = function (mat, rings, o) {
    const n = o.seg || 16, A = o.A || [1, 0, 0], B = o.B || [0, 0, 1], e = 2 / (o.e || 2), a0 = (o.a0 === undefined ? 90 : o.a0) * Math.PI / 180, sw = Array.isArray(o.uv) ? o.uv : typeof o.uv === "string" && !UV[o.uv] ? swUV(o.uv) : null, R0 = sw ? null : UV[o.uv];
    if (o.sub > 1) rings = finer(rings, o.sub);
    let len = [0]; for (let j = 1; j < rings.length; j++) { const p = rings[j - 1].c, q = rings[j].c; len.push(len[j - 1] + Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])); }
    this.grid(mat, n, rings.length - 1, (i, j) => {
        const r = rings[j], a = o.rev ? i / n * Math.PI * 2 - a0 : a0 - i / n * Math.PI * 2, co = Math.cos(a), si = Math.sin(a), ca = Math.sign(co) * Math.pow(Math.abs(co), e) * r.a, cb = Math.sign(si) * Math.pow(Math.abs(si), e) * r.b;
        const fd = o.fold ? o.fold(a, r.c[1], co, si) : 0, p = [0, 1, 2].map(k => r.c[k] + A[k] * (ca + co * fd) + B[k] * (cb + si * fd)), t = len[j] / len[len.length - 1];   // první prstenec je nahoře
        return { p, o: r.c, b: typeof r.w === "function" ? r.w(co, si) : r.w, u: sw || [(R0[0] + i / n * R0[2]) / 1024, 1 - (R0[1] + 2 + t * (R0[3] - 4)) / 1024] };
    }, true);
};
// hotový tvar z Three.js přilepený na jednu kost
Geo3.prototype.prim = function (mat, g, bone, uv) {
    const c = swUV(uv), P = g.attributes.position, N = g.attributes.normal, base = this.p.length / 3;
    for (let i = 0; i < P.count; i++) this.vert([P.getX(i), P.getY(i), P.getZ(i)], [N.getX(i), N.getY(i), N.getZ(i)], c, typeof bone === "string" ? [[bone, 1]] : typeof bone === "function" ? bone([P.getX(i), P.getY(i), P.getZ(i)]) : bone);
    if (g.index) for (let i = 0; i < g.index.count; i++) this.idx[mat].push(base + g.index.getX(i)); else for (let i = 0; i < P.count; i++) this.idx[mat].push(base + i);
    g.dispose();
};
Geo3.prototype.done = function () {
    const g = new T.BufferGeometry(), all = [].concat(...this.idx); let o = 0;
    g.setAttribute("position", new T.Float32BufferAttribute(this.p, 3)); g.setAttribute("normal", new T.Float32BufferAttribute(this.n, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(this.u, 2));
    g.setAttribute("skinIndex", new T.Uint16BufferAttribute(this.si, 4)); g.setAttribute("skinWeight", new T.Float32BufferAttribute(this.sw, 4)); g.setIndex(all);
    this.idx.forEach((x, i) => { if (x.length) g.addGroup(o, x.length, i); o += x.length; }); return g;
};
const ring = (x, y, z, a, b, w) => ({ c: [x, y, z], a, b: b === undefined ? a : b, w: typeof w === "string" ? [[w, 1]] : w });
const wire = (pts, r) => new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p => new T.Vector3(p[0], p[1], p[2]))), pts.length * 3, r, 4);

// kind: "p" hráč, "g" brankář, "r" rozhodčí
function bodyGeo(kind, hand, gs) {
    const G = new Geo3(), gk = kind === "g", k = gk ? 1.14 : 1, ka = gk ? 1.22 : 1, sb = R.q > 1 ? 4 : R.q > 0 ? 3 : 1, sg = (a, b) => R.q > 0 ? b : a, FL = R.q > 0 ? (NOVY ? FOLD2 : FOLD) : {};
    // dres: volný střih přes chrániče ramen, lem se hýbe i se stehny
    const hem = t => (c, s) => [["hip", 1 - t], [s > 0 ? "thR" : "thL", t * Math.min(1, Math.abs(s) * 1.6 + 0.05)]];
    G.loft(0, [...(NOVY ? [ring(0, 1.508, 0, 0.068, 0.075, "chs"), ring(0, 1.5, 0, 0.088, 0.112, "chs"), ring(-0.004, 1.482, 0, 0.115 * k, 0.178 * k, "chs"), ring(0, 1.455, 0, 0.136 * k, 0.215 * k, "chs"), ring(0.003, 1.42, 0, 0.152 * k, 0.24 * k, "chs")] : [ring(0, 1.535, 0, 0.066, 0.072, "chs"), ring(0, 1.52, 0, 0.083, 0.1, "chs"), ring(-0.005, 1.492, 0, 0.11 * k, 0.165 * k, "chs"), ring(0, 1.45, 0, 0.138 * k, 0.222 * k, "chs")]), ring(0.005, 1.38, 0, 0.16 * k, 0.246 * k, "chs"), ring(0.008, 1.29, 0, 0.167 * k, 0.24 * k, "chs"),
        ring(0.006, 1.19, 0, 0.162 * k, 0.225 * k, [["chs", 0.5], ["spn", 0.5]]), ring(0.002, 1.09, 0, 0.158 * k, 0.215 * k, [["spn", 0.75], ["hip", 0.25]]), ring(0, 0.99, 0, 0.162 * k, 0.215 * k, [["spn", 0.25], ["hip", 0.75]]), ring(0, 0.9, 0, 0.17 * k, 0.222 * k, hem(0.25)), ring(0, 0.83, 0, 0.176 * k, 0.228 * k, hem(0.45)), ring(0, 0.82, 0, 0.15, 0.2, hem(0.45))], { seg: sg(28, 52), uv: "torso", e: 2.3, sub: sb, fold: FL.torso });
    // úpletový límec v barvě lemu dresu
    if (NOVY) G.loft(0, [ring(0, 1.497, 0, 0.09, 0.115, "chs"), ring(0, 1.508, 0, 0.078, 0.088, "chs"), ring(0, 1.514, 0, 0.07, 0.077, "chs"), ring(0, 1.51, 0, 0.065, 0.071, "chs"), ring(0, 1.5, 0, 0.062, 0.068, "chs")], { seg: 32, uv: [0.25, 1 - 9 / 1024] });
    else G.loft(0, [ring(0, 1.492, 0, 0.1, 0.138, "chs"), ring(0, 1.516, 0, 0.091, 0.114, "chs"), ring(0, 1.538, 0, 0.0815, 0.093, "chs"), ring(0, 1.55, 0, 0.0745, 0.082, "chs"), ring(0, 1.549, 0, 0.0675, 0.074, "chs"), ring(0, 1.525, 0, 0.062, 0.068, "chs")], { seg: 32, uv: [0.25, 1 - 9 / 1024] });
    // kalhoty: pas
    G.loft(0, [ring(0, 1.0, 0, 0.13, 0.17, "hip"), ring(0, 0.9, 0, 0.145, 0.185, "hip"), ring(0, 0.82, 0, 0.12, 0.17, "hip"), ring(0, 0.78, 0, 0.01, 0.05, "hip")], { seg: 16, uv: [544 / 1024, 1 - 530 / 1024] });
    for (const [q, s] of [["R", 1], ["L", -1]]) {
        const ua = "ua" + q, fa = "fa" + q, ha = "ha" + q, th = "th" + q, sh = "sh" + q, ft = "ft" + q, z = SH * s, l = HP * s;
        // rukáv s loketním chráničem
        G.loft(0, [ring(0, 1.535, z, 0.012, 0.012, ua), ring(0, 1.522, z, 0.052 * ka, 0.052 * ka, ua), ring(0, 1.485, z, 0.086 * ka, 0.084 * ka, ua), ring(0, 1.43, z, 0.1 * ka, 0.095 * ka, ua), ring(0, 1.35, z, 0.093 * ka, 0.087 * ka, ua), ring(0, 1.26, z, 0.083 * ka, 0.079 * ka, ua),
            ring(-0.004, 1.2, z, 0.083 * ka, 0.078 * ka, [[ua, 0.8], [fa, 0.2]]), ring(-0.009, 1.15, z, 0.086 * ka, 0.078 * ka, [[ua, 0.5], [fa, 0.5]]), ring(-0.004, 1.1, z, 0.08 * ka, 0.075 * ka, [[ua, 0.2], [fa, 0.8]]), ring(0, 1.02, z, 0.071 * ka, 0.068 * ka, fa), ring(0, 0.945, z, 0.066 * ka, 0.063 * ka, fa), ring(0, 0.94, z, 0.04, 0.04, fa)], { seg: sg(16, 26), uv: "sl" + q, a0: -90 * s, sub: Math.min(3, sb), fold: FL.sleeve });
        // nohavice
        G.loft(0, [ring(0, 0.95, l, 0.1, 0.085, [["hip", 0.5], [th, 0.5]]), ring(0, 0.86, l, 0.118, 0.1, [["hip", 0.2], [th, 0.8]]), ring(0, 0.76, l, 0.116, 0.103, th), ring(0.002, 0.67, l, 0.11, 0.1, th), ring(0.004, 0.585, l, 0.106, 0.098, [[th, 0.85], [sh, 0.15]]), ring(0.004, 0.58, l, 0.075, 0.07, [[th, 0.85], [sh, 0.15]])], { seg: sg(16, 26), uv: "pants", a0: -90 * s, sub: sb, fold: FL.pants });
        // štulpna s chráničem holeně a kolene
        G.loft(0, [ring(0, 0.66, l, 0.07, 0.07, th), ring(0.004, 0.57, l, 0.077, 0.074, [[th, 0.65], [sh, 0.35]]), ring(0.012, 0.51, l, 0.084, 0.076, [[th, 0.35], [sh, 0.65]]), ring(0.01, 0.45, l, 0.08, 0.073, [[th, 0.08], [sh, 0.92]]), ring(0.004, 0.36, l, 0.08, 0.072, sh), ring(0, 0.26, l, 0.072, 0.064, sh), ring(0, 0.17, l, 0.056, 0.05, sh), ring(0, 0.11, l, 0.05, 0.045, [[sh, 0.6], [ft, 0.4]]), ring(0, 0.07, l, 0.04, 0.036, ft)], { seg: sg(14, 22), uv: "sock", a0: -90 * s, sub: sb, fold: FL.sock });
        // hokejbalová bota: svršek, barevná špička a podrážka
        const shoe = { A: [0, 1, 0], seg: 12 }, f = (x, y, a, b) => ring(x, y, l, a, b, ft);
        G.loft(1, [f(-0.092, 0.06, 0.004, 0.006), f(-0.085, 0.064, 0.04, 0.03), f(-0.055, 0.072, 0.058, 0.041), f(0.0, 0.076, 0.062, 0.044), f(0.05, 0.062, 0.05, 0.047), f(0.095, 0.05, 0.039, 0.05)], { ...shoe, uv: "shoe" });
        G.loft(1, [f(0.074, 0.056, 0.04, 0.046), f(0.078, 0.055, 0.0465, 0.0512), f(0.095, 0.051, 0.042, 0.0525), f(0.12, 0.045, 0.0345, 0.052), f(0.155, 0.04, 0.028, 0.046), f(0.182, 0.035, 0.018, 0.032), f(0.195, 0.032, 0.003, 0.005)], { ...shoe, uv: "trim" });
        G.loft(1, [f(-0.1, 0.016, 0.002, 0.01), f(-0.095, 0.016, 0.017, 0.034), f(-0.03, 0.016, 0.017, 0.044), f(0.06, 0.016, 0.016, 0.049), f(0.14, 0.017, 0.015, 0.051), f(0.19, 0.02, 0.013, 0.035), f(0.204, 0.022, 0.002, 0.008)], { ...shoe, uv: "sole", e: 4 });
        [0.03, 0.055, 0.08].forEach(x => G.prim(1, new T.CapsuleGeometry(0.0045, 0.045, 2, 5).rotateX(Math.PI / 2).translate(x, 0.118 - (x - 0.03) * 0.52, l), ft, "white"));
        // polstrovaný kotník, barevný pruh nad podrážkou, opatek a proužky po stranách
        G.loft(1, [ring(-0.004, 0.128, l, 0.03, 0.03, ft), ring(-0.004, 0.14, l, 0.049, 0.044, ft), ring(-0.005, 0.143, l, 0.056, 0.05, ft), ring(-0.007, 0.133, l, 0.061, 0.053, ft), ring(-0.008, 0.115, l, 0.06, 0.05, ft), ring(-0.008, 0.095, l, 0.05, 0.04, ft)], { seg: 18, uv: "dark" });
        G.loft(1, [f(-0.101, 0.036, 0.002, 0.01), f(-0.096, 0.036, 0.0055, 0.036), f(-0.03, 0.035, 0.0055, 0.0475), f(0.06, 0.034, 0.005, 0.0525), f(0.14, 0.033, 0.005, 0.053), f(0.188, 0.032, 0.004, 0.036), f(0.203, 0.032, 0.001, 0.008)], { ...shoe, uv: "trim", e: 4 });
        G.prim(1, new T.SphereGeometry(1, 12, 8).scale(0.011, 0.03, 0.021).translate(-0.082, 0.08, l), ft, "trim");
        [-1, 1].forEach(v => [0.0, 0.026].forEach(x => G.prim(1, new T.CapsuleGeometry(0.0052, 0.04, 3, 6).rotateZ(0.55).translate(x, 0.077, l + v * (0.0435 + x * 0.08)), ft, "trim")));
        // ruce
        if (kind === "r") { G.prim(0, new T.SphereGeometry(0.046, 12, 9).scale(0.85, 1.2, 0.7).translate(0, 0.845, z), ha, "skin"); G.prim(0, new T.CapsuleGeometry(0.013, 0.04, 3, 6).rotateZ(0.6).translate(0.035, 0.85, z), ha, "skin"); }
        else if (!gk) {
            gloveGeo(G, ha, z, s);
        } else if (s > 0) {   // vyrážečka
            G.loft(1, [[0.17, 0.001, 0.02], [0.168, 0.018, 0.09], [0.15, 0.027, 0.102], [0, 0.027, 0.105], [-0.15, 0.027, 0.102], [-0.168, 0.018, 0.09], [-0.17, 0.001, 0.02]].map(r => ring(0.075, 0.87 + r[0], z, r[1], r[2], ha)), { seg: 24, uv: "blk", e: 6 });
            G.prim(1, new T.SphereGeometry(0.052, 12, 9).translate(0.02, 0.84, z), ha, "dark"); G.loft(1, [ring(0, 1.0, z, 0.07, 0.07, ha), ring(0, 0.9, z, 0.055, 0.055, ha), ring(0, 0.86, z, 0.03, 0.03, ha)], { seg: 10, uv: "dark" });
        } else {              // lapačka
            trapper(G, z);
        }
        // betony
        if (gk) {
            G.loft(1, [[0.8, 0.0, 0.02, 0.05], [0.795, 0.034, 0.105, 0.06], [0.74, 0.048, 0.13, 0.075], [0.6, 0.056, 0.14, 0.095], [0.5, 0.062, 0.145, 0.11], [0.38, 0.056, 0.146, 0.1], [0.2, 0.055, 0.146, 0.095], [0.08, 0.055, 0.145, 0.115], [0.02, 0.045, 0.135, 0.15], [0.005, 0.02, 0.09, 0.155], [0.003, 0.0, 0.02, 0.155]].map(r => ring(r[3], r[0], l + s * 0.02, r[1], r[2], sh)), { seg: 24, uv: "pad", e: 5, rev: s < 0 });      // levý beton je zrcadlový
            const px = [[0.06, 0.14], [0.2, 0.095], [0.38, 0.1], [0.5, 0.11], [0.62, 0.093], [0.76, 0.072]], fx = y => { let k = 1; while (k < 5 && px[k][0] < y) k++; const a = px[k - 1], b = px[k]; return a[1] + (b[1] - a[1]) * clamp((y - a[0]) / (b[0] - a[0]), 0, 1) + 0.056; };
            if (gs === 1) [0.49, 0.545, 0.6].forEach((y, i) => G.prim(1, new T.CapsuleGeometry(0.023, 0.2, 4, 10).rotateX(Math.PI / 2).translate(fx(y) - 0.004, y, l + s * 0.02), sh, i === 1 ? "gacc" : "gmain"));      // tři polštáře na kolenou
            if (gs === 2) { G.prim(1, new T.TubeGeometry(new T.CatmullRomCurve3([0.07, 0.2, 0.36, 0.5, 0.64, 0.75].map(y => new T.Vector3(fx(y) - 0.012, y, l + s * 0.138))), 26, 0.026, 9), sh, "gacc"); G.prim(1, new T.CapsuleGeometry(0.016, 0.2, 4, 8).rotateX(Math.PI / 2).translate(fx(0.2) - 0.002, 0.2, l + s * 0.02), sh, "gmain"); }      // vnější hrana a ohyb nad nártem
            [0.66, 0.3].forEach(y => G.prim(1, new T.BoxGeometry(0.1, 0.03, 0.2).translate(0.02, y, l), sh, "dark"));
        }
    }
    // krk a hlava (textura obličeje: u = úhel kolem hlavy, střed 0.5 je nos)
    const bl = (a, w) => Math.exp(-a * a / (2 * w * w)), key = (l, t) => { const x = t * (l.length - 1), i = Math.min(l.length - 2, x | 0), q = smooth(x - i); return l[i] + (l[i + 1] - l[i]) * q; };
    G.grid(2, 56, 20, (i, j) => {        // krk navazuje na čelist a týl a rozšiřuje se do ramen; má materiál obličeje (skupina 2), takže i stejnou kůži
        const a = (i / 56 - 0.5) * Math.PI * 2, t = 1 - j / 20, c = Math.abs(a), w = smooth((t - 0.15) / 0.8), ca = Math.cos(a), fr = key([0.05, 0.049, 0.05, 0.053, 0.062], t), ba = key([0.057, 0.054, 0.054, 0.06, 0.078], t), sd = key([0.055, 0.056, 0.058, 0.066, 0.09], t), cx = -0.006 - 0.006 * t;
        const r = 0.006 * bl(c - (1.8 - 1.45 * t), 0.2) * smooth(t * 3) - 0.0035 * bl(c - (1.25 - 1.15 * t), 0.18) * t + 0.0055 * bl(a, 0.17) * bl(t - 0.45, 0.1) + 0.005 * bl(c - 2.6, 0.28) * t - 0.003 * bl(c - Math.PI, 0.17) * (1 - 0.5 * t);       // šikmé svaly, ohryzek, trapézy, rýha na zátylku
        return { p: [cx + ca * ((ca > 0 ? fr : ba) + r), 1.645 - 0.155 * t, -Math.sin(a) * (sd + r)], u: [i / 56, 0.11 - 0.1 * t], b: [["hed", 1 - w], ["chs", w]].filter(q => q[1] > 0.001), o: [cx, 1.645 - 0.155 * t, 0] };
    }, true);
    if (kind !== "r") stickGeo(G, gk, hand);
    const g = G.done(); g.boundingSphere = new T.Sphere(new T.Vector3(0, 1, 0), 2.4); return g;
}
// obecný tvar hlavy (v = 0 brada, 1 temeno) pro hráče bez fotky; z fotky vzniká tvar v části HLAVY Z FOTEK
function headPoint(u, v) {
    const az = (u - 0.5) * Math.PI * 2, el = (v - 0.5) * Math.PI, ce = Math.cos(el), y = Math.sin(el), f = Math.cos(az), g = (a, s) => Math.exp(-a * a / (2 * s * s));
    let rx = 0.1, rz = 0.079; if (y < 0) { const t = -y; rz *= 1 - 0.22 * t * t; if (f < 0) rx *= 1 - 0.35 * t; else rx *= 1 + 0.06 * t; }
    const h = y * 0.128, front = Math.max(0, f); let ex = 0;
    ex += 0.021 * g(az, 0.15) * g(h + 0.018, 0.015) + 0.011 * g(az, 0.1) * g(h - 0.008, 0.02);          // nos
    ex -= 0.0075 * (g(az - 0.4, 0.17) + g(az + 0.4, 0.17)) * g(h - 0.018, 0.013);                         // oči
    ex += 0.004 * g(az, 0.6) * g(h - 0.04, 0.012) + 0.005 * g(az, 0.22) * g(h + 0.058, 0.011) + 0.008 * g(az, 0.32) * g(h + 0.098, 0.016);   // obočí, rty, brada
    const flat = Math.pow(ce, 0.86); return [0.012 + f * flat * rx + ex * front, 1.685 + h, -Math.sin(az) * flat * rz];
}
/* ---------- helmy a brankářské masky ----------
   Tvar je popsaný funkcí shellPt(směr) -> bod povrchu, včetně hran, žeber, průduchů a destiček.
   Z ní vzniká síť i mapa normál, takže jsou hrany ostré a lesknou se i s malým počtem trojúhelníků.
   Síť má tři části: 0 = skořepina s týmovou texturou, 1 = černé řemínky a těsnění, 2 = chrom (šrouby, mřížka). */
const box = (v, w, s) => 1 - smooth((v - w) / s), bell = (a, s) => Math.exp(-a * a / (2 * s * s)), E0 = -1.17, ARC1 = 0.118;      // spodní úhel textury, metry na radián po obvodu
const maskOpen = az => { const a = Math.abs(az) / 0.9; return a >= 1 ? null : [1.604 + 0.034 * a * a * a, 1.757 - 0.03 * Math.pow(a, 5)]; };   // otvor masky: spodní a horní okraj
// míra uvnitř mnohoúhelníku: 0 venku, 1 uvnitř, náběh hrany bev metrů
function plate(P, x, y, bev) {
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (const p of P) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; } if (x < x0 || x > x1 || y < y0 || y > y1) return 0;
    let inside = false, d = 9; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [ax, ay] = P[i], [bx, by] = P[j]; if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside; const ex = bx - ax, ey = by - ay, t = clamp(((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey), 0, 1), q = Math.hypot(x - ax - ex * t, y - ay - ey * t); if (q < d) d = q; }
    return inside ? smooth(d / bev) : 0;
}
// díly hráčské helmy; boční tvary [délka po obvodu od čela, výška], horní tvary [dopředu, do strany]
const HR = [0.12, 0.148, 0.0965, 0.22, 2.08];      // poloměry hráčské helmy: dopředu, nahoru, do strany, dolů a hranatost
function photo(q) { const x = 0.127 - (648 - q[0]) * 0.000418, y = 1.756 + (305 - q[1]) * (q[1] < 305 ? 0.000365 : 0.00042); return [x, y]; }
const ph = l => l.map(q => { const [x, y] = photo(q), e = HR[4], k = Math.pow(Math.max(0.01, 1 - Math.pow(Math.abs(y - 1.706) / (y < 1.706 ? HR[3] : HR[1]), e)), 1 / e), t = clamp(x / k / HR[0], -0.995, 0.995), z = k * HR[2] * Math.pow(1 - Math.pow(Math.abs(t), e), 1 / e); return [Math.max(0.0665, Math.atan2(z, t * k * HR[0]) * ARC1), y]; });
// hodnota mezi body [úhel, výška]
const curve = (P, c) => { let i = 0; while (i < P.length - 2 && c > P[i + 1][0]) i++; const t = smooth((c - P[i][0]) / (P[i + 1][0] - P[i][0])); return P[i][1] + (P[i + 1][1] - P[i][1]) * t; };
// vrstvy nad základní skořepinou: rozsah úhlu od čela, spodní a horní hrana, tloušťka
const LAYERS = [
    { c0: 0, c1: 4, lo: [[0, 1.8165], [0.5, 1.8165], [0.75, 1.806], [1.5, 1.807], [2.1, 1.804], [2.6, 1.801], [3.15, 1.801]], hi: null, off: 0.0055 },        // horní díl
    { c0: 0, c1: 1.2, lo: [[0, 1.7635], [0.72, 1.7635], [1.2, 1.772]], hi: [[0, 1.8125], [0.52, 1.8125], [0.75, 1.8015], [1.1, 1.797], [1.2, 1.786]], off: 0.0068 },      // předsazené čelo s průduchy
    { c0: 1.25, c1: 2.12, lo: [[1.25, 1.758], [1.6, 1.7535], [2.0, 1.756], [2.12, 1.768]], hi: [[1.25, 1.8], [1.6, 1.803], [2.0, 1.794], [2.12, 1.784]], off: 0.0045 },       // boční panel se zkratkou
    { c0: 2.2, c1: 4, lo: [[2.2, 1.69], [2.4, 1.68], [3.15, 1.68]], hi: [[2.2, 1.796], [2.5, 1.7955], [3.15, 1.7955]], off: 0.005 },        // týlní díl
    { c0: 0.84, c1: 1.14, lo: [[0.84, 1.699], [1.14, 1.699]], hi: [[0.84, 1.7595], [1.14, 1.764]], off: 0.003 }        // spánkový díl
];
function layerH(c, y) { let h = 0; for (const l of LAYERS) { if (c < l.c0 || c > l.c1) continue; const d = Math.min(l.c0 ? (c - l.c0) * ARC1 : 9, l.c1 < 3.2 ? (l.c1 - c) * ARC1 : 9, y - curve(l.lo, c), l.hi ? curve(l.hi, c) - y : 9); if (d > 0) h = Math.max(h, l.off * smooth(d / 0.0042)); } return h; }
const HP1 = {
    crownF: [[0.112, -0.03], [0.112, 0.03], [0.082, 0.043], [0.03, 0.05], [0.002, 0.05], [0.002, -0.05], [0.03, -0.05], [0.082, -0.043]], crownB: [[-0.014, -0.047], [-0.014, 0.047], [-0.062, 0.04], [-0.112, 0.024], [-0.112, -0.024], [-0.062, -0.04]],
    facetF: [[0.078, 0.05], [0.03, 0.057], [0.006, 0.057], [0.006, 0.084], [0.034, 0.083], [0.066, 0.07]], facetB: [[-0.02, 0.054], [-0.06, 0.047], [-0.088, 0.036], [-0.078, 0.066], [-0.05, 0.08], [-0.02, 0.085]],
    frame: [[-0.06, 1.772], [-0.052, 1.8075], [-0.044, 1.8105], [0.044, 1.8105], [0.052, 1.8075], [0.06, 1.772], [0.054, 1.767], [-0.054, 1.767]], inner: [[-0.051, 1.775], [-0.0455, 1.8045], [0.0455, 1.8045], [0.051, 1.775], [0.048, 1.7725], [-0.048, 1.7725]],
    slot: [[-0.036, 1.8145], [-0.034, 1.8205], [0.034, 1.8205], [0.036, 1.8145]],
    // boční pohled: body v obrazových souřadnicích (čelo vpravo), ph() je převede na [délka po obvodu, výška]
    clip: ph([[156, 426], [244, 426], [244, 488], [156, 488]]),
    s1: ph([[462, 205], [632, 197], [632, 211], [462, 220]]), s2: ph([[470, 231], [528, 229], [546, 243], [526, 258], [490, 263], [466, 249]]), s3: ph([[552, 228], [630, 223], [628, 244], [562, 255]]), s4: ph([[236, 206], [250, 208], [240, 264], [222, 270], [215, 238]]), s5: ph([[196, 116], [362, 133], [346, 145], [160, 150], [152, 142]]),
    s6: ph([[150, 208], [178, 206], [162, 270], [142, 278], [114, 262]]), s7: ph([[114, 318], [184, 350], [168, 363], [124, 350]]), s8: ph([[412, 66], [506, 84], [544, 112], [482, 117]]), s9: ph([[536, 146], [606, 148], [600, 157], [530, 155]])};
const VENTS = ["slot", "s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8", "s9"];
function shellR(dx, dy, dz, kind) { const g = kind === "g", Rx = g ? 0.136 : HR[0], Ry = dy < 0 ? (g ? 0.25 : HR[3]) : g ? 0.126 : HR[1], Rz = g ? 0.115 : HR[2], e = g ? 2 : HR[4]; return Math.pow(Math.pow(Math.abs(dx) / Rx, e) + Math.pow(Math.abs(dy) / Ry, e) + Math.pow(Math.abs(dz) / Rz, e), -1 / e); }     // skořepina je mírně hranatý elipsoid, dole protažený
function shellPt(az, el, kind, flat, mesh) {      // mesh = jen velké tvary pro síť, drobné hrany dodá mapa normál
    const ce = Math.cos(el), dx = Math.cos(az) * ce, dy = Math.sin(el), dz = -Math.sin(az) * ce; let r = shellR(dx, dy, dz, kind); const x = dx * r, y = 1.706 + dy * r, z = Math.abs(dz * r), c = Math.abs(az), a = c * ARC1;
    if (kind !== "g") {
        const H = HP1, up = y > 1.8;
        if (up) { r += 0.005 * plate(H.crownF, x, z, 0.0075) * smooth((y - 1.834) / 0.01) + 0.0045 * plate(H.crownB, x, z, 0.007) * smooth((y - 1.806) / 0.014); r -= 0.0022 * plate(H.facetB, x, z, 0.0045); }
        if (!mesh) {
            r += layerH(c, y); if (a < 0.065) r += 0.0016 * plate(H.frame, a, y, 0.003) - 0.0026 * plate(H.inner, a, y, 0.0026) - 0.0016 * plate(H.slot, a, y, 0.0025);
            else { r -= 0.0022 * plate(H.clip, a, y, 0.0026); for (let i = 1; i < 10; i++) r -= 0.0018 * plate(H[VENTS[i]], a, y, 0.0024); }
        }
        r += 0.0022 * box(y - helmRim(az), 0.0045, 0.0035) * smooth((0.8 - c) / 0.1) + 0.0014 * box(y - helmRim(az), 0.0035, 0.0025);                                          // zesílený lem
    } else {
        r += 0.0075 * (box(Math.abs(z - 0.032), 0.004, 0.012) - 0.5 * box(z, 0.01, 0.014)) * smooth((y - 1.796) / 0.018) * smooth((x + 0.06) / 0.05);                    // dva hřebeny od čela
        r += 0.0045 * smooth((c - 1.76) / 0.06) * box(Math.abs(y - 1.715), 0.075, 0.012) + 0.0026 * box(Math.abs(y - 1.768 - 0.012 * c), 0.002, 0.006) * smooth((c - 0.45) / 0.1) * box(c, 1.6, 0.06);
        r += 0.006 * smooth((c - 0.55) / 0.25) * box(c, 1.2, 0.25) * box(Math.abs(y - 1.6), 0.02, 0.018) - 0.006 * box(Math.hypot(a - 0.275, y - 1.7), 0.0075, 0.005) - 0.006 * box(Math.hypot(a - 0.2, y - 1.775), 0.007, 0.005);     // lícnice a kulaté průduchy
        r -= 0.005 * (box(Math.abs(y - 1.568), 0.0024, 0.0012) * box(c, 0.2, 0.02));
    }
    const p = [dx * r, 1.706 + dy * r, dz * r]; if (kind === "g" && y < 1.63 && !flat) { const k = (1.63 - y) / 0.1, f = Math.max(0, Math.cos(az)); p[0] += k * 0.034 * f; p[2] *= 1 - 0.42 * k * f; p[1] -= k * 0.012 * f; } return p;      // prodloužená brada
}
function rimEl(az, kind, y) { let el = 0; for (let i = 0; i < 7; i++) { const r = shellR(Math.cos(az) * Math.cos(el), Math.sin(el), -Math.sin(az) * Math.cos(el), kind); el = Math.asin(clamp((y - 1.706) / r, -0.95, 0.985)); } return el; }
// mapa normál v souřadnicích helmy (stačí spočítat polovinu, druhá je zrcadlová)
function shellNormals(kind) {
    R.shN = R.shN || {}; if (R.shN[kind]) return R.shN[kind]; const W = R.q > 0 ? 2048 : 1024, H = W / 2, h2 = W / 2, P = new Float32Array((h2 + 3) * (H + 1) * 3), B = new Float32Array(P.length), D = new Uint16Array(W * H * 4), F = T.DataUtils.toHalfFloat, one = F(1);
    for (let j = 0; j <= H; j++) for (let i = 0; i < h2 + 3; i++) P.set(shellPt((i - 1) / W * Math.PI * 2, E0 + (1.5707 - E0) * j / H, kind), (j * (h2 + 3) + i) * 3);
    for (let pass = 0; pass < 3; pass++) {
        for (let j = 0; j <= H; j++) for (let i = 0; i < h2 + 3; i++) for (let n = 0; n < 3; n++) { const q = (j * (h2 + 3) + i) * 3 + n; B[q] = i && i < h2 + 2 ? (P[q - 3] + P[q + 3]) * 0.25 + P[q] * 0.5 : P[q]; }       // vyhlazení zubatých hran
        for (let j = 0, w = (h2 + 3) * 3; j <= H; j++) for (let q = j * w; q < (j + 1) * w; q++) P[q] = j && j < H ? (B[q - w] + B[q + w]) * 0.25 + B[q] * 0.5 : B[q];
    }
    for (let j = 0; j < H; j++) for (let i = 0; i < h2; i++) {
        const a = (j * (h2 + 3) + i) * 3, b = a + 6, d = Math.max(0, j - 1) * (h2 + 3) * 3 + i * 3 + 3, e = (j + 1) * (h2 + 3) * 3 + i * 3 + 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[e] - P[d], vy = P[e + 1] - P[d + 1], vz = P[e + 2] - P[d + 2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx = F(nx / l * 0.5 + 0.5); ny = F(ny / l * 0.5 + 0.5); const z1 = F(nz / l * 0.5 + 0.5), z2 = F(0.5 - nz / l * 0.5); let q = (j * W + h2 + i) * 4; D[q] = nx; D[q + 1] = ny; D[q + 2] = z1; D[q + 3] = one; q = (j * W + h2 - 1 - i) * 4; D[q] = nx; D[q + 1] = ny; D[q + 2] = z2; D[q + 3] = one;
    }
    const t = new T.DataTexture(D, W, H, T.RGBAFormat, T.HalfFloatType); t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.generateMipmaps = true; t.wrapS = T.RepeatWrapping; t.anisotropy = R.aniso || 4; t.needsUpdate = true; return R.shN[kind] = t;
}
// řemínek jako pásek látky: body středu a směr šířky
function ribbon(G, pts, wd, off) { const n = 36, cv = new T.CatmullRomCurve3(pts.map(p => new T.Vector3(...p))), P = cv.getPoints(n); G.grid(1, n, 1, (i, j) => { const p = P[i], k = (j - 0.5) * 2; return { p: [p.x + wd[0] * k, p.y + wd[1] * k, p.z + wd[2] * k], u: [0, 0], b: [["hed", 1]], o: off || [0, 1.706, 0] }; }); }
function helmetGeo(G, kind) {
    const gk = kind === "g", hi = R.q > 1, N = hi ? 144 : 84, M = hi ? 50 : 30, on = (az, y, out) => { const p = shellPt(az, rimEl(az, kind, y), kind), l = Math.hypot(p[0], p[2]); return [p[0] * (1 + (out || 0) / l), p[1], p[2] * (1 + (out || 0) / l)]; };
    const rim = az => { if (!gk) return helmRim(az); const c = Math.cos(az); return c > 0.35 ? 1.535 + (1 - c) * 0.03 : 1.5545 + smooth((0.35 - c) / 0.7) * 0.062; };
    G.grid(0, N, M, (i, j) => {
        const az = (i / N - 0.5) * Math.PI * 2, e0 = rimEl(az, kind, rim(az)), k = Math.max(0, j - 1) / (M - 1), el = e0 + (1.5708 - e0) * Math.pow(k, 0.95), p = shellPt(az, el, kind, false, true); if (j > 1 && j < M) { const da = Math.PI * 0.75 / N, de = (1.5708 - e0) * 0.38 / M; [[-da, 0], [da, 0], [0, -de], [0, de], [-da, -de], [da, -de], [-da, de], [da, de]].forEach(o => { const q = shellPt(az + o[0], el + o[1], kind, false, true); p[0] += q[0]; p[1] += q[1]; p[2] += q[2]; }); p[0] /= 9; p[1] /= 9; p[2] /= 9; } if (j === 0) { p[0] *= 0.93; p[2] *= 0.93; p[1] += 0.004; }
        return { p, u: [i / N, (el - E0) / (1.5708 - E0)], b: [["hed", 1]], o: [0, 1.706, 0] };
    }, true);
    const screw = (az, y, r, m) => { const p = on(az, y, 0.0015), d = new T.Vector3(p[0], 0, p[2]).normalize(), put = (g, mat) => G.prim(mat, g.rotateX(Math.PI / 2).rotateY(Math.atan2(d.x, d.z)).translate(p[0], p[1], p[2]), "hed", "steel"); put(new T.CylinderGeometry(r * 0.86, r, 0.005, 16), m === undefined ? 1 : m); if (m === 2) put(new T.CylinderGeometry(r * 0.5, r * 0.5, 0.0062, 6), 2); else [0.5, 2.07].forEach(t => put(new T.BoxGeometry(r * 1.25, 0.0054, 0.0009).rotateY(t), 2)); };
    if (!gk) {
        const lay = (az, y, off) => { const p = shellPt(az, typeof y === "number" ? rimEl(az, kind, y) : y.el, kind, false, true), q = 1 + off / Math.hypot(p[0], p[1] - 1.706, p[2]); return [p[0] * q, 1.706 + (p[1] - 1.706) * q, p[2] * q]; }, elv = (az, y) => rimEl(az, kind, y), put = (az, el, off) => ({ p: lay(az, { el }, off), u: [az / Math.PI / 2 + 0.5, (el - E0) / (1.5708 - E0)], b: [["hed", 1]], o: [0, 1.706, 0] });
        G.grid(1, 72, 22, (i, j) => { const az = (i / 36 - 1) * Math.PI, e0 = elv(az, helmRim(az) + 0.0015); return { ...put(az, e0 + (1.5708 - e0) * j / 22, j ? -0.0065 : -0.003), u: [0, 0] }; }, true);       // měkká vložka, je vidět na okraji a v průduších
        LAYERS.forEach(l => {
            if (!l.hi) { const n = hi ? 120 : 64, m = hi ? 26 : 14; G.grid(0, n, m, (i, j) => { const az = (i / n * 2 - 1) * Math.PI, e0 = elv(az, curve(l.lo, Math.abs(az))), w = j < 3 ? [0, 0.0005, 0.012][j] : 0.012 + (1.5588 - e0) * (j - 2) / (m - 2); return put(az, Math.min(1.5708, e0 + w), j ? (j === 1 ? l.off - 0.0014 : l.off) : -0.001); }, true); return; }
            const c1 = Math.min(l.c1, Math.PI), n = Math.ceil((c1 - l.c0) * (hi ? 26 : 14)) + 4, m = hi ? 14 : 9; [-1, 1].forEach(s => G.grid(0, n, m, (i, j) => {       // okraje jsou svislé stěny se zkosením
                const b = (k, K, size, w0, w1) => { const e = 0.0016 / size; if (w0 && k < 3) return [[0, 0], [0.0001, 0.72], [e, 1]][k]; if (w1 && k > K - 3) return [[1, 0], [0.9999, 0.72], [1 - e, 1]][K - k]; const a = w0 ? 2 : 0, z = w1 ? K - 2 : K, f = w0 ? e : 0, g = w1 ? 1 - e : 1; return [f + (g - f) * (k - a) / (z - a), 1]; };
                const [x, hx] = b(i, n, (c1 - l.c0) * ARC1, l.c0 > 0, l.c1 < 3.2), c = l.c0 + (c1 - l.c0) * x, lo = curve(l.lo, c), up = curve(l.hi, c), [t, ht] = b(j, m, up - lo, true, true), h = Math.min(hx, ht); return put(s * c, elv(s * c, lo + (up - lo) * t), h ? l.off * h : -0.001);
            }));
        });
        const at = (px, py) => { const q = ph([[px, py]])[0]; return [q[0] / ARC1, q[1]]; };
        [-1, 1].forEach(s => {
            screw(s * 0.36, 1.7625, 0.005); [[468, 366], [468, 402], [222, 390], [186, 96]].forEach(q => { const p = at(...q); screw(s * p[0], p[1], 0.0048); }); const e = at(178, 456); screw(s * e[0], e[1], 0.0032, 2);
            // dva řemínky, před uchem a za uchem, se spojí pod čelistí v přezce
            const A = on(s * at(478, 440)[0], 1.703, -0.003), B = on(s * at(252, 490)[0], 1.684, -0.003), J = [0.03, 1.602, -s * 0.069]; ribbon(G, [A, [0.05, 1.672, -s * 0.083], [0.038, 1.632, -s * 0.076], J], [0.0078, 0.001, 0]); ribbon(G, [B, [-0.014, 1.652, -s * 0.085], [0.01, 1.62, -s * 0.077], J], [0.0056, 0.0052, 0]);
            G.prim(1, new T.BoxGeometry(0.017, 0.03, 0.0055).rotateX(s * 0.25).translate(0.031, 1.604, -s * 0.0705), "hed", "black"); G.prim(1, new T.BoxGeometry(0.021, 0.0045, 0.0075).rotateX(s * 0.25).translate(0.031, 1.604, -s * 0.071), "hed", "black");
        });
        ribbon(G, [[0.031, 1.604, 0.069], [0.045, 1.582, 0.054], [0.062, 1.571, 0.028], [0.067, 1.568, 0], [0.062, 1.571, -0.028], [0.045, 1.582, -0.054], [0.031, 1.604, -0.069]], [0.0078, 0.0015, 0]);
        if (kind === "p") { const p = []; for (let i = 0; i <= 12; i++) p.push(visorPt((i / 6 - 1) * 1.12, 1.7605)); G.prim(1, wire(p, 0.0014), "hed", "black"); }
        else G.prim(2, new T.CapsuleGeometry(0.007, 0.03, 3, 6).rotateX(Math.PI / 2).translate(0.128, 1.626, 0), "hed", "steel");      // píšťalka rozhodčího
        return;
    }
    G.grid(1, 40, 8, (i, j) => { const az = (i / 20 - 1) * 1.5, p = on(az, rim(az) + 0.002 + (1.6 - rim(az)) * j / 8, -0.005); return { p, u: [0, 0], b: [["hed", 1]], o: [0, 1.706, 0] }; });      // vnitřek brady
    // těsnění kolem otvoru masky
    const ring2 = []; for (let i = 0; i <= 14; i++) { const a = (i / 7 - 1) * 0.89; ring2.push(on(a, maskOpen(a)[1], -0.001)); } for (let i = 0; i <= 14; i++) { const a = (1 - i / 7) * 0.89; ring2.push(on(a, maskOpen(a)[0], -0.001)); } ring2.push(ring2[0]); G.prim(1, new T.TubeGeometry(new T.CatmullRomCurve3(ring2.map(p => new T.Vector3(...p))), 110, 0.0034, 6), "hed", "black");
    // mřížka „kočičí oči“
    const cg = (a, y) => { const p = shellPt(a, rimEl(a, "g", y), "g", true), l = Math.hypot(p[0], p[2]), o = 0.014 + 0.01 * Math.cos(a * 1.5) + Math.max(0, 1.63 - y) * 0.3; return [p[0] * (1 + o / l), y, p[2] * (1 + o / l)]; }, bar = (pts, r) => { const q = []; new T.CatmullRomCurve3(pts.map(p => new T.Vector3(p[0], p[1], 0))).getPoints(14).forEach(p => q.push(cg(p.x, p.y))); G.prim(2, new T.TubeGeometry(new T.CatmullRomCurve3(q.map(p => new T.Vector3(...p))), 26, r || 0.0021, 7), "hed", "steel"); };
    bar([[-0.88, 1.744], [-0.5, 1.765], [0, 1.77], [0.5, 1.765], [0.88, 1.744]], 0.0029); bar([[-0.74, 1.618], [-0.4, 1.6], [0, 1.594], [0.4, 1.6], [0.74, 1.618]], 0.0029);
    [-1, 1].forEach(s => {
        const b = (l, r) => bar(l.map(p => [p[0] * s, p[1]]), r); b([[0.88, 1.744], [0.89, 1.69], [0.74, 1.618]], 0.0029); b([[0.035, 1.77], [0.04, 1.7], [0.04, 1.64], [0.03, 1.594]]);
        b([[0.06, 1.769], [0.12, 1.747], [0.4, 1.742], [0.62, 1.748], [0.74, 1.758]]); b([[0.88, 1.742], [0.76, 1.7], [0.5, 1.662], [0.22, 1.66], [0.04, 1.69]]); b([[0.04, 1.654], [0.2, 1.634], [0.45, 1.632], [0.7, 1.655], [0.885, 1.7]]); b([[0.42, 1.767], [0.58, 1.73], [0.66, 1.67], [0.56, 1.608]]); b([[0.04, 1.612], [0.2, 1.618], [0.4, 1.601]]);
        screw(s * 0.97, 1.742, 0.0052, 2); screw(s * 0.86, 1.61, 0.0052, 2); screw(s * 0.1, 1.581, 0.0048, 2);
        [[1.742, 1.755], [1.628, 1.662]].forEach(y => { const p = []; for (let i = 0; i <= 8; i++) p.push(on(s * (0.99 + i * 0.115), y[0] + (y[1] - y[0]) * i / 8, 0.0028)); ribbon(G, p, [0, 0.0085, 0]); });       // řemínky k týlnímu dílu
    });
}
function visorPt(az, y) { const h = (1.757 - y) / 0.135; return [0.01 + Math.cos(az) * (0.121 + 0.016 * Math.sin(h * 2.4)), y, -Math.sin(az) * (0.1005 + 0.002 * h)]; }
function visorGeo() {          // průhledný štít do poloviny obličeje
    const G = new Geo3(); G.grid(0, 28, 8, (i, j) => { const t = j / 8, a = (i / 14 - 1) * (1.12 - 0.1 * t * t); return { p: visorPt(a, 1.76 - 0.098 * t), u: [0, 0], b: [["hed", 1]], o: HC }; });
    return headGeo(G);
}
function hallEnv() {           // odrazy světel haly na lesklých plochách
    const s = new T.Scene(), add = (w, h, d, x, y, z, c, k) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k) })); m.position.set(x, y, z); s.add(m); }; s.background = new T.Color("#1a2130");
    add(40, 0.1, 24, 0, -2, 0, "#7d8ea3", 0.5); for (let i = -2; i <= 2; i++) { add(4.4, 0.1, 1.5, i * 6, 8, -4.5, "#ffffff", 13); add(4.4, 0.1, 1.5, i * 6, 8, 4.5, "#ffffff", 13); } [-1, 1].forEach(q => { add(26, 2.4, 0.2, 0, 3.5, q * 13, "#cfdcf0", 1.6); add(40, 1.4, 0.2, 0, -0.8, q * 11, "#dfe7f2", 0.8); add(0.2, 1.4, 22, q * 19, -0.8, 0, "#dfe7f2", 0.8); add(0.2, 2.4, 12, q * 19, 4, 0, "#cfdcf0", 1.6); });
    const p = new T.PMREMGenerator(R.rn), t = p.fromScene(s, 0.012).texture; p.dispose(); s.traverse(o => { if (o.geometry) { o.geometry.dispose(); o.material.dispose(); } }); return t;
}
function helmColors(kit, ref) { if (ref) return { main: "#0c0f15", acc: "#e5e7eb" }; const b = kit.body, y = kit.yoke || b, t = kit.trim || "#ffffff", p = kit.pants || "#1f2937", ok = c => kitLum(c) < 0.85; const main = ok(y) ? y : ok(b) ? b : ok(t) ? t : p; return { main, acc: [t, b, y, "#ffffff"].find(c => c !== main && Math.abs(kitLum(c) - kitLum(main)) > 0.18) || "#ffffff" }; }
function paintHelm(h) {
    const W = 2048, H = 1024, c = h.cv.getContext("2d"), hk = h.cv.width / W, g = h.kind === "g", k = g ? "g" : "p", X = a => (a / 6.2832 + 0.5) * W, Y = (y, a) => (1 - (rimEl(a || 0, k, y) - E0) / (1.5708 - E0)) * H, { main, acc } = helmColors(h.kit, h.kind === "r"), ink = kitLum(main) > 0.5 ? "#0f172a" : "#ffffff"; c.setTransform(hk, 0, 0, hk, 0, 0); c.globalCompositeOperation = "source-over"; c.clearRect(0, 0, W, H); c.fillStyle = main; c.fillRect(0, 0, W, H); c.textAlign = "center"; c.textBaseline = "middle";
    const poly = (col, l, s) => { c.fillStyle = col; c.beginPath(); const n = l.length; l.forEach((p, i) => { const q = l[(i + 1) % n]; for (let m = 0; m < 10; m++) { const a = s * (p[0] + (q[0] - p[0]) * m / 10), y = p[1] + (q[1] - p[1]) * m / 10; c.lineTo(X(a), Y(y, a)); } }); c.fill(); };
    const text = (s, a, y, px, sx, col, rot) => { c.save(); c.translate(X(a), Y(y, a)); c.rotate(rot || 0); c.scale(sx, 1); c.font = "italic " + px + "px " + FN; c.fillStyle = col || ink; c.fillText(s, 0, 0); c.restore(); };
    if (!g) {
        if (h.kind === "p") { const q = c.createLinearGradient(0, Y(1.803), 0, Y(1.775)); [[0, "#f4f7fb"], [0.45, "#aeb9c6"], [0.55, "#e9eef4"], [1, "#8e9aa8"]].forEach(s => q.addColorStop(s[0], s[1])); poly("rgba(0,0,0,.45)", HP1.inner.map(p => [p[0] / ARC1 * 0.97, p[1]]), 1); c.save(); c.translate(X(0), Y(1.7885)); c.scale(1.5, 1); c.font = "italic 92px " + FN; c.fillStyle = ink === "#ffffff" ? "#e8edf3" : ink; c.fillText(h.abbr, 0, 4); c.restore(); [-1, 1].forEach(s => { const q = ph([[322, 240]])[0]; text(h.abbr, s * q[0] / ARC1, q[1], 88, 1.5, ink, 0); poly("#07090c", HP1.clip.map(p => [p[0] / ARC1, p[1]]), s); }); }
        c.globalCompositeOperation = "destination-out"; VENTS.forEach(n => { const l = HP1[n].map(p => [p[0] / ARC1, p[1]]); poly("#000", l, 1); if (n !== "slot") poly("#000", l, -1); });      // skutečné díry, pod nimi je vložka
    } else {
        // maska: týmové klíny, pruhy a logo na obou stranách
        const b2 = acc, third = [h.kit.body, h.kit.trim, "#ffffff"].find(q => q && q !== main && q !== acc) || "#ffffff", mv = R.match && h.ti !== undefined ? hash("maska " + R.match.T[h.ti].g.p.n) % 3 : 0; if (mv === 1) [-1, 1].forEach(s => { poly(third, [[0.72, 1.83], [3.15, 1.83], [3.15, 1.5], [0.6, 1.5], [1.0, 1.585], [0.78, 1.64], [1.12, 1.7], [0.82, 1.755]], s); poly(b2, [[0.85, 1.83], [3.15, 1.83], [3.15, 1.5], [0.78, 1.5], [1.14, 1.585], [0.92, 1.64], [1.26, 1.7], [0.96, 1.755]], s); });
        else if (mv === 2) [-1, 1].forEach(s => { [0, 1, 2].forEach(i => { const y = 1.61 + i * 0.055; poly(i === 1 ? third : b2, [[1.0, y - 0.012], [2.2, y + 0.018], [3.15, y + 0.05], [3.15, y + 0.016], [2.2, y - 0.012], [0.8, y - 0.032]], s); }); poly(b2, [[0, 1.5], [3.15, 1.5], [3.15, 1.545], [1.6, 1.555], [0, 1.575]], s); poly(b2, [[0, 1.81], [0.22, 1.8], [0.5, 1.83], [0, 1.83]], s); });
        else [-1, 1].forEach(s => {
            poly(third, [[0, 1.5], [0.95, 1.5], [1.75, 1.6], [1.2, 1.605], [1.0, 1.64], [0.85, 1.6], [0, 1.575]], s); poly(b2, [[0, 1.5], [0.8, 1.5], [1.45, 1.575], [1.0, 1.585], [0.8, 1.578], [0, 1.555]], s); poly(b2, [[0.3, 1.83], [0.5, 1.83], [0.95, 1.775], [0.85, 1.765]], s); poly(third, [[0.56, 1.83], [0.64, 1.83], [1.04, 1.775], [0.99, 1.772]], s); poly(b2, [[2.35, 1.83], [3.15, 1.83], [3.15, 1.56], [2.75, 1.6], [2.5, 1.72]], s); poly(third, [[2.25, 1.83], [2.33, 1.83], [2.47, 1.72], [2.72, 1.6], [2.62, 1.6], [2.38, 1.72]], s); });
        const pxm = W / 6.2832 / 0.125, pym = Math.abs(Y(1.68, 1.5) - Y(1.72, 1.5)) / 0.04;        // bodů textury na metr vodorovně a svisle, aby logo nebylo zkreslené
        [-1, 1].forEach(s => { c.save(); c.translate(X(s * 1.46), Y(1.703, s * 1.46)); c.scale(pxm, pym); const S2 = 0.074; c.shadowColor = kitLum(main) > 0.5 ? "rgba(0,0,0,.6)" : "rgba(255,255,255,.95)"; c.shadowBlur = 14; if (h.logo) { const q = Math.min(S2 / h.logo.width, S2 / h.logo.height); for (let i = 0; i < 2; i++) c.drawImage(h.logo, -h.logo.width * q / 2, -h.logo.height * q / 2, h.logo.width * q, h.logo.height * q); c.restore(); } else { c.restore(); text(h.abbr, s * 1.46, 1.703, 200, 1.2); } });
        text(h.abbr, 0, 1.788, 84, 1.5); [-1, 1].forEach(s => { [[0.275, 1.7], [0.2, 1.775]].forEach(q => { c.fillStyle = "#030405"; c.beginPath(); c.ellipse(X(s * q[0] / ARC1), Y(q[1], s * q[0] / ARC1), 0.0085 * pxm, 0.0085 * pym, 0, 0, 7); c.fill(); }); }); poly("#030405", [[-0.2, 1.57], [0.2, 1.57], [0.2, 1.566], [-0.2, 1.566]], 1);
        c.globalCompositeOperation = "destination-out"; c.fillStyle = "#000"; c.beginPath(); for (let i = 0; i <= 60; i++) { const a = (i / 30 - 1) * 0.899; c.lineTo(X(a), Y(maskOpen(a)[1], a)); } for (let i = 0; i <= 60; i++) { const a = (1 - i / 30) * 0.899; c.lineTo(X(a), Y(maskOpen(a)[0], a)); } c.fill();
    }
    h.mat.map.needsUpdate = true;
}
function helmMats(kind, kit, ti) {
    const key = kind + ti; R.helmM = R.helmM || {}; if (R.helmM[key]) return R.helmM[key].set; R.env = R.env || hallEnv();
    R.mBlack = R.mBlack || new T.MeshStandardMaterial({ color: "#0b0d11", roughness: 0.6, side: T.DoubleSide }); R.mChrome = R.mChrome || new T.MeshStandardMaterial({ color: "#e6ebf1", roughness: 0.14, metalness: 1, envMap: R.env, envMapIntensity: 1.2 });
    const hk = R.q > 0 ? 1 : 0.5, cv = canvas(2048 * hk, 1024 * hk), mat = new T.MeshStandardMaterial({ map: tex(cv), normalMap: shellNormals(kind === "g" ? "g" : "p"), normalMapType: T.ObjectSpaceNormalMap, roughness: 0.2, metalness: 0, envMap: R.env, envMapIntensity: 0.95, alphaTest: 0.5 });
    const h = R.helmM[key] = { cv, mat, kind, kit, ti, logo: R.logos[ti], abbr: ti === undefined ? "" : db.teams[R.match.teams[ti]].abbr || "", set: [mat, R.mBlack, R.mChrome] }; paintHelm(h); return h.set;
}
function freeHelms() { Object.values(R.helmM || {}).forEach(h => { h.mat.map.dispose(); h.mat.dispose(); }); R.helmM = {}; }
// hokejka: počátek je konec násady v horní ruce, dolů -Y, čepel míří k +X
// hokejka: omotaný konec, hůl, krček a zahnutá čepel; vzhled podle fotek kreslí paintStick(). Čepel má vlastní kost, aby vždy ležela na podlaze.
function stickGeo(G, gk, hand) {
    const b = { seg: 12, e: 4 }, L = STICK;
    // zakončení a pár závitů pásky
    const tape = [ring(0, 0.024, 0, 0.002, 0.002, "stk"), ring(0, 0.022, 0, 0.0175, 0.0135, "stk"), ring(0, 0.012, 0, 0.021, 0.017, "stk"), ring(0, -0.004, 0, 0.021, 0.017, "stk"), ring(0, -0.012, 0, 0.0175, 0.013, "stk")];
    for (let i = 0; i < 4; i++) tape.push(ring(0, -0.016 - i * 0.012, 0, 0.0178, 0.0132, "stk"), ring(0, -0.022 - i * 0.012, 0, 0.0168, 0.0121, "stk")); G.loft(1, tape, { ...b, uv: "tape" });
    const stem = rs => slab(G, rs, [1, 0, 0], [0, 0, 1], 5, (q, v, j) => [clamp(-rs[j].c[1] / L, 0, 1) * 2047, 64 - q * v * 60]);
    if (gk) stem([ring(0, 0, 0, 0.0158, 0.0112, "stk"), ring(0, -0.3, 0, 0.0158, 0.0112, "stk"), ring(0, -0.584, 0, 0.0165, 0.012, "stk"), ring(0.0005, -0.586, 0, 0.0168, 0.012, "stk"), ring(0.012, -0.64, 0, 0.044, 0.0125, "stk"), ring(0.014, -0.8, 0, 0.047, 0.0125, "stk"), ring(0.014, -1.0, 0, 0.047, 0.0125, "stk"), ring(0.014, -L + 0.07, 0, 0.047, 0.0125, "stk"), ring(0.014, -L + 0.02, 0, 0.046, 0.011, [["stk", 0.4], ["bld", 0.6]]), ring(0.02, -L, 0, 0.036, 0.009, "bld")]);
    else stem([ring(0, 0, 0, 0.0158, 0.0112, "stk"), ring(0, -0.5, 0, 0.0158, 0.0112, "stk"), ring(0, -1.05, 0, 0.0158, 0.0112, "stk"), ring(0, -1.15, 0, 0.0137, 0.0098, "stk"), ring(0, -L + 0.07, 0, 0.0145, 0.0088, "stk"), ring(0.003, -L + 0.035, 0, 0.019, 0.0078, [["stk", 0.55], ["bld", 0.45]]), ring(0.01, -L + 0.012, 0, 0.026, 0.0068, "bld"), ring(0.016, -L - 0.008, 0, 0.02, 0.005, "bld")]);
    // čepel: osa X od paty ke špičce, zahnutí na forhand, zaoblená pata i špička
    const n = gk ? 0.39 : 0.31, H = gk ? 0.046 : 0.037, N = 26, rs = [], cur = t => -hand * (gk ? 0.03 : 0.045) * Math.pow(Math.max(0, t - 0.15) / 0.85, 1.8);
    for (let i = 0; i <= N; i++) { const t = i / N, e = Math.min(1, Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, 0.1 - t) / 0.1, 2)))) * Math.sqrt(Math.max(0.002, 1 - Math.pow(Math.max(0, t - 0.8) / 0.2, 2.4))), rise = 0.014 * Math.pow(t, 3) + 0.005 * Math.pow(1 - t, 4), w = 0.82 + 0.18 * smooth(t * 2.5); rs.push(ring(-0.022 + t * n, -L + rise + (w - 1) * H * 0.5, cur(t), H * e * w, 0.0062 - 0.0026 * t, "bld")); }
    slab(G, rs, [0, 1, 0], [0, 0, 1], 3, (q, v, j) => [(q > 0 ? 2 : 1026) + j / N * 1020, 192 - v * rs[j].a / H * 60]);
}

// lapačka: hluboká kapsa mezi palcem a prsty, výplet, polstrovaný hřbet po prstech a široká manžeta. Dlaň míří k +X, prsty k -Y, palec k -Z.
let TRAP_C = [0.1, 0.745, -0.2]; const TRAP_A = 0.72;      // střed lapačky v klidové póze a úhel výpletu (kloub vede od patky k výpletu)
// zavření lapačky: kost prstů = kost ruky otočená kolem kloubu o úhel k (0 otevřená, 1 zavřená)
function trapClose(f, k) {
    const h = f.bones[BI.haL], l = f.bones[BI.lap]; l.position.copy(h.position); l.quaternion.copy(h.quaternion); if (k < 0.002) return;
    const c = V(TRAP_C[0] - REST.haL[0], TRAP_C[1] - REST.haL[1], TRAP_C[2] - REST.haL[2]), q = new T.Quaternion().setFromAxisAngle(V(0, -Math.cos(TRAP_A), -Math.sin(TRAP_A)), -1.15 * k);
    l.quaternion.multiply(q); l.position.add(c.clone().sub(c.clone().applyQuaternion(q)).applyQuaternion(h.quaternion));
}
function trapper(G, z) {
    // obrys podle fotek: vysoká prstová část se zaobleným koncem, rovná palcová strana, nahoře mezi palcem a prsty síťový košíček, dole rovná manžeta se značkou
    const C = [0.1, 0.72, z - 0.02], pw = (x, n) => Math.pow(Math.abs(x), n);
    const R0 = a => { const c = Math.cos(a), s = Math.sin(a), U = c >= 0 ? 0.178 : 0.088, W = s >= 0 ? 0.102 : 0.122, n = s >= 0 ? 3.2 : 2.3; return 1 / Math.pow(pw(c / U, n) + pw(s / W, n), 1 / n) * (1 + 0.07 * Math.exp(-Math.pow(a - 0.72, 2) / 0.12)); };
    const wrap = a => a > Math.PI ? a - 2 * Math.PI : a, pt = (a, r, x) => [C[0] + x, C[1] - Math.cos(a) * r, C[2] - Math.sin(a) * r], rim = a => 0.03 + 0.012 * Math.cos(a - 0.4) + 0.008 * Math.sin(2 * a);
    const A0 = 0.27, A1 = 1.2, Q0 = 0.4, web = a => a > A0 && a < A1, N = 64; TRAP_C = C;
    // prstová polovina (za čarou od patky k výpletu) visí na kosti lap, pruh 5 cm kolem kloubu se plynule míchá, aby se kůže netrhala
    const B = q => { const s = (C[2] - q[2]) * Math.cos(TRAP_A) - (C[1] - q[1]) * Math.sin(TRAP_A), w = clamp(0.5 - s / 0.05, 0, 1); return w < 0.005 ? [["haL", 1]] : w > 0.995 ? [["lap", 1]] : [["haL", 1 - w], ["lap", w]]; };
    const dep = (a, q) => rim(a) - 0.05 * (1 - Math.pow(q, 1.8)) * (1 + 0.5 * Math.exp(-Math.pow(a - 0.72, 2) / 0.2) * q);      // mělká dlaň, nejhlubší pod košíčkem
    const hole = (i, j, n) => { const a = wrap((i + 0.5) / N * 2 * Math.PI); return web(a) && j < n; };      // košíček je průhledný: kůže tam není, jen síť
    // dlaň a kapsa (prošití do kosočtverců jako na fotce)
    G.grid(1, N, 10, (i, j) => { const a = wrap(i / N * 2 * Math.PI), q = 1 - j / 10, r = R0(a) * 0.97 * q, seam = 0.005 * Math.abs(Math.cos(a * 5)) * smooth((q - 0.3) * 4) * smooth((1 - q) * 8); const p = pt(a, r, dep(a, q) + seam); return { p, o: [C[0] - 0.9, C[1], C[2]], u: swUV("gmain"), b: B(p) }; }, true, (i, j) => hole(i, j, 6));
    // hřbet s prsty (zaoblený, polstrovaný)
    G.grid(1, N, 10, (i, j) => { const a = wrap(i / N * 2 * Math.PI), q = 1 - j / 10, r = R0(a) * (j === 0 ? 1 : 1.03 * Math.sin(q * Math.PI / 2)), y = Math.cos(a) * r, f = y > -0.02 ? 0.008 * Math.abs(Math.cos((Math.sin(a) * r + 0.02) * 40)) : 0; const p = pt(a, r, j === 0 ? rim(a) : rim(a) - 0.02 - (0.12 + f) * (1 - Math.pow(q, 3.2))); return { p, o: [C[0] + 0.9, C[1], C[2]], u: swUV("gmain"), b: B(p) }; }, true, (i, j) => hole(i, j, 6));
    // srolovaný lem kolem celé lapačky
    const loop = []; for (let i = 0; i < 64; i++) { const a = wrap(i / 64 * 2 * Math.PI), p = pt(a, R0(a), rim(a)); loop.push(new T.Vector3(p[0], p[1], p[2])); } G.prim(1, new T.TubeGeometry(new T.CatmullRomCurve3(loop, true), 128, 0.0095, 8, true), B, "gmain");
    // okraje košíčku: palcový sloupek a prstová hrana, na které je síť přišněrovaná
    const edge = pts => G.prim(1, new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p => new T.Vector3(p[0], p[1], p[2]))), pts.length * 4, 0.008, 8), B, "gacc");
    const col = (a, s) => { const P = []; for (let k = 0; k <= 6; k++) { const q = Q0 + (1 - Q0) * k / 6; P.push(pt(a, R0(a) * q, dep(a, q) + s)); } return P; };
    edge(col(A0, 0)); edge(col(A1, 0)); { const P = []; for (let k = 0; k <= 8; k++) { const a = A0 + (A1 - A0) * k / 8; P.push(pt(a, R0(a) * Q0, dep(a, Q0))); } edge(P); }
    // síť košíčku: kosočtverce, prohnutá jako kapsa
    const net = (u, v) => { const a = A0 + (A1 - A0) * u, q = Q0 + (1 - Q0) * v; return pt(a, R0(a) * q, dep(a, q) - 0.012 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI)); };
    [1, -1].forEach(f2 => { for (let k = -1.05; k <= 2.05; k += 0.15) { const P = []; for (let u = 0; u <= 1.0001; u += 0.04) { const v = f2 > 0 ? k - u : u - k + 0.5; if (v >= 0 && v <= 1) P.push(net(u, v)); } if (P.length > 2) G.prim(1, wire(P, 0.0024), B, "glace"); } });
    // šněrování: lem po obvodu a sloupky košíčku
    for (let i = 0; i < 34; i++) { const a = wrap(A1 + 0.15 + i * (2 * Math.PI - (A1 - A0) - 0.3) / 33), r = R0(a), x = rim(a); G.prim(1, wire([pt(a - 0.02, r * 0.955, x + 0.006), pt(a, r, x + 0.011), pt(a + 0.02, r * 1.03, x + 0.001)], 0.0024), B, "glace"); }
    [A0, A1].forEach(a => { for (let k = 0; k < 6; k++) { const q = Q0 + (1 - Q0) * (k + 0.5) / 6, d = a === A0 ? -1 : 1; G.prim(1, wire([pt(a - 0.05 * d, R0(a) * q * 0.99, dep(a, q) + 0.004), pt(a, R0(a) * q, dep(a, q) + 0.013), pt(a + 0.07 * d, R0(a) * q * 1.01, dep(a, q) + 0.002)], 0.0028), B, "glace"); } });
    // polstrovaný hřbet: dvě prošité destičky přes prsty (fotka 1 a 5)
    [[0.69, 0.05, 0.078, 0.0], [0.612, 0.036, 0.07, 0.006]].forEach(([y, ry, rz, dx]) => G.prim(1, new T.SphereGeometry(1, 20, 12).scale(0.016, ry, rz).translate(C[0] - 0.098 + dx, y, C[2] + 0.02), B, "gacc"));
    // zápěstí a rovná manžeta se značkou (plocha dole, celá šířka lapačky)
    G.loft(1, [ring(0, 0.96, z, 0.052, 0.056, "faL"), ring(0.005, 0.9, z, 0.05, 0.06, [["faL", 0.4], ["haL", 0.6]]), ring(0.0, 0.84, z, 0.04, 0.066, "haL"), ring(0.0, 0.8, z, 0.03, 0.05, "haL")], { seg: 14, uv: "black" });
    const zc = C[2] + 0.006, cw = [["haL", 1]], ct = [["haL", 0.7], ["faL", 0.3]];
    G.loft(1, [ring(0.035, 0.972, zc, 0.03, 0.08, ct), ring(0.035, 0.962, zc, 0.066, 0.118, ct), ring(0.04, 0.9, zc, 0.07, 0.122, cw), ring(0.042, 0.81, zc, 0.068, 0.12, cw), ring(0.04, 0.797, zc, 0.03, 0.09, cw)], { seg: 28, uv: "gmain", e: 5 });
    G.prim(1, new T.BoxGeometry(0.006, 0.014, 0.236).translate(0.11, 0.82, zc), cw, "gacc"); G.prim(1, new T.BoxGeometry(0.006, 0.01, 0.236).translate(0.11, 0.948, zc), cw, "gacc");      // pruhy na manžetě
    G.loft(1, [ring(0, 1.135, z, 0.085, 0.085, "faL"), ring(0, 1.132, z, 0.112, 0.118, "faL"), ring(0, 1.085, z, 0.11, 0.116, "faL"), ring(0, 1.08, z, 0.1, 0.106, "faL")], { seg: 22, uv: "gacc", e: 3.4 });
    G.loft(1, [ring(0, 1.082, z, 0.106, 0.112, "faL"), ring(0, 1.03, z, 0.1, 0.107, "faL"), ring(0, 0.985, z, 0.086, 0.094, "faL"), ring(0, 0.98, z, 0.045, 0.05, "faL")], { seg: 22, uv: "gmain", e: 3.4 });
    TRAP_LOGO = [0.1135, 0.885, zc];
}
// značka na manžetě lapačky: samostatná destička na kosti ruky (kresba z plátna, stejná pro všechny brankáře)
let TRAP_LOGO = null;
function trapLogo(bone) {
    if (!TRAP_LOGO) return;
    if (!R.trapLogoM) {
        const cv = canvas(512, 192), c = cv.getContext("2d"); c.fillStyle = "#15171b"; c.beginPath(); if (c.roundRect) c.roundRect(4, 4, 504, 184, 26); else c.rect(4, 4, 504, 184); c.fill();
        c.strokeStyle = "rgba(255,255,255,.35)"; c.lineWidth = 5; c.stroke(); knapperK(c, 96, 96, 118, "#e0323c");
        c.save(); c.translate(330, 98); c.transform(1, 0, -0.18, 1, 0, 0); c.font = "92px " + FN; c.textAlign = "center"; c.textBaseline = "middle"; c.scale(Math.min(1, 300 / c.measureText("KNAPPER").width), 1); c.fillStyle = "#f1f3f6"; c.fillText("KNAPPER", 0, 0); c.restore();
        const tx = new T.CanvasTexture(cv); tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = 4;
        R.trapLogoM = new T.MeshStandardMaterial({ map: tx, roughness: 0.5, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
        R.trapLogoG = new T.PlaneGeometry(0.2, 0.075).rotateY(Math.PI / 2).rotateX(Math.PI);      // plocha čelem k +X (dlaň), čte se zleva doprava z pohledu střelce
    }
    const m = new T.Mesh(R.trapLogoG, R.trapLogoM); m.position.set(TRAP_LOGO[0] - REST.haL[0], TRAP_LOGO[1] - REST.haL[1], TRAP_LOGO[2] - REST.haL[2]); m.castShadow = false; bone.add(m); return m;
}
/* ---------- HOKEJKY A RUKAVICE PODLE FOTEK ----------
   Šest hráčských a tři brankářské hokejky. Každý má svou podle jména, takže ji drží v každém zápase stejnou.
   Kresba má 2048×256 bodů: nahoře hůl od konce násady k patě, dole čepel zepředu a zezadu. Je společná pro všechny, kdo mají stejný model. */
function stickNo(kind, p) { return hash("hokejka " + ((p && p.n) || "x")) % 9973 % (kind === "g" ? 3 : 6) + (kind === "g" ? 6 : 0); }
const BAUER = [[[.1, .5, .72, .5, .82, .6, .82, .9, .1, .9, .1, .1, .7, .1, .8, .2, .8, .4, .72, .5]], [[.1, .1, .8, .1, .8, .9, .1, .9, .1, .5, .8, .5]], [[.1, 0, .1, .9, .8, .9, .8, 0]], [[.82, .9, .1, .9, .1, .1, .8, .1, .8, .5, .1, .5]], [[.1, 1, .1, .1, .8, .1, .8, .5, .1, .5], [.45, .5, .8, 1]]];
// nápis uprostřed bodu x, y; up = čte se směrem od čepele k rukám; ln = barva obrysu
function bauerWord(c, x, y, h, col, up, ln) {
    c.save(); c.translate(x, y); if (up) c.rotate(Math.PI); c.scale(h, h); c.transform(1, 0, -0.22, 1, 0, 0); c.translate(-2.85, -0.5); c.lineJoin = "miter"; c.lineCap = "butt";
    (ln ? [[ln, 0.31], [col, 0.17]] : [[col, 0.22]]).forEach(([k, w]) => { c.strokeStyle = k; c.lineWidth = w; BAUER.forEach((l, i) => l.forEach(q => { c.beginPath(); for (let j = 0; j < q.length; j += 2) c.lineTo(q[j] * 1.1 + i * 1.18, q[j + 1]); c.stroke(); })); }); c.restore();
}
function stickWord(c, t, x, y, h, len, col, up, ln) { c.save(); c.translate(x, y); if (up) c.rotate(Math.PI); c.transform(1, 0, -0.2, 1, 0, 0); c.font = "100px " + FN; c.textAlign = "center"; c.textBaseline = "alphabetic"; c.scale(len / c.measureText(t).width, h / 73); if (ln) { c.lineWidth = 9; c.strokeStyle = ln; c.strokeText(t, 0, 36); } c.fillStyle = col; c.fillText(t, 0, 36); c.restore(); }
function bauerMark(c, x, y, h, col) { c.save(); c.translate(x, y); c.scale(h, h); c.strokeStyle = col; c.lineJoin = "round"; c.lineWidth = 0.17; c.beginPath(); c.moveTo(-0.5, -0.35); c.lineTo(0.45, 0.12); c.lineTo(0.3, 0.42); c.lineTo(0.02, 0.3); c.lineTo(0.22, -0.45); c.stroke(); c.beginPath(); c.moveTo(0, 0.05); c.lineTo(-0.35, 0.45); c.stroke(); c.restore(); }
function knapperK(c, x, y, h, col, ln) { c.save(); c.translate(x, y); c.scale(h, h); c.lineJoin = "miter"; c.lineCap = "butt"; (ln ? [[ln, 0.3], [col, 0.17]] : [[col, 0.18]]).forEach(([k, w]) => { c.strokeStyle = k; c.lineWidth = w; [[-.16, -.5, -.36, .5], [.5, -.5, .1, -.42, -.16, .02, .12, .06, .3, .5], [.36, -.22, .06, .02]].forEach(q => { c.beginPath(); for (let i = 0; i < q.length; i += 2) c.lineTo(q[i], q[i + 1]); c.stroke(); }); }); c.restore(); }
function paintStick(m) {
    const k = R.q > 0 ? 1 : 0.5, cv = canvas(2048 * k, 256 * k), c = cv.getContext("2d"), gk = m > 5, r = rng(40 + m), W2 = gk ? 94 : 32, BL = gk ? 390 : 310, BH = gk ? 92 : 74;
    const box = (x0, x1, col) => { c.fillStyle = col; c.fillRect(x0, -60, x1 - x0, 120); }, fade = (x0, x1, a, b) => { const g = c.createLinearGradient(x0, 0, x1, 0); g.addColorStop(0, a); g.addColorStop(1, b); box(x0, x1, g); }, poly = (col, ...q) => { c.fillStyle = col; c.beginPath(); for (let i = 0; i < q.length; i += 2) c.lineTo(q[i], q[i + 1]); c.fill(); }, line = (col, w, ...q) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); for (let i = 0; i < q.length; i += 2) c.lineTo(q[i], q[i + 1]); c.stroke(); };
    const streaks = (x, dir, len, col, n, h) => { for (let i = 0; i < n; i++) { const y = -h / 2 + h * (i + 0.5) / n, l = len * (0.35 + r() * 0.65); poly(col, x, y - h / n * 0.55, x + dir * l, y, x, y + h / n * 0.55); } };
    // hůl: x = milimetry od konce násady, y = napříč (w milimetrů), kladné dolů
    const shaft = (w, f) => { c.save(); c.setTransform(k, 0, 0, k, 0, 0); c.beginPath(); c.rect(0, 0, 2048, 128); c.clip(); c.translate(0, 64); c.scale(2048 / 1300, 120 / w); f(); c.restore(); };
    // čepel: x = milimetry od paty, y od středu; kreslí se pro obě strany, nápis je vždy čitelný
    const blade = f => [0, 1].forEach(s => { c.save(); c.setTransform(k, 0, 0, k, 0, 0); c.beginPath(); c.rect(s * 1024, 128, 1024, 128); c.clip(); c.translate(s * 1024, 192); c.scale(1024 / BL, 120 / BH); f((x, y, rot, g) => { c.save(); c.translate(x, y); c.rotate(rot); if (s) c.scale(-1, 1); g(); c.restore(); }); c.restore(); });
    const weave = (a, b) => { box(0, BL, a); c.fillStyle = b; for (let x = 0; x < BL; x += 16) for (let y = -48, j = 0; y < 48; y += 8, j++) if ((x / 16 + j) % 2) { c.beginPath(); c.moveTo(x, y + 4); c.lineTo(x + 8, y); c.lineTo(x + 16, y + 4); c.lineTo(x + 8, y + 8); c.fill(); } };
    if (m === 0) {         // bílá s fialovou
        shaft(W2, () => { box(0, 1300, "#f1f1f4"); poly("#7a2a9c", 60, -16, 215, -16, 262, 16, 60, 6); poly("#5d1c7c", 60, 6, 262, 16, 60, 16); stickWord(c, "PROTO", 160, -3, 10, 84, "#ffffff", true); bauerWord(c, 415, 0, 19, "#f7f7f9", true, "#9d8fa6"); poly("#b9b0a6", 590, -16, 665, -16, 610, 16, 590, 16); poly("#c9c2ba", 700, -16, 800, -16, 760, 16, 660, 16); poly("#aaa39c", 830, -16, 910, -16, 890, 16, 790, 16); poly("#c9c2ba", 950, -16, 1060, -16, 1075, 16, 930, 16); stickWord(c, "PROTO", 830, 0, 21, 400, "#fbfbfd", true, "#d3cdd2"); poly("#6b2a8a", 1055, -6, 1090, -10, 1082, 8, 1050, 10); });
        blade(() => { box(0, BL, "#e6e7ea"); fade(0, 60, "rgba(255,255,255,.8)", "rgba(255,255,255,0)"); });
    } else if (m === 1) {  // šedá se žlutým přechodem
        shaft(W2, () => { box(0, 1300, "#17181b"); poly("#d8dde2", 150, -16, 260, -16, 190, 2, 110, 2); poly("#e6e21c", 70, -16, 105, -16, 85, 0, 55, 0); line("#8c1f2c", 3, 0, 12, 330, 12); fade(250, 420, "#17181b", "#9aa0a6"); box(420, 620, "#9aa0a6"); fade(620, 720, "#9aa0a6", "#c9c81e"); fade(720, 830, "#c9c81e", "#1a1416"); streaks(640, 1, 190, "#e4e01e", 9, 32); poly("#17181b", 300, -16, 470, -16, 360, -5, 250, 4); bauerWord(c, 345, 8, 9, "#e8ecef", true); stickWord(c, "HYP RLITE", 540, 0, 13, 190, "#4b5056", true); stickWord(c, "2", 549, 0, 15, 16, "#d4462a", true); poly("#5c1a26", 830, -16, 1120, -16, 1050, -9, 800, -9); stickWord(c, "VAPOR", 975, 2, 21, 270, "#8b9298", true); line("#7d1f2d", 2.5, 800, 14, 1180, 14); });
        blade(() => { weave("#4a4d51", "#555a5f"); });
    } else if (m === 2) {  // černá s červeným středem
        shaft(W2, () => { box(0, 1300, "#1c1e22"); fade(190, 260, "#1c1e22", "#c8102e"); box(258, 560, "#c8102e"); fade(556, 640, "#c8102e", "#1c1e22"); streaks(258, -1, 80, "#c8102e", 10, 32); streaks(556, 1, 90, "#b40e29", 10, 32); stickWord(c, "JETSPEED", 410, 0, 13, 170, "#8d0a20", true); stickWord(c, "CCM", 870, 0, 24, 220, "#c3c8ce", true); line("#c3c8ce", 1.6, 742, 14, 1000, 14); });
        blade(() => { box(0, BL, "#1d2024"); fade(0, BL, "rgba(90,98,106,.35)", "rgba(20,22,25,.1)"); });
    } else if (m === 3) {  // černá se žlutými vrstevnicemi
        shaft(W2, () => { box(0, 1300, "#232325"); for (let i = 0; i < 13; i++) { c.strokeStyle = "rgba(224,232,30,.75)"; c.lineWidth = 1.5; c.beginPath(); for (let x = 20; x <= 400; x += 10) c.lineTo(x, -22 + i * 4 + Math.sin(x / 38 + i * 0.35) * 8); c.stroke(); } box(225, 330, "#232325"); line("#e6f01a", 7, 235, -14, 320, -5, 250, 3, 320, 12, 290, 17); line("#e6f01a", 5, 240, 4, 262, 15); stickWord(c, "REKKER", 530, 0, 20, 190, "#c5332f", true); stickWord(c, "PROJECT 9", 406, 0, 8, 60, "#cfd2d6", true); c.strokeStyle = "#c9d21e"; c.lineWidth = 1.4; c.beginPath(); c.ellipse(700, 0, 34, 8, 0.1, 0, 7); c.stroke(); stickWord(c, "SHERWOOD", 975, 0, 25, 390, "#e6f01a", true); });
        blade(w => { weave("#2c2c2f", "#323236"); w(270, 6, 0, () => { c.strokeStyle = "#8b8f94"; c.lineWidth = 1.5; c.strokeRect(-9, -6, 18, 12); }); });
    } else if (m === 4) {  // červený konec, bílý nápis
        shaft(W2, () => { box(0, 1300, "#1b1b1d"); box(26, 350, "#e8381f"); streaks(348, 1, 130, "#d4301b", 8, 32); stickWord(c, "VAPOR", 200, -4, 26, 310, "#1b1b1d", false); poly("#1b1b1d", 350, 16, 380, 16, 300, 4); line("#d7e021", 2.2, 345, -12, 520, 13); line("#e8381f", 4, 420, -14, 560, 8); line("#d7e021", 2.2, 590, -14, 700, 0, 780, -14); line("#d7e021", 2.2, 610, 14, 700, 4, 800, 14); line("#8c9196", 5, 640, -14, 715, 14); bauerWord(c, 950, 0, 23, "#f7f8fa", false); poly("#e8381f", 1085, -8, 1110, -4, 1090, 8); poly("#d7e021", 1094, -6, 1104, -3, 1096, 3); });
        blade(() => { weave("#2a2a2d", "#37373b"); });
    } else if (m === 5) {  // zelený konec, čepel s otvorem
        shaft(W2, () => { box(0, 1300, "#1d2022"); box(0, 170, "#4df04a"); poly("#4df04a", 170, -16, 330, -16, 170, 16); stickWord(c, "SLING", 110, 0, 13, 110, "#1d2022", false); line("#4df04a", 2, 200, 14, 420, 2); bauerWord(c, 420, 0, 17, "#cfd5da", false); line("#9aa1a7", 3, 330, -14, 560, -14, 620, 12); bauerWord(c, 620, 6, 7, "#4df04a", false); poly("#2d3235", 690, -16, 1120, -16, 1080, 16, 730, 16); stickWord(c, "SLING", 890, 0, 24, 340, "#6d757b", false); line("#37b635", 2, 700, 15, 1150, 15); });
        blade(w => { weave("#26292b", "#2e3235"); line("#cfd5da", 2.4, 92, -12, 236, -16, 246, 1, 110, 6, 88, -2, 92, -12); w(185, 14, -0.03, () => { poly("#3fdc3c", -33, -6, 33, -6, 27, 6, -27, 6); bauerWord(c, 0, 0, 5.5, "#12301a", false); }); c.globalCompositeOperation = "destination-out"; poly("#000", 94, -10, 234, -14, 243, 0, 110, 4, 90, -3); c.globalCompositeOperation = "source-over"; });
    } else {               // brankářské: černá, bílá se stříbrnou, bílá s modrou
        const base = m === 6 ? "#101113" : "#f2f3f5", ink = m === 6 ? "#f4f6e9" : m === 7 ? "#8d9297" : "#1c3fa8";
        shaft(W2, () => {
            box(0, 1300, base);
            if (m === 6) { streaks(610, -1, 1, ink, 1, 1); box(600, 655, ink); streaks(654, 1, 130, ink, 22, 94); bauerMark(c, 668, 0, 50, "#101113"); bauerMark(c, 668, 0, 44, "#ffffff"); bauerWord(c, 960, 0, 48, "#101113", false, "#eef0f2"); }
            else if (m === 7) { poly("#868b90", 700, -47, 1200, -47, 1180, -36, 880, -36, 830, 47, 790, 47); poly("#2e6f7f", 690, -47, 712, -47, 800, 47, 782, 47); poly("#868b90", 830, 47, 1150, 47, 1190, 34, 850, 34); stickWord(c, "S", 660, 8, 22, 34, "#5d6368", false); bauerWord(c, 985, 0, 47, "#f7f8fa", false, "#767b81"); }
            else { streaks(600, 1, 150, "#b9c0c8", 26, 94); bauerMark(c, 665, 0, 56, "#0f1c46"); bauerWord(c, 960, 0, 54, "#1c3fa8", false); }
        });
        c.save(); c.beginPath(); c.rect(0, 0, 0.452 * 2048 * k, 128 * k); c.clip(); shaft(32, () => {      // úzká část nad lopatkou
            c.beginPath(); c.rect(0, -20, 585, 40); c.clip(); box(0, 586, base);
            if (m === 6) { fade(110, 250, "#101113", "#5c5f5e"); line("#101113", 3, 250, -16, 310, 16); fade(440, 530, "#e9ecd9", "#101113"); streaks(440, -1, 60, "#e9ecd9", 8, 32); stickWord(c, "ELITE", 375, 0, 19, 120, "#f4f6e9", false, "#101113"); }
            else if (m === 7) { fade(0, 330, "#6f7377", "#c9ccd0"); for (let i = 0; i < 7; i++) line(i % 2 ? "#54585c" : "#e6e8ea", 3, 60 + i * 60, 14, 100 + i * 60, -6, 190 + i * 55, -12); fade(400, 500, "rgba(242,243,245,0)", "#f2f3f5"); }
            else { line("#14203f", 2.5, 130, -14, 250, -14, 290, 14); box(300, 440, "#1c3fa8"); streaks(440, 1, 110, "#1c3fa8", 9, 32); stickWord(c, "ELITE", 372, 0, 20, 115, "#f7f8fa", false, "#14203f"); line("#14203f", 2, 300, -15, 470, -15); }
        }); c.restore();
        blade(w => { box(0, BL, base); if (m === 7) line("#8d9297", 3, 70, 38, 250, 30); w(m === 8 ? 305 : 290, m === 8 ? -24 : -12, m === 8 ? 0 : -0.04, () => { poly(m === 6 ? "#f4f6f8" : m === 7 ? "#5f6f8c" : "#101113", -44, -10, 44, -10, 38, 10, -38, 10); bauerWord(c, 0, 0, 10, m === 6 ? "#101113" : "#f7f8fa", false); }); });
    }
    const t = tex(cv); t.anisotropy = R.aniso || 8; return t;
}
function stickMat(kind, p) {
    const m = stickNo(kind, p); R.stM = R.stM || {}; return R.stM[m] || (R.stM[m] = new T.MeshStandardMaterial({ map: paintStick(m), roughness: 0.36, metalness: 0.08, alphaTest: m === 5 ? 0.5 : 0, side: m === 5 ? T.DoubleSide : T.FrontSide }));
}
// plochá tyč ze dvou půlek, aby měl nápis na obou stranách správný směr; uv(q, v, j) -> bod kresby 2048×256
function slab(G, rings, A, B, e, uv) {
    [1, -1].forEach(q => G.grid(3, 8, rings.length - 1, (i, j) => {
        const r = rings[j], a = i / 8 * Math.PI, co = Math.cos(a), si = Math.sin(a), v = Math.sign(co) * Math.pow(Math.abs(co), 2 / e), w = Math.pow(Math.abs(si), 2 / e) * q, t = uv(q, v, j);
        return { p: [0, 1, 2].map(n => r.c[n] + A[n] * v * r.a + B[n] * w * r.b), o: r.c, b: r.w, u: [t[0] / 2048, 1 - t[1] / 256] };
    }, false));
}
// barvy rukavic podle dresu: bílý dres bílé, černý černé, ostatní v barvě týmu; md = model z fotek
function gloveLook(kit) {
    const b = kit.body || "#1f2937", l = kitLum(b), main = l > 0.85 ? "#f1f3f6" : l < 0.1 ? "#17191d" : b, n = hash("rukavice " + b + (kit.trim || "")) % 2;
    return l > 0.85 ? (n ? { main, strap: "#15171b", ink: "#5a5f67", cuff: "#15171b", plate: "#15171b", k: "#d5242c" } : { main, strap: main, ink: "#14161a", cuff: main, plate: main, k: "#14161a" })
        : l < 0.1 ? { main, strap: "#1d2025", ink: "#dfe3e8", cuff: "#101216", plate: "#1d2025", k: "#d5242c" }
        : n ? { main, strap: "#15171b", ink: "#5a5f67", cuff: "#15171b", plate: "#15171b", k: kitLum(b) > 0.2 && parseInt(b.slice(1, 3), 16) > 150 && parseInt(b.slice(3, 5), 16) < 90 ? "#f1f3f6" : "#d5242c" }
        : { main, strap: main, ink: l < 0.3 ? "#f1f3f6" : "#101216", cuff: "#15171b", plate: "#15171b", k: "#e0323c" };
}
function gloveArt(c, L) {       // pásek s nápisem, destička na hřbetu a manžeta se znakem
    c.save(); c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = L.strap; c.fillRect(512, 768, 512, 64); c.fillStyle = "rgba(0,0,0,.28)"; c.fillRect(512, 768, 512, 4); c.fillRect(512, 828, 512, 4);
    c.save(); c.translate(768, 801); c.transform(1, 0, -0.18, 1, 0, 0); c.font = "52px " + FN; c.scale(196 / c.measureText("KNAPPER").width, 1); c.fillStyle = L.ink; c.fillText("KNAPPER", 0, 0); c.restore();
    [[512, L.plate, 74], [640, L.cuff, 76]].forEach(([x, col, h]) => { c.fillStyle = col; c.fillRect(x, 832, 128, 128); c.strokeStyle = kitLum(col) > 0.5 ? "rgba(0,0,0,.16)" : "rgba(255,255,255,.1)"; c.lineWidth = 3; c.strokeRect(x + 9, 841, 110, 110); knapperK(c, x + 64, 896, h, L.k); }); c.restore();
}
// hokejbalová rukavice sevřená v pěst: s = strana ruky, hřbet míří ven
function gloveGeo(G, ha, z, s) {
    const fa = "fa" + ha[2], wc = [[ha, 1]], ws = [[ha, 1]];
    const pad = (x, y, d, hx, hy, hz, uv, rx, bn) => {      // zaoblený polštářek
        const g = new T.SphereGeometry(1, 8, 6), P = g.attributes.position, N = g.attributes.normal, f = v => Math.sign(v) * Math.pow(Math.abs(v), 0.4);
        for (let i = 0; i < P.count; i++) { const q = [f(P.getX(i)), f(P.getY(i)), f(P.getZ(i))], n = [q[0] ** 3 / hx, q[1] ** 3 / hy, q[2] ** 3 / hz], l = Math.hypot(...n) || 1; P.setXYZ(i, q[0] * hx, q[1] * hy, q[2] * hz); N.setXYZ(i, n[0] / l, n[1] / l, n[2] / l); }
        if (rx) g.rotateX(rx * s); g.translate(x, y, z + s * d); G.prim(1, g, bn || ha, uv);
    };
    const face = (y, d, w, h, w2, reg, tilt, bn) => G.grid(1, 4, 4, (i, j) => { const t = j / 4, u = i / 4, k = (u - 0.5) * 2, x = k * s * (w + (w2 - w) * t), q = UV[reg]; return { p: [x, y + h * (0.5 - t), z + s * (d - 0.006 * k * k + tilt * (0.5 - t))], u: [(q[0] + 3 + u * (q[2] - 6)) / 1024, 1 - (q[1] + 3 + t * (q[3] - 6)) / 1024], b: bn || [[ha, 1]], o: [0, y, z] }; });
    G.loft(1, [ring(0, 0.93, z, 0.05, 0.048, ha), ring(0, 0.9, z, 0.046, 0.04, ha), ring(0.002, 0.86, z, 0.05, 0.036, ha), ring(0.002, 0.815, z, 0.05, 0.034, ha), ring(0.002, 0.79, z, 0.042, 0.022, ha), ring(0, 0.785, z, 0.004, 0.004, ha)], { seg: 12, uv: "dark", e: 3 });
    // manžeta, pásek s nápisem a jazyk se znakem
    G.loft(1, [ring(0, 0.935, z, 0.02, 0.02, ha), ring(0, 0.945, z, 0.05, 0.048, ha), ring(0, 0.985, z, 0.068, 0.066, wc), ring(0, 0.99, z, 0.075, 0.073, wc), ring(0, 0.965, z, 0.074, 0.072, wc), ring(0, 0.94, z, 0.07, 0.067, ha)], { seg: 16, uv: "gacc", e: 2.5 });
    G.loft(1, [ring(0, 0.958, z, 0.07, 0.068, ws), ring(0, 0.956, z, 0.079, 0.077, ws), ring(0, 0.928, z, 0.072, 0.069, ws), ring(0, 0.925, z, 0.05, 0.05, ha)], { seg: 24, uv: "strap", e: 2.5, a0: -90 * s });
    pad(0, 0.984, 0.07, 0.036, 0.026, 0.009, "gacc", 0.12, wc); face(0.985, 0.0805, 0.027, 0.044, 0.027, "gcuff", 0.006, wc);
    // hřbet: destička se znakem, po stranách polštářky, pak klouby a prsty
    pad(0, 0.893, 0.04, 0.026, 0.031, 0.015, "dark"); face(0.893, 0.0562, 0.0245, 0.054, 0.018, "gplate", 0.004);
    [-1, 1].forEach(q => { pad(q * 0.041, 0.907, 0.032, 0.0175, 0.0175, 0.02, "glove"); pad(q * 0.04, 0.873, 0.032, 0.0185, 0.0175, 0.019, "glove"); });
    [-0.04, -0.0135, 0.0135, 0.04].forEach((x, i) => { const o = i === 1 || i === 2 ? 0.003 : 0; pad(x, 0.843 - o, 0.037, 0.0136, 0.0165, 0.0145, "glove"); pad(x, 0.8135 - o, 0.032, 0.0134, 0.0165, 0.0145, "glove", -0.35); pad(x, 0.79 - o, 0.011, 0.0132, 0.0135, 0.0185, "glove", -0.2); pad(x, 0.797 - o, -0.019, 0.0118, 0.0135, 0.0145, "dark"); });
    pad(0, 0.858, -0.033, 0.041, 0.037, 0.0085, "gmain");                                             // dlaň
    pad(0.057, 0.884, 0.004, 0.0145, 0.02, 0.018, "glove"); pad(0.058, 0.851, -0.009, 0.0135, 0.0175, 0.016, "glove", 0.3); pad(0.047, 0.832, -0.028, 0.013, 0.014, 0.012, "gmain");      // palec
}

/* ---------- textury: dres, výstroj, obličej ---------- */
function hash(str) { let h = 7; for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0; return h; }
function numColor(k, bg) { return k.num || (kitLum(bg) < 0.45 ? "#ffffff" : kitLum(k.yoke) < 0.5 && k.yoke !== bg ? k.yoke : kitLum(k.trim) < 0.5 ? k.trim : "#111827"); }
const SKINS = ["#eec39d", "#e3b088", "#f2cfb0", "#d9a27a", "#e8bb95"];
function look(p) { const h = hash((p && p.n) || "x"), L = { skin: SKINS[h % 5], hair: ["#2b1d14", "#4a3020", "#6b4a2a", "#1a1512", "#a07a48", "#3a2a20"][(h >>> 4) % 6], beard: (h >>> 8) % 4, tall: 0.965 + ((h >>> 12) % 9) / 100, hand: (h >>> 17) % 5 < 2 ? -1 : 1, eye: ["#4a6a86", "#5b4028", "#4f6b4a", "#3a2c20"][(h >>> 20) % 4] }; return p && p.lk ? Object.assign(L, p.lk) : L; }
function fit(c, txt, size, max) { c.font = size + "px " + FN; while (c.measureText(txt).width > max && size > 14) { size -= 2; c.font = size + "px " + FN; } }
function outlined(c, txt, x, y, fill, line, w) { c.lineJoin = "round"; c.lineWidth = w; c.strokeStyle = line; c.strokeText(txt, x, y); c.fillStyle = fill; c.fillText(txt, x, y); }
/* ---------- dres z obrazovky DRESY ----------
   Kresbu dělá funkce kitSvg() ze hry. Tady se převede na obrázek a kitTexture() ji navlékne na postavu:
   trup zepředu i zezadu, rukávy, kalhoty a štulpny. Změna barev na obrazovce DRESY se tak projeví i ve 3D. */
const KA = MOB ? 2 : 4;      // kolikrát větší je obrázek než kresba
function loadArt(kit, done) {
    R.artM = R.artM || new WeakMap(); if (R.artM.has(kit) || typeof kitSvg !== "function") return;
    const k = Object.assign({}, kit); k.yoke = k.yoke || k.body; k.trim = k.trim || "#ffffff"; k.sleeve = k.sleeve || k.body; k.pants = k.pants || "#1f2937"; k.socks = k.socks || k.body;
    let s = kitSvg(k, "", "", "a3d").replace(/<image[\s\S]*?\/>/g, "").replace(/<text[\s\S]*?<\/text>/g, "").replace(/<[^>]*fill="url\(#s[hk][^>]*>/g, "").replace(/stroke="#1f2937" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/g, "").replace("<svg ", '<svg width="' + 250 * KA + '" height="' + 436 * KA + '" ');
    const pic = src => new Promise((ok, no) => { const im = new Image(); im.onload = () => { try { const cv = canvas(250 * KA, 436 * KA), c = cv.getContext("2d"); c.drawImage(im, 0, 0, cv.width, cv.height); c.getImageData(0, 0, 1, 1); ok(cv); } catch (e) { no(e); } }; im.onerror = no; im.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(src); });
    const back = s.replace(/<!-- límec -->[\s\S]*?<!-- logo a čísla -->/, "");      // záda nemají výstřih se šněrováním
    Promise.all([pic(s), pic(back)]).then(a => { R.artM.set(kit, { front: a[0], back: a[1] }); done(); }).catch(() => {});      // když se nepovede, zůstane dres v týmových barvách
}
function redress(ti) {
    R.figs.forEach((f, o) => { if (f.ti === ti) dress(f, f.p === o.p ? o : { p: f.p, x: 0 }); }); (R.bench || []).forEach(b => { if (b.q.ti === ti) dress(b.f, b.o); });
}
// kus kresby do textury; strip = jeden sloupec kresby (pod úhlem) roztažený kolem rukávu nebo nohy
function artStrip(c, a, x0, y0, x1, y1, X, Y, W, H) { for (let i = 0; i < H; i++) { const t = (i + 0.5) / H; c.drawImage(a, (x0 + (x1 - x0) * t) * KA, (y0 + (y1 - y0) * t + 26) * KA, 1, 1, X, Y + i, W, 1.6); } }
// Kladno má bílé logo, na dres a na střed hřiště patří jeho modrá verze
const KLA_LOGO = new Image(); KLA_LOGO.onload = () => { if (R.figs && R.match) [0, 1].forEach(redress); }; KLA_LOGO.src = "loga/kladno_dres.png";
function jerseyLogo(tn, logo) { return logo && /loga\/kladno\.png$/.test(db.teams[tn].logo || "") && KLA_LOGO.naturalWidth ? KLA_LOGO : logo; }
function kitTexture(kit, kind, p, num, logo, abbr, lk, small) {
    const size = R.q > 1 && !small ? 1024 : 512, cv = canvas(size, size), c = cv.getContext("2d"); c.scale(size / 1024, size / 1024);
    const art = R.artM && R.artM.get(kit), ref = kind === "r", body = kit.body, yoke = kit.yoke || body, trim = kit.trim || "#ffffff", sleeve = kit.sleeve || body, contrast = a => kitLum(a) < 0.5 ? "#ffffff" : "#0f172a";
    c.textAlign = "center"; c.textBaseline = "middle";
    // trup: střed hrudi x = 256, střed zad x = 768, nahoře límec
    c.fillStyle = body; c.fillRect(0, 0, 1024, 512);
    if (kit.coach) { c.fillStyle = "#f1f5f9"; c.beginPath(); c.moveTo(206, 0); c.lineTo(306, 0); c.lineTo(256, 250); c.fill(); c.fillStyle = trim; c.beginPath(); c.moveTo(244, 14); c.lineTo(268, 14); c.lineTo(272, 190); c.lineTo(256, 226); c.lineTo(240, 190); c.fill(); c.strokeStyle = "#0c1119"; c.lineWidth = 5; c.beginPath(); c.moveTo(200, 0); c.lineTo(256, 256); c.lineTo(256, 512); c.moveTo(312, 0); c.lineTo(256, 256); c.stroke(); }
    else if (ref) { c.fillStyle = "#0b0f19"; for (let i = 0; i < 16; i++) c.fillRect(i * 64 + 16, 0, 32, 512); c.fillStyle = "#f4f6fa"; c.fillRect(690, 150, 156, 150); c.fillStyle = "#0b0f19"; fit(c, "R", 130, 120); c.fillText("R", 768, 230); }
    else {
        if (art) { c.fillStyle = yoke; c.fillRect(0, 0, 1024, 140); [art.front, art.back].forEach((a, i) => c.drawImage(a, 64 * KA, 80 * KA, 122 * KA, 137 * KA, i * 512, 0, 512, 512)); if (NOVY) { c.strokeStyle = trim; c.lineWidth = 12; c.lineJoin = "round"; c.beginPath(); c.moveTo(204, 0); c.lineTo(256, 54); c.lineTo(308, 0); c.stroke(); c.lineJoin = "miter"; } else { c.fillStyle = trim; c.beginPath(); c.moveTo(160, 0); c.quadraticCurveTo(256, 100, 352, 0); c.fill(); c.strokeStyle = "rgba(0,0,0,.3)"; c.lineWidth = 3; c.beginPath(); c.moveTo(176, 0); c.quadraticCurveTo(256, 74, 336, 0); c.stroke(); } }
        else { c.fillStyle = yoke; c.fillRect(0, 0, 1024, 152); c.fillStyle = trim; c.fillRect(0, 408, 1024, 30); c.fillStyle = yoke; c.fillRect(0, 445, 1024, 19); }
        const nc = numColor(kit, body), ol = nc === trim || trim === body ? (kitLum(nc) > 0.5 ? "#0f172a" : "#ffffff") : trim;
        if (logo) { const q = Math.min(208 / logo.width, 222 / logo.height); c.drawImage(logo, 256 - logo.width * q / 2, 284 - logo.height * q / 2, logo.width * q, logo.height * q); }
        else { fit(c, abbr, 120, 190); outlined(c, abbr, 256, 290, kit.band && kitLum(kit.band) < 0.5 ? "#ffffff" : nc, ol, 8); }
        const name = String((p && p.n) || "").replace(/^\S+\.\s*/, "").toUpperCase(), yb = yoke !== body ? yoke : body, nn = yoke !== body ? contrast(yoke) : nc;
        fit(c, name, 52, 250); c.fillStyle = nn; c.fillText(name, 768, 94);
        c.font = "226px " + FN; outlined(c, String(num), 768, 286, nc, ol, 12);
        if (p && p.cap) { c.font = "54px " + FN; outlined(c, "C", 384, 190, nc, yb === body ? ol : body, 5); }
    }
    c.fillStyle = kit.coach ? body : ref ? "#0b0f19" : trim; if (!kit.coach) c.fillRect(0, 0, 1024, 18);
    // rukávy: nahoře rameno, vnější strana je uprostřed
    [0, 256].forEach(x => {
        c.fillStyle = sleeve; c.fillRect(x, 512, 256, 256);
        if (kit.coach) return; if (ref) { c.fillStyle = "#0b0f19"; for (let i = 0; i < 4; i++) c.fillRect(x, 540 + i * 64, 256, 30); return; }
        if (art) artStrip(c, art.back, 45, 64, 25, 178, x, 512, 256, 256);
        else { c.fillStyle = yoke; c.fillRect(x, 512, 256, 76); c.fillStyle = trim; c.fillRect(x, 588, 256, 12); c.fillRect(x, 682, 256, 34); c.fillStyle = yoke; c.fillRect(x, 728, 256, 40); }
        const nc = numColor(kit, sleeve); c.font = "66px " + FN; outlined(c, String(num), x + 128, 643, nc, kitLum(nc) > 0.5 ? "rgba(0,0,0,.55)" : "rgba(255,255,255,.75)", 6);
    });
    // kalhoty a štulpny
    const pants = kit.pants || "#1f2937", socks = kit.socks || body;
    c.fillStyle = pants; c.fillRect(512, 512, 256, 256); c.fillStyle = trim === pants ? contrast(pants) : trim; if (art) { artStrip(c, art.back, 90, 192, 90, 307, 512, 512, 256, 256); artStrip(c, art.back, 67, 192, 58, 307, 512 + 106, 512, 44, 256); } else if (!ref) c.fillRect(512 + 106, 512, 44, 256);
    c.fillStyle = socks; c.fillRect(768, 512, 256, 256); if (art) artStrip(c, art.back, 84, 309, 84, 397, 768, 512, 256, 256); else if (!ref) { c.fillStyle = trim; c.fillRect(768, 602, 256, 34); c.fillStyle = yoke; c.fillRect(768, 650, 256, 15); }
    // vzorník barev
    const hc = ref ? "#0b0f19" : kitLum(trim) < 0.85 && trim !== body ? trim : (kitLum(body) > 0.8 ? (kitLum(yoke) < 0.8 ? yoke : pants) : body);
    const gc = kitLum(pants) > 0.75 ? "#1f2937" : pants, pal = { skin: lk.skin, glove: gc, shoe: ref ? "#14181f" : "#e9eef5", sole: "#cbd3dd", black: "#07090d", helm: hc, white: "#f3f6fa", wood: "#b98a52", tape: (num || 0) % 2 ? "#14171c" : "#e9edf2", trim: ref ? "#0b0f19" : kitLum(trim) > 0.9 ? (kitLum(body) > 0.9 ? pants : body) : trim, steel: "#c3ccd6", dark: "#161b24", body, gmain: "#f3f6fa", gacc: trim, glace: "#f3f6fa" }, PL = kind === "g" ? padLook(kit, p) : null, GL = kind === "p" ? gloveLook(kit) : null; if (GL) { pal.glove = GL.main; pal.gmain = "#8d9299"; pal.gacc = GL.cuff; }
    if (PL) { const n = hash("lapacka " + ((p && p.n) || "")), wh = PL.k === 0; pal.gmain = wh ? "#f3f6fa" : n % 3 === 0 ? (PL.a === "#f3f6fa" ? PL.w : PL.a) : PL.w; pal.gacc = wh ? (PL.way ? PL.a0 : "#dfe5ee") : pal.gmain === PL.a ? PL.b : PL.a; if (pal.gacc === pal.gmain) pal.gacc = PL.b0; pal.glace = kitLum(pal.gmain) > 0.6 ? "#cfd7e2" : "#f3f6fa"; pal.wood = wh ? "#f3f6fa" : PL.wood; pal.tape = PL.tape; }
    SW.forEach((n, i) => { c.fillStyle = pal[n]; c.fillRect((i % 8) * 64, 768 + Math.floor(i / 8) * 64, 64, 64); });
    if (GL) gloveArt(c, GL); if (PL) { padArt(c, 512, 768, 512, 256, PL); padArt(c, 0, 896, 512, 128, PL); }
    // měkké stíny v podpaží a pod límcem, záhyby látky
    const g = c.createLinearGradient(0, 0, 0, 512); g.addColorStop(0, "rgba(0,0,0,.12)"); g.addColorStop(0.14, "rgba(0,0,0,0)"); g.addColorStop(0.8, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,.2)"); c.fillStyle = g; c.fillRect(0, 0, 1024, 512);
    [0, 512, 1024].forEach(x => { const q = c.createLinearGradient(x - 90, 0, x + 90, 0); q.addColorStop(0, "rgba(0,0,0,0)"); q.addColorStop(0.5, "rgba(0,0,0,.2)"); q.addColorStop(1, "rgba(0,0,0,0)"); c.fillStyle = q; c.fillRect(Math.max(0, x - 90), 90, 180, 422); });
    if (kit.suit) R.suitTex(c, kit); else c.drawImage(clothShade(), 0, 0, 1024, 1024);
    if (kind === "p" || kind === "g") { c.save(); c.fillStyle = contrast(pants); c.globalAlpha = 0.85; c.font = "19px " + FN; [576, 704].forEach(x => c.fillText("KNAPPER", x, 738)); c.restore(); }
    return tex(cv);
}
// švy, úpletové lemy a měkké stíny, které se kreslí přes každý dres stejně
function seams(c, dk, lt) {
    const st = (pts, w) => { const p = o => { c.beginPath(); pts.forEach(([x, y]) => c.lineTo(x, y + o)); c.stroke(); }; c.setLineDash([]); c.lineWidth = w || 2; c.strokeStyle = dk; p(0); c.lineWidth = 1.3; c.strokeStyle = lt; c.setLineDash([5, 3.5]); p(-4.5); p(4.5); c.setLineDash([]); }, arc1 = (x0, x1, y, b) => { const l = []; for (let i = 0; i <= 24; i++) { const t = i / 24; l.push([x0 + (x1 - x0) * t, y + b * Math.sin(t * Math.PI)]); } return l; };
    [4, 512, 1020].forEach(x => st([[x, 120], [x, 512]])); st(arc1(20, 492, 124, -26)); st(arc1(532, 1004, 128, -14)); st([[0, 497], [1024, 497]]);      // boky, sedlo a lem dresu
    [0, 256].forEach(x => { st([[x, 548], [x + 256, 548]]); st([[x + 3, 560], [x + 3, 768]]); for (let i = 0; i < 43; i++) { c.fillStyle = i % 2 ? dk : lt; c.fillRect(x + i * 6, 750, 3, 18); } });
    st([[512, 548], [768, 548]]); [576, 704].forEach(x => { st([[x - 34, 560], [x - 34, 690], [x - 20, 712], [x + 20, 712], [x + 34, 690], [x + 34, 560]]); st([[x - 34, 636], [x + 34, 636]]); }); st([[512, 756], [768, 756]]);
    for (let i = 0; i < 64; i++) { c.fillStyle = dk; c.globalAlpha = 0.45; c.fillRect(768 + i * 4, 512, 1.6, 256); c.globalAlpha = 1; }
}
function clothShade() {
    if (R.shade) return R.shade; const cv = canvas(1024, 1024), c = cv.getContext("2d"), r = rng(77), soft = (x, y, rx, ry, a) => { c.save(); c.translate(x, y); c.scale(rx, ry); const g = c.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, "rgba(8,12,24," + a + ")"); g.addColorStop(1, "rgba(8,12,24,0)"); c.fillStyle = g; c.fillRect(-1, -1, 2, 2); c.restore(); };
    seams(c, "rgba(8,12,24,.3)", "rgba(255,255,255,.22)");
    [256, 768].forEach(x => { soft(x, 14, 190, 46, 0.3); soft(x, 500, 270, 70, 0.16); }); [0, 512, 1024].forEach(x => soft(x, 190, 70, 120, 0.28));
    [128, 384].forEach(x => { soft(x - 128, 640, 60, 130, 0.26); soft(x + 128, 640, 60, 130, 0.26); soft(x, 690, 130, 26, 0.1); }); [512, 768].forEach(x => soft(x, 640, 50, 150, 0.3)); soft(640, 520, 140, 34, 0.3); [768, 1024].forEach(x => soft(x, 640, 46, 150, 0.22)); soft(896, 522, 140, 40, 0.34); soft(896, 766, 140, 30, 0.2);
    c.filter = "blur(4px)"; for (let i = 0; i < 46; i++) { const x = r() * 1024, y = 350 + r() * 150, l = 26 + r() * 60, b = (r() - 0.5) * 34; c.strokeStyle = i % 2 ? "rgba(255,255,255,.16)" : "rgba(8,12,24,.17)"; c.lineWidth = 4 + r() * 6; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + b, y + l / 2, x + b * 0.4, y + l); c.stroke(); }
    c.filter = "none"; return R.shade = cv;
}
// reliéf látky společný pro všechny: záhyby a síťovina
function clothBump() {
    if (R.bump) return R.bump; const K2 = R.q > 1 ? 2 : 1, cv = canvas(1024 * K2, 1024 * K2), c = cv.getContext("2d"), r = rng(31); c.scale(K2, K2); c.fillStyle = "#808080"; c.fillRect(0, 0, 1024, 1024);
    const fold = (x, y, w, h, n, v) => { c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.filter = "blur(5px)"; for (let i = 0; i < n; i++) { const fx = x + r() * w, fy = y + r() * h, l = 40 + r() * 110, a = (v ? 1.4 : 0.1) + (r() - 0.5) * 1.1; c.strokeStyle = r() < 0.5 ? "rgba(255,255,255,.55)" : "rgba(0,0,0,.55)"; c.lineWidth = 5 + r() * 9; c.beginPath(); c.moveTo(fx, fy); c.quadraticCurveTo(fx + Math.cos(a) * l / 2 + r() * 24, fy + Math.sin(a) * l / 2, fx + Math.cos(a) * l, fy + Math.sin(a) * l); c.stroke(); } c.restore(); };
    fold(0, 250, 1024, 262, 46, true); fold(0, 560, 512, 208, 30, false); fold(512, 512, 256, 256, 14, true); seams(c, "rgba(0,0,0,.5)", "rgba(255,255,255,.4)");
    c.fillStyle = "rgba(0,0,0,.16)"; for (let y = 0, j = 0; y < 768; y += 4.5, j++) for (let x = j % 2 ? 2.25 : 0; x < 1024; x += 4.5) c.fillRect(x, y, 1.6, 1.6);
    const t = new T.CanvasTexture(cv); t.anisotropy = 4; return R.bump = t;
}
// kreslený obličej pro hráče bez použitelné fotky a pro rozhodčí
function faceTexture(lk) {
    const cv = canvas(512, 512), c = cv.getContext("2d"), X = a => (a / 6.2832 + 0.5) * 512, Y = h => (0.5 - Math.asin(clamp(h / 0.128, -1, 1)) / Math.PI) * 512;   // úhel a výška na hlavě -> bod textury
    c.fillStyle = lk.skin; c.fillRect(0, 0, 512, 512);
    const blob = (a, h, rx, ry, col) => { c.save(); c.translate(X(a), Y(h)); c.scale(rx, ry); const g = c.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, col); g.addColorStop(1, col.replace(/[\d.]+\)$/, "0)")); c.fillStyle = g; c.fillRect(-1, -1, 2, 2); c.restore(); };
    blob(-0.5, -0.025, 34, 34, "rgba(205,90,70,.22)"); blob(0.5, -0.025, 34, 34, "rgba(205,90,70,.22)"); blob(0, -0.02, 14, 22, "rgba(200,95,70,.18)"); blob(0, 0.06, 80, 34, "rgba(255,240,220,.16)");
    if (lk.beard) { c.fillStyle = lk.hair; c.globalAlpha = [0, 0.16, 0.42, 0.75][lk.beard]; c.filter = "blur(6px)"; c.beginPath(); c.moveTo(X(-1.5), Y(0.0)); c.quadraticCurveTo(X(-1.1), Y(-0.06), X(-0.45), Y(-0.04)); c.lineTo(X(0.45), Y(-0.04)); c.quadraticCurveTo(X(1.1), Y(-0.06), X(1.5), Y(0)); c.lineTo(X(1.3), 512); c.lineTo(X(-1.3), 512); c.fill(); c.filter = "none"; c.globalAlpha = 1; }
    [-1, 1].forEach(s => {
        const x = X(s * 0.39), y = Y(0.017); blob(s * 0.39, 0.02, 24, 15, "rgba(90,45,30,.42)");
        c.save(); c.beginPath(); c.ellipse(x, y, 12.5, 5.6, 0, 0, 7); c.clip(); c.fillStyle = "#f3efea"; c.fillRect(x - 14, y - 8, 28, 16); c.fillStyle = lk.eye; c.beginPath(); c.arc(x, y - 0.5, 5.4, 0, 7); c.fill(); c.fillStyle = "#0a0808"; c.beginPath(); c.arc(x, y - 0.5, 2.6, 0, 7); c.fill(); c.fillStyle = "#fff"; c.fillRect(x + 1.4, y - 3.2, 1.8, 1.8); c.restore();
        c.strokeStyle = "rgba(45,22,14,.9)"; c.lineWidth = 2.4; c.beginPath(); c.ellipse(x, y, 13, 6.2, 0, Math.PI * 1.04, Math.PI * 1.96); c.stroke();
        c.strokeStyle = lk.hair; c.lineWidth = 6.5; c.lineCap = "round"; c.beginPath(); c.moveTo(x - s * 15, y - 14); c.quadraticCurveTo(x + s * 2, y - 21, x + s * 17, y - 13); c.stroke();
        blob(s * 0.1, -0.033, 5, 4, "rgba(60,20,12,.75)");
    });
    blob(0, -0.074, 22, 8, "rgba(120,50,40,.3)"); c.fillStyle = "#b8665a"; c.beginPath(); c.ellipse(256, Y(-0.06), 19, 5.4, 0, 0, 7); c.fill(); c.strokeStyle = "rgba(80,30,26,.9)"; c.lineWidth = 2; c.beginPath(); c.moveTo(237, Y(-0.06)); c.quadraticCurveTo(256, Y(-0.06) + 2.5, 275, Y(-0.06)); c.stroke();
    c.fillStyle = lk.hair; c.filter = "blur(3px)"; c.fillRect(0, 0, 512, Y(0.083)); c.fillRect(-5, 0, 110, Y(-0.05)); c.fillRect(407, 0, 110, Y(-0.05)); c.filter = "none";
    return tex(cv);
}

/* =====================================================================
   HLAVY Z FOTEK
   1. MediaPipe Face Landmarker najde na fotce 478 bodů obličeje i s hloubkou.
   2. Body se srovnají (natočení hlavy na fotce se odečte) a převedou na metry.
   3. Z bodů vznikne tvar obličeje, který plynule navazuje na lebku s čelistí.
   4. Fotka se přenese do textury kůže. Oči a vnitřek úst jsou v ní vyříznuté.
   5. Z fotky se změří barva očí, barva vlasů, jejich výška, šířka, délka a linie nad čelem.
   Vrstvy hotové hlavy: kůže s reliéfem, oční bulvy, víčka, zuby za rty, uši, obočí a vousy, vlasy a helma se štítem.
   Výsledek se uloží do IndexedDB, příště se už nic nepočítá. Fotky neopouštějí počítač.
   ===================================================================== */
const MP = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/", MP_MODEL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
const FACE_V = 16, GW = 160, GH = 112, FT = 768, HC = [0.012, 1.685, 0];     // verze výpočtu, mřížka tvaru, velikost textury, střed hlavy
const OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
// otvory očí a úst: dolní a horní oblouk
const HOLES = [[[33, 7, 163, 144, 145, 153, 154, 155, 133], [33, 246, 161, 160, 159, 158, 157, 173, 133]], [[263, 249, 390, 373, 374, 380, 381, 382, 362], [263, 466, 388, 387, 386, 385, 384, 398, 362]], [[78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308], [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308]]];
const holeTris = h => { const [lo, up] = HOLES[h], o = []; for (let i = 0; i < lo.length - 1; i++) { if (i > 0) o.push([lo[i], lo[i + 1], up[i], h]); if (i < lo.length - 2) o.push([lo[i + 1], up[i + 1], up[i], h]); } return o; };
// mapa hlavy: s, t = -1..1, uprostřed (obličej) je hustší než vzadu
const azOf = s => Math.PI * (0.55 * s + 0.45 * s * s * s), elOf = t => Math.PI / 2 * (0.62 * t + 0.38 * t * t * t);
function inv(y, a, b) { let x = y; for (let i = 0; i < 12; i++) x -= (a * x + b * x * x * x - y) / (a + 3 * b * x * x); return clamp(x, -1, 1); }
const sOf = az => inv(az / Math.PI, 0.55, 0.45), tOf = el => inv(el / (Math.PI / 2), 0.62, 0.38);

// projde všechny body mřížky W×H uvnitř trojúhelníku
function raster(A, B, C, W, H, cb) {
    const d = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]); if (Math.abs(d) < 1e-9) return;
    const x0 = Math.max(0, Math.ceil(Math.min(A[0], B[0], C[0]))), x1 = Math.min(W, Math.floor(Math.max(A[0], B[0], C[0]))), y0 = Math.max(0, Math.ceil(Math.min(A[1], B[1], C[1]))), y1 = Math.min(H, Math.floor(Math.max(A[1], B[1], C[1])));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const b = ((x - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (y - A[1])) / d, c = ((B[0] - A[0]) * (y - A[1]) - (x - A[0]) * (B[1] - A[1])) / d, a = 1 - b - c;
        if (a >= -1e-4 && b >= -1e-4 && c >= -1e-4) cb(x, y, a, b, c);
    }
}
// plynulé doplnění hodnot mezi pevnými body (fix = 1); vodorovně se mapa spojuje dokola
function relax(v, fix, W, H, n) {
    for (let k = 0; k < n; k++) for (let y = 0; y <= H; y++) for (let x = 0; x < W; x++) {
        const i = y * (W + 1) + x; if (fix[i]) continue;
        const l = v[x ? i - 1 : i + W - 1], r = v[x < W - 1 ? i + 1 : i - x], u = v[y ? i - W - 1 : i], d = v[y < H ? i + W + 1 : i]; v[i] += 1.75 * ((l + r + u + d) / 4 - v[i]);
    }
    for (let y = 0; y <= H; y++) v[y * (W + 1) + W] = v[y * (W + 1)];
}
function sample(v, W, H, s, t) { const x = clamp((s + 1) / 2 * W, 0, W), y = clamp((t + 1) / 2 * H, 0, H), x0 = Math.min(W - 1, x | 0), y0 = Math.min(H - 1, y | 0), a = x - x0, b = y - y0, i = y0 * (W + 1) + x0; return (v[i] * (1 - a) + v[i + 1] * a) * (1 - b) + (v[i + W + 1] * (1 - a) + v[i + W + 2] * a) * b; }
// vzdálenost povrchu lebky od středu hlavy: mozkovna a čelist jako dva plynule spojené elipsoidy
function skullR(az, el) {
    const d = [Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)], hit = (c, r) => { let a = 0, b = 0, q = -1; for (let i = 0; i < 3; i++) { a += d[i] * d[i] / (r[i] * r[i]); b -= d[i] * c[i] / (r[i] * r[i]); q += c[i] * c[i] / (r[i] * r[i]); } return (-b + Math.sqrt(Math.max(0, b * b - a * q))) / a; };
    const a = hit([-0.012, 0.028, 0], [0.101, 0.092, 0.0775]), b = hit([0.03, -0.034, 0], [0.066, 0.074, 0.061]); let r = Math.pow(Math.pow(a, 9) + Math.pow(b, 9), 1 / 9);
    // boky a zadek hlavy: lícní kost, spánek, hrana čelisti od ucha k bradě, týl, zátylek a kost za uchem
    const c = Math.abs(az), h = d[1] * r, x = d[0] * r, hj = -0.054 - 0.4 * clamp(x, -0.01, 0.1), w = smooth((c - 0.35) / 0.3) * (1 - smooth((c - 1.7) / 0.3));
    r += w * (0.005 * bell(h - hj - 0.005, 0.009) - 0.011 * smooth((hj - 0.003 - h) / 0.018)) + 0.0035 * bell(h + 0.004, 0.011) * bell(c - 0.95, 0.25) - 0.0035 * bell(h - 0.035, 0.014) * bell(c - 1, 0.2);
    return r + 0.006 * bell(c - Math.PI, 0.7) * bell(h - 0.012, 0.03) - 0.002 * bell(c - Math.PI, 0.5) * bell(h + 0.05, 0.013) + 0.0035 * bell(c - 2.05, 0.2) * bell(h + 0.03, 0.014);
}
function skull() { if (R.skull) return R.skull; const v = new Float32Array((GW + 1) * (GH + 1)); for (let y = 0; y <= GH; y++) for (let x = 0; x <= GW; x++) v[y * (GW + 1) + x] = skullR(azOf(x / GW * 2 - 1), elOf(y / GH * 2 - 1)); return R.skull = v; }
// bod povrchu hlavy pro směr (az doleva, el nahoru), out = odsazení ven; v souřadnicích kosti hlavy
function skinR(v, az, el) { const s = sOf(az), t = tOf(el); return sample(skull(), GW, GH, s, t) * (v ? sample(v, GW, GH, s, t) : 1); }
const OFF = [HC[0] - REST.hed[0], HC[1] - REST.hed[1], 0];
function headAt(v, az, el, out) { const r = skinR(v, az, el) + (out || 0); return [OFF[0] + Math.cos(az) * Math.cos(el) * r, OFF[1] + Math.sin(el) * r, -Math.sin(az) * Math.cos(el) * r]; }

/* ---------- fotka -> tvar, textura a míry ---------- */
async function landmarker() {
    if (R.mp) return R.mp;
    return R.mp = (async () => {
        const m = await import(MP + "vision_bundle.mjs"), fs = await m.FilesetResolver.forVisionTasks(MP + "wasm");
        const lm = await m.FaceLandmarker.createFromOptions(fs, { baseOptions: { modelAssetPath: MP_MODEL, delegate: "CPU" }, runningMode: "IMAGE", numFaces: 1, minFaceDetectionConfidence: 0.3 });
        const E = m.FaceLandmarker.FACE_LANDMARKS_TESSELATION, tri = []; for (let i = 0; i + 2 < E.length; i += 3) tri.push([E[i].start, E[i + 1].start, E[i + 2].start]);
        [0, 1, 2].forEach(h => tri.push(...holeTris(h))); return { lm, tri };
    })();
}
// srovná body do soustavy hlavy: [dopředu, nahoru, k levému uchu] v metrech od středu hlavy; back() převádí zpět do fotky
function alignFace(pt) {
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = a => Math.hypot(a[0], a[1], a[2]), norm = a => { const l = len(a) || 1; return a.map(v => v / l); };
    const p = pt.map(q => [q[0], -q[1], -q[2]]), U = norm(sub(p[10], p[152])); let L = [0, 0, 0]; [[263, 33], [454, 234], [362, 133], [291, 61]].forEach(q => { const d = norm(sub(p[q[0]], p[q[1]])); L = L.map((v, i) => v + d[i]); });
    const k0 = dot(L, U); L = norm(L.map((v, i) => v - U[i] * k0)); const F = cross(L, U), mid = (a, b) => p[a].map((v, i) => (v + p[b][i]) / 2), eye = mid(33, 263), ear = mid(234, 454);
    const k = (0.177 / len(sub(p[10], p[152])) + 0.0895 / len(sub(p[33], p[263]))) / 2, ca = [eye, ear, p[10], p[152]].reduce((s, q) => s + dot(q, L) / 4, 0), depth = (dot(p[1], F) - dot(ear, F)) * k, zs = Math.pow(clamp(0.099 / depth, 0.7, 1.5), 0.6), ef = dot(ear, F), eu = dot(eye, U);
    return { q: p.map(q => [0.018 + (dot(q, F) - ef) * k * zs, 0.015 + (dot(q, U) - eu) * k, (dot(q, L) - ca) * k]),
        back: (x, h, a) => { const f = (x - 0.018) / (k * zs) + ef, u = (h - 0.015) / k + eu, l = a / k + ca; return [F[0] * f + U[0] * u + L[0] * l, -(F[1] * f + U[1] * u + L[1] * l)]; } };
}
function buildFace(pt, tri, img) {
    const AL = alignFace(pt), P = AL.q.map(q => { const r = Math.hypot(q[0], q[1], q[2]); return { r, s: sOf(Math.atan2(q[2], q[0])), t: tOf(Math.asin(q[1] / r)), q }; }), base = skull(), oval = new Set(OVAL);
    // tvar: poměr vzdálenosti povrchu obličeje k lebce
    const v = new Float32Array((GW + 1) * (GH + 1)).fill(1), fix = new Uint8Array(v.length), at = (p, W, H) => [(p.s + 1) / 2 * W, (p.t + 1) / 2 * H];
    tri.forEach(T3 => { const [a, b, c] = [P[T3[0]], P[T3[1]], P[T3[2]]]; raster(at(a, GW, GH), at(b, GW, GH), at(c, GW, GH), GW, GH, (x, y, i, j, k) => {
        const n = y * (GW + 1) + x, r = Math.hypot(...[0, 1, 2].map(m => a.q[m] * i + b.q[m] * j + c.q[m] * k)) / base[n]; if (!fix[n] || r > v[n]) v[n] = r; fix[n] = 1; }); });
    for (let y = 0; y <= GH; y++) for (let x = 0; x <= GW; x++) { const i = y * (GW + 1) + x, el = elOf(y / GH * 2 - 1); if (!fix[i] && (Math.abs(azOf(x / GW * 2 - 1)) > 1.9 || el > 1.1 || el < -1.35)) { fix[i] = 1; v[i] = 1; } }
    relax(v, fix, GW, GH, 260);

    // barvy z fotky
    const D = img.data, W = img.width, H = img.height, pix = (x, y) => { if (x < 0 || y < 0 || x > W - 1.01 || y > H - 1.01) return [0, 0, 0, 0]; const x0 = x | 0, y0 = y | 0, a = x - x0, b = y - y0, o = [0, 0, 0, 0]; for (let n = 0; n < 4; n++) { const i = ((y0 + (n >> 1)) * W + x0 + (n & 1)) * 4, w = (n & 1 ? a : 1 - a) * (n >> 1 ? b : 1 - b) * D[i + 3] / 255; o[0] += D[i] * w; o[1] += D[i + 1] * w; o[2] += D[i + 2] * w; o[3] += w; } if (o[3] > 0) for (let i = 0; i < 3; i++) o[i] /= o[3]; return o; };
    const lum = c => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2], dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), proj = (x, h, a) => pix(...AL.back(x, h, a)), mid = l => l[l.length >> 1];
    const near = i => { const o = [0, 0, 0], u = Math.hypot(pt[33][0] - pt[263][0], pt[33][1] - pt[263][1]) / 30; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) pix(pt[i][0] + a * u, pt[i][1] + b * u).slice(0, 3).forEach((q, n) => o[n] += q / 9); return o; };
    const cs = [50, 280, 101, 330, 205, 425, 117, 346, 151, 9, 4, 36, 266].map(near).sort((a, b) => lum(a) - lum(b)), sk = [0, 1, 2].map(i => cs.slice(5, 9).reduce((s, c) => s + c[i] / 4, 0)), gain = clamp(lum(sk), 88, 190) / Math.max(20, lum(sk));
    const wb = [1.21, 0.94, 0.79].map((q, i) => Math.pow(clamp(q / Math.max(0.2, sk[i] / lum(sk)), 0.6, 1.7), 0.65));       // vyvážení bílé: barevný nádech fotky se z větší části odečte
    const fixc = (c, g) => c.slice(0, 3).map((q, i) => clamp(q * wb[i] * (g || gain), 0, 255)), hex = c => "#" + c.map(q => Math.round(clamp(q, 0, 255)).toString(16).padStart(2, "0")).join("");

    // vlasy: barva, výška nad temenem, šířka na spáncích, délka pod uši a linie nad čelem
    const hs = []; let topH = 0.12; for (let h = 0.085; h < 0.26; h += 0.004) { const o = proj(0.05, h, 0); if (o[3] < 0.6) break; topH = h; if (h > 0.1) hs.push(o); } hs.sort((a, b) => lum(a) - lum(b));
    const hc = hs.length > 1 ? mid(hs) : sk, wide = [-1, 1].map(q => { let a = 0.06; for (; a < 0.2; a += 0.003) if (proj(-0.01, 0.055, q * a)[3] < 0.6) break; return a; });
    const bald = topH < 0.132 && (dist(hc, sk) < 26 || lum(hc) > lum(sk) * 0.95), isHair = o => o[3] > 0.9 && dist(o, hc) < dist(o, sk) * 0.85 && Math.abs(lum(o) - lum(hc)) < 48;
    const len = [-1, 1].map(q => { let miss = 0, end = 0; for (let h = -0.045; h > -0.21; h -= 0.006) { if (isHair(proj(-0.02, h, q * 0.08)) || isHair(proj(-0.02, h, q * 0.092))) { end = -h; miss = 0; } else if (++miss > 2) break; } return end; });
    const line = []; for (let i = 0; i <= 12; i++) { const az = (i / 6 - 1) * 1.05; let n = 0, e = 0.86; for (let el = 0.46; el < 0.9; el += 0.02) { const r = skinR(v, az, el), o = proj(Math.cos(az) * Math.cos(el) * r, Math.sin(el) * r, Math.sin(az) * Math.cos(el) * r); if (o[3] < 0.5 || (!bald && isHair(o))) { if (++n > 1) { e = el - 0.02; break; } } else n = 0; } line.push(e); }
    for (let k = 0; k < 2; k++) for (let i = 1; i < 12; i++) line[i] = (line[i - 1] + 2 * line[i] + line[i + 1]) / 4;
    const hair = { col: hex(fixc(hc, Math.min(gain, 1.35))), bald, top: clamp(topH - 0.12, 0.004, 0.065), side: clamp((wide[0] + wide[1]) / 2 - 0.0785, 0.003, 0.04), len: Math.min(len[0], len[1]) > 0.06 ? (len[0] + len[1]) / 2 : 0, line };

    // přenos fotky po trojúhelnících do textury hlavy, u okraje obličeje se fotka rozplývá
    const n = FT * FT, col = new Float32Array(n * 3), wt = new Float32Array(n), cut = new Uint8Array(n), M1 = FT - 1; let sx = 0, sy = 0, sxx = 0, sxy = 0, cnt = 0;
    const gap = Math.hypot(...[0, 1, 2].map(i => AL.q[13][i] - AL.q[14][i])) > 0.003;
    const vn = AL.q.map(() => [0, 0, 0]); tri.forEach(([i, j, k]) => { const a = AL.q[i], b = AL.q[j], c = AL.q[k], u = [0, 1, 2].map(m => b[m] - a[m]), w = [0, 1, 2].map(m => c[m] - a[m]), r = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; [i, j, k].forEach(m => r.forEach((z, y) => vn[m][y] += z)); });
    const front = vn.map((r, i) => { const f = smooth((Math.abs(r[0]) / (Math.hypot(...r) || 1) - 0.3) / 0.35), side = smooth((Math.abs(AL.q[i][2]) - 0.04) / 0.014); return 1 - side * (1 - f); });      // boky z fotky by byly rozmazané
    tri.forEach(T3 => { const id = [T3[0], T3[1], T3[2]], q = id.map(i => P[i]), g = id.map(i => pt[i]), e = id.map(i => oval.has(i) ? 0 : front[i]), hole = T3.length > 3 && (T3[3] < 2 || gap); raster(...q.map(p => at(p, M1, M1)), M1, M1, (x, y, a, b, c) => {
        const i = (M1 - y) * FT + x, o = pix(g[0][0] * a + g[1][0] * b + g[2][0] * c, g[0][1] * a + g[1][1] * b + g[2][1] * c), w = o[3] < 0.9 ? 0 : smooth((e[0] * a + e[1] * b + e[2] * c) / 0.85); if (hole) cut[i] = 1; if (wt[i] && w < wt[i]) return;
        wt[i] = Math.max(w, 0.0001); col[i * 3] = o[0]; col[i * 3 + 1] = o[1]; col[i * 3 + 2] = o[2]; if (w > 0.9) { const s = x / M1 * 2 - 1, l = lum(o); sx += s; sy += l; sxx += s * s; sxy += s * l; cnt++; } }); });
    // vyrovnání bočního světla: jas napříč obličejem se proloží přímkou a ta se odečte
    const mx = sx / cnt, my = sy / cnt, slope = (sxy / cnt - mx * my) / Math.max(1e-4, sxx / cnt - mx * mx), light = s => clamp(my / Math.max(15, my + 0.85 * slope * (s - mx)), 0.65, 1.7) * gain;
    // čelo a spánky nad oválem: fotka se promítne přímo na povrch hlavy
    for (let y = 0; y < FT; y++) { const el = elOf(1 - y / M1 * 2); if (el < 0.15 || el > 0.95) continue; for (let x = 0; x < FT; x++) { const i = y * FT + x; if (wt[i] > 0.98) continue; const az = azOf(x / M1 * 2 - 1), face = Math.cos(az) * Math.cos(el); if (face < 0.42) continue;
        const r = skinR(v, az, el), o = proj(face * r, Math.sin(el) * r, Math.sin(az) * Math.cos(el) * r), w = o[3] < 0.9 ? 0 : smooth((face - 0.42) / 0.25); if (w <= 0) continue; const k = wt[i], m = Math.max(k, w); for (let c = 0; c < 3; c++) col[i * 3 + c] = (col[i * 3 + c] * k + o[c] * (m - k)) / m; wt[i] = m; } }
    // okolí obličeje: barva z jeho okraje se plynule rozlije po hlavě
    const L = 64, low = [0, 1, 2].map(() => new Float32Array((L + 1) * (L + 1))), lf = new Uint8Array((L + 1) * (L + 1)), skin = fixc(sk), ed = [], ls = lum(sk) * gain;
    for (let y = 0; y < FT; y++) for (let x = 0; x < FT; x++) { const i = y * FT + x, s = x / M1 * 2 - 1; if (wt[i] > 0 && Math.abs(azOf(s)) > 0.7) wt[i] *= 1 - smooth(((0.299 * col[i * 3] + 0.587 * col[i * 3 + 1] + 0.114 * col[i * 3 + 2]) * light(s) / ls - 1.12) / 0.16); }       // přesvícené okraje fotky pryč
    for (let y = 2; y < L; y++) for (let x = 0; x <= L; x++) { const s = x / L * 2 - 1, e = elOf(y / L * 2 - 1), a = Math.abs(azOf(s)), j = Math.round((1 - y / L) * M1) * FT + Math.round(x / L * M1); if (wt[j] > 0.75 && a > 0.5 && e > -0.5 && e < 0.2) ed.push([0, 1, 2].map(c => clamp(col[j * 3 + c] * wb[c] * light(s), 0, 255))); } if (ed.length > 8) { ed.sort((a, b) => lum(a) - lum(b)); const m = ed.slice(ed.length * 0.4 | 0, (ed.length * 0.75 | 0) + 1); skin.forEach((q, c) => skin[c] = q * 0.35 + m.reduce((z, e) => z + e[c], 0) / m.length * 0.65); }       // boky a týl ve stejném odstínu jako tváře
    for (let y = 0; y <= L; y++) for (let x = 0; x <= L; x++) { const i = y * (L + 1) + x, s = x / L * 2 - 1, t = y / L * 2 - 1, j = Math.round((1 - y / L) * M1) * FT + Math.round(x / L * M1); if (wt[j] > 0.75 && elOf(t) < 0.45) { lf[i] = 1; low.forEach((m, c) => m[i] = clamp(col[j * 3 + c] * wb[c] * light(s), 0, 255)); } else { low.forEach((m, c) => m[i] = skin[c]); if (Math.abs(azOf(s)) > 2.3 || elOf(t) < -1.3 || elOf(t) > 0.8) lf[i] = 1; } }
    low.forEach(m => relax(m, lf, L, L, 160));
    const nr = rng(31), gr = Float32Array.from({ length: 4096 }, () => nr()), mo = (x, y, q) => { const a = x / q, b = y / q, i = a | 0, j = b | 0, f = a - i, g = b - j, n = (m, o) => gr[((j + o) & 63) * 64 + ((i + m) & 63)]; return (n(0, 0) * (1 - f) + n(1, 0) * f) * (1 - g) + (n(0, 1) * (1 - f) + n(1, 1) * f) * g; }, mott = (x, y) => mo(x, y, 5) * 0.45 + mo(x, y, 17) * 0.55;      // jemné skvrny a póry kůže mimo fotku
    const cv = canvas(FT, FT), c = cv.getContext("2d"), out = c.createImageData(FT, FT), O = out.data, rnd = rng(77);
    for (let y = 0; y < FT; y++) for (let x = 0; x < FT; x++) {
        const i = y * FT + x, s = x / M1 * 2 - 1, t = 1 - y / M1 * 2, w = wt[i] > 0.001 ? wt[i] : 0, lg = light(s), az = Math.abs(azOf(s)), el = elOf(t), ao = w < 1 ? (1 - 0.08 * smooth((-el - 0.72) / 0.35)) * (1 - 0.22 * bell(az - 1.78, 0.13) * bell(el, 0.35)) : 1, spot = w < 1 ? (mott(x, y) - 0.5) * 16 : 0, nz = ((rnd() - 0.5) * 15 + spot) * (1 - 0.75 * smooth((-el - 0.85) / 0.15));
        for (let k = 0; k < 3; k++) { const b = w < 1 ? sample(low[k], L, L, s, t) * ao + nz * (k ? 0.9 : 1.1) : 0; O[i * 4 + k] = b * (1 - w) + clamp(col[i * 3 + k] * wb[k] * lg, 0, 255) * w; }
        let q = 0; if (x > 0 && y > 0 && x < M1 && y < M1) { q = cut[i] * 4 + (cut[i - 1] + cut[i + 1] + cut[i - FT] + cut[i + FT]) * 2 + cut[i - FT - 1] + cut[i - FT + 1] + cut[i + FT - 1] + cut[i + FT + 1]; } O[i * 4 + 3] = 255 - q / 16 * 145;       // výřez s měkkým okrajem
    }
    c.putImageData(out, 0, 0);

    // oči: střed, šířka a barva duhovky; ústa: obrys vnitřní hrany rtů
    const irisC = []; [468, 473].forEach(i => { const r = Math.hypot(pt[i + 1][0] - pt[i + 3][0], pt[i + 1][1] - pt[i + 3][1]) / 2 || 3; for (let a = 0.1; a < 6.2; a += 0.35) if (Math.sin(a) > -0.35) irisC.push(pix(pt[i][0] + Math.cos(a) * r * 0.62, pt[i][1] + Math.sin(a) * r * 0.62)); });
    irisC.sort((a, b) => lum(a) - lum(b)); let ir = fixc(irisC[Math.floor(irisC.length * 0.55)], gain * 1.15); const il = lum(ir); ir = ir.map(q => il + (q - il) * 1.5);
    const eyes = [0, 1].map(h => { const a = P[HOLES[h][0][0]].q, b = P[HOLES[h][0][8]].q, lid = [...HOLES[h][0], ...HOLES[h][1]].map(i => P[i].q), hm = lid.reduce((m, q) => m + q[1], 0) / lid.length, am = (a[2] + b[2]) / 2, ic = AL.q[h ? 473 : 468];
        return { c: [Math.max(...lid.map(q => q[0])), hm + clamp(ic[1] - hm, -0.002, 0.003), am + clamp(ic[2] - am, -0.004, 0.004)], w: Math.abs(a[2] - b[2]) / 2 }; });
    const mouth = gap ? [...HOLES[2][0], ...HOLES[2][1]].map(i => [...P[i].q, P[i].s, P[i].t]) : null;
    return { v, cv, skin: hex(skin.map(q => q * 0.97)), hair, iris: hex(ir), eyes, mouth };
}

/* ---------- vrstvy hlavy ---------- */
function rawGeo(p, u, c, idx) { const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(p, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(u, 2)); if (c) g.setAttribute("color", new T.Float32BufferAttribute(c, 4)); g.setIndex(idx); g.computeVertexNormals(); return g; }
function headGeo(G, keep) { const g = G.done(); g.deleteAttribute("skinIndex"); g.deleteAttribute("skinWeight"); if (!keep) g.clearGroups(); g.translate(-REST.hed[0], -REST.hed[1], -REST.hed[2]); g.computeBoundingSphere(); return g; }
function faceGeo(v) {
    const G = new Geo3(), N = R.q > 1 ? 112 : 76, M = R.q > 1 ? 88 : 60;
    G.grid(0, N, M, (i, j) => { const s = i / N * 2 - 1, t = j / M * 2 - 1, p = headAt(v, azOf(s), elOf(t)); return { p: [p[0] + REST.hed[0], p[1] + REST.hed[1], p[2]], u: [(s + 1) / 2, (t + 1) / 2], b: [["hed", 1]], o: HC }; }, true);
    return headGeo(G);
}
// pórovitost a vrásky: jemné rozdíly jasu na fotce jako reliéf kůže
function skinBump(img) {
    const n = 512, a = canvas(n, n), c = a.getContext("2d", { willReadFrequently: true }); c.drawImage(img, 0, 0, n, n); const A = c.getImageData(0, 0, n, n), b = canvas(n, n), d = b.getContext("2d", { willReadFrequently: true }); d.filter = "blur(5px)"; d.drawImage(a, 0, 0); const B = d.getImageData(0, 0, n, n).data, D = A.data;
    for (let i = 0; i < D.length; i += 4) { const q = 128 + clamp((D[i] + D[i + 1] * 2 + D[i + 2] - B[i] - B[i + 1] * 2 - B[i + 2]) / 4 * 1.6, -70, 70); D[i] = D[i + 1] = D[i + 2] = q; D[i + 3] = 255; } c.putImageData(A, 0, 0); const t = new T.CanvasTexture(a); t.anisotropy = 4; return t;
}
// obočí a vousy: tmavá místa fotky jako několik vrstev chloupků nad kůží
function fuzzLayer(img, v, skinHex) {
    const n = 512, a = canvas(n, n), c = a.getContext("2d", { willReadFrequently: true }); c.drawImage(img, 0, 0, n, n); const I = c.getImageData(0, 0, n, n), D = I.data, sk = new T.Color(skinHex), sl = (sk.getHex(T.SRGBColorSpace) >> 16 & 255) * 0.299 + (sk.getHex(T.SRGBColorSpace) >> 8 & 255) * 0.587 + (sk.getHex(T.SRGBColorSpace) & 255) * 0.114, r = rng(5), AZ = [], EL = []; let sum = 0; for (let x = 0; x < n; x++) { AZ.push(azOf(x / (n - 1) * 2 - 1)); EL.push(elOf(1 - x / (n - 1) * 2)); }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const i = (y * n + x) * 4, az = AZ[x], el = EL[y]; if (Math.abs(az) >= 1.35) { D[i + 3] = 0; r(); continue; } const l = D[i] * 0.299 + D[i + 1] * 0.587 + D[i + 2] * 0.114, rr = 0.1, h = Math.sin(el) * rr, q = Math.abs(Math.sin(az) * Math.cos(el) * rr); let m = 0;
        if (Math.abs(az) < 1.25 && h > 0.021 && h < 0.052 && q < 0.066) m = 1; else if (Math.abs(az) < 1.35 && h < -0.03 && !(q < 0.029 && h > -0.068 && h < -0.044)) m = 1;
        m *= smooth((0.8 - l / sl) / 0.22); sum += m; D[i + 3] = m * (90 + r() * 165);
    }
    if (sum < 500) return null; c.putImageData(I, 0, 0); const p = [], u = [], k = [], ix = [], N = 64, M = 64, K = 4;
    for (let z = 0; z < K; z++) { const b = p.length / 3; for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) { const s = -0.62 + 1.24 * i / N, t = -0.82 + 1.3 * j / M; p.push(...headAt(v, azOf(s), elOf(t), 0.0005 + z * 0.0007)); u.push((s + 1) / 2, (t + 1) / 2); const sh = 0.75 + z * 0.1; k.push(sh, sh, sh, 1.5 - z * 0.32); } for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const q = b + j * (N + 1) + i; ix.push(q, q + 1, q + N + 1, q + 1, q + N + 2, q + N + 1); } }
    return { geo: rawGeo(p, u, k, ix), map: tex(a) };
}
// zuby a ústní dutina: vnitřek úst z fotky zapuštěný za rty
function mouthGeo(m) {
    const n = m.length / 2, cx = m.reduce((s, q) => s + q[2], 0) / m.length, cy = m.reduce((s, q) => s + q[1], 0) / m.length, p = [], u = [], ix = [];
    m.forEach(q => { const a = q[2] - cx, h = q[1] - cy; p.push(OFF[0] + q[0] - 0.0055 - a * a * 4, OFF[1] + cy + h * 1.35, -(cx + a * 1.12)); u.push((q[3] + 1) / 2, (q[4] + 1) / 2); });
    for (let i = 0; i < n - 1; i++) ix.push(i, i + 1, n + i, i + 1, n + i + 1, n + i); return rawGeo(p, u, null, ix);
}
function eyeTexture(col) {
    const w = 512, h = 256, cv = canvas(w, h), c = cv.getContext("2d"), r = rng(9), x = w / 2, y = h / 2, q = 43; const g = c.createLinearGradient(0, y - 62, 0, y + 70); g.addColorStop(0, "#6d5f58"); g.addColorStop(0.4, "#cfc6be"); g.addColorStop(1, "#ddd5cd"); c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.strokeStyle = "rgba(190,70,60,.16)"; for (let i = 0; i < 46; i++) { const a = r() * 6.28, d = 70 + r() * 30; c.lineWidth = 0.6 + r(); c.beginPath(); c.moveTo(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8); c.lineTo(x + Math.cos(a + 0.15) * (d - 26), y + Math.sin(a + 0.15) * (d - 26) * 0.8); c.stroke(); }
    c.fillStyle = col; c.beginPath(); c.arc(x, y, q, 0, 7); c.fill(); for (let i = 0; i < 150; i++) { const a = r() * 6.28, d = 16 + r() * 8; c.strokeStyle = r() < 0.5 ? "rgba(255,245,220,.2)" : "rgba(0,0,0,.22)"; c.lineWidth = 1 + r(); c.beginPath(); c.moveTo(x + Math.cos(a) * d, y + Math.sin(a) * d); c.lineTo(x + Math.cos(a) * (q - 3), y + Math.sin(a) * (q - 3)); c.stroke(); }
    c.strokeStyle = "rgba(20,16,18,.75)"; c.lineWidth = 6; c.beginPath(); c.arc(x, y, q - 1, 0, 7); c.stroke(); c.fillStyle = "#050405"; c.beginPath(); c.arc(x, y, 16, 0, 7); c.fill(); return tex(cv);
}
// ušní boltec: okraj (helix), vnitřní val, jamka a lalůček; jedna síť pro obě strany
function earGeo() {
    if (R.earG) return R.earG; const N = 40, M = 16, p = [], u = [], k = [], ix = [], g = (a, s) => Math.exp(-a * a / (2 * s * s));
    for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) {
        const a = i / N * Math.PI * 2, ro = j / M * 1.14, rr = Math.min(ro, 1), c = Math.cos(a), s = Math.sin(a), back = smooth((c + 0.75) / 0.9);          // c = +1 je zadní okraj ucha
        const e = c * rr * 0.0185 * (1 + 0.28 * s) + 0.004 * s * rr, h = s * rr * 0.0325 - 0.001, lobe = smooth((-s - 0.45) / 0.4);
        let n = 0.0045 * g(rr - 0.93, 0.09) * back * (1 - 0.7 * lobe) + 0.0035 * g(rr - 0.6, 0.1) * back * (1 - lobe) - 0.0075 * g(rr, 0.36) * (1 - 0.6 * lobe) + 0.004 * g(rr - 0.55, 0.14) * g(c + 1, 0.35) * g(s + 0.1, 0.3); if (ro > 1) n -= (ro - 1) / 0.14 * 0.008;
        p.push(-e * 0.9 - 0.004, h - e * 0.16, 0.002 + n + (e + 0.0185) * 0.42 * back); u.push(0, 0); const d = clamp(0.62 + 0.42 * rr + n * 22, 0.5, 1.08); k.push(d, d * (0.86 + 0.08 * rr), d * (0.82 + 0.1 * rr), 1);
    }
    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const q = j * (N + 1) + i; ix.push(q, q + 1, q + N + 1, q + 1, q + N + 2, q + N + 1); } return R.earG = rawGeo(p, u, k, ix);
}
/* ---------- vlasy ---------- */
function strandTex(long) {
    const key = long ? "strL" : "strS"; if (R[key]) return R[key]; const n = 256, cv = canvas(n, n), c = cv.getContext("2d"), I = c.createImageData(n, n), D = I.data, r = rng(long ? 41 : 23), A = new Float32Array(n * n), B = new Float32Array(n * n);
    for (let q = 0; q < (long ? 420 : 5200); q++) { const x = r() * n, y = r() * n, v = long ? 0.35 + r() * 0.65 : 0.5 + r() * 0.5, sh = 0.62 + r() * 0.5, L = long ? n : 7 + r() * 9, w = long ? 1.1 + r() * 1.6 : 1.5, bend = (r() - 0.5) * (long ? 16 : 5); for (let k = 0; k < L; k++) { const cx = x + (long ? Math.sin(k / n * Math.PI * 2) * bend * 0.5 : bend * k / L), cy = Math.floor(y + k); for (let d = -2; d <= 2; d++) { const px = ((Math.round(cx + d) % n) + n) % n, i = (cy % n) * n + px, a = v * clamp(1 - Math.abs(Math.round(cx + d) - cx) / w, 0, 1); if (a > A[i]) { A[i] = a; B[i] = sh; } } } }
    for (let i = 0; i < n * n; i++) { D[i * 4] = D[i * 4 + 1] = D[i * 4 + 2] = clamp((B[i] || 0.7) * 235, 0, 255); D[i * 4 + 3] = (long ? A[i] : 0.34 + 0.66 * A[i]) * 255; } c.putImageData(I, 0, 0); const t = tex(cv, true); t.anisotropy = 8; return R[key] = t;
}
// Krátké vlasy mají v textuře souvislý podklad, aby nikde neprosvítala kůže.
// spodní hranice vlasů (úhel el) pro daný směr: vpředu z fotky, pak kotleta, oblouk nad uchem a zátylek
function hairEdge(H, az) {
    const a = Math.abs(az), up = h => Math.asin(clamp(h / 0.085, -1, 1)); if (a < 1.05) { const x = (az / 1.05 + 1) * 6, i = Math.min(11, x | 0); return H.line[i] + (H.line[i + 1] - H.line[i]) * (x - i); }
    const f = H.line[az < 0 ? 0 : 12], burn = up(-0.014), ear = up(0.029), nape = up(-0.077); if (a < 1.3) return f + (burn - f) * smooth((a - 1.05) / 0.25); if (a < 1.48) return burn; if (a < 1.62) return burn + (ear - burn) * smooth((a - 1.48) / 0.14); if (a < 1.8) return ear; return ear + (nape - ear) * smooth((a - 1.8) / 0.32);
}
function helmRim(az) { const a = Math.abs(az); const k = (p, q, w) => smooth((a - p) / w) * q; return 1.756 - k(0.8, 0.063, 0.1) + k(1.12, 0.047, 0.12) - k(1.84, 0.077, 0.16) + k(2.4, 0.008, 0.5); }
// slupky: hlava několikrát nad sebou, v každé další vrstvě zbývá méně vlasů, takže vznikne objem. Pod helmou se vlasy přitisknou.
function hairGeo(H, v) {
    const K = R.q > 1 ? 10 : 6, N = 64, M = 36, p = [], u = [], k = [], ix = [], lowH = H.bald ? 0.35 : 1, rnd = rng(3), wob = [], C = []; for (let i = 0; i < 64; i++) wob.push(rnd());
    const lump = (a, e) => { const x = (a / 6.2832 + 0.5) * 16, y = (e + 1.6) * 5, i = Math.floor(x), j = Math.floor(y), f = smooth(x - i), g = smooth(y - j), w = (m, n) => wob[(((m % 16) + 16) % 16 + n * 7) & 63]; return (w(i, j) * (1 - f) + w(i + 1, j) * f) * (1 - g) + (w(i, j + 1) * (1 - f) + w(i + 1, j + 1) * f) * g; };
    for (let z = 0; z < K; z++) {
        const q = z / (K - 1), b = p.length / 3, dn = [];
        for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) {
            const s = i / N * 2 - 1, az = Math.PI * s; let W = C[j * (N + 1) + i]; if (!W) { const e0 = hairEdge(H, az) - 0.03, el = e0 + (1.5708 - e0) * Math.pow(j / M, 1.15), h = Math.sin(el) * 0.1, d = Math.pow(smooth((el - e0) / 0.2), 1.3) * lowH, wt = smooth((h - 0.035) / 0.05);
            let th = (H.side * (1 - wt) + H.top * wt) * (0.3 + 0.7 * smooth((el - e0) / 0.3)) * (H.top > 0.015 ? 0.72 + 0.5 * lump(az, el) : 1); if (H.bald) th = 0.0018;
                const yy = HC[1] + Math.sin(el) * skinR(v, az, el); if (!H.full) th += (Math.min(th, 0.0045) - th) * smooth((yy - helmRim(az) + 0.012) / 0.012);
                W = C[j * (N + 1) + i] = { el, d, wt, th, yy, r: skinR(v, az, el) }; }
            const { el, d, wt, th, yy } = W, rr = W.r + 0.0006 + th * q, P3 = [OFF[0] + Math.cos(az) * Math.cos(el) * rr, OFF[1] + Math.sin(el) * rr, -Math.sin(az) * Math.cos(el) * rr], lean = th * q * q; P3[1] -= lean * 0.45 * (1 - wt); P3[0] += lean * 0.35 * wt * Math.max(0, Math.cos(az)); p.push(...P3);
            u.push(s * 9, el * 2.9 - q * th * 9); const sh = 0.95 + 0.7 * q + (lump(az * 1.7, el) - 0.5) * 0.22; k.push(sh, sh, sh, d * (3.2 - 2.45 * Math.pow(q, 0.7))); dn.push(d < 0.02 || (!H.full && yy > helmRim(az) + 0.024));
        }
        for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i; if (dn[a] && dn[a + 1] && dn[a + N + 1] && dn[a + N + 2]) continue; ix.push(b + a, b + a + 1, b + a + N + 1, b + a + 1, b + a + N + 2, b + a + N + 1); }
    }
    return rawGeo(p, u, k, ix);
}
// dlouhé vlasy: několik vrstev pramenů visících zpod helmy za ušima a na zátylku
function longGeo(H, v) {
    const p = [], u = [], k = [], ix = [], N = 44, M = 16, a0 = H.len > 0.1 ? 1.5 : 1.85, K = 6;
    for (let z = 0; z < K; z++) { const b = p.length / 3, q = z / (K - 1); for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) {
        const az = a0 + (2 * Math.PI - 2 * a0) * i / N, w = j / M, ab = az > Math.PI ? az - 2 * Math.PI : az, B = headAt(v, ab, 0.12, 0.004 + q * 0.011), L = Math.min(H.len, 0.165) + 0.02 * Math.sin(az * 9 + z * 2), h = 0.012 - w * (L + 0.012), wave = Math.sin(az * 14 + w * 7 + z) * 0.0035 * w, back = -Math.cos(az);
        const sh = 1 - 0.12 * smooth(w * 1.5) * Math.max(0, back) + 0.1 * w * w; p.push((B[0] - OFF[0]) * sh + OFF[0] - 0.012 * w + wave, OFF[1] + h, B[2] * (1 - 0.08 * w) * sh + wave); u.push(i / N * 5 + z * 0.37, w * 1.5 + z * 0.2);
        const d = 1.15 + 0.8 * q - 0.15 * w; k.push(d, d, d, (2.6 - 1.3 * q) * (1 - 0.72 * smooth((w - 0.55) / 0.45)) * smooth(Math.min(i, N - i) / 3 + 0.35)); } for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const a = b + j * (N + 1) + i; ix.push(a, a + 1, a + N + 1, a + 1, a + N + 2, a + N + 1); } }
    return rawGeo(p, u, k, ix);
}
// každý má husté vlasy bez holých míst: souměrná linie nad čelem, dost objemu po stranách i vzadu
const fullHair = H => H.fix ? H : ({ ...H, bald: false, top: Math.max(H.top, 0.012), side: Math.max(H.side, 0.0085), line: H.line.map((q, i) => clamp((q + H.line[12 - i]) / 2, 0.5, 0.76 - 0.1 * Math.abs(i / 6 - 1))) });
const HAIR0 = lk => ({ col: lk.hair, bald: false, top: 0.014, side: 0.005, len: 0, line: new Array(13).fill(0).map((_, i) => 0.74 - 0.1 * Math.abs(i / 6 - 1)) });

/* ---------- mezipaměť a fronta ---------- */
function faceStore(mode, fn) {
    return new Promise(res => { try { const rq = indexedDB.open("arc3d", 1); rq.onupgradeneeded = () => rq.result.createObjectStore("faces"); rq.onerror = () => res(null); rq.onsuccess = () => { const d = rq.result; try { const q = fn(d.transaction("faces", mode).objectStore("faces")); q.onsuccess = () => { res(q.result); d.close(); }; q.onerror = () => { res(null); d.close(); }; } catch (e) { d.close(); res(null); } }; } catch (e) { res(null); } });
}
async function makeFace(p) {
    const src = formatFileName(p.n); if (!src) return null; let blob;
    try { const r = await fetch(src); if (!r.ok) return null; blob = await r.blob(); } catch (e) { if (location.protocol === "file:" && !R.fileMsg) { R.fileMsg = true; toast("Obličeje z fotek fungují jen při spuštění přes SPUSTIT_HRU.bat."); } return null; }
    const key = FACE_V + "|" + (src.length > 200 ? "vlastni:" + p.n : src) + "|" + blob.size; let rec = await faceStore("readonly", s => s.get(key));
    if (!rec) {
        const bm = await createImageBitmap(blob), k = Math.min(1, 900 / Math.max(bm.width, bm.height)), w = Math.round(bm.width * k), h = Math.round(bm.height * k), cv = canvas(w, h), c = cv.getContext("2d", { willReadFrequently: true }); c.drawImage(bm, 0, 0, w, h);
        const img = c.getImageData(0, 0, w, h), mp = await landmarker(), pad = Math.round(w * 0.2), dc = canvas(w + 2 * pad, h + 2 * pad), d = dc.getContext("2d"); d.fillStyle = "#8d949c"; d.fillRect(0, 0, dc.width, dc.height); d.drawImage(cv, pad, pad);
        const rs = mp.lm.detect(dc), L = rs.faceLandmarks && rs.faceLandmarks[0];
        if (!L) rec = { none: true };
        else { const f = buildFace(L.map(q => [q.x * dc.width - pad, q.y * dc.height - pad, q.z * dc.width]), mp.tri, img); rec = { ...f, cv: null, tex: await new Promise(r => f.cv.toBlob(r, "image/png")) }; }
        await faceStore("readwrite", s => s.put(rec, key));
    }
    if (rec.none) return null;
    // Průhlednost se nesmí přednásobit, jinak by pod výřezem očí a úst zmizela barva.
    const t = new T.Texture(await createImageBitmap(rec.tex, { premultiplyAlpha: "none", imageOrientation: "flipY" })); t.flipY = false; t.colorSpace = T.SRGBColorSpace; t.anisotropy = R.aniso || 4; t.needsUpdate = true;
    const flat = canvas(512, 512), fc = flat.getContext("2d"), fb = await createImageBitmap(rec.tex); fc.fillStyle = rec.skin; fc.fillRect(0, 0, 512, 512); fc.drawImage(fb, 0, 0, 512, 512);
    if (p.hairFix) rec = Object.assign({}, rec, { hair: Object.assign({}, rec.hair, p.hairFix), hairFix: p.hairFix });      // na fotce je čepice: vlasy podle zadání, ne podle fotky
    const dech = () => new Promise(r => setTimeout(r, 20)), q = { v: rec.v, skin: rec.skin, hair: rec.hair, eyes: rec.eyes, tex: t }; await dech(); q.geo = faceGeo(rec.v); await dech(); q.bump = skinBump(flat); await dech(); q.iris = eyeTexture(rec.iris); q.mouth = rec.mouth && mouthGeo(rec.mouth); await dech(); q.fuzz = fuzzLayer(flat, rec.v, rec.skin); await dech(); q.hIn = hairGeo(fullHair(rec.hair), rec.v);
    q.free = () => { [q.geo, q.mouth, q.tex, q.bump, q.iris, q.fuzz && q.fuzz.geo, q.fuzz && q.fuzz.map, q.hIn, q.hLong].forEach(o => o && o.dispose()); }; return q;
}
// Fotky se zpracují jedna po druhé, aby hra nezamrzla. Stejný hráč se počítá jen jednou.
function getFace(p) {
    R.faces = R.faces || new Map(); let q = R.faces.get(p.n); if (q) return q;
    q = new Promise(ok => (R.faceQ = R.faceQ || []).push({ p, ok })); if (!R.faceB) faceJede(); const z = q; z.then(f => { z.hot = true; z.f = f; }); R.faces.set(p.n, q); return q;
}
async function faceJede() { R.faceB = true; while (R.faceQ.length) { await new Promise(r => setTimeout(r, 30)); const j = R.faceQ.shift(); j.ok(await makeFace(j.p).catch(e => { console.warn("[arc3d] obličej", j.p.n, e); return null; })); } R.faceB = false; }
function trimFaces(A) {      // hlavy hráčů, kteří v tomto zápase nejsou, se uvolní z paměti (v IndexedDB zůstanou)
    if (!R.faces) return; const keep = new Set(); A.T.forEach(t => [t.g, ...t.sk].forEach(s => keep.add(s.p.n))); if (R.faceQ) R.faceQ = R.faceQ.filter(j => keep.has(j.p.n) || (R.faces.delete(j.p.n), j.ok(null), false));      // rozdělané chystání z nabídky by zápas jen brzdilo
    R.faces.forEach((q, n) => { if (!keep.has(n)) { R.faces.delete(n); q.then(f => f && f.free()); } });
}

/* ---------- složení hlavy na postavě ---------- */
function buildHead(f) {       // f.hd = skupina na kosti hlavy, q = hlava z fotky nebo null
    const q = f.face, hd = f.hd, H = fullHair(q ? q.hair : HAIR0(f.lk)), v = q && q.v, M = f.hm; while (hd.children.length) hd.remove(hd.children[0]);
    const add = (g, m, name) => { const o = new T.Mesh(g, m); o.receiveShadow = true; hd.add(o); if (name) f.parts[name] = o; return o; }; f.parts = {};
    M.hair.color.set(H.col); M.long.color.set(H.col); M.skin.color.set(q ? q.skin : f.lk.skin); const own = q || f.own || (f.own = {});
    f.head = add(q ? q.geo : R.headN, f.mats[2]); f.head.castShadow = false;
    [-1, 1].forEach(s => { const a = -s * 1.6, P3 = headAt(q ? v : null, a, -0.02), e = add(earGeo(), M.skin); e.position.set(P3[0] + 0.001, OFF[1] - 0.004, s * (Math.abs(P3[2]) - 0.0035)); e.scale.z = s; });
    if (q) {
        M.iris.map = q.iris; M.iris.needsUpdate = true;
        f.eyes = q.eyes.map(e => { const o = add(R.eyeG, M.iris), l = add(R.lidG, M.skin); o.position.set(OFF[0] + e.c[0] - 0.0136, OFF[1] + e.c[1], -e.c[2]); l.position.copy(o.position); l.rotation.z = 1.35; return { o, l }; });
        if (q.mouth) { M.mouth.map = q.tex; M.mouth.needsUpdate = true; add(q.mouth, M.mouth); } if (q.fuzz) { M.fuzz.map = q.fuzz.map; M.fuzz.needsUpdate = true; add(q.fuzz.geo, M.fuzz, "fuzz"); }
    } else f.eyes = null;
    if (f.kind === "s") { H.full = 1; H.top = Math.max(H.top, 0.017); add(own.hFull || (own.hFull = hairGeo(H, v)), M.hair, "hIn"); } else if (f.kind !== "g") add(q ? own.hIn || (own.hIn = hairGeo(H, v)) : R["hair0" + (R.q > 1)] || (R["hair0" + (R.q > 1)] = hairGeo(H, v)), M.hair, "hIn"); if (H.len) { const l = add(own.hLong || (own.hLong = longGeo(H, v)), M.long, "hLong"); l.castShadow = true; }
}
function headMats() {
    const S3 = (o) => new T.MeshStandardMaterial(o); return { skin: S3({ roughness: 0.55, vertexColors: true, side: T.DoubleSide }), iris: S3({ roughness: 0.12, emissive: "#000000" }), mouth: S3({ roughness: 0.35, side: T.DoubleSide, color: "#d8cfcb" }),
        fuzz: S3({ roughness: 0.85, vertexColors: true, alphaTest: 0.42 }), hair: S3({ map: strandTex(false), roughness: 0.62, vertexColors: true, alphaTest: 0.45, side: T.DoubleSide }), long: S3({ map: strandTex(true), roughness: 0.55, vertexColors: true, alphaTest: 0.4, side: T.DoubleSide }) };
}
function putFace(f, p) {
    const z = getFace(p), go = q => {
        if (!q || f.p !== p || f.dead) return; if (f.mats[2].map && !f.face) f.mats[2].map.dispose(); f.face = q; const m = f.mats[2]; m.map = m.emissiveMap = q.tex; m.bumpMap = q.bump; m.bumpScale = 1.3; m.alphaTest = 0.71; m.needsUpdate = true; buildHead(f);
        const t = f.mats[0].map, i = SW.indexOf("skin"), c = t.image.getContext("2d"); c.fillStyle = q.skin; c.fillRect((i % 8) * 64, 768 + Math.floor(i / 8) * 64, 64, 64); t.needsUpdate = true;      // krk ve stejné barvě
    }; if (z.f) go(z.f); else z.then(go);
}
// živé oči: sledují míček a mrkají; vlasy se při běhu pohupují; drobné vrstvy se zdálky nekreslí
function animateHead(f, A, dt) {
    const near = R.cam.position.distanceToSquared(f.g.position) < 90; if (f.parts.fuzz) f.parts.fuzz.visible = near;
    if (f.eyes) { f.blink = (f.blink === undefined ? Math.random() * 4 : f.blink) - dt; if (f.blink < -0.14) f.blink = 1.8 + Math.random() * 4; const c = f.blink < 0 ? Math.sin(clamp(-f.blink / 0.14, 0, 1) * Math.PI) : 0, look = clamp(f.gaze || 0, -0.35, 0.35); f.eyes.forEach(e => { e.l.visible = near && c > 0.02; e.l.rotation.z = 1.35 - 1.95 * c; e.o.rotation.y = look; }); }
    if (f.parts.hLong) { f.sway = damp(f.sway || 0, clamp(Math.hypot(f.vx, f.vz) * 0.035, 0, 0.22) + Math.sin(f.ph * 12.57) * 0.03 * Math.min(1, Math.hypot(f.vx, f.vz)), 7, dt); f.parts.hLong.rotation.z = -f.sway; }
}

/* ---------- vytvoření postavy ---------- */
function figNum(o) { return o.num || (o.p ? arcNum(o.p) : 0); }
// praváci a leváci mají opačně zahnutou čepel, proto mají každý svou síť
function figGeo(kind, hand, p) { if (kind === "s") return R.geos.s || (R.geos.s = R.suitGeo()); const gs = kind === "g" ? padGeo(p) : 0, k = kind === "g" ? "g" + gs : kind === "p" && hand < 0 ? "p-" : kind; return R.geos[k] || (R.geos[k] = bodyGeo(kind, kind === "g" ? -1 : hand, gs)); }
// látka: na okrajích postavy se jemně zesvětlí jako skutečný úplet proti světlům
function clothRim(sh) { sh.fragmentShader = sh.fragmentShader.replace("#include <opaque_fragment>", "outgoingLight += diffuseColor.rgb * pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0) * 0.28;\n#include <opaque_fragment>"); }
function clothMat() { const m = new T.MeshStandardMaterial({ roughness: 0.8, bumpMap: clothBump(), bumpScale: 2.2 }); m.onBeforeCompile = clothRim; return m; }
function makeFig(o, kit, kind, ti) {
    R.geos = R.geos || {}; const geom = figGeo(kind, look(o.p || { n: "x" }).hand, o.p), g = new T.Group(), bones = BONES.map(n => { const b = new T.Bone(); b.position.fromArray(REST[n]); g.add(b); return b; });
    const mats = [clothMat(), new T.MeshStandardMaterial({ roughness: 0.34, metalness: 0.06 }), new T.MeshStandardMaterial({ roughness: NOVY ? 0.46 : 0.52, emissive: NOVY ? "#ffd2b8" : "#ffffff", emissiveIntensity: NOVY ? 0.12 : 0.17 })];
    const mesh = new T.SkinnedMesh(geom, mats); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; g.add(mesh); g.updateMatrixWorld(true); mesh.bind(new T.Skeleton(bones), new T.Matrix4());
    // hlava je samostatná síť na kosti hlavy, protože každý hráč má vlastní tvar
    if (!R.headN) {
        const G = new Geo3(), b = (a, s) => Math.exp(-a * a / (2 * s * s)); G.grid(0, 64, 48, (i, j) => {      // obecný obličej: lebka s nosem, očními důlky a rty
            const az = (i / 64 - 0.5) * 2 * Math.PI, el = (j / 48 - 0.5) * Math.PI, h = Math.sin(el) * 0.11, r = skullR(az, el) + 0.021 * b(az, 0.15) * b(h + 0.018, 0.015) + 0.011 * b(az, 0.1) * b(h - 0.008, 0.02) - 0.0075 * (b(az - 0.4, 0.17) + b(az + 0.4, 0.17)) * b(h - 0.018, 0.013) + 0.005 * b(az, 0.22) * b(h + 0.058, 0.011);
            return { p: [HC[0] + Math.cos(az) * Math.cos(el) * r, HC[1] + Math.sin(el) * r, -Math.sin(az) * Math.cos(el) * r], u: [i / 64, j / 48], b: [["hed", 1]], o: HC }; }, true); R.headN = headGeo(G);
        R.eyeG = new T.SphereGeometry(0.0122, 28, 20); R.lidG = new T.SphereGeometry(0.0127, 22, 10, 0, Math.PI * 2, 0, Math.PI / 2); R.lidG.setAttribute("color", new T.Float32BufferAttribute(new Array(R.lidG.attributes.position.count * 4).fill(0.92), 4));
        R.visor = new T.Mesh(visorGeo(), new T.MeshStandardMaterial({ color: "#cfe6ff", transparent: true, opacity: 0.14, roughness: 0.04, metalness: 0, envMap: R.env || (R.env = hallEnv()), envMapIntensity: 0.9, side: T.DoubleSide, depthWrite: false })); R.helms = {};
    }
    if (kind !== "s" && !R.helms[kind]) { const G = new Geo3(); helmetGeo(G, kind); R.helms[kind] = headGeo(G, true); }
    const hb = bones[BI.hed], hd = new T.Group(), helm = kind === "s" ? new T.Object3D() : new T.Mesh(R.helms[kind], helmMats(kind, kit, ti)); helm.castShadow = helm.receiveShadow = true; hb.add(hd, helm); if (kind === "p") hb.add(R.visor.clone()); if (kind === "g") trapLogo(bones[BI.haL]);    R.scene.add(g); const f = { g, mesh, hd, helm, hm: headMats(), parts: {}, mats, bones, kind, kit, ti, ang: null, ph: Math.random(), x: 0, z: 0, vx: 0, vz: 0, B: null, K: null, drop: 0, cel: 0, fall: 0, pit: 0, twist: 0, look: 0, sig: 0, reach: new T.Vector3(0.35, 0.85, -0.45), t: Math.random() * 9 };
    dress(f, o); return f;
}
function dress(f, o) {
    f.p = o.p; f.lk = look(o.p || { n: "rozhodci" + (o.x | 0) }); const tn = f.ti === undefined ? null : R.match.teams[f.ti], t = kitTexture(f.kit, f.kind, o.p, figNum(o), tn && jerseyLogo(tn, R.logos[f.ti]), tn ? db.teams[tn].abbr : "", f.lk, f.small || R.small), fc = faceTexture(f.lk);
    [0, 1].forEach(i => { if (f.mats[i].map && i) f.mats[i].map.dispose(); f.mats[i].map = t; f.mats[i].needsUpdate = true; }); if (f.mats[2].map && !f.face) f.mats[2].map.dispose(); f.face = null; if (f.own) Object.values(f.own).forEach(q => q.dispose()); f.own = null; f.mats[2].map = f.mats[2].emissiveMap = fc; f.mats[2].bumpMap = null; f.mats[2].alphaTest = 0; f.mats[2].needsUpdate = true; f.mesh.geometry = figGeo(f.kind, f.lk.hand, o.p); f.mesh.material = f.kind === "r" || f.kind === "s" ? f.mats : [...f.mats, stickMat(f.kind, o.p)]; const hz = o.p && !f.small && !R.small && R.faces && R.faces.get(o.p.n); if (!(hz && hz.f)) buildHead(f); if (o.p && !f.small && !R.small) putFace(f, o.p);
    f.g.scale.setScalar(FIG);      // všichni měří 182 cm
}
function dropFig(f) { f.dead = true; R.scene.remove(f.g); f.mats.forEach((m, i) => { if (m.map && !(i === 2 && f.face)) m.map.dispose(); m.dispose(); }); Object.values(f.hm).forEach(m => m.dispose()); if (f.own) Object.values(f.own).forEach(q => q.dispose()); f.mesh.skeleton.dispose(); }

/* ---------- animace ---------- */
const V = (x, y, z) => new T.Vector3(x, y, z);
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
// dvoukloubová inverzní kinematika: najde loket/koleno tak, aby ruka/noha dosáhla na cíl
function ik(p0, to, l1, l2, pole) {
    const d = to.clone().sub(p0), dist = clamp(d.length(), 0.08, (l1 + l2) * 0.998); d.normalize(); const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    const side = pole.clone().addScaledVector(d, -pole.dot(d)).normalize(); return { mid: p0.clone().addScaledVector(d, a).addScaledVector(side, h), end: p0.clone().addScaledVector(d, dist), side };
}
// natočí kost tak, aby její osa -Y mířila z p do q a přední strana k front
function setBone(f, name, p, q, front) {
    const b = f.bones[BI[name]], y = p.clone().sub(q).normalize(), x = front.clone().addScaledVector(y, -front.dot(y)).normalize(), z = x.clone().cross(y);
    b.position.copy(p); b.quaternion.setFromRotationMatrix(R.m4.makeBasis(x, y, z));
    if (name === "haL") { const l = f.bones[BI.lap]; if (l) { l.position.copy(b.position); l.quaternion.copy(b.quaternion); } }      // prsty lapačky jdou s rukou (zavírá je jen brankář)
}
function putBone(f, name, p, q) { const b = f.bones[BI[name]]; b.position.copy(p); b.quaternion.copy(q); }
const quat = (yaw, pitch, roll) => new T.Quaternion().setFromEuler(new T.Euler(roll || 0, yaw, -pitch, "YZX"));   // pitch > 0 = předklon
// stopa chodidla: p = fáze kroku 0..1, vrací posun ve směru běhu, zdvih a sklopení špičky
function step(p, A, f, lift) {
    p -= Math.floor(p); if (p < f) return { s: A - 2 * A * p / f, y: 0, t: p / f > 0.7 ? (p / f - 0.7) * 1.6 : 0 };
    const q = (p - f) / (1 - f); return { s: -A * Math.cos(Math.PI * q), y: lift * Math.sin(Math.PI * q) * (1.35 - 0.7 * q), t: (1 - q) * 0.95 - 0.28 * smooth((q - 0.6) / 0.4) };
}
function legs(f, hipP, hipQ, feet, poleX, goalie) {
    ["R", "L"].forEach((n, i) => {
        const s = i ? -1 : 1, F = feet[i], p0 = V(0, -0.03, HP * s).applyQuaternion(hipQ).add(hipP), pole = goalie ? V(1, -0.9 * f.drop, -0.25 * s) : V(poleX, 0.25, 0.12 * s); if (F.pole) pole.lerp(F.pole, F.pw);
        const k = ik(p0, F.p, L_TH, L_SH, pole), front = goalie ? V(1, 0, 0) : k.side; setBone(f, "th" + n, p0, k.mid, k.side); setBone(f, "sh" + n, k.mid, k.end, front);
        putBone(f, "ft" + n, k.end, quat(F.yaw || 0, F.t || 0, F.roll !== undefined ? F.roll : goalie ? f.drop * 1.1 * s : 0));
    });
}
function torso(f, hipP, yaw, pitch, twist, roll, lookYaw, lookPitch) {
    const qh = quat(yaw, pitch * 0.45, roll), qs = quat(yaw + twist * 0.5, pitch * 0.8, roll), qc = quat(yaw + twist, pitch, roll * 0.6);
    const ps = V(0, 0.12, 0).applyQuaternion(qh).add(hipP), pc = V(0, 0.19, 0).applyQuaternion(qs).add(ps), ph = V(0, 0.26, 0).applyQuaternion(qc).add(pc);
    putBone(f, "hip", hipP, qh); putBone(f, "spn", ps, qs); putBone(f, "chs", pc, qc); putBone(f, "hed", ph, quat(lookYaw, lookPitch + pitch * 0.25, 0));
    return { qh, sh: s => V(0, 0.16, SH * s).applyQuaternion(qc).add(pc) };
}
// jak hluboko je bod v trupu (0 = venku), trup je ovál mezi boky a hrudníkem
function vTrupu(f, x, y, z) {
    const a = f.bones[BI.hip].position, c = f.bones[BI.chs].position, t = (y - a.y) / Math.max(0.1, c.y - a.y); if (t < -0.35 || t > 1.4) return 0; const q = f.bones[BI.chs].quaternion; let fx = 1 - 2 * (q.y * q.y + q.z * q.z), fz = 2 * (q.x * q.z - q.w * q.y); const n = Math.hypot(fx, fz) || 1; fx /= n; fz /= n;
    const dx = x - a.x - (c.x - a.x) * t, dz = z - a.z - (c.z - a.z) * t; return Math.max(0, 1 - Math.hypot((dx * fx + dz * fz) / 0.2, (dz * fx - dx * fz) / 0.25));
}
// paže s loktem mimo tělo: když by loket nebo předloktí šly skrz trup, loket se vytočí kolem spojnice rameno - ruka na nejbližší volnou stranu (plynule)
function loket(f, n, from, to, l1, l2, pole) {
    const k = ik(from, to, l1, l2, pole); if (f.kind === "g") return k; const P = f.lok || (f.lok = {}), d = k.end.clone().sub(from).normalize(), a = from.clone().addScaledVector(d, k.mid.clone().sub(from).dot(d)), u = k.mid.clone().sub(a), w = d.clone().cross(u), E = k.end;
    const zle = q => { const c = Math.cos(q), s = Math.sin(q), x = a.x + u.x * c + w.x * s, y = a.y + u.y * c + w.y * s, z = a.z + u.z * c + w.z * s; return vTrupu(f, x, y, z) + vTrupu(f, (x + E.x) / 2, (y + E.y) / 2, (z + E.z) / 2) + 0.5 * vTrupu(f, (from.x + 3 * x) / 4, (from.y + 3 * y) / 4, (from.z + 3 * z) / 4); };
    let b = 0, m = zle(0); if (m > 0.04) for (let i = 1; i <= 8; i++) for (const s of [1, -1]) { const q = s * i * 0.2, e = zle(q) + i * 0.03; if (e < m) { m = e; b = q; } }
    const q = P[n] = P[n] === undefined ? b : damp(P[n], b, 12, f.dt || 1); if (Math.abs(q) < 0.01) return k; k.side.multiplyScalar(Math.cos(q)).addScaledVector(d.clone().cross(ik(from, to, l1, l2, pole).side), Math.sin(q)).normalize(); k.mid.copy(a).addScaledVector(k.side, u.length()); return k;
}
function arm(f, n, from, to, pole, handQ) {
    if (f.kind !== "g") { to = to.clone(); bodyOut(f, to, 0.03, to); }
    const s = n === "R" ? 1 : -1, fist = handQ ? 0 : L_HD, k = loket(f, n, from, to, L_UA, L_FA + fist, pole || V(-0.6, -0.8, 0.7 * s)), fr = k.side.clone().negate();
    setBone(f, "ua" + n, from, k.mid, fr); setBone(f, "fa" + n, k.mid, k.end, fr); const w = k.end.clone().sub(k.mid).normalize().multiplyScalar(L_FA).add(k.mid);
    if (handQ) putBone(f, "ha" + n, w, handQ); else { setBone(f, "ha" + n, w, w.clone().add(w).sub(k.mid), fr); }
}
// hůl z B (pata čepele) k rukám; čepel se sklopí tak, aby ležela rovně na podlaze, a míří od hráče ve směru hole
function holdStick(f, butt, B, side) {
    const fr = B.clone().sub(butt).setY(0).normalize().addScaledVector(side, 0.35); setBone(f, "stk", butt, B, fr); const q = f.bones[BI.stk].quaternion, x = V(1, 0, 0).applyQuaternion(q), y = V(0, 1, 0).applyQuaternion(q);
    const a = B.y < 0.14 ? clamp(Math.atan2(x.y, y.y), 0.05, 1.1) : 0.55; f.lie = f.lie === undefined ? a : f.lie + (a - f.lie) * 0.4; putBone(f, "bld", B, q.clone().multiply(R.q4.setFromAxisAngle(R.vz, -f.lie)));
}
function damp3(a, b, k, dt) { const t = 1 - Math.exp(-k * dt); a.lerp(b, t); return a; }

/* ---------- kvedlání s míčkem ----------
   Hra drží míček na pevném místě před hráčem. Tady se jen pro oko posouvá z backhandu na forhand a zpět, čepel se ho pořád drží.
   Vypichování, střely a přihrávky se dál počítají z polohy ve hře. */
function dribble(A, dt) {
    const D = R.drb || (R.drb = { off: new T.Vector3(), to: new T.Vector3(), ph: 0, w: 0, o: null }), P = A.puck, o = P.owner, f = o && !o.goalie && R.figs.get(o); D.to.set(0, 0, 0);
    if (A.state === "replay") { const m = replayMeta(A); D.off.set(m && m.ox || 0, 0, m && m.oz || 0); D.ph = m ? m.ph || 0 : 0; D.w = m ? m.w || 0 : 0; D.o = m ? m.o : null; }
    else if (dt > 0) {
        const wd = o && A.wd && A.wd[o.ti], live = f && f.ang !== null && !o.trk, on = live && !(wd && wd.s === o) && !(o.swT > 0) && /^(play|so)$/.test(A.state); if (D.o !== o) { D.o = o; D.ph = f ? (f.lk.hand > 0 ? 0 : Math.PI) : 0; D.w = 0; D.k = 0; D.x = undefined; }
        D.w = damp(D.w, on ? 1 - Math.min(1, Math.abs(o.dk || 0) * 1.6) : 0, on ? 6 : 24, dt); D.k = damp(D.k || 0, live ? 1 : 0, live ? 8 : 60, dt); D.hk = o ? Math.max(Math.abs(o.dk || 0), (D.hk || 0) - dt * 1.5) : 0;
        if (f) {
            const v = Math.hypot(f.vx, f.vz), run = clamp(v / 6, 0, 1); let near = 999; A.T[1 - o.ti].sk.forEach(q => near = Math.min(near, Math.hypot(q.x - o.x, q.y - o.y)));
            D.ph += dt * Math.PI * 2 * (1.35 + 0.35 * run + (near < 75 ? 0.5 : 0)); const K = o.trk, B0 = R.ballPos;
            if (live) {      // místo míčku je dané od těla hráče, proto zůstane na čepeli i v zatáčce a při ručním kvedlání páčkou
                const h = f.lk.hand, dk = clamp(o.dk || 0, -1, 1), q1 = sprOf(o), sg = dk * (o.dkSg || 1), s = clamp(Math.sin(D.ph) * 1.25, -1, 1) * D.w, p = roundCorner(o.x, o.y, 12), w = toWorld(p.x, p.y);
                const x = (1.16 - 0.05 * s * s - 0.1 * dk * dk) * (1 - q1) + (1.5 + 0.05 * s) * q1, z = (h * 0.2 * (1 - Math.abs(dk)) + s * (0.21 - 0.06 * run) + sg * (sg * h > 0 ? 0.6 : 0.48)) * (1 - 0.75 * q1);
                D.x = D.x === undefined ? x : damp(D.x, x, 22, dt); D.z = D.z === undefined ? z : damp(D.z, z, 22, dt);
                let d = -Math.atan2(o.fy, o.fx) - f.ang; d = Math.atan2(Math.sin(d), Math.cos(d)); const a = f.ang + d * (1 - Math.exp(-13 * dt)), ca = Math.cos(a), sa = Math.sin(a); D.to.set(w.x + (D.x * ca + D.z * sa) * FIG - B0.x, 0, w.z + (D.z * ca - D.x * sa) * FIG - B0.z);
            } else D.x = D.z = undefined;
            if (K) {      // kličky: míček mezi nohy obránce (nebo vlastní), při otočce jde s hráčem dokola
                const u = clamp(K.t / K.d, 0, 1), h = f.lk.hand, at = (lx, lz, yaw) => { const c = Math.cos(f.ang + yaw), n = Math.sin(f.ang + yaw), px = f.g.position.x, pz = f.g.position.z; D.to.set(px + (lx * c + lz * n) * FIG - B0.x, 0, pz + (lz * c - lx * n) * FIG - B0.z); };
                if (K.k === "spin") at(1.0, 0.12 * h, spinYaw({ trk: { k: K.k, u, sd: K.sd } }));
                else if (K.k === "legs" && K.df) { const p0 = toWorld(K.x + K.fx * 13, K.y + K.fy * 13), p = 0.75 * Math.sin(Math.PI * u); D.to.set(p0.x + (B0.x - p0.x) * u + K.fx * p - B0.x, 0, p0.z + (B0.z - p0.z) * u + K.fy * p - B0.z); }
                else if (K.k === "legs") at(0.36 + 0.66 * Math.cos(Math.PI * 2 * u), 0.2 * h * (1 - 2 * u), 0);
                else D.to.set(0.45 * FIG * Math.cos(f.ang), 0, -0.45 * FIG * Math.sin(f.ang));
            }
        }
        D.off.lerp(D.to, 1 - Math.exp(-(o && o.trk ? 45 : 26 + 500 * (D.k || 0) * (D.k || 0)) * dt));
    }
    const b = R.ballPos; if (A.state === "replay" || !P.goalIn) { b.x = clamp(b.x + D.off.x, -HX + 0.14, HX - 0.14); b.z = clamp(b.z + D.off.z, -HZ + 0.14, HZ - 0.14); }
}
// běžecký krok: při došlapu je noha skoro natažená, ve švihu jde pata nahoru za zadek a koleno táhne dopředu
function stepRun(p, A, f, lift) {
    p -= Math.floor(p); if (p < f) { const u = p / f; return { s: A - 2 * A * u, y: 0, t: u > 0.62 ? (u - 0.62) * 2.1 : 0 }; }
    const q = (p - f) / (1 - f), e = q * q * (3 - 2 * q); return { s: -A * Math.cos(Math.PI * e) - A * 0.3 * Math.sin(Math.PI * Math.min(1, q * 1.7)), y: lift * Math.sin(Math.PI * Math.pow(q, 0.72)), t: 0.8 * (1 - q) - 0.3 * smooth((q - 0.7) / 0.3) };
}
// ruka svírá hůl: dlaň je na násadě a násada vede napříč pěstí, ne podél předloktí
// want = odkud má ruka k holi přijít: spodní zespodu dlaní vzhůru, horní shora přes hůl; palce obou rukou míří k čepeli
function armGrip(f, n, from, G, axis, pole, want, over) {
    // ruka pokračuje v ose předloktí a k násadě se přikloní jen tolik, kolik dovolí skutečné zápěstí
    const s = n === "R" ? 1 : -1, d = G.clone().sub(from).normalize(), q = V(0, 0, 0); let k;
    for (let i = 0; i < 4; i++) {
        k = ik(from, G.clone().addScaledVector(d, -L_HD), L_UA, L_FA, pole || V(-0.6, -0.8, 0.7 * s)); const e = k.end.clone().sub(k.mid).normalize(); q.copy(e).addScaledVector(axis, -e.dot(axis)); if (!want) { if (q.lengthSq() < 1e-4) q.set(0, -1, 0).addScaledVector(axis, axis.y); q.normalize(); } else q.multiplyScalar(0.6).add(want.clone().addScaledVector(axis, -want.dot(axis)).normalize()).normalize();
        const a = e.angleTo(q), b = Math.min(a, want ? 0.6 : 0.45); if (a < 0.01) d.copy(e); else d.copy(e).multiplyScalar(Math.sin(a - b) / Math.sin(a)).addScaledVector(q, Math.sin(b) / Math.sin(a)).normalize();
    }
    let sg = want ? 1 : s; if (over) { const e = s * (0.8 * (d.y * axis.z - d.z * axis.y) + 0.6 * (d.z * axis.x - d.x * axis.z)); if (!f.tsg) f.tsg = e < 0 ? -1 : 1; else if (e * f.tsg < -0.25) f.tsg = -f.tsg; sg = f.tsg; }      // horní ruka drží hůl shora: hřbet rukavice míří dopředu a nahoru
    const hb = f.bones[BI["ha" + n]], was = hb.quaternion.clone(), zly = !isFinite(was.x + was.y + was.z + was.w); setBone(f, "ha" + n, G, d.clone().multiplyScalar(L_HD).add(G), axis.clone().multiplyScalar(sg)); if (!zly) hb.quaternion.copy(was.slerp(hb.quaternion, 1 - Math.exp(-(want ? 12 : 26) * (f.dt || 1))));      // ruka se přetočí plynule, ne skokem
    d.set(0, -1, 0).applyQuaternion(hb.quaternion); k = loket(f, n, from, G.clone().addScaledVector(d, -L_HD), L_UA, L_FA, pole || V(-0.6, -0.8, 0.7 * s)); const fr = k.side.clone().negate(); setBone(f, "ua" + n, from, k.mid, fr); setBone(f, "fa" + n, k.mid, k.end, fr); hb.position.copy(k.end);      // paže podle skutečného natočení dlaně: ta je vždy přesně na holi
}
// kam by horní ruka nejradši: před břicho na stranu opačnou k čepeli; přesnou polohu pak dopočítá solveHold
function handTop(B, mid, h, ph, run) { return V(mid + 0.2 + 0.02 * Math.sin(ph * 6.283) * run, 1.0, (-0.25 + 0.16 * clamp(-B.z * h, 0, 0.55)) * h); }
/* ---------- držení hokejky oběma rukama ----------
   Horní ruka je na konci hole před břichem, spodní o GRIP metrů níž, oba lokty zůstávají ohnuté.
   Z čepele B a odhadu konce hole K se najde poloha, na kterou dosáhnou obě paže a při které hůl ani ruce nejdou skrz trup.
   mode: 0 = čepel drží u míčku, 1 = čepel se smí posunout po podlaze, 2 = švih (čepel se otáčí kolem rukou) */
const GRIP = 0.36, GTOP = 0.07, REACH_LO = 0.555, REACH_HI = 0.5;
function bodyOut(f, p, m, to) {      // vystrčí bod p z trupu (ovál zvětšený o m); posun přičte k bodu to
    const a = f.bones[BI.hip].position, c = f.bones[BI.chs].position, t = clamp((p.y - a.y) / Math.max(0.1, c.y - a.y), -0.4, 1.5), q = f.bones[BI.chs].quaternion;
    let fx = 1 - 2 * (q.y * q.y + q.z * q.z), fz = 2 * (q.x * q.z - q.w * q.y); const n = Math.hypot(fx, fz) || 1; fx /= n; fz /= n;
    const dx = p.x - a.x - (c.x - a.x) * t, dz = p.z - a.z - (c.z - a.z) * t, u = Math.max(0.03, dx * fx + dz * fz), v = dz * fx - dx * fz, e = Math.hypot(u / (0.17 + m), v / (0.235 + m)); if (e >= 1) return;
    const u1 = u / e, v1 = v / e; to.x += u1 * fx - v1 * fz - dx; to.z += u1 * fz + v1 * fx - dz;
}
function solveHold(f, B, K, sHi, sLo, mode) {
    const G = V(0, 0, 0), y0 = B.y, g = (GRIP + GTOP) / STICK;
    const onStick = () => {
        if (mode === 0) K.sub(B).setLength(STICK).add(B);
        else if (mode === 2) B.sub(K).setLength(STICK).add(K);
        else { B.y = y0; K.y = clamp(K.y, y0 - STICK * 0.93, y0 + STICK * 0.93); const dy = K.y - y0, r = Math.sqrt(STICK * STICK - dy * dy), x = B.x - K.x, z = B.z - K.z, l = Math.hypot(x, z) || 1; B.x = K.x + x / l * r; B.z = K.z + z / l * r; }
    };
    onStick();
    for (let i = 0; i < 16; i++) {
        if (mode !== 2 && K.y > 0.98) K.y += (0.98 - K.y) * 0.3;      // konec hole patří k pasu, ne k hrudníku
        bodyOut(f, K, 0.085, K); const d = K.distanceTo(sHi); if (d > REACH_HI) K.lerp(sHi, 1 - REACH_HI / d); else if (d < 0.3) K.sub(sHi).setLength(0.3).add(sHi); onStick();
        G.lerpVectors(K, B, g); bodyOut(f, G, 0.075, K); G.lerpVectors(K, B, g); const e = G.distanceTo(sLo);
        if (e > REACH_LO) { G.subVectors(sLo, G).multiplyScalar((e - REACH_LO) / e); G.y *= 0.45; K.addScaledVector(G, mode ? 0.9 : 1.35); if (mode === 2) B.addScaledVector(G, 1.5); }
        onStick();
    }
}
// když paže na hůl o kousek nedosáhne, předsune se rameno (nejvýš o 6 cm)
function shrug(s, G) { const d = s.distanceTo(G), x = clamp(d - REACH_LO - 0.02, 0, 0.06); return x > 0 ? s.clone().lerp(G, x / d) : s; }
/* ---------- střela podle videa (pohyb přenesený ze snímků skutečného hráče) ----------
   Klíčové pózy: K = horní ruka (konec hole), B = směr k čepeli, tw = natočení trupu od brány, pit = předklon, dy = boky dolů,
   poslední sloupec = kopnutí zadní nohy při nápřahu, po výstřelu zvednutá pata zadní nohy. Osa z se násobí stranou hole.
   Nápřah: hůl jde dozadu a nahoru až nad hlavu, ruce k zadnímu rameni, zadní noha se odlepí a zase dosedne.
   Výstřel: rychlý švih dolů, ruce před čepelí, potom dlouhé nízké protažení k bráně v hlubokém předklonu. */
const SHOT_W = [      // nápřah (video 1): w = jak moc je natažená; ruce se sjedou k sobě a zůstanou pod hlavou u zadního ramene
    [0, 0.22, 0.98, -0.12, 0.95, 0.04, 0.32, 0.3, 0, 0, 0],
    [0.3, 0.16, 0.97, 0.16, -0.4, 0.38, 1.0, 0.75, -0.02, 0.04, 0.6],
    [0.6, 0.14, 0.99, 0.2, -0.85, 0.95, 0.72, 1.05, -0.06, 0.07, 1],
    [0.85, 0.12, 1.02, 0.2, -0.9, 1.65, 0.42, 1.2, -0.08, 0.08, 0.35],
    [1, 0.11, 1.03, 0.19, -0.85, 1.85, 0.25, 1.25, -0.08, 0.07, 0]];      // horní ruka zůstává před hrudníkem, loket dolů: paže se nekříží
const SHOT_S = [      // nabitá střela (video 1): c = čas švihu, do 0,62 trvá výstřel ze hry, zbytek dobíhá jen v 3D; poslední sloupec = zvednutá pata
    [0.05, 0.1, 0.96, 0.22, -0.25, 0.3, 0.95, 0.75, 0.02, 0.06, 0],
    [0.1, 0.36, 0.84, 0.05, 1.0, 0.05, 0.22, 0.15, 0.15, 0.02, 0.2],
    [0.26, 0.6, 0.62, -0.15, 1.75, 0.1, -0.3, -0.45, 0.6, 0.05, 1],
    [0.62, 0.58, 0.65, -0.17, 1.72, 0.14, -0.33, -0.5, 0.62, 0.05, 1],
    [0.85, 0.3, 0.9, -0.12, 1.1, 0.06, 0.15, 0.1, 0.12, 0.02, 0.2],
    [1, 0.22, 0.98, -0.12, 0.95, 0.04, 0.32, 0.3, 0, 0, 0]];
const SHOT_Q = [      // rychlá střela zápěstím (video 2): čepel krátce za tělem, prudký švih, ruce i hůl natažené k bráně, zadní noha daleko vzadu
    [0, 0.0, 0.98, 0.15, -0.3, 0.06, 0.95, 0.6, 0.05, 0, 0],
    [0.06, 0.3, 0.95, 0.05, 0.9, 0.05, 0.4, 0.2, 0.15, -0.02, 0.3],
    [0.2, 0.62, 1.0, -0.05, 1.75, 0.72, -0.2, -0.4, 0.35, -0.05, 1],
    [0.62, 0.6, 1.02, -0.06, 1.75, 0.8, -0.2, -0.45, 0.35, -0.05, 1],
    [0.85, 0.3, 0.95, -0.12, 1.1, 0.1, 0.15, 0.1, 0.1, -0.01, 0.2],
    [1, 0.22, 0.98, -0.12, 0.95, 0.04, 0.32, 0.3, 0, 0, 0]];
function shotKey(T, u) {      // plynulá křivka přes klíčové pózy (Catmull-Rom), bez zastavení v každé póze
    let i = 0; while (i < T.length - 2 && u > T[i + 1][0]) i++;
    const a = T[Math.max(0, i - 1)], b = T[i], c = T[i + 1], d = T[Math.min(T.length - 1, i + 2)], s = clamp((u - b[0]) / (c[0] - b[0] || 1), 0, 1), s2 = s * s, s3 = s2 * s;
    return b.map((_, k) => k ? 0.5 * (2 * b[k] + (c[k] - a[k]) * s + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * s2 + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * s3) : u);
}
// tog = jak moc jsou ruce u sebe (nápřah), aby spodní ruka nevyjela nad hlavu a ruce se nezkřížily; lg = výpad zadní nohy
function shotClip(f, st, dt) {
    let c = -1;
    if (st.swT > 0) { const n = clamp((0.82 - st.swT / st.swD) / 0.82, 0, 1); if (f.shC === undefined || n * 0.62 < f.shC - 0.15) { const am = st.swA || 1; f.shW0 = Math.max(f.shW || 0, clamp(0.22 * am, 0.12, 0.6)); f.shQ = !(f.shW > 0.3 || am > 1.2); f.shK = clamp((am - 0.4) / 0.6, 0.35, 1); } c = f.shC = n * 0.62; }
    else if (st.wind > 0) f.shC = undefined;
    else if (f.shC !== undefined && f.shC < 1) c = f.shC = Math.min(1, f.shC + dt / 0.85);      // dojezd protažení po výstřelu
    if (c >= 0) {
        let r; if (f.shQ) { r = shotKey(SHOT_Q, c); const N = SHOT_Q[SHOT_Q.length - 1]; r = r.map((x, i) => i ? N[i] + (x - N[i]) * f.shK : x); }
        else { const z = shotKey(SHOT_W, f.shW0); z[0] = 0; z[10] = 0; r = shotKey([z, ...SHOT_S], c); }
        const t0 = f.shQ ? 0 : smooth(f.shW0 / 0.5), e = clamp(r[10], 0, 1);
        return { r, a: 1 - smooth((c - 0.85) / 0.15), kick: 0, heel: f.shQ ? 0 : e, lg: f.shQ ? e * f.shK * f.shK : 0, tog: t0 * (1 - smooth(c / 0.1)), fast: c < 0.12 ? 46 : 26 };
    }
    f.shC = undefined; if (st.wind > 0) { const w = f.shW = st.wind, r = shotKey(SHOT_W, w); return { r, a: 1, kick: clamp(r[10], 0, 1), heel: 0, lg: 0, tog: smooth(w / 0.5), fast: 20 }; }
    f.shW = 0; return null;
}// střela: horní ruka zůstává před hrudníkem a hůl se kolem ní otáčí (při nápřahu dozadu, po výstřelu dopředu a nahoru). Upraví i polohu čepele B.
function swingHand(B, mid, h, phi) {
    const w = clamp(phi, -1, 1.4), K = V(mid + 0.2 - 0.04 * Math.abs(w), 0.93 + 0.1 * Math.max(0, w), (-0.2 + 0.1 * w) * h), x = B.x - K.x, z = B.z - K.z, l = Math.hypot(x, z) || 1, dy = K.y - B.y, r = Math.sqrt(Math.max(0.2, STICK * STICK - dy * dy));
    B.x = K.x + x / l * r; B.z = K.z + z / l * r; return K;
}
// každý hráč má podle jména svůj běh: délka kroku, zvedání nohou, houpání, práce ramen, kolébání a předklon
function gaitOf(o, f) { if (f.kind !== "p" || !o.p) return { s: 1, l: 1, b: 1, t: 1, r: 0, p: 0 }; const h = hash("beh " + o.p.n), q = n => ((h >>> n) % 11) / 10; return { s: 0.86 + 0.24 * q(0), l: 0.75 + 0.55 * q(4), b: 0.6 + 1.1 * q(8), t: 0.5 + 1.3 * q(12), r: 0.015 + 0.05 * q(16), p: -0.07 + 0.15 * q(20) }; }
function animate(f, o, A, st, dt) {
    // rychlost z pohybu na obrazovce: funguje stejně v zápase, při oslavě i v záznamu
    f.dt = f.B ? dt : 1; const g = f.g, P = A.puck, sc = g.scale.x, an = f.ang + (f.yaw || 0), ca = Math.cos(an), sa = Math.sin(an), loc = (x, y, z) => { const dx = x - g.position.x, dz = z - g.position.z; return V((dx * ca - dz * sa) / sc, y / sc, (dx * sa + dz * ca) / sc); };
    const lv = loc(g.position.x + f.vx, 0, g.position.z + f.vz), v = Math.hypot(lv.x, lv.z), run = clamp(v / 6, 0, 1), dir = f.dir || (f.dir = V(1, 0, 0)), go = f.go = f.B && f.go !== undefined ? damp(f.go, smooth(v / 0.9), 9, dt) : smooth(v / 0.9); if (v > 0.05) { const e = V(lv.x / v, 0, lv.z / v); if (f.B) damp3(dir, e, 14, dt); else dir.copy(e); }      // zastavení a otočka jdou plynule, jinak cukne celý trup i s rukama
    const bw = f.bw = damp(f.bw || 0, f.kind === "p" ? clamp(-dir.x * 1.6 - 0.3, 0, 1) * smooth(go) : 0, 8, dt);      // běh pozadu (backpedal): kratší rychlé krůčky, níž v kolenou, mírný předklon
    const stride = (1.5 + 2.0 * run) * (1 - 0.38 * bw), amp = (0.15 + 0.19 * run) * (1 - 0.3 * bw), stance = clamp(2 * amp / stride, 0.2, 0.62); const gt = f.gt || (f.gt = gaitOf(o, f)); f.ph = (f.ph + v * dt / (stride * gt.s)) % 1; f.t += dt;
    const cel = f.cel = damp(f.cel, st.cel ? 1 : 0, 9, dt), wk = A.state === "walk", wq = wk && (o.wb || o.wl), ball = wq ? loc((wq.x - ARC.CX) * S, wq.z || 0, (wq.y - ARC.CY) * S) : loc(R.ballPos.x, R.ballPos.y, R.ballPos.z), br = Math.sin(f.t * 2.1), bob = Math.cos(f.ph * Math.PI * 4);
    const ly = clamp(Math.atan2(-ball.z, ball.x), -1.15, 1.15); f.look = f.kind === "g" ? damp(f.look, clamp(Math.atan2(-ball.z, Math.max(ball.x, -0.6)), -1.3, 1.3), 11, dt) : damp(f.look, ball.x > -1.5 || Math.abs(ball.z) > 1 ? ly : 0, 5, dt); /* brankář hlavou vždy sleduje míček (i za sebou a v brance), tělo zůstává čelem do hřiště */ f.gaze = ly - f.look; animateHead(f, A, dt);
    if (f.kind === "g") return goalie(f, o, A, st, dt, ball, dir, go, br);

    const h = f.kind === "r" ? 1 : f.lk.hand, act = f.kind === "r" ? null : poseOf(f, o, A, h, dt), aw = act ? act.w : 0, one = act && !act.two, mx = (v, k) => act && act[k] !== undefined ? v + (act[k] - v) * aw : v, hop = Math.abs(Math.sin(A.time * 8 + f.t * 0.01)) * 0.1 * Math.max(cel > 0.3 ? cel : 0, act && act.hop ? act.hop * aw : 0), nat = f.nat = f.nat === undefined ? (o.nat ? 1 : 0) : damp(f.nat, o.nat && !act ? 1 : 0, 9, dt), ready = f.kind === "r" ? 0.25 : (1 - cel) * (one ? 1 - 0.85 * aw : 1) * (o.nat ? 0 : 1),      // nat = chůze vzpřímeně s volnými rukama (vyhlášení)
        own = P.owner === o || !!(wk && o.wb && o.wb.own === o) || (A.state === "replay" && R.drb && R.drb.o === o);
    const SC = f.kind === "p" ? shotClip(f, st, dt) : null, scK = SC ? SC.a * (1 - 0.5 * go) : 0;      // střela podle videa
    // pokrok v otočení trupu a předklonu
    f.spL = st.spr > 0.5 ? 0.35 : Math.max(0, (f.spL || 0) - dt);      // krátké přerušení sprintu nepřehazuje ruce
    const sw = f.spr = damp(f.spr || 0, f.kind === "r" || act || st.swT > 0 || st.wind > 0 || st.trk || st.fall > 0.05 || cel > 0.05 ? 0 : f.spL > 0 && P.owner !== o ? 1 : st.spr || 0, 9, dt);      // sprint: hokejka v jedné ruce před tělem
    f.low = damp(f.low || 0, f.kind !== "r" && (act ? act.low : /^(play|so|faceoff|replay|stop|pause)$/.test(A.state)) && !o.nat && !(st.fall > 0.05) ? ready : 0, 6, dt);
    const acc = clamp((lv.x - (f.pv || 0)) / Math.max(dt, 0.008) * 0.012, -0.12, 0.16); f.pv = lv.x;
    f.pit = damp(f.pit, o.nat && !act ? 0.03 + 0.06 * run : mx(0.12 + 0.24 * ready + 0.27 * f.low * (1 - 0.3 * go * run) + (0.16 * run + 0.14 * run * go * ready) * (dir.x < 0 ? -0.3 * dir.x : dir.x) + acc + gt.p * run * go + 0.16 * bw + 0.2 * sw + (st.hit ? 0.35 : 0) - (st.stun ? 0.22 : 0) - 0.16 * cel - (st.fool ? 0.2 : 0), "pit") + (SC ? SC.r[8] * scK : 0), SC ? 16 : 12, dt);
    const hipP = V(-0.1 * f.pit - 0.02, 0.945 - (0.11 * ready + 0.1 * f.low) * (1 - 0.45 * go) - 0.02 * run - 0.05 * bw + bob * (0.01 + 0.024 * run) * gt.b * go * (1 - 0.5 * bw) + hop + br * 0.004 - (st.fool ? 0.07 : 0), Math.sin(f.ph * 6.283) * 0.018 * go);
    if (act && act.hip) hipP.lerp(act.hip, aw); if (act && act.lift) hipP.y += act.lift * aw; if (SC) hipP.y += SC.r[9] * scK;

    // nohy: stoj v postoji nebo běžecký krok ve směru pohybu
    const wide = 0.115 + (0.065 * ready + 0.045 * f.low) * (1 - run) + (st.fool ? 0.1 : 0), feet = [1, -1].map((s, i) => {
        const q = stepRun(f.ph + i * 0.5, amp * gt.s, stance, (0.08 + 0.25 * run) * gt.l), air = hop;
        const run3 = V(dir.x * q.s - 0.03, 0.09 + q.y, wide * s * (1 - 0.45 * run) + dir.z * q.s), idle = V(i ? 0.1 * ready : -0.07 * ready, 0.09, wide * s);
        const p = idle.lerp(run3, go); p.y += air; return { p, t: q.t * go * (dir.x >= -0.2 ? 1 : 0.3), yaw: -s * 0.16 * (1 - go) };
    });
    if (act && act.foot) feet.forEach((q, i) => { q.p.lerp(V(act.foot[0], act.foot[1], act.foot[2] * (i ? -1 : 1)), aw); q.t += (act.foot[3] - q.t) * aw; });

    if (SC) { const k = (1 - go) * SC.a, fb = feet[h > 0 ? 0 : 1], ff = feet[h > 0 ? 1 : 0]; fb.p.x -= (0.14 + 0.22 * SC.kick + 0.42 * SC.lg) * k; ff.p.x += (0.12 + 0.1 * SC.lg) * k; fb.p.z += (0.03 + 0.05 * SC.lg) * h * k; fb.p.y += 0.2 * SC.kick * k; fb.t += (0.7 * SC.kick + 0.55 * SC.heel + 0.95 * SC.lg) * k; }      // bokem k bráně, zadní noha kopne a při protažení zvedne patu
    if (act && act.feet) feet.forEach((q, i) => { const a = act.feet[i]; q.p.lerp(V(a[0], a[1], a[2]), aw); q.t += (a[3] - q.t) * aw; q.yaw += (a[4] - q.yaw) * aw; if (a[5]) { q.pole = a[5]; q.pw = aw; } });

    // švih: míček odlétá hned na začátku, proto animace začíná úderem a pokračuje protažením
    let phi = 0, fast = 16, tw = 0; if (SC) { phi = 1; fast = SC.fast; tw = -h * SC.r[7] * 0.6 * SC.a; }
    f.twist = damp(f.twist, tw + (st.swT > 0 || st.wind > 0 ? 0 : ((0.3 * ready + 0.24 * (f.low || 0)) * (1 - sw) - 0.3 * sw) * h * (1 - cel)) + Math.sin(f.ph * 6.283) * 0.16 * gt.t * run * go * (1 - 0.6 * bw), SC ? (st.swT > 0 ? 40 : 18) : 14, dt);
    const roll = clamp(-lv.z * 0.02, -0.12, 0.12) + -0.08 * h * f.low * (phi ? 0.4 : 1) + Math.sin(f.ph * 6.283) * gt.r * run * go, J = torso(f, hipP, Math.sin(f.ph * 6.283) * -0.1 * run * go - (SC ? h * SC.r[7] * 0.4 * SC.a : 0), f.pit, act && act.tw !== undefined ? f.twist + (act.tw - f.twist) * aw : f.twist, roll + (act && act.roll || 0) * aw, f.look * (1 - 0.6 * cel) * (one && act.nod ? 1 - 0.7 * aw : 1), 0.08 + 0.1 * ready - 0.3 * f.low - 0.35 * cel - 0.2 * run * go + (act && act.nod || 0) * aw + (wk && o.nod || 0));
    legs(f, hipP, J.qh, feet, 1, false);
    if (f.kind === "r") { refArms(f, o, J, run, go, dt); return; } if (f.kind === "s") { suitArms(f, act, aw, J, run, go, o); return; }

    // hokejka: B = pata čepele, K = konec násady. S míčkem sleduje čepel míček, jinak leží na podlaze před hráčem.
    let B = V(1.02, 0.035, 0.3 * h), toe = V(0.35, 0, 0.94 * h);
    const mid = (J.sh(-h).x + J.sh(h).x) / 2, hold = own && !phi && !st.trk && sw < 0.5; let K0 = null; f.stuck = damp(f.stuck || 0, hold ? 1 : 0, hold ? 9 : 40, dt);
    if (own && !phi) {      // čepel se opírá o míček ze strany, ze které ho tlačí; při změně směru ho jen nízko překlopí
        const u = V(0.86, 0, 0.5 * clamp(ball.z * 1.6 + 0.35 * h, -0.8, 0.8)).normalize(), vz = (ball.z - (f.bz === undefined ? ball.z : f.bz)) / dt; f.bz = ball.z; if (Math.abs(vz) > 0.25) f.sdT = Math.sign(vz); f.sd = f.sd === undefined ? -h : f.sd; f.sd += clamp((f.sdT || -h) - f.sd, -15 * dt, 15 * dt);
        const R0 = BR / FIG + 0.008, at = () => V(clamp(ball.x - u.x * 0.15 + u.z * R0 * f.sd, 0.4, 1.4), 0.035 + 0.05 * (1 - Math.min(1, f.sd * f.sd)), clamp(ball.z - u.z * 0.15 - u.x * R0 * f.sd, -0.75, 0.8)); toe = u.clone(); B = at();
        for (let i = 0; i < 2; i++) { K0 = handTop(B, mid, h, f.ph, run * go); u.set(B.x - K0.x, 0, B.z - K0.z).normalize().addScaledVector(toe, 0.35).normalize(); B = at(); } if (st.trk) K0 = null; fast = 18 + 600 * Math.pow(f.stuck, 3); }
    else if (SC) { B.lerp(V(SC.r[4], SC.r[5], SC.r[6] * h), SC.a); toe = V(0.35, 0.1 + 0.35 * clamp(B.y, 0, 1), 0.94 * h); }
    else if (go > 0.1) B.add(V((0.1 + 0.03 * bob) * run * go, (0.035 + 0.03 * bob) * run, Math.sin(f.ph * 6.283) * 0.07 * run + 0.05 * h * run * go));
    const sh0 = J.sh(-h); let K = SC ? handTop(B, mid, h, f.ph, run * go).lerp(V(SC.r[1], SC.r[2], SC.r[3] * h), SC.a) : K0 || handTop(B, mid, h, f.ph, run * go); if (!own) { f.bz = undefined; f.sd = undefined; }
    
    if (!own && !phi && P.passTo === o && !P.owner && Math.hypot(ball.x, ball.z) < 3.4 && ball.x > 0) { B = V(0.98, 0.035, clamp(ball.z * 0.9, -0.55, 0.55)); toe = V(0.5, 0, 0.86 * h); fast = 22; K = handTop(B, mid, h, f.ph, run * go); }      // čepel jde naproti přihrávce
    const oh = sw > 0.01 ? V(sh0.x + 0.36, sh0.y - 0.36 + 0.02 * bob, sh0.z * 0.75) : null;      // ruka, která při sprintu drží hůl sama
    if (oh) { const E = own ? V(ball.x - 0.13, 0.04, ball.z - 0.06 * h) : V(1.6, 0.13 + 0.03 * bob, 0.16 * h), dx = E.x - oh.x, dz = E.z - oh.z, l = Math.hypot(dx, dz) || 1, G = STICK - 0.06; oh.y = clamp(E.y + Math.sqrt(Math.max(0.1, G * G - l * l)), sh0.y - 0.5, sh0.y - 0.2); const r = Math.sqrt(Math.max(0.1, G * G - (oh.y - E.y) * (oh.y - E.y))); if (own && l < r) { oh.x = E.x - dx / l * r; oh.z = E.z - dz / l * r; } else { E.x = oh.x + dx / l * r; E.z = oh.z + dz / l * r; } B.lerp(E, sw);      // dlaň je vždy na horním konci hole
    K.lerp(oh, sw); fast = Math.max(fast, 45); }
    if (cel > 0.01) { const pu = Math.sin(A.time * 13 + f.ti * 2 + f.t * 0.1) * 0.06, hand = V(0.12, 1.86 + pu, 0.34 * h), ax = V(0.12, 0.94, 0.32 * h).normalize(), c2 = smooth(cel); B.lerp(hand.clone().addScaledVector(ax, 0.85), c2); K.lerp(hand.clone().addScaledVector(ax, -0.45), c2); }
    if (one) { const d = act.ax.normalize(), e = act.end || 0.45; B.lerp(act.hand.clone().addScaledVector(d, STICK - e), aw); K.lerp(act.hand.clone().addScaledVector(d, -e), aw); fast = Math.max(fast, 30); } else if (act && act.bar) { const d = V(0.05, act.dg || 0, -h).normalize(); B.lerp(act.bar.clone().addScaledVector(d, -0.72), aw); K.lerp(act.bar.clone().addScaledVector(d, 0.58), aw); toe.lerp(V(1, 0, 0), aw); } else if (act) { if (!act.low) K.y -= 0.12 * aw; if (act.bl) B.addScaledVector(act.bl, aw); }
    if (st.fall > 0.05) { B.lerp(V(0.5, 1.1, 0.75 * h), st.fall); K.lerp(V(0.2, 1.3, 0.3 * h), st.fall); }
    if (f.Kh && !isFinite(f.Kh.x + f.Kh.y + f.Kh.z)) f.Kh = null; if (!isFinite(f.grip)) f.grip = undefined; if (!isFinite(f.lie)) f.lie = undefined;
    if (!f.B || !isFinite(f.B.x + f.B.y + f.B.z + f.K.x + f.K.y + f.K.z)) { f.B = B.clone(); f.K = K.clone(); } damp3(f.B, B, fast, dt); damp3(f.K, K, fast, dt);
    const hi = h > 0 ? "L" : "R", lo = h > 0 ? "R" : "L", shL = J.sh(h), two = (1 - sw) * (1 - smooth(cel)) * (1 - clamp(st.fall || 0, 0, 1)) * (one || (act && act.bar) ? 1 - aw : 1);      // two = jak moc drží hůl oběma rukama
    const Bs = f.B.clone(), Ks = f.K.clone(); if (two > 0.01) { const b = Bs.clone(), k = Ks.clone(); const md = phi ? 2 : own ? 0 : 1; solveHold(f, b, k, sh0, shL, md); if (!f.Kh || two < 0.05) f.Kh = k.clone(); damp3(f.Kh, k, md === 2 ? 34 : 13, dt); bodyOut(f, f.Kh, 0.085, f.Kh); if (md === 2) { k.copy(f.Kh); b.sub(k).setLength(STICK).add(k); } else k.copy(f.Kh).sub(b).setLength(STICK).add(b); Bs.lerp(b, two); Ks.lerp(k, two); }
    const ax = Ks.sub(Bs).normalize(), butt = Bs.clone().addScaledVector(ax, STICK); holdStick(f, butt, Bs, toe);
    const gMax = (GRIP + GTOP) / STICK; let t = gMax; while (t > 0.24 && butt.clone().addScaledVector(ax, -t * STICK).distanceTo(shL) > REACH_LO + 0.06) t -= 0.005;
    f.grip = damp(f.grip === undefined ? t : f.grip, one && act.end && aw > 0.3 ? act.end / STICK : cel > 0.3 || (one && aw > 0.3) ? 0.35 : SC ? t + ((GTOP + 0.24) / STICK - t) * SC.tog : t, SC && SC.tog > 0.05 ? 30 : 20, dt); const low = butt.clone().addScaledVector(ax, -f.grip * STICK), top = butt.clone().addScaledVector(ax, -GTOP);
    if (act && act.bar) { low.lerp(butt.clone().addScaledVector(ax, -0.58 - act.gap), aw); top.lerp(butt.clone().addScaledVector(ax, -0.58 + act.gap), aw); }
    if (cel > 0.01) top.lerp(V(0.14, 1.84 + Math.sin(A.time * 15 + f.t * 0.1) * 0.12, -0.36 * h), smooth(cel)); if (st.fall > 0.05) top.lerp(V(0.35, 1.2, -0.6 * h), st.fall);
    if (one) top.lerp(act.at ? f.bones[BI.hed].position.clone().add(act.at) : act.free || V(0.1 + 0.26 * Math.sin(f.ph * 6.283) * go, 0.98, -0.3 * h), aw);
    if (oh) top.lerp(oh, sw);
    if (nat > 0.02) { const q = Math.sin(f.ph * 6.283) * go, ru = s => J.sh(s).add(V(0.07 + s * q * 0.2, -0.5 + 0.05 * Math.abs(q), 0.05 * s)); low.lerp(ru(h), nat); top.lerp(ru(-h), nat); }
    bodyOut(f, low, 0.04, low); bodyOut(f, top, 0.04, top);      // ani při přechodu mezi pohyby nejde ruka skrz tělo
    const sxa = ax.clone().negate(); if (nat > 0.02) arm(f, lo, shL, low); else if (sw > 0.02) { const c = -h * Math.cos(f.ph * 6.283) * go; low.lerp(V(shL.x + 0.05 + 0.3 * c, shL.y - 0.34 + 0.12 * c * c, shL.z + (0.075 - 0.04 * c) * h), sw); arm(f, lo, shL, low, V(-0.85, -0.5, 0.3 * h)); } else armGrip(f, lo, act && act.bar ? shL : shrug(shL, low), low, sxa, undefined, act && act.bar ? null : V(0.3, 0.15, -0.9 * h)); if (cel > 0.01 || st.fall > 0.05 || nat > 0.02 || (one && aw > 0.01)) arm(f, hi, sh0, top, act && act.at ? V(0.35, -0.7, -0.9 * h) : undefined); else if (act && act.bar) armGrip(f, hi, sh0, top, sxa, V(-0.25, -0.5, -0.85 * h)); else armGrip(f, hi, sh0, top, sxa, V(-0.6, -0.35, -0.75 * h), V(0.08, -0.92, 0.12 * h), true);
}
// oblek (galavečer): volné ruce podél těla, póza je posune (potlesk, držení ceny, mávání)
function suitArms(f, act, aw, J, run, go, o) {
    const ra = s => J.sh(s).lerp(J.sh(-s), 0.085), q = Math.sin(f.ph * 6.283) * go, t = s => ra(s).add(V(0.05 + s * q * 0.2, -0.53 + 0.05 * Math.abs(q), 0.035 * s)), r = t(1), l = t(-1);
    if (act && act.hand) r.lerp(act.hand, aw); if (act && act.at) l.lerp(f.bones[BI.hed].position.clone().add(act.at), aw); else if (act && act.free) l.lerp(act.free, aw);
    if (o && o.mic) r.copy(o.mic); if (o && o.mil) l.copy(o.mil); arm(f, "R", ra(1), r); arm(f, "L", ra(-1), l);      // mic/mil = cíl pravé/levé ruky (mikrofon, kamera, mávání)
}
function refArms(f, o, J, run, go, dt) {
    const sg = o.sig && o.sigT < 2.4 ? o.sig : null, sw = Math.sin(f.ph * 6.283) * go; f.sig = damp(f.sig, sg ? 1 : 0, 10, dt);
    const rest = s => J.sh(s).add(V(0.2 * run + 0.06 + s * sw * 0.26, -0.44 + 0.16 * run, 0.05 * s)), up = sg || f.lastSig; if (sg) f.lastSig = sg;
    const r = rest(1); if (f.sig > 0.01) r.lerp(up === "goal" ? J.sh(1).add(V(0.55, 0.04, 0.02)) : J.sh(1).add(V(0.06, 0.57, 0.1)), f.sig);
    const l = rest(-1); if (up === "pen" && f.sig > 0.01) l.lerp(J.sh(-1).add(V(0.12, -0.36, -0.1)), f.sig); if (o.mic) r.copy(o.mic); arm(f, "R", J.sh(1), r, V(-0.6, -0.6, 0.6)); arm(f, "L", J.sh(-1), l);      // mic = ruka s mikrofonem při rozhovoru
}
/* ---------- brankář ----------
   Hra řídí jen polohu brankáře a to, jestli chytil. Tady se k tomu dopočítá pohyb: motýlek, skluz do strany, krytí tyčky a vyrážení míčku.
   Vše se odvozuje z polohy míčku, proto stejně funguje i v záznamu. */
// osobní styl podle jména: šířka postoje, výška lapačky, hloubka podřepu, chuť kopat do míčku
function goalieStyle(p) { const h = hash("styl " + ((p && p.n) || "x")); return { w: 0.86 + (h % 7) * 0.05, gl: ((h >>> 4) % 6) * 0.05 - 0.1, cr: 0.86 + ((h >>> 8) % 5) * 0.07, bl: ((h >>> 12) % 5) * 0.045 - 0.07, kick: ((h >>> 16) % 3) / 2 }; }
function goalie(f, o, A, st, dt, ball, dir, go, br) {
    const P = A.puck, d = A.T[o.ti].dir, gx = A.T[o.ti].gx, toward = -P.vx * d, rel = (P.x - gx) * d, far = Math.abs(rel), hold = P.owner === o, live = /^(play|so|replay)$/.test(A.state), dy = P.y - ARC.CY;
    if (f.gsP !== o.p) { f.gsP = o.p; f.gs = goalieStyle(o.p); } const Y = f.gs;
    // střela letí na branku: kam a jak vysoko (z pohledu brankáře, +z je strana vyrážečky)
    const shot = !P.owner && live && toward > 260 && rel > 0 && far / toward < 0.34 && Math.abs(P.y + P.vy * far / toward - ARC.CY) < ARC.GH + 26;
    if (shot) {
        const t = Math.max(0, (Math.abs(P.x - o.x) - 6) / toward), hi = P.hi && P.hi === P.shotT && P.vx * P.hiD > 0 ? P.hz * GOALH : 0;
        f.hold = 0.55; f.zt = clamp(((P.y + P.vy * t) * S - ARC.CY * S - f.g.position.z) * d / FIG, -1.05, 1.05); f.yt = clamp(Math.max(hi, t < 0.06 ? ball.y * 0.95 : 0.2), 0.14, 1.2);
    }
    f.hold = Math.max(0, (f.hold || 0) - dt); const react = f.hold > 0.05, zt = react ? f.zt || 0 : 0, yt = react ? f.yt || 0.3 : 0.3, hiS = react && yt > 0.66;
    // vyražení: míček letěl na branku a těsně u brankáře náhle změnil směr
    const was = f.tw || 0; f.tw = P.owner ? 0 : toward; f.pnT = (f.pnT === undefined ? 9 : f.pnT) + dt;
    if (live && was > 240 && f.tw < 60 && f.pnT > 0.35 && Math.abs(ball.x) < 1.5 && Math.abs(ball.z) < 1.5 && !P.goalIn) {
        const z = ball.z, y = ball.y, s = z < 0 ? -1 : 1, caught = hold || (A.state === "replay" && Math.hypot(P.vx, P.vy) < 45);
        f.pnT = 0; f.pn = { k: caught ? "catch" : y > 0.42 || hiS ? (s < 0 ? "glove" : "block") : Math.abs(z) > 0.3 || Y.kick > 0.7 ? "kick" : (hash(o.p.n + Math.round(P.x)) % 3 ? "block" : "pads"), s, y: clamp(y, 0.2, 1.25), z: clamp(z, -0.95, 0.95) };
    }
    const pn = f.pn && f.pnT < 0.62 ? f.pn : null, pe = pn ? (f.pnT < 0.09 ? smooth(f.pnT / 0.09) : 1 - smooth((f.pnT - 0.2) / 0.42)) : 0, pk = k => pn && pn.k === k ? pe : 0;

    const ga = f.force || (actOf(o, A) || {}).k; f.show = damp(f.show || 0, ga === "show" ? 1 : 0, 9, dt); f.sad = damp(f.sad || 0, ga === "sad" ? 1 : 0, 7, dt); f.calm = damp(f.calm || 0, ga === "stand" ? 1 : 0, 6, dt); const cup = f.cup = damp(f.cup || 0, ga === "lift" || ga === "clap" || ga === "cheer" ? 1 : 0, 8, dt), cel = f.cel;
    const near = clamp((320 - Math.hypot(P.x - o.x, P.y - o.y)) / 220, 0, 1);
    // krytí tyčky: míček za brankou nebo skoro na brankové čáře; f.post je -1..1 podle strany a při objetí branky přejede na druhou tyč
    const at = Math.hypot(P.x - gx, dy), hug = live && !hold && !shot && at < 230 && (rel < 60 ? Math.abs(dy) > ARC.GH + 5 && rel < 14 + (Math.abs(dy) - ARC.GH) * 0.62 : false), behind = live && !hold && rel < -4 && at < 230 && Math.abs(dy) <= ARC.GH + 5;
    if (hug) f.ps = Math.sign(dy) * d; f.post = damp(f.post || 0, hug ? f.ps : behind ? (f.ps || 1) * 0.9 : 0, shot ? 16 : 7.5, dt); const H = smooth(Math.abs(f.post) * 1.08), hs = f.post < 0 ? -1 : 1;

    const thr = live && !hold && P.owner && P.owner.ti !== o.ti && rel > 0 && rel < 140 && Math.abs(dy) < ARC.GH + 40 && cel < 0.3 && cup < 0.3 ? 0.9 : 0;      // rozklek: útočník s míčkem těsně před brankou
    const down = Math.max(thr, ga === "down" ? 1 : (f.hold > 0 || (hold && o.hold > 1.2)) && cel < 0.3 && cup < 0.3 && ga !== "show" ? (hiS && Math.abs(zt) > 0.35 ? 0.62 : 1) : 0); f.drop = damp(f.drop, down, f.hold > 0 ? 17 : 7, dt);
    const D = f.drop * (1 - 0.75 * H), lz = (f.vz || 0) * d; f.rc = damp(f.rc || 0, down < 0.5 && f.drop > 0.1 && f.drop < 0.92 ? 1 : 0, 16, dt); const rc = f.rc * smooth(D * 1.8), rs = ball.z < 0 ? -1 : 1; /* vstávání z motýlka (video): nejdřív se postaví jedna noha na straně míčku */ f.lz = damp(f.lz || 0, lz, 14, dt);
    // skluz: při střele k tyči, nebo když brankář na kolenou rychle přejíždí; odraz v postoji, když ho hra rychle posouvá
    const want = react && Math.abs(zt) > 0.24 ? clamp(zt / 0.62, -1, 1) : D > 0.4 ? clamp(f.lz / 4, -1, 1) * 0.8 : 0; f.sl = damp(f.sl || 0, want * (1 - H), Math.abs(want) > 0.05 ? 15 : 6, dt); const sl = f.sl * smooth(f.drop * 1.3), as = Math.abs(sl), ls = sl < 0 ? -1 : 1, push = clamp(f.lz / 3.4, -1, 1) * (1 - D) * (1 - H) * (1 - cel) * clamp(near * 2, 0, 1), ap = Math.abs(push), pd = push < 0 ? -1 : 1;
    if (as > 0.55 && Math.abs(f.lz) > 0.8 && (f.dust = (f.dust || 0) + dt * 40) > 1) { f.dust = 0; fxAdd(1, f.g.position.x + d * 0.1, 0.06, f.g.position.z - ls * d * 0.5, (Math.random() - 0.5) * 0.4, 0.3, -ls * d * 0.9, 0.1, "#dbe6f5", 0.4, { grow: 0.5, a: 0.2, dr: 2 }); }

    const crouch = (0.5 + 0.5 * near) * Y.cr * (1 - cel) * (1 - 0.85 * Math.max(f.show, f.calm, cup)), hipP = V(-0.08 * crouch, 0.94 - 0.29 * crouch + br * 0.005, 0); /* postoj podle videa: hluboko v kolenou, záda v předklonu */ hipP.y += (0.47 - hipP.y) * D; hipP.y += 0.07 * rc; hipP.z += 0.08 * rs * rc; hipP.y += cel * Math.abs(Math.sin(A.time * 7)) * 0.06;
    hipP.y += (0.6 - hipP.y) * H; hipP.z += 0.1 * hs * H + 0.2 * sl + 0.07 * push; hipP.y -= 0.05 * as + 0.04 * ap; hipP.y += 0.05 * Math.max(pk("glove"), pk("block")) * D;
    f.pit = damp(f.pit, (0.16 + 0.44 * crouch - 0.16 * D - 0.1 * cel + 0.22 * f.sad) * (1 - 0.55 * H) + 0.05 * H - 0.1 * cup, 10, dt);
    const feet = [1, -1].map((s, i) => {
        const q = step(f.ph * 2 + i * 0.5, 0.1, 0.5, 0.06), p = V(0.04, 0.09 + q.y * go, (0.2 + 0.21 * crouch) * Y.w * s + q.s * dir.z * go), F = { p, yaw: -0.26 * s * (1 - D) }, kn = crouch * (1 - D) * (1 - go);
        if (kn > 0.02) { F.pole = V(1, 0.1, -0.5 * s); F.pw = kn; }      // nohy široko, kolena k sobě (obrácené V)
        if (ap > 0.05 && s !== pd) { p.z += 0.2 * s * ap; p.x -= 0.1 * ap; F.yaw -= 0.35 * s * ap; }      // odraz zadní nohou
        p.lerp(V(-0.12, 0.1, 0.62 * Y.w * s), D); F.roll = f.drop * 1.1 * s;
        if (rc > 0.02 && s === rs) { p.lerp(V(0.2, 0.09, 0.44 * s), rc); F.roll *= 1 - rc; F.yaw = -0.3 * s * rc; F.pole = V(1, 0.25, 0.1 * s); F.pw = rc; }      // noha nahoře, druhé koleno ještě na zemi
        if (as > 0.02) { const lead = s === ls; p.lerp(lead ? V(0.02, 0.1, (0.72 + 0.22 * as) * s) : V(-0.16, 0.1, 0.78 * s), as); if (!lead) { F.pole = V(1, 0.2, -0.9 * s); F.pw = as; F.roll *= 1 - 0.5 * as; } }      // přední beton po zemi, zadní noha tlačí
        const kk = pk("kick") * (pn && pn.s === s ? 1 : 0); if (kk > 0.01) { p.lerp(V(0.16, 0.15, 0.96 * s), kk); F.yaw -= 0.55 * s * kk; }
        if (H > 0.01) { p.lerp(s === hs ? V(-0.1, 0.1, 0.62 * s) : V(0.12, 0.09, 0.38 * s), H); if (s === hs) { F.pole = V(0.75, -1, -0.5 * s); F.pw = H; F.roll = 1.1 * s * H; } else F.yaw = -0.35 * s * H; }      // beton u tyče leží, druhá noha stojí a tlačí
        return F;
    });
    const lean = 0.2 * sl + 0.13 * hs * H + 0.12 * push + 0.16 * (pk("block") - pk("glove")), J = torso(f, hipP, 0.24 * hs * H, f.pit, 0.16 * (pk("glove") - pk("block")), lean, f.look, 0.12 + 0.1 * D + 0.45 * f.sad - 0.1 * f.show - 0.2 * cup + (f.gnod = damp(f.gnod || 0, clamp(0.5 - Math.hypot(ball.x, ball.z) * 0.12 - ball.y * 0.4, 0, 0.42), 9, dt))); legs(f, hipP, J.qh, feet, 1, true);

    // lapačka jde za míčkem, když letí na její stranu
    const c = V(0.42 + 0.04 * crouch, (0.66 + Y.gl - 0.05 * crouch) * (1 - D) + (0.56 + Y.gl * 0.6) * D, -0.5 - 0.1 * D); /* lapačka otevřená u stehna, v motýlkovi široko do strany */ const lowC = react && yt < 0.36 && Math.abs(zt) < 0.3; /* nízká střela doprostřed: chytá betony, ruce zůstanou široko jako na videu */ if (react && zt < 0.08 && !lowC) c.set(0.44, clamp(yt - 0.1, 0.18, 1.12), clamp(zt + 0.02, -0.92, -0.1));
    else if (f.hold > 0 && ball.z < 0.1 && ball.x < 4 && ball.x > 0) c.set(0.42, clamp(ball.y - 0.12, 0.2, 1.0), clamp(ball.z + 0.06, -0.8, -0.1));
    if (H > 0.01) c.lerp(hs < 0 ? V(0.16, 0.86, -0.5) : V(0.46, 0.46, -0.12), H); if (hold) c.set(clamp(ball.x, 0.25, 0.6), 0.3 + 0.32 * (1 - D), clamp(ball.z, -0.3, 0.1)); f.tuck = damp(f.tuck || 0, hold && cel < 0.3 && cup < 0.3 && f.show < 0.3 ? 1 : 0, 6, dt); if (f.tuck > 0.01) c.lerp(V(0.27, 1.0 - 0.36 * D, -0.06), smooth(f.tuck));      // chycený míček: lapačka k hrudi
    if (f.show > 0.01) c.lerp(V(0.34, 1.5, -0.5), smooth(f.show)); f.inGlove = hold && (f.show > 0.45 || f.tuck > 0.55);
    if (pk("glove") > 0.01) c.lerp(V(0.62, pn.y + 0.1 + 0.16 * f.pnT, Math.min(-0.12, pn.z) - 0.5 * f.pnT), smooth(pe * 1.2));      // vyražení lapačkou: ruka vystřelí proti míčku a švihne ven
    if (cel > 0.01) c.lerp(V(0.12, 1.75 + Math.sin(A.time * 12) * 0.08, -0.45), smooth(cel)); if (cup > 0.01) c.lerp(ga === "clap" ? V(0.4, 1.2, -0.1 - 0.1 * Math.abs(Math.sin(A.time * 8 + f.t * 0.02))) : V(0.14, 1.72, -0.2), cup); damp3(f.reach, c, pn || f.hold > 0 ? 26 : 10, dt);
    // vyrážečka a hokejka
    let r = V(0.4 + 0.04 * crouch, (0.64 + Y.bl - 0.05 * crouch) * (1 - D) + (0.54 + Y.bl * 0.5) * D, 0.44 + 0.08 * D), B = V(0.68, 0.045, 0.02); /* vyrážečka u stehna, čepel na zemi před mezerou mezi betony */ if (react && zt > 0.08 && !lowC) r.set(0.42, clamp(yt - 0.02, 0.5, 1.1), clamp(zt, 0.28, 0.85)); else if (f.hold > 0 && ball.z > 0.1 && ball.x < 4 && ball.x > 0) r.z = clamp(ball.z, 0.3, 0.72);
    if (as > 0.05) B.z += 0.22 * sl; if (H > 0.01) { r.lerp(hs > 0 ? V(0.2, 0.84, 0.5) : V(0.42, 0.66, 0.3), H); B.lerp(V(0.5, 0.045, 0.16 * hs), H); }
    const bk = pk("block"); if (bk > 0.01) { r.lerp(V(0.64, Math.max(0.42, pn.y), Math.max(0.16, pn.z) + 0.6 * f.pnT), smooth(bk * 1.2)); B.lerp(V(0.78, 0.2 + 0.3 * pn.y, -0.15), bk); }
    if (f.tuck > 0.01) r.lerp(V(0.36, 0.98 - 0.36 * D, 0.06), smooth(f.tuck) * 0.8);      // vyrážečka přikryje lapačku s míčkem
    if (cel > 0.01) { r.lerp(V(0.12, 1.72, 0.46), smooth(cel)); B.lerp(V(0.3, 2.3, 0.75), smooth(cel)); } if (cup > 0.01) { r.lerp(ga === "clap" ? V(0.4, 1.16, 0.12 + 0.1 * Math.abs(Math.sin(A.time * 8 + f.t * 0.02))) : V(0.16, 1.7, 0.3), cup); B.lerp(V(0.22, 0.5, 0.75), cup); }
    if (!f.B) { f.B = B.clone(); f.K = r.clone(); } damp3(f.B, B, bk > 0.1 ? 22 : 14, dt); damp3(f.K, r, pn || react ? 24 : 16, dt); f.bkq = damp(f.bkq || 0, bk, 20, dt); f.glq = damp(f.glq || 0, pk("glove"), 20, dt);
    const grip = f.K.clone().add(V(0.02, -0.06, 0)), ax = grip.clone().sub(f.B).normalize(), butt = f.B.clone().addScaledVector(ax, STICK); holdStick(f, butt, f.B, V(0.12, 0, -1)); f.bones[BI.stk].scale.setScalar(1);
    arm(f, "R", J.sh(1), f.K, V(-0.5, -0.7, 0.8), quat(-0.5 * f.bkq, -0.1 - 0.35 * f.bkq, 0.3 * f.bkq)); arm(f, "L", J.sh(-1), f.reach, V(-0.5, -0.7, -0.8), quat(0.12 + 0.4 * f.glq, -0.08 + (f.palm = damp(f.palm || 0, hold ? D : 0, 10, dt)) * 1.35, 2.55 + 0.5 * f.palm - 0.5 * f.glq));
    f.gc = damp(f.gc || 0, hold || (pn && pn.k === "catch") ? 1 : 0.3 * pk("glove"), hold || pn ? 24 : 8, dt); trapClose(f, f.gc);      // chycený míček: lapačka se zaklapne
    f.hug = H; f.hugS = hs;
}
// při krytí tyčky stojí postava opřená o tyč; je to jen obraz, hra dál počítá s původní polohou
function goalieShift(f, o, A, w) {
    const H = f.hug || 0; if (H < 0.01) return w; const d = A.T[o.ti].dir, s = f.hugS * d; return { x: w.x + ((A.T[o.ti].gx - ARC.CX) * S + d * 0.2 - w.x) * H, y: w.y, z: w.z + (s * (GOALW - 0.36) - w.z) * H };
}

/* ---------- výstroj brankáře ----------
   14 kreseb betonů ve 4 barevných provedeních. Každý brankář v soutěži dostane podle jména jiné; barvy jsou vždy z jeho dresu. */
const PADN = 14, PADW = 4;
function padSlot(p) {
    const n = (p && p.n) || "x", key = db.seasonYear + "|" + Object.keys(db.teams).length; R.padM = R.padM || { key: "", m: {} }; const M = R.padM;
    if (M.key !== key || M.m[n] === undefined) {      // dva brankáři se stejným vzorem: druhý (podle abecedy) dostane další volný
        const old = M.key === key ? Object.keys(M.m) : []; M.key = key; M.m = {}; const all = new Set([n, ...old]); Object.values(db.teams).forEach(t => (t.roster || []).forEach(q => { if (q && q.p === "G") all.add(q.n); })); const used = new Set(), N = PADN * PADW;
        [...all].sort().forEach(a => { let s = hash("betony " + a) % N; if (used.size < N) while (used.has(s)) s = (s + 17) % N; used.add(s); M.m[a] = s; });
    }
    return M.m[n];
}
// tvar betonů: 0 hladké, 1 s polštáři na kolenou, 2 s vnější hranou
function padGeo(p) { return (hash("tvar " + ((p && p.n) || "")) >>> 3) % 3; }
// barvy výstroje: a = hlavní týmová, b = druhá týmová, w = podklad
function padLook(kit, p) {
    const slot = padSlot(p), k = slot % PADN, way = Math.floor(slot / PADN), W = "#f3f6fa", far = (x, y) => Math.abs(kitLum(x) - kitLum(y)) > 0.16 || x.slice(1).match(/../g).reduce((s, h, i) => s + Math.abs(parseInt(h, 16) - parseInt(y.slice(1 + i * 2, 3 + i * 2), 16)), 0) > 120;
    const list = [teamCol(kit), kit.trim, kit.yoke, kit.pants, kit.sleeve, kit.body, kit.socks].filter(c => /^#[0-9a-f]{6}$/i.test(c || "") && kitLum(c) < 0.9), a0 = list[0] || "#1d4ed8", b0 = list.find(c => far(c, a0)) || arcShade(a0, kitLum(a0) > 0.4 ? -0.45 : 0.4);
    const [w, a, b] = way === 1 ? [a0, W, far(b0, a0) ? b0 : W] : way === 2 ? [W, b0, a0] : way === 3 && kitLum(b0) < 0.5 ? [b0, kitLum(a0) - kitLum(b0) > 0.12 ? a0 : W, W] : [W, a0, b0];
    return { k, way, w, a, b, a0, b0, wood: ["#f3f6fa", "#14181f", a0, "#b98a52", "#f3f6fa"][(hash("hul " + ((p && p.n) || "")) >>> 5) % 5], tape: hash((p && p.n) || "") % 2 ? "#14171c" : "#eef2f7" };
}
// kresba betonu: u -1 vnější hrana .. 1 vnitřní hrana přední strany, v 0 nahoře .. 1 dole. Kreslí se i přes boky.
function padArt(c, x, y, w, h, L) {
    c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); const X = u => x + w * (0.25 + u * 0.125), Y = v => y + h * v;
    const poly = (col, l) => { c.fillStyle = col; c.beginPath(); l.forEach(q => c.lineTo(X(q[0]), Y(q[1]))); c.fill(); }, bar = (col, v0, v1) => { c.fillStyle = col; c.fillRect(x, Y(v0), w, h * (v1 - v0)); }, arcL = (col, u, v, r0, r1) => { c.fillStyle = col; c.beginPath(); c.ellipse(X(u), Y(v), r1 * w * 0.125, r1 * h * 0.25, 0, 0, 7); c.ellipse(X(u), Y(v), r0 * w * 0.125, r0 * h * 0.25, 0, 0, 7); c.fill("evenodd"); };
    c.fillStyle = L.w; c.fillRect(x, y, w, h); const { a, b } = L, white = L.k === 0;
    if (white) { if (L.way === 1 || L.way === 3) { bar(L.a0, 0.02, 0.05); bar(L.a0, 0.95, 0.985); } else if (L.way === 2) poly(L.a0, [[-1.15, 0], [-0.86, 0], [-0.86, 1], [-1.15, 1]]); }      // skoro celé bílé, jen s týmovou linkou
    else if (L.k === 1) { bar(a, 0.1, 0.26); bar(b, 0.28, 0.325); bar(b, 0.72, 0.765); bar(a, 0.785, 0.93); }
    else if (L.k === 2) [[0.02, a, 0.13], [0.21, b, 0.06], [0.42, a, 0.13], [0.61, b, 0.06], [0.82, a, 0.13]].forEach(([v, col, t]) => poly(col, [[-3, v - 0.3], [3, v + 0.3], [3, v + 0.3 + t], [-3, v - 0.3 + t]]));
    else if (L.k === 3) { bar(a, 0, 1); poly(b, [[-0.72, 0.12], [0.72, 0.12], [0.72, 0.9], [-0.72, 0.9]]); poly(L.w, [[-0.56, 0.15], [0.56, 0.15], [0.56, 0.87], [-0.56, 0.87]]); }
    else if (L.k === 4) [0.06, 0.27, 0.48, 0.69, 0.9].forEach((v, i) => poly(i % 2 ? b : a, [[-3, v - 0.2], [0, v + 0.07], [3, v - 0.2], [3, v - 0.1], [0, v + 0.17], [-3, v - 0.1]]));
    else if (L.k === 5) { const z = (o, col) => poly(col, [[-0.1 - o, 0.02], [1 + o, 0.02], [0.28 + o, 0.36 - o * 0.1], [1 + o, 0.36 - o * 0.1], [-0.55, 0.98 + o * 0.1], [-0.2 - o, 0.54 + o * 0.1], [-0.95 - o, 0.54 + o * 0.1]]); bar(a, 0, 0.09); bar(a, 0.93, 1); z(0.16, b); z(0, a); }
    else if (L.k === 6) { poly(a, [[-3, 0], [0.5, 0], [-0.15, 0.2], [0.4, 0.36], [-0.3, 0.55], [0.25, 0.74], [-0.4, 1], [-3, 1]]); c.strokeStyle = b; c.lineWidth = w * 0.02; c.beginPath(); [[0.62, 0], [-0.03, 0.2], [0.52, 0.36], [-0.18, 0.55], [0.37, 0.74], [-0.28, 1]].forEach(q => c.lineTo(X(q[0]), Y(q[1]))); c.stroke(); }
    else if (L.k === 7) { [[-1.6, -0.62], [0.62, 1.6]].forEach(q => poly(a, [[q[0], 0], [q[1], 0], [q[1], 1], [q[0], 1]])); [[-0.5, -0.4], [0.4, 0.5]].forEach(q => poly(b, [[q[0], 0], [q[1], 0], [q[1], 1], [q[0], 1]])); bar(b, 0.36, 0.385); bar(b, 0.5, 0.525); }
    else if (L.k === 8) { poly(a, [[-1.6, 0], [1.6, 0], [1.6, 0.12], [0, 0.42], [-1.6, 0.12]]); poly(b, [[-1, 0.2], [0, 0.46], [1, 0.2], [1, 0.27], [0, 0.55], [-1, 0.27]]); poly(a, [[-1.6, 1], [1.6, 1], [1.6, 0.88], [0, 0.62], [-1.6, 0.88]]); poly(b, [[-1, 0.83], [0, 0.6], [1, 0.83], [1, 0.79], [0, 0.56], [-1, 0.79]]); }
    else if (L.k === 9) { const n = 11, m = 5; for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) if ((i + j) % 2 === 0) poly(j > 2 ? b : a, [[-1.9 + j * 0.36, i / n], [-1.54 + j * 0.36, i / n], [-1.54 + j * 0.36, (i + 1) / n], [-1.9 + j * 0.36, (i + 1) / n]]); poly(a, [[0.75, 0], [1.5, 0], [1.5, 1], [0.75, 1]]); }
    else if (L.k === 10) { arcL(a, 2.1, 0.12, 1.5, 2.6); arcL(b, 2.1, 0.12, 1.1, 1.35); arcL(a, -2.1, 0.88, 1.5, 2.6); arcL(b, -2.1, 0.88, 1.1, 1.35); }
    else if (L.k === 11) { [-0.62, -0.02, 0.58].forEach((u, i) => { const v = 0.1 + i * 0.05; poly(b, [[u + 0.1, v - 0.02], [u + 0.42, v + 0.04], [u + 0.1, v + 0.74], [u - 0.38, v + 0.84]]); poly(a, [[u + 0.06, v], [u + 0.34, v + 0.05], [u + 0.02, v + 0.72], [u - 0.34, v + 0.8]]); }); bar(a, 0, 0.05); bar(a, 0.96, 1); }
    else if (L.k === 12) { for (let i = 0; i < 12; i++) { const q = i / 12 * 6.283, r = 5; poly(i % 2 ? a : L.w, [[0, 0.46], [Math.sin(q) * r, 0.46 - Math.cos(q) * r * 0.5], [Math.sin(q + 0.5236) * r, 0.46 - Math.cos(q + 0.5236) * r * 0.5]]); } arcL(b, 0, 0.46, 0, 0.62); arcL(L.w, 0, 0.46, 0, 0.4); arcL(a, 0, 0.46, 0, 0.24); }
    else { poly(a, [[-3, 0.3], [3, 0.12], [3, 0.36], [-3, 0.56]]); poly(b, [[-3, 0.6], [3, 0.4], [3, 0.45], [-3, 0.66]]); poly(a, [[-3, 0.84], [3, 0.7], [3, 1], [-3, 1]]); poly(b, [[-3, 0.26], [3, 0.08], [3, 0.04], [-3, 0.2]]); }
    // prošívání a plastický tvar
    c.strokeStyle = "rgba(20,30,48,.28)"; c.lineWidth = Math.max(1, w / 256); [-0.8, 0.8].forEach(u => { c.beginPath(); c.moveTo(X(u), y); c.lineTo(X(u), y + h); c.stroke(); }); (h > w * 0.35 ? [0.2, 0.34, 0.42, 0.5, 0.66, 0.84] : [0.25, 0.5, 0.75]).forEach(v => { c.beginPath(); c.moveTo(X(-0.8), Y(v)); c.lineTo(X(0.8), Y(v)); c.stroke(); });
    [-1, 1].forEach(u => { const g = c.createLinearGradient(X(u * 0.72), 0, X(u * 1.25), 0); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(8,14,28,.26)"); c.fillStyle = g; c.fillRect(Math.min(X(u * 0.72), X(u * 1.25)), y, w * 0.067, h); }); c.restore();
}

/* =====================================================================
   ETAPA 5: pózy, střídačky, vlajky, nástup, titulky
   ===================================================================== */
// Každá póza říká, kam dát ruce, boky a chodidla. hand = ruka s hokejkou, ax = směr od ruky k čepeli, free = volná ruka, at = volná ruka podle hlavy.
const teamCol = k => k.body !== "#ffffff" ? k.body : [k.trim, k.yoke, k.pants].find(c => c && kitLum(c) < 0.85 && kitLum(c) > 0.02) || "#93c5fd";      // výrazná barva týmu, i když má bílý dres
const ACTS = {
    run1: (t, h) => ({ hand: V(0.1, 1.82, 0.34 * h), ax: V(0.1, 0.95, 0.28 * h), free: null }),
    cheer: (t, h) => { const p = 0.07 * Math.sin(t * 11); return { hop: 1, hand: V(0.12, 1.86 + p, 0.34 * h), ax: V(0.12, 0.94, 0.32 * h), free: V(0.14, 1.84 - p, -0.36 * h), pit: -0.04 }; },
    knees: (t, h) => { const p = 0.13 * Math.max(0, Math.sin(t * 10)); return { hip: V(-0.02, 0.53, 0), foot: [-0.37, 0.09, 0.15, 1.35], pit: -0.2, nod: -0.25, hand: V(0.16, 1.42 - p * 0.4, 0.44 * h), ax: V(0.05, 0.8, 0.6 * h), free: V(0.22, 1.36 - p, -0.36 * h) }; },
    glass: (t, h) => { const l = 0.36 * Math.pow(Math.abs(Math.sin(Math.PI * Math.min(t, 1.5) / 0.75)), 0.7); return { lift: l, foot: [-0.14 - l * 0.3, 0.09 + l * 1.3, 0.12, 0.2 + l * 2], pit: -0.06, nod: -0.2, hand: V(0.28, 1.86 + l, 0.32 * h), ax: V(0, 0.95, 0.2 * h), free: V(0.33, 1.9 + l + 0.05 * Math.sin(t * 14), -0.3 * h) }; },
    plane: (t, h) => ({ roll: 0.2 * Math.sin(t * 2.6), pit: 0.3, nod: -0.15, hand: V(0.0, 1.38 + 0.1 * Math.sin(t * 2.6), 0.74 * h), ax: V(-0.25, 0.1, 0.95 * h), free: V(0.0, 1.38 - 0.1 * Math.sin(t * 2.6), -0.74 * h) }),
    ear: (t, h) => ({ pit: 0.1, look: 0, nod: -0.06, hand: V(0.22, 1.0, 0.42 * h), ax: V(0.42, -0.85, 0.22 * h), at: V(0.03, 0.15, -0.2 * h) }),
    hug: (t, h) => ({ hop: 0.7, pit: 0.22, nod: 0.05, hand: V(0.42, 1.42, 0.4 * h), ax: V(0.1, 0.95, 0.25 * h), free: V(0.44, 1.4, -0.36 * h) }),
    head: (t, h) => ({ pit: 0.3, nod: 0.38, hand: V(0.2, 0.98, 0.34 * h), ax: V(0.42, -0.88, 0.15 * h), at: V(0.16, 0.24, -0.07 * h) }),
    salute: (t, h) => ({ pit: -0.02, nod: -0.12, hand: V(0.16, 1.88 + 0.05 * Math.sin(t * 7), 0.3 * h), ax: V(0.1, 0.97, 0.18 * h), free: V(0.08, 0.86, -0.28 * h) }),
    opre: (t, h) => { const x = 0.7, z = 0.04 * h, y = 1.05, l = STICK - 0.06; return { pit: 0.02, end: 0.06, hand: V(0.2, y, 0.36 * h), ax: V(x, 0, z).setLength(Math.sqrt(l * l - (y - 0.035) * (y - 0.035))).setY(0.035 - y), free: V(0.06, 0.86, -0.27 * h) }; },
    stand: (t, h) => ({ pit: 0.02, hand: V(0.22, 1.02, 0.34 * h), ax: V(0.3, -0.93, 0.1 * h), free: V(0.06, 0.86, -0.27 * h) }),
    sad: () => ({ two: 1, pit: 0.5, nod: 0.42 }),
    lift: (t, h) => { const p = 0.03 * Math.sin(t * 7); return { hop: 0.35, pit: -0.08, nod: -0.25, hand: V(0.16, 1.95 + p, 0.17 * h), ax: V(0.1, -1, 0), free: V(0.16, 1.95 + p, -0.17 * h) }; },
    hold: (t, h) => ({ pit: 0.0, nod: 0.02, hand: V(0.36, 1.12, 0.16 * h), ax: V(0.1, -1, 0), free: V(0.36, 1.12, -0.16 * h) }),
    foto: (t, h) => ({ pit: 0.0, nod: -0.04, hand: V(0.3, 1.02, 0.3 * h), ax: V(0.1, -1, 0), free: V(0.3, 1.02, -0.3 * h) }),      // drží pohár za ucha u pasu, aby byl vidět obličej
    medaile: (t, h) => ({ pit: 0.24, nod: -0.2, hand: V(0.34, 1.2, 0.04 * h), ax: V(0.1, -1, 0), free: V(0.34, 1.17, -0.06 * h) }),      // předklon do foťáku, medaili ukazuje před hrudí
    objim: (t, h) => ({ pit: 0.16, nod: -0.16, hand: V(-0.02, 1.4, 0.5 * h), ax: V(0.1, -1, 0), free: V(-0.02, 1.4, -0.5 * h) }),      // uprostřed, rukama objímá oba spoluhráče kolem ramen
    clap: (t, h) => { const p = 0.05 + 0.08 * Math.abs(Math.sin(t * 9)); return { pit: 0.04, hand: V(0.34, 1.26, p * h), ax: V(0.1, -1, 0), free: V(0.34, 1.26, -p * h) }; },
    arms: (t, h) => ({ pit: 0.0, hand: V(0.03, 1.4, 0.52 * h), ax: V(0.1, -1, 0), free: V(0.03, 1.4, -0.52 * h) }),
    kneel: (t, h) => ({ hip: V(-0.02, 0.53, 0), foot: [-0.37, 0.09, 0.14, 1.35], pit: 0.02, hand: V(0.3, 0.62, 0.15 * h), ax: V(0.1, -1, 0), free: V(0.3, 0.62, -0.15 * h) }),
    sit: (t, h) => ({ hip: V(-0.08, 0.5, 0), foot: [0.36, 0.09, 0.13, 0], pit: 0.28, hand: V(0.4, 0.98, 0.1 * h), ax: V(0.1, -0.99, 0.12 * h), free: V(0.34, 0.66, -0.16 * h) })
};
// rozstřelba: feet = [x, y, z, špička, vytočení, směr kolena] pro pravou a levou nohu, bar = hůl držená vodorovně oběma rukama
ACTS.lean = t => ({ two: 1, tw: 0, pit: 0.92 + 0.02 * Math.sin(t * 1.7), nod: -0.2, hip: V(-0.27, 0.8, 0.012 * Math.sin(t * 0.8)), feet: [[0, 0.09, 0.29, 0, -0.28], [0, 0.09, -0.29, 0, 0.28]], bar: V(0.21, 0.63, 0), gap: 0.26 });
const groin = s => t => { const w = Math.sin(t * 1.5), a = [0.06, 0.12, 0.9 * s, -1.2, -1.35 * s, V(0.3, 1, 0)], b = [-0.1, 0.09, -0.2 * s, 1.35, 0, V(1, -0.2, -0.5 * s)]; return { two: 1, tw: 0.1 * s, pit: 0.9 + 0.07 * w, nod: -0.15, hip: V(-0.08, 0.28 - 0.015 * w, -0.03 * s), feet: s > 0 ? [a, b] : [b, a], bar: V(0.43, 0.045, -0.05 * s), gap: 0.2 }; };
ACTS.groinR = groin(1); ACTS.groinL = groin(-1);
// výběr hráčů v nabídce: pět různých postojů, každý se lehce pohupuje a jednou za čas něco udělá (puls = plynulý náběh a návrat jednou za per sekund)
const puls = (t, per, od, d) => { const u = ((t % per + per) % per - od) / d; return u > 0 && u < 1 ? smooth(Math.min(u, 1 - u) * 4) : 0; }, kolib = (t, y) => V(-0.03, y, 0.028 * Math.sin(t * 0.55));
ACTS.post0 = (t, h) => { const a = ACTS.opre(t, h), k = 0.07 * puls(t, 9, 5, 1.6) * Math.abs(Math.sin(t * 7)); a.hand.y += k; a.hip = kolib(t, 0.93); a.roll = 0.02 * Math.sin(t * 0.55); return a; };      // opřený o hůl vedle sebe, občas s ní poklepe
ACTS.post1 = (t, h) => { const y = 1.13, l = STICK - 0.06, k = puls(t, 12, 6, 2.4); return { pit: 0.04, end: 0.06, hip: kolib(t, 0.93), hand: V(0.32, y, 0.05 * h), ax: V(1, 0, 0.12 * h).setLength(Math.sqrt(l * l - (y - 0.035) * (y - 0.035))).setY(0.035 - y), free: V(0.33, 1.13, -0.07 * h).lerp(V(0.2, 1.66 + 0.015 * Math.sin(t * 9), -0.13 * h), k), nod: 0.12 * k }; };      // obě ruce na konci hole před sebou, občas si srovná helmu
ACTS.post2 = (t, h) => { const k = puls(t, 11, 4, 2.6); return { pit: -0.01, end: 0.3, hip: kolib(t, 0.93), roll: 0.02 * Math.sin(t * 0.55), hand: V(0.27, 1.16 + 0.015 * Math.sin(t * 1.3), 0.25 * h), ax: V(-0.29, 0.42, 0.01 * h), free: V(0.09, 0.96, -0.29 * h).lerp(V(0.2, 1.62, (-0.46 + 0.07 * Math.sin(t * 8)) * h), k) }; };      // hůl na rameni, občas zamává
ACTS.post3 = (t, h) => { const k = puls(t, 10, 5, 3); return { two: 1, pit: 0.05, tw: 0.3 * k * Math.sin(t * 2.4), hip: kolib(t, 0.92), bar: V(0.36, 0.92 + 0.16 * k, 0.02 * h), dg: 0.62 - 0.3 * k, gap: 0.24 }; };      // hůl šikmo před tělem, občas ji zvedne a protáhne se
ACTS.post4 = (t, h) => { const k = puls(t, 8, 3, 3); return { two: 1, low: 1, roll: 0.03 * Math.sin(t * 0.55), bl: V(0, 0.03 * k * Math.abs(Math.cos(t * 6)), 0.22 * k * Math.sin(t * 6)) }; };      // v postoji s čepelí na zemi, občas zakvedlá
const ACT_ANY = /^(goal|stop|walk|end|cup|tv)$/;
function actOf(o, A) { const a = o.act; if (!a) return null; if (a.k !== "sit" && !a.on && !ACT_ANY.test(A.state) && !(A.state === "play" && a.k === "head" && A.time - a.t0 < 1.1 && Math.hypot(o.vx, o.vy) < 110)) return null; return a; }
// plynulý přechod do pózy a zpět; vrací pózu s vahou w
function poseOf(f, o, A, h, dt) {
    const a = actOf(o, A); if (a && f.ak !== a.k) { if (f.aw > 0.35) f.aw = 0.35; f.ak = a.k; f.at0 = a.t0; } if (a) f.at0 = a.t0; f.aw = damp(f.aw || 0, a ? 1 : 0, a ? 11 : 8, dt);
    if (!f.ak || f.aw < 0.01 || !ACTS[f.ak]) return null; const p = ACTS[f.ak](A.time - f.at0, h); p.w = smooth(f.aw); return p;
}
function spinYaw(st) { const k = st.trk; return k && k.k === "spin" ? Math.PI * 2 * smooth(k.u) * k.sd * -1 : 0; }

/* ---------- střídačky, trenér a trestná lavice ---------- */
const BZ = -(HZ + 0.92), BY = 0.3, BX = ti => (ti ? 1 : -1);
function buildBench() {
    const g = R.benchG = new T.Group(), box = new T.BoxGeometry(1, 1, 1), M = (c, r) => new T.MeshStandardMaterial({ color: c, roughness: r || 0.7 }), add = (m, x, y, z, a, b, c) => { const q = new T.Mesh(box, m); q.position.set(x, y, z); q.scale.set(a, b, c); g.add(q); return q; };
    const floor = M("#3a4456", 0.9), wood = M("#c79a63"), red = M("#b4232c"), steel = M("#aeb8c6", 0.4); R.benchM = [M("#1d4ed8"), M("#1d4ed8")];
    [0, 1].forEach(ti => { const s = BX(ti), c = s * 5.85;
        add(floor, c, BY / 2, BZ + 0.02, 5.5, BY, 1.26); add(wood, c, BY + 0.47, BZ - 0.16, 5.1, 0.06, 0.36); add(R.benchM[ti], c, BY + 0.62, BZ - 0.44, 5.3, 0.62, 0.05); [-2.3, 0, 2.3].forEach(x => add(steel, c + x, BY + 0.22, BZ - 0.16, 0.06, 0.44, 0.3));
        [-2.72, 2.72].forEach(x => add(steel, c + x, 1.0, BZ, 0.05, 1.5, 1.2));
        add(floor, s * 1.3, BY / 2, BZ + 0.02, 2.2, BY, 1.26); add(red, s * 1.3, BY + 0.47, BZ - 0.16, 1.9, 0.06, 0.36); add(red, s * 1.3, BY + 0.62, BZ - 0.44, 2.0, 0.62, 0.05); [0.22, 2.38].forEach(x => add(steel, s * x, 1.0, BZ, 0.05, 1.5, 1.2)); });
    R.scene.add(g); R.bench = [];
}
// kšiltovka trenéra
function coachCap(col) {
    const g = new T.Group(), m = new T.MeshStandardMaterial({ color: col, roughness: 0.75, side: T.DoubleSide }), d = new T.Mesh(new T.SphereGeometry(0.121, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), m), b = new T.Mesh(new T.CylinderGeometry(0.09, 0.09, 0.008, 20, 1, false, 0, Math.PI), m);
    d.scale.set(1.06, 0.92, 0.88); b.position.set(0.075, 0.008, 0); b.rotation.z = -0.16; b.scale.set(1.05, 1, 0.86); d.castShadow = true; g.add(d, b); g.position.set(OFF[0] - 0.008, OFF[1] + 0.036, 0); return g;
}
function seat(f, x, y, z, ang) { f.g.position.set(x, y, z); f.ang = ang; f.yaw = 0; f.g.rotation.set(0, ang, 0); f.x = x; f.z = z; f.vx = f.vz = 0; }
// míčky při rozstřelbě; kdo se rozcvičuje, nesedí zároveň na střídačce
function updateWarm(A) {
    const W = A.state === "walk" && A.walk && A.walk.t < 0 && A.walk.balls ? A.walk : null; if (!W && !R.wrm) return; R.ball.visible = !W; R.bench.forEach(b => { if (!b.q.coach) b.f.g.visible = !W; });
    if (!R.wBalls) { R.wBalls = new T.InstancedMesh(R.ball.geometry, R.ball.material, 40); R.wBalls.castShadow = true; R.wBalls.frustumCulled = false; R.scene.add(R.wBalls); R.wRot = new T.Quaternion(); } R.wBalls.visible = R.wrm = !!W; if (!W) return;
    const L = W.balls.slice(0, 40); R.wBalls.count = L.length; L.forEach((b, i) => { const x = (b.x - ARC.CX) * S, z = (b.y - ARC.CY) * S; b.q3 = b.q3 || new T.Quaternion().setFromAxisAngle(V(0, 1, 0), i); if (b.px !== undefined) { const dx = x - b.px, dz = z - b.pz, l = Math.hypot(dx, dz); if (l > 1e-4 && l < 2) b.q3.premultiply(R.wRot.setFromAxisAngle(V(dz / l, 0, -dx / l), l / BR)); } b.px = x; b.pz = z; const k = ballZoom(x, 0, z); R.m4.compose(V(x, BR * k + (b.z || 0), z), b.q3, V(k, k, k)); R.wBalls.setMatrixAt(i, R.m4); }); R.wBalls.instanceMatrix.needsUpdate = true;
}
function updateBench(A, dt) {
    if (A.train && A.train.as) { asBench(A, dt); return; }
    if (A.train) { R.bench.forEach(b => { b.f.g.visible = false; }); return; }
    const B = R.bench, N = [2, 4, 5][R.q], key = A.T.map((TT, ti) => arcSubRows(ti).bench.filter(p => p.p !== "G").sort((a, b) => b.ovr - a.ovr).slice(0, N).map(p => p.n).join()).join("|") + R.q;
    if (key !== R.benchK) {      // nové složení (začátek zápasu, střídání, jiná kvalita)
        R.benchK = key; R.benchQ = [];
        A.T.forEach((TT, ti) => { arcSubRows(ti).bench.filter(p => p.p !== "G").sort((a, b) => b.ovr - a.ovr).slice(0, N).forEach((p, i) => R.benchQ.push({ ti, p, x: BX(ti) * (4.1 + i * 0.92), i })); if (R.q) R.benchQ.push({ ti, coach: 1, x: BX(ti) * 3.45 }); });
        B.splice(0).forEach(b => { const j = R.benchQ.findIndex(q => q.ti === b.q.ti && q.coach === b.q.coach && q.p === b.q.p); if (j < 0) dropFig(b.f); else { b.q = R.benchQ.splice(j, 1)[0]; B.push(b); } });      // kdo už sedí, zůstane
    }
    if (R.benchQ.length && (R.benchN = (R.benchN || 0) + 1) % 4 === 0) {      // po jednom, aby se obraz nezasekl
        const q = R.benchQ.shift(), k = A.colors[q.ti], o = { p: q.coach ? { n: "Trenér " + A.teams[q.ti] } : q.p, ti: q.ti, x: 0, y: 0, vx: 0, vy: 0, fx: 0, fy: 1, act: q.coach ? null : { k: "sit", t0: 0 } }; R.small = true;
        const f = makeFig(o, q.coach ? { coach: 1, body: "#1b2230", yoke: "#1b2230", pants: "#141924", socks: "#141924", trim: teamCol(k) } : k, q.coach ? "r" : "p", q.ti); R.small = false;
        f.mesh.castShadow = f.helm.castShadow = false; if (q.coach) { f.helm.visible = false; f.bones[BI.hed].add(coachCap(teamCol(k))); } f.small = true; B.push({ f, o, q, u: 0 });
    }
    B.forEach((b, i) => {
        b.u += dt; if (b.n && (i + Math.round(A.time * 60)) % 3) return; b.n = 1; const f = b.f, q = b.q, won = A.state === "goal" && A.rp && A.rp.ti === q.ti;
        seat(f, q.x, BY, q.coach ? BZ - 0.2 : won ? BZ + 0.12 : BZ - 0.02, -Math.PI / 2);
        if (q.coach) { b.o.sig = won ? "up" : null; b.o.sigT = won ? 0 : 9; } else if (won && b.o.act.k !== "cheer") b.o.act = { k: "cheer", t0: A.time - q.i * 0.2 }; else if (!won && b.o.act.k !== "sit") b.o.act = { k: "sit", t0: 0 };
        animate(f, b.o, A, { swT: 0, fl: 0, fall: 0, wind: 0 }, Math.min(0.1, b.u)); b.u = 0;
    });
    R.benchM.forEach((m, ti) => { if (R.benchC !== A) m.color.set(teamCol(A.colors[ti])); }); R.benchC = A;
}

/* ---------- vlajky fanoušků ---------- */
function buildFlags() {
    const n = 22, r = rng(5), g = new T.PlaneGeometry(1.5, 0.95, 14, 5); g.translate(0.75, 1.55, 0); R.flags = { list: [], m: [] };
    [0, 1].forEach(ti => {
        const m = new T.MeshLambertMaterial({ side: T.DoubleSide }); m.onBeforeCompile = s => { s.uniforms.uPh = R.crowdU.uPh; s.vertexShader = "uniform float uPh;\n" + s.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
            float fl = position.x / 1.5, fp = uPh * 1.15 - position.x * 4.2 + instanceMatrix[3][0] * 2.0; transformed.z += sin(fp) * 0.17 * fl; transformed.y += cos(fp * 0.8) * 0.05 * fl - 0.1 * fl * fl;`); };
        const q = new T.InstancedMesh(g, m, n / 2); q.frustumCulled = false; R.scene.add(q); R.flags.m.push(q);
    });
    R.flags.pole = new T.InstancedMesh(new T.CylinderGeometry(0.016, 0.016, 2.1, 6).translate(0, 1.0, 0), new T.MeshLambertMaterial({ color: "#d8dde6" }), n); R.flags.pole.frustumCulled = false; R.scene.add(R.flags.pole);
    const where = ["far", "far", "far", "end", "end", "far", "near", "far", "end", "near", "far"];
    [0, 1].forEach(ti => where.forEach((w, i) => { const nm = w === "end" ? (ti ? "right" : "left") : w, st = R.stands[nm], c = Math.cos(st.rot), s = Math.sin(st.rot), ok = st.seats.filter(q => { const X = q[0] * c + q[2] * s; return q[1] > 1.6 && (nm === "left" || nm === "right" || (ti ? X > 3 : X < -3)); }), q = ok[Math.floor(r() * ok.length)];
        R.flags.list.push({ ti, i, nm, x: q[0] * c + q[2] * s, y: q[1] + 0.95, z: q[2] * c - q[0] * s, ph: r() * 6.28, sp: 1.5 + r() * 0.9, k: 0.9 + r() * 0.35 }); }));
}
function paintFlags(A) {      // pruhy v barvách týmu a logo; každý zápas znovu
    R.flags.m.forEach((m, ti) => { const k = A.colors[ti], cv = canvas(384, 244), c = cv.getContext("2d"), a = teamCol(k), b = k.trim && k.trim !== k.body ? k.trim : k.yoke && k.yoke !== k.body ? k.yoke : "#ffffff", L = R.logos[ti];
        if (db.teams[A.teams[ti]].abbr === "CZE") { c.fillStyle = "#f6f8fb"; c.fillRect(0, 0, 384, 122); c.fillStyle = "#d7141a"; c.fillRect(0, 122, 384, 122); c.fillStyle = "#11457e"; c.beginPath(); c.moveTo(0, 0); c.lineTo(192, 122); c.lineTo(0, 244); c.fill(); if (m.material.map) m.material.map.dispose(); m.material.map = tex(cv); m.material.needsUpdate = true; return; }
        c.fillStyle = a; c.fillRect(0, 0, 384, 244); c.fillStyle = b; c.fillRect(0, 0, 384, 44); c.fillRect(0, 200, 384, 44); c.fillStyle = "#f8fafc"; c.beginPath(); c.arc(192, 122, 74, 0, 7); c.fill();
        if (L) { const q = Math.min(112 / L.width, 112 / L.height); c.drawImage(L, 192 - L.width * q / 2, 122 - L.height * q / 2, L.width * q, L.height * q); } else { c.fillStyle = "#0f172a"; c.font = "64px " + FN; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(db.teams[A.teams[ti]].abbr, 192, 126); }
        if (m.material.map) m.material.map.dispose(); m.material.map = tex(cv); m.material.needsUpdate = true; });
}
function updateFlags(A, dt) {
    const F = R.flags, o = R.o3 || (R.o3 = new T.Object3D()), e = R.crowdU.uE.value, cut = derbyOf(A) ? 11 : [5, 8, 11][R.q]; F.t = (F.t || 0) + dt * (0.5 + e * 1.3);
    F.list.forEach((q, n) => { const on = (!A.train || A.train.as) && q.i < cut && R.stands[q.nm].grp.visible, a = Math.sin(F.t * q.sp + q.ph); o.position.set(q.x, q.y, q.z); o.rotation.set(0, q.nm === "left" ? Math.PI / 2 : q.nm === "right" ? -Math.PI / 2 : 0, a * (0.22 + 0.32 * Math.min(1, e)), "YXZ"); o.scale.setScalar(on ? q.k : 0); o.updateMatrix(); F.m[q.ti].setMatrixAt(q.i, o.matrix); F.pole.setMatrixAt(n, o.matrix); });
    F.m.forEach(m => { m.instanceMatrix.needsUpdate = true; }); F.pole.instanceMatrix.needsUpdate = true;
}

/* ---------- nástup: tunel, světla, tma v hale ---------- */
const TUN_L = 2.15;      // délka tunelu v metrech
function buildShow() {
    // tunel: LED portál s názvem týmu, za ním chodba se světelnými oblouky, na zemi koberec
    const g = R.arch = new T.Group(), L = TUN_L, path = (p, w, h, top, y) => { p.moveTo(-w, y); p.lineTo(-w, h); p.absellipse(0, h, w, top - h, Math.PI, 0, true); p.lineTo(w, y); return p; }, rib = (w, top, r) => { const l = path(new T.Path(), w, 1.5, top, 0).getSpacedPoints(40).map(q => V(q.x, q.y, 0)); return new T.TubeGeometry(new T.CatmullRomCurve3(l), 80, r, 8); };
    const dark = new T.MeshStandardMaterial({ color: "#121b2e", roughness: 0.45, metalness: 0.35, side: T.DoubleSide }), ring = path(new T.Shape(), 1.42, 1.5, 2.72, -0.06); ring.closePath(); const hole = path(new T.Path(), 1.25, 1.5, 2.55, -0.04); hole.closePath(); ring.holes.push(hole);
    const shell = new T.Mesh(new T.ExtrudeGeometry(ring, { depth: L, bevelEnabled: false, curveSegments: 28 }), dark); shell.castShadow = true; g.add(shell);
    R.archRib = [0, 1, 2, 3, 4].map(i => { const m = new T.Mesh(rib(1.22, 2.52, 0.026), new T.MeshBasicMaterial({ color: "#fff" })); m.position.z = 0.25 + i * (L - 0.4) / 4; g.add(m); return m.material; });
    const box = (w, h, d, x, y, z, m) => { const q = new T.Mesh(new T.BoxGeometry(w, h, d), m); q.position.set(x, y, z); g.add(q); return q; };
    R.archEdge = new T.MeshBasicMaterial({ color: "#fff" }); const neon = new T.Mesh(rib(1.27, 2.57, 0.042), R.archEdge); neon.position.z = L + 0.12; g.add(neon);
    [-1, 1].forEach(s => { box(0.72, 3.6, 0.34, s * 1.84, 1.8, L - 0.12, dark).castShadow = true; box(0.07, 3.66, 0.1, s * 2.22, 1.83, L + 0.06, R.archEdge); }); box(4.4, 0.86, 0.34, 0, 3.17, L - 0.12, dark).castShadow = true; box(4.5, 0.06, 0.1, 0, 3.66, L + 0.06, R.archEdge);
    R.archCv = canvas(1100, 900); R.archT = tex(R.archCv); const pan = new T.Mesh(new T.PlaneGeometry(4.4, 3.6), new T.MeshStandardMaterial({ map: R.archT, emissiveMap: R.archT, emissive: "#ffffff", emissiveIntensity: 0.6, roughness: 0.5, alphaTest: 0.5 })); pan.position.set(0, 1.8, L + 0.07); g.add(pan);
    R.archCv2 = canvas(460, 920); R.archT2 = tex(R.archCv2); const mat = new T.Mesh(new T.PlaneGeometry(2.3, 4.6), new T.MeshStandardMaterial({ map: R.archT2, emissiveMap: R.archT2, emissive: "#ffffff", emissiveIntensity: 0.35, roughness: 0.8, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); mat.rotation.x = -Math.PI / 2; mat.position.set(0, 0.014, 2.3); mat.receiveShadow = true; g.add(mat);
    R.archCv3 = canvas(256, 256); R.archT3 = tex(R.archCv3); const cur = new T.Mesh(new T.PlaneGeometry(2.6, 2.6), new T.MeshBasicMaterial({ map: R.archT3 })); cur.position.set(0, 1.3, 0.02); g.add(cur); g.position.set(0, 0, -HZ + 0.3); g.visible = false; R.scene.add(g);
    // kužely světla od stropu
    const cg = new T.CylinderGeometry(0.1, 1, 1, 28, 1, true); cg.translate(0, -0.5, 0); R.beams = [0, 1, 2, 3].map(i => { const m = new T.Mesh(cg, new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { uC: { value: new T.Color("#cfe0ff") }, uA: { value: 0 } },
        vertexShader: "varying vec3 vN, vE; varying float vY; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * vec3(normal.x, 0.0, normal.z)); vE = normalize(-p.xyz); vY = -position.y; gl_Position = projectionMatrix * p; }",
        fragmentShader: "varying vec3 vN, vE; varying float vY; uniform vec3 uC; uniform float uA; void main(){ float a = pow(abs(dot(normalize(vN), normalize(vE))), 2.2) * (1.0 - vY * 0.72) * uA; gl_FragColor = vec4(uC * a, a); }" })); m.frustumCulled = false; m.renderOrder = 7; m.visible = false; R.scene.add(m); return m; });
    R.dark = 0; R.low = null;
}
function paintArch(A, ti) {
    const k = A.colors[ti], col = teamCol(k), tr = k.trim && k.trim !== col ? k.trim : k.yoke && k.yoke !== col ? k.yoke : "#ffffff", L = R.logos[ti]; R.archC = col; R.archTm = [new T.Color(shown(col)), new T.Color("#ffffff")]; R.archEdge.color.copy(R.archTm[0]).lerp(R.archTm[1], 0.12).multiplyScalar(1.25);
    const pic = (c, x, y, m) => { if (!L) return; const q = Math.min(m / L.width, m / L.height); c.drawImage(L, x - L.width * q / 2, y - L.height * q / 2, L.width * q, L.height * q); };
    // světlé logo dostane tmavý podklad, tmavé světlý
    let lum = 0, n = 0; if (L) try { const v = canvas(48, 48), x = v.getContext("2d"); x.drawImage(L, 0, 0, 48, 48); const d = x.getImageData(0, 0, 48, 48).data; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) { lum += (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 255; n++; } } catch (e) { }
    const disc = (c, x, y, r) => { c.fillStyle = n && lum / n > 0.72 ? "#0b1324" : "#f8fafc"; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.lineWidth = 8; c.strokeStyle = n && lum / n > 0.72 ? "#f8fafc" : tr; c.stroke(); };
    // portál: 250 bodů na metr
    let c = R.archCv.getContext("2d"), G = c.createLinearGradient(0, 0, 0, 900); c.globalCompositeOperation = "source-over"; G.addColorStop(0, "#0a1122"); G.addColorStop(1, "#141f38"); c.fillStyle = G; c.fillRect(0, 0, 1100, 900);
    [0, 1].forEach(s => { c.save(); if (s) { c.translate(1100, 0); c.scale(-1, 1); } c.beginPath(); c.rect(0, 226, 240, 674); c.clip(); G = c.createLinearGradient(0, 226, 0, 900); G.addColorStop(0, col); G.addColorStop(1, "#0a1122"); c.fillStyle = G; c.fillRect(0, 226, 240, 674); for (let i = 0; i < 7; i++) { c.globalAlpha = 0.5 - i * 0.06; c.fillStyle = i % 2 ? tr : "#060b16"; const y = 560 + i * 58; c.beginPath(); c.moveTo(0, y); c.lineTo(240, y - 110); c.lineTo(240, y - 82); c.lineTo(0, y + 28); c.fill(); } c.restore(); disc(c, s ? 982 : 118, 360, 90); pic(c, s ? 982 : 118, 360, 132); });
    c.fillStyle = "#070d1a"; c.fillRect(0, 0, 1100, 226); c.fillStyle = col; c.fillRect(0, 0, 1100, 12); c.fillRect(0, 206, 1100, 20); c.fillStyle = tr; c.fillRect(0, 12, 1100, 5); c.fillStyle = "#fff"; c.textAlign = "center"; c.textBaseline = "middle"; fit(c, A.teams[ti].toUpperCase(), 124, 1010); c.fillText(A.teams[ti].toUpperCase(), 550, 116);
    c.globalCompositeOperation = "destination-out"; c.beginPath(); c.moveTo(550 - 314, 901); c.lineTo(550 - 314, 525); c.ellipse(550, 525, 314, 264, 0, Math.PI, 0); c.lineTo(550 + 314, 901); c.fill(); c.globalCompositeOperation = "source-over"; R.archT.needsUpdate = true;
    // koberec: šipky ven na hřiště, konec se rozplyne
    c = R.archCv2.getContext("2d"); c.globalCompositeOperation = "source-over"; c.clearRect(0, 0, 460, 920); c.fillStyle = "#0b1222"; c.fillRect(0, 0, 460, 920); c.fillStyle = col; c.fillRect(0, 0, 26, 920); c.fillRect(434, 0, 26, 920); c.fillStyle = tr; c.fillRect(26, 0, 7, 920); c.fillRect(427, 0, 7, 920);
    for (let i = 0; i < 6; i++) { const y = 20 + i * 145; if (i === 3 || i === 4) continue; c.globalAlpha = 0.85; c.fillStyle = col; c.beginPath(); c.moveTo(90, y); c.lineTo(230, y + 70); c.lineTo(370, y); c.lineTo(370, y + 42); c.lineTo(230, y + 112); c.lineTo(90, y + 42); c.fill(); } c.globalAlpha = 1; disc(c, 230, 570, 116); pic(c, 230, 570, 170);
    G = c.createLinearGradient(0, 760, 0, 920); G.addColorStop(0, "rgba(0,0,0,0)"); G.addColorStop(1, "#000"); c.globalCompositeOperation = "destination-out"; c.fillStyle = G; c.fillRect(0, 760, 460, 160); c.globalCompositeOperation = "source-over"; R.archT2.needsUpdate = true;
    // záře na konci chodby
    c = R.archCv3.getContext("2d"); c.fillStyle = "#04070f"; c.fillRect(0, 0, 256, 256); G = c.createLinearGradient(0, 70, 0, 256); G.addColorStop(0, shown(col)); G.addColorStop(1, "#eaf1ff"); c.save(); c.shadowColor = shown(col); c.shadowBlur = 60; c.globalAlpha = 0.75; c.fillStyle = G; c.beginPath(); c.moveTo(72, 260); c.lineTo(72, 130); c.arc(128, 130, 56, Math.PI, 0); c.lineTo(184, 260); c.fill(); c.restore(); R.archT3.needsUpdate = true;
}
function updateShow(A, dt) {
    const W = A.state === "walk" ? A.walk : null, C = A.state === "cup" ? A.cup : null, AK = A.train && A.train.as ? A.train : null, tgt = AK ? AK.dk || 0 : W && W.t < -0.1 ? 0 : W && W.t < ARC_WALK_T - 1.4 ? 1 : C ? (C.ph < 2 ? 0.9 : C.ph < 4 ? 0.62 : 0.12) : 0; R.dark = damp(R.dark, tgt, tgt ? 5 : 3.5, dt); const D = R.dark < 0.004 ? 0 : R.dark;
    if (D !== R.darkV) {      // ztlumení haly: jen síla světel a barvy, nic se nepřekládá znovu
        R.darkV = D; if (!R.lit) R.lit = [[R.stepMat.color], [R.seatMat.color], [R.crowdM.color], [R.wallM.color], [R.floorMat.color, 0.5], [R.lampM.color, 0.97]].map(([c, k]) => ({ c, k: k || 0.72, b: c.clone() }));
        const lt = R.arena && R.arena.lt || { h: 1, s: 1 }; R.hemi.intensity = 1.15 * lt.h * (1 - 0.72 * D); R.sun.intensity = 2.5 * lt.s * (1 - 0.42 * D); R.fill.intensity = 0.8 * (1 - 0.55 * D); R.scene.environmentIntensity = 0.45 * (1 - 0.6 * D); R.lit.forEach(q => q.c.copy(q.b).multiplyScalar(1 - q.k * D));
    }
    R.arch.visible = !!W && W.t >= 0; if (W && W.t >= 0) {
        const n = W.t < 4.9 ? 0 : 1, ti = n ? 1 - W.first : W.first; if (R.archK !== A.time - W.t + "|" + ti + !!R.logos[ti]) { R.archK = A.time - W.t + "|" + ti + !!R.logos[ti]; paintArch(A, ti); }
        R.archRib.forEach((m, i) => { const p = Math.pow(0.5 + 0.5 * Math.cos(A.time * 7 - i * 1.25), 3); m.color.copy(R.archTm[0]).lerp(R.archTm[1], 0.15 + 0.45 * p).multiplyScalar(0.55 + 1.5 * p); });      // světlo běží chodbou ven
        const on = (W.t > 0.5 && W.t < 3.2) || (W.t > 4.7 && W.t < 7.3); R.smk = (R.smk || 0) + dt * (on ? 46 : 7) * QUAL[R.q].fx;
        while (R.smk > 1) { R.smk--; const s = Math.random() < 0.5 ? -1 : 1; fxAdd(1, s * (1.35 + Math.random() * 0.8), 0.12, -HZ + TUN_L + 0.5, s * (0.2 + Math.random() * 0.7), 0.25 + Math.random() * 0.6, 0.5 + Math.random() * 1.1, 0.25, Math.random() < 0.6 ? "#dbe6f5" : R.archC || "#dbe6f5", 1.5 + Math.random(), { grow: 0.55, a: 0.13, dr: 1.3 }); }
        if (on && Math.random() < dt * 30) fxAdd(0, (Math.random() < 0.5 ? -1 : 1) * 2.25, 0.3, -HZ + TUN_L + 0.55, (Math.random() - 0.5) * 1.2, 4 + Math.random() * 3, 0.6, 0.05, "#ffd27a", 0.6, { g: 7 });
    }
    R.beams.forEach((m, i) => { m.visible = D > 0.02; if (!m.visible) return; const t = A.time, run = W && W.all.filter(e => W.t > e.go && e.n < 2)[0], a = t * (0.5 + i * 0.13) + i * 1.7, p = run && i < 2 ? { x: (run.q.x - ARC.CX) * S, z: (run.q.y - ARC.CY) * S } : C ? { x: (C.x - ARC.CX) * S + (C.ph < 2 ? 0 : (i - 1.5) * 1.1), z: (C.y - ARC.CY) * S - 0.4 } : AK && AK.me && i < 2 ? { x: (AK.me.x - ARC.CX) * S, z: (AK.me.y - ARC.CY) * S } : AK ? { x: Math.cos(a * 0.8) * 17, z: Math.sin(a * 1.1) * 9 } : { x: Math.cos(a) * (4 + i), z: Math.sin(a * 1.3) * 5 };
        if (!m.p) m.p = { x: 0, z: 0 }; m.p.x = damp(m.p.x, p.x, 4, dt); m.p.z = damp(m.p.z, p.z, 4, dt); m.position.set((i % 2 ? 1 : -1) * (4 + i * 1.6), 11, i < 2 ? 5 : -5); const d = V(m.p.x, 0, m.p.z).sub(m.position), L = d.length(); m.scale.set(1.25, L, 1.25); m.quaternion.setFromUnitVectors(V(0, -1, 0), d.normalize());
        m.material.uniforms.uA.value = 0.34 * D; m.material.uniforms.uC.value.set(i % 2 && W ? teamCol(A.colors[W.t < 4.9 ? W.first : 1 - W.first].body) : "#dbe8ff"); });
}


/* ---------- derby: choreo přes sektor, barevný kouř, titulek ---------- */
function buildTifo() {
    R.tifo = [0, 1].map(ti => {
        const g = new T.PlaneGeometry(11, 6.4, 44, 26), m = new T.MeshBasicMaterial({ side: T.DoubleSide }), K = { value: 0 }; g.translate(0, 3.2, 0);
        m.onBeforeCompile = s => { s.uniforms.uK = K; s.uniforms.uPh = R.crowdU.uPh; s.vertexShader = "uniform float uK; uniform float uPh;\n" + s.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
            float ed = uK * 6.4; transformed.y = min(transformed.y, ed); transformed.z += (sin(position.x * 1.5 + uPh * 0.55) * 0.09 + sin(position.y * 2.1 - uPh * 0.8 + position.x) * 0.06) * smoothstep(0.0, 0.6, uK);`); };
        const q = new T.Mesh(g, m); q.rotation.x = -0.72; q.position.y = 2.75; q.position.z = -(HZ + 1.75); q.frustumCulled = false; q.visible = false; R.scene.add(q); return { q, K, k: 0, key: "" };
    });
}
function paintTifo(A, ti, F) {
    const k = A.colors[ti], cv = canvas(1100, 640), c = cv.getContext("2d"), a = teamCol(k), b = k.trim && k.trim !== a ? k.trim : k.yoke && k.yoke !== a ? k.yoke : "#ffffff", L = R.logos[ti], ink = kitLum(a) > 0.5 ? "#0f172a" : "#ffffff";
    c.fillStyle = a; c.fillRect(0, 0, 1100, 640); c.save(); c.beginPath(); c.rect(0, 0, 1100, 480); c.clip(); c.fillStyle = b; c.globalAlpha = 0.9; for (let i = 0; i < 24; i += 2) { const t = i / 24 * 6.2832, w = 6.2832 / 24; c.beginPath(); c.moveTo(550, 240); c.lineTo(550 + Math.cos(t) * 900, 240 + Math.sin(t) * 900); c.lineTo(550 + Math.cos(t + w) * 900, 240 + Math.sin(t + w) * 900); c.fill(); } c.restore();
    c.fillStyle = "#f8fafc"; c.beginPath(); c.arc(550, 240, 208, 0, 7); c.fill(); c.lineWidth = 14; c.strokeStyle = kitLum(a) > 0.85 ? b : a; c.stroke();
    c.textAlign = "center"; c.textBaseline = "middle"; if (L) { const q = Math.min(310 / L.width, 310 / L.height); c.drawImage(L, 550 - L.width * q / 2, 240 - L.height * q / 2, L.width * q, L.height * q); } else { c.fillStyle = "#0f172a"; c.font = "190px " + FN; c.fillText(db.teams[A.teams[ti]].abbr, 550, 250); }
    c.fillStyle = a; c.fillRect(0, 480, 1100, 160); c.fillStyle = b; c.fillRect(0, 474, 1100, 12); c.fillStyle = ink; c.font = "130px " + FN; c.fillText(ti === A.homeTi ? "DERBY JE NAŠE!" : "JEDEME SI PRO BODY!", 550, 568, 1030);
    if (F.q.material.map) F.q.material.map.dispose(); F.q.material.map = tex(cv); F.q.material.needsUpdate = true;
}
function updateDerby(A, dt) {
    const D = derbyOf(A), W = A.state === "walk" ? A.walk : null; if (!R.tifo) { if (!D) return; buildTifo(); }
    const ev = A.events[A.events.length - 1], gl = (A.state === "goal" || (A.state === "replay" && !A.best)) && ev ? ev.ti : -1, over = /^(stars|stats)$/.test(A.state) && A.score[0] !== A.score[1] ? (A.score[0] > A.score[1] ? 0 : 1) : -1;
    R.tifo.forEach((F, ti) => {
        const up = D && (W && W.t < 0 ? W.shot.k === "tifo" && ti === W.shot.ti : W ? W.t > (ti === A.homeTi ? 0.3 : 4.6) : ti === gl || ti === over); F.k = clamp(F.k + (up ? dt / 1.3 : -dt / 1.1), 0, 1); F.q.visible = F.k > 0.01; if (!F.q.visible) { F.K.value = 0; return; }
        const key = A.teams[ti] + "|" + !!R.logos[ti] + "|" + A.homeTi + "|" + teamCol(A.colors[ti]); if (F.key !== key) { F.key = key; paintTifo(A, ti, F); }
        F.K.value = smooth(F.k); const lo = R.arena && R.arena.low; F.q.position.x = ti ? 11.8 : -11.8; const tf = (R.arena && R.arena.tf) || (lo ? [2.6, -(HZ + 1.75), 0.62, -0.72] : [2.75, -(HZ + 1.75), 1, -0.72]); F.q.position.y = tf[0]; F.q.position.z = tf[1]; F.q.scale.setScalar(tf[2]); F.q.rotation.x = tf[3]; F.q.material.color.setScalar(0.92 - 0.3 * (R.darkV || 0));
        if (up && (W || A.state === "goal") && Math.random() < dt * 9 * QUAL[R.q].fx) fxAdd(1, F.q.position.x + (Math.random() - 0.5) * 12, 2 + Math.random() * 2.5, -HZ - 2 - Math.random() * 4, (Math.random() - 0.5) * 0.5, 0.5 + Math.random() * 0.5, 0.15, 0.9, teamCol(A.colors[ti]), 2.4 + Math.random(), { grow: 0.7, a: 0.2, dr: 0.8 });
    });
    // titulek při nástupu
    const on = !!(D && W && W.t > 0.35 && W.t < ARC_WALK_T - 0.6); let e = R.sh.derby; if (!e) { if (!on) return; e = R.sh.derby = document.createElement("div"); e.className = "a3-derby"; R.sh.walk.parentNode.append(e); }
    if (e._on !== on || (on && e._m !== A)) { e._on = on; e._m = A; e.classList.toggle("on", on); if (on) { const s = rivBil(A.teams[0], A.teams[1]); e.textContent = ""; const n = document.createElement("b"), q = document.createElement("small"); n.textContent = D.nm; q.textContent = s.w + s.l ? db.teams[A.teams[0]].abbr + "  " + s.w + " : " + s.l + "  " + db.teams[A.teams[1]].abbr + "  ·  vzájemné zápasy" : "první vzájemný zápas"; e.append(n, q); } }
}
/* ---------- titulky a přechody ---------- */
function updateShowHud(A) {
    const E = R.sh, W = A.state === "walk" ? A.walk : null, C = A.state === "goal" ? A.cele : null, SV = A.state === "stop" ? A.svShow : null, mk = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
    const ov = document.getElementById("arc-ov"); const cine = !!W || A.state === "cup" || A.state === "tv" || (A.state === "replay" && !A.best && arcTvOn()); if (ov && ov.classList.contains("a3-cine") !== cine) ov.classList.toggle("a3-cine", cine); cupHud(A);
    preHud(A, W);
    // sestava
    const wt = W && W.t > 0.9 && W.t < ARC_WALK_T - 0.9 ? (W.t < 4.9 ? W.first : 1 - W.first) : -1;
    if (E.wk !== wt) { E.wk = wt; E.walk.className = "a3-walk"; if (wt >= 0) { const t = db.teams[A.teams[wt]], col = teamCol(A.colors[wt]), TT = A.T[wt]; E.walk.textContent = ""; const hd = mk("div", "hd"), im = mk("img"); im.alt = ""; im.onerror = () => im.remove(); im.src = t.logo || ""; const tt = mk("div", "", A.teams[wt]); tt.prepend(mk("small", "", wt === A.homeTi ? "DOMÁCÍ · SESTAVA" : "HOSTÉ · SESTAVA")); hd.append(im, tt); hd.style.borderColor = col; E.walk.append(hd);
        [TT.g, ...TT.sk.slice().sort((a, b) => b.idx - a.idx)].forEach((s, i) => { const r = mk("div", "rw"); r.append(mk("b", "", figNum(s)), mk("span", "", s.p.n), mk("i", "", s.goalie ? "BRA" : s.role === "D" ? "OBR" : "ÚTO"), mk("u", "", Math.round(s.ovr))); r.style.animationDelay = 0.25 + i * 0.09 + "s"; E.walk.append(r); }); void E.walk.offsetWidth; E.walk.classList.add("on"); } }
    const sk = cine && !(A.rp && A.rp.zz) ? (A.touchOn || matchMedia("(pointer: coarse)").matches ? "Klepnutím přeskočíš" : "A / Enter = přeskočit") : ""; if (E.skV !== sk) { E.skV = sk; E.skip.textContent = sk; }
    // velké GÓL!
    const gk = C && C.t < 3 ? C : null; if (E.gk !== gk) { E.gk = gk; E.goal.className = "a3-goal"; if (gk) { E.goal.textContent = ""; const b = mk("b", "", "GÓL!"), col = A.colors[gk.ti]; b.style.webkitTextStroke = "0"; b.style.color = kitLum(teamCol(col)) < 0.22 ? "#fff" : teamCol(col); E.goal.append(b, mk("span", "", gk.sc.p.n + "  #" + figNum(gk.sc)), mk("small", "", A.score[0] + " : " + A.score[1] + (A.rp && A.rp.tm ? "  ·  " + A.rp.tm : ""))); void E.goal.offsetWidth; E.goal.classList.add("on"); } }
    // zákrok
    const sv = SV && A.stTimer > 1 ? SV : null; if (E.sv !== sv) { E.sv = sv; E.low.className = "a3-low"; if (sv) { E.low.textContent = ""; E.low.style.borderColor = teamCol(A.colors[sv.g.ti]); const im = mk("img"); im.alt = ""; im.onerror = () => im.remove(); im.src = db.teams[A.teams[sv.g.ti]].logo || ""; const t = mk("div"); t.append(mk("small", "", "ZÁKROK"), mk("b", "", sv.g.p.n), mk("small", "", "zákroky v zápase: " + A.saves[sv.g.ti])); E.low.append(im, t); void E.low.offsetWidth; E.low.classList.add("on"); } }
    // střih přes obraz mezi záběry
    const rk = A.state === "replay" ? A.rp : null; if (E.rk !== rk) { const was = E.rk; E.rk = rk; if (rk || (was && (A.state === "stars" || A.state === "faceoff"))) wipe(A, rk ? rk.ti : was.ti, arcTvOn() && !A.best); if (rk) { R.gb = null; R.parts = []; } }
}
function wipe(A, ti, tv) {
    const e = R.sh.wipe, k = A.colors[ti], im = e.querySelector("img"), l = tv ? (R.tvLogo || (R.tvLogo = (() => { const v = canvas(420, 420), c = v.getContext("2d"), g = c.createRadialGradient(165, 140, 10, 210, 210, 190); g.addColorStop(0, "#ffd9a0"); g.addColorStop(0.5, "#f97316"); g.addColorStop(1, "#a83a06"); c.fillStyle = "#fff"; c.beginPath(); c.arc(210, 210, 206, 0, 7); c.fill(); c.fillStyle = g; c.beginPath(); c.arc(210, 210, 188, 0, 7); c.fill(); c.fillStyle = "#fff"; c.textAlign = "center"; c.textBaseline = "middle"; fit(c, TV_VSTUPY.kanal, 120, 330); c.shadowColor = "rgba(0,0,0,.5)"; c.shadowBlur = 12; c.fillText(TV_VSTUPY.kanal, 210, 216); return v.toDataURL(); })())) : db.teams[A.teams[ti]].logo || ""; if (!e.animate) return; e.children[0].style.background = tv ? "#be123c" : teamCol(k); e.children[1].style.background = k.trim && k.trim !== k.body ? k.trim : "#fff"; if (im.getAttribute("src") !== l) im.src = l;
    e.style.display = "block"; const a = e.animate([{ transform: "translateX(-135%) skewX(-14deg)" }, { transform: "translateX(135%) skewX(-14deg)" }], { duration: 720, easing: "cubic-bezier(.4,.05,.6,.95)" }); a.onfinish = () => { e.style.display = "none"; };
}

/* =====================================================================
   ETAPA 6: předání poháru a trénink (obraz)
   ===================================================================== */
// dvě smyšlené trofeje: 1. liga má stříbrný pohár, Extraliga vysoký zlatý s víkem a míčkem
function buildCup() {
    const g = new T.Group(), env = R.env || (R.env = hallEnv()), gold = new T.MeshStandardMaterial({ color: "#f2b632", metalness: 1, roughness: 0.2, envMap: env, envMapIntensity: 1.5 }), silver = new T.MeshStandardMaterial({ color: "#e7ecf2", metalness: 1, roughness: 0.13, envMap: env, envMapIntensity: 1.4, side: T.DoubleSide }), dark = new T.MeshStandardMaterial({ color: "#1a120c", roughness: 0.35 });
    const lathe = (pts, m) => { const q = new T.Mesh(new T.LatheGeometry(pts.map(p => new T.Vector2(p[0], p[1])), 48), m); q.castShadow = true; g.add(q); return q; };
    lathe([[0, 0], [0.13, 0], [0.13, 0.07], [0.118, 0.08], [0.118, 0.1], [0, 0.1]], dark); lathe([[0.1, 0.1], [0.105, 0.112], [0.07, 0.13], [0.034, 0.165], [0.027, 0.2], [0.045, 0.215], [0.045, 0.23], [0.028, 0.245], [0.04, 0.27]], gold);
    lathe([[0.03, 0.262], [0.085, 0.285], [0.125, 0.335], [0.14, 0.4], [0.138, 0.47], [0.15, 0.53], [0.168, 0.565], [0.172, 0.57], [0.16, 0.565], [0.14, 0.53], [0.128, 0.47], [0.128, 0.4], [0.11, 0.34], [0.07, 0.3], [0, 0.29]], silver); lathe([[0.1405, 0.4], [0.1455, 0.415], [0.1455, 0.44], [0.139, 0.455]], gold); const rim = new T.Mesh(new T.TorusGeometry(0.17, 0.007, 8, 48).rotateX(Math.PI / 2).translate(0, 0.569, 0), gold); g.add(rim);
    [-1, 1].forEach(s => { const c = new T.CatmullRomCurve3([[0.135, 0.5], [0.2, 0.545], [0.262, 0.5], [0.262, 0.41], [0.2, 0.34], [0.105, 0.31]].map(p => V(p[0] * s, p[1], 0))), q = new T.Mesh(new T.TubeGeometry(c, 30, 0.0125, 10), gold); q.castShadow = true; g.add(q); });
    R.cupR = [-1, 1].map(s => { const q = new T.Mesh(new T.BoxGeometry(0.035, 0.24, 0.004).translate(0, -0.12, 0), new T.MeshStandardMaterial({ roughness: 0.6, side: T.DoubleSide })); q.position.set(0.262 * s, 0.4, 0.016); q.rotation.z = 0.1 * s; g.add(q); return q; });      // stuhy v barvách vítěze
    g.scale.setScalar(1.0); g.visible = false; R.scene.add(g);
    // Extraliga: dřevěný podstavec se štítky, zlatý žebrovaný kalich, labutí ucha, víko s korunkou a oranžovým míčkem
    const e = new T.Group(), mk = (geo, m, p) => { const q = new T.Mesh(geo, m); q.castShadow = true; (p || e).add(q); return q; }, la = (pts, m, n) => mk(new T.LatheGeometry(pts.map(p => new T.Vector2(p[0], p[1])), n || 56), m), wood = new T.MeshStandardMaterial({ color: "#3a1710", roughness: 0.28, envMap: env, envMapIntensity: 0.7 }), rose = new T.MeshStandardMaterial({ color: "#d98a1c", metalness: 1, roughness: 0.28, envMap: env, envMapIntensity: 1.4 }), deep = new T.MeshStandardMaterial({ color: "#0f2d6b", metalness: 0.5, roughness: 0.2, envMap: env, envMapIntensity: 1.2 });
    la([[0, 0], [0.17, 0], [0.17, 0.018], [0.16, 0.03], [0.155, 0.1], [0.165, 0.112], [0.165, 0.125], [0.125, 0.13], [0.12, 0.175], [0.128, 0.185], [0, 0.185]], wood); [[0.169, 0.012], [0.164, 0.118], [0.127, 0.181]].forEach(([r, y]) => mk(new T.TorusGeometry(r, 0.0055, 8, 56).rotateX(Math.PI / 2).translate(0, y, 0), gold));
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; mk(new T.BoxGeometry(0.066, 0.042, 0.006).translate(0, 0.066, 0.159).rotateY(a), i % 2 ? silver : gold); }
    la([[0.1, 0.185], [0.104, 0.195], [0.06, 0.215], [0.03, 0.245], [0.024, 0.275], [0.05, 0.292], [0.05, 0.306], [0.026, 0.322], [0.034, 0.345], [0.05, 0.352]], gold); mk(new T.TorusGeometry(0.051, 0.008, 10, 40).rotateX(Math.PI / 2).translate(0, 0.299, 0), deep);
    const bowl = [[0.03, 0.345], [0.085, 0.365], [0.128, 0.41], [0.148, 0.475], [0.15, 0.54], [0.158, 0.6], [0.178, 0.645]]; la([...bowl, [0.172, 0.645], [0.15, 0.6], [0, 0.6]], gold);
    { const prof = y => { let k = 1; while (k < bowl.length - 1 && bowl[k][1] < y) k++; const a = bowl[k - 1], b = bowl[k]; return a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]); }, ys = [0.362, 0.385, 0.415, 0.45, 0.478], rib = new T.TubeGeometry(new T.CatmullRomCurve3(ys.map(y => V(prof(y) + 0.001, y, 0))), 14, 0.0085, 6); for (let i = 0; i < 24; i++) mk(rib, i % 2 ? rose : gold).rotation.y = i / 24 * Math.PI * 2; }
    mk(new T.CylinderGeometry(0.1535, 0.1525, 0.05, 56, 1, true).translate(0, 0.525, 0), deep); [0.497, 0.553].forEach(y => mk(new T.TorusGeometry(0.1525, 0.0055, 8, 56).rotateX(Math.PI / 2).translate(0, y, 0), silver)); mk(new T.TorusGeometry(0.178, 0.0085, 10, 56).rotateX(Math.PI / 2).translate(0, 0.646, 0), gold);
    { const sh = new T.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + Math.PI / 2, r = i % 2 ? 0.0085 : 0.02; sh[i ? "lineTo" : "moveTo"](Math.cos(a) * r, Math.sin(a) * r); } const st = new T.ExtrudeGeometry(sh, { depth: 0.005, bevelEnabled: false }); for (let i = 0; i < 12; i++) mk(st.clone().translate(0, 0.525, 0.152).rotateY(i / 12 * Math.PI * 2), gold); }
    [-1, 1].forEach(s => { const tb = (p, r) => mk(new T.TubeGeometry(new T.CatmullRomCurve3(p.map(q => V(q[0] * s, q[1], 0))), 44, r, 10), gold); tb([[0.165, 0.6], [0.215, 0.665], [0.285, 0.66], [0.31, 0.59], [0.28, 0.51], [0.22, 0.46], [0.2, 0.41], [0.12, 0.395]], 0.0135); tb([[0.285, 0.66], [0.25, 0.625], [0.262, 0.585], [0.285, 0.6]], 0.009); mk(new T.SphereGeometry(0.018, 16, 12).translate(0.312 * s, 0.59, 0), rose); });
    la([[0.17, 0.65], [0.15, 0.668], [0.105, 0.7], [0.05, 0.722], [0.028, 0.735], [0.036, 0.75], [0, 0.752]], gold); for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; mk(new T.ConeGeometry(0.0085, 0.04, 8).translate(Math.cos(a) * 0.038, 0.768, Math.sin(a) * 0.038), rose); } mk(new T.SphereGeometry(0.047, 28, 20).translate(0, 0.805, 0), new T.MeshStandardMaterial({ color: "#ff6a13", roughness: 0.35, emissive: "#ff6a13", emissiveIntensity: 0.18 }));
    e.scale.setScalar(1.12); e.visible = false; R.scene.add(e); R.cups = [e, g]; R.cup = e; R.cupRe = [-1, 1].map(s => { const q = new T.Mesh(new T.BoxGeometry(0.038, 0.28, 0.004).translate(0, -0.14, 0), new T.MeshStandardMaterial({ roughness: 0.6, side: T.DoubleSide })); q.position.set(0.3 * s, 0.53, 0.018); q.rotation.z = 0.1 * s; e.add(q); return q; });
    // stolek a koberec
    const t = R.cupT = new T.Group(), cloth = new T.Mesh(new T.CylinderGeometry(0.34, 0.42, 0.92, 40, 1).translate(0, 0.46, 0), new T.MeshStandardMaterial({ color: "#0d1322", roughness: 0.8 })), band = new T.Mesh(new T.CylinderGeometry(0.352, 0.352, 0.07, 40).translate(0, 0.9, 0), R.cupB = new T.MeshStandardMaterial({ roughness: 0.5 })), rug = new T.Mesh(new T.CircleGeometry(1.7, 56).rotateX(-Math.PI / 2).translate(0, 0.012, 0), new T.MeshStandardMaterial({ color: "#7c1022", roughness: 0.95 })); cloth.castShadow = true; rug.receiveShadow = true; t.add(cloth, band, rug); t.visible = false; R.scene.add(t);
}
// náhradníci vítěze slezou z lavičky na hřiště: hotové postavy se jen přesunou
window.arc3dTakeBench = function (ti) {
    const A = arc, out = []; for (let i = R.bench.length - 1; i >= 0; i--) { const b = R.bench[i]; if (b.q.coach || b.q.ti !== ti) continue; R.bench.splice(i, 1); b.o.act = null; b.o.idx = 9; b.f.ang = null; b.f.mesh.castShadow = b.f.helm.castShadow = true; b.f.g.visible = true; R.figs.set(b.o, b.f); out.push(b.o); }
    return out.length ? out : arcSubRows(ti).bench.filter(p => p.p !== "G").sort((a, b) => b.ovr - a.ovr).slice(0, [2, 4, 5][R.q]).map(p => ({ p, ti, idx: 9, x: 0, y: 0, vx: 0, vy: 0, fx: 0, fy: 1 }));
};
function updateCup(A, dt) {
    const C = A.state === "cup" ? A.cup : null; if (!R.cup) { if (!C) return; buildCup(); } if (C) R.cup = R.cups[C.lg === 2 ? 1 : 0]; R.cups.forEach(q => { q.visible = !!C && q === R.cup; }); if (!C && R.cupW) R.cupW.visible = R.cup2.visible = false; R.cupT.visible = !!C && C.ph < 4; R.ball.visible = !C; if (!C) { R.cupK = null; return; }
    if (R.cupK !== C) { R.cupK = C; const k = A.colors[C.ti], a = teamCol(k), b = [k.trim, k.yoke, k.pants, "#ffffff"].find(q => q && q !== a) || "#ffffff"; [R.cupR, R.cupRe].forEach(q => { q[0].material.color.set(a); q[1].material.color.set(b); }); R.cupB.color.set(a); R.cupS = 0; R.cupP = null; }
    const tb = toWorld(C.x, C.y), g = R.cup, hold = o => { const f = R.figs.get(o); if (!f) return null; f.g.updateMatrixWorld(true); const a = f.bones[BI.haR].getWorldPosition(new T.Vector3()), b = f.bones[BI.haL].getWorldPosition(new T.Vector3()); return { p: a.clone().add(b).multiplyScalar(0.5), a: Math.atan2(-(b.z - a.z), b.x - a.x) }; };
    R.cupT.position.set(tb.x, 0, tb.z); g.rotation.set(0, 0, 0);
    if (!C.who) { g.position.set(tb.x, 0.935, tb.z); g.rotation.y = A.time * 0.5; }
    else {
        const h = hold(C.who), off = C.ph === 5 ? 0.66 : 0.12;      /* na fotce drží pohár za ucha */ if (h) { const to = h.p.clone(); to.y -= off; if (C.from && C.k < 1) { const q = hold(C.from); if (q) { q.p.y -= off; to.lerpVectors(q.p, to, smooth(C.k)); } } if (!R.cupP || C.cut) R.cupP = to.clone(); R.cupP.lerp(to, 1 - Math.exp(-(C.k < 1 ? 60 : 34) * dt)); g.position.copy(R.cupP); g.rotation.y = h.a; }
        if (C.ph < 4 && Math.random() < dt * 7) fxAdd(0, g.position.x + (Math.random() - 0.5) * 0.3, g.position.y + 0.25 + Math.random() * 0.4, g.position.z + 0.1, 0, 0, 0, 0.1 + Math.random() * 0.12, "#fff3c4", 0.16, { a: 1 });      // záblesky na kovu
    }
    // zlaté konfety: rána při zvednutí a pak déšť od stropu
    const GC = ["#ffd54a", "#f5b301", "#fff0b0", "#e8a100", teamCol(A.colors[C.ti])], r = Math.random, Q = QUAL[R.q].fx;
    if (C.boom && !C.boomed) { C.boomed = 1; [-1, 1].forEach(s => { for (let i = 0; i < 150 * Q; i++) fxAdd(2, tb.x + s * 3.4, 0.5, tb.z - 0.6, -s * (1 + r() * 3.6), 5.5 + r() * 6, (r() - 0.5) * 3, 0.05 + r() * 0.04, GC[i % 5], 4 + r() * 2.5, { g: 5, dr: 1.2, vr: 5 + r() * 9, flut: 1 }); }); }
    cupFoto(A, C, tb, hold);
    if (C.boom) { R.cupS += dt * 95 * Q; while (R.cupS > 1) { R.cupS--; fxAdd(2, tb.x + (r() - 0.5) * 11, 6.5 + r() * 1.5, tb.z + (r() - 0.5) * 7, (r() - 0.5) * 0.8, -0.5, (r() - 0.5) * 0.8, 0.05 + r() * 0.045, GC[Math.floor(r() * 5)], 6, { g: 5, dr: 1.4, vr: 4 + r() * 8, flut: 1 }); } }
}
/* ---------- týmová fotka mistrů: černá stěna „MISTR ČESKÉ REPUBLIKY“ se sponzory, velký pohár za finále
   a před týmem na zemi i pohár za základní část, ale jen když ji mistr vyhrál ---------- */
var CUP_SPONZORI = [["LIMOŇÁDA KAPKA", "#0b6fb8"], ["BUKOVKA UZENINY", "#b91c1c"], ["GUMOKOL PNEU", "#fb923c"], ["BANKA POD POLŠTÁŘ", "#3b82f6"], ["KLADIVOSTAV", "#facc15"], ["RYCHLOŠNEK KURÝR", "#22c55e"], ["SÁDROVKA & SYN", "#94a3b8"], ["MÍČEK TV", "#e11d48"]];
function cupSezona() { let y = parseInt(db.seasonYear, 10) || 1; if (y < 1900) { const d = new Date(); y = d.getFullYear() - (d.getMonth() < 6 ? 1 : 0) + y - 1; } return y + "/" + String((y + 1) % 100).padStart(2, "0"); }      // sezóna 1 = letošní ročník, další roky navazují
function cupStena(C, tn) {      // nízká černá cedule jako na skutečné fotce mistrů: velké MISTR, zlaté linky a jiskry, sponzoři po stranách
    const W = 2048, H = 400, cv = canvas(W, H), c = cv.getContext("2d"), t = tex(cv), FN = '"Bebas Neue",Oswald,"Arial Narrow",sans-serif', bw = new Image(), lg = new Image();
    const kresli = () => {
        c.fillStyle = "#0b0b0e"; c.fillRect(0, 0, W, H); const v = c.createRadialGradient(W / 2, H / 2, 60, W / 2, H / 2, W * 0.55); v.addColorStop(0, "rgba(40,36,30,.55)"); v.addColorStop(1, "rgba(0,0,0,0)"); c.fillStyle = v; c.fillRect(0, 0, W, H);
        const r = rng(77); for (let i = 0; i < 120; i++) { const x = r() * W, y = r() * H, s = r() < 0.12 ? 2 + r() * 2 : 0.7 + r() * 1.2, a = 0.25 + r() * 0.6; c.fillStyle = "rgba(255,214,120," + a.toFixed(2) + ")"; c.beginPath(); c.arc(x, y, s, 0, 6.3); c.fill(); if (s > 2.6) { c.strokeStyle = "rgba(255,226,150," + (a * 0.6).toFixed(2) + ")"; c.lineWidth = 1; c.beginPath(); c.moveTo(x - s * 3, y); c.lineTo(x + s * 3, y); c.moveTo(x, y - s * 3); c.lineTo(x, y + s * 3); c.stroke(); } }
        const zl = (x, y, w) => { const g = c.createLinearGradient(x, 0, x + w, 0); g.addColorStop(0, "rgba(212,160,60,0)"); g.addColorStop(0.5, "#e2b04a"); g.addColorStop(1, "rgba(212,160,60,0)"); c.fillStyle = g; c.fillRect(x, y, w, 4); };
        const A1 = C.lg === 2 ? "VÍTĚZ" : "MISTR", A2 = C.lg === 2 ? "1. LIGY" : "ČESKÉ REPUBLIKY"; c.textAlign = "center"; c.textBaseline = "alphabetic";
        if (lg.complete && lg.naturalWidth) { const z = 54 / Math.max(lg.naturalWidth, lg.naturalHeight); c.drawImage(lg, W / 2 - lg.naturalWidth * z / 2, 10, lg.naturalWidth * z, lg.naturalHeight * z); } zl(W / 2 - 400, 36, 320); zl(W / 2 + 80, 36, 320);
        const mg = c.createLinearGradient(0, 80, 0, 260); mg.addColorStop(0, "#ffffff"); mg.addColorStop(1, "#cfd3da"); c.fillStyle = mg; c.font = "220px " + FN; c.shadowColor = "rgba(0,0,0,.6)"; c.shadowBlur = 14; c.fillText(A1, W / 2, 262); c.shadowBlur = 0;
        c.fillStyle = "#f3f4f6"; c.font = "58px " + FN; c.fillText(A2, W / 2, 322); zl(W / 2 - 380, 302, 120); zl(W / 2 + 260, 302, 120); c.fillStyle = "#e2b04a"; c.font = "54px " + FN; c.fillText(cupSezona(), W / 2, 380);
        const sp = (x, y, q) => { c.textAlign = "left"; c.textBaseline = "middle"; c.font = "38px " + FN; c.fillStyle = q[1]; c.beginPath(); c.roundRect(x, y - 16, 32, 32, 7); c.fill(); c.fillStyle = "#f3f4f6"; c.fillText(q[0], x + 46, y + 2); };
        [[0, 80], [2, 170], [4, 260]].forEach(([i, y]) => sp(70, y, CUP_SPONZORI[i])); [[1, 130], [3, 220], [6, 310]].forEach(([i, y]) => sp(1560, y, CUP_SPONZORI[i]));
        if (bw.complete && bw.naturalWidth) [[90, 300], [1820, 22]].forEach(([x, y]) => { c.save(); c.beginPath(); c.roundRect(x, y, 80, 80, 12); c.clip(); c.drawImage(bw, x, y, 80, 80); c.restore(); });
        c.strokeStyle = "rgba(226,176,74,.35)"; c.lineWidth = 4; c.strokeRect(8, 8, W - 16, H - 16); t.needsUpdate = true;
    };
    bw.onload = lg.onload = kresli; bw.src = "loga/bedrwood.webp"; lg.src = db.teams[tn].logo || ""; kresli(); if (document.fonts) document.fonts.ready.then(kresli); return t;
}function cupFoto(A, C, tb, hold) {
    if (!R.cupW) { const g = R.cupW = new T.Group(), m = R.cupWm = new T.MeshStandardMaterial({ roughness: 0.7 }), w = new T.Mesh(new T.PlaneGeometry(3.3, 0.645), m), al = new T.MeshStandardMaterial({ color: "#14171c", roughness: 0.5 }); w.position.y = 0.34; w.rotation.x = -0.1; w.castShadow = w.receiveShadow = true; g.add(w); const bk = new T.Mesh(new T.BoxGeometry(3.3, 0.645, 0.02), al); bk.position.set(0, 0.34, -0.012); bk.rotation.x = -0.1; g.add(bk); g.visible = false;      /* cedule stojí na zemi před hráči jako na skutečné fotce */
        R.med = [0, 1, 2].map(() => { const q = new T.Group(), gd = new T.MeshStandardMaterial({ color: "#e8b83a", metalness: 1, roughness: 0.22, envMap: R.env || (R.env = hallEnv()) }), d = new T.Mesh(new T.CylinderGeometry(0.04, 0.04, 0.008, 28), gd), sk = canvas(8, 64), sq = sk.getContext("2d"); ["#d81e2c", "#ffffff", "#1d4ed8"].forEach((c, i) => { sq.fillStyle = c; sq.fillRect(i * 8 / 3, 0, 8 / 3 + 1, 64); }); d.rotation.x = Math.PI / 2; const rb = new T.Mesh(new T.PlaneGeometry(0.03, 1).translate(0, 0.5, 0), new T.MeshStandardMaterial({ map: tex(sk), side: T.DoubleSide, roughness: 0.8 })); q.add(d, rb); q.rb = rb; q.visible = false; R.scene.add(q); return q; }); R.scene.add(g); R.cup2 = R.cups[1].clone(); R.cup2.visible = false; R.scene.add(R.cup2); }
    if (R.cupWK !== C) { R.cupWK = C; if (R.cupWm.map) R.cupWm.map.dispose(); R.cupWm.map = cupStena(C, A.teams[C.ti]); R.cupWm.needsUpdate = true; }
    const zc = !!C.zc && C.lg !== 2, p5 = C.ph === 5; R.cupW.visible = p5; R.cup2.visible = zc && C.ph >= 4; const grp = p5 && C.grp ? C.grp[C.gi] : []; R.med.forEach((q, i) => { q.visible = !!grp[i]; }); if (!R.cup2.visible && !p5) return;
    const b = toWorld(C.x, C.y + 14); R.cupW.position.set(tb.x, 0, b.z);
    if (p5) { R.cup.position.set(tb.x + (zc ? -0.82 : 0.78), 0, b.z + 0.34); R.cup.rotation.y = 0.15; R.cup2.position.set(tb.x + 0.88, 0, b.z + 0.3); R.cup2.rotation.y = -0.2; R.cup2.scale.setScalar(1.05);      /* velký pohár za finále, vedle menší za základní část */
        grp.forEach((o, i) => { const f = R.figs.get(o), q = R.med[i]; if (!f) return; f.g.updateMatrixWorld(true); const hl = f.bones[BI.hed].getWorldPosition(new T.Vector3()), a = f.bones[BI.haR].getWorldPosition(new T.Vector3()), c = f.bones[BI.haL].getWorldPosition(new T.Vector3()), ruka = o.act && o.act.k === "medaile", p = ruka ? a.add(c).multiplyScalar(0.5).add(new T.Vector3(0, 0.02, 0.05)) : hl.clone().add(new T.Vector3(0, -0.36, 0.13)), nk = hl.clone().add(new T.Vector3(0, -0.17, 0.03)); q.position.copy(p); q.rotation.set(0, 0, 0); const d = nk.clone().sub(p), L = d.length(); q.rb.scale.y = L; q.rb.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()); });
    } else { const f = toWorld(C.x, C.y + 24); R.cup2.position.set(f.x, 0, f.z); R.cup2.rotation.y = 0; R.cup2.scale.setScalar(1); }
}function cupHud(A) {
    const E = R.sh, C = A.state === "cup" ? A.cup : null, k = C ? C.t < 0.6 ? 0 : C.ph < 2 ? 1 : C.ph < 4 ? 2 : 3 : 0; if (E.cp !== k) { E.cp = k; E.cup.className = "a3-cup" + (k ? " on k" + k : ""); E.cup.textContent = ""; if (k) {
        const tn = A.teams[C.ti], col = teamCol(A.colors[C.ti]), im = document.createElement("img"), bx = document.createElement("div"), add = (t, x) => { const e = document.createElement(t); e.textContent = x; bx.append(e); }; im.alt = ""; im.onerror = () => im.remove(); im.src = db.teams[tn].logo || ""; add("small", k === 1 ? "PŘEDÁNÍ POHÁRU" : (C.lg === 2 ? "VÍTĚZ 1. LIGY" : "MISTR EXTRALIGY") + " · SEZÓNA " + db.seasonYear); add("b", k === 1 ? (C.lg === 2 ? "1. LIGA" : "FINÁLE EXTRALIGY") : tn); if (k === 2) add("small", "kapitán " + C.cap.p.n); bx.style.borderColor = col; E.cup.append(im, bx); } }
    const ph = C && C.ph >= 4 ? 1 : 0; if (E.ph !== ph) { E.ph = ph; E.photo.style.display = ph ? "block" : "none"; } if (ph) { const s = C.shot ? Math.max(0, 1 - (C.t - C.shot) * 2.6) : 0; E.photo.style.background = "rgba(255,255,255," + (s * 0.9).toFixed(3) + ")"; }
}

/* ---------- trénink: kužely, cíle v brance, prázdná hala ---------- */
function buildTrain() {
    const g = R.trn = new T.Group(); g.visible = false; R.scene.add(g); const cone = new T.LatheGeometry([[0.17, 0], [0.17, 0.02], [0.115, 0.025], [0.026, 0.4], [0, 0.4]].map(p => new T.Vector2(p[0], p[1])), 20), cm = new T.MeshStandardMaterial({ color: "#ff6a13", roughness: 0.5 }), wm = new T.MeshStandardMaterial({ color: "#f8fafc", roughness: 0.5 }), ringG = new T.CylinderGeometry(0.066, 0.083, 0.08, 20, 1, true).translate(0, 0.2, 0);
    R.cones = Array.from({ length: 12 }, () => { const q = new T.Group(), a = new T.Mesh(cone, cm), b = new T.Mesh(ringG, wm); a.castShadow = true; q.add(a, b); g.add(q); return q; });
    const cv = canvas(256, 256), c = cv.getContext("2d"); [[126, "#f8fafc"], [112, "#dc2626"], [82, "#f8fafc"], [54, "#dc2626"], [25, "#fde047"]].forEach(([r, col]) => { c.fillStyle = col; c.beginPath(); c.arc(128, 128, r, 0, 7); c.fill(); }); const t1 = tex(cv);
    R.tgts = [0, 1, 2, 3].map(() => { const m = new T.Mesh(new T.CircleGeometry(0.23, 40).rotateY(-Math.PI / 2), new T.MeshBasicMaterial({ map: t1, transparent: true, side: T.DoubleSide })); g.add(m); return m; });
}
/* ---------- Ball Ones: mantinel, který odděluje třetinu hřiště ---------- */
function onesWall(A) {
    const on = !!(A.train && A.train.ones); if (!R.oneW) {
        if (!on) return; const g = R.oneW = new T.Group(), L = 2 * HZ - 0.3, cv = canvas(2048, 80), c = cv.getContext("2d"); R.scene.add(g);
        c.fillStyle = "#0b1730"; c.fillRect(0, 0, 2048, 80); c.fillStyle = "#ff6a13"; c.fillRect(0, 70, 2048, 10); c.font = "58px " + FN; c.textBaseline = "middle"; c.textAlign = "center"; for (let i = 0; i < 6; i++) { c.fillStyle = i % 2 ? "#ffffff" : "#fbbf24"; c.fillText(i % 2 ? "1 V 1 V 1" : "BALL ONES", 171 + i * 341, 38); }
        const t = tex(cv), face = new T.MeshStandardMaterial({ map: t, roughness: 0.45 }), side = new T.MeshStandardMaterial({ color: "#0b1730", roughness: 0.5 }), cap = new T.MeshStandardMaterial({ color: "#ff6a13", roughness: 0.4 });
        const b = new T.Mesh(new T.BoxGeometry(0.12, 1, L), [face, face, side, side, side, side]); b.position.y = 0.5; b.castShadow = b.receiveShadow = true; const p = new T.Mesh(new T.BoxGeometry(0.2, 0.07, L), cap); p.position.y = 1.02; g.add(b, p); g.position.x = (ONES_XL - ARC.CX) * S;
    }
    R.oneW.visible = on;
}
function updateTrain(A, dt) { onesWall(A);
    const K = A.train, on = !!K && A.state !== "cup" && A.state !== "intro"; if (R.trE !== !!K) { R.trE = !!K; Object.values(R.stands).forEach(s => { if (s.pe) s.pe.visible = !K || !!K.ones || !!K.as; }); R.cubeKey = R.ledKey = ""; }
    if (!R.trn) { if (!on) return; buildTrain(); } R.trn.visible = on; if (!on) return;
    const G = K.cn || K.gates || []; R.cones.forEach((q, i) => { const n = i >> 1, p = G[n]; q.visible = !!p; if (!p) return; const w = toWorld(p.x, p.y + (i % 2 ? 1 : -1) * p.h); q.position.set(w.x, 0, w.z); });
    R.tgts.forEach((m, i) => { const t = K.tg && K.tg[i]; m.visible = !!t && (!t.hit || A.time - t.hit < 0.45); if (!t) return; const e = t.hit ? (A.time - t.hit) / 0.45 : 0; m.position.set(GLX - 0.03 - e * 0.5, (t.hi ? 0.94 : 0.27) + e * 0.35, t.s * 0.63); m.rotation.set(0, 0, 0); m.scale.setScalar(1 + e * 0.9); m.material.opacity = 1 - e;
        if (t.hit && !t.fx) { t.fx = 1; for (let k = 0; k < 34; k++) fxAdd(k % 2 ? 2 : 0, m.position.x, m.position.y, m.position.z, -Math.random() * 3.5, Math.random() * 3.4, (Math.random() - 0.5) * 3.5, 0.045, ["#fde047", "#dc2626", "#ffffff"][k % 3], 0.9, { g: 7, dr: 1, vr: 8 }); } });
}
function markTrain(A) {      // branky slalomu a čára, zpoza které se střílí
    const K = A.train; if (!K || A.state === "cup" || A.state === "intro") return; const pul = 0.5 + 0.5 * Math.sin(A.time * 6);
    (K.gates || []).forEach((p, i) => { const s = i < K.gi ? 2 : i === K.gi ? 1 : 0; dash(p.x, p.y - p.h + 5, p.x, p.y + p.h - 5, s === 2 ? "#22c55e" : s ? "#fde047" : "#94a3b8", s === 1 ? 0.6 + 0.4 * pul : 0.45); if (s === 1) mark(p.x, p.y, 13 + 3 * pul, "#fde047", 0.9, { w: 0.16, fill: 0.2 }); });
    (K.segs || []).forEach((g, i) => { const s = i < K.si ? 2 : i === K.si ? 1 : 0; dash(g.x1, g.y1, g.x2, g.y2, s === 2 ? "#22c55e" : s ? "#fde047" : "#94a3b8", s === 1 ? 0.6 + 0.4 * pul : 0.4); });
    if (K.mode === "targets" || K.mode === "tvrda") mark(ARC.GR, ARC.CY, K.line, "#38bdf8", 0.55, { w: 0.018 });
}

/* ---------- stav pro záznam gólu ----------
   Hra si do záznamu ukládá jen polohy. Švihy, pády a výšku míčku si proto 3D pamatuje samo, podle snímku záznamu. */
// sprint s hokejkou v jedné ruce; jakmile hráč kvedlá, vezme ji zase do obou
function sprOf(o) { const D = R.drb; return (o.spr || 0) * (D && D.o === o ? 1 - smooth((D.hk || 0) * 3) : 1); }
function readState(o) { return { swT: o.swT || 0, swD: o.swD || 0.34, swA: o.swA || 1, fl: o.fall || 0, dir: o.fallDir || 1, hit: o.hitT > 0, stun: o.stun > 0, fool: !o.goalie && o.fool > 0, spr: sprOf(o) * (1 - (o.bk || 0)), bk: o.bk || 0, trk: o.trk ? { k: o.trk.k, u: clamp(o.trk.t / o.trk.d, 0, 1), sd: o.trk.sd } : null }; }
function recordMeta(A) {
    if (A.state !== "play" && A.state !== "so") return; const fr = A.rec && A.rec[A.rec.length - 1]; if (!fr || R.meta.has(fr)) return;
    const m = new Map(); A.T.forEach(TT => TT.sk.forEach(s => { if (s.swT > 0 || s.fall > 0 || s.hitT > 0 || s.trk || s.fool > 0 || s.spr > 0.02) m.set(s, readState(s)); })); const D = R.drb || {}; R.meta.set(fr, { m, y: R.ballPos.y, ox: D.off ? D.off.x : 0, oz: D.off ? D.off.z : 0, ph: D.ph, w: D.w, o: A.puck.owner && !A.puck.owner.goalie ? A.puck.owner : null });
}
function replayMeta(A) { const r = A.rp; if (!r) return null; const i = clamp(Math.floor(A.rpT * 30), 0, r.frames.length - 1); const a = R.meta.get(r.frames[i]), b = R.meta.get(r.frames[i + 1]); if (!a || !b) return a || null;
    const k = clamp(A.rpT * 30 - i, 0, 1), L = n => (a[n] || 0) + ((b[n] || 0) - (a[n] || 0)) * k; return { m: a.m, o: a.o, w: a.w, y: L("y"), ox: L("ox"), oz: L("oz"), ph: a.o === b.o ? L("ph") : a.ph }; }      // plynule i ve zpomalení

function updateFigs(A, dt) {
    R.m4 = R.m4 || new T.Matrix4(); R.q4 = R.q4 || new T.Quaternion(); R.vz = R.vz || new T.Vector3(0, 0, 1); const seen = new Set(), paused = A.state === "pause", rep = A.state === "replay" ? replayMeta(A) : null;
    const rs = A.state === "replay" && A.rp && A.rp.ps, put = (o, kit, kind, ti, pl) => {
        seen.add(o); let f = R.figs.get(o), fresh = false; if (!f) { R.figs.set(o, f = makeFig(o, kit, kind, ti)); fresh = true; } else if (f.p !== (pl || o.p)) dress(f, pl && pl !== o.p ? { p: pl, x: o.x } : o);      // v sestřihu hraje ten, kdo tam tehdy byl
        f.g.visible = !(A.state === "walk" && kind !== "r" && o.y < ARC.Y0 + 9); if (paused && !fresh) return; const over = A.state === "end" || A.state === "stars" || A.state === "stats", res = ti === undefined ? 0 : A.score[ti] - A.score[1 - ti]; f.force = over && res < 0 ? "sad" : null;
        const p = kind === "g" ? o : roundCorner(o.x, o.y, 12), w = toWorld(p.x, p.y); let a = -Math.atan2(o.fy, o.fx);
        if (kind === "g" && ti !== undefined && A.T[ti] && /^(play|so|faceoff|replay|goal|stop)$/.test(A.state) && !(o.celeb > 0 || o.cel > 0 || o.cel2 > 0)) {      // brankář vždy čelem k míčku, nejvýš bokem (nikdy zády ke hřišti); když je míček v brance, zůstane čelem do hřiště
            const dg = A.T[ti].dir, bx = (A.puck.x - o.x) * dg, by = A.puck.y - o.y, sit = A.puck.goalIn || (bx < -2 && Math.abs(A.puck.y - ARC.CY) < ARC.GH + 8), r = Math.hypot(bx, by) < 4 || sit ? 0 : clamp(Math.atan2(by, Math.max(bx, 0.001)), -1.3, 1.3); a = -Math.atan2(Math.sin(r), dg * Math.cos(r));
        }
        if (f.ang === null) f.ang = a; let d = a - f.ang; d = Math.atan2(Math.sin(d), Math.cos(d)); f.ang += d * (1 - Math.exp(-13 * dt));
        const jump = fresh || Math.hypot(w.x - f.x, w.z - f.z) > 1.2; if (jump) { f.vx = f.vz = 0; f.B = null; } else if (dt > 0.001) { f.vx = damp(f.vx, (w.x - f.x) / dt, 14, dt); f.vz = damp(f.vz, (w.z - f.z) / dt, 14, dt); }
        f.x = w.x; f.z = w.z;
        const st = A.state === "replay" ? (rep && rep.m.get(o) || { swT: 0, fl: 0 }) : readState(o), wd = A.wd && A.wd[o.ti]; st.wind = wd && wd.s === o && A.state !== "replay" ? clamp((wd.t - 0.06) / 0.6, 0.05, 1) : 0;
        st.cel = A.state !== "replay" && (o.celeb > 0 || o.cel2 > 0 || o.cel > 0 || (over && res > 0) || (kind === "g" && A.state === "walk" && o.act && o.act.k === "salute")); if (st.trk && st.trk.k === "fake") st.wind = 0.85 * Math.sin(Math.PI * Math.min(1, st.trk.u * 1.2)); f.yaw = spinYaw(st);
        const fl = st.fl > 0 ? clamp(Math.min((0.9 - st.fl) / 0.2, st.fl / 0.3), 0, 1) : 0; f.fall = st.fall = damp(f.fall, smooth(fl), 18, dt); if (st.dir) f.fdir = st.dir;
        const gp = kind === "g" ? goalieShift(f, o, A, w) : w; f.g.position.set(gp.x, f.fall * 0.17, gp.z); f.g.rotation.set(0, f.ang + f.yaw, 0); animate(f, o, A, st, Math.max(dt, 0.001)); if (kind !== "r") { const q = A.state === "cup" ? 0.001 : 1; f.bones[BI.stk].scale.setScalar(q); f.bones[BI.bld].scale.setScalar(q); }      // u poháru mají volné ruce
        if (f.fall > 0.01) { f.g.rotateZ(f.fall * 1.42 * (f.fdir > 0 ? 1 : -1)); f.g.rotateY(f.fall * 0.35); }   // na záda, nebo dopředu
    };
    if (rs) rs.forEach((p, o) => { if (!(o.goalie && o.y > ARC.Y1 + 30)) put(o, A.colors[o.ti], o.goalie ? "g" : "p", o.ti, p); });
    else A.T.forEach((TT, ti) => { if (!TT.pulled) put(TT.g, A.colors[ti], "g", ti); TT.sk.forEach(s => { const v = s.vt === undefined ? ti : s.vt; put(s, A.colors[v], "p", v); }); });
    // vyloučený hráč sedí na trestné lavici
    A.T.forEach((TT, ti) => TT.box.forEach((o, i) => { if (seen.has(o)) return; seen.add(o); let f = R.figs.get(o); if (!f) R.figs.set(o, f = makeFig(o, A.colors[ti], "p", ti)); else if (f.p !== o.p) dress(f, o); f.g.visible = true; if (paused) return; f.force = "sit"; seat(f, BX(ti) * (0.85 + i * 0.85), BY, BZ - 0.02, -Math.PI / 2); animate(f, o, A, { swT: 0, fl: 0, fall: 0, wind: 0 }, Math.max(dt, 0.001)); }));
    const wu = A.state === "walk" && A.walk && A.walk.t < 0 ? A.walk : null; if (wu && wu.ex) { let mk = 0; wu.ex.forEach(o => { if (R.figs.has(o) || !mk++) put(o, A.colors[o.ti], "p", o.ti); }); R.wex = wu.ex; }
    else if (R.wex) { R.wex.forEach(o => { const f = R.figs.get(o); if (f) { dropFig(f); R.figs.delete(o); } }); R.wex = null; }
    if (A.state === "cup" && A.cup) A.cup.ex.forEach(o => put(o, A.colors[o.ti], "p", o.ti));
    krivanPreStep(A, wu, dt, paused);
    if (A.refs && A.state !== "replay" && A.state !== "cup" && !A.train) A.refs.forEach(r => put(r, { body: "#f4f6fa", yoke: "#f4f6fa", pants: "#0b1220", socks: "#0b1220", trim: "#0b1220" }, "r"));
    R.figs.forEach((f, o) => { if (seen.has(o)) return; f.g.visible = false; if (A.train && A.train.as && !o.goalie) { dropFig(f); R.figs.delete(o); } });      // All-Star: závodník, který už běžel, se uvolní z paměti
}

/* =====================================================================
   KAMERY
   0 = za hráčem, 1 = boční TV, 2 = shora. Mimo hru krouží halou, při replayi je u mantinelu.
   ===================================================================== */
// opakovaný záběr má tři části: od mantinelu, za střelcem a zpomalený detail u branky (pokaždé z jiného místa)
function repShot(A) {
    const r = A.rp, n = r.frames.length, f = A.rpT * 30; if (r.zz && window.zzKamera) return zzKamera(A); if (!r._cam) { R.repN = (R.repN || 0) + 1; r._cam = ["rep5", "rep3", "rep4"][R.repN % 3]; }
    if (r.tv && /^(hit|klicka|combo)$/.test(r.kind)) return f < n * 0.45 ? "rep1" : "rep2"; if (A.best) return f > n - 26 ? r._cam : A.best.i % 2 ? "rep2" : "rep1";
    return f > n - 26 ? r._cam : f > n - 70 && n > 90 ? "rep2" : "rep1";
}
/* ---------- Pavel Křivan: moderátor a kameraman Bedrwood Studia ----------
   Stylizovaná postava (žádná fotka): kulatý obličej, krátké hnědé vousy a vlasy, vždy v obleku a s mikrofonem.
   Používá ho All-Star (rozhovory), galavečery (moderuje) a předzápasové záběry (staví kameru na tribuně). */
var KRIVAN = { n: "Pavel Křivan", hairFix: { fix: 1, col: "#6e5a46", top: 0.0021, side: 0.0015, len: 0, line: [0.7, 0.74, 0.79, 0.84, 0.88, 0.9, 0.9, 0.9, 0.88, 0.84, 0.79, 0.74, 0.7] }, lk: { skin: "#eec39d", hair: "#6e5a46", beard: 3, eye: "#5b4028", tall: 0.985, hand: 1 } };
function arcKrivanKit() { return { suit: 1, coach: 1, body: "#1d2740", yoke: "#1d2740", pants: "#1d2740", socks: "#1d2740", kl: "#141b2d", trim: "#2563eb" }; }
function arcBwTex() { if (!R.bwTex) { R.bwTex = new T.TextureLoader().load("loga/bedrwood.webp"); R.bwTex.colorSpace = T.SRGBColorSpace; } return R.bwTex; }
function arcMic() {      // ruční mikrofon s kostkou Bedrwood
    const g = new T.Group(), dk = new T.MeshStandardMaterial({ color: "#11151f", roughness: 0.5 }), gr = new T.MeshStandardMaterial({ color: "#a3acb6", roughness: 0.35, metalness: 0.6 }), lm = new T.MeshStandardMaterial({ map: arcBwTex(), roughness: 0.6 });
    const st = new T.Mesh(new T.CylinderGeometry(0.014, 0.011, 0.2, 12), dk), hd = new T.Mesh(new T.SphereGeometry(0.036, 16, 12), gr), cb = new T.Mesh(new T.BoxGeometry(0.07, 0.056, 0.07), [lm, lm, dk, dk, lm, lm]); hd.position.y = 0.125; cb.position.y = 0.06; g.add(st, hd, cb); return g;
}
function krivanFig(o) { if (!R.suitGeo && window.gvOblek) { R.suitGeo = gvOblek; R.suitTex = gvLatka; } const f = makeFig(o, arcKrivanKit(), "s"); f.helm.visible = false; return f; }
function krivanVlasy(f) { if (f && f.hm && f.hm.hair) f.hm.hair.color.set(KRIVAN.lk.hair); }      // na fotce má kšiltovku, vlasy má ve skutečnosti krátké
// zaoblený kvádr (vytažený zaoblený obdélník se zkosením)
function bwRBox(w, h, d, r) { const sh = new T.Shape(), x = -d / 2 + r, y = -h / 2 + r, W = d - 2 * r, H = h - 2 * r; sh.moveTo(x, y - r); sh.lineTo(x + W, y - r); sh.quadraticCurveTo(x + W + r, y - r, x + W + r, y); sh.lineTo(x + W + r, y + H); sh.quadraticCurveTo(x + W + r, y + H + r, x + W, y + H + r); sh.lineTo(x, y + H + r); sh.quadraticCurveTo(x - r, y + H + r, x - r, y + H); sh.lineTo(x - r, y); sh.quadraticCurveTo(x - r, y - r, x, y - r);
    const b = Math.min(r * 0.6, 0.012), G = new T.ExtrudeGeometry(sh, { depth: w - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 3, curveSegments: 6 }); G.translate(0, 0, -(w - 2 * b) / 2); G.rotateY(-Math.PI / 2); return G; }
// nálepka s logem Bedrwood: zaoblené rohy, tenký světlý okraj, lesk jako fólie
function bwDecalMat() {
    if (R.bwDec) return R.bwDec; const c = canvas(256, 256), q = c.getContext("2d"), t = tex(c), m = R.bwDec = new T.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.28, metalness: 0.05 }), im = new Image();
    im.onload = () => { q.clearRect(0, 0, 256, 256); q.save(); q.beginPath(); q.roundRect(6, 6, 244, 244, 34); q.clip(); q.drawImage(im, 0, 0, 256, 256); const gl = q.createLinearGradient(0, 0, 256, 256); gl.addColorStop(0, "rgba(255,255,255,.22)"); gl.addColorStop(0.45, "rgba(255,255,255,0)"); q.fillStyle = gl; q.fillRect(0, 0, 256, 256); q.restore(); q.lineWidth = 5; q.strokeStyle = "rgba(255,255,255,.85)"; q.beginPath(); q.roundRect(6, 6, 244, 244, 34); q.stroke(); t.needsUpdate = true; }; im.src = "loga/bedrwood.webp"; return m;
}
// moderní vysílací kamera Bedrwood na stativu s hydraulickou hlavou; vrací otočnou hlavu a místo pro ruku na páce
function bwKamera(tp) {
    const M = (c, r, m, e) => new T.MeshStandardMaterial({ color: c, roughness: r, metalness: m || 0, emissive: e || "#000000" }), body = M("#2b313b", 0.38, 0.35), dk = M("#121519", 0.5, 0.2), rub = M("#1a1c20", 0.85), al = M("#b9c2cc", 0.28, 0.85), cf = M("#23272e", 0.32, 0.5);
    const add = (geo, m, px, py, pz, pa, rx, ry, rz) => { const o = new T.Mesh(geo, m); o.position.set(px, py, pz); o.rotation.set(rx || 0, ry || 0, rz || 0); o.castShadow = o.receiveShadow = true; pa.add(o); return o; }, cyl = (r1, r2, l, n) => new T.CylinderGeometry(r1, r2, l, n || 24);
    // stativ: karbonové nohy s hliníkovými zámky, rozpěrka uprostřed, miska a hydraulická hlava
    for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5, ca = Math.cos(a), sa = Math.sin(a), lg = new T.Group(); lg.position.set(ca * 0.05, 1.2, sa * 0.05); lg.rotation.set(sa * 0.3, 0, -ca * 0.3); tp.add(lg); add(cyl(0.017, 0.017, 0.62, 10), cf, 0, -0.31, 0, lg); add(cyl(0.012, 0.011, 0.62, 10), cf, 0, -0.9, 0, lg); add(cyl(0.021, 0.021, 0.05, 10), al, 0, -0.62, 0, lg); add(new T.SphereGeometry(0.022, 10, 8), rub, 0, -1.22, 0, lg); add(cyl(0.006, 0.006, 0.36, 6), al, -ca * 0.15, -0.62, -sa * 0.15, tp, 0, -a, Math.PI / 2).position.set(ca * 0.13, 0.62, sa * 0.13); }
    add(cyl(0.07, 0.05, 0.06), al, 0, 1.22, 0, tp); add(cyl(0.065, 0.065, 0.07), dk, 0, 1.28, 0, tp);
    const pan = new T.Group(); pan.position.y = 1.32; tp.add(pan); add(new T.BoxGeometry(0.11, 0.025, 0.24), al, 0, 0.012, 0, pan);
    // tělo s pruhem v barvách Bedrwood, ramenní opěrka a boční panel s displejem
    add(bwRBox(0.22, 0.26, 0.5, 0.05), body, 0, 0.16, -0.02, pan); add(bwRBox(0.18, 0.06, 0.24, 0.025), rub, 0, 0.035, -0.14, pan);
    const st = canvas(128, 8), sq = st.getContext("2d"), sg = sq.createLinearGradient(0, 0, 128, 0); sg.addColorStop(0, "#1d4ed8"); sg.addColorStop(1, "#e11d48"); sq.fillStyle = sg; sq.fillRect(0, 0, 128, 8); const sm = new T.MeshStandardMaterial({ map: tex(st), roughness: 0.3, emissive: "#ffffff", emissiveMap: tex(st), emissiveIntensity: 0.35 });
    [-1, 1].forEach(k => { add(new T.PlaneGeometry(0.44, 0.018), sm, k * 0.1125, 0.255, -0.02, pan, 0, k * Math.PI / 2); add(new T.PlaneGeometry(0.17, 0.17), bwDecalMat(), k * 0.1125, 0.14, 0.02, pan, 0, k * Math.PI / 2); });
    add(new T.BoxGeometry(0.006, 0.06, 0.1), M("#0b1220", 0.1, 0, "#0ea5e9"), -0.113, 0.13, -0.19, pan).material.emissiveIntensity = 0.5;
    // objektiv: tubus, dva gumové prstence s drážkami, červený proužek, sluneční clona a sklo s odleskem
    const ln = new T.Group(); ln.position.set(0, 0.155, 0.23); pan.add(ln); const L = (geo, m, zz) => add(geo, m, 0, 0, zz, ln, Math.PI / 2);
    L(cyl(0.078, 0.082, 0.36), dk, 0.18); L(cyl(0.088, 0.088, 0.07, 32), rub, 0.1); L(cyl(0.091, 0.091, 0.012, 32), dk, 0.1); L(cyl(0.088, 0.088, 0.06, 32), rub, 0.24); L(cyl(0.0835, 0.0835, 0.008, 32), M("#dc2626", 0.4), 0.3); L(cyl(0.106, 0.09, 0.07, 32), dk, 0.385);
    add(new T.CircleGeometry(0.074, 32), new T.MeshPhysicalMaterial({ color: "#0d1a33", roughness: 0.02, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0, sheen: 0.4, sheenColor: "#6d28d9", envMap: R.env || (R.env = hallEnv()), envMapIntensity: 1.6 }), 0, 0, 0.405, ln);
    add(new T.BoxGeometry(0.05, 0.075, 0.12), rub, 0.105, -0.01, 0.14, ln, 0, 0, 0);
    // rukojeť nahoře se směrovým mikrofonem a červenou kontrolkou
    add(new T.TorusGeometry(0.1, 0.012, 8, 24, Math.PI), dk, 0, 0.29, -0.04, pan, 0, Math.PI / 2); add(cyl(0.012, 0.012, 0.3, 12), al, 0.0, 0.34, 0.16, pan, Math.PI / 2); add(cyl(0.018, 0.018, 0.12, 12), M("#3f4650", 0.95), 0, 0.34, 0.34, pan, Math.PI / 2);
    const ty = add(new T.BoxGeometry(0.03, 0.016, 0.01), M("#ff2d2d", 0.3, 0, "#ff1a1a"), 0, 0.27, 0.225, pan); ty.material.emissiveIntensity = 2.2;
    // výklopný monitor vlevo vzadu se svítícím obrazem
    const vc = canvas(160, 100), vq = vc.getContext("2d"), vg = vq.createLinearGradient(0, 0, 0, 100); vg.addColorStop(0, "#5b8bd6"); vg.addColorStop(0.55, "#c9d3df"); vg.addColorStop(1, "#8a97a8"); vq.fillStyle = vg; vq.fillRect(0, 0, 160, 100); vq.strokeStyle = "#e11d48"; vq.lineWidth = 3; vq.beginPath(); vq.ellipse(80, 72, 46, 14, 0, 0, 6.3); vq.stroke(); vq.fillStyle = "#ff2d2d"; vq.beginPath(); vq.arc(12, 11, 5, 0, 6.3); vq.fill(); vq.strokeStyle = "rgba(255,255,255,.85)"; vq.lineWidth = 2; vq.strokeRect(6, 4, 148, 92);
    const vf = new T.Group(); vf.position.set(-0.15, 0.25, -0.12); vf.rotation.y = -0.5; pan.add(vf); add(cyl(0.008, 0.008, 0.07, 8), al, 0.035, -0.01, 0, vf, 0, 0, Math.PI / 2); add(bwRBox(0.02, 0.1, 0.15, 0.012), dk, -0.01, 0, 0, vf); const vt = tex(vc); add(new T.PlaneGeometry(0.13, 0.08), new T.MeshBasicMaterial({ map: vt }), -0.021, 0, 0, vf, 0, -Math.PI / 2);
    // páka pro otáčení hlavou, za ni drží Pavel
    const hn = add(cyl(0.014, 0.014, 0.5, 10), al, 0.09, -0.02, -0.4, pan, Math.PI / 2 - 0.4); add(cyl(0.02, 0.02, 0.12, 10), rub, 0.09, -0.115, -0.63, pan, Math.PI / 2 - 0.4); const hp = new T.Object3D(); hp.position.set(0.09, -0.115, -0.63); pan.add(hp);
    return { pan, hp };
}// předzápasový záběr „kam“: Pavel na tribuně u velké kamery na stativu, nastavuje ji a kouká hledáčkem na hřiště
function krivanPreStep(A, W, dt, paused) {
    const s = W && W.pre && W.pre.find(q => q.k === "kam"); let K = R.kriv;
    if (!s) { if (K) { R.scene.remove(K.g); dropFig(K.f); K.hid.forEach(([m, i, M4]) => { m.setMatrixAt(i, M4); m.instanceMatrix.needsUpdate = true; }); R.kriv = null; } return; }
    if (!K) {
        const zs = 1, x = s.sd * 8, z = zs * (HZ + 1.45), y = 0.46, g = new T.Group(), M = (c, r, m) => new T.MeshStandardMaterial({ color: c, roughness: r, metalness: m || 0 }), bl = M("#161a22", 0.42, 0.35), mt = M("#8a96a3", 0.3, 0.75), lm = M("#ffffff", 0.55); lm.map = arcBwTex();
        const box = (w, h, d, m, px, py, pz, pa) => { const b = new T.Mesh(new T.BoxGeometry(w, h, d), m); b.position.set(px, py, pz); b.castShadow = b.receiveShadow = true; (pa || g).add(b); return b; };
        box(2.4, y, 1.5, M("#2b3342", 0.85), x, y / 2, z); box(2.4, 0.03, 0.04, M("#facc15", 0.5), x, y + 0.01, z - zs * 0.74);
        const tp = new T.Group(); tp.position.set(x, y, z - zs * 0.3); tp.rotation.y = zs > 0 ? Math.PI : 0; g.add(tp); const kam = bwKamera(tp), pan = kam.pan, hp = kam.hp;
        const cs = new T.Mesh(bwRBox(0.5, 0.34, 0.36, 0.03), M("#1f242d", 0.5, 0.25)); cs.position.set(x + s.sd * -0.75, y + 0.17, z + zs * 0.25); cs.rotation.y = zs > 0 ? Math.PI : 0; cs.castShadow = cs.receiveShadow = true; g.add(cs); [-1, 1].forEach(k => box(0.52, 0.025, 0.025, mt, 0, k * 0.16, 0.17, cs)); const cl = new T.Mesh(new T.PlaneGeometry(0.22, 0.22), bwDecalMat()); cl.position.set(0, 0, 0.181); cs.add(cl); const mic = arcMic(); mic.rotation.z = Math.PI / 2; mic.position.set(x + s.sd * -0.75, y + 0.365, z + zs * 0.25); g.add(mic);
        R.scene.add(g); const o = { p: KRIVAN, x: ARC.CX + x / S, y: ARC.CY + z / S, vx: 0, vy: 0, fx: 0, fy: -zs, nat: 1, act: null, wl: null }, f = krivanFig(o);
        const hid = [], M4 = new T.Matrix4(), Z0 = new T.Matrix4().makeScale(0, 0, 0), v = new T.Vector3(); R.scene.updateMatrixWorld(true); R.scene.traverse(m => { if (!m.isInstancedMesh || g.children.includes(m)) return; for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, M4); v.setFromMatrixPosition(M4).applyMatrix4(m.matrixWorld); if (Math.abs(v.x - x) < 1.9 && (v.z - z) * zs > -0.9 && (v.z - z) * zs < 1.3 && v.y < 3.2) { hid.push([m, i, M4.clone()]); m.setMatrixAt(i, Z0); m.instanceMatrix.needsUpdate = true; } } });      // kolem kamery volné místo, žádný divák v záběru přes Pavla
        K = R.kriv = { g, f, o, pan, hp, x, y, z, zs, s, hid };
    }
    const f = K.f, o = K.o, u = W.su || 0, kam = W.shot === K.s, t = performance.now() / 1000; f.g.visible = K.g.visible = kam && u < 0.58;      /* přes hledáček kameru ani Pavla nevidíme */
    if (!kam || paused) return; krivanVlasy(f);
    K.pan.rotation.y = u < 0.45 ? Math.sin(t * 1.3) * 0.12 * (1 - u / 0.45) + 0.05 * Math.sin(t * 0.4) : 0.03 * Math.sin(t * 0.6);
    const lean = u > 0.42 ? smooth((u - 0.42) / 0.12) : 0; seat(f, K.x + 0.06 * K.zs, K.y, K.z + K.zs * (0.48 - lean * 0.08), K.zs * Math.PI / 2 + 0.05);
    K.g.updateMatrixWorld(true); f.g.updateWorldMatrix(true, false); o.mic = f.g.worldToLocal(K.hp.getWorldPosition(new T.Vector3()));
    const wv = u > 0.12 && u < 0.42, c = R.cam.position; o.mil = wv ? V(0.2, 1.6 + 0.03 * Math.abs(Math.sin(t * 8)), -0.5 + 0.1 * Math.sin(t * 8)) : null; if (wv) o.mic = null;      // na chvíli se otočí do vysílací kamery a zamává
    o.wl = wv ? { x: ARC.CX + c.x / S, y: ARC.CY + c.z / S, z: c.y } : lean > 0.5 ? { x: ARC.CX + (K.x + K.pan.rotation.y * 4) / S, y: ARC.CY + (K.z - K.zs * 8) / S, z: 1.55 } : { x: ARC.CX + K.x / S, y: ARC.CY + (K.z - K.zs * 0.5) / S, z: 0.9 + 0.5 * lean };
    animate(f, o, A, { swT: 0, fl: 0, fall: 0, wind: 0 }, Math.max(dt, 0.001));
}/* ---------- kamery a grafika předzápasových střihů ---------- */
function preCam(A, W, aim, tall, asp) {
    const s = W.shot, u = W.su, e = smooth(u), d = s.sd, low = R.arena && R.arena.low, k = s.k === "cube" && low ? "crane" : s.k, pos = (x, y, z) => aim.position.set(x, y, z), at = (x, y, z) => aim.lookAt(x, y, z), far = asp < 1 ? 1.35 : 1;
    if (k === "kam") { const K = R.kriv; if (!K) return tall(50, 44); if (u < 0.58) { const v = smooth(u / 0.58); pos(K.x + d * (2.5 - 0.5 * v), K.y + 1.5, K.z - K.zs * (1.25 - 0.1 * v)); at(K.x + d * 0.1, K.y + 1.25, K.z + K.zs * 0.35); return tall(46, 40); } const v = (u - 0.58) / 0.42; pos(K.x, K.y + 1.5, K.zs * (HZ - 0.35)); at(K.x * 0.35 + d * (-4 + 8 * v), 0.6, -K.zs * 2); return tall(30, 28); }
    if (k === "wide") { pos(d * (-17 + 23 * u), 13 - 3 * e, 25 - 2.5 * e); at(d * (-5 + 8 * u), 0.9, -6); return tall(56, 46); }
    if (k === "crane") { pos(d * (2.5 - 3 * u), 1.1 + 4.4 * e, 2.5); at(d * -1.5 * u, 1.9 - 0.5 * e, -15.2); return tall(58, 52); }
    if (k === "low") { pos(d * (-22 + 7 * u), 0.7 + 0.8 * e, 5.6 - 1.8 * u); at(d * 6, 2.1, -11); return tall(56, 50); }
    if (k === "end") { pos(d * (25 - 2 * u), 3.1 + 1.6 * e, -4 + 8 * u); at(d * -10, 1.2, -3 + 3 * u); return tall(58, 50); }
    if (k === "cube") { const a = 0.6 * d + 0.5 * u * d; pos(Math.sin(a) * 9, 1.6 + 1.4 * u, Math.cos(a) * 7.6); at(0, 7.4, 0); return tall(50, 46); }
    if (k === "tifo") { const tf = R.arena && R.arena.tf || (low ? [2.6, -(HZ + 1.75), 0.62, 0] : [2.75, -(HZ + 1.75), 1, 0]), x = s.ti ? 11.8 : -11.8, w = 12 * tf[2]; pos(x + d * (3.2 - 4 * u), tf[0] + 0.4 + 0.9 * e, tf[1] + w * (1.5 - 0.25 * e) * far); at(x, tf[0] + 2.1 * tf[2], tf[1] - 1); return tall(46, 40); }
    if (k === "fans") {
        if (!s.f) { const l = R.flags.list, o = l.filter(q => q.ti === s.ti && q.nm !== "near" && q.i < 5), z = o.length ? o : l; s.f = z[Math.floor(s.r * z.length)] || { x: 0, y: 2.5, z: -HZ - 3, nm: "far" }; }
        const f = s.f, q = (7.8 - 1.3 * e) * far, sl = d * (1.5 - 3 * u), X = f.nm === "left" ? 1 : f.nm === "right" ? -1 : 0; if (X) { pos(f.x + X * q, f.y + 0.9, f.z + sl); at(f.x, f.y - 0.2, f.z - sl * 0.2); } else { pos(f.x + sl, f.y + 0.9, f.z + (f.nm === "near" ? -q : q)); at(f.x - sl * 0.2, f.y - 0.2, f.z); } return tall(42, 38);
    }
    if (k === "warm") {      // záběry z rozstřelby
        const f = R.figs.get(s.q), p = f ? f.g.position : V(0, 0, 0), g = Math.sign(A.T[s.ti].gx - ARC.CX), m = s.m, a = (f && f.ang || 0) + d * (0.95 - 0.5 * e);
        const clr = () => { const c = aim.position; R.figs.forEach(o => { if (o !== f && Math.hypot(o.g.position.x - c.x, o.g.position.z - c.z) < 2.4) o.g.visible = false; }); };      // nikdo nestojí těsně před kamerou
        if (m === "shoot") { const x = (s.e.x - ARC.CX) * S, z = (s.e.y - ARC.CY) * S, sz = z > 0.5 ? -1 : z < -0.5 ? 1 : d; pos(x - g * (3 - 1.6 * e) * far, 1.9, z + sz * 4.4 * far); clr(); at(p.x * 0.6 + g * GLX * 0.4, 0.6, p.z * 0.6); return tall(60, 52); }
        if (m === "lap") { pos(p.x + Math.cos(a) * 4.4 * far, 1.5, p.z - Math.sin(a) * 4.4 * far); clr(); at(p.x, 0.95, p.z); return tall(44, 40); }
        const q = (m === "groin" ? 3.3 : 3.5) * far; pos(p.x + Math.cos(a) * q, m === "groin" ? 0.85 : 1.2, p.z - Math.sin(a) * q); clr(); at(p.x, m === "groin" ? 0.42 : 0.88, p.z); return tall(40, 38);
    }
    const f = R.figs.get(s.q), p = f ? f.g.position : V(0, 0, 0), a = (f && f.ang || 0) + d * (0.5 - 0.42 * e), q = ((s.q.goalie ? 4.3 : 3.7) - 0.5 * e) * (asp < 1 ? 1.2 : 1), dy = s.bar ? 0.04 : 0.1; pos(p.x + Math.cos(a) * q, 1.15 + 0.25 * e, p.z - Math.sin(a) * q); const of = asp > 1 ? s.off || 0 : 0; at(p.x - Math.sin(a) * of, (s.q.goalie ? 0.98 : 1.22) + dy, p.z - Math.cos(a) * of); return tall(38, 36);
}
function preHud(A, W) {      // titulek zápasu a televizní lišta se statistikami
    const E = R.sh, s = W && W.t < 0 ? W.shot : null, sec = s ? W.su * s.d : 0, mk = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; }, pic = (c, src, alt) => { const i = mk("img", c); i.alt = ""; i.onerror = () => { if (alt && !i._f) { i._f = 1; i.src = alt; } else i.remove(); }; i.src = src || ""; return i; };
    if (!E.pre) { if (!s) return; E.pre = mk("div", "a3-pre"); E.bar = mk("div", "a3-bar"); E.walk.parentNode.append(E.pre, E.bar); }
    const vf = !!(s && s.k === "kam" && W.su >= 0.58); if (vf && !E.vf) { E.vf = mk("div", "a3-vf"); E.vf.append(mk("i"), mk("i"), mk("i"), mk("i"), mk("b", "", "● REC"), mk("span"), pic("", "loga/bedrwood.webp")); E.walk.parentNode.append(E.vf); } if (E.vf) { if (E.vf._on !== vf) { E.vf._on = vf; E.vf.classList.toggle("on", vf); } if (vf) { const c = Math.floor(performance.now() / 40); E.vf.children[5].textContent = "BEDRWOOD  00:" + String(Math.floor(c / 1500) % 60).padStart(2, "0") + ":" + String(Math.floor(c / 25) % 60).padStart(2, "0") + ":" + String(c % 25).padStart(2, "0"); } }
    const tl = s && s.title && sec > 0.45 ? s : null, br = s && s.bar && sec > 0.55 ? s : null, rest = s ? s.d - sec : 0;
    if (E.tl !== tl) { E.tl = tl; E.pre.className = "a3-pre"; if (tl) { E.pre.textContent = ""; const H = A.homeTi, nm = i => A.teams[i], row = mk("div", "rw"), tm = i => { const b = mk("div", "tm" + (i === H ? "" : " r")); b.style.setProperty("--c", teamCol(A.colors[i])); b.append(pic("", db.teams[nm(i)].logo), mk("b", "", nm(i))); return b; }; row.append(tm(H), mk("i", "", "VS"), tm(1 - H)); E.pre.append(mk("small", "", arcPreTitle(A)), row, mk("small", "dn", db.teams[nm(H)].abbr === "CZE" ? "ARÉNA PRAHA" : derbyOf(A) ? A.derby.nm : "DIVÁKŮ " + (A.hall ? A.hall.att : "–"))); void E.pre.offsetWidth; E.pre.classList.add("on"); } }
    if (E.br !== br) { E.br = br; E.bar.className = "a3-bar"; if (br) {
        const q = br.q, t = db.teams[A.teams[br.ti]], k = A.colors[br.ti], c = teamCol(k); E.bar.textContent = ""; E.bar.style.setProperty("--c", c); E.bar.style.setProperty("--i", kitLum(c) > 0.5 ? "#0b1220" : "#ffffff"); E.bar.style.setProperty("--t", k.trim && k.trim !== c ? k.trim : "#ffffff");
        const lg = mk("div", "lg"), ph = mk("div", "ph"), mn = mk("div", "mn"), st = mk("div", "st"), nm = mk("div", "nm"), tt = mk("div", "tt", db.playoffStage > 0 ? "PLAY-OFF" : "SEZÓNA"); lg.append(pic("", t.logo)); headPic(ph, formatFileName(q.p.n));
        st.append(tt); arcPreStats(q, br.ti).forEach(([a, b], i) => { const e = mk("div", "c"); e.style.animationDelay = 0.3 + i * 0.09 + "s"; e.append(mk("small", "", a), mk("b", "", b)); st.append(e); });
        nm.append(mk("b", "", "#" + figNum(q)), mk("span", "", String(q.p.n).replace(/ ČR$/, "")), mk("i", "", q.goalie ? "BRANKÁŘ" : q.role === "D" ? "OBRÁNCE" : "ÚTOČNÍK")); mn.append(st, nm, ph); E.bar.append(lg, mn); const sr = arcTvOn() ? arcTvStory(q) : null; if (sr) { arcTvUse(sr); const y = mk("div", "sy"); y.append(mk("i", "", sr.s.stitek), mk("span", "", sr.text)); mn.append(y); } void E.bar.offsetWidth; E.bar.classList.add("on"); } }
    if (br && rest < 0.32 && !W.cut) E.bar.classList.add("off");
    const nx = s && (W.cut ? null : W.pre[W.si + 1]), end = s && W.t > -0.34, go = s && (end || (nx && nx.w && rest < 0.34)); if (go && E.wp !== s) { E.wp = s; wipe(A, end ? W.first : nx.ti); } if (!s) E.wp = null;
}
// z fotky jen hlava po krk, bez pozadí a bez dresu; fotka bez průhlednosti se ořízne do kolečka
function headPic(box, src) {
    const im = new Image(), blank = () => { const o = canvas(296, 300), c = o.getContext("2d"), g = c.createLinearGradient(0, 20, 0, 300); g.addColorStop(0, "#a9b6c6"); g.addColorStop(1, "#5d6b7e"); c.fillStyle = g; c.beginPath(); c.ellipse(148, 134, 90, 114, 0, 0, 7); c.fill(); c.fillRect(100, 210, 96, 90); box.append(o); }; im.alt = ""; im.onerror = () => { if (!im._f && /\.png$/.test(src)) { im._f = 1; im.src = src.replace(/png$/, "jpg"); } else blank(); }; im.src = src; im.onload = () => {
        const k = Math.min(1, 440 / im.naturalWidth), w = Math.round(im.naturalWidth * k), h = Math.round(im.naturalHeight * k), cv = canvas(w, h), c = cv.getContext("2d", { willReadFrequently: true }); c.imageSmoothingQuality = "high"; c.drawImage(im, 0, 0, w, h); let d; try { d = c.getImageData(0, 0, w, h).data; } catch (e) { box.append(im); return; }
        const R0 = []; for (let y = 0; y < h; y++) { let a = -1, b = -1; for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 110) { if (a < 0) a = x; b = x; } R0.push([a, b, a < 0 ? 0 : b - a + 1]); }
        const top = R0.findIndex(r => r[2] > w * 0.05); if (top < 0 || (d[3] > 200 && d[(w - 1) * 4 + 3] > 200)) { im.className = "rd"; box.append(im); return; }
        // od temene dolů: nejširší místo hlavy, ramena = výrazně širší řádek, krk = nejužší řádek mezi nimi
        let hw = 0, wy = top, sh = h - 1; while (sh > top && R0[sh][2] < w * 0.12) sh--; for (let y = top; y <= sh; y++) { const r = R0[y][2]; if (y - top > hw * 0.75 && hw > w * 0.09 && r > hw * 1.2) { sh = y; break; } if (r > hw && y - top < Math.max(hw * 0.82, w * 0.06)) { hw = r; wy = y; } }
        let cut = sh, mn = 1e9; for (let y = Math.max(wy, Math.round(top + hw * 0.95)); y <= sh; y++) if (R0[y][2] <= mn) { mn = R0[y][2]; cut = y; } cut = Math.min(cut, Math.round(top + hw * 1.75), h - 1);
        let a = w, b = 0; for (let y = top; y <= cut; y++) if (R0[y][2]) { a = Math.min(a, R0[y][0]); b = Math.max(b, R0[y][1]); } const H = cut - top + 1, W = Math.min(hw, H * 0.84), q = 244 / Math.sqrt(W * H), mid = (R0[wy][0] + R0[wy][1]) / 2, o = canvas(296, 300), e = o.getContext("2d"); e.imageSmoothingQuality = "high"; e.drawImage(cv, 0, top, w, H, 148 - mid * q, 300 - H * q, w * q, H * q); box.append(o); };      // všechny hlavy stejně velké (podle plochy hlavy) a ve středu
}
/* ---------- živá 3D hlava v kartě: stejná postava, druhá kamera, kreslí se rovnou do výřezu v kartě ---------- */
function tvHead(A) {
    const s = A.state === "tv" ? A.tvS : null, box = s && s.q && document.querySelector(".tv-card .hd"), f = s && s.q && R.figs.get(s.q); if (!box || !f || !f.g.visible || s.t < 0.1) return;
    const cv = R.rn.domElement, a = box.getBoundingClientRect(), b = cv.getBoundingClientRect(); if (a.width < 10 || a.right < b.left) return;
    const kx = R.rn.domElement.width / R.rn.getPixelRatio() / b.width, w = a.width * kx, h = a.height * kx, x = (a.left - b.left) * kx, y = (b.bottom - a.bottom) * kx;
    if (f.tvL !== 1) { f.tvL = 1; } f.g.traverse(o => o.layers.enable(5)); if (!R.tvCam) { R.tvCam = new T.PerspectiveCamera(20, 1, 0.1, 12); R.tvCam.layers.set(5); R.scene.traverse(o => { if (o.isLight) o.layers.enable(5); }); R.tvV = new T.Vector3(); }
    const c = R.tvCam, p = f.bones[BI.hed].getWorldPosition(R.tvV), an = f.ang + Math.sin(s.t * 0.75 - 0.6) * 0.42, d = s.q.goalie ? 2.15 : 2.0, rn = R.rn, bg = R.scene.background, au = rn.shadowMap.autoUpdate, ac = rn.autoClear; c.aspect = w / h; c.position.set(p.x + Math.cos(an) * d, p.y + 0.1, p.z - Math.sin(an) * d); c.lookAt(p.x, p.y + 0.015, p.z); c.updateProjectionMatrix();
    rn.setRenderTarget(null); R.scene.background = null; rn.shadowMap.autoUpdate = false; rn.autoClear = false; rn.setScissorTest(true); rn.setViewport(x, y, w, h); rn.setScissor(x, y, w, h); rn.clearDepth(); rn.render(R.scene, c); rn.setScissorTest(false); rn.setViewport(0, 0, cv.width / rn.getPixelRatio(), cv.height / rn.getPixelRatio()); rn.autoClear = ac; rn.shadowMap.autoUpdate = au; R.scene.background = bg;
}
window.arc3dTvHead = q => !!(window.arc3dOn && arc3dOn() && R.figs && R.figs.get(q)); window.arc3dHeadPic = headPic; window.arc3dTeamCol = teamCol;

function updateCamera(A, dt) {
    const st = A.state, asp = R.w / R.h || 1.6, mode = camMode(), F = R.focus, b = R.ballPos, cam = R.cam, aim = R.aim;
    if (st !== R.pst) { R.pst = st; R.stT = 0; } R.stT += dt; const star = st === "goal" && A.goalCard && R.stT > (A.cele ? ARC_CELE_T : 1.1) && A.T[A.goalCard.ti].sk.find(q => q.p === A.goalCard.p), sf = star && R.figs.get(star);
    const W = st === "walk" ? A.walk : null, C = st === "goal" && !sf && R.stT > 0.45 ? A.cele : null, cf = C && R.figs.get(C.sc), SV = st === "stop" && R.stT > 0.12 && A.stTimer > 1 ? A.svShow : null, sq = SV && (SV.s && A.stTimer < 1.9 ? SV.s : SV.g), qf = sq && R.figs.get(sq);
    const TS = st === "tv" ? A.tvS : null, KS = A.train && A.train.as && A.train.shot || null, kind = KS ? "as" + KS.n : TS ? "tv" + A.tvN : sf ? "hero" : st === "cup" ? "cup" + A.cup.ph : W && W.t < 0 ? "pre" + W.si : W ? "walk" + (W.t < 3.5 ? 0 : W.t < 4.9 ? 1 : W.t < 7.6 ? 2 : W.t < 10.1 ? 3 : 4) : cf ? ((C.k === "glass" || C.k === "ear") && C.at && C.t - C.at < 1.5 && C.t - C.at > 0.1 ? "celx" : "cele") : qf ? (sq.goalie ? "svg" : "svs") : st === "replay" ? repShot(A) : (st === "intro" || st === "period" || st === "stars" || st === "stats" || st === "done") ? "orbit" : "m" + mode;
    R.side = mode === 1 || (mode === 2 && asp > 1);
    const jump = kind !== R.kind;
    if (jump) {
        const soft = R.kind[0] === "m" && kind[0] === "m";      // mezi herními kamerami plynulý přelet, jinak střih
        R.from.p.copy(cam.position); R.from.q.copy(cam.quaternion); R.from.f = cam.fov; R.from.t = soft ? 0 : 1; R.kind = kind;
    }
    const lead = clamp(A.puck.vx * S * 0.16, -2, 2), kk = jump && R.from.t === 1 ? 1e3 : 3.4;
    F.x = damp(F.x, b.x + lead, kk, dt); F.z = damp(F.z, b.z, kk, dt);
    const tall = (h, v) => Math.min(78, Math.max(v, 2 * Math.atan(Math.tan(h * Math.PI / 360) / asp) * 180 / Math.PI));   // aspoň h° na šířku, i na mobilu na výšku
    let fov; aim.up.set(0, 1, 0);
    if (kind === "m1") {
        const hv = A.train && (A.train.hv || A.train.pr) ? 1 : 0, pr = !!(A.train && A.train.pr), x = A.train && A.train.ones ? clamp(F.x, 15, 18.5) : clamp(F.x * (hv ? 0.6 : 1), -21, 21), near = hv ? 0 : clamp((Math.abs(b.x) - 16) / 8, 0, 1), z = clamp(F.z, -11.5, 11.5);
        if (pr) { aim.position.set(0, 12.5, 15.5); fov = tall(56, 48); aim.lookAt(0, 0.3, 0.7); } else {      // přesné přihrávky: všech osm branek je pořád vidět
        aim.position.set(x * 0.92, 10.6, 17.6 + z * 0.62); fov = hv ? tall(64, 50) : tall(37, 34.5 - 4 * near - (st === "goal" ? 4 : 0)); aim.lookAt(x, 0.4, 0.6 + z * 0.7); }      // hřiště je široké 28 m, kamera proto jede i do šířky
    } else if (kind === "m0") {
        // jako v NHL: vysoko a daleko za míčkem, sleduje míček, ne hráče (CAM_NHL nahoře: dal = metry za míčkem, vys = výška, pred = kam před míček se dívá)
        aim.position.set(Math.max(F.x - CAM_NHL.dal, -HX - 7), CAM_NHL.vys, F.z * 0.8); fov = tall(44, 46); aim.lookAt(F.x + CAM_NHL.pred, 0, F.z * 0.88);
        if (A.train && A.train.pr) { aim.position.set(-17.5, 11.5, 0); fov = tall(52, 48); aim.lookAt(-0.8, 0, 0); }      // All-Star přihrávky: vidět je všech osm branek
        else if (A.train && A.train.hv) { const x = F.x * 0.6; aim.position.set(Math.max(x - 17, -HX - 7), 12.5, F.z * 0.5); fov = tall(58, 54); aim.lookAt(x + 1, 0, F.z * 0.6); }      // hvězdy: vidět je větší kus hřiště
        else if (A.train && A.train.as && A.train.mode === "lap") { aim.position.z = F.z * 0.42; fov = tall(50, 48); aim.lookAt(F.x + CAM_NHL.pred, 0, F.z * 0.5); }      // kolo: méně hlediště, víc hřiště
    } else if (kind === "m2") {
        fov = A.train && A.train.pr ? 22 : 34; const t = Math.tan(17 * Math.PI / 180) * 2, needX = 2 * HX + 2.4, needZ = 2 * HZ + 3.2;
        if (asp > 1) { aim.position.set(0, Math.max(needZ / t, needX / (t * asp)), 0); aim.up.set(0, 0, -1); }
        else { aim.position.set(-1.7, Math.max(needX * 1.27 / t, needZ / (t * asp)), 0); aim.up.set(1, 0, 0); }   // na výšku nechá místo pro spodní lištu
        aim.lookAt(aim.position.x, 0, 0);
    } else if (kind === "hero") {       // po gólu detail obličeje střelce, vedle karty (na mobilu pod ní)
        const a = sf.ang - 0.3, hd = sf.bones[BI.hed].getWorldPosition(R.v), d = asp > 1 ? 1.3 : 1.75, vx = Math.cos(a), vz = -Math.sin(a), hy = damp(R.heroY || hd.y, hd.y, 5, dt); R.heroY = hy; fov = 36;
        aim.position.set(clamp(hd.x + vx * d, -HX + 0.3, HX - 0.3), hy + 0.2, clamp(hd.z + vz * d, -HZ + 0.3, HZ - 0.3)); const w = Math.tan(fov * Math.PI / 360) * d;
        if (asp > 1) aim.lookAt(hd.x + vz * w * asp * -0.52, hy + 0.12, hd.z + vx * w * asp * 0.52); else aim.lookAt(hd.x, hy + 0.12 + w * 0.36, hd.z);
    } else if (kind === "cele") {      // oslava: kamera krouží kolem střelce ze strany od středu hřiště
        const p = cf.g.position; if (jump) { R.ca = Math.atan2(-p.z - cf.vz * 0.5, -p.x * 0.5 + cf.vx * 0.9) + (p.z > 0 ? 0.3 : -0.3); if (C.k === "knees") R.ca = Math.atan2(C.sc.fy, C.sc.fx) - 0.42 * Math.sign(p.z * C.sc.fx || 1); R.cx = p.x; R.cz = p.z; } R.ca += dt * 0.22; R.cx = damp(R.cx, p.x + cf.vx * 0.1, 8, dt); R.cz = damp(R.cz, p.z + cf.vz * 0.1, 8, dt);
        const d = asp > 1 ? 3.5 : 4.3; aim.position.set(clamp(R.cx + Math.cos(R.ca) * d, -HX + 0.4, HX - 0.4), 1.25 + 0.12 * R.stT, clamp(R.cz + Math.sin(R.ca) * d, -HZ + 0.4, HZ - 0.4)); fov = tall(40, 42); aim.lookAt(R.cx, 1.0, R.cz);
    } else if (kind === "celx") {      // zpoza plexiskla
        const p = cf.g.position, s = C.side; aim.position.set(p.x + 0.75, 1.75, s * (HZ + 0.95)); fov = tall(54, 62); aim.lookAt(p.x - 0.1, C.k === "glass" ? 1.85 : 1.5, p.z);
    } else if (kind === "svg" || kind === "svs") {      // brankář ukazuje míček, potom zklamaný střelec
        const p = qf.g.position, a = qf.ang + (kind === "svg" ? 0.32 : -0.35), d = (kind === "svg" ? 2.5 : 2.1) * (asp > 1 ? 1 : 1.35) - R.stT * 0.12; aim.position.set(p.x + Math.cos(a) * d, kind === "svg" ? 1.5 : 1.6, p.z - Math.sin(a) * d); fov = tall(38, 42); aim.lookAt(p.x, kind === "svg" ? 1.38 : 1.5, p.z);
    } else if (kind.slice(0, 3) === "cup") {      // předání poháru: pohár, kapitán, oslava dokola, společná fotka
        const C3 = A.cup, t = C3.t, cp = toWorld(C3.x, C3.y), T3 = ARC_CUP_T, i = C3.ph; 
        if (i === 0) { const a = 0.95 - t * 0.2, q = 2.5 - t * 0.2; aim.position.set(cp.x + Math.sin(a) * q, 1.5, cp.z + Math.cos(a) * q); fov = tall(36, 40); aim.lookAt(cp.x, 1.2, cp.z); }
        else if (i === 1) { aim.position.set(cp.x - 1.3, 1.45, cp.z + 3.2); fov = tall(38, 42); aim.lookAt(cp.x + 0.25, 1.35, cp.z - 0.5); }
        else if (i === 2) { const u = t - T3[1], a = -0.5 + u * 0.22; aim.position.set(cp.x + Math.sin(a) * 4.1, 0.95 + u * 0.12, cp.z - 0.8 + Math.cos(a) * 4.1); fov = tall(46, 48); aim.lookAt(cp.x, 1.62, cp.z - 0.9); }
        else if (i === 3) { const u = t - T3[2], a = 0.75 - u * 0.12; aim.position.set(cp.x + 0.6 + Math.sin(a) * 3.4, 1.15, cp.z - 0.8 + Math.cos(a) * 3.4); fov = tall(44, 46); aim.lookAt(cp.x + 0.7, 1.68, cp.z - 0.9); }
        else if (i === 5) { const u = t - T3[4] - C3.gi * (T3[5] - T3[4]) / 3, n = C3.grp[C3.gi].length; fov = tall(n > 2 ? 30 : 27, n > 2 ? 25 : 23); aim.position.set(cp.x + 0.15 - u * 0.03, 1.05, cp.z + 6.4 - u * 0.08); aim.lookAt(cp.x, 0.9, cp.z + 0.2); }
        else { const u = t - T3[3], w = C3.n * S + (asp < 1 ? 0.7 : 1.1), h3 = Math.tan(17 * Math.PI / 180), q = Math.min(Math.max(1.58 / h3, w / (h3 * asp)), 7.4); fov = 2 * Math.atan(Math.max(1.58, w / asp) / q) * 180 / Math.PI; aim.position.set(cp.x, 1.6, cp.z - 0.7 + q - u * 0.07); aim.lookAt(cp.x, 1.3, cp.z - 0.7); }
    } else if (KS) fov = asCam(A, KS, aim, tall, asp) || preCam(A, { shot: KS, su: KS.u }, aim, tall, asp); else if (TS) fov = preCam(A, TS, aim, tall, asp); else if (W && W.t < 0) fov = preCam(A, W, aim, tall, asp); else if (W) {
        const i = +kind[4], ti = i < 2 ? W.first : 1 - W.first, x = -A.T[ti].dir * 118 * S, v = i < 2 ? clamp((W.t - 3.5) / 1.4, 0, 1) : clamp((W.t - 7.6) / 2.5, 0, 1), n = -Math.sign(x);
        if (i === 0 || i === 2) { const q = W.t - (i ? 4.9 : 0); aim.position.set(n * (3.5 - q * 0.22), 1.1 + q * 0.12, -HZ + 8.1 - q * 0.2); fov = tall(44, 44); aim.lookAt(-n * 0.35, 1.62, -HZ + TUN_L); }
        else if (i < 4) { const z = 3.9 - v * (i === 1 ? 4.2 : 6.6); aim.position.set(x + n * 2.5, 1.62, z + 0.7); fov = tall(38, 46); aim.lookAt(x, 1.42, z - 0.35); }
        else { const q = clamp((W.t - 10.1) / 1.9, 0, 1); aim.position.set(0, 1.7 + 2.6 * smooth(q), 8.1); fov = tall(62, 56); aim.lookAt(0, 1.0, -1.2); }
    } else if (kind[0] === "r") {
        const g = A.rp && A.rp.ti === 1 ? -1 : 1, gx = g * GLX, sl = A.rp.zz ? 0 : clamp((A.rpT * 30 - A.rp.frames.length + 26) / 40, 0, 1);
        if (kind === "rep1") { aim.position.set(g * (GLX - 5) + (F.x - g * GLX) * 0.15, 2.5, 7.8); fov = tall(32, 36); aim.lookAt(F.x, 0.7, F.z); }
        else if (kind === "rep2") { const c = clamp(F.x - g * 5.2, -HX + 1, HX - 1); aim.position.set(c, 2.5, clamp(F.z * 1.15 + 0.8, -HZ + 1.2, HZ - 1.2)); fov = tall(36, 42); aim.lookAt(gx, 0.8, F.z * 0.3); }
        else if (kind === "rep3") { aim.position.set(gx + g * 2.35, 2.35 + sl * 0.25, 0.8 - sl * 0.6); fov = tall(48, 50); aim.lookAt(gx - g * 0.9, 0.45, F.z * 0.2); }       // zezadu přes síť
        else if (kind === "rep4") { aim.position.set(gx - g * (3.1 - sl * 0.5), 0.55 + sl * 0.2, 3.5 - sl * 0.4); fov = tall(36, 38); aim.lookAt(gx + g * 0.25, 0.62, 0); }                   // od podlahy z boku
        else { aim.position.set(gx - g * 1.2, 5.4 - sl * 0.7, 0.01); fov = tall(42, 46); aim.lookAt(gx - g * 0.5, 0, 0); aim.up.set(g, 0, 0); aim.lookAt(gx - g * 0.5, 0, 0); }                  // shora nad brankou
    } else {
        const t = A.time * 0.07 + 0.9; aim.position.set(Math.cos(t) * 20, 5 + Math.sin(t * 1.7), Math.sin(t) * 10); fov = tall(40, 50); aim.lookAt(-Math.cos(t) * 5, 3.1, -Math.sin(t) * 4);
    }
    R.from.t = Math.min(1, R.from.t + dt / 0.8); const k = R.from.t * R.from.t * (3 - 2 * R.from.t);
    cam.position.lerpVectors(R.from.p, aim.position, k); cam.quaternion.slerpQuaternions(R.from.q, aim.quaternion, k); cam.fov = R.from.f + (fov - R.from.f) * k; cam.aspect = asp;
    if (A.shake > 0 && st !== "pause") { const s = A.shake * 0.011; cam.position.x += (Math.random() - 0.5) * s; cam.position.y += (Math.random() - 0.5) * s; }
    const ps = TS && TS.q ? R.figs.get(TS.q) : W && W.t < 0 && W.shot.k === "hero" ? R.figs.get(W.shot.q) : null, sb = ps ? ps : kind === "hero" ? sf : kind[0] === "s" ? qf : kind === "cele" || kind === "celx" ? cf : null; if (sb) { const hd = sb.g.position, c = cam.position, dx = hd.x - c.x, dz = hd.z - c.z, L = dx * dx + dz * dz || 1; R.figs.forEach(q => { if (q === sb) return; const p = q.g.position, t = clamp(((p.x - c.x) * dx + (p.z - c.z) * dz) / L, 0, cf ? 0.72 : 0.8); if (Math.hypot(p.x - c.x - dx * t, p.z - c.z - dz * t) < (cf ? 0.7 : 0.85)) q.g.visible = false; }); }       // slavící spoluhráči nesmí zakrýt střelce
    cam.updateProjectionMatrix(); cam.updateMatrixWorld();

    // co stojí kameře v cestě, zprůhlední nebo skryje
    const hide = { near: kind === "m1" || kind === "rep1" || !!(W && W.t < 0 && W.shot.k === "wide") || !!(TS && TS.shot.k === "wide") || !!(KS && KS.k === "wide"), left: kind === "m0" };
    Object.keys(R.boards).forEach(n => {
        const B = R.boards[n]; B.a = damp(B.a, hide[n] ? 0 : 1, 8, dt);
        B.face.opacity = B.top.opacity = 0.2 + 0.8 * B.a; B.post.opacity = 0.06 + 0.94 * B.a; B.glass.opacity = 0.1 * B.a; B.glass.visible = B.a > 0.05;
    });
    Object.keys(R.stands).forEach(n => { R.stands[n].grp.visible = !hide[n]; }); R.lamps.forEach(l => { l.g.visible = !(hide.left && l.d < 0); });
    R.arch.visible = R.arch.visible && kind !== "walk4"; const top = kind === "m2"; R.roof.visible = R.cube.visible = !top && kind !== "rep5"; if (kind === "m0") R.cube.visible = false;      // kamera jezdí ve výšce kostky
if (R.arena && R.arena.low) { R.cube.visible = false; R.roof.visible = cam.position.y < 6.3; R.arena.over.visible = !top; }      // nízká střecha nesmí stínit TV kameře
    // stíny sledují dění, krok po celých texelech, aby neblikaly hrany
    const q = 30 / (R.sun.shadow.mapSize.x || 1024), sx = Math.round(clamp(top ? 0 : F.x, -16, 16) / q) * q, sz = Math.round(clamp(top ? 0 : F.z * 0.8, -6, 6) / q) * q; R.sun.position.set(sx + 5, 19, sz + 7); R.sun.target.position.set(sx, 0, sz);
}

/* =====================================================================
   KVALITA A VELIKOST
   ===================================================================== */
function setQuality(q) {
    R.q = q; const Q = QUAL[q], rn = R.rn;
    rn.setPixelRatio(Math.min(window.devicePixelRatio || 1, Q.pr));
    R.sun.castShadow = Q.shadow > 0;
    if (Q.shadow) { R.sun.shadow.mapSize.set(Q.shadow, Q.shadow); if (R.sun.shadow.map) { R.sun.shadow.map.dispose(); R.sun.shadow.map = null; } }
    if (R.comp) { R.comp.dispose(); R.comp = null; }
    if (Q.bloom) {
        const rt = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: Q.msaa }), cp = R.comp = new ADD.EffectComposer(rn, rt);
        cp.addPass(new ADD.RenderPass(R.scene, R.cam));
        cp.addPass(new ADD.UnrealBloomPass(new T.Vector2(4, 4), 0.28, 0.5, 1.15)); cp.addPass(new ADD.OutputPass());
    }
    R.w = 0; crowdCount(); R.warm = 0; R.slowT = 0; R.avg = 16;
}
function resize() {
    const w = R.wrap.clientWidth, h = R.wrap.clientHeight; if (!w || !h || (w === R.w && h === R.h)) return;
    R.w = w; R.h = h; R.rn.setSize(w, h, false); if (R.comp) { R.comp.setPixelRatio(R.rn.getPixelRatio()); R.comp.setSize(w, h); }
}
// když hra nestíhá: nejdřív sníží kvalitu, na nejnižší se vrátí do 2D
function watchSpeed(ms) {
    if (ms > 300 || document.hidden || !document.hasFocus()) return;              // skrytá karta nebo jednorázové zaseknutí
    R.warm += ms; if (R.warm < 2500) return;
    R.avg += (ms - R.avg) * 0.05; const lim = R.q > 0 ? 25 : 48;
    if (typeof db.arcQ === "number") return;       // ručně zvolená kvalita se nemění
    R.slowT = R.avg > lim ? R.slowT + ms : 0;
    if (R.slowT < 3000) return;
    if (R.q > 0) { setQuality(R.autoQ = R.q - 1); console.info("[arc3d] kvalita snížena na", R.q); }
    else { R.off = "pomalé"; toast("3D je na tomto zařízení pomalé. Hraje se ve 2D, zpět ho zapneš v pauze."); }
}

/* =====================================================================
   NOVÝ ZÁPAS
   ===================================================================== */
function setMatch(A) {
    R.match = A; R.kind = ""; setArena(A);
    R.figs.forEach(dropFig); R.figs.clear(); freeHelms(); trimFaces(A); R.logos = [null, null]; A.colors.forEach((k, ti) => loadArt(k, () => { if (R.match === A) redress(ti); })); R.parts = []; R.gb = R.rip = R.lastV = R.drb = null; (R.bench || []).splice(0).forEach(b => dropFig(b.f)); R.benchK = ""; paintFlags(A);
    const floor = lg0 => { const logo = A.train && A.train.flo || lg0, t = (R.arena.floor || floorTexture)(A, logo); if (R.floorMat.map) R.floorMat.map.dispose(); R.floorMat.map = t; R.floorMat.needsUpdate = true; };
    floor(null); if (R.arena.paint) R.arena.paint(A, R.arena);
    // Logo jde do textury jen tehdy, když ho prohlížeč dovolí číst (přes file:// ne), jinak zůstane zkratka.
    A.teams.forEach((tn, ti) => {
        const im = new Image(), src = db.teams[tn].abbr === "CZE" && typeof CZ_EMBLEM_SRC !== "undefined" ? CZ_EMBLEM_SRC : db.teams[tn].logo || ""; if (/^https?:/.test(src)) im.crossOrigin = "anonymous";
        im.onload = () => {
            if (arc !== A || R.match !== A || !im.naturalWidth) return;
            try { const cv = canvas(512, Math.round(512 * im.naturalHeight / im.naturalWidth)), c = cv.getContext("2d"); c.drawImage(im, 0, 0, cv.width, cv.height); c.getImageData(0, 0, 1, 1); R.logos[ti] = cv; } catch (e) { return; }
            if (ti === A.homeTi) { floor(jerseyLogo(tn, R.logos[ti])); if (R.arena.paint) R.arena.paint(A, R.arena); } R.figs.forEach((f, o) => { if (f.ti === ti) dress(f, f.p === o.p ? o : { p: f.p, x: 0 }); }); R.bench.forEach(b => { if (b.q.ti === ti) dress(b.f, b.o); }); paintFlags(A); Object.values(R.helmM).forEach(h => { if (h.ti === ti) { h.logo = R.logos[ti]; paintHelm(h); } });
        };
        if (src) im.src = src;
    });
    const ad = adTexture(A); Object.values(R.boards).forEach(B => { if (B.face.map && B.face.map !== ad) B.face.map.dispose(); B.face.map = ad; B.face.needsUpdate = true; });
    const hk = A.colors[A.homeTi], cc = hk.body === "#ffffff" ? hk.trim || "#1d4ed8" : hk.body; R.capMats.forEach(m => m.color.set(R.arena.cap || cc));
    R.cubeKey = R.ledKey = ""; paintCrowd(A); crowdCount();
}

/* =====================================================================
   HUD (původní 2D kreslení nad 3D scénou)
   ===================================================================== */
let wrapped = false;
function drawHud(A) {
    if (!wrapped) { wrapped = true; const old = window.arcDrawBackdrop; window.arcDrawBackdrop = function () { if (arc && arc.hud3d) return; return old.apply(this, arguments); }; }
    const c = A.ctx, W = ARC_CW; A.hud3d = true;
    // Plošná ztmavení přes celý svislý panel se vynechají. Ve 3D je dělá vrstva .a3-dim přes celou obrazovku.
    c.fillRect = function (x, y, w, h) { if (x <= 0 && w >= W && h >= 400) return; CanvasRenderingContext2D.prototype.fillRect.call(c, x, y, w, h); };
    try { arcDraw(); } finally { delete c.fillRect; }
}
function project(x, y, h) {
    const w = toWorld(x, y, h), v = R.v.set(w.x, w.y, w.z).project(R.cam);
    return { x: (v.x + 1) / 2 * R.w, y: (1 - v.y) / 2 * R.h, ok: v.z < 1 };
}
// ovládaný hráč vlevo dole: logo týmu, jméno, číslo, hvězdičky podle síly a čára s energií (druhý hráč vpravo dole)
function updateMe(A) {
    const no = A.svShow || /^(tv|replay|stars|stats|intro|period|pause|end|done|walk|cup|train)$/.test(A.state) || (A.state === "goal" && A.goalCard);
    R.me.forEach((el, ti) => {
        const s = arcCtl(ti); if (no || !arcHumT(ti) || !s) { if (el._k) { el._k = ""; el.style.display = "none"; } return; }
        const vi = s.vt === undefined ? ti : s.vt, tm = db.teams[A.teams[vi]], ov = Math.round(s.ovr), en = clamp(s.p.energy === undefined ? 100 : s.p.energy, 0, 100), key = [s.p.n, ov, Math.round(en), R.w, R.h].join(); if (el._k === key) return; el._k = key;
        const n = clamp(Math.round((ov - 45) / 10), 1, 5), mk = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
        el.textContent = ""; if (tm.logo) { const im = mk("img"); im.alt = ""; im.onerror = () => im.remove(); im.src = tm.logo; el.append(im); }
        const bx = mk("div", "bx"), ln = mk("div", "en"), bar = mk("i"), nm = mk("div", "nm", s.p.n), st = mk("div", "st"); bar.style.cssText = "width:" + en + "%;background:" + shown(A.colors[vi].body); if (kitLum(A.colors[vi].body) < 0.12) bar.style.background = A.colors[vi].trim || "#fff"; ln.append(bar); nm.append(mk("b", "", figNum(s)));
        st.append(mk("s", "", "★".repeat(n)), mk("u", "", "★".repeat(5 - n)), "  |  " + (s.goalie ? "BRANKÁŘ" : s.role === "D" ? "OBRÁNCE" : "ÚTOČNÍK") + "  " + ov + (psOf(s) ? "  |  " + PS[psOf(s).k][0].toUpperCase() : "")); bx.append(ln, nm, st); el.append(bx); el.style.display = "flex";
        // na úzké obrazovce nad spodní lištou
        const cv = document.getElementById("arc-cv"), q = cv && cv.getBoundingClientRect(); el.style.bottom = (q && q.left < 240 ? Math.max(10, R.h - q.top - (ARC_TY - 4) / ARC_CH * q.height + 8) / arcUiK.me : 22) + "px";
    });
}
function updateTags(A) {
    updateMe(A);
    const no = A.svShow || /^(tv|faceoff|replay|stars|stats|intro|period|pause|end|walk|cup|train)$/.test(A.state) || (A.state === "goal" && A.goalCard);
    R.tags.forEach((el, ti) => {
        const s = arcCtl(ti); if (no || !arcHumT(ti) || !s) { if (el._k) { el._k = ""; el.style.display = "none"; } return; }
        const pv = psOf(s), nm = s.trk ? ARC_TRK[s.trk.k].n : (A.human2 ? (ti ? "P2 " : "P1 ") : "") + s.p.n, key = nm + (pv ? pv.k + pv.g : "");
        if (el._k !== key) { el._k = key; el.style.display = "flex"; el.style.setProperty("--c", ti ? "#38bdf8" : "#facc15"); el.textContent = ""; if (pv) { const z = document.createElement("i"); z.append(psIcon(pv, 1)); el.append(z); } const u = document.createElement("u"); u.textContent = nm; el.append(u); el.style.transform = "none"; el.style.transformOrigin = "0 0"; el._w = el.offsetWidth; }
        const ma = A.time - (s.psT || -9) < 0.7; if (el._ma !== ma) { el._ma = ma; el.classList.toggle("ma", ma); }      // ikona poskočí, když hráč svůj playstyl použije
        const c = roundCorner(s.x, s.y, 12), q = project(c.x, c.y, 1.98), k = arcUiK.k * (arcUiK.me > 1 ? 1.2 : 1), w = el._w * k; el.style.transform = `translate(${clamp(q.x - w / 2, 4, R.w - w - 4).toFixed(1)}px,${Math.max(4, q.y - 24 * k).toFixed(1)}px) scale(${k.toFixed(3)})`;
    });
    const D = { pause: 0.72, period: 0.82, stars: 0.82, stats: 0.82, faceoff: 0.45, intro: 0.25 }[A.state] || 0; if (R.dim._v !== D) R.dim.style.opacity = R.dim._v = D;
    const fl = A.flash > 0 ? (A.flash * 0.3).toFixed(2) : "0"; if (R.flash._v !== fl) R.flash.style.opacity = R.flash._v = fl;
}
// buben fanoušků spouští ve 2D arcDrawCrowd. Ve 3D se tribuna nekreslí, proto stejný rytmus tady.
function drums(A, eb) {
    const beats = [0, 0.6, 1.2, 1.5, 1.8], cyc = A.time % 2.4; let bi = -1; beats.forEach((b, q) => { if (cyc >= b) bi = q; });
    const id = Math.floor(A.time / 2.4) * 5 + bi; if (id === A.drumId) return; A.drumId = id;
    if (eb > 0.3 && /^(play|goal|so|stop)$/.test(A.state)) arsFx("drum", 0.3 + 0.45 * Math.min(1, eb));
}

/* =====================================================================
   HLAVNÍ FUNKCE – volá se každý snímek místo arcDraw()
   ===================================================================== */
function setActive(on) {
    R.active = on; if (!on && arc) arc.hud3d = false; arcUiK();
    const ov = document.getElementById("arc-ov"); if (!ov) return;
    if (on && R.wrap.parentNode !== ov) { ov.insertBefore(R.wrap, ov.firstChild); R.w = 0; }
    if (ov.classList.contains("a3") !== on) ov.classList.toggle("a3", on);
    if (R.wrap) R.wrap.style.display = on ? "block" : "none";
}
function arc3dDraw() {
    const A = arc; if (!A || !A.ctx) return;
    if (wanted() && R.status === "idle") load();
    const on = wanted() && R.status === "ready" && !R.off;
    if (on !== R.active || (on && !R.wrap.isConnected)) setActive(on);
    arcUiK(); if (!on) { R.last = 0; arcDraw(); arcTrainDraw2D(); return; }
    const now = performance.now(), ms = R.last ? now - R.last : 16; R.last = now; const dt = clamp(ms / 1000, 0, 0.1);
    try {
        if (R.match !== A) { setMatch(A); R.warm = 0; }
        resize(); watchSpeed(ms); if (R.off) { setActive(false); arcDraw(); return; }
        const P = A.puck, p = P.goalIn ? P : roundCorner(P.x, P.y, 4), w = toWorld(p.x, p.y, ballHeight(A)), fdt = A.state === "pause" ? 0 : dt;
        R.ballPrev.copy(R.ballPos); R.ballPos.set(w.x, w.y, w.z); dribble(A, fdt); netOutside(A); netBall(A, fdt); R.ballY = R.ballPos.y; updateNets(fdt * (A.state === "replay" && A.rp && A.rp.slow ? 0.35 : 1)); R.ball.position.copy(R.ballPos);
        const dx = R.ballPos.x - R.ballPrev.x, dz = R.ballPos.z - R.ballPrev.z, dl = Math.hypot(dx, dz);
        if (dl > 1e-4 && dl < 3) R.ball.rotateOnWorldAxis(R.v.set(dz / dl, 0, -dx / dl), dl / BR);      // kutálení podle ujeté dráhy
        const eb = Math.min(1.4, (A.exc || 0) / 1.1 + (A.state === "goal" || A.state === "replay" ? 0.7 : 0.12));
        R.crowdU.uE.value = damp(R.crowdU.uE.value, A.hush > 0 ? 0 : eb, 4, dt); R.crowdU.uPh.value += dt * (3.5 + eb * 6); drums(A, eb);
        R.ledTex.offset.x = (A.time * 0.035) % 1;
        R.lamps.forEach(l => { l.m.emissiveIntensity = A.state === "goal" && A.lampX && Math.sign(A.lampX - ARC.CX) === l.d && Math.sin(A.time * 22) > -0.2 ? 7 : 0; });
        recordMeta(A); updateFigs(A, dt); updateBench(A, fdt); updateWarm(A); updateFlags(A, fdt); updateShow(A, fdt); updateDerby(A, fdt); updateCup(A, fdt); updateTrain(A, fdt); if (window.asShow) asShow(A, fdt); { const g = P.owner && P.owner.goalie && R.figs.get(P.owner); if (g && g.inGlove) R.ball.position.copy(g.bones[BI.haL].localToWorld(R.v.set(0.13, -0.155, -0.02))); } updateCamera(A, dt); updateBall(A); { const nb = !!(A.train && A.train.nob); if (nb) R.ball.visible = R.halo.visible = false; else if (R.nob) R.ball.visible = true; R.nob = nb; } updateShowHud(A); updateMarkers(A); updateFx(A, fdt); updateBoards2D(A); updateTags(A);
        if (R.comp) R.comp.render(dt); else R.rn.render(R.scene, R.cam); if (A.quick) mmLdCap(A, R); pinProg(); tvHead(A);
    } catch (e) { fail(e); setActive(false); arcDraw(); return; }
    drawHud(A);
}

/* =====================================================================
   FUNKCE PRO index.html
   ===================================================================== */
window.arc3dDraw = arc3dDraw;
window.arc3dToWorld = toWorld;
// posun po obrazovce (dx doprava, dy dolů) -> směr na hřišti podle právě použité kamery
window.arc3dDir = function (dx, dy) { return R.active && R.side ? { x: dx, y: dy } : { x: -dy, y: dx }; };
// bod dotyku (souřadnice plátna 500×1064) -> bod na hřišti: paprsek z kamery protne rovinu podlahy
window.arc3dTouch = function (p) {
    if (!R.active) return null; const cv = document.getElementById("arc-cv"); if (!cv) return null;
    const r = cv.getBoundingClientRect(), g = R.wrap.getBoundingClientRect(), cx = r.left + p.x / ARC_CW * r.width, cy = r.top + p.y / ARC_CH * r.height;
    R.ray.setFromCamera({ x: (cx - g.left) / g.width * 2 - 1, y: 1 - (cy - g.top) / g.height * 2 }, R.cam);
    const o = R.ray.ray.origin, d = R.ray.ray.direction, t = d.y < -1e-3 ? Math.min(90, -o.y / d.y) : 90;
    return toGame(o.x + d.x * t, o.z + d.z * t);
};
// GRAFIKA v pauze: 2D > 3D AUTO > NÍZKÁ > STŘEDNÍ > VYSOKÁ. Uloží se do db.arcGfx a db.arcQ.
window.arc3dToggle = function (d) {
    const now = !wanted() || R.off ? 0 : typeof db.arcQ === "number" ? db.arcQ + 2 : 1, n = (now + (d === -1 ? 4 : 1)) % 5;
    if (!n) db.arcGfx = "2d";
    else { db.arcGfx = "3d"; R.off = ""; if (n === 1) delete db.arcQ; else db.arcQ = n - 2; if (R.status === "failed") R.status = T && R.rn ? "ready" : "idle"; if (R.rn) { const q = n === 1 ? R.autoQ : n - 2; if (q !== R.q) setQuality(q); R.warm = R.slowT = 0; R.avg = 16; } }
    save();
};
window.arc3dLabel = function () { return !wanted() ? "2D" : R.off ? "2D (3D " + R.off + ")" : R.status === "ready" ? (typeof db.arcQ === "number" ? "3D " + ["NÍZKÁ", "STŘEDNÍ", "VYSOKÁ"][db.arcQ] : "3D AUTO") : "3D – NAČÍTÁM"; };
window.arc3dCamName = function (i) { return R.active ? ["za hráčem", "boční TV", "shora"][i] : null; };
window.arc3dOn = () => !!(R.active && R.status === "ready" && !R.off);
/* ---------- 3D hráči v hlavní nabídce ----------
   Stejné postavy jako v zápase, jen ve vlastní malé scéně. Obraz se překreslí do plátna nabídky. */
const SG = { l: [], on: false };
function stDrop(q) { if (!q) return; dropFig(q.f); q.f.g.removeFromParent(); q.gl.removeFromParent(); q.gl.material.dispose(); }
// Programy pro grafickou kartu zůstanou připravené i po odstranění postavy, jinak by se s každým dalším hráčem překládaly znovu a obraz by stál.
function pinProg() { const P = R.rn.info.programs; if (P) for (const p of P) if (!p.pin) { p.pin = 1; p.usedTimes++; } }
function stOpen() {
    if (SG.on && R.match === SG.m) return; R.m4 = R.m4 || new T.Matrix4(); R.q4 = R.q4 || new T.Quaternion(); R.vz = R.vz || new T.Vector3(0, 0, 1); SG.l.forEach(stDrop); SG.l = []; R.figs.forEach(dropFig); R.figs.clear(); freeHelms(); R.logos = []; R.kind = ""; SG.m = R.match = { teams: [], colors: [], T: [], stage: 1 }; SG.on = true; if (SG.sc) return;
    const sc = SG.sc = new T.Scene(); sc.background = new T.Color("#060b18"); sc.fog = new T.Fog("#060b18", 9, 17); sc.environment = R.scene.environment; sc.environmentIntensity = 0.5; SG.cam = new T.PerspectiveCamera(24, 1, 0.1, 60); SG.t = 0;
    sc.add(new T.HemisphereLight("#dbe8ff", "#1a2540", 1.1)); const k = new T.DirectionalLight("#fff4e0", 2.6); k.position.set(2.5, 5, 6); k.castShadow = true; k.shadow.mapSize.set(1024, 1024); k.shadow.bias = -0.0004; k.shadow.normalBias = 0.03; const q = k.shadow.camera; q.left = -5; q.right = 5; q.top = 4; q.bottom = -2; q.near = 1; q.far = 16; sc.add(k);
    const rim = new T.DirectionalLight("#7fb2ff", 1.7); rim.position.set(-4, 3.5, -4); sc.add(rim);
    const fl = new T.Mesh(new T.PlaneGeometry(40, 24).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ color: "#0c1a36", roughness: 0.42, metalness: 0.1 })); fl.receiveShadow = true; sc.add(fl); SG.fl = fl; SG.sf = new T.Mesh(fl.geometry, new T.ShadowMaterial({ opacity: 0.55, fog: false })); SG.sf.receiveShadow = true; SG.sf.visible = false; sc.add(SG.sf); SG.bg0 = sc.background;
    const cv = canvas(256, 256), c = cv.getContext("2d"), g = c.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, "rgba(255,255,255,.75)"); g.addColorStop(0.5, "rgba(255,255,255,.2)"); g.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = g; c.fillRect(0, 0, 256, 256); SG.gt = tex(cv);
}
window.arc3dStage = {
    can: () => wanted() && R.status !== "failed" && !R.off, ready: () => R.status === "ready" && wanted() && !R.off, load,
    hot: st => st.map(s => getFace(s.p)).every(q => q.hot), hotN(l) { const n = l.map(p => getFace(p)).filter(q => q.hot).length, w = R.faceQ; if (n < l.length && w && w.length > 1) { const a = w.filter(j => l.includes(j.p)); if (a.length) R.faceQ = [...a, ...w.filter(j => !l.includes(j.p))]; } return n; },      // koho je potřeba teď, ten jde ve frontě první
    done: () => SG.l.every(q => q.ok && R.artM && R.artM.has(SG.m.colors[q.o.ti])), again() { SG.l.forEach(q => q.in = 0); },      // done = dresy i loga jsou na postavách, again = postavy znovu přijedou na místo
    // postava číslo i: hráč p v dresu týmu tn, act = póza
    set(i, tn, p, act) {
        const gk = p.p === "G", hk = (gk ? "g" : "p") + i; if (gk) act = "stand"; else if (!act || act === "stand") act = "opre";
        const faze = (a, t) => /^post/.test(a) ? -(hash("postoj " + p.n) % 1000) / 40 : t; stOpen(); const q0 = SG.l[i]; if (q0 && q0.tn === tn && q0.o.p === p) { if (act && q0.o.act.k !== act) q0.o.act = { k: act, t0: faze(act, SG.t) }; return; }
        stDrop(q0); const m = SG.m, kt0 = getKit(tn).home, kk = JSON.stringify(kt0), kit = (SG.kits = SG.kits || {})[kk] || (SG.kits[kk] = kt0), lsrc = db.teams[tn].logo || "", LG = SG.lg = SG.lg || {}, h0 = R.helmM && R.helmM[hk]; m.T[i] = gk ? { g: { p }, sk: [], box: [] } : { sk: [], box: [] }; m.teams[i] = tn; m.colors[i] = kit; R.logos[i] = LG[lsrc] || null; if (h0 && (gk || h0.tn !== tn || h0.kit !== kit)) { h0.mat.map.dispose(); h0.mat.dispose(); delete R.helmM[hk]; }
        const o = { p, ti: i, goalie: gk, x: ARC.CX, y: ARC.CY, fx: 1, fy: 0, vx: 0, vy: 0, act: { k: act || "stand", t0: faze(act || "", -9) }, wl: { x: ARC.CX, y: ARC.CY, z: 1.5 } }, f = makeFig(o, kit, gk ? "g" : "p", i), gl = new T.Mesh(new T.PlaneGeometry(5, 4.6), new T.MeshBasicMaterial({ map: SG.gt, color: teamCol(kit), transparent: true, depthWrite: false, fog: false, opacity: 0.62 })); SG.sc.add(f.g, gl);
        if (R.helmM[hk]) R.helmM[hk].tn = tn; const q = SG.l[i] = { f, o, tn, gl, in: 0 }, live = () => SG.on && SG.l[i] === q; loadArt(kit, () => { if (live()) dress(f, o); });
        const im = new Image(), src = db.teams[tn].abbr === "CZE" && typeof CZ_EMBLEM_SRC !== "undefined" ? CZ_EMBLEM_SRC : db.teams[tn].logo || ""; q.ok = !!LG[lsrc] || !src; if (LG[lsrc]) return; im.onerror = () => { q.ok = true; }; if (/^https?:/.test(src)) im.crossOrigin = "anonymous";
        im.onload = () => { q.ok = true; if (!live() || !im.naturalWidth) return; try { const cv = canvas(512, Math.round(512 * im.naturalHeight / im.naturalWidth)), c = cv.getContext("2d"); c.drawImage(im, 0, 0, cv.width, cv.height); c.getImageData(0, 0, 1, 1); R.logos[i] = LG[lsrc] = cv; } catch (e) { return; } dress(f, o); const h = R.helmM[hk]; if (h) { h.logo = R.logos[i]; paintHelm(h); } }; if (src) im.src = src;
    },
    cut(n) { SG.l.splice(n).forEach(stDrop); },
    // v = { xs: vodorovné pozice -1 až 1, h: kolik metrů se vejde na výšku, b: kde je podlaha (podíl výšky) }; navíc pro řadu hráčů: zs = o kolik metrů stojí vzadu (na nové místo přejedou plynule), ids = kdo má kde stát (jiný se do výměny nekreslí)
    frame(cv, dt, v) {
        if (!SG.on || R.match !== SG.m || !SG.l.length) return false; const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return false; const rn = R.rn, cam = SG.cam, asp = w / h, d = v.h / (2 * Math.tan(12 * Math.PI / 180)); dt = Math.min(dt, 0.05); SG.t += dt;
        if (SG.w !== w || SG.h !== h || R.w) { SG.w = w; SG.h = h; R.w = 0; rn.setSize(w, h, false); } if (cv.width !== rn.domElement.width || cv.height !== rn.domElement.height) { cv.width = rn.domElement.width; cv.height = rn.domElement.height; }
        cam.aspect = asp; cam.position.set(0, v.h * (0.5 - v.b), d); cam.lookAt(0, cam.position.y, 0); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); R.cam.position.copy(cam.position);
        if (v.bg && SG.bgc !== v.bg) { if (SG.bgT) SG.bgT.dispose(); SG.bgT = tex(v.bg); SG.bgc = v.bg; SG.bk = v.bk; } if (v.bg && SG.bk !== v.bk) { SG.bk = v.bk; SG.bgT.dispose(); SG.bgT.needsUpdate = true; } SG.sc.background = v.bg ? SG.bgT : SG.bg0; SG.fl.visible = !v.bg; SG.sf.visible = !!v.bg;      // bg = vlastní kreslené pozadí, bk = jeho verze
        const A = { state: "walk", time: SG.t, puck: { owner: null, passTo: null, x: ARC.CX, y: ARC.CY, vx: 0, vy: 0 }, T: [], teams: SG.m.teams, colors: SG.m.colors, score: [0, 0] }; SG.l.forEach((q, i) => { if (q.o.goalie) A.T[i] = { dir: 1, gx: ARC.CX, sk: [], g: q.o }; });
        SG.l.forEach((q, i) => {
            const hw = v.h / 2 * asp, tz = v.zs ? v.zs[i] || 0 : 0, tx = (v.xs[i] || 0) * hw * (d - tz) / d, kk = v.zs ? 1 - Math.exp(-11 * dt) : 1; if (kk === 1 || q.sx === undefined || Math.abs(tx - q.sx) > hw * 1.4) { q.sx = tx; q.sz = tz; } else { q.sx += (tx - q.sx) * kk; q.sz += (tz - q.sz) * kk; }
            const vid = !v.ids || v.ids[i] === q.o.p.n; if (v.bg && vid && !q.f.g.visible) q.in = 0; q.f.g.visible = vid; q.gl.visible = vid && tz === 0 && !v.bg;
            const x = q.sx, e = 1 - Math.pow(1 - (q.in = Math.min(1, q.in + dt / 0.55)), 3), f = q.f, o = q.o; f.ang = -Math.PI / 2 + Math.atan2(x, d) * 0.75 + 0.16 * Math.sin(SG.t * 0.45 + i * 2); f.g.position.set(x + (1 - e) * (x < 0 ? -0.9 : 0.9), 0, q.sz); f.g.rotation.set(0, f.ang, 0); o.wl.y = ARC.CY + d / S; o.wl.x = ARC.CX + x * 0.3 / S; if (/^post/.test(o.act.k)) { const u = SG.t - o.act.t0; o.wl.x += (puls(u, 13, 1, 2.6) - puls(u, 17, 9, 2.4)) * d * 0.55 / S; } animate(f, o, A, { swT: 0, fl: 0, fall: 0, wind: 0 }, Math.max(dt, 0.001)); q.gl.position.set(x * 1.12, 1.25, -2.2);
        });
        rn.setRenderTarget(null); rn.setScissorTest(false); rn.render(SG.sc, cam); pinProg(); cv.getContext("2d").drawImage(rn.domElement, 0, 0); return true;
    },
    close() { if (!SG.on) return; SG.on = false; SG.l.forEach(stDrop); SG.l = []; if (R.match === SG.m) R.match = null; freeHelms(); R.w = 0; }
};
window.arc3dDebug = R; Object.assign(window, { KRIVAN, krivanFig, arcMic, bwDecalMat }); R.getFace = getFace; R.api = { get T() { return T; }, fxAdd, makeFig, animate, seat, dropFig, tex, canvas, toWorld, toGame, preCam, S, HX, HZ, BZ, BY, BX, BI, Geo3, ring, finer, SW, UV, SH, HP, ACTS, V, smooth, damp, stOpen, pinProg, headAt, legs, torso, arm, animateHead };
})();

/* #####################################################################
   HERNÍ DOPLŇKY (etapy 5 a 6): kličky, oslavy, zákroky, nástup, sestřih, pohár, trénink
   #####################################################################
   Tahle část jako jediná mění stav `arc`. Volá se z háčků v index.html (viz UPRAVY_3D.md).
   V simulaci bez obrazu (headless) se nic z toho nespustí, výsledky soutěže se proto nemění. */

/* ---------- kličky na tlačítko ----------
   legs = míček mezi nohy obránce, spin = otočka, fake = naznačená střela.
   Povede se podle síly hráče a obránce. Když se nepovede, obránce může míček sebrat. */
var ARC_TRK = { legs: { n: "MEZI NOHY", d: 0.62, r: 72 }, spin: { n: "OTOČKA", d: 0.6, r: 62 }, fake: { n: "NAZNAČENÁ STŘELA", d: 0.55, r: 110 } };
function arcTrick(k, ti) {
    const A = arc; if (!A || A.headless) return false; ti = ti || 0;
    const so = A.state === "so" && A.so && A.so.phase === "go" && A.so.ti === ti, s = so ? A.so.sh : arcCtl(ti);
    return (A.state === "play" || so) && arcHumT(ti) && s ? arcTrickDo(s, k) : false;
}
function arcTrickDo(s, k) {
    const A = arc, P = A.puck, D = ARC_TRK[k]; if (!D || P.owner !== s || s.goalie || s.trk || (s.trkCd || 0) > A.time || s.stun > 0) return false;
    const opp = A.T[1 - s.ti], hum = arcIsHum(s); if (A.wd) A.wd[s.ti] = null; if (A.ph) A.ph[s.ti] = null;
    // nejbližší obránce v cestě
    let d = null, bd = D.r;
    if (A.state === "play") opp.sk.forEach(q => { const dx = q.x - s.x, dy = q.y - s.y, l = Math.hypot(dx, dy) || 1; if (l < bd && (dx * s.fx + dy * s.fy) / l > (k === "spin" ? -0.2 : 0.3)) { bd = l; d = q; } });
    const cr = d ? s.fx * (d.y - s.y) - s.fy * (d.x - s.x) : 0, sd = cr ? -Math.sign(cr) : (s.y < ARC.CY ? 1 : -1);
    const win = !d || Math.random() < Math.max(0.3, Math.min(0.92, 0.74 * s.ovr / (d.ovr + 6) + 0.2 * psV(s, "playmaker")));
    s.trk = { k, t: 0, d: D.d, sd, df: d, win, x: s.x, y: s.y, fx: s.fx, fy: s.fy }; s.trkCd = A.time + D.d + (hum ? 0.8 : 4);
    if (win) { s.nosteal = D.d + (k === "fake" ? 0.4 : 0.15); if (d) { d.fool = arcIsHum(d) ? 0.4 : 0.65; d.nosteal = Math.max(d.nosteal || 0, 0.3); } } else s.nosteal = D.d * 0.5;
    if (k === "fake" && A.state === "play") opp.sk.forEach(q => { const dx = q.x - s.x, dy = q.y - s.y, l = Math.hypot(dx, dy) || 1; if (q !== d && l < D.r && (dx * s.fx + dy * s.fy) / l > 0.3 && Math.random() < 0.55) q.fool = 0.45; });
    const g = opp.g; if (Math.hypot(g.x - s.x, g.y - s.y) < (k === "fake" ? 230 : 120) && Math.random() < (k === "fake" ? 0.75 : 0.5)) { g.fool = 0.6; g.biteDir = -sd; }
    arcFxBurst(s.x, s.y, 7, ["#e0f2fe", "#ffffff"], 80, 0.28); if (win && d) arsExcite(0.25); if (hum && A.touchOn) arcTouchLabel(D.n);
    return true;
}
function arcTrickTick(A, dt) {
    const live = A.state === "play" || A.state === "so", P = A.puck;
    A.T.forEach(T => T.sk.forEach(s => {
        const K = s.trk; if (!K) return; K.t += dt; const u = Math.min(1, K.t / K.d), nx = -K.fy * K.sd, ny = K.fx * K.sd;
        if (!live || P.owner !== s || K.t >= K.d) { s.trk = null; return; }
        if (K.k === "legs") { const v = K.df ? 150 * Math.cos(Math.PI * u) : 0, f = K.df ? 45 : 20; s.x += (nx * v + K.fx * f) * dt; s.y += (ny * v + K.fy * f) * dt; }      // hráč obránce oběhne, míček jde rovně
        else if (K.k === "spin") { const v = 105 * Math.sin(Math.PI * u); s.x += (nx * v + K.fx * 25) * dt; s.y += (ny * v + K.fy * 25) * dt; }
        else { const v = Math.exp(-2.4 * dt); s.vx *= v; s.vy *= v; if (u > 0.6) { s.x += (K.fx * 90 + nx * 130) * dt; s.y += (K.fy * 90 + ny * 130) * dt; } }
        if (!K.win && u > 0.6 && K.df && Math.hypot(K.df.x - s.x, K.df.y - s.y) < 62) { s.trk = null; s.stun = 0.3; arcGive(K.df); K.df.nosteal = 0.6; }
    }));
    // občas kličkuje i počítač
    const o = P.owner; if (A.state !== "play" || !o || o.goalie || arcIsHum(o) || o.trk || (A.aiTrk || 0) > A.time) return;
    let near = 999; A.T[1 - o.ti].sk.forEach(q => { const dx = q.x - o.x, dy = q.y - o.y, l = Math.hypot(dx, dy) || 1; if ((dx * o.fx + dy * o.fy) / l > 0.3) near = Math.min(near, l); });
    if (near < 50 && Math.random() < dt * 0.6 * o.ovr / 75) { const gd = Math.abs(A.T[1 - o.ti].gx - o.x); if (arcTrickDo(o, gd < 230 && Math.random() < 0.5 ? "fake" : Math.random() < 0.5 ? "legs" : "spin")) A.aiTrk = A.time + 7; }
}
// klávesy 1 2 3 (druhý hráč Num 7 8 9), gamepad X B Y, na dotyku tři tlačítka
function arcXKey(code, e) {
    const A = arc; if (/^(walk|cup|train)$/.test(A.state) && code === "Space") { e.preventDefault(); arcSkip(); return true; }
    if (A.train && (code === "KeyR" || code === "KeyT")) { e.preventDefault(); if (e.repeat || !A.train.mode) return true; if (code === "KeyR") arcTrainBall(true); else if (A.state !== "pause") arcTrainRun(A.train.mode); return true; }
    const a = ["Digit1", "Digit2", "Digit3"].indexOf(code), b = ["Numpad7", "Numpad8", "Numpad9"].indexOf(code), i = a >= 0 ? a : b; if (i < 0 || (b >= 0 && !A.human2)) return false;
    e.preventDefault(); if (!e.repeat) arcTrick(["legs", "spin", "fake"][i], b >= 0 ? 1 : 0); return true;
}
function arcXPad(gp, ti, f) { if (arc.train) { const on = arc.state !== "intro" && !!(gp.buttons[13] && gp.buttons[13].pressed); if (on && !f.tnew) arcTrainBall(true); f.tnew = on; } [[2, "legs"], [1, "spin"], [3, "fake"]].forEach(([i, k]) => { const on = !!(gp.buttons[i] && gp.buttons[i].pressed); if (on && !f["t" + i]) arcTrick(k, ti); f["t" + i] = on; }); }
function arcTrickUI(A) {
    const P = A.puck, on = A.touchOn && A.state === "play" && P.owner && !P.owner.goalie && P.owner === A.ctl; let el = A.trkEl;
    if (!el) {
        if (!on) return; const box = document.querySelector("#arc-ov .arc-box"); if (!box) return;
        el = A.trkEl = document.createElement("div"); el.style.cssText = "position:absolute;right:8px;bottom:17%;z-index:4;display:none;flex-direction:column;gap:9px;line-height:1.1;";
        [["legs", "MEZI NOHY"], ["spin", "OTOČKA"], ["fake", "NÁZNAK"]].forEach(([k, n]) => { const b = document.createElement("button"); b.textContent = n; b.style.cssText = "width:58px;height:58px;border-radius:50%;border:2px solid rgba(250,204,21,.75);background:rgba(8,15,30,.62);color:#fff;font:700 11px Oswald,sans-serif;padding:2px;touch-action:none;"; b.addEventListener("pointerdown", e => { e.preventDefault(); e.stopPropagation(); arcTrick(k, 0); }); el.appendChild(b); });
        box.appendChild(el);
    }
    const v = on ? "flex" : "none"; if (el.style.display !== v) el.style.display = v;
}

/* ---------- oslavy gólu (jen ve 3D) ---------- */
var ARC_CELE = ["knees", "glass", "hug", "plane", "ear"], ARC_CELE_T = 3.4;
function arcAct(o, k) { if (!k) o.act = null; else if (!o.act || o.act.k !== k) o.act = { k, t0: arc.time }; }
function arcRun(q, tx, ty, v, dt) {      // běh k bodu, vrací zbývající vzdálenost
    const dx = tx - q.x, dy = ty - q.y, d = Math.hypot(dx, dy); if (d < 2) { q.vx = q.vy = 0; return d; }
    const sp = Math.min(v, d * 5), a = Math.min(1, dt * 9); q.vx += (dx / d * sp - q.vx) * a; q.vy += (dy / d * sp - q.vy) * a; q.x += q.vx * dt; q.y += q.vy * dt;
    const m = Math.hypot(q.vx, q.vy); if (m > 25) { q.fx = q.vx / m; q.fy = q.vy / m; } return d;
}
function arcFace(q, x, y, dt) { const dx = x - q.x, dy = y - q.y, m = Math.hypot(dx, dy) || 1, a = Math.min(1, dt * 9); let fx = q.fx + (dx / m - q.fx) * a, fy = q.fy + (dy / m - q.fy) * a; const l = Math.hypot(fx, fy) || 1; if (l < 0.05) { fx = -q.fy; fy = q.fx; } q.fx = fx / l; q.fy = fy / l; }
function arcCeleStart(ti, sc, ast) {
    const A = arc; arcBestGoal(ti); if (A.state !== "goal" || !window.arc3dOn || !arc3dOn()) return;
    const T = A.T[ti], d = T.dir, late = A.per >= 4 || (A.per === 3 && Math.abs(A.score[0] - A.score[1]) <= 1), pool = (late ? ["knees", "glass", "hug"] : ARC_CELE).filter(k => k !== A.celeK), k = pool[Math.floor(Math.random() * pool.length)];
    const side = Math.random() < 0.7 ? -1 : 1, far = k === "glass" || k === "ear", ax = ARC.CX + d * (far ? 262 + Math.random() * 50 : 215 + Math.random() * 60);
    A.celeK = k; A.cele = { k, ti, sc, t: 0, side, tx: k === "knees" ? ARC.CX + d * 40 : ax, ty: k === "glass" ? (side < 0 ? ARC.Y0 + 13 : ARC.Y1 - 13) : k === "ear" ? ARC.CY + side * 172 : ARC.CY + side * (k === "knees" ? 135 : 70), slide: 0 };
    A.stTimer = ARC_CELE_T + 3; if (A.goalCard) A.goalCard.age = -ARC_CELE_T; A.banner = null; sc.celeb = 0; T.sk.forEach(q => { q.cel2 = 0; q.trk = null; });
    A.T[1 - ti].sk.forEach(q => arcAct(q, "sad")); arcAct(A.T[1 - ti].g, "sad");
}
function arcCeleStep(dt) {
    const A = arc, C = A.cele, s = C.sc, T = A.T[C.ti], mates = T.sk.filter(q => q !== s); C.t += dt; const t = C.t;
    if (t > ARC_CELE_T) {      // detail střelce: stojí, jásá a dívá se do hřiště
        s.vx = s.vy = 0; arcAct(s, null); s.cel2 = 0.3; arcFace(s, ARC.CX, ARC.CY, dt);
    } else if (C.k === "knees") {
        if (!C.slide && arcRun(s, C.tx, C.ty, 225, dt) < 105) { C.slide = Math.max(120, Math.hypot(s.vx, s.vy)); C.sx = s.fx; C.sy = s.fy; }
        if (C.slide) { arcAct(s, "knees"); C.slide *= Math.exp(-1.15 * dt); if (C.slide < 14) C.slide = 0.01; s.vx = C.sx * C.slide; s.vy = C.sy * C.slide; s.x += s.vx * dt; s.y += s.vy * dt; s.fx = C.sx; s.fy = C.sy; if (Math.random() < dt * 30 && C.slide > 40) arcFxBurst(s.x, s.y, 1, ["#e2e8f0"], 40, 0.3); } else arcAct(s, "run1");
    } else if (C.k === "glass" || C.k === "ear") {
        if (!C.at) { arcAct(s, "run1"); if (arcRun(s, C.tx, C.ty, 245, dt) < 7) { C.at = t; s.vx = s.vy = 0; if (C.k === "glass") { arcFxShake(3); arsFx("board", 0.8); } } }
        else { s.vx = s.vy = 0; if (t - C.at < 1.55) { arcAct(s, C.k); arcFace(s, s.x, C.side < 0 ? -1e4 : 1e4, dt); } else { arcAct(s, "cheer"); arcFace(s, ARC.CX, ARC.CY, dt); } }
    } else if (C.k === "plane") {
        const a = t * 1.5 * -C.side * T.dir; arcAct(s, "plane"); const cx = C.tx - T.dir * 70, cy = ARC.CY + C.side * 60; arcRun(s, cx + Math.cos(a) * 85, cy + Math.sin(a) * 85, 190, dt);
    } else { if (arcRun(s, C.tx, C.ty, 150, dt) > 25) arcAct(s, "run1"); else arcAct(s, "hug"); }
    // spoluhráči: doběhnou a obejmou ho
    const when = C.k === "hug" ? 0 : C.k === "knees" ? 0.9 : C.k === "plane" ? 0.2 : 1.2, r = C.k === "hug" ? 19 : 25, b = C.k === "glass" || C.k === "ear";
    mates.forEach((q, i) => {
        if (C.k === "plane" && t < 2.5) { const p = C.tr || (C.tr = []), n = p[p.length - 1 - Math.round((i + 1) * 0.2 * 60)]; if (n) arcRun(q, n.x, n.y, 215, dt); arcAct(q, i < 2 ? "plane" : "run1"); return; }      // vláček za střelcem
        if (t < when + i * 0.12) { arcAct(q, "run1"); q.vx = q.vy = 0; return; }
        const a = b ? (C.side < 0 ? 1 : -1) * (0.35 + 2.45 * i / Math.max(1, mates.length - 1)) : i / mates.length * 6.283 + (C.k === "hug" ? 0.4 * t : 0.6), d = arcRun(q, s.x + Math.cos(a) * r, s.y + Math.sin(a) * r, 235, dt);
        if (d < 14) { arcFace(q, s.x, s.y, dt); arcAct(q, "hug"); } else arcAct(q, "run1");
    });
    if (C.k === "plane") (C.tr || (C.tr = [])).push({ x: s.x, y: s.y });
    arcClampSkaters();
}

/* ---------- zákroky: brankář ukáže lapačku, střelec se chytí za hlavu ---------- */
function arcSaveStop(g) {      // hra stojí, protože brankář drží míček
    const A = arc, L = A.svLast; if (!L || L.g !== g || A.time - L.t > 2.8 || !window.arc3dOn || !arc3dOn() || (A.svNext || 0) > A.time) return; A.svNext = A.time + 35;      // nejvýš jednou za 35 s, ať to nebrzdí hru
    A.svShow = { g, s: L.s && L.s.ti !== g.ti ? L.s : null, ban: A.banner }; A.banner = null; A.stTimer = 3.1; arcAct(g, "show"); if (A.svShow.s) arcAct(A.svShow.s, "head");
}
function arcXSkip() {
    const A = arc; if (A.state === "walk") { const W = A.walk; if (W.t < 0) { if (!W.cut && W.len + W.t > 0.5 && W.t < -0.36) { W.cut = 1; W.t = -0.35; } } else if (W.t > 0.7) arcWalkEnd(); return true; }
    if (A.state === "tv") { arcTvSkip(); return true; } if (A.state === "cup") { if (A.cup.t > 0.7) arcCupEnd(); return true; } if (A.state === "train") { if (A.time - A.train.endT > 0.8) arcTrainRun(A.train.mode); return true; }
    if (A.state === "stop" && A.svShow) { A.stTimer = 0; return true; }
    return false;
}

/* ---------- sestřih nejlepších momentů ---------- */
function arcClip(c) { const A = arc; c.ps = new Map(); c.frames.forEach(f => f.sk.forEach(e => { if (!c.ps.has(e[0])) c.ps.set(e[0], e[0].p); })); (A.hl = A.hl || []).push(c); return c; }
function arcBestGoal(ti) { const A = arc, r = A.rp; if (!r || r.frames.length < 20) return; arcClip({ kind: "goal", frames: r.frames.slice(-96), ti, cap: r.cap, tm: r.tm + "  ·  " + A.score[0] + " : " + A.score[1], tip: r.tip, q: 9 }); r.ps = A.hl[A.hl.length - 1].ps; }
function arcBestSave(g, q) { const A = arc; if (A.headless || A.train) return; const s = A.puck.shotBy; A.svLast = { g, s, t: A.time, q }; if (A.state === "play" && q > 0.12 && !A.svCap) A.svCap = { t: A.time + 0.45, g, q, s }; }
function arcBestTick(A) {
    const C = A.svCap; if (!C || (A.time < C.t && A.state === "play")) return; A.svCap = null; const fr = (A.rec || []).slice(-70); if (A.state === "goal" || A.state === "replay" || fr.length < 35) return;
    const sv = (A.hl || []).filter(c => c.kind === "save"); if (sv.length >= 2) { const lo = sv[0].q < sv[1].q ? sv[0] : sv[1]; if (lo.q > C.q) return; A.hl.splice(A.hl.indexOf(lo), 1); }
    const g = Math.max(0, (ARC.PER - A.clock) / ARC.PER * 900);
    arcClip({ kind: "save", frames: fr, ti: 1 - C.g.ti, cap: C.g.p.n + (C.s ? "  ·  střela: " + C.s.p.n : ""), tm: (A.per >= 4 ? "prodloužení" : A.per + ". třetina") + "  " + Math.floor(g / 60) + ":" + String(Math.floor(g % 60)).padStart(2, "0"), q: C.q });
}
function arcBestStart() {
    const A = arc; if (A.headless || A.simmed || A.train) return false; window._arcLive = true; if (arcCupStart()) return true; if (!A.hl || !A.hl.length) return false;
    const gl = A.hl.filter(c => c.kind === "goal"), pick = new Set([...gl.slice(0, 1), ...gl.slice(-3), ...A.hl.filter(c => c.kind === "save")]), list = A.hl.filter(c => pick.has(c));
    A.best = { list, i: -1, n: list.length }; A.cele = null; arsFx("claps"); arsExcite(0.6); arcBestNext(); return true;
}
function arcBestNext() {
    const A = arc, B = A.best; B.i++; if (B.i >= B.n) { A.best = null; A.rp = null; arcStartStars(); return; }
    const c = A.rp = B.list[B.i], p = c.frames[0].p; A.state = "replay"; A.rpT = 0; A.zoom = 0; A.banner = null; A.goalCard = null; A.fw = []; A.rip = null; c.rip = c.kind !== "goal"; c._cam = null; A.puck.goalIn = false; A.rcam = arcScr(p[0], p[1]); arsFx("whoosh"); arsExcite(0.35);
}

/* ---------- nástup týmů (jen ve 3D, před první třetinou) ---------- */
var ARC_WALK_T = 12;
function arcWalkStart() {
    const A = arc; if (A.headless || !window.arc3dOn || !arc3dOn() || A.per !== 1 || A.clock < ARC.PER - 0.01 || A.score[0] + A.score[1]) return false;
    const first = 1 - A.homeTi, W = A.walk = { t: 0, first, all: [] };
    [first, 1 - first].forEach((ti, n) => { const T = A.T[ti], l = [T.g, ...T.sk.slice().sort((a, b) => a.idx - b.idx)]; l.forEach((q, i) => {
        q.x = ARC.CX; q.y = ARC.Y0 - 25; q.vx = q.vy = 0; q.fx = 0; q.fy = 1; q.act = null; q.trk = null;
        const r = k => arcWHash(q.p.n + "nastup" + k) % 1000 / 1000, sd = -T.dir;
        W.all.push({ q, ti, go: (n ? 5.0 : 0.9) + i * 0.36 + (i ? r(0) * 0.12 : 0), n: 0, r: r(1), st: i === 0 ? 0 : i === 1 + Math.floor(r(9) * 2) ? 2 : r(2) < 0.45 ? 1 : 0, wp: [{ x: ARC.CX + (r(3) - 0.5) * 22, y: ARC.Y0 + 84, v: 150 + r(4) * 28 }, { x: ARC.CX + sd * (14 + r(5) * 88), y: ARC.Y0 + 150 + r(6) * 70, v: 165 + r(7) * 50 }], sx: ARC.CX - T.dir * 118, sy: ARC.CY + 92 - i * 34 }); }); });
    const P = A.puck; P.owner = null; P.x = ARC.CX; P.y = ARC.CY; P.vx = P.vy = 0; A.state = "walk"; A.ctl = null; arsFx("whoosh"); arsExcite(0.5); arcPreStart(W); return true;
}
function arcWalkStep(dt) {
    const A = arc, W = A.walk, t0 = W.t; W.t += dt; const t = W.t; if (t < 0) { arcPreStep(dt); return; } if (t0 < 0) arcPreEnd();
    [0.9, 5].forEach((x, i) => { if (t0 < x && t >= x) { arsFx("claps"); arsExcite(i ? 1.2 : 0.4); if (i) arsRoar(); } });
    W.all.forEach((e, i) => {
        const q = e.q; if (t < e.go) return; arcWalkLook(e, t, i);
        if (e.n < e.wp.length) {      // každý běží po své dráze a svým tempem
            const p = e.wp[e.n], d = arcRun(q, p.x + (p.x - q.x) * 0.3, p.y + (p.y - q.y) * 0.3, p.v, dt); if (d < 34 || (e.n === 0 && q.y > p.y - 14)) e.n++;
            q.spr = e.st === 1 ? 1 : 0; if (e.st === 2 && e.n) arcAct(q, t - e.go < 2.1 ? "run1" : null); return;
        }
        q.spr = 0; if (!e.in) { e.in = 1; q.act = null; }
        if (e.n === e.wp.length && arcRun(q, e.sx, e.sy, 200, dt) < 5) e.n = 9;
        if (e.n === 9) { q.vx = q.vy = 0; arcFace(q, ARC.CX + (e.sx - ARC.CX) * -4, q.y, dt); arcAct(q, t > 10.2 ? "salute" : "stand"); }
    });
    if (t >= ARC_WALK_T) arcWalkEnd();
}
// kam se kdo při nástupu dívá: po hřišti, na tribuny, na spoluhráče, nikdy do kamery
var ARC3_M = 25;      // bodů hry na metr
function arcWalkLook(e, t, i) {
    const q = e.q, T = arc.T[e.ti], sd = -T.dir, k = Math.floor(t / (1.1 + e.r * 0.9) + e.r * 7), z = arcWHash(q.p.n + k), c = window.arc3dDebug && arc3dDebug.cam.position, wr = a => Math.atan2(Math.sin(a), Math.cos(a)), fa = Math.atan2(q.fy, q.fx), ca = c ? wr(Math.atan2(ARC.CY + c.z * ARC3_M - q.y, ARC.CX + c.x * ARC3_M - q.x) - fa) : 9; let x, y;
    if (e.n < 9) for (let n = 0; n < 5; n++) { [x, y] = [[ARC.CX + sd * 620, ARC.CY], [ARC.CX + sd * 330, ARC.Y1 + 60], [e.sx + sd * 60, e.sy], [ARC.CX + sd * 480, ARC.Y0 + 120], [ARC.CX + sd * 200, ARC.CY + 130]][(z + n) % 5]; if (Math.abs(wr(Math.max(-1.15, Math.min(1.15, wr(Math.atan2(y - q.y, x - q.x) - fa))) - ca)) > 0.55) break; }
    else if (t > 10.1) { x = q.x + q.fx * 300; y = q.y + ((i % 3) - 1) * 60; }
    else { let a = (0.7 + (z % 10) * 0.035) * (e.sg || (e.sg = e.r < 0.5 ? -1 : 1)); if (Math.abs(a - ca) < 0.6) { e.sg = -e.sg; a = -a; } x = q.x + Math.cos(fa + a) * 400; y = q.y + Math.sin(fa + a) * 400; }
    q.wl = { x, y }; q.nod = e.n < 9 ? -0.05 + (z >>> 4) % 10 * 0.012 : -0.16 + (z >>> 4) % 10 * 0.03;
}
function arcWalkEnd() { const A = arc; A.walk = null; A.T.forEach(T => [T.g, ...T.sk].forEach(q => { q.act = q.wl = null; q.spr = q.nod = 0; })); arcStartFaceoff(); }

/* ---------- společný krok, volá se na začátku arcUpdate ---------- */
function arcXTick(dt) {
    const A = arc; if (A.headless) return; arcTvTick(dt); derbyTick(A, dt); arcTrickTick(A, dt); arcTrickUI(A); arcBestTick(A);
    if (A.train) arcTrainTick(dt); else if (A.state === "cup") { arcCupStep(dt); return; }
    if (A.state !== "goal" && A.cele) A.cele = null;
    if (A.state === "goal" && A.cele) arcCeleStep(dt); else if (A.state === "walk") arcWalkStep(dt);
    if (A.svShow) { if (A.state !== "stop") A.svShow = null; else if (A.stTimer < 1 && A.svShow.ban) { A.banner = A.svShow.ban; A.banner.t = 1; A.svShow.ban = null; } }
    if (A.post && A.post !== A._po) { A._po = A.post; const s = A.puck.shotBy; if (s && !arcIsHum(s) && A.state === "play") arcAct(s, "head"); }
    if (A.state === "faceoff" && A._xs !== "faceoff") A.T.forEach(T => [T.g, ...T.sk].forEach(q => { q.act = null; q.trk = null; })); A._xs = A.state;
}

/* =====================================================================
   TELEVIZNÍ PŘENOS: režie vstupů. Texty, šance a délky jsou v souboru tv_vstupy.js.
   Na hru se napojuje jen zabalením jejích funkcí (gól, vyloučení, vhazování...).
   ===================================================================== */
(() => { const s = document.createElement("script"); s.src = "tv_vstupy.js"; s.async = false; s.onerror = () => console.warn("[tv] chybí tv_vstupy.js, vstupy jsou vypnuté"); document.head.append(s); })();
function arcTvOn() { return !db.tvOff && !!window.TV_VSTUPY && !!arc && !arc.headless && !arc.train; }
function arcTvToggle() { db.tvOff = !db.tvOff; save(); }
function arcTvMem(A) { return A.tvMem || (A.tvMem = { pl: new Map(), used: new Set(), clips: [], goals: [], last: -1e9, snap: null, why: null, kmh: 0, kmhBy: null }); }
function arcTvP(A, p) { const m = arcTvMem(A).pl; let e = m.get(p); if (!e) m.set(p, e = { sh: 0, kmh: 0, hit: 0, pen: 0, fo: 0, fw: 0, pm: 0 }); return e; }
function arcTvClock(A) { return (Math.min(A.per, 4) - 1) * 900 + Math.max(0, (ARC.PER - A.clock) / ARC.PER * 900); }
function arcTvSnap(A) { const c = x => x.slice(); return { sh: c(A.shots), hit: c(A.hits), fo: c(A.fows), pen: c(A.pens), sc: c(A.score), sv: c(A.saves), ev: A.events.length, pl: new Map([...arcTvMem(A).pl].map(([p, e]) => [p, { ...e }])) }; }
const arcTvSur = n => String(n).replace(/ ČR$/, "").replace(/^\S+\.\s*/, "");

/* ---------- pravdivá data o hráči a zápase ---------- */
function arcTvData(q) {
    const A = arc, p = q.p, ti = q.ti, tn = A.teams[ti], opp = A.teams[1 - ti], t = db.teams[tn], e = arcTvP(A, p), n = v => v || 0, log = p.log || [], po = db.playoffStage > 0, H = (db.history && db.history.players || {})[p.n] || {}, done = A.state === "walk" && A.walk && A.walk.t < 0;
    const dg = A.events.filter(x => x.scorer === p).length, da = A.events.filter(x => x.assists.includes(p)).length, ga = A.score[1 - ti], sv = A.saves[ti], tv = p.tv || {};
    const all = n(p.gp) + n(p.po_gp), before = all + n(H.gp) + n(H.po_gp); let bod = 0, s90 = 0; for (let i = log.length - 1; i >= 0 && log[i].g + log[i].a > 0; i--) bod++; for (let i = log.length - 1; i >= 0 && log[i].sa > 0 && 1 - log[i].c / log[i].sa > 0.9; i--) s90++;
    const sg = x => n(x.g) + n(x.po_g) + A.events.filter(v => v.scorer === x).length, my = sg(p), vs0 = tv.vs ? n(tv.vs[opp]) : log.filter(x => x.o === opp).reduce((s, x) => s + x.g, 0);
    return { jmeno: String(p.n).replace(/ ČR$/, ""), brankar: !!q.goalie, obrance: q.role === "D", kapitan: !!p.cap, tym: tn, souper: opp, kariera: before + 1, debut: before === 0 && (n(t.v) + n(t.p) > 0 || db.seasonYear > 1),
        sezona: { z: all + 1, g: my, a: n(p.a) + n(p.po_a) + da, b: my + n(p.a) + n(p.po_a) + da, nuly: n(p.so) + n(p.po_so) },
        dnes: { g: dg, a: da, b: dg + da, strely: e.sh, kmh: e.kmh, hity: e.hit, tresty: e.pen, buly: e.fo, bulyVyhral: e.fw, plus: e.pm, zakroky: sv, obdrzel: ga, uspesnost: sv + ga ? Math.round(sv / (sv + ga) * 1000) / 10 : 0 },
        minule: log.length ? log[log.length - 1] : null, bodoval: bod, serie90: q.goalie ? s90 : 0, bezGolu: my === 0 ? all : 0, vynechal: n(tv.miss), protiSouperi: vs0 + dg, protiPresne: !!tv.od || before <= log.length,
        nejStrelec: !q.goalie && my >= 3 && t.roster.every(x => x === p || sg(x) < my), nejStrela: arcTvMem(A).kmhBy === p, pred: done };
}
function arcTvMatch() {
    const A = arc, H = A.homeTi, o = x => [x[H], x[1 - H]], ab = i => db.teams[A.teams[i]].abbr, v = { n: 0, d: 0, h: 0 }, hn = A.teams[H], an = A.teams[1 - H], g = arcTvMem(A).goals.filter(x => x.per === A.per && x.per < 4)[0];
    Object.values(db.roundLog || {}).forEach(l => (l || []).forEach(m => { if (!((m.h === hn && m.a === an) || (m.h === an && m.a === hn))) return; v.n++; const w = m.hs > m.as ? m.h : m.a; w === hn ? v.d++ : v.h++; }));
    return { domaci: ab(H), hoste: ab(1 - H), skore: o(A.score), strely: o(A.shots), hity: o(A.hits), buly: o(A.fows), vylouceni: o(A.pens), vzajemne: v, rychlyGol: g ? Math.max(1, g.sec) : 0, minuta: Math.floor(arcTvClock(A) / 60) };
}
function arcTvTry(f, d) { try { return f(d); } catch (e) { console.warn("[tv]", e); return false; } }
function arcTvDraw(list) { let s = list.reduce((a, x) => a + x.w, 0) * Math.random(); for (const x of list) { s -= x.w; if (s <= 0) return x; } return list[list.length - 1] || null; }
// příběh pro jednoho hráče nebo pro kohokoli na hřišti; kdo byl u akce, má přednost
function arcTvStory(only) {
    const A = arc, M = arcTvMem(A), out = [], recent = new Set(A.hist.map(h => h.s)), ev = A.events[A.events.length - 1], fresh = M.why0 === "gol" && ev;
    (only ? [only] : A.T.flatMap(T => [T.g, ...T.sk])).forEach(q => { const d = arcTvData(q); let k = recent.has(q) ? 1.8 : 1; if (fresh && ev.scorer === q.p) k = 5; else if (fresh && ev.assists.includes(q.p)) k = 2.5;
        TV_VSTUPY.hraci.forEach(s => { const key = s.id + "|" + q.p.n; if (M.used.has(key) || !arcTvTry(s.kdy, d)) return; const text = arcTvTry(s.text, d); if (text) out.push({ q, s, key, text, w: Math.pow(s.priorita, 1.6) * k * (M.used.has("id|" + s.id) ? 0.25 : 1) }); }); });
    return arcTvDraw(out);
}
function arcTvFact() { const A = arc, M = arcTvMem(A), z = arcTvMatch(); return arcTvDraw(TV_VSTUPY.zapas.filter(s => !M.used.has("z|" + s.id) && arcTvTry(s.kdy, z)).map(s => ({ s, key: "z|" + s.id, text: arcTvTry(s.text, z), w: Math.pow(s.priorita, 1.4) }))); }
function arcTvUse(x) { const M = arcTvMem(arc); M.used.add(x.key); if (x.s && x.q) M.used.add("id|" + x.s.id); }

/* ---------- výběr a průběh vstupu ---------- */
function arcTvPick(why) {
    const A = arc, M = arcTvMem(A), C = TV_VSTUPY, now = arcTvClock(A); if (now - M.last < C.rozestup || Math.random() > (C.sance[why] === undefined ? C.sance.jine : C.sance[why])) return null; M.why0 = why;
    const clip = why === "gol" ? null : M.clips.filter(c => !c.used).sort((a, b) => b.val - a.val)[0]; if (clip && Math.random() < C.sanceReplay) return { type: "replay", clip };
    const fact = () => { const f = arcTvFact(); return f && { type: "fact", text: f.text, use: f, d: C.delka.prouzek }; }; if (why !== "gol" && Math.random() < C.sanceZajimavost) { const f = fact(); if (f) return f; }
    const s = arcTvStory(); if (s) return { type: "card", q: s.q, text: s.text, tag: s.s.stitek, use: s, d: C.delka.karta }; return clip ? { type: "replay", clip } : fact();
}
function arcTvStart(seg, next) {
    const A = arc, M = arcTvMem(A); M.last = arcTvClock(A); if (seg.use) arcTvUse(seg.use); A.banner = null; A.goalCard = null; A.charging = false; A.queued = null; A.fw = [];
    if (seg.type === "replay") {      // opakovaný záběr běží přes přehrávač hry, po něm pokračuje vhazování
        const c = seg.clip, f = c.frames[0].p; c.used = true; M.back = next; A.rp = c; c._cam = null; c.rip = true; A.state = "replay"; A.rpT = 0; A.zoom = 0; A.rip = null; A.puck.goalIn = false; A.rcam = { x: f[1], y: ARC_TY - f[0] }; arcTvSting(); arsExcite(0.35); return;
    }
    A.rp = null; A.state = "tv"; A.tvN = (A.tvN || 0) + 1; seg.t = 0; seg.next = next; const q = seg.q, ti = q ? q.ti : A.homeTi; A.tvS = seg;
    seg.shot = q ? { k: "hero", q, ti, bar: true, sd: 1, d: seg.d, off: seg.type === "period" ? -0.5 : 0.42 } : { k: ["crane", "fans", "low", "end", "wide"][Math.floor(Math.random() * 5)], ti, sd: Math.random() < 0.5 ? -1 : 1, d: seg.d, r: Math.random() }; seg.su = 0;
    // rozestavení pro kameru; skutečné pozice nastaví vhazování, které hráče vždy staví znovu
    const P = A.puck; P.owner = null; P.vx = P.vy = 0; P.x = ARC.CX; P.y = ARC.CY; P.goalIn = false;
    A.T.forEach(T => { let i = 0; const n = T.sk.filter(s => s !== q).length; T.sk.forEach(s => { s.act = s.trk = null; s.stun = s.fall = 0; s.celeb = s.cel2 = 0; if (s === q) { s.warm = -1; s.x = ARC.CX - T.dir * 150; s.y = ARC.CY - 18; s.vx = s.vy = 0; s.fx = 0.25 * T.dir; s.fy = 0.97; arcAct(s, seg.act || "stand"); } else { s.warm = i++ * 6.2832 / Math.max(1, n); const p = arcPreLoop(T, s.warm); s.x = p.x; s.y = p.y; s.vx = s.vy = 0; } }); const g = T.g; g.act = null; g.cel = 0; g.hold = 0; g.x = T.gx + T.dir * 26; g.y = ARC.CY; g.vx = g.vy = 0; g.fx = T.dir; g.fy = 0; if (g === q && seg.act) arcAct(g, "salute"); });
    arcTvSting();
}
function arcTvEnd() { const A = arc, s = A && A.tvS; if (!s) return; A.tvS = null; A.T.forEach(T => [T.g, ...T.sk].forEach(q => { q.act = null; })); s.next(); }
function arcTvSkip() { const A = arc; if (A.tvS && A.tvS.t > 0.35) arcTvEnd(); }
function arcTvStep(dt) {
    const A = arc, s = A.tvS; if (!s) { arcStartFaceoff(); return; } s.t += dt; s.su = Math.min(1, s.t / s.d);
    A.T.forEach(T => T.sk.forEach(q => { if (!(q.warm >= 0)) { q.vx = q.vy = 0; return; } const k = T.ti ? -1 : 1; q.warm += dt * 0.62 * k; const p = arcPreLoop(T, q.warm + 0.35 * k); arcRun(q, p.x, p.y, 92, dt); }));
    if (s.t >= s.d + 0.35) arcTvEnd();
}
function arcTvPeriodSeg(A) {      // hráč třetiny a tabulka třetiny
    const M = arcTvMem(A), S = M.snap || { sh: [0, 0], hit: [0, 0], fo: [0, 0], pen: [0, 0], sc: [0, 0], sv: [0, 0], ev: 0, pl: new Map() }, evs = A.events.slice(S.ev), dl = (a, b) => [a[0] - b[0], a[1] - b[1]]; let best = null;
    A.T.forEach(T => { const win = A.score[T.ti] - S.sc[T.ti] - (A.score[1 - T.ti] - S.sc[1 - T.ti]); T.sk.forEach(q => { const e = arcTvP(A, q.p), o = S.pl.get(q.p) || { sh: 0, hit: 0 }, g = evs.filter(x => x.scorer === q.p).length, a = evs.filter(x => x.assists.includes(q.p)).length, v = g * 3 + a * 1.6 + (e.sh - o.sh) * 0.22 + (e.hit - o.hit) * 0.25 + win * 0.1; if (!best || v > best.v) best = { v, q, g, a, sh: e.sh - o.sh, hit: e.hit - o.hit }; });
        const sv = A.saves[T.ti] - S.sv[T.ti], ga = A.score[1 - T.ti] - S.sc[1 - T.ti], v = sv * 0.32 - ga * 1.1 + (ga === 0 && sv > 3 ? 0.6 : 0); if (v > best.v) best = { v, q: T.g, sv, ga }; });
    const H = A.homeTi, pen = dl(A.pens, S.pen), rows = [["GÓLY", dl(A.score, S.sc)], ["STŘELY", dl(A.shots, S.sh)], ["VYHRANÁ BULY", dl(A.fows, S.fo)], ["HITY", dl(A.hits, S.hit)], ["VYLOUČENÍ", pen], ["PŘESILOVKY", [pen[1], pen[0]]]].map(([t, v]) => [t, v[H], v[1 - H]]), b = best, L = [];
    if (b.q.goalie) { L.push(sklon(b.sv, "zákrok", "zákroky", "zákroků")); L.push(b.ga ? "obdržel " + sklon(b.ga, "gól", "góly", "gólů") : "bez obdrženého gólu"); } else { if (b.g) L.push(sklon(b.g, "gól", "góly", "gólů")); if (b.a) L.push(sklon(b.a, "asistence", "asistence", "asistencí")); if (b.sh) L.push(sklon(b.sh, "střela", "střely", "střel")); if (b.hit) L.push(sklon(b.hit, "hit", "hity", "hitů")); }
    return { type: "period", q: b.q, tag: "HRÁČ TŘETINY", text: "V " + A.per + ". třetině: " + (L.join(", ") || "poctivá práce pro tým") + ".", rows, per: A.per, d: TV_VSTUPY.delka.tretina };
}

/* ---------- pěkné akce pro opakovaný záběr ---------- */
function arcTvMark(kind, q, val, text, wait) { const A = arc, M = arcTvMem(A); if (A.headless || A.train || A.state !== "play" || (M.cap && M.cap.val >= val)) return; M.cap = { t: A.time + (wait || 0.6), kind, q, val, text }; }
function arcTvCapture(A) {
    const M = arcTvMem(A), C = M.cap; if (!C || (A.time < C.t && A.state === "play")) return; M.cap = null; if (A.state === "goal" || A.state === "replay") return; const fr = (A.rec || []).slice(-120); if (fr.length < 45) return;
    const ps = new Map(); fr.forEach(f => f.sk.forEach(e => { if (!ps.has(e[0])) ps.set(e[0], e[0].p); })); M.clips.push({ tv: 1, kind: C.kind, frames: fr, ps, ti: C.kind === "save" ? 1 - C.q.ti : C.q.ti, who: C.q.ti, cap: "", text: C.text, val: C.val, tm: "" }); M.clips.sort((a, b) => (a.used ? 1 : 0) - (b.used ? 1 : 0) || b.val - a.val); M.clips.length = Math.min(M.clips.length, 5);
}
function arcTvCombo(A, ti) { const l = []; for (let i = A.hist.length - 1; i >= 0 && A.hist[i].s.ti === ti && A.time - A.hist[i].t < 8; i--) l.unshift(arcTvSur(A.hist[i].s.p.n)); return l; }

/* ---------- krok, volá se ze hry každý snímek ---------- */
function arcTvTick(dt) {
    const A = arc; if (A.headless || A.train) return; const M = arcTvMem(A);
    if (A.state === "faceoff" && A.fo) M.fo = A.fo; else if (M.fo) { const F = M.fo; M.fo = null; if (A.state === "play" && F.win !== null) { const a = arcTvP(A, F.c0.p), b = arcTvP(A, F.c1.p); a.fo++; b.fo++; (F.win ? a : b).fw++; } }
    if (A.state === "play") {
        const o = A.puck.owner, k = o && !o.goalie && o.trk; if (k && M.trk !== k) { M.trk = k; M.trkP = { o, t: A.time + 0.9 }; } if (M.trkP && A.time > M.trkP.t) { const t = M.trkP; M.trkP = null; if (A.puck.owner === t.o) arcTvMark("klicka", t.o, 2 + Math.random(), "Pěkná klička: " + arcTvSur(t.o.p.n), 0.3); }
        if (A.post && A.post !== M.post) { M.post = A.post; const s = A.puck.shotBy; if (s) arcTvMark("post", s, 6, (A.post.bar ? "Břevno! Střílel " : "Tyč! Střílel ") + arcTvSur(s.p.n)); }
    }
    arcTvCapture(A); if (A.state === "tv") arcTvStep(dt); if (arc) arcTvHud(dt);
}

/* ---------- napojení na funkce hry ---------- */
(() => {
    const wrap = (n, f) => { const o = window[n]; if (typeof o !== "function") { console.warn("[tv] chybí", n); return; } window[n] = function (...a) { return f.call(this, (...b) => o.apply(this, b.length ? b : a), a); }; }, live = () => arc && !arc.headless && !arc.train, safe = f => { try { return f(); } catch (e) { console.error("[tv]", e); } };
    wrap("arcShootDir", (o, [s]) => { if (!live()) return o(); const A = arc, n0 = A.shots[s.ti], r = o(); safe(() => { const M = arcTvMem(A), e = arcTvP(A, s.p), v = Math.round(Math.hypot(A.puck.vx, A.puck.vy) * 0.144); if (A.shots[s.ti] > n0) { e.sh++; e.kmh = Math.max(e.kmh, v); if (v > M.kmh) { M.kmh = v; M.kmhBy = s.p; } if (v >= TV_VSTUPY.tvrdaStrela) arcTvMark("shot", s, 3 + (v - TV_VSTUPY.tvrdaStrela) / 20, "Tvrdá střela " + v + " km/h: " + arcTvSur(s.p.n), 0.8); const c = arcTvCombo(A, s.ti); if (c.length >= 4) arcTvMark("combo", s, 4, "Krásná kombinace: " + c.slice(-3).join(" → "), 0.8); } }); return r; });
    wrap("arcInteract", o => { if (!live()) return o(); const A = arc, h = A.hits.slice(), w = A.T.flatMap(T => T.sk).filter(s => s.hitT > 0 && !s.hitDone), r = o(); if (w.length && arc === A) safe(() => w.forEach(s => { if (s.hitDone && A.hits[s.ti] > h[s.ti]) { h[s.ti]++; arcTvP(A, s.p).hit++; const v = A.T[1 - s.ti].sk.find(x => x.fall > 0.85); arcTvMark("hit", s, 2.6 + Math.random(), "Pořádný hit: " + arcTvSur(s.p.n) + (v ? " sestřelil hráče " + arcTvSur(v.p.n) : "")); } })); return r; });
    wrap("arcBestSave", (o, [g, q]) => { const r = o(); if (live() && q > 0.1) safe(() => arcTvMark("save", g, 3 + q * 8, "Skvělý zákrok: " + arcTvSur(g.p.n))); return r; });
    wrap("arcGoal", (o, [ti]) => {
        if (!live()) return o(); const A = arc, M = arcTvMem(A), pp = A.T[1 - ti].box.length > 0, on = A.T.map(T => T.sk.map(s => s.p)), ch = safe(() => arcTvCombo(A, ti)) || [], solo = A.state === "so", r = o();
        safe(() => { const ev = A.events[A.events.length - 1], sec = Math.max(0, (ARC.PER - A.clock) / ARC.PER * 900); if (!ev) return; M.why = "gol"; M.cap = null; M.goals.push({ ti, per: A.per, sec, pp }); if (!pp) on.forEach((l, i) => l.forEach(p => { arcTvP(A, p).pm += i === ti ? 1 : -1; })); const nm = arcTvSur(ev.scorer.n); if (A.rp) A.rp.text = solo ? "Gól ze samostatného nájezdu: " + nm : pp ? "Gól v přesilovce: " + [...ev.assists.map(x => arcTvSur(x.n)).reverse(), nm].join(" → ") : ch.length >= 3 ? "Krásná kombinace: " + ch.slice(-3).join(" → ") + " → GÓL" : "GÓL: " + nm + (ev.assists.length ? ", asistence " + ev.assists.map(x => arcTvSur(x.n)).join(", ") : ""); });
        return r; });
    wrap("arcPenalty", (o, [s]) => { const r = o(); if (r && live()) { arcTvP(arc, s.p).pen++; arcTvMem(arc).why = "vylouceni"; } return r; });
    wrap("arcGoalieFreeze", o => { const r = o(); if (live()) arcTvMem(arc).why = "brankar"; return r; });
    wrap("arcPsFinish", o => { const r = o(); if (live()) arcTvMem(arc).why = "jine"; return r; });
    wrap("arcNextPeriod", o => { if (live()) { const M = arcTvMem(arc); M.snap = arcTvSnap(arc); M.why = null; } return o(); });
    wrap("arcStartFaceoff", (o, a) => {
        const A = arc; if (!live() || A.simmed) return o(); const M = arcTvMem(A); if (M.back) { const b = M.back; M.back = null; b(); return; } const why = M.why; M.why = null;
        if (!why || !arcTvOn() || A.otGoal !== undefined) return o(); const seg = safe(() => arcTvPick(why)); if (!seg) return o(); const z = a[0]; if (A.per !== 1 || A.state !== "walk") safe(() => arcTvStart(seg, () => o(z))); if (A.state !== "tv" && A.state !== "replay") { M.back = null; A.tvS = null; return o(z); }
    });
    wrap("arcEndPeriod", o => { const r = o(), A = arc; if (live() && A.state === "period" && arcTvOn() && Math.random() < TV_VSTUPY.sance.tretina) { const ok = safe(() => { arcTvStart(arcTvPeriodSeg(A), () => { A.state = "period"; A.stTimer = 7; }); return 1; }); if (!ok) { A.tvS = null; A.state = "period"; A.stTimer = 7; } } return r; });
    wrap("arcStartStars", o => { const r = o(), A = arc; if (live() && arcTvOn() && A.stars && A.stars[0] && Math.random() < TV_VSTUPY.sance.konec) { const s = A.stars[0], q = A.T.flatMap(T => [T.g, ...T.sk, ...T.box]).find(x => x.p === s.p), back = () => { A.state = "stars"; A.starT = 0; A.starSnd = 0; A.stTimer = 7.5; }; if (q) { const ok = safe(() => { const d = arcTvData(q), tx = q.goalie ? "Dnes předvedl " + sklon(d.dnes.zakroky, "zákrok", "zákroky", "zákroků") + " a úspěšnost " + String(d.dnes.uspesnost).replace(".", ",") + " %." : "Dnes si připsal " + (d.dnes.b ? sklon(d.dnes.b, "bod", "body", "bodů") + " (" + d.dnes.g + "+" + d.dnes.a + ")" : "skvělý výkon") + "."; arcTvStart({ type: "card", q, text: tx, tag: "HVĚZDA ZÁPASU", act: "run1", d: TV_VSTUPY.delka.hvezda }, back); return 1; }); if (!ok) { A.tvS = null; back(); } } } return r; });
    // po každém soutěžním zápase: góly proti soupeři a vynechané zápasy (zbytek si hra ukládá sama)
    wrap("pdLogMatch", (o, [t1, t2]) => { safe(() => [t1, t2].forEach(tn => db.teams[tn].roster.forEach(p => { if (p.tv && p.tv.vs) return; const l = p.log || [], H = (db.history && db.history.players || {})[p.n] || {}, vs = {}; l.forEach(e => { if (e.g) vs[e.o] = (vs[e.o] || 0) + e.g; }); p.tv = { vs, miss: 0, od: (p.gp || 0) + (p.po_gp || 0) + (H.gp || 0) + (H.po_gp || 0) <= l.length ? 1 : 0 }; }))); const r = o(); safe(() => [[t1, t2], [t2, t1]].forEach(([tn, op]) => db.teams[tn].roster.forEach((p, i) => { if (i > 5) { p.tv.miss = (p.tv.miss || 0) + 1; return; } p.tv.miss = 0; const e = p.log && p.log[p.log.length - 1]; if (e && e.g) p.tv.vs[op] = (p.tv.vs[op] || 0) + e.g; }))); return r; });
    // dosimulovat jde i během vstupu
    document.addEventListener("click", e => { if (e.target && e.target.closest && e.target.closest("#arc-sim") && arc && arc.tvS) { arcTvMem(arc).why = null; arcTvEnd(); } }, true);
})();

/* ---------- znělka ---------- */
function arcTvSting() {
    if (!arsOn()) return; arsFx("whoosh"); try { const c = _arsCtx; if (!c || !_arsMaster) return; const t = c.currentTime + 0.08; [[392, 0], [523.25, 0.11], [783.99, 0.22], [1046.5, 0.22]].forEach(([f, d], i) => ["sawtooth", "triangle"].forEach((w, j) => { const o = c.createOscillator(), g = c.createGain(), l = c.createBiquadFilter(); o.type = w; o.frequency.value = f * (j ? 1.003 : 1); l.type = "lowpass"; l.frequency.setValueAtTime(900, t + d); l.frequency.linearRampToValueAtTime(3800, t + d + 0.06); g.gain.setValueAtTime(0, t + d); g.gain.linearRampToValueAtTime(j ? 0.09 : 0.045, t + d + 0.015); g.gain.exponentialRampToValueAtTime(0.0008, t + d + (i > 1 ? 0.75 : 0.22)); o.connect(l); l.connect(g); g.connect(_arsMaster); o.start(t + d); o.stop(t + d + 0.85); })); } catch (e) { }
}

/* ---------- grafika přenosu ---------- */
const ARC_TV_CSS = `#arc-ov.a3-cine:not(.a3) #arc-cv{opacity:1 !important;}
.tv-root{position:absolute !important;inset:0;z-index:2;pointer-events:none;overflow:hidden;line-height:1.2;font-family:"Oswald","Arial Narrow",sans-serif;color:#fff;text-transform:uppercase;}
.tv-root>div{position:absolute;zoom:var(--a3k,1);}
.tv-logo{display:flex;align-items:center;gap:8px;font-weight:700;letter-spacing:1px;white-space:nowrap;} .tv-logo:before{content:"";width:17px;height:17px;border-radius:50%;background:radial-gradient(circle at 34% 30%,#ffd08a,#f97316 52%,#b93f06);box-shadow:0 0 0 2px rgba(255,255,255,.9);}
.tv-bug{top:18px;right:18px;display:flex;align-items:stretch;font-size:18px;line-height:34px;box-shadow:0 8px 22px rgba(0,0,0,.4);opacity:0;transform:translateY(-70px);transition:transform .4s cubic-bezier(.2,.9,.3,1),opacity .25s;} .tv-bug.on{opacity:1;transform:none;} .tv-bug>*{padding:0 13px;} .tv-bug .tv-logo{background:#be123c;} .tv-bug .tv-bw{padding:0 4px;display:flex;align-items:center;background:linear-gradient(90deg,#1d4ed8,#e11d48);} .tv-bug .tv-bw img{height:30px;width:30px;object-fit:cover;border-radius:3px;} .tv-bug .sc{background:rgba(5,10,22,.92);font-weight:600;} .tv-bug .sc b{color:#facc15;margin:0 6px;} .tv-bug .tm{background:#f1f5f9;color:#0b1220;font-weight:600;min-width:104px;text-align:center;}
.tv-rep{top:18px;left:18px;display:none;align-items:center;gap:10px;padding:0 16px;font-size:20px;font-weight:600;line-height:38px;background:rgba(5,10,22,.9);border-left:6px solid #be123c;} .tv-rep.on{display:flex;} .tv-rep:before{content:"";width:13px;height:13px;border-radius:50%;background:#ef4444;animation:tvbl 1s steps(2,jump-none) infinite;} @keyframes tvbl{from{opacity:1;}to{opacity:.15;}}
.tv-card{left:4%;bottom:9%;width:min(800px,92%);transform:translateX(-115%);transition:transform .55s cubic-bezier(.16,.95,.3,1);} .tv-card.on{transform:none;} .tv-card.off{transition:transform .3s cubic-bezier(.6,0,.9,.4);transform:translateX(-115%);}
.tv-card .up{display:flex;align-items:flex-end;} .tv-card .hd{flex:0 0 178px;height:176px;position:relative;margin-right:-8px;} .tv-card .hd canvas,.tv-card .hd img{position:absolute;left:0;bottom:0;width:100%;height:100%;object-fit:contain;object-position:50% 100%;filter:drop-shadow(0 4px 9px rgba(0,0,0,.55));} .tv-card .rt{flex:1;min-width:0;box-shadow:0 10px 30px rgba(0,0,0,.35);}
.tv-card .nm{display:flex;align-items:center;gap:14px;height:66px;padding:0 16px;background:linear-gradient(90deg,var(--c),color-mix(in srgb,var(--c) 66%,#000));color:var(--i);border-top:5px solid var(--t);white-space:nowrap;overflow:hidden;} .tv-card .nm>*{animation:tvin .45s .3s both cubic-bezier(.2,.9,.3,1);} .tv-card .nm b{font-size:46px;font-weight:700;line-height:1;} .tv-card .nm div{flex:1;min-width:0;} .tv-card .nm span{display:block;font-size:30px;font-weight:700;line-height:1.05;overflow:hidden;text-overflow:ellipsis;} .tv-card .nm small{display:block;font-size:14px;letter-spacing:1.2px;line-height:1.3;opacity:.88;overflow:hidden;text-overflow:ellipsis;} .tv-card .nm img{width:52px;height:52px;object-fit:contain;filter:drop-shadow(0 2px 5px rgba(0,0,0,.5));}
.tv-card .st{display:flex;height:60px;background:linear-gradient(180deg,#f8fafc,#d5dde7);color:#0b1220;} .tv-card .st>div{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;border-left:1px solid rgba(11,18,32,.15);animation:tvin .4s both;} .tv-card .st small{font-size:12px;letter-spacing:.8px;color:#475569;line-height:1.25;white-space:nowrap;} .tv-card .st b{font-size:25px;line-height:1.1;white-space:nowrap;}
.tv-card .sy{position:relative;display:flex;align-items:stretch;min-height:54px;background:rgba(5,10,22,.94);box-shadow:0 10px 30px rgba(0,0,0,.35);} .tv-card .sy i{display:flex;align-items:center;padding:0 16px;background:#facc15;color:#0b1220;font-style:normal;font-size:18px;font-weight:700;letter-spacing:.6px;white-space:nowrap;} .tv-card .sy p{margin:0;padding:8px 16px;align-self:center;font-size:21px;line-height:1.28;font-weight:500;text-transform:none;} .tv-card .sy p u{text-decoration:none;opacity:0;}
.tv-strip{left:50%;bottom:10%;max-width:94%;display:flex;align-items:stretch;font-size:25px;font-weight:600;transform:translate(-50%,190px);opacity:0;transition:transform .45s cubic-bezier(.16,.95,.3,1),opacity .25s;box-shadow:0 10px 30px rgba(0,0,0,.4);} .tv-strip.on{transform:translate(-50%,0);opacity:1;} .tv-strip .tv-logo{background:#be123c;padding:0 16px;font-size:18px;} .tv-strip p{margin:0;padding:10px 22px;background:rgba(5,10,22,.94);line-height:1.3;text-transform:none;border-bottom:4px solid #facc15;}
.tv-tab{right:4%;top:15%;width:430px;transform:translateX(125%);transition:transform .55s .12s cubic-bezier(.16,.95,.3,1);box-shadow:0 12px 34px rgba(0,0,0,.4);} .tv-tab.on{transform:none;} .tv-tab h4{margin:0;padding:7px 18px;background:#be123c;font-size:23px;font-weight:700;letter-spacing:1px;text-align:center;} .tv-tab .r{display:grid;grid-template-columns:74px 1fr 74px;align-items:center;text-align:center;height:43px;background:rgba(5,10,22,.93);border-top:1px solid rgba(255,255,255,.1);font-size:17px;color:#cbd5e1;} .tv-tab .r b{font-size:25px;color:#fff;} .tv-tab .r.h{height:58px;background:linear-gradient(180deg,#f8fafc,#d5dde7);} .tv-tab .r.h b{color:#0b1220;font-size:22px;} .tv-tab .r.h img{width:44px;height:44px;object-fit:contain;justify-self:center;} .tv-tab .r.h span{display:flex;justify-content:space-between;}
.tv-test{right:12px;top:80px;width:230px;max-height:74%;overflow:auto;pointer-events:auto;background:rgba(5,10,22,.95);border:1px solid #facc15;padding:10px;font-size:13px;text-transform:none;z-index:5;} .tv-test button{display:block;width:100%;margin:3px 0;padding:5px 8px;text-align:left;background:#1e293b;color:#e2e8f0;border:0;border-radius:5px;font:500 13px "Oswald","Arial Narrow",sans-serif;cursor:pointer;} .tv-test button:hover{background:#be123c;} .tv-test b{display:block;margin-top:7px;color:#facc15;}
@keyframes tvin{from{opacity:0;transform:translateX(-30px);}to{opacity:1;transform:none;}}
.tv-root.s .tv-bug{top:10px;right:10px;font-size:13px;line-height:26px;} .tv-root.s .tv-bug>*{padding:0 8px;} .tv-root.s .tv-bug .tm{min-width:78px;} .tv-root.s .tv-rep{top:46px;left:10px;font-size:14px;line-height:28px;padding:0 10px;} .tv-root.s .tv-card{left:10px;right:10px;width:auto;bottom:150px;} .tv-root.s .tv-card .hd{flex-basis:98px;height:104px;margin-right:-4px;} .tv-root.s .tv-card .nm{height:46px;gap:8px;padding:0 8px;border-top-width:4px;} .tv-root.s .tv-card .nm b{font-size:25px;} .tv-root.s .tv-card .nm span{font-size:17px;} .tv-root.s .tv-card .nm small{font-size:10px;letter-spacing:.3px;} .tv-root.s .tv-card .nm img{width:30px;height:30px;} .tv-root.s .tv-card .st{height:42px;} .tv-root.s .tv-card .st small{font-size:8px;letter-spacing:0;} .tv-root.s .tv-card .st b{font-size:16px;} .tv-root.s .tv-card .sy i{font-size:12px;padding:0 8px;} .tv-root.s .tv-card .sy p{font-size:15px;padding:7px 9px;} .tv-root.s .tv-strip{bottom:160px;width:94%;font-size:16px;} .tv-root.s .tv-strip .tv-logo{font-size:11px;padding:0 8px;} .tv-root.s .tv-strip p{flex:1;padding:8px 10px;} .tv-root.s .tv-tab{right:10px;left:10px;width:auto;top:60px;} .tv-root.s .tv-tab .r{height:31px;font-size:13px;} .tv-root.s .tv-tab .r b{font-size:18px;} .tv-root.s .tv-tab .r.h{height:42px;} .tv-root.s .tv-tab .r.h img{width:32px;height:32px;} .tv-root.s .tv-tab h4{font-size:17px;} .tv-root.s .tv-test{top:120px;width:180px;max-height:45%;}
`;
function arcTvRoot() {
    const cv = document.getElementById("arc-cv"), ov = document.getElementById("arc-ov"); if (!cv || !ov) return null; const host = window.arc3dOn && arc3dOn() ? ov : cv.parentNode; let r = ov.querySelector(".tv-root"); if (r) { if (r.parentNode !== host) host.append(r); return r._e; } if (!document.getElementById("tv-css")) { const s = document.createElement("style"); s.id = "tv-css"; s.textContent = ARC_TV_CSS; document.head.append(s); }
    r = document.createElement("div"); r.className = "tv-root"; const d = c => { const e = document.createElement("div"); e.className = c; r.append(e); return e; }; r._e = { r, bug: d("tv-bug"), rep: d("tv-rep"), card: d("tv-card"), strip: d("tv-strip"), tab: d("tv-tab") }; r._e.rep.textContent = "Opakovaný záběr"; host.append(r); if (/[?&]tv=test/.test(location.search)) arcTvPanel(r._e); return r._e;
}
function arcTvEl(t, c, x) { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; }
function arcTvImg(src) { const i = arcTvEl("img"); i.alt = ""; i.onerror = () => i.remove(); i.src = src || ""; return i; }
function arcTvHud(dt) {
    const A = arc, E = arcTvRoot(); if (!E) return; const small = E.r.clientWidth / (arcUiK.k || 1) < 620; if (E.sm !== small) { E.sm = small; E.r.classList.toggle("s", small); } const mk = arcTvEl, s = A.state === "tv" ? A.tvS : null, rp = A.state === "replay" && !A.best && arcTvOn() && A.rp ? A.rp : null, pre = A.state === "walk" && A.walk && A.walk.t < 0 && arcTvOn(), d3 = !!(window.arc3dOn && arc3dOn()), bug = d3 && !!(s || rp || pre), tog = (e, on) => { if (e._on !== on) { e._on = on; e.classList.toggle("on", on); } };
    if (bug) { const ab = i => db.teams[A.teams[i]].abbr, H = A.homeTi, c = Math.max(0, Math.ceil(A.clock / ARC.PER * 900)), k = [ab(H), A.score[H], A.score[1 - H], ab(1 - H)].join("|") + A.per + c; if (E.bk !== k) { E.bk = k; E.bug.textContent = ""; const sc = mk("div", "sc"); sc.append(ab(H), mk("b", "", A.score[H] + " : " + A.score[1 - H]), ab(1 - H)); const bw = mk("div", "tv-bw"); bw.append(arcTvImg("loga/bedrwood.webp")); E.bug.append(mk("div", "tv-logo", TV_VSTUPY.kanal), bw, sc, mk("div", "tm", A.per > 3 ? "PRODL." : A.per + ". TŘ  " + Math.floor(c / 60) + ":" + String(c % 60).padStart(2, "0"))); } } tog(E.bug, bug); tog(E.rep, d3 && !!rp);
    // karta hráče
    const cs = s && s.q ? s : null; if (E.cs !== cs) { const was = E.cs; E.cs = cs; if (!cs) { if (was) { E.card.classList.remove("on"); E.card.classList.add("off"); } } else arcTvCard(E, cs); }
    if (cs) { if (cs.t > 0.12 && cs.t < cs.d) tog2(E.card, "on"); else if (cs.t >= cs.d) { E.card.classList.remove("on"); E.card.classList.add("off"); } const n = Math.max(0, Math.floor((cs.t - 0.95) * TV_VSTUPY.pismenZaSekundu)); if (E.tn !== n && E.tp) { E.tn = n; E.tp.firstChild.nodeValue = cs.text.slice(0, n); E.tp.lastChild.textContent = cs.text.slice(n); } }
    // proužek: zajímavost nebo popis záběru
    const tx = s && s.type === "fact" && s.t > 0.15 && s.t < s.d ? s.text : rp && rp.text && (d3 || rp.tv) && A.rpT > 0.35 ? rp.text : ""; if (tx && E.tx !== tx) { E.tx = tx; E.strip.textContent = ""; E.strip.append(mk("div", "tv-logo", TV_VSTUPY.kanal), mk("p", "", tx)); } tog(E.strip, !!tx);
    // tabulka třetiny
    const tb = s && s.rows ? s : null; if (tb && E.tb !== tb) { E.tb = tb; const H = A.homeTi, row = (a, b, c, h) => { const r = mk("div", "r" + (h ? " h" : "")); r.append(a, b, c); return r; }; E.tab.textContent = ""; const nm = mk("span"); nm.append(mk("b", "", db.teams[A.teams[H]].abbr), mk("b", "", A.score[H] + " : " + A.score[1 - H]), mk("b", "", db.teams[A.teams[1 - H]].abbr)); E.tab.append(mk("h4", "", tb.per + ". třetina"), row(arcTvImg(db.teams[A.teams[H]].logo), nm, arcTvImg(db.teams[A.teams[1 - H]].logo), 1)); tb.rows.forEach(r => E.tab.append(row(mk("b", "", r[1]), mk("span", "", r[0]), mk("b", "", r[2])))); } tog(E.tab, !!(tb && tb.t > 0.3 && tb.t < tb.d));
    function tog2(e, c) { if (!e.classList.contains(c)) e.classList.add(c); }
}
function arcTvCard(E, s) {
    const A = arc, q = s.q, k = A.colors[q.ti], t = db.teams[A.teams[q.ti]], mk = arcTvEl, D = s.data || arcTvData(q), col = window.arc3dTeamCol ? arc3dTeamCol(k) : k.body, c = E.card, cz = (v, d) => v.toFixed(d).replace(".", ","); c.className = "tv-card"; c.textContent = ""; c.style.setProperty("--c", col); c.style.setProperty("--i", kitLum(col) > 0.5 ? "#0b1220" : "#ffffff"); c.style.setProperty("--t", k.trim && k.trim !== col ? k.trim : "#ffffff");
    const up = mk("div", "up"), hd = mk("div", "hd"), rt = mk("div", "rt"), nm = mk("div", "nm"), st = mk("div", "st"), sy = mk("div", "sy"), nb = mk("div"), p = mk("p"); E.hd = hd; E.tp = p; E.tn = -1; p.append(document.createTextNode(""), mk("u", "", s.text));
    nb.append(mk("span", "", D.jmeno), mk("small", "", (q.goalie ? "Brankář" : q.role === "D" ? "Obránce" : "Útočník") + " · " + A.teams[q.ti])); nm.append(mk("b", "", q.num || arcNum(q.p)), nb, arcTvImg(t.logo));
    const cells = q.goalie ? [["ZÁKROKY DNES", D.dnes.zakroky], ["ÚSPĚŠNOST DNES", D.dnes.zakroky + D.dnes.obdrzel ? cz(D.dnes.uspesnost, 1) + " %" : "–"], ["ZÁPASY", D.sezona.z], ["NULY", D.sezona.nuly]] : [["ZÁPASY", D.sezona.z], ["GÓLY", D.sezona.g], ["ASISTENCE", D.sezona.a], ["DNES G+A", D.dnes.g + "+" + D.dnes.a], ["+/− DNES", (D.dnes.plus > 0 ? "+" : "") + String(D.dnes.plus).replace("-", "−")]];
    cells.forEach(([a, b], i) => { const e = mk("div"); e.style.animationDelay = 0.5 + i * 0.08 + "s"; e.append(mk("small", "", a), mk("b", "", b)); st.append(e); }); rt.append(nm, st); up.append(hd, rt); sy.append(mk("i", "", s.tag || "PŘÍBĚH"), p); c.append(up, sy);
    if (!(window.arc3dTvHead && arc3dTvHead(q)) && window.arc3dHeadPic) arc3dHeadPic(hd, formatFileName(q.p.n)); void c.offsetWidth;
}

/* ---------- testovací panel: adresa hry s ?tv=test na konci ---------- */
function arcTvPanel(E) {
    const b = arcTvEl("div", "tv-test"), add = (t, f) => { const e = arcTvEl("button", "", t); e.onclick = ev => { ev.stopPropagation(); e.blur(); f(); }; b.append(e); }; ["pointerdown", "mousedown", "touchstart"].forEach(n => b.addEventListener(n, e => e.stopPropagation()));
    b.append(arcTvEl("b", "", "TEST TV VSTUPŮ")); add("▶ Opakovaný záběr", () => arcTvTest("replay")); add("▶ Hráč třetiny", () => arcTvTest("period")); add("▶ Náhodný vstup", () => arcTvTest("any")); b.append(arcTvEl("b", "", "PŘÍBĚHY"));
    const fill = () => { if (!window.TV_VSTUPY) { setTimeout(fill, 200); return; } TV_VSTUPY.hraci.forEach(s => add(s.id, () => arcTvTest("card", s.id))); b.append(arcTvEl("b", "", "ZAJÍMAVOSTI")); TV_VSTUPY.zapas.forEach(s => add(s.id, () => arcTvTest("fact", s.id))); }; fill(); E.r.append(b);
}
function arcTvTest(type, id) {
    const A = arc; if (!A || !/^(play|faceoff|stop|tv)$/.test(A.state)) return "jde to jen během hry"; const M = arcTvMem(A), C = TV_VSTUPY, next = () => { M.why = null; arcStartFaceoff(); }; if (A.tvS) A.tvS = null; A.T.forEach(T => { T.g.hold = 0; });
    if (type === "period") { arcTvStart(arcTvPeriodSeg(A), next); return "ok"; }
    if (type === "replay") { if (!M.clips.some(c => !c.used)) { M.cap = { t: 0, kind: "shot", q: A.hist.length ? A.hist[A.hist.length - 1].s : A.T[0].sk[0], val: 1, text: "Ukázka opakovaného záběru" }; arcTvCapture(A); } const c = M.clips.filter(x => !x.used)[0]; if (!c) return "zatím není co přehrát, hraj aspoň 2 vteřiny"; arcTvStart({ type: "replay", clip: c }, next); return "ok"; }
    if (type === "fact") { const s = C.zapas.find(x => x.id === id), z = arcTvMatch(); arcTvStart({ type: "fact", text: arcTvTry(s.kdy, z) ? s.text(z) : "UKÁZKA: " + s.text(Object.assign({}, z, { rychlyGol: z.rychlyGol || 42, minuta: z.minuta || 15 })), d: C.delka.prouzek }, next); return "ok"; }
    if (type === "any") { const s = arcTvStory(); if (!s) return "nic neplatí"; arcTvStart({ type: "card", q: s.q, text: s.text, tag: s.s.stitek, use: s, d: C.delka.karta }, next); return s.s.id; }
    const s = C.hraci.find(x => x.id === id), l = A.T.flatMap(T => [...T.sk, T.g]), q = l.find(x => arcTvTry(s.kdy, arcTvData(x))), g = /brankar/.test(String(s.kdy)) && !/!d\.brankar/.test(String(s.kdy)), z = q || (g ? A.T[0].g : A.T[0].sk[0]), D = q ? arcTvData(q) : Object.assign(arcTvData(z), TV_UKAZKA);
    arcTvStart({ type: "card", q: z, data: D, text: s.text(D), tag: q ? s.stitek : "UKÁZKA", d: C.delka.karta }, next); return q ? "platí" : "ukázka";
}

/* ---------- televizní střihy před nástupem: záběry arény, fanoušci, choreo, hráči s lištou statistik ---------- */
function arcPreStart(W) {
    const A = arc, H = A.homeTi, G = 1 - H, der = !!derbyOf(A), rnd = a => a[Math.floor(Math.random() * a.length)], po = db.playoffStage > 0;
    const star = ti => { const pts = s => po ? (s.p.po_g || 0) + (s.p.po_a || 0) : (s.p.g || 0) + (s.p.a || 0), l = A.T[ti].sk.slice().sort((a, b) => pts(b) - pts(a) || b.ovr - a.ovr); return rnd(l.slice(0, 2)) || l[0]; };
    const any = ["crane", "low", "end", "cube"].sort(() => Math.random() - 0.5), gti = Math.random() < 0.5 ? H : G, hero = [[star(H), H], [A.T[gti].g, gti], [star(G), G]].map(([q, ti]) => ({ k: "hero", d: 4.1, q, ti, w: 1, bar: Math.random() < 0.72, act: rnd(q.goalie ? ["", "", "salute"] : ["lean", "salute", "lean", "stand"]) }));
    if (!hero.some(s => s.bar)) hero[0].bar = true; hero.forEach(s => { if (!s.bar) s.d = 2.6; });
    const fans = ti => ({ k: "fans", d: 2.7, ti, r: Math.random(), sd: Math.random() < 0.5 ? -1 : 1 });
    arcWarmStart(W, A.T.map((T, ti) => hero.find(x => x.ti === ti && !x.q.goalie).q)); const warm = (m, ti, d) => { const l = W.wu.filter(e => e.m === m && !e.star && !e.shown), e = rnd(l.filter(e => e.ti === ti)) || rnd(l) || W.wu.find(e => !e.star && !e.shown && e.ti === ti); e.shown = 1; return { k: "warm", d, ti: e.ti, q: e.q, m: e.m, e }; };
    const list = [{ k: "wide", d: 4.2, ti: H, title: 1, sd: Math.random() < 0.5 ? -1 : 1 }, ...(Math.random() < 0.3 || window.__kamTest ? [{ k: "kam", d: 5.2, ti: H }] : []), warm("shoot", H, 3.8), der ? { k: "tifo", d: 4.4, ti: H } : fans(H), warm("groin", H, 3), hero[0], warm(rnd(["hands", "pass", "lap"]), G, 2.8), hero[1], warm("shoot", G, 3.4), warm(rnd(["lean", "lap", "pass"]), G, 2.8), { k: any[0], d: 2.4, ti: G }, hero[2]];
    let t = 0; list.forEach(s => { s.t = t; t += s.d; s.sd = s.sd || (Math.random() < 0.5 ? -1 : 1); }); W.pre = list; W.len = t; W.t = -t; W.si = 0; W.shot = list[0]; W.su = 0;
    arsExcite(0.6);
}
/* ---------- rozstřelba před zápasem ----------
   Každý tým má svůj styl a každý hráč svou oblíbenou činnost (podle jména, takže je pořád stejná).
   shoot = střílí na bránu, pass = přihrávky ve dvojici, hands = kvedlá na místě, lap = běhá dokola, groin = klečí a protahuje třísla, lean = opřený o hokejku kouká na soupeře. */
var ARC_WSTYLE = [
    ["shoot", "shoot", "groin", "lap", "shoot", "pass", "pass"],      // střelci
    ["lap", "lap", "shoot", "groin", "lap", "lean", "hands"],         // běžci
    ["groin", "groin", "groin", "shoot", "lap", "groin", "lean"],     // protahují se společně v kruhu
    ["pass", "pass", "shoot", "groin", "lap", "pass", "pass"],        // přihrávky
    ["lean", "shoot", "groin", "lap", "lean", "hands", "shoot"]];     // psychologové, koukají na soupeře
function arcWHash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h ^= h >>> 13; h = Math.imul(h, 1540483477); return (h ^ h >>> 15) >>> 0; }
function arcWPos(T, u, y) { return { x: ARC.CX - T.dir * u, y: ARC.CY + y }; }      // u = vzdálenost od středové čáry do vlastní půlky
function arcWarmStart(W, stars) {
    const A = arc, n = [0, 2, 3][window.arc3dDebug ? arc3dDebug.q : 0] || 0, st = A.T.map((T, i) => arcWHash("rozstrelba " + A.teams[i]) % ARC_WSTYLE.length); if (st[0] === st[1]) st[1 - A.homeTi] = (st[A.homeTi] + 1) % ARC_WSTYLE.length;
    W.wu = []; W.ex = []; W.balls = []; W.gk = [];
    A.T.forEach((T, ti) => {
        const ex = arcSubRows(ti).bench.filter(p => p.p !== "G").sort((a, b) => b.ovr - a.ovr).slice(0, n).map(p => ({ p, ti, x: 0, y: 0, vx: 0, vy: 0, fx: T.dir, fy: 0, act: null, swT: 0 })); W.ex.push(...ex);
        const left = [...T.sk.filter(q => q !== stars[ti]), ...ex], cnt = {}, add = (q, m) => { q.act = q.trk = null; q.swT = 0; q.wb = q.wl = null; const e = { q, T, ti, m, i: cnt[m] = (cnt[m] || 0) + 1, r: arcWHash(q.p.n + "r") % 1000 / 1000, ph: 0, t: 0 }; W.wu.push(e); return e; };
        add(stars[ti], "lean").star = 1; let list = ARC_WSTYLE[st[ti]].slice(0, left.length); if (list.filter(m => m === "pass").length % 2) list[list.lastIndexOf("pass")] = "hands";
        list.forEach(m => { left.sort((a, b) => arcWHash(b.p.n + m) - arcWHash(a.p.n + m)); add(left.shift(), m); });
        const g = T.g; g.act = null; g.x = T.gx + T.dir * 26; g.y = ARC.CY; g.fx = T.dir; g.fy = 0; W.gk[ti] = { down: 0, y: 0 };
    });
    W.wu.forEach(e => {
        const { q, T, m, i, r } = e, sd = i % 2 ? 1 : -1, at = (u, y) => { const p = arcWPos(T, u, y); e.x = q.x = p.x; e.y = q.y = p.y; }, ball = () => { const b = { x: q.x, y: q.y, z: 0, vx: 0, vy: 0, vz: 0, own: null, st: 0 }; W.balls.push(b); return b; };
        if (m === "lean") { if (e.star) at(150, -18); else at(44 + r * 14, sd * (110 + 62 * i)); const o = arcWPos(T, -320, (r - 0.5) * 300); q.wl = o; q.fx = T.dir; q.fy = 0.35 * (r - 0.3); arcAct(q, "lean"); }
        else if (m === "groin") { const many = W.wu.filter(z => z.ti === e.ti && z.m === "groin").length > 2, a = i * 2.1 + 0.6; if (many) { at(205 + Math.cos(a) * 62, 165 + Math.sin(a) * 62); const c = arcWPos(T, 205, 165); arcFace(q, c.x, c.y, 1); q.wl = c; } else { at(105 + r * 70, sd * (108 + 35 * r)); q.fx = T.dir * 0.75; q.fy = 0.66; q.wl = arcWPos(T, -100, sd * 60); } e.sd = r < 0.5 ? 1 : 0; arcAct(q, e.sd ? "groinR" : "groinL"); }
        else if (m === "hands") { at(250 + 60 * r, -sd * (205 + 40 * i)); q.fx = T.dir; q.fy = 0.3; q.wb = ball(); q.wb.own = q; }
        else if (m === "pass") { const k = Math.ceil(i / 2), a = i % 2; at(a ? 205 : 375, (k === 1 ? -1 : 1) * 235); if (a) { e.b = ball(); e.b.own = q; } e.mate = null; e.k = k; e.v = 1; }
        else if (m === "shoot") { at(318, [-70, 75, 0][(i - 1) % 3]); e.b = ball(); e.ph = 0; e.t = -0.8 * i; for (let k = 0; k < 4; k++) W.balls.push({ x: e.x - T.dir * -(22 + 7 * (k % 2)), y: e.y + 10 * (k - 1.5), z: 0, vx: 0, vy: 0, vz: 0, st: 1 }); }
        else { e.a = i * 1.35 + r; e.w = T.ti === undefined ? (e.ti ? -1 : 1) : (T.ti ? -1 : 1); e.v = 128 + 34 * r; const p = arcWLap(T, e.a); at(0, 0); q.x = p.x; q.y = p.y; }
    });
    W.wu.filter(e => e.m === "pass").forEach(e => { e.mate = W.wu.find(z => z !== e && z.m === "pass" && z.ti === e.ti && z.k === e.k); });
}
function arcWLap(T, a) { const c = Math.cos(a); return arcWPos(T, 300 + c * (c > 0 ? 348 : 225), Math.sin(a) * 305); }      // kolečko po vlastní půlce i za brankou
function arcWarmStep(W, dt) {
    const A = arc, tm = A.time, carry = (q, b, s, w) => { b.own = q; b.z = 0; b.x = q.x + q.fx * 21 - q.fy * s * w; b.y = q.y + q.fy * 21 + q.fx * s * w; };
    W.wu.forEach(e => {
        const { q, T, m } = e; q.swT = Math.max(0, (q.swT || 0) - dt); e.t += dt; if (q.act && /^(stand|salute|run1)$/.test(q.act.k)) { q.vx = q.vy = 0; return; }
        if (m === "lean") q.vx = q.vy = 0;
        else if (m === "groin") { q.vx = q.vy = 0; if (e.t > 7 + e.r * 3) { e.t = 0; e.sd = 1 - e.sd; arcAct(q, e.sd ? "groinR" : "groinL"); } }
        else if (m === "hands") { q.vx = q.vy = 0; carry(q, q.wb, Math.sin(tm * (6.5 + e.r * 3)), 6.5); }
        else if (m === "lap") { let n = 0; while (n++ < 40) { const p = arcWLap(T, e.a); if (Math.hypot(p.x - q.x, p.y - q.y) > 62) break; e.a += 0.02 * e.w; } const p = arcWLap(T, e.a); arcRun(q, p.x, p.y, e.v, dt); }
        else if (m === "pass") {
            q.vx = q.vy = 0; const z = e.mate; if (!z) return; arcFace(q, z.q.x, z.q.y, dt * 2); const b = e.b || z.b; q.wb = b;
            if (b.own === q) { carry(q, b, Math.sin(tm * 8), 3); if (e.t > 0.75 + e.r * 0.5) { e.t = 0; b.own = null; b.to = z; const l = Math.hypot(z.q.x - b.x, z.q.y - b.y) || 1; b.vx = (z.q.x - b.x) / l * 270; b.vy = (z.q.y - b.y) / l * 270; q.swD = 0.26; q.swT = 0.2; q.swA = 0.55; } }
            else if (b.to === e && Math.hypot(b.x - q.x, b.y - q.y) < 24) { b.own = q; b.vx = b.vy = 0; b.to = null; e.t = 0; }
        } else if (m === "shoot") {
            const b = e.b, gx = T.gx, gd = -T.dir;
            if (e.ph === 0) { q.wb = b; b.own = null; b.x = e.x + gd * 20; b.y = e.y; b.z = 0; b.vx = b.vy = b.vz = 0; b.st = 0; const d = arcRun(q, e.x, e.y, 130, dt); if (d < 6) { q.vx = q.vy = 0; arcFace(q, gx, ARC.CY, dt); if (e.t > 0.5) { e.ph = 1; e.t = 0; } } }
            else if (e.ph === 1) { arcRun(q, e.x + gd * 95, e.y * 0.8 + ARC.CY * 0.2, 115, dt); carry(q, b, Math.sin(tm * 9), 5); if (Math.abs(q.x - e.x) > 66) {
                const ty = ARC.CY + (Math.random() * 2 - 1) * 19, v = 430 + Math.random() * 140, l = Math.hypot(gx - b.x, ty - b.y), t = l / v, hz = Math.random() < 0.5 ? 0.1 : 0.3 + Math.random() * 0.75; e.ph = 2; e.t = 0; b.own = null; b.st = 2; b.ti = e.ti; b.vx = (gx - b.x) / l * v; b.vy = (ty - b.y) / l * v; b.vz = hz / t + 2.4 * t; b.sv = Math.random() < 0.62; q.swD = 0.5; q.swT = 0.42; q.swA = 1.3; arsFx("shot", 0.35); } }
            else { q.vx *= Math.exp(-6 * dt); q.vy *= Math.exp(-6 * dt); q.x += q.vx * dt; q.y += q.vy * dt; if (e.t > 0.7) q.wb = null; if (e.t > 1.5) { e.ph = 0; e.t = 0; } else if (e.t > 0.75) arcRun(q, e.x, e.y + 40, 130, dt); }
        }
    });
    W.balls.forEach(b => {
        if (b.own) return; const x0 = b.x; b.x += b.vx * dt; b.y += b.vy * dt; b.z += (b.vz || 0) * dt; b.vz = (b.vz || 0) - 4.8 * dt; if (b.z < 0) { b.z = 0; b.vz = b.vz < -0.6 ? -b.vz * 0.45 : 0; }
        if (b.st !== 2) return; const T = A.T[b.ti], d = T.dir, g = W.gk[b.ti], rel = (b.x - T.gx) * d; if (rel < 120 && !g.down) { g.down = 0.75; g.y = Math.max(-15, Math.min(15, b.y + b.vy * rel / Math.max(60, -b.vx * d) - ARC.CY)); }
        if (b.sv && rel < 34) { b.sv = 0; b.st = 0; b.vx = -b.vx * 0.16; b.vy = (Math.random() - 0.5) * 190; b.vz = 0.8; arsFx("save"); } else if (rel < -15) { b.st = 0; b.vx = b.vy = 0; }
    });
    A.T.forEach((T, ti) => { const g = W.gk[ti], q = T.g; if (q.act && q.act.k === "salute") { q.vx = q.vy = 0; return; } if (g.down > 0) { g.down -= dt; arcAct(q, "down"); if (g.down <= 0) { g.down = 0; q.act = null; } } q.vx = 0; const y = ARC.CY + (g.down ? g.y : Math.sin(tm * 0.9 + ti * 2) * 9); q.vy = (y - q.y) * 6; q.y += q.vy * dt; });
}
function arcWarmEnd() { const W = arc.walk; if (!W || !W.wu) return; W.wu.forEach(e => { e.q.wb = e.q.wl = null; e.q.swT = 0; e.q.act = null; }); W.ex = []; W.balls = []; }
function arcPreStep(dt) {
    const A = arc, W = A.walk, e = W.len + W.t;
    if (!W.cut) { let i = W.pre.length - 1; while (i > 0 && W.pre[i].t > e) i--; if (i !== W.si) { W.si = i; W.shot = W.pre[i]; const s = W.shot; if (s.k === "warm" && s.m === "shoot") { s.q.x = s.e.x; s.q.y = s.e.y; s.e.ph = 0; s.e.t = 0.1; } if (s.k === "tifo") { arsFx("claps"); arsExcite(1.2); arsRoar(); } else if (s.k === "fans") { arsFx("claps"); arsExcite(0.8); } else if (s.k === "hero" && s.ti === A.homeTi) arsExcite(0.9); } }
    const s = W.shot; W.su = Math.min(1, (e - s.t) / s.d);
    if (s.k === "hero" && s.act && e - s.t > 0.7) arcAct(s.q, s.act);
    if (s.k === "hero") { const q = s.q, a = Math.atan2(q.fy, q.fx) + s.sd * 0.8; q.wl = { x: q.x + Math.cos(a) * 400, y: q.y + Math.sin(a) * 400 }; }      // dívá se stranou na hřiště, ne do kamery
    arcWarmStep(W, dt);
}
function arcPreEnd() {      // všichni zpátky do kabiny, zhasne se a začíná nástup
    const A = arc; arcWarmEnd(); A.T.forEach(T => [T.g, ...T.sk].forEach(q => { q.x = ARC.CX; q.y = ARC.Y0 - 25; q.vx = q.vy = 0; q.fx = 0; q.fy = 1; q.act = q.wl = null; })); arsFx("whoosh");
}
function arcPreStats(q, ti) {      // čísla do lišty: v play-off z play-off, jinak ze sezóny
    const p = q.p, t = db.teams[arc.teams[ti]], po = db.playoffStage > 0, n = v => v || 0, cz = (v, d) => v.toFixed(d).replace(".", ",");
    const gp = n(po ? p.po_gp : p.gp);
    if (q.goalie) { const sa = n(po ? p.po_shotsAgainst : t.shotsAgainst), ga = n(po ? p.po_ga : t.ga); return [["ZÁPASY", gp], ["ÚSPĚŠNOST", sa ? cz((1 - ga / sa) * 100, 1) + " %" : "–"], ["PRŮMĚR", gp ? cz(ga / gp, 2) : "–"], ["NULY", n(po ? p.po_so : p.so)], ["CELKEM", Math.round(q.ovr)]]; }
    const g = n(po ? p.po_g : p.g), a = n(po ? p.po_a : p.a); return [["ZÁPASY", gp], ["GÓLY", g], ["ASISTENCE", a], ["BODY", g + a], ["CELKEM", Math.round(q.ovr)]];
}
function arcPreTitle(A) { const S = db.playoffStage, lg = db.teams[A.teams[A.homeTi]].league === 2 ? "1. LIGA" : "EXTRALIGA"; return S > 0 ? ["", "ČTVRTFINÁLE", "SEMIFINÁLE", "FINÁLE", "BARÁŽ O EXTRALIGU"][S] || "PLAY-OFF" : lg + "  ·  " + (db.currentRound + 1) + ". KOLO"; }

/* ---------- předání poháru (jen ve 3D, po zápase, který rozhodl finále) ---------- */
var ARC_CUP_T = [3.2, 4.9, 9.0, 11.8, 16.2, 23.4];      // konce částí: stolek, kapitán jde, zvednutí, štafeta, společná fotka, dvojice a trojice u cedule
function arcCupWinner() {      // kdo právě získal titul: 0 / 1, jinak -1
    const A = arc; if (db.playoffStage !== 3 || A.train || A.score[0] === A.score[1]) return -1; const w = A.score[0] > A.score[1] ? 0 : 1, tn = A.teams[w];
    const pair = (db.playoffPairs || []).find(p => (p.t1 === A.h && p.t2 === A.a) || (p.t1 === A.a && p.t2 === A.h)); return pair && (pair.t1 === tn ? pair.w1 : pair.w2) + 1 >= seriesWinsNeeded() ? w : -1;
}
function arcCupStart(ti, demo) {
    const A = arc; if (ti === undefined) ti = arcCupWinner(); if (A.headless || ti < 0 || A.cupDone || !window.arc3dOn || !arc3dOn()) return false; A.cupDone = !demo;
    A.T.forEach(T => { (T.box || []).forEach(q => T.sk.push(q)); T.box = []; T.pulled = false; });
    const T = A.T[ti], O = A.T[1 - ti], cap = T.sk.find(q => q.p.cap) || T.sk.slice().sort((a, b) => b.ovr - a.ovr)[0], ex = window.arc3dTakeBench ? arc3dTakeBench(ti) : [], all = [cap, ...T.sk.filter(q => q !== cap), T.g, ...ex];
    A.cup = { t: 0, ti, cap, all, ex, opp: [...O.sk, O.g], x: ARC.CX, y: ARC.CY + 16, ph: 0, who: null, from: null, k: 1, demo: !!demo, sec: T.g, lg: demo ? 2 : 1 }; try { const tn = A.teams[ti]; A.cup.zc = demo ? !!window.__cupZc : (db.teams[tn].league === 1 && leagueTable(1)[0] === tn); } catch (e) { A.cup.zc = false; }      /* vyhrál i základní část: na fotce bude i druhý pohár */
    const row = all.filter(q => q !== cap); row.forEach((q, i) => { q.x = ARC.CX + (i - (row.length - 1) / 2) * 27; q.y = ARC.CY - 66 - (i % 2) * 12; }); cap.x = ARC.CX + 84; cap.y = ARC.CY - 26;
    A.cup.opp.forEach((q, i) => { q.x = ARC.CX - T.dir * 235 - (i % 2) * 14; q.y = ARC.CY - 92 + i * 32; q.fx = T.dir; q.fy = 0; q.act = null; arcAct(q, "sad"); });
    all.forEach(q => { q.vx = q.vy = 0; q.fx = 0; q.fy = 1; q.act = null; q.trk = null; q.celeb = q.cel2 = q.cel = 0; arcAct(q, "clap"); });
    const P = A.puck; P.owner = null; P.x = ARC.CX; P.y = ARC.Y1 - 30; P.vx = P.vy = 0; P.goalIn = false; A.state = "cup"; A.ctl = null; A.banner = null; A.goalCard = null; A.cele = null; arsFx("claps"); arsExcite(0.6); return true;
}
function arcCupStep(dt) {
    const A = arc, C = A.cup, t0 = C.t; C.t += dt; const t = C.t, at = x => t0 < x && t >= x, [c0, c1, c2, c3, c4, c5] = ARC_CUP_T, mine = C.ti === 0; C.cut = false;
    if (t < c0) { C.all.forEach(q => arcFace(q, C.x, C.y + 200, dt)); arcFace(C.cap, C.x, C.y, dt); }
    else if (t < c1) {      // kapitán jde pro pohár
        C.ph = 1; arcAct(C.cap, t > c1 - 0.45 ? "hold" : "stand"); if (arcRun(C.cap, C.x, C.y - 21, 92, dt) < 5) { C.cap.vx = C.cap.vy = 0; arcFace(C.cap, C.x, C.y + 100, dt * 2); } if (t > c1 - 0.2 && !C.who) C.who = C.cap;
    } else if (t < c3) {      // zvedne ho, ostatní přiběhnou; pak ho dostane brankář
        const two = t >= c2; C.ph = two ? 3 : 2; C.who = C.who || C.cap; if (at(c1)) { C.boom = 1; arsFx("claps"); arsExcite(1.7); if (mine) arsRoar(); arcFxShake(3); }
        if (at(c2)) { C.from = C.cap; C.who = C.sec; C.k = 0; arsExcite(1); if (mine) arsRoar(); } if (two) C.k = Math.min(1, C.k + dt / 0.7);
        arcAct(C.cap, two && C.k > 0.5 ? "clap" : "lift"); arcFace(C.cap, C.x, C.y + 200, dt); C.cap.vx = C.cap.vy = 0;
        const near = C.all.filter(q => q !== C.cap && q !== C.sec); [C.sec, ...near].forEach((q, i) => { const n = near.length, a = i ? (i - (n + 1) / 2) / Math.max(1, n - 1) * 3.3 : 0, r = i % 2 ? 46 : 64, tx = i ? C.x - Math.sin(a) * r : C.x + 29, ty = i ? C.y - 24 - Math.cos(a) * r * 0.85 : C.y - 20;
            if (arcRun(q, tx, ty, 150 + i * 4, dt) < 5) { q.vx = q.vy = 0; if (q === C.sec) arcFace(q, C.x + 29, C.y + 200, dt); else arcFace(q, C.x, C.y - 10, dt); arcAct(q, q === C.who ? "lift" : i % 3 === 2 ? "clap" : "cheer"); } else arcAct(q, null); });
    } else if (t >= c4) {      // fotky u malé cedule mistrů: kapitán s brankářem a poháry, pak trojice a dvojice spoluhráčů
        const seg = (c5 - c4) / 3, gi = Math.min(2, Math.floor((t - c4) / seg));
        if (C.ph !== 5 || C.gi !== gi) {
            if (!C.grp) { const r = C.all.filter(q => q !== C.cap && q !== C.sec).sort((a, b) => arcWHash(a.p.n + "foto") - arcWHash(b.p.n + "foto")); C.grp = [[r[0], C.cap, C.sec], r.slice(1, 4), r.slice(4, 6)].map(g => g.filter(Boolean)); if (C.grp[2].length < 2) C.grp[2] = [r[0] || C.cap, C.cap]; }
            C.ph = 5; C.gi = gi; C.cut = true; C.from = null; C.k = 1; const g = C.grp[gi], n = g.length; C.who = C.who2 = null;      /* poháry stojí na zemi před cedulí */
            C.all.forEach((q, i) => { if (g.includes(q)) return; q.x = C.x + (i % 2 ? 1 : -1) * (150 + i * 9); q.y = C.y + 30; q.vx = q.vy = 0; q.fx = 0; q.fy = 1; q.act = null; arcAct(q, "clap"); });
            g.forEach((q, i) => { const m = i - (n - 1) / 2, mid = n === 3 && i === 1; q.x = C.x + m * 17; q.y = C.y + 3 - (mid ? 2 : 0); q.vx = q.vy = 0; q.fx = -m * 0.18; q.fy = 1; q.act = null; arcAct(q, q.goalie ? "stand" : mid ? "objim" : "medaile"); });      /* brankář stojí normálně, ne v brankářském postoji */
        }
        const k = (t - c4) - gi * seg; [0.9, 1.7].forEach(x => { if (t0 - c4 - gi * seg < x && k >= x) { C.shot = t; arsFx("ding", 1); } });      /* blesk fotoaparátu */
        if (t >= c5) arcCupEnd();
        return;
    } else {      // týmová fotka: střih, všichni už stojí na místech
        if (C.ph !== 4) { C.ph = 4; C.cut = true; C.who = C.cap; C.from = null; C.k = 1; const rest = C.all.filter(q => q !== C.cap && q !== C.sec), n = rest.length, nf = Math.min(4, Math.floor(n / 2)), fr = rest.slice(0, nf), bk = rest.slice(nf), put = (q, x, y, k) => { q.x = C.x + x; q.y = C.y + y; q.vx = q.vy = 0; q.fx = -x / 260; q.fy = 1; q.act = null; arcAct(q, k); };
            put(C.cap, 0, -34, "lift"); bk.forEach((q, i) => { const s = i % 2 ? 1 : -1, m = (i >> 1) + 1; put(q, s * m * 19, -34 - (m % 2) * 2, "arms"); }); put(C.sec, 0, 0, "down"); fr.forEach((q, i) => { const s = i % 2 ? 1 : -1, m = (i >> 1) + 1; put(q, s * (12 + m * 19), -4, "kneel"); }); C.n = Math.max(bk.length / 2 * 19 + 14, 50); }
        C.cap.vx = C.cap.vy = 0; [c3 + 1.5, c3 + 2.6, c3 + 3.4].forEach(x => { if (at(x)) { C.shot = t; arsFx("ding", 1); } });
    }
    if (t >= c4) arcCupEnd();
}
function arcCupEnd() {
    const A = arc, C = A.cup, demo = C && C.demo; A.cup = null; A.T.forEach(T => [T.g, ...T.sk].forEach(q => { q.act = null; })); if (demo) { arcCleanup(); return; }
    if (!arcBestStart()) arcStartStars();
}

// 1. liga nemá play-off: pohár se předává po posledním kole, když jsou známé i ostatní výsledky
function arcCupLeague2(opp) {
    const me = db.userTeam, t = db.teams[me]; if (!t || t.league !== 2 || db.playoffStage !== 0 || db.currentRound < getTotalRounds() - 1 || leagueTable(2)[0] !== me || !window.arc3dOn || !arc3dOn() || arc) return;
    const bp = window.__bapArc; startArcade(me, opp); window.__bapArc = bp; const A = arc; A.bap = null; document.getElementById("arc-intro").style.display = "none"; ["arc-pause", "arc-sim"].forEach(id => { document.getElementById(id).style.display = "none"; }); arsCtx(); arsApply(); arsCrowdStart(); setTimeout(() => { if (arc === A && !arcCupStart(0, true)) arcCleanup(); }, 250);
}
{ const f = showMatchEnd; showMatchEnd = function (opp) { const r = f.apply(this, arguments); if (window._arcLive) { window._arcLive = false; try { arcCupLeague2(opp); } catch (e) { console.error(e); } } return r; }; }

/* ---------- velikost textů v zápase: stejné měřítko jako zbytek aplikace (uiScaleApply) ---------- */
function arcUiK() {
    const w = innerWidth, h = innerHeight, m = typeof uiMult === "function" ? uiMult() : 1, key = w + "x" + h + "x" + m; if (arcUiK.key === key) return arcUiK.k; arcUiK.key = key;
    const k = arcUiK.k = w < 1000 ? 1 : Math.max(Math.min(1, m), Math.min(3, w / 2000 * m)), s = document.documentElement.style; arcUiK.me = w < 1000 ? 1 : k * 1.25; s.setProperty("--a3k", k.toFixed(3)); s.setProperty("--a3m", arcUiK.me.toFixed(3)); return k;
}
{
    const e = document.createElement("style"); e.textContent = `
    #arc-trh,#arc-trm,#arc-trr{zoom:var(--a3k,1);}
    @media (min-width:1000px){
        #arc-intro,#arc-subp{zoom:var(--a3k,1);left:50% !important;right:auto !important;transform:translateX(-50%);box-sizing:border-box;width:min(1000px,calc(94vw / var(--a3k,1)));}
        #arc-subp{width:min(820px,calc(94vw / var(--a3k,1)));padding:18px 24px !important;gap:7px !important;border:1px solid rgba(148,163,184,.35);}
        #arc-subp [style*="font-size:11px"],#arc-subp [style*="font-size:12px"],#arc-subp [style*="font-size:13px"]{font-size:15px !important;} #arc-subp [style*="width:70px"]{width:92px !important;} #arc-subp [style*="flex:1;font-size:15px"]{font-size:19px !important;} #arc-subp button{font-size:17px;}
        #arc-intro [style*="font-size:13px"]{font-size:16px !important;} #arc-intro [style*="font-size:12px"]{font-size:14px !important;} #arc-intro [style*="font-size:14px"]{font-size:16px !important;}
        #arc-intro>div:first-child{font-size:38px !important;} #arc-intro .arc-opt{font-size:16px !important;padding:8px 18px !important;} #arc-go{font-size:22px !important;position:sticky;bottom:0;z-index:2;flex:none;} #arc-subp img{width:29px !important;height:29px !important;} #arc-subp [data-id]{padding:4px 12px !important;}
        #arc-intro>div[style*="text-align:left"]{columns:2;column-gap:34px;max-width:none !important;padding:16px 22px !important;}
    }`; document.head.append(e); arcUiK(); window.addEventListener("resize", arcUiK);
}

/* ---------- trénink: samostatný režim bez soupeře a bez zápisu do sezóny ----------
   Využívá stejné ovládání, fyziku a střelbu jako zápas. Do uložené hry se zapisují jen osobní rekordy (db.trn). */
var ARC_TRN = {
    free: { n: "Volný trénink", i: "🏒", d: "Prázdná hala, žádný čas. Zkoušej střely, kličky a střely nahoru." },
    targets: { n: "Střelba na cíle", i: "🎯", d: "Trefit všechny čtyři rohy branky co nejrychleji.", u: " s", low: 1 },
    so: { n: "Nájezdy", i: "🥅", d: "Pět samostatných nájezdů na brankáře.", u: " / 5" },
    slalom: { n: "Slalom", i: "🚩", d: "Branky z kuželů, figuríny a zakončení na čas.", u: " s", low: 1 }
};
function arcTrainRec(m) { const r = (db.trn || {})[m]; return r === undefined ? "" : (m === "so" ? r : r.toFixed(1).replace(".", ",")) + ARC_TRN[m].u; }
function arcTrainOpen() { MM.trZ = MM.on ? mmHome : mmClose; if (MM.on) mmTrn(); else mmOpen(() => mmTrn()); }      // výběr týmu, hráče, brankáře a cvičení je v menu.js
function arcTrainGo(mode) {
    const C = MM.tr, ut = db.userTeam, bp = window.__bapArc, ob = db.bap, cl = db.club, gt = C.gk && mmOk(C.gt) ? C.gt : mmTeams().find(t => t !== C.t); if (window.arc3dStage) arc3dStage.close(); MM.stK = "";
    try { db.userTeam = C.t; db.bap = null; if (C.t !== ut) db.club = null; startArcade(C.t, gt); } finally { db.userTeam = ut; db.bap = ob; db.club = cl; window.__bapArc = bp; }      // trénovat jde s hráčem kteréhokoliv týmu
    const A = arc, ov = document.getElementById("arc-ov"), box = ov.querySelector(".arc-box"), intro = document.getElementById("arc-intro"), gp = db.teams[gt].roster.find(q => q.n === C.gp && q.p === "G"); A.bap = null; A.human2 = false; if (C.gk && gp && A.T[1].g.p !== gp) arcSubSwap(1, A.T[1].g, gp); A.train = { mode: "", sk: A.T[0].sk.slice(), opp: A.T[1].sk.slice(), g: A.T[0].g, gk: C.gk };
    // než se hřiště načte, nikdo na něm nestojí
    A.T.forEach(T => { T.sk = []; T.pulled = true; T.g.y = ARC.Y1 + 70; }); A.ctl = null; A.puck.owner = null; A.puck.x = ARC.GR - 240; A.puck.y = ARC.CY; intro.textContent = ""; [["background", "none"], ["backdrop-filter", "none"], ["animation", "none"]].forEach(([k, v]) => intro.style.setProperty(k, v, "important"));
    const mk = (t, css, x) => { const e = document.createElement(t); e.style.cssText = css || ""; if (x !== undefined) e.textContent = x; return e; };
    // spodní tlačítka
    const bar = ov.lastElementChild, sim = document.getElementById("arc-sim"); if (sim) { sim.textContent = "🚪 Ukončit trénink"; sim.onclick = arcTrainExit; } const ps = document.getElementById("arc-pause"), bb = (id, x, col, fn) => { const b = mk("button", "display:none;background:" + col + ";color:#fff;border:0;border-radius:8px;padding:6px 14px;cursor:pointer;font-weight:700;", x); b.id = id; b.onclick = () => { b.blur(); fn(); }; bar.insertBefore(b, ps.nextSibling); return b; }; bb("arc-tb1", "🎯 Cvičení", "#7c3aed", arcTrainExit); bb("arc-tb2", "🔄 Nový míček", "#d97706", () => arcTrainBall(true));
    // horní panel a hlášky
    const hd = mk("div", "position:absolute;left:0;right:0;top:0;height:7%;z-index:3;display:none;align-items:center;justify-content:space-between;padding:0 12px;box-sizing:border-box;background:linear-gradient(180deg,#0b1220,#16213a);border-radius:10px 10px 0 0;color:#fff;font-family:Oswald,'Arial Narrow',sans-serif;line-height:1.15;pointer-events:none;"); hd.id = "arc-trh"; hd.append(mk("div", "flex:1;text-align:left;font-size:15px;"), mk("div", "font-size:30px;font-weight:700;color:#fbbf24;padding:0 8px;white-space:nowrap;"), mk("div", "flex:1;display:flex;justify-content:flex-end;align-items:center;gap:8px;text-align:right;font-size:13px;color:#cbd5e1;")); box.append(hd);
    const ms = mk("div", "position:absolute;left:0;right:0;top:15%;z-index:3;text-align:center;pointer-events:none;font:700 30px Oswald,'Arial Narrow',sans-serif;line-height:1.2;color:#fff;text-shadow:0 2px 10px #000,0 0 3px #000;opacity:0;"); ms.id = "arc-trm"; box.append(ms);
    const t0 = performance.now(), cekej = () => { if (arc !== A || A.train.mode) return; const t = performance.now() - t0; if (window.arc3dOn && arc3dOn() && t > 400 || db.arcGfx === "2d" && t > 300 || t > 9000) arcTrainRun(mode); else setTimeout(cekej, 80); }; A.train.chci = mode; cekej();
}
function arcTrainExit() { arcCleanup(); if (MM.on && MM.tr) mmTrn(4); }      // zpátky na výběr cvičení
function arcTrainSound() { arsCtx(); arsApply(); }
function arcTrainMsg(x, col) { const e = document.getElementById("arc-trm"); if (!e) return; e.textContent = x; e.style.color = col || "#fff"; e.style.transition = "none"; e.style.opacity = 1; void e.offsetWidth; e.style.transition = "opacity .5s 1.1s"; e.style.opacity = 0; }
function arcTrainRun(mode) {
    const A = arc, K = A.train, M = ARC_TRN[mode]; if (!K || !M) return; document.getElementById("arc-intro").style.display = "none"; const rs = document.getElementById("arc-trr"); if (rs) rs.remove(); ["arc-tb1", "arc-tb2"].forEach(id => { const b = document.getElementById(id); if (b) b.style.display = ""; }); document.getElementById("arc-trh").style.display = "flex"; arcTrainSound();
    const C = MM.tr, pl = db.teams[A.teams[0]].roster.find(p => p.n === C.p && p.p !== "G"); let me = K.sk.find(q => q.p === pl); if (!me) { me = K.sk.find(q => q.role === (pl && pl.p === "D" ? "D" : "F")) || K.sk[0]; if (pl) arcSubSwap(0, me, pl); } const gk = mode === "so" || (mode === "free" && K.gk); Object.assign(K, { mode, me, t: 0, on: false, done: false, shots: 0, goals: 0, hits: 0, n: 0, res: [], wait: 0, free: 0, gi: 0, pen: 0, line: 132, gates: null, tg: null, fig: null, sv: A.saves[1], gkOn: gk, end: 0 });
    A.T[0].sk = [me]; A.T[0].box = []; A.T[0].pulled = true; A.T[1].box = []; A.T[1].pulled = !gk; A.T[1].sk = []; A.T[1].g.xo = 0; A.T[1].g.hold = 0; A.T[1].g.fool = 0; A.human = true; A.human2 = false; A.aiSpd = A.stealK = A.rangeK = 1; A.score = [0, 0]; A.per = 1; A.events = []; A.hist = []; A.queued = null; A.wd = null; A.ph = null; me.act = null; me.trk = null;
    if (mode === "targets") K.tg = [[0, -1], [0, 1], [1, -1], [1, 1]].map(([hi, s]) => ({ hi, s, hit: 0 }));
    if (mode === "slalom") { K.gates = [[235, -78], [345, 76], [455, -78], [565, 76], [675, -60]].map(([x, y]) => ({ x: ARC.GR - 856 + x, y: ARC.CY + y, h: 25 })); K.fig = K.opp.slice(0, 3).map((q, i) => { q.ax = ARC.GR - 566 + i * 110; q.ay = ARC.CY + (i % 2 ? 12 : -12); return q; }); A.T[1].sk = K.fig; }
    arcTrainPlace(); A.state = "play"; A.banner = null; arsFx("whistle"); arcTrainHud(true); if (mode !== "free") arcTrainMsg(mode === "so" ? "NÁJEZD 1 / 5" : mode === "targets" ? "Horní terče: " + arcTrainHow() : "ČAS BĚŽÍ OD PRVNÍHO POHYBU");
}
function arcTrainPlace() {      // hráč na start s míčkem
    const A = arc, K = A.train, s = K.me; Object.assign(s, { x: K.mode === "slalom" ? ARC.GR - 726 : K.mode === "free" || K.mode === "targets" ? ARC.GR - 256 : ARC.CX, y: ARC.CY, vx: 0, vy: 0, fx: 1, fy: 0, hold: 0, nosteal: 0, hitCd: 0, hitT: 0, stun: 0, fall: 0, dk: 0, trk: null }); A.T[1].g.y = ARC.CY; A.T[1].g.fool = 0; arcTrainGive();
}
function arcTrainGive() { const A = arc, K = A.train, s = K.me, P = A.puck; P.goalIn = false; P.shotBy = null; P.rebT = -9; P.airT = 0; P.hi = 0; P.cd = 0; A.rip = null; A.queued = null; arcGive(s); arcSetCtl(0, s); P.x = s.x + s.fx * 13; P.y = s.y + s.fy * 13; P.px = P.x; P.py = P.y; P.vx = P.vy = 0; s.trk = null; K.wait = 0; K.free = 0; K.live = false; K.sv = A.saves[1]; }
function arcTrainBall(hand) { const A = arc, K = A && A.train; if (!K || A.state !== "play" || K.done) return; if (K.mode === "so") { if (hand && !K.wait) arcTrainShot(false, "NOVÝ POKUS"); return; } arcTrainGive(); }
function arcTrainShot(goal, why) {      // konec pokusu v nájezdech
    const A = arc, K = A.train; if (K.wait) return; K.res.push(goal ? 1 : 0); if (goal) K.hits++; K.wait = goal ? 1.7 : 1.4; arcTrainMsg(goal ? "GÓL!" : why, goal ? "#facc15" : "#f87171"); arcTrainHud(true);
}
function arcTrainGoal(ti) {      // volá se místo zápasového gólu
    const A = arc, K = A.train, P = A.puck, hi = arcHiOn(P), dy = P.y - ARC.CY, far = P.sx === undefined ? 0 : Math.hypot(ARC.GR - P.sx, ARC.CY - P.sy), own = ti !== 0; P.goalIn = true; P.hi = 0; P.airT = 0; P.owner = null; A.rip = { x: own ? ARC.GL : ARC.GR, t: 0, y: P.y }; P.vx = P.vy = 0; arsFx("save"); arcFxShake(2); K.live = false;
    if (own) { K.wait = K.wait || 0.9; return; } arcFxBurst(ARC.GR, ARC.CY, 26, ["#facc15", "#ffffff", "#f97316"], 220, 0.8);
    if (K.mode === "free") { K.goals++; arsFx("ding", 2); arcTrainMsg(hi ? "GÓL POD BŘEVNO!" : "GÓL!", "#facc15"); K.wait = 1.2; }
    else if (K.mode === "so") { arsFx("ding", 2); arcTrainShot(true); }
    else if (K.mode === "slalom") { if (K.gi < K.gates.length) { arcTrainMsg("Nejdřív projeď všechny branky", "#f87171"); K.wait = 0.8; } else { arsFx("claps"); arcTrainDone(K.t + K.pen); } }
    else if (K.mode === "targets") {
        const t = K.tg.find(q => q.hi === (hi ? 1 : 0) && q.s === Math.sign(dy)), mid = Math.abs(dy) < 6.5; K.wait = 0.75;
        if (far < K.line) arcTrainMsg("Střílej zpoza modré čáry", "#38bdf8"); else if (mid) arcTrainMsg("Doprostřed – miř k tyči", "#cbd5e1"); else if (t.hit) arcTrainMsg(!hi && K.tg.some(q => q.hi && !q.hit) ? "Tenhle už máš · nahoru: " + arcTrainHow() : "Tenhle už máš", "#cbd5e1");
        else { t.hit = A.time; K.hits++; arsFx("ding", K.hits); if (K.hits === 4) { arsFx("claps"); arcTrainDone(K.t); } else arcTrainMsg("ZÁSAH!  " + K.hits + " / 4", "#facc15"); }
    }
    arcTrainHud(true);
}
// střelba na cíle: střela nahoru nikdy nepřeletí branku a míří na terč podle drženého směru, bez směru na ten, který ještě chybí
function arcTrainAim() {
    const A = arc, K = A.train, P = A.puck, hi = arcHiOn(P) ? 1 : 0, iv = arcInputVec(0), own = Math.sign(P.vy) || 1, free = K.tg.filter(t => t.hi === hi && !t.hit), tri = Math.random() + Math.random() - 1; if (P.vx <= 0) return;
    const sd = Math.abs(iv.y) > 0.35 ? Math.sign(iv.y) : free.length && !free.some(t => t.s === own) ? free[0].s : own, v = Math.hypot(P.vx, P.vy), a = Math.atan2(ARC.CY + sd * 15 + tri * 9 - P.y, ARC.GR - P.x); P.vx = Math.cos(a) * v; P.vy = Math.sin(a) * v; if (hi) P.hz = 0.83 + tri * 0.1;
}
function arcTrainHow() { const A = arc; return A.touchOn ? "podrž, posuň k brance a pusť" : A.pad ? "RB + A nebo RB + pravá páka ▲" : "klávesa G"; }
function arcTrainPick() { const K = arc.train; arcTrainRun(K.chci || "free"); }
function arcTrainDone(v) {
    const A = arc, K = A.train, M = ARC_TRN[K.mode], best = (db.trn || {})[K.mode], rec = best === undefined || (M.low ? v < best - 0.049 : v > best); K.done = true; K.end = 1.1; K.val = v; K.rec = rec; if (rec && (v > 0 || M.low)) { db.trn = db.trn || {}; db.trn[K.mode] = M.low ? Math.round(v * 10) / 10 : v; save(); } else K.rec = false;
}
function arcTrainResult() {
    const A = arc, K = A.train, M = ARC_TRN[K.mode], box = document.querySelector("#arc-ov .arc-box"); A.state = "train"; K.endT = A.time; A.ctl = null; const el = document.createElement("div"); el.id = "arc-trr"; el.style.cssText = "position:absolute;left:6%;right:6%;top:26%;z-index:5;display:flex;flex-direction:column;align-items:center;gap:8px;padding:22px 16px;background:rgba(8,14,30,.94);border:1px solid rgba(250,204,21,.6);border-radius:16px;color:#e2e8f0;font-family:Oswald,'Arial Narrow',sans-serif;line-height:1.25;text-align:center;";
    const add = (t, css, x) => { const e = document.createElement(t); e.style.cssText = css; e.textContent = x; el.append(e); return e; }; add("div", "font-size:17px;color:#cbd5e1;", M.n); add("div", "font-size:54px;font-weight:700;color:#facc15;line-height:1;", (M.low ? K.val.toFixed(1).replace(".", ",") : K.val) + M.u); if (K.pen) add("div", "font-size:13px;", "z toho " + K.pen + " s za ztráty míčku"); add("div", "font-size:17px;font-weight:700;color:" + (K.rec ? "#4ade80" : "#94a3b8"), K.rec ? "NOVÝ REKORD!" : arcTrainRec(K.mode) ? "rekord: " + arcTrainRec(K.mode) : "");
    const r = document.createElement("div"); r.style.cssText = "display:flex;gap:10px;flex-wrap:wrap;justify-content:center;margin-top:6px;"; [["Znovu (Enter)", "#16a34a", () => arcTrainRun(K.mode)], ["Jiné cvičení", "#7c3aed", arcTrainExit]].forEach(([x, c, fn]) => { const b = document.createElement("button"); b.textContent = x; b.style.cssText = "border:0;border-radius:999px;padding:11px 22px;font-size:16px;font-weight:700;cursor:pointer;color:#fff;background:" + c; b.onclick = fn; r.append(b); }); el.append(r); box.append(el); if (K.rec) arsFx("claps");
}
function arcTrainHud(force) {
    const A = arc, K = A.train, h = document.getElementById("arc-trh"); if (!h || !K.mode) return; const M = ARC_TRN[K.mode], f1 = v => v.toFixed(1).replace(".", ","), mid = K.mode === "so" ? K.hits + " / 5" : K.mode === "free" ? K.goals + " / " + K.shots : f1(K.t + K.pen), key = mid + K.hits + K.gi + K.res.length; if (!force && K.hk === key) return; K.hk = key;
    h.children[0].textContent = M.n; if (K.tg) { const e = document.createElement("div"); e.style.cssText = "font-size:11px;color:#cbd5e1;"; e.textContent = A.touchOn ? "nahoru: posuň k brance" : A.pad ? "nahoru: RB + A" : "nahoru: klávesa G"; h.children[0].append(e); } h.children[1].textContent = mid; const r = h.children[2], rec = arcTrainRec(K.mode); r.textContent = ""; const dot = (on, col) => { const d = document.createElement("i"); d.style.cssText = "display:inline-block;width:11px;height:11px;border-radius:50%;border:1.5px solid #94a3b8;background:" + (on ? col : "transparent"); return d; };
    if (K.tg) { const g = document.createElement("span"); g.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:3px 16px;border:2px solid #ef4444;border-bottom:0;padding:3px 4px;"; [[1, -1], [1, 1], [0, -1], [0, 1]].forEach(([hi, s]) => g.append(dot(K.tg.find(q => q.hi === hi && q.s === s).hit, "#22c55e"))); r.append(g); }
    else if (K.mode === "so") for (let i = 0; i < 5; i++) r.append(dot(K.res[i] !== undefined, K.res[i] ? "#22c55e" : "#ef4444")); else if (K.mode === "slalom") r.append("branka " + Math.min(K.gi + 1, K.gates.length) + " / " + K.gates.length); else r.append("góly / střely"); if (rec && !K.tg && K.mode !== "so") r.append(" · " + rec);
}
function arcTrainTick(dt) {
    const A = arc, K = A.train, P = A.puck, s = K.me; A.clock = ARC.PER; A.exc = 0; A.shots = [0, 0]; if (!K.mode || A.state !== "play") return;
    if (A.ctl !== s) arcSetCtl(0, s); if (K.done) { K.end -= dt; if (K.end <= 0) arcTrainResult(); return; }
    const iv = arcInputVec(0); if (!K.on && (Math.hypot(iv.x, iv.y) > 0.1 || P.owner !== s)) K.on = true; if (K.on) K.t += dt;
    if (K.fig) K.fig.forEach(q => { Object.assign(q, { x: q.ax, y: q.ay, vx: 0, vy: 0, nosteal: 9, hitCd: 9, hitT: 0, stun: 0, fall: 0, hold: 0 }); arcFace(q, s.x, s.y, dt); });
    if (P.owner && P.owner.ti === 1 && !P.owner.goalie) { K.pen += 2; arcTrainMsg("ZTRÁTA  +2 s", "#f87171"); arcTrainGive(); s.nosteal = 1; }
    // střela se počítá jednou
    if (P.shotBy === s && !P.owner && K.shT !== P.shotT) { K.shT = P.shotT; K.shots++; K.live = true; if (K.mode === "targets") arcTrainAim(); }
    const held = P.owner && P.owner.goalie, saved = A.saves[1] > K.sv; if (held) P.owner.hold = 99;
    if (K.wait > 0) { K.wait -= dt; if (K.wait <= 0) { K.wait = 0; if (K.mode === "so") { if (K.res.length >= 5) { arcTrainDone(K.hits); return; } arcTrainPlace(); arcTrainMsg("NÁJEZD " + (K.res.length + 1) + " / 5"); K.t = 0; K.on = false; } else arcTrainGive(); } }
    else if (K.mode === "so") { const sp = Math.hypot(P.vx, P.vy); K.free = P.owner === s ? 0 : K.free + dt; if (held || (saved && K.live)) arcTrainShot(false, "ZÁKROK"); else if (!P.owner && K.free > 0.5 && (sp < 45 || P.x > ARC.GR + 4 || K.free > 2.4)) arcTrainShot(false, "VEDLE"); else if (K.t > 12) arcTrainShot(false, "ČAS VYPRŠEL"); }
    else if (held) { if (K.free !== -1) arcTrainMsg("ZÁKROK", "#93c5fd"); K.free = -1; K.wait = 0.9; }
    else if (!P.owner) { const sp = Math.hypot(P.vx, P.vy); K.free = Math.max(0, K.free) + dt; if (K.live && ((K.free > 0.6 && sp < 50) || K.free > 2 || (P.x > ARC.GR + 6 && K.free > 0.5))) { if (K.mode === "targets" || K.mode === "slalom") arcTrainMsg("VEDLE", "#cbd5e1"); arcTrainGive(); } } else K.free = 0;
    if (K.gates && K.gi < K.gates.length && P.owner === s) { const p = K.gates[K.gi]; if (K.px !== undefined && K.px < p.x && s.x >= p.x) { if (Math.abs(s.y - p.y) < p.h) { K.gi++; arsFx("ding", Math.min(3, K.gi)); arcFxRing(p.x, p.y, "#22c55e", 34); if (K.gi === K.gates.length) arcTrainMsg("TEĎ DO BRANKY!", "#facc15"); } else arcTrainMsg("Mimo branku – vrať se", "#f87171"); } } K.px = s.x;
    arcTrainHud();
}
// cíle, kužely a čára v původní 2D grafice
function arcTrainDraw2D() {
    const A = arc, K = A.train; if (!K || !K.mode || A.state === "pause" || A.state === "intro") return; const c = A.ctx, m = A.lcam || { z: 1, ox: 0, oy: 0 }, pt = (x, y) => { const q = arcScr(x, y); return { x: q.x * m.z + m.ox, y: q.y * m.z + m.oy }; }; c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
    (K.gates || []).forEach((p, i) => { const a = pt(p.x, p.y - p.h), b = pt(p.x, p.y + p.h); c.strokeStyle = i < K.gi ? "#22c55e" : i === K.gi ? "#fde047" : "rgba(148,163,184,.7)"; c.lineWidth = i === K.gi ? 4 : 2; c.setLineDash([7, 6]); c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke(); c.setLineDash([]); [a, b].forEach(q => { c.fillStyle = "#ff6a13"; c.beginPath(); c.arc(q.x, q.y, 7, 0, 7); c.fill(); c.fillStyle = "#fff"; c.beginPath(); c.arc(q.x, q.y, 3, 0, 7); c.fill(); }); });
    if (K.tg) { const g = pt(ARC.GR, ARC.CY); c.strokeStyle = "rgba(56,189,248,.7)"; c.lineWidth = 2; c.beginPath(); c.arc(g.x, g.y, K.line * m.z * ARC_Q, 0, Math.PI); c.stroke(); K.tg.forEach(t => { if (t.hit) return; const q = pt(ARC.GR + (t.hi ? 12 : 1), ARC.CY + t.s * 15); c.fillStyle = "#dc2626"; c.beginPath(); c.arc(q.x, q.y, 6, 0, 7); c.fill(); c.fillStyle = "#fff"; c.beginPath(); c.arc(q.x, q.y, 3, 0, 7); c.fill(); }); }
    c.restore();
}

/* =====================================================================
   RIVALITA: derby, bilance, doma / v kalendáři / v zápase; číslo hráče
   ===================================================================== */
var RIV = [      // [tým, tým, název, žhavost 1–3]
    ["HBC Pardubice", "HBC Svítkov Stars Pardubice", "Pardubické derby", 3], ["HBC Pardubice", "HBC Hradec Králové 1988", "Východočeské derby", 3], ["HBC Hostivař", "HC Kert Park Praha", "Pražské derby", 3],
    ["HBC Plzeň", "TJ Snack Dobřany", "Plzeňské derby", 3], ["SK Jihlava", "HBC Flyers Jihlava", "Jihlavské derby", 3], ["Eagles Brno", "HBK Bulldogs Brno", "Brněnské derby", 3],
    ["HBC Hodonín", "HBK Kyjov", "Derby Hodonínska", 3], ["SK Sudoměřice", "HBC Hodonín", "Derby Hodonínska", 2], ["SK Sudoměřice", "HBK Kyjov", "Derby Hodonínska", 2],
    ["Ježci Heřmanův Městec", "HBC Pardubice", "Derby Pardubicka", 2], ["Ježci Heřmanův Městec", "HBC Svítkov Stars Pardubice", "Derby Pardubicka", 2], ["SK Hokejbal Letohrad", "HBC Hradec Králové 1988", "Souboj východu Čech", 2], ["SK Hokejbal Letohrad", "HBC Pardubice", "Krajské derby", 2],
    ["HBC Kladno", "HBC Tygři Mladá Boleslav", "Středočeské derby", 2], ["HBC Kladno", "HBC Hostivař", "Kladno proti Praze", 2], ["HBC Kladno", "HC Kert Park Praha", "Kladno proti Praze", 2],
    ["SK Jihlava", "JVSK Slza Okříšky", "Derby Vysočiny", 2], ["HBC Flyers Jihlava", "JVSK Slza Okříšky", "Derby Vysočiny", 2]
];
function rivKey(a, b) { return a < b ? a + "|" + b : b + "|" + a; }
function rivDb() {      // bilance se ukládá se sezónou; při prvním použití se doplní z letošních zápasů
    if (!db.riv) { db.riv = { own: {}, h: {} }; Object.keys(db.roundLog || {}).forEach(k => (db.roundLog[k] || []).forEach(g => rivAdd(g.h, g.a, g.hs, g.as, g.po))); } return db.riv;
}
function rivAdd(h, a, hs, as, po) {
    const me = db.userTeam; if ((h !== me && a !== me) || hs === as) return; const H = db.riv.h, k = rivKey(h, a), e = H[k] = H[k] || { w: {}, n: 0, po: 0, st: "", sn: 0 }, w = hs > as ? h : a; e.n++; e.w[w] = (e.w[w] || 0) + 1; if (po) e.po++; if (e.st === w) e.sn++; else { e.st = w; e.sn = 1; } e.last = [h, a, hs, as, db.seasonYear];
}
// rivalita dvojice: pevná derby, rival vybraný hráčem, nebo vzniklá v play-off
function rivOf(a, b) {
    if (!a || !b || a === b || !db.teams[a] || !db.teams[b]) return null; const c = n => n.replace(/ (JUN|STŽ) \d\d\/\d\d$/, ""), x = c(a), y = c(b), f = RIV.find(r => (r[0] === x && r[1] === y) || (r[0] === y && r[1] === x)), D = rivDb(), own = (a === db.userTeam && D.own[a] === b) || (b === db.userTeam && D.own[b] === a), po = (D.h[rivKey(a, b)] || {}).po || 0;
    if (f) return { nm: f[2], lv: Math.min(3, f[3] + (own || po > 4 ? 1 : 0)), own }; if (own) return { nm: "Souboj rivalů", lv: po > 4 ? 3 : 2, own }; if (po >= 3) return { nm: "Odveta z play-off", lv: po > 7 ? 2 : 1, own: false }; return null;
}
function rivBil(a, b) { const e = rivDb().h[rivKey(a, b)]; return e ? { w: e.w[a] || 0, l: e.w[b] || 0, st: e.st, sn: e.sn, last: e.last } : { w: 0, l: 0, st: "", sn: 0 }; }
function rivFill(h, a) { const r = rivOf(h, a); return r ? r.lv * 0.06 : 0; }      // na derby přijde víc lidí
function rivMark(opp) { const r = rivOf(db.userTeam, opp); return r ? `<span title="${r.nm}">${"🔥".repeat(r.lv)}</span>` : ""; }
function rivStreak(s, me) { if (s.sn < 2) return ""; const w = s.st === me, n = s.sn; return n + " " + (w ? (n < 5 ? "výhry" : "výher") : (n < 5 ? "prohry" : "proher")) + " v řadě"; }
function derbyOf(A) { if (A.train || A.headless) return null; if (A.derby === undefined) A.derby = rivOf(A.h, A.a); return A.derby; }
function rivPick(v) { const D = rivDb(); if (v) D.own[db.userTeam] = v; else delete D.own[db.userTeam]; save(); showHome(); }
function rivHome() {
    const w = document.querySelector("#view .hm-wrap"); if (!w || w.querySelector(".riv-card")) return; const me = db.userTeam, opp = window.currentMatchOpponent && window.currentMatchOpponent !== "WATCH" ? window.currentMatchOpponent : null, r = opp && rivOf(me, opp), el = h => { const d = document.createElement("div"); d.innerHTML = h; return d.firstElementChild; };
    if (r) { const s = rivBil(me, opp), dif = w.querySelector(".hm-diff"), x = [s.w + s.l ? "bilance " + s.w + " : " + s.l : "první vzájemný zápas", rivStreak(s, me)].filter(Boolean).join(" · "); if (dif) dif.before(el(`<div class="riv-hero" style="display:inline-block;margin:2px auto 10px;padding:7px 20px;border-radius:999px;background:linear-gradient(90deg,#dc2626,#f97316);color:#fff;font-size:17px;font-weight:800;box-shadow:0 6px 22px rgba(239,68,68,.45)">${"🔥".repeat(r.lv)} ${r.nm} <span style="font-weight:600;opacity:.95">· ${x}</span></div>`)); }
    const L = db.teams[me].league, all = Object.keys(db.teams).filter(t => t !== me), riv = all.map(t => ({ t, r: rivOf(me, t) })).filter(q => q.r).sort((a, b) => (db.teams[b.t].league === L) - (db.teams[a.t].league === L) || b.r.lv - a.r.lv), own = rivDb().own[me] || "";
    const next = t => { if (db.playoffStage === 0) for (let i = db.currentRound + (db.matchPlayed ? 1 : 0), n = getTotalRounds(); i < n; i++) { const f = getFixture(me, i); if (f && f.opp === t) return (i + 1) + ". kolo " + (f.home ? "doma" : "venku"); } return db.teams[t].league !== L ? "letos hraje jinou ligu" : "letos už odehráno"; };
    const row = q => { const s = rivBil(me, q.t), k = rivStreak(s, me); return `<div class="hm-ld" style="cursor:default"><img src="${db.teams[q.t].logo}" style="border-radius:0;object-fit:contain;background:none"><div class="hm-ld-n"><b>${q.t}</b><small>${"🔥".repeat(q.r.lv)} ${q.r.nm} · ${next(q.t)}</small></div><div class="hm-ld-s"><b>${s.w} : ${s.l}</b><small>${k || "výhry : prohry"}</small></div></div>`; };
    const opt = l => all.filter(t => db.teams[t].league === l).sort((a, b) => a.localeCompare(b, "cs")).map(t => `<option ${t === own ? "selected" : ""}>${t}</option>`).join("");
    const card = el(`<div class="hm-card riv-card"><h3>Rivalové</h3>${riv.slice(0, 4).map(row).join("") || `<div style="font-size:14px;color:#94a3b8;padding:4px 0 8px">Zatím žádný rival. Vyber si ho, nebo vznikne sám, když se spolu potkáte v play-off.</div>`}<label style="display:flex;align-items:center;gap:10px;margin-top:12px;font-size:14px;color:#94a3b8">Tvůj rival <select onchange="rivPick(this.value)" style="flex:1;min-width:0;width:0;padding:8px 10px;border-radius:8px;font-size:14px"><option value="">– nevybrán –</option><optgroup label="Extraliga">${opt(1)}</optgroup><optgroup label="1. liga">${opt(2)}</optgroup></select></label></div>`);
    const col = w.querySelector(".hm-grid > div"); if (col) col.append(card);
}
// v zápase: hlasitější publikum, které se jen tak neztiší
function derbyTick(A, dt) { if (A.state !== "play" || !derbyOf(A) || A.hush > 0) return; A.exc = Math.max(A.exc || 0, 0.1 + 0.07 * A.derby.lv); if (A.chT > 0) A.chT -= dt * 0.8; }
{
    const wrap = (n, f) => { const o = window[n]; window[n] = function () { return f.call(this, o, arguments); }; }, safe = f => { try { return f(); } catch (e) { console.error(e); } };
    wrap("showHome", (o, a) => { const r = o.apply(null, a); safe(rivHome); return r; });
    wrap("updateStats", (o, a) => {
        const [h, w, hs, as] = a, me = db.userTeam, mine = h === me || w === me, D = mine && safe(() => { rivDb(); return rivOf(h, w); }), r = o.apply(null, a); if (!mine) return r;
        safe(() => { rivAdd(h, w, hs, as, db.playoffStage > 0); if (D && db.club && db.club.last) { const C = db.club, d = (h === me) === (hs > as) ? 2 : -2, v = Math.max(0, Math.min(100, C.hype + d)); C.last.dh += v - C.hype; C.hype = C.last.hype = v; } }); return r;
    });
    wrap("showMatchEnd", (o, a) => { const r = o.apply(null, a); safe(() => {
        const L = db.lastResult, me = db.userTeam, h = L.h || me, op = h === me ? L.a || a[0] : h, D = rivOf(me, op), b = document.querySelector("#view .shots-label"); if (!D || !b) return; const s = rivBil(me, op), win = (h === me) === (L.hS > L.aS), k = rivStreak(s, me), e = document.createElement("div");
        e.className = "riv-end"; e.style.cssText = `display:block;width:fit-content;margin:8px auto;padding:7px 18px;border-radius:999px;font-size:16px;font-weight:800;color:#fff;background:${win ? "linear-gradient(90deg,#16a34a,#65a30d)" : "linear-gradient(90deg,#7f1d1d,#b91c1c)"}`; e.textContent = `🔥 ${D.nm}: ${win ? "VÝHRA!" : "prohra"} · bilance ${s.w} : ${s.l}${k ? " · " + k : ""}`; b.after(e); }); return r; });
    wrap("arcNew", (o, a) => { const r = o.apply(null, a); safe(() => { const A = arc; if (A.headless) return; const D = derbyOf(A); if (D && !A.uHome && A.hall) { const f = Math.min(1, A.hall.fill + D.lv * 0.1); A.hall = Object.assign({}, A.hall, { fill: f, att: Math.round(A.hall.cap * f) }); } }); return r; });
    wrap("startArcade", (o, a) => { const r = o.apply(null, a); safe(() => { const D = arc && derbyOf(arc), t = document.querySelector("#arc-intro > div"); if (!D || !t) return; const s = rivBil(arc.teams[0], arc.teams[1]), e = document.createElement("div"); e.className = "riv-intro"; e.style.cssText = "padding:8px 22px;border-radius:999px;background:linear-gradient(90deg,#dc2626,#f97316);font-size:18px;font-weight:800;color:#fff;"; e.textContent = "🔥".repeat(D.lv) + " " + D.nm + (s.w + s.l ? " · bilance " + s.w + " : " + s.l : ""); t.after(e); }); return r; });
    safe(rivHome);
}

/* ---------- číslo hráče: políčko v kartě hráče ---------- */
function nrBoxHtml(n, p) { return `<label style="display:inline-flex;align-items:center;gap:8px;margin-top:8px;font-size:14px;color:#cbd5e1;">Číslo dresu <input type="number" min="1" max="99" value="${arcNum(p)}" onchange="nrSet('${encodeURIComponent(n).replace(/'/g, "%27")}', this.value)" style="width:64px;padding:5px 8px;border-radius:8px;border:1px solid #475569;background:#0f172a;color:#fff;font-size:16px;font-weight:800;text-align:center;"></label>`; }
function nrSet(enc, v) {
    const n = decodeURIComponent(enc), f = findPlayer(n), x = Math.round(+v); if (!f) return; if (!(x >= 1 && x <= 99)) { openPlayerDetail(enc); return; } const old = arcNum(f.p), o = db.teams[f.tn].roster.find(q => q !== f.p && arcNum(q) === x); if (x === old) return;
    f.p.nr = x; if (o) o.nr = old; save(); openPlayerDetail(enc); if (o) { const i = document.querySelector("#pl-modal input[type=number]"); if (i) { const s = document.createElement("small"); s.style.cssText = "display:block;margin-top:4px;color:#fbbf24;font-size:13px;"; s.textContent = `Číslo ${x} měl ${o.n}, teď má ${old}.`; i.parentNode.after(s); } }
}

/* ---------- přesné přihrávky, zpracování míčku a sprint ---------- */
// příjemce přihrávky si pro míček doběhne sám, i když hráč ještě drží páku směrem, kterým nahrával
function arcXRecv(s, T, dt) {
    const A = arc, P = A.puck; if (P.owner || P.passTo !== s || !P.tgt || A.state !== "play" || A.time - (P.passT || -9) > 1.6) return null;
    const d = arcAI(s, T, dt), k = d.s === undefined ? 1 : Math.max(d.s, 0); return { x: d.x * k, y: d.y * k };
}
// čekající hráč se otočí čelem k míčku
function arcXFace(s) { const P = arc.puck; if (P.owner || P.passTo !== s || arc.time - (P.passT || -9) > 1.6) return false; const dx = P.x - s.x, dy = P.y - s.y, d = Math.hypot(dx, dy) || 1; if (d > 260) return false; s.fx = dx / d; s.fy = dy / d; return true; }
// přihrávka se jemně stáčí k příjemci a kousek za ním se zastaví
function arcXBall(dt) {
    const A = arc, P = A.puck, m = P.passTo; if (!m || !P.tgt || A.time - (P.passT || -9) > 1.6) return;
    const v = Math.hypot(P.vx, P.vy); if (v < 20) return; const d0 = Math.hypot(m.x - P.x, m.y - P.y), t = Math.min(0.5, d0 / v), dx = m.x + m.vx * t - P.x, dy = m.y + m.vy * t - P.y, d = Math.hypot(dx, dy) || 1;
    if (dx * P.vx + dy * P.vy < 0) { const f = Math.exp(-5 * dt); P.vx *= f; P.vy *= f; return; }
    const a = Math.atan2(P.vy, P.vx); let q = Math.atan2(dy, dx) - a; q = Math.atan2(Math.sin(q), Math.cos(q)); const n = a + Math.max(-1.8 * dt, Math.min(1.8 * dt, q)); P.vx = Math.cos(n) * v; P.vy = Math.sin(n) * v;
}
// zpracování: míček se k čepeli stáhne plynule, neskočí na ni
function arcXCarry() { const P = arc.puck, u = (arc.time - (P.rt === undefined ? -9 : P.rt)) / 0.15; if (P.owner.goalie || !(u >= 0 && u < 1) || Math.hypot(P.rx - P.x, P.ry - P.y) > 60) return; const e = u * u * (3 - 2 * u); P.x = P.rx + (P.x - P.rx) * e; P.y = P.ry + (P.y - P.ry) * e; }
// sprint: krátký stisk ho zapne a druhý vypne (nebo skončí, když hráč zastaví), delší držení platí jen po dobu držení; po přepnutí na jiného hráče se musí stisknout znovu; klávesa E, druhý hráč pravý Ctrl nebo Num 5
function arcSprint(ti, on) {
    const A = arc; if (!A) return; const L = A.sprL || (A.sprL = [null, null]), q = L[ti] || (L[ti] = { z: 0, t: 0 }), n = performance.now(); if (on) { q.byl = q.z && !!(A.spr && A.spr[ti]); q.t = n; q.z = 0; q.n = 0; } else if (n - q.t < 300 && !q.byl && A.spr && A.spr[ti]) { q.z = 1; return; }
    (A.spr = A.spr || [false, false])[ti] = on; (A.sprQ = A.sprQ || [null, null])[ti] = on && typeof arcCtl === "function" && arcCtl(ti) || null; }
function arcSprTick(dt) { const A = arc, L = A && A.sprL; if (L) [0, 1].forEach(ti => { const q = L[ti]; if (!q || !q.z || !(A.spr && A.spr[ti])) return; const v = arcInputVec(ti); q.n = Math.hypot(v.x, v.y) > 0.3 ? 0 : q.n + dt; if (q.n > 0.35) { q.z = 0; A.spr[ti] = false; } }); }      // zapnutý sprint skončí, když hráč pustí páku
function arcXSpr(s, human, wx, wy, dt) {
    const A = arc; if (human && A.spr && A.spr[s.ti] && A.sprQ && A.sprQ[s.ti] !== s) { if (A.sprQ[s.ti]) A.spr[s.ti] = false; else A.sprQ[s.ti] = s; }      // jiný hráč: sprint končí
    const on = (human ? A.spr && A.spr[s.ti] : arcXSprAI(s)) && Math.hypot(wx, wy) > 0.3 && !s.trk && !s.goalie && !A.charging && !(A.wd && A.wd[s.ti]) && !(s.stun > 0) && !(s.swT > 0) && A.puck.passTo !== s;
    s.spr = Math.max(0, Math.min(1, (s.spr || 0) + (on ? dt / 0.22 : -dt / 0.18))); return 1 + 0.28 * s.spr;
}
// počítač sprintuje, když má volno před sebou, když se vrací do obrany, když běží na volný míček nebo podporuje rychlý útok; vydrží chvíli a pak si odpočine
function arcXSprAI(s) {
    const A = arc, P = A.puck, tm = A.time; if (A.state !== "play" || (s.spRest || 0) > tm) return false; if ((s.spTick || 0) > tm) return !!s.spGo;
    s.spTick = tm + 0.2; const T = A.T[s.ti], opp = A.T[1 - s.ti], o = P.owner, v = Math.hypot(s.vx, s.vy), fw = s.vx * T.dir; let go = false;
    if (v > 60) {
        if (o === s) { let free = 999; opp.sk.forEach(q => { const dx = q.x - s.x, dy = q.y - s.y, l = Math.hypot(dx, dy) || 1; if ((dx * s.vx + dy * s.vy) / (l * v) > 0.45) free = Math.min(free, l); }); go = fw > 20 && free > 85 && Math.abs(opp.gx - s.x) > 210; }
        else if (!o) { const dx = P.x - s.x, dy = P.y - s.y, l = Math.hypot(dx, dy) || 1; go = l > 45 && l < 520 && (dx * s.vx + dy * s.vy) / (l * v) > 0.55 && !T.sk.some(q => q !== s && Math.hypot(q.x - P.x, q.y - P.y) < l - 5); }
        else if (o.ti !== s.ti) go = !o.goalie && fw < -45 && (s.x - o.x) * T.dir > -70;
        else go = !o.goalie && s.role === "F" && fw > 60 && Math.abs(opp.gx - s.x) > 300;
    }
    if (go && !s.spGo) s.spMax = tm + 1.6 + Math.random() * 1.2;
    if (s.spGo && (!go || tm > s.spMax)) { s.spRest = tm + (go ? 1.2 + Math.random() * 1.5 : 0.25); go = false; }
    return s.spGo = go;
}
// prudší přihrávka počítače: pod tlakem nebo na dálku
function arcXPassPw(s, m) { let near = 999; arc.T[1 - s.ti].sk.forEach(q => { near = Math.min(near, Math.hypot(q.x - s.x, q.y - s.y)); }); const d = Math.hypot(m.x - s.x, m.y - s.y); return Math.min(1, (near < 60 ? 0.4 : 0) + (d > 330 ? 0.3 : 0) + Math.random() * 0.3); }
function arcXSprKey(code, down, e) { const A = arc, ti = code === "KeyE" ? 0 : code === "ControlRight" || code === "Numpad5" ? (A.human2 ? 1 : 0) : -1; if (ti < 0) return false; e.preventDefault(); if (!(down && e.repeat)) arcSprint(ti, down && A.state !== "pause"); return true; }
function arcXSprPad(gp, ti, f) {
    const b = i => !!(gp.buttons[i] && gp.buttons[i].pressed), on = b(10) || b(11); if (on !== !!f.sp) { f.sp = on; arcSprint(ti, on); }
}
addEventListener("blur", () => { if (typeof arc !== "undefined" && arc) { arc.spr = null; arc.ph = null; } });
// kolečko, po kterém hráči klušou za televizním vstupem
function arcPreLoop(T, a) { return { x: ARC.CX - T.dir * (320 + Math.cos(a) * 190), y: ARC.CY + Math.sin(a) * 205 }; }

/* =====================================================================
   HLAVNÍ STRÁNKA A MÓDY
   Sezóna, organizace a Be a Pro mají každá vlastní uloženou hru (IndexedDB, klíče slot_*).
   Hrát teď, nájezdy a Ball Ones nic do uložené hry nezapisují.
   ===================================================================== */
const MM = { on: false, scr: "", foc: null, st: [], xs: { xs: [0.66], h: 2.45, b: 0.09 }, pads: [] };
const MM_MODES = { sezona: "REŽIM SEZÓNY", org: "REŽIM ORGANIZACE", bap: "BE A PRO" }, MM_LEN = [5, 10, 15, 20, 25, 0];
const mmGet = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, mmPut = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
const mmRnd = a => a[Math.floor(Math.random() * a.length)], mmOk = t => !!t && !!db.teams[t] && (db.teams[t].roster || []).length > 5 && db.teams[t].roster[0].p === "G";
function mmTeams() { const n = Object.keys(db.teams).filter(mmOk), l = k => n.filter(t => (db.teams[t].league === 2 ? 2 : 1) === k).sort((a, b) => a.localeCompare(b, "cs")); return [...l(1), ...l(2)]; }
// Týmy navíc (Česko, Třinec, STŽ, junioři): v uložené hře nejsou. Půjčí se jen pro rychlý zápas jako skrytá položka, takže je výpisy týmů, tabulka ani ukládání nevidí.
function mmXtra(on) {
    Object.keys(RESERVE_TEAMS).forEach(t => {
        const d = Object.getOwnPropertyDescriptor(db.teams, t); if (!on) { if (d && !d.enumerable) delete db.teams[t]; return; } if (d) return; const r = RESERVE_TEAMS[t], z = { g: 0, a: 0, mvp: 0, so: 0, gp: 0, rsum: 0, rn: 0, pim: 0, po_g: 0, po_a: 0, po_so: 0, po_gp: 0, po_shotsAgainst: 0, po_ga: 0, energy: 100 };
        Object.defineProperty(db.teams, t, { enumerable: false, configurable: true, writable: true, value: { ...r, v: 0, p: 0, pts: 0, gf: 0, ga: 0, shotsAgainst: 0, po_v: 0, po_p: 0, po_gf: 0, po_ga: 0, po_shotsAgainst: 0, ppAtt: 0, ppG: 0, pkAtt: 0, pkGa: 0, roster: r.players.map(p => ({ ...p, ...z, _sn: { g: 0, a: 0, rn: 0 }, val: p.ovr * 10000 })) } }); ensureFullBench(t); ensureCaptain(t);
    });
}
function mmXN() { return Object.keys(RESERVE_TEAMS).filter(t => mmOk(t) && !Object.keys(db.teams).includes(t)); }
function mmSk(t) { return db.teams[t].roster.filter(p => p.p !== "G").sort((a, b) => b.ovr - a.ovr); }

/* ---------- nastavení společné pro všechny uložené hry ---------- */
const MM_KEYS = ["arcDiff", "arcCam", "arcGfx", "arcQ", "arcSnd", "arcVol", "tvOff", "goalHorn", "hornVol", "arcMode", "trn", "perLen"];
function mmKeep() { const o = {}; MM_KEYS.forEach(k => { if (db[k] !== undefined) o[k] = db[k]; }); mmPut("hk_set", o); }
function mmPer() { ARC.PER = [60, 120, 180].includes(db.perLen) ? db.perLen : 60; }
{ const s = mmGet("hk_set"); if (s) MM_KEYS.forEach(k => { if (s[k] === undefined) delete db[k]; else db[k] = s[k]; }); mmPer(); }
{ const o = window.save; window.save = function () { mmKeep(); const r = o.apply(this, arguments); if (db.userTeam && typeof MM === "object" && !MM.zal) mmZaloha(); return r; }; }

/* ---------- uložené hry ---------- */
function mmKv(w, f) { return idbOpen().then(d => new Promise((ok, no) => { const tx = d.transaction("kv", w ? "readwrite" : "readonly"), q = f(tx.objectStore("kv")); tx.oncomplete = () => ok(q && q.result); tx.onerror = tx.onabort = () => no(tx.error); })); }
function mmMeta(d) {
    const po = d.playoffStage, t = d.teams[d.userTeam] || {}, l = Object.keys(d.teams).filter(n => (d.teams[n].league === 2 ? 2 : 1) === (t.league === 2 ? 2 : 1)).sort((a, b) => d.teams[b].pts - d.teams[a].pts || (d.teams[b].gf - d.teams[b].ga) - (d.teams[a].gf - d.teams[a].ga));
    return { t: d.userTeam, y: d.seasonYear, len: d.modeLen || 0, s: d.finaleWinner ? "konec sezóny" : po > 0 ? ["", "čtvrtfinále", "semifinále", "finále", "baráž"][po] || "play-off" : (d.currentRound + 1) + ". kolo", n: d.bap && d.bap.name || "", r: l.indexOf(d.userTeam) + 1, z: l.length, b: t.pts || 0, v: t.v || 0, p: t.p || 0, k: po > 0 || d.finaleWinner ? 1 : d.currentRound / Math.max(1, l.length - 1), lg: t.league === 2 ? 2 : 1, ti: ((d.history || {}).seasons || []).filter(s => s.champion === d.userTeam).length + (d.finaleWinner === d.userTeam ? 1 : 0) };
}
// Organizací může být rozehraných víc, každá má vlastní klíč org:<kid>. Ostatní módy mají jednu hru, klíč je název módu.
function mmId() { return db.mode === "org" && db.kid ? "org:" + db.kid : db.mode; }
function mmKariery(m) {      // rozehrané hry módu: otevřená první, pak podle toho, kdy se naposledy hrály
    const s = mmGet("hk_slots") || {}, o = db.userTeam && db.mode === m ? mmId() : "", l = Object.keys(s).filter(i => i.split(":")[0] === m && i !== o).map(id => ({ id, s: s[id] })).sort((a, b) => (b.s.at || 0) - (a.s.at || 0)); if (o) l.unshift({ id: o, s: Object.assign({ act: 1 }, mmMeta(db)) }); return l;
}
function mmSlot(m) { const k = mmKariery(m)[0]; return k ? k.s : null; }
function mmSetMeta(m, v) { const s = mmGet("hk_slots") || {}; if (v) s[m] = v; else delete s[m]; mmPut("hk_slots", s); }
function mmReload() { window.save = () => { }; clearTimeout(_idbT); location.reload(); }
async function mmStash() { if (!db.userTeam) return; if (db.mode === "org" && !db.kid) db.kid = Date.now().toString(36); const js = JSON.stringify(db), id = mmId(); await mmKv(1, s => s.put(js, "slot_" + id)); mmSetMeta(id, Object.assign(mmMeta(db), { at: Date.now() })); }
// rozehraná kariéra, která je vpravo nahoře: právě otevřená, jinak naposledy hraná z uložených
function mmKar() { if (db.userTeam && MM_MODES[db.mode]) return { m: db.mode, id: mmId(), s: mmSlot(db.mode) }; const l = Object.keys(MM_MODES).flatMap(m => mmKariery(m).map(k => ({ m, id: k.id, s: k.s }))).sort((a, b) => (b.s.at || 0) - (a.s.at || 0)); return l[0] || null; }
function mmPokr() { const k = mmKar(); if (!k) { mmNote("Žádná rozehraná kariéra. Začni Režim sezóny, organizace nebo Be a Pro."); return; } uvodTym(k.s, k.m, k.id); }
// Záloha = stav při posledním uložení. Hra se sama průběžně zapisuje, „Odejít bez uložení“ se vrátí sem.
function mmZaloha() { if (db.userTeam) { MM.zal = JSON.stringify(db); MM.zalT = new Date(); } }
async function mmZapis() { save(); clearTimeout(_idbT); const js = JSON.stringify(db); await mmKv(1, s => s.put(js, "save")); mmZaloha(); }
async function mmUloz() { if (!db.userTeam) { mmNote("Není co uložit, nejdřív si otevři kariéru."); return; } try { await mmZapis(); mmNote("Kariéra je uložená.", 1); } catch (e) { mmNote("Uložení se nepovedlo: " + (e && e.message || e)); } }
async function mmBezUlozeni() {
    const js = MM.zal; if (!js || js === JSON.stringify(db)) { mmHome(); return; }
    try { clearTimeout(_idbT); localStorage.setItem("hokejbal_v24", js); await mmKv(1, s => s.put(js, "save")); mmReload(); } catch (e) { console.error(e); mmNote("Nepovedlo se vrátit k uložené hře: " + (e && e.message || e)); }
}
function mmOdejit() { if (MM.on) return; if (!db.userTeam) { mmOpen(); return; } const o = document.getElementById("bap-ov"); if (o && !window.__bw) o.style.display = "none"; MM.pf = null; mmOpen(mmOdchod); }      // odchod z kariéry se ptá na uložení (obrazovka je v menu.js)
async function mmLoad(m) {      // m = klíč uložené hry
    if (db.userTeam && mmId() === m) { mmClose(); return; }
    try {
        const js = await mmKv(0, s => s.get("slot_" + m)); if (!js) { mmSetMeta(m, null); mmNote("Uložená hra se nenašla."); mmHome(); return; } await mmStash(); clearTimeout(_idbT);
        localStorage.setItem("hokejbal_v24", js); await mmKv(1, s => s.put(js, "save")); await mmKv(1, s => s.delete("slot_" + m)); mmSetMeta(m, null); sessionStorage.setItem("hk_go", "1"); mmReload();
    } catch (e) { console.error(e); mmNote("Hru se nepodařilo přepnout: " + (e && e.message || e)); }
}
async function mmNew(m, len) {
    try { if (db.userTeam && (db.mode !== m || m === "org")) await mmStash(); if (m !== "org") { await mmKv(1, s => s.delete("slot_" + m)); mmSetMeta(m, null); } localStorage.removeItem("hokejbal_v24"); sessionStorage.setItem("hk_rec", "1"); sessionStorage.setItem("hk_new", JSON.stringify({ m, len, kid: m === "org" ? Date.now().toString(36) : undefined })); await idbClear(); mmReload(); }
    catch (e) { console.error(e); mmNote("Novou hru se nepodařilo začít: " + (e && e.message || e)); }
}
async function mmSmaz(id, pak) { if (db.userTeam && mmId() === id) { mmFinish(); return; } try { await mmKv(1, s => s.delete("slot_" + id)); mmSetMeta(id, null); pak(); mmNote("Kariéra je smazaná.", 1); } catch (e) { mmNote("Smazání se nepovedlo: " + (e && e.message || e)); } }
async function mmFinish() { localStorage.removeItem("hokejbal_v24"); sessionStorage.setItem("hk_rec", "1"); await idbClear(); mmReload(); }
function mmEndless() { db.modeLen = 0; save(); render(); }

/* ---------- vzhled ---------- */
{
    const e = document.createElement("style"); e.textContent = `
    html.mm-on,html.mm-on body{overflow:hidden !important;} #mm{position:fixed;inset:0;z-index:99000;background:radial-gradient(ellipse at 70% 30%,#12305f,#060b18 70%);color:#f1f5f9;font-family:"Oswald","Arial Narrow",sans-serif;line-height:1.25;overflow:hidden;user-select:none;-webkit-user-select:none;}
    #mm.nc>canvas{opacity:0 !important;} #mm.nc .as-pa,#mm.nc .as-k,#mm.nc .as-b,#mm.nc .as-tip{visibility:hidden;} .mm-nc{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:380px;max-width:80%;text-align:center;} .mm-nc>b{font:400 46px/1.1 "Bebas Neue",Oswald,sans-serif;letter-spacing:1px;} .mm-nc .b{height:10px;margin:16px 0 12px;border-radius:5px;overflow:hidden;background:rgba(148,178,230,.2);} .mm-nc .b i{display:block;width:6%;height:100%;border-radius:5px;background:#fbbf24;transition:width .35s;} #mm .mm-nc small{font-size:18px;}
    #mm canvas{position:absolute;inset:0;width:100%;height:100%;} #mm-in{position:absolute;left:0;top:0;overflow:auto;box-sizing:border-box;scrollbar-width:thin;}
    #mm button{font-family:inherit;color:inherit;cursor:pointer;border:0;background:none;padding:0;} #mm [data-f]{outline:3px solid transparent;outline-offset:2px;transition:outline-color .12s,transform .12s,background .12s;} #mm .fo{outline-color:#fbbf24;}
    #mm h1{font:400 68px/1 "Bebas Neue","Oswald",Impact,sans-serif;letter-spacing:2px;margin:0;text-transform:uppercase;} #mm small{color:#94a3b8;font-size:15px;}
    .mm-top{position:absolute;left:40px;right:40px;top:24px;display:flex;align-items:center;gap:22px;} .mm-top h1{font-size:50px;} .mm-back{padding:8px 20px !important;border-radius:8px;background:rgba(51,65,85,.9) !important;font-size:18px;}
    .mm-box{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:780px;max-width:94%;box-sizing:border-box;padding:30px 36px;border-radius:16px;background:rgba(10,22,48,.95);border:1px solid rgba(148,178,230,.25);} .mm-box h1{font-size:46px;margin-bottom:6px;} .mm-acts{display:flex;flex-wrap:wrap;gap:12px;margin-top:22px;}
    .mm-b{padding:12px 26px !important;border-radius:10px;font-size:21px;font-weight:600;background:#334155 !important;} .mm-b.go{background:#16a34a !important;} .mm-b.red{background:#b91c1c !important;} .mm-len{display:grid;grid-template-columns:repeat(6,1fr);gap:12px;margin-top:22px;} .mm-len button{height:112px;border-radius:12px;background:#17346b !important;font:400 54px/1 "Bebas Neue",Oswald,sans-serif;} .mm-len small{display:block;font:500 15px Oswald,sans-serif;color:#cbd5e1 !important;}
    .mm-row{display:flex;align-items:center;gap:10px;padding:7px 8px 7px 16px;border-radius:10px;background:rgba(30,52,94,.75);font-size:19px;min-height:38px;box-sizing:border-box;} .mm-row>span{flex:1;white-space:nowrap;} .mm-row .v{display:flex;align-items:center;gap:6px;} .mm-row .v button{width:34px;height:34px;border-radius:8px;background:rgba(255,255,255,.1) !important;font-size:17px;} .mm-row .v b{min-width:150px;text-align:center;font-weight:600;color:#fde68a;}
    .mm-row select{flex:1;min-width:0;width:0;background:#0d1d3d;color:#fff;border:1px solid rgba(148,178,230,.3);border-radius:8px;padding:6px;font:500 17px Oswald,"Arial Narrow",sans-serif;} .mm-set{display:grid;grid-template-columns:1fr 1fr;gap:10px 20px;margin-top:18px;} .mm-set h3{grid-column:1/-1;margin:8px 0 0;font-size:17px;font-weight:500;color:#93c5fd;}
    #mm:has(.mv-bg)>canvas{display:none;} .mv-bg{position:absolute;inset:0;background:linear-gradient(180deg,#020305 0 72%,#05080d 74%,#010203);overflow:hidden;} .mv{position:absolute;inset:0;pointer-events:none;} .mv button{pointer-events:auto;}
    .mv-pan{position:absolute;top:0;height:74%;width:50.5%;overflow:hidden;background:linear-gradient(180deg,rgba(0,0,0,.8),rgba(0,0,0,.5) 45%,rgba(0,0,0,.12) 92%,rgba(255,255,255,.1)),var(--c);transition:filter .35s;} .mv.l .mv-pan{left:0;clip-path:polygon(3% 0,80.700% 0,100% 100%,21% 100%);} .mv.r .mv-pan{right:0;clip-path:polygon(19.300% 0,97% 0,79% 100%,0 100%);}
    .mv-fog{position:absolute;inset:-600px 0 0 -900px;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='900' height='600'%3E%3Cfilter id='f' x='0' y='0' width='100%25' height='100%25'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.006 .009' numOctaves='5' seed='7' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 2.600 0 0 0 -1.050'/%3E%3C/filter%3E%3Crect width='900' height='600' filter='url(%23f)'/%3E%3C/svg%3E") 0 0/900px 600px;opacity:.19;will-change:transform;} .mv-fog.b{inset:-900px 0 0 -1350px;background-size:1350px 900px;opacity:.15;}
    .mv-floor{position:absolute;top:74%;bottom:0;width:62%;overflow:hidden;opacity:.6;background:radial-gradient(ellipse 75% 100% at 50% 0,var(--c),transparent);transition:opacity .35s;} .mv.l .mv-floor{left:0;-webkit-mask:linear-gradient(90deg,#000 55%,transparent);mask:linear-gradient(90deg,#000 55%,transparent);} .mv.r .mv-floor{right:0;-webkit-mask:linear-gradient(270deg,#000 55%,transparent);mask:linear-gradient(270deg,#000 55%,transparent);} .mv-floor .mv-fog{opacity:.22;}
    .mv-abb{position:absolute;top:-30px;bottom:-30px;display:flex;flex-direction:column;justify-content:space-around;font:400 170px/.82 "Bebas Neue",Oswald,sans-serif;letter-spacing:4px;color:transparent;-webkit-text-stroke:2px rgba(255,255,255,.2);} .mv-abb span:last-child{color:rgba(255,255,255,.2);-webkit-text-stroke:0;} .mv.l .mv-abb{left:9%;} .mv.r .mv-abb{right:9%;}
    .mv-ln{position:absolute;left:0;top:0;width:100%;height:74%;overflow:visible;} .mv-ln path{fill:none;stroke:color-mix(in srgb,var(--c) 45%,#fff);stroke-width:5;vector-effect:non-scaling-stroke;filter:drop-shadow(0 0 7px var(--c)) drop-shadow(0 0 16px var(--c));} .mv-ln path+path{stroke-width:4;stroke-dasharray:230 34;opacity:.8;}
    .mv-lg{position:absolute;top:16%;width:310px;height:330px;object-fit:contain;filter:drop-shadow(0 16px 26px rgba(0,0,0,.7));animation:mvin .28s ease-out;} .mv.l .mv-lg{left:29%;transform:translateX(-50%);} .mv.r .mv-lg{right:29%;transform:translateX(50%);} @keyframes mvin{from{opacity:0;scale:.86;}}
    .mv.off .mv-pan{filter:grayscale(1) brightness(.2);} .mv.off .mv-ln path:first-child{opacity:.12;} .mv.off .mv-ln path+path{opacity:.35;} .mv.off .mv-lg,.mv.off .mv-top,.mv.off .mv-abb{opacity:0;animation:none;} .mv.off .mv-floor{opacity:.06;} .mv.off .mv-inf{opacity:.55;} .mv.off button,.mv.off .mv-ar{display:none;}
    .mv-top{position:absolute;top:112px;width:232px;} .mv.l .mv-top{left:40px;} .mv.r .mv-top{right:40px;} .mv-top h3{margin:0 0 12px;font-size:16px;font-weight:500;color:#fff;letter-spacing:.5px;text-shadow:0 2px 6px #000;} .mv.r h3{text-align:right;} .mv-p{display:flex;align-items:center;gap:10px;margin-bottom:12px;text-shadow:0 2px 6px #000;} .mv.r .mv-p{flex-direction:row-reverse;text-align:right;} .mv-p img{width:62px;height:62px;flex:none;box-sizing:border-box;border-radius:50%;object-fit:cover;object-position:50% 15%;background:#1e293b;border:3px solid #fff;} .mv-p div{flex:1;min-width:0;font-size:17px;font-weight:600;line-height:1.12;overflow-wrap:anywhere;} .mv-p small{display:block;font-size:13px !important;font-weight:400;color:#dbe4f0 !important;} .mv-p b{font:400 36px/1 "Bebas Neue",Oswald,sans-serif;color:#fff;}
    .mv-inf{position:absolute;bottom:20px;width:500px;display:flex;flex-direction:column;gap:8px;text-shadow:0 2px 8px rgba(0,0,0,.8);transition:opacity .35s;} .mv.l .mv-inf{left:40px;align-items:flex-start;} .mv.r .mv-inf{right:40px;align-items:flex-end;} .mv-lig{display:flex;align-items:center;gap:14px;font-size:19px;font-weight:600;letter-spacing:1px;text-transform:uppercase;} .mv.r .mv-lig{flex-direction:row-reverse;}
    .mv-x{padding:3px 12px !important;border-radius:7px;background:rgba(226,232,240,.9) !important;color:#0b1220 !important;font-size:14px;font-weight:600;text-shadow:none;} .mv-nm{display:flex;align-items:stretch;height:88px;background:linear-gradient(90deg,rgba(255,255,255,.22),rgba(255,255,255,.05));} .mv.l .mv-nm{flex-direction:row-reverse;background:linear-gradient(270deg,rgba(255,255,255,.22),rgba(255,255,255,.05));} .mv.off .mv-nm{background:none !important;} .mv-nm>b{display:flex;align-items:center;padding:4px 14px 0;font:400 var(--f)/.95 "Bebas Neue",Oswald,sans-serif;white-space:nowrap;text-transform:uppercase;} .mv.off .mv-nm>b{padding-left:0;padding-right:0;}
    .mv-ar{display:flex;flex-direction:column;width:42px;background:#f1f5f9;} .mv-ar button{flex:1;color:#0b1220 !important;font-size:17px !important;text-shadow:none;outline-offset:-3px !important;} .mv-ar .fo{background:#fbbf24 !important;} .mv-st{display:flex;align-items:stretch;font-size:18px;font-weight:600;line-height:30px;background:rgba(148,163,184,.28);} .mv.r .mv-st{flex-direction:row-reverse;} .mv-st b{padding:0 12px;background:#f1f5f9;color:#0b1220;font-weight:700;text-shadow:none;} .mv-st span{padding:0 12px;white-space:nowrap;}
    .mv-c{position:absolute;left:50%;top:92px;width:310px;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;} .mv-c>i{writing-mode:vertical-rl;transform:rotate(180deg);font:600 25px/1 Oswald,sans-serif;font-style:normal;letter-spacing:2px;} .mv-c>u{width:52px;height:8px;margin:52px 0 40px;background:#fff;} .mv-c>b{display:flex;align-items:center;gap:10px;width:100%;font-size:20px;font-weight:600;white-space:nowrap;text-shadow:0 2px 8px #000;} .mv-c>b:before,.mv-c>b:after{content:"";flex:1;height:1px;background:rgba(255,255,255,.55);}
    .mv-pads{display:grid;grid-template-columns:1fr 1fr 1fr;align-items:center;row-gap:4px;width:300px;margin-top:10px;}.mv-pads .mvt{grid-column:1/-1;height:2px;margin:0 6px;border-radius:2px;background:linear-gradient(90deg,transparent,rgba(255,255,255,.16) 15%,rgba(255,255,255,.16) 85%,transparent);pointer-events:none;}.mv-pads>button{justify-self:center;z-index:1;} .mv-pads .mvc{display:flex;justify-content:center;min-width:64px;min-height:62px;} .mv-pads .mvc.m{gap:4px;} .mv-pads button{position:relative;padding:6px 8px 5px !important;border-radius:10px;font-size:13px;white-space:nowrap;font-weight:600;text-shadow:0 2px 6px #000;} .mv-pads svg{overflow:visible;stroke:#05080d;stroke-width:2.500;paint-order:stroke;display:block;width:52px;height:36px;margin:0 auto 2px;filter:drop-shadow(0 4px 8px rgba(0,0,0,.7));} #mm .mv-pads .p1{color:#fbbf24;} #mm .mv-pads .p2{color:#38bdf8;} #mm .mv-pads .ai{color:#94a3b8;} .mv-pads .ai svg{opacity:.55;scale:.8;} .mv-pads .mvL:before,.mv-pads .mvR:before,.mv-pads .mvB:before,.mv-pads .mvB:after{position:absolute;top:2px;font:400 32px/36px Oswald,sans-serif;color:#fff;animation:mvch .8s ease-in-out infinite alternate;} .mv-pads .mvL:before{content:"‹";left:-6px;} .mv-pads .mvR:before{content:"›";right:-6px;} .mv-pads .mvB:before{content:"‹";left:-10px;} .mv-pads .mvB:after{content:"›";right:-10px;} .mv-pads .mvX{animation:mvx .3s ease-out;} @keyframes mvx{20%,60%{transform:translateX(-5px)}40%,80%{transform:translateX(5px)}} @keyframes mvch{to{opacity:.35;}} .mv-pads .sL{animation:mvsl .2s ease-out;} .mv-pads .sR{animation:mvsr .2s ease-out;} @keyframes mvsl{from{transform:translateX(120px);}} @keyframes mvsr{from{transform:translateX(-120px);}}
    .mv-key{position:absolute;left:50%;bottom:20px;width:330px;transform:translateX(-50%);display:grid;grid-template-columns:1fr 1fr;gap:8px;} .mv-key button{display:flex;align-items:center;gap:9px;padding:8px 10px !important;border-radius:9px;background:rgba(15,23,42,.8) !important;font-size:16px;} .mv-key kbd{min-width:26px;padding:0 5px;box-sizing:border-box;border-radius:7px;background:#f1f5f9;color:#0b1220;font:700 14px/26px Oswald,sans-serif;text-align:center;white-space:nowrap;} .mv-key .a kbd{background:#22c55e;} .mv-key .mm-hint{grid-column:1/-1;}
    .mm-bot.v{left:50%;right:auto;width:340px;transform:translateX(-50%);bottom:18px;flex-direction:column;align-items:stretch;gap:8px;} .mm-bot.v>*{animation:mvup .34s cubic-bezier(.2,1.500,.4,1) backwards;} .mm-bot.v>:nth-child(2){animation-delay:.06s;} .mm-bot.v>:nth-child(3){animation-delay:.12s;} @keyframes mvup{from{opacity:0;transform:translateY(90px);}} .mm-bot.v.lock{display:none;} .mm-bot.v .mm-go{width:auto;height:74px;flex:none;} .mm-bot.v .mm-opt{width:auto;} .mm-bot.v .mm-b{padding:6px 20px !important;font-size:19px;} .mm-bot.v .mm-hint,.mv-key .mm-hint{flex:none;text-align:center;font-size:14px;color:#cbd5e1;text-shadow:0 1px 4px #000;}
    .mv .mv-st{font-size:27px;line-height:46px;} .mv .mv-st>b{padding:0 16px;font-size:22px;} .mv-st .rs{display:flex;} .mv-st .r{position:relative;padding:0 14px;white-space:nowrap;} .mv-st .r+.r:before{content:"";position:absolute;left:0;top:11px;bottom:11px;width:2px;background:rgba(255,255,255,.5);} .mv-st .r.up:before,.mv-st .r.up+.r:before{display:none;} .mv-st .r.up{background:var(--u);color:var(--i);font-weight:700;text-shadow:none;animation:mvup2 .4s ease-out;} @keyframes mvup2{50%{transform:scale(1.1);}}
    .ps{display:block;width:34px;height:38px;filter:drop-shadow(0 2px 3px rgba(0,0,0,.7));} .mv-p .ph{position:relative;flex:none !important;pointer-events:auto;} .mv-p .ph img{display:block;} .mv-p .ps{position:absolute;right:-5px;bottom:-3px;width:25px;height:28px;} .mv.r .mv-p .ps{right:auto;left:-5px;} 
    /* přepnutí týmů se přehraje i při vypnutých animacích ve Windows (style.css je jinak všechny ruší), proto !important */
    .mv-sw{position:absolute;inset:0;pointer-events:none;z-index:3;} .mv-sw i{position:absolute;top:-5%;height:110%;width:34%;left:-60%;transform:skewX(14deg);background:var(--c);animation:mvsw .78s cubic-bezier(.45,.05,.3,1) both !important;} .mv.r .mv-sw i{transform:skewX(-14deg);} .mv-sw i:nth-child(1){background:#fff;width:8%;} .mv-sw i:nth-child(2){width:70%;animation-delay:.05s !important;background:linear-gradient(90deg,color-mix(in srgb,var(--c) 60%,#000),color-mix(in srgb,var(--c) 75%,#fff));} .mv-sw i:nth-child(3){background:#fbbf24;width:5%;animation-delay:.17s !important;} .mv-sw.rev i{animation-name:mvsw2 !important;} @keyframes mvsw{from{left:-80%;}to{left:125%;}} @keyframes mvsw2{from{left:125%;}to{left:-80%;}}
    .mv-tx{position:absolute;z-index:4;top:29%;width:58%;pointer-events:none;text-align:center;font:400 84px/1 "Bebas Neue",Oswald,sans-serif;letter-spacing:3px;text-transform:uppercase;color:#fff;text-shadow:0 4px 18px #000,0 0 4px #000;animation:mvtx 1.1s ease-out both !important;} .mv.l .mv-tx{left:0;} .mv.r .mv-tx{right:0;} .mv.off .mv-tx,.mv.off .mv-sw{display:none;} @keyframes mvtx{0%{opacity:0;transform:translateX(-160px) scale(1.25);}22%,62%{opacity:1;transform:none;}100%{opacity:0;transform:translateX(90px);}} .mv.x:not(.off) .mv-lg{animation:mvlg .55s .62s cubic-bezier(.2,1.5,.4,1) backwards !important;} @keyframes mvlg{from{opacity:0;scale:.35;rotate:y 100deg;}} .mv.x .mv-p{animation:mvcd .4s .6s ease-out backwards !important;} .mv.x .mv-p:nth-of-type(2){animation-delay:.69s !important;} .mv.x .mv-p:nth-of-type(3){animation-delay:.78s !important;} .mv.l .mv-p{--d:-130px;} .mv.r .mv-p{--d:130px;} @keyframes mvcd{from{opacity:0;transform:translateX(var(--d));}} .mv.x .mv-nm,.mv.x .mv-st{animation:mvnm .4s .42s ease-out backwards !important;} @keyframes mvnm{from{opacity:0;transform:translateY(18px);}}
    .psl{position:absolute;left:40px;right:40px;top:112px;display:grid;grid-template-columns:repeat(3,1fr);gap:4px 26px;grid-auto-flow:column;grid-template-rows:34px repeat(10,56px);} .psl h3{margin:0;font-size:20px;font-weight:600;color:#e2e8f0;} .psl h3.g{color:#ffd95e;} .psl div{display:flex;align-items:center;gap:10px;padding:0 12px 0 6px;border-radius:8px;background:rgba(15,23,42,.8);font-size:18px;font-weight:600;min-width:0;} .psl u{width:24px;text-align:right;font-size:15px;color:#94a3b8;text-decoration:none;} .psl img{width:44px;height:44px;border-radius:50%;object-fit:cover;object-position:50% 15%;background:#1e293b;} .psl span{flex:1;min-width:0;line-height:1.15;} .psl small{display:block;font-size:13px !important;font-weight:400;color:#cbd5e1 !important;} .psl b{font:400 32px/1 "Bebas Neue",Oswald,sans-serif;} .psl .ps{flex:none;width:30px;height:34px;} .psl-h{position:absolute;left:40px;bottom:16px;font-size:15px;color:#cbd5e1;}
    #mm.pt .psl{left:14px;right:14px;top:150px;padding-bottom:30px;grid-template-columns:1fr;grid-auto-flow:row;grid-template-rows:none;grid-auto-rows:minmax(34px,auto);} #mm.pt .psl div{height:54px;} #mm.pt .psl-h{display:none;} #mm.pt .psl-t{flex-wrap:wrap;}
    .mm-r3{position:absolute;right:0;top:112px;width:54%;} .mm-bars{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:12px;text-align:center;} .mm-bars div{padding:6px 0;border-radius:8px;background:rgba(10,22,48,.8);} .mm-bars b{display:block;font:400 33px/1 "Bebas Neue",Oswald,sans-serif;} .mm-bars small{font-size:13px;}
    .mm-card{display:flex;align-items:center;gap:12px;margin-bottom:9px;padding:8px 12px 8px 8px;border-radius:10px;background:rgba(10,22,48,.86);border-left:5px solid var(--c,#3b82f6);} .mm-card img{width:66px;height:66px;border-radius:8px;object-fit:cover;object-position:50% 15%;background:#1e293b;} .mm-card div{flex:1;min-width:0;font-size:21px;font-weight:600;} .mm-card small{display:block;font-weight:400;} .mm-card b{font:400 38px/1 "Bebas Neue",Oswald,sans-serif;color:#fde047;}
    .mm-ft{position:absolute;left:0;bottom:4px;width:44%;text-align:center;text-shadow:0 2px 8px #000,0 0 3px #000;} .mm-ft b{display:block;font-size:24px;font-weight:600;text-transform:uppercase;} .mm-ph{position:absolute;left:2%;top:130px;width:40%;border-radius:14px;}
    .mm-bot{position:absolute;left:40px;right:40px;bottom:18px;display:flex;align-items:stretch;gap:14px;} .mm-chip{display:inline-block;padding:10px 18px !important;border-radius:999px;font-size:19px;font-weight:600;} .mm-chip.p1{background:#ca8a04 !important;} .mm-chip.p2{background:#0369a1 !important;} .mm-chip.ai{background:#334155 !important;color:#cbd5e1 !important;} .mm-hint{flex:1;align-self:center;font-size:17px;color:#94a3b8;}
    .mm-opt{display:flex;flex-direction:column;gap:8px;justify-content:center;width:330px;} .mm-go{width:210px;border-radius:12px;background:#16a34a !important;font:400 44px/1 "Bebas Neue",Oswald,sans-serif !important;letter-spacing:1px;}
    .mm-o3{position:absolute;left:40px;right:40px;bottom:112px;display:grid;grid-template-columns:repeat(3,1fr);gap:20px;} .mm-o3>div{padding:12px;border-radius:12px;background:rgba(10,22,48,.92);display:flex;flex-direction:column;gap:8px;border-top:5px solid var(--c);} .mm-o3 .hd{display:flex;align-items:center;gap:10px;font-size:23px;font-weight:600;} .mm-o3 .hd span{flex:1;} .mm-o3 .hd b{font:400 34px/1 "Bebas Neue",Oswald,sans-serif;color:#fde047;} .mm-o3 .mm-chip{padding:5px 14px !important;font-size:16px;} .mm-o3 .mm-row{padding-left:12px;font-size:17px;}
    .mm-sc{display:flex;align-items:center;justify-content:space-between;gap:16px;margin:12px 0;} .mm-sc div{width:210px;text-align:center;font-size:21px;font-weight:600;} .mm-sc img{width:92px;height:92px;object-fit:contain;display:block;margin:0 auto 6px;} .mm-sc>b{font:400 104px/1 "Bebas Neue",Oswald,sans-serif;white-space:nowrap;} .mm-ev{display:grid;grid-template-columns:1fr 1fr;gap:4px 26px;font-size:17px;color:#cbd5e1;max-height:180px;overflow:auto;} .mm-ev>div:nth-child(odd){text-align:right;}
    .mm-note.ok{background:#15803d !important;bottom:78px !important;} body>.mm-note{position:fixed !important;z-index:99001 !important;color:#fff;font-weight:600;} .mm-note{position:absolute;left:50%;bottom:26px;transform:translateX(-50%);padding:12px 24px;border-radius:10px;background:#b91c1c;font-size:18px;z-index:5;}
    #mm.pt .mm-box{top:20px;transform:translateX(-50%);padding:24px 20px;} #mm.pt .mm-set{grid-template-columns:1fr;} #mm.pt .mm-len{grid-template-columns:repeat(3,1fr);}
    #mm.pt .mv-pan,#mm.pt .mv-ln{height:400px;} #mm.pt .mv-floor{top:400px;} #mm.pt .mv-lg{top:120px;width:200px;height:200px;} #mm.pt .mv.l .mv-lg{left:25%;} #mm.pt .mv.r .mv-lg{right:25%;} #mm.pt .mv-abb{font-size:120px;} #mm.pt .mv-c{top:400px;} #mm.pt .mv-c>i,#mm.pt .mv-c>u{display:none;} #mm.pt .mv-inf{top:540px;bottom:auto;width:calc(50% - 20px);} #mm.pt .mv.l .mv-inf,#mm.pt .mv.l .mv-top{left:14px;} #mm.pt .mv.r .mv-inf,#mm.pt .mv.r .mv-top{right:14px;} #mm.pt .mv-lig{gap:8px;font-size:15px;} #mm.pt .mv-nm{width:100%;} #mm.pt .mv-nm>b{flex:1;padding:4px 8px 0;font-size:29px;white-space:normal;} #mm.pt .mv.r .mv-nm>b{justify-content:flex-end;text-align:right;} #mm.pt .mv-ar button{font-size:20px !important;} #mm.pt .mv .mv-st{width:100%;flex-flow:row wrap;font-size:20px;line-height:36px;} #mm.pt .mv .mv-st>b{width:100%;box-sizing:border-box;font-size:16px;line-height:26px;} #mm.pt .mv.r .mv-st>b{text-align:right;} #mm.pt .mv-st .rs{width:100%;} #mm.pt .mv-st .r{flex:1;padding:0;text-align:center;} #mm.pt .mv-tx{top:190px;width:50%;font-size:46px;} #mm.pt .mv-top{top:760px;width:calc(50% - 24px);} #mm.pt .mv-p{margin-bottom:8px;} #mm.pt .mv-p img{width:54px;height:54px;} #mm.pt .mm-bot.v{left:14px;right:14px;width:auto;transform:none;} #mm.pt .mm-card img{width:44px;height:44px;} #mm.pt .mm-card div{font-size:16px;} #mm.pt .mm-card b{font-size:26px;} #mm.pt .mm-ft{width:100%;bottom:370px;} #mm.pt .mm-top small{display:none;} #mm.pt .mm-bot{flex-direction:column;align-items:stretch !important;left:14px;right:14px;} #mm.pt .mm-opt{width:auto;} #mm.pt .mm-go{width:auto;height:64px;} #mm.pt .mm-ph{display:none;} #mm.pt .mm-top{left:14px;right:14px;} #mm.pt .mm-top h1{font-size:34px;} #mm.pt .mm-o3{grid-template-columns:1fr;position:relative;left:auto;right:auto;bottom:auto;margin:90px 14px 14px;} #mm.pt .mm-bot.o{position:relative;left:auto;right:auto;margin:0 14px 20px;}
    #on-hud{position:absolute;left:50%;top:0;transform:translateX(-50%);z-index:4;display:flex;zoom:var(--a3k,1);background:#0a1630;border-radius:0 0 14px 14px;color:#fff;font-family:"Oswald","Arial Narrow",sans-serif;line-height:1.1;overflow:hidden;pointer-events:none;box-shadow:0 6px 22px rgba(0,0,0,.5);} #on-hud .p{display:flex;align-items:center;gap:9px;padding:7px 14px;border-bottom:5px solid var(--c);min-width:150px;box-sizing:border-box;} #on-hud .p.b{background:#1e3a73;} #on-hud .p img{width:42px;height:42px;border-radius:7px;object-fit:cover;object-position:50% 15%;background:#1e293b;} #on-hud .p div{flex:1;font-size:16px;font-weight:600;white-space:nowrap;} #on-hud .p small{display:block;font-size:12px;font-weight:400;color:#cbd5e1;} #on-hud .p b{font:400 42px/1 "Bebas Neue",Oswald,sans-serif;color:#fde047;} #on-hud .t{display:flex;align-items:center;padding:0 18px;font:400 40px/1 "Bebas Neue",Oswald,sans-serif;background:#ea580c;min-width:84px;justify-content:center;}
    @media (max-width:640px){#on-hud{width:100%;} #on-hud .p{min-width:0;flex:1;padding:4px 5px;gap:4px;} #on-hud .p img{display:none;} #on-hud .p div{font-size:12px;overflow:hidden;text-overflow:ellipsis;} #on-hud .p b{font-size:28px;} #on-hud .t{font-size:24px;min-width:48px;padding:0 6px;}}
    .mm-tag{margin:8px 0 12px;padding:7px 10px;border-radius:8px;background:#ea580c;color:#fff;text-align:center;font-weight:700;font-size:14px;}
    `; document.head.append(e);
}
const mmE = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
function mmImg(src, dflt) { const i = mmE("img"); i.alt = ""; i.draggable = false; i.onerror = () => { if (dflt && !i._f) { i._f = 1; i.src = "hraci/default.jpg"; } else i.style.visibility = "hidden"; }; i.src = src || ""; return i; }
// tlačítko, na které jde najet myší, šipkami i ovladačem
function mmB(c, x, fn) { const b = mmE("button", c, x); b.dataset.f = ""; b.tabIndex = -1; b.onclick = e => { e.stopPropagation(); mmFoc(b, 1); mmSnd("pass", 1); fn(); }; b.onpointerenter = e => { if (e.pointerType === "mouse") mmFoc(b, 1); }; return b; }
function mmRow(lab, get, adj) { const r = mmE("div", "mm-row"), v = mmE("div", "v"), b = mmE("b"), up = () => { b.textContent = get(); }; r.dataset.f = ""; r._adj = d => { adj(d); up(); mmSnd("pass"); }; const a = (x, d) => { const q = mmE("button", "", x); q.tabIndex = -1; q.onclick = () => { mmFoc(r, 1); r._adj(d); }; return q; }; v.append(a("◄", -1), b, a("►", 1)); r.append(mmE("span", "", lab), v); r.onpointerenter = e => { if (e.pointerType === "mouse") mmFoc(r, 1); }; up(); r._up = up; return r; }
function mmSelR(lab, groups, val, fn) {
    const r = mmE("div", "mm-row"), s = mmE("select"), sp = mmE("span", "", lab); sp.style.flex = "0 0 auto"; groups.forEach(([g, o]) => { let to = s; if (g) { to = mmE("optgroup"); to.label = g; s.append(to); } o.forEach(([v, t]) => { const p = mmE("option", "", t); p.value = v; to.append(p); }); }); s.value = val; s.tabIndex = -1; s.onchange = () => fn(s.value);
    r.dataset.f = ""; r._adj = d => { const n = s.options.length; s.selectedIndex = (s.selectedIndex + d + n) % n; mmSnd("pass"); fn(s.value); }; r.onpointerenter = e => { if (e.pointerType === "mouse") mmFoc(r, 1); }; r.append(sp, s); return r;
}
function mmSnd(n, ok) { try { if (_arsCtx || MM.touched) { const c = arsCtx(); arsApply(); if (MM.scr === "home") { menuZvuk(c, ok); return; } arsFx(n, 0.5); } } catch (e) { } }
function mmNote(x, ok) { const s = MM.on ? MM.in : document.body; document.querySelectorAll(".mm-note").forEach(o => o.remove()); if (!s) return; const n = mmE("div", "mm-note" + (ok ? " ok" : ""), x); s.append(n); setTimeout(() => n.remove(), 4500); }
function mmFoc(e, m) { if (MM.foc === e) return; if (MM.foc) MM.foc.classList.remove("fo"); MM.foc = e; if (e) { e.classList.add("fo"); if (!m) e.scrollIntoView({ block: "nearest" }); } if (MM.onFoc) MM.onFoc(e); }
function mmMove(dx, dy) {
    if (MM.nc) return; if (MM.nav && MM.nav(dx, dy)) return;
    const l = [...MM.in.querySelectorAll("[data-f]")].filter(e => e.offsetParent), f = MM.foc && MM.foc.isConnected ? MM.foc : null; if (!l.length) return; if (!f) { mmFoc(l[0]); return; } if (dx && f._adj) { f._adj(dx); return; }
    const c = e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width / 2, r.height / 2]; }, a = c(f); let best = null, bd = 1e9;
    l.forEach(e => { if (e === f) return; const b = c(e), x = b[0] - a[0], y = b[1] - a[1], p = dx ? x * dx : y * dy, o = dx ? Math.max(0, Math.abs(y) - a[3] - b[3] + 4) : Math.max(0, Math.abs(x) - a[2] - b[2] + 4), o2 = dx ? Math.abs(y) : Math.abs(x); if (p < 8 || (MM.scr === "home" && ((dx && o > 4) || p < (dx ? Math.max(a[2], b[2]) : Math.max(a[3], b[3]))))) return; const d = p + o * 3 + o2 * 0.3 + (dx && o > 4 ? 1e4 : 0); if (d < bd) { bd = d; best = e; } }); if (best) { mmFoc(best); mmSnd("pass"); }
}
function mmOkay() { if (MM.nc) return; if (MM.yes && MM.yes()) return; const f = MM.foc; if (!f || !f.isConnected) { mmMove(0, 1); return; } if (f._adj) f._adj(1); else f.click(); }
function mmEsc() { if (MM.no && MM.no()) return; if (MM.back) MM.back(); }

/* ---------- otevření, zavření a smyčka ---------- */
function mmOpen(scr) {
    if (!MM.el) {
        const el = MM.el = mmE("div"); el.id = "mm"; MM.cv = mmE("canvas"); MM.in = mmE("div"); MM.in.id = "mm-in"; el.append(menuPozadi(), MM.cv, MM.in); document.body.append(el); el.addEventListener("pointerdown", () => { MM.touched = 1; });
        window.addEventListener("resize", mmFit);
    }
    MM.el.style.display = ""; document.documentElement.classList.add("mm-on"); if (!MM.on) { MM.on = true; MM.last = 0; requestAnimationFrame(mmLoop); } const o = document.getElementById("bap-ov"); if (o && window.__bw) bapWizClose(); mmFit(); (scr || mmHome)();
}
function mmClose() { MM.on = false; MM.zav = performance.now(); if (!arc) mmXtra(0); document.documentElement.classList.remove("mm-on"); if (MM.el) MM.el.style.display = "none"; const o = document.getElementById("bap-ov"); if (o) o.style.display = ""; if (window.arc3dStage && !arc) arc3dStage.close(); MM.st = []; MM.stK = ""; }
function mmFit() { if (!MM.el) return; const pt = innerWidth < innerHeight, k = MM.scr === "home" ? menuMeritko(pt) : Math.max(0.2, (pt ? innerWidth / 620 : Math.min(innerWidth / 1440, innerHeight / 810)) * (MM.scr === "pick" || MM.scr === "kar" || MM.scr === "psl" || MM.scr === "ones" ? Math.min(1, uiMult()) : uiMult())); MM.el.classList.toggle("pt", pt); MM.in.style.zoom = k; MM.in.style.width = innerWidth / k + "px"; MM.in.style.height = innerHeight / k + "px"; if (MM.view) MM.xs = MM.view(pt); }
function mmStage(list, view, vsichni) {      // vsichni = koho připravit předem, aby se při listování nečekalo
    MM.st = list; MM.view = view; MM.xs = view(innerWidth < innerHeight); MM.cv.style.opacity = list.length ? 1 : 0; const g = window.arc3dStage; if (!MM.xs.ids || !g || !g.can()) return;
    const l = [...new Set([...list.map(s => s.p), ...(vsichni || [])])]; if (MM.ncS) { if (g.ready()) g.hotN(l); return; } MM.ncS = 1;
    const e = mmE("div", "mm-nc"), b = mmE("div", "b"), i = mmE("i"), n = mmE("small", "", "Chvilku strpení"); b.append(i); e.append(mmE("b", "", "Hráči nastupují"), b, n); MM.in.append(e); MM.el.classList.add("nc"); MM.nc = { l, i, n, e, t0: 0 };
}
// u výběru týmu se hráči začnou chystat, jakmile se na týmu chvíli zůstane
function mmChystej(t) { clearTimeout(MM.chT); const s = MM.scr; MM.chT = setTimeout(() => { const g = window.arc3dStage; if (MM.on && MM.scr === s && !arc && g && g.can()) { if (g.ready()) g.hotN(mmSk(t)); else { g.load(); mmChystej(t); } } }, 600); }
// načítací obrazovka výběru hráčů: tabulka a šipky se ukážou, až když jsou na místě všichni i s obličeji, dresy a logy (nejdéle po 25 s)
function mmNcKonec() { if (!MM.nc) return; MM.nc.e.remove(); MM.nc = null; MM.el.classList.remove("nc"); }
function mmNcKrok(g, ts) {
    const q = MM.nc; if (!q) return; if (!g || !g.can()) { mmNcKonec(); return; } q.t0 = q.t0 || ts; const k = g.ready() ? g.hotN(q.l) : 0, N = q.l.length, vse = k === N && MM.stK && MM.stK === MM.stW && g.done();
    if (k !== q.k) { q.k = k; q.i.style.width = 6 + 94 * k / N + "%"; if (g.ready()) q.n.textContent = k + " z " + N; } if (vse || ts - q.t0 > 25000) { mmNcKonec(); g.again(); }
}
function mmShow(scr, back) { mmNcKonec(); MM.ncS = 0; MM.scr = scr; MM.back = back; MM.in.textContent = ""; MM.in.scrollTop = 0; MM.foc = null; MM.p2 = null; MM.tab = null; MM.start = null; MM.onFoc = null; MM.nav = MM.yes = MM.no = MM.k2 = MM.swap = MM.py = MM.padCh = MM.gp = MM.kv = null; }
function mmLoop(ts) {
    if (!MM.on) return; requestAnimationFrame(mmLoop); const dt = MM.last ? (ts - MM.last) / 1000 : 0.016; MM.last = ts; if (arc) { MM.hid = 1; return; } if (MM.hid) { MM.hid = 0; MM.stK = ""; MM.pf = null; }
    const g = window.arc3dStage; if (g && MM.st.length && g.can() && !document.hidden) {
        if (!g.ready()) { if (!MM.ld) { MM.ld = 1; setTimeout(() => g.load(), 250); } } else try { const k = MM.st.map(s => s.t + "|" + s.p.n + "|" + (s.a || "")).join("§"); if (k !== MM.stW) { MM.stW = k; MM.stT = ts; } if (k !== MM.stK && (!MM.stK || ts - MM.stT > 160) && (g.hot(MM.st) || ts - MM.stT > 1500)) { /* při rychlém listování se postava staví až po zastavení */ MM.st.forEach((s, i) => g.set(i, s.t, s.p, s.a)); g.cut(MM.st.length); MM.stK = k; } g.frame(MM.cv, dt, MM.xs); MM.el.classList.add("d3"); } catch (e) { if (!MM.er) console.error("[nabídka]", e); MM.er = 1; }
    }
    mmNcKrok(g, ts); MM.in.querySelectorAll(".mv-fog").forEach(e => { const b = e.classList.contains("b"), w = b ? 1350 : 900, h = b ? 900 : 600, t = ts / 1000, x = (b ? w - t * 24 % w : t * 42 % w), y = h - t * (b ? 17 : 11) % h; e.style.transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0)`; });      // dým: dvě vrstvy plují proti sobě a pomalu stoupají, posun o celý vzor není vidět
    MM.in.querySelectorAll(".mm-ph").forEach(i => { i.style.display = MM.el.classList.contains("d3") && g && g.can() ? "none" : ""; }); mmPad(ts);
}
function mmPad(ts) {
    let l = []; try { l = [...navigator.getGamepads()].filter(g => g && g.connected); } catch (e) { } if (MM.pn !== l.length) { MM.pn = l.length; const h = MM.in.querySelector("[data-hint]"); if (h && MM.hint) h.textContent = MM.hint(); if (MM.padCh) MM.padCh(); } MM.pf = MM.pf || [{ z: 1 }, { z: 1 }];
    l.slice(0, 2).forEach((gp, i) => {
        const f = MM.pf[i], b = k => !!(gp.buttons[k] && (gp.buttons[k].pressed || gp.buttons[k].value > 0.5)), x = gp.axes[0] || 0, y = gp.axes[1] || 0, d = b(14) || x < -0.6 ? "l" : b(15) || x > 0.6 ? "r" : b(12) || y < -0.6 ? "u" : b(13) || y > 0.6 ? "d" : "", h = { a: b(0), b: b(1), x: b(2), y: b(3), l: b(4), r: b(5), s: b(9) };
        if (f.z) { if (!d && !Object.values(h).some(Boolean)) f.z = 0; return; }       // nejdřív pustit tlačítka z minulé obrazovky
        let go = d && d !== f.d; if (d && d === f.d && ts > f.rep) { go = true; f.rep = ts + 130; } else if (go) f.rep = ts + 420; f.d = d; const hit = k => h[k] && !f[k], any = {}; "abxylrs".split("").forEach(k => { any[k] = hit(k); }); Object.assign(f, h); if (any.a || go) MM.touched = 1; MM.dev = gp.index; if (MM.gp && (go || Object.values(any).some(Boolean)) && !MM.gp(gp.index)) return;
        if (i && MM.p2) { MM.p2(go ? d : "", any); return; }
        if (go) mmMove(d === "l" ? -1 : d === "r" ? 1 : 0, d === "u" ? -1 : d === "d" ? 1 : 0); if (any.a) mmOkay(); else if (any.b) mmEsc(); else if (any.s && MM.start) { if (!MM.nc) MM.start(); } else if (any.x && MM.swap) MM.swap(); else if (any.y && MM.py) MM.py(); else if ((any.l || any.r) && MM.tab) MM.tab(any.l ? -1 : 1);
    }); MM.dev = -1;      // MM.dev = čím se právě ovládá nabídka: číslo ovladače, -1 klávesnice nebo myš; MM.gp = smí tenhle ovladač?
}
window.addEventListener("keydown", e => {
    if (!MM.on || arc || document.getElementById("bap-ov") && !MM.el) return; const t = e.target && e.target.tagName; if (t === "INPUT") return; const c = e.code, d = { ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0], ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1] }[c]; MM.touched = 1; if (MM.k2 && MM.k2(c, e.repeat)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    if (t === "SELECT" && (d || c === "Enter" || c === "Space")) return; if (d) mmMove(d[0], d[1]); else if (c === "Enter" || c === "NumpadEnter" || c === "Space") { if (!e.repeat) mmOkay(); } else if (c === "KeyX" && MM.swap) { if (!e.repeat) MM.swap(); } else if (c === "KeyV" && MM.kv) { if (!e.repeat) MM.kv(); } else if ((e.key === "y" || e.key === "Y") && MM.py) { if (!e.repeat) MM.py(); } else if (c === "Escape" || c === "Backspace") { if (t === "SELECT") e.target.blur(); mmEsc(); } else return; e.preventDefault(); e.stopImmediatePropagation();
}, true);

/* ---------- hlavní stránka ---------- */
function mmSlotTx(s) { return s.n ? s.n + " · " + s.t : s.t; }
function mmSlotSub(s, m) { return "sezóna " + s.y + (m === "org" ? " / " + (s.len || "∞") : "") + " · " + s.s; }
function mmHome() { mmXtra(0); mmShow("home", null); mmStage([], () => ({ xs: [] })); menuDomu(); mmFit(); }      // vzhled, texty a obrázky jsou v menu.js a menu.css
function mmDlg(title, text, acts, back) { mmShow("dlg", back || mmHome); const b = mmE("div", "mm-box"), r = mmE("div", "mm-acts"); b.append(mmE("h1", "", title)); if (text) b.append(mmE("small", "", text)); acts.forEach(([x, c, fn]) => r.append(mmB("mm-b " + c, x, fn))); b.append(r); MM.in.append(b); mmFit(); mmFoc(r.firstChild); return b; }
function mmMode(m) { if (mmSlot(m)) mmKarty(m); else if (m === "org") mmLen(); else mmNew(m, m === "sezona" ? 1 : 0); }      // karty rozehraných týmů jsou v menu.js
function mmLen() { const b = mmDlg("Kolik sezón?", "Po poslední sezóně organizace skončí. U nekonečna hraješ, dokud chceš.", [["Zpět", "", () => mmSlot("org") ? mmKarty("org") : mmHome()]], () => mmSlot("org") ? mmKarty("org") : mmHome()), g = mmE("div", "mm-len"); MM_LEN.forEach(n => { const q = mmB("", String(n || "∞"), () => mmNew("org", n)); q.append(mmE("small", "", n ? "sezón" : "bez konce")); g.append(q); }); b.insertBefore(g, b.lastChild); mmFoc(g.firstChild); }

/* ---------- nastavení ---------- */
function mmSet() {
    mmShow("set", mmHome); const b = mmE("div", "mm-box"), g = mmE("div", "mm-set"), pc = v => Math.round(v * 100) + " %", st = (v, d) => Math.max(0, Math.min(1, Math.round((v + 0.1 * d) * 10) / 10)), h = x => g.append(mmE("h3", "", x)), r = (l, get, adj) => g.append(mmRow(l, get, adj)); b.style.width = "1040px"; b.append(mmE("h1", "", "Nastavení"));
    h("Obraz"); r("Velikost písma", () => pc(uiMult()), d => { try { localStorage.setItem("hk_uim", String(Math.max(0, Math.min(UI_STEPS.length - 1, uiIdx() + d)))); } catch (e) { } uiScaleApply(); arcUiK.key = ""; mmFit(); }); r("Kamera v zápase", () => ["za hráčem", "boční TV", "shora"][camIdx()], d => { arcSetCam(camIdx() + d); });
    r("Grafika", () => db.arcGfx === "2d" ? "2D" : "3D " + (typeof db.arcQ === "number" ? ["nízká", "střední", "vysoká"][db.arcQ] : "automaticky"), d => arc3dToggle(d)); r("Televizní vstupy", () => db.tvOff ? "vypnuté" : "zapnuté", () => arcTvToggle());
    h("Hra"); r("Obtížnost", () => ["lehká", "normální", "těžká"][mmDiff()], d => { db.arcDiff = (mmDiff() + d + 3) % 3; save(); }); r("Délka třetiny", () => ARC.PER / 60 + " min", d => { db.perLen = [60, 120, 180][([60, 120, 180].indexOf(ARC.PER) + d + 3) % 3]; mmPer(); save(); });
    h("Zvuk"); r("Zvuky zápasu", () => arsOn() ? pc(arsVol()) : "vypnuté", d => { db.arcVol = st(arsOn() ? arsVol() : 0, d); db.arcSnd = db.arcVol > 0; save(); arsApply(); }); r("Hudba", () => MUS.on && MUS.vol > 0 ? pc(MUS.vol) : "vypnutá", d => { const v = st(MUS.on ? MUS.vol : 0, d); if (v > 0) setMusicVol(v * 100); else if (MUS.on) toggleMusic(); });
    r("Gólová siréna", () => goalHornOn() && hornVol() > 0 ? pc(hornVol()) : "vypnutá", d => { db.hornVol = st(goalHornOn() ? hornVol() : 0, d); db.goalHorn = db.hornVol > 0; save(); });
    b.append(g); const a = mmE("div", "mm-acts"); a.append(mmB("mm-b", "Ovládání", mmKeys)); if (db.userTeam) a.append(mmB("mm-b", "Uložit hru do souboru", exportSave)); a.append(mmB("mm-b", "Načíst hru ze souboru", mmImport), mmB("mm-b go", "Hotovo", mmHome)); b.append(a); MM.in.append(b); mmStage([], () => ({ xs: [] })); mmFit(); mmFoc(g.querySelector("[data-f]"));
}
function camIdx() { return typeof db.arcCam === "number" ? db.arcCam : 1; } function mmDiff() { return typeof db.arcDiff === "number" ? Math.max(0, Math.min(2, db.arcDiff)) : 1; }
function mmImport() { let i = document.getElementById("mm-imp"); if (!i) { i = mmE("input"); i.type = "file"; i.id = "mm-imp"; i.accept = ".json,.txt,application/json"; i.style.display = "none"; i.onchange = () => { try { sessionStorage.setItem("hk_go", "1"); } catch (e) { } importSaveFile(i); }; document.body.append(i); } i.value = ""; i.click(); }
function mmKeys() { ovlOpen(); }      // obrázková nápověda je v ovladani.js

/* ---------- Hrát teď a Nájezdy: výběr týmů a stran ---------- */
function mmGroups() { const n = mmTeams(); return [1, 2].map(l => [l === 1 ? "Extraliga" : "1. liga", n.filter(t => (db.teams[t].league === 2 ? 2 : 1) === l).map(t => [t, t])]); }
function mmFeat(h) { h.p = mmRnd(mmSk(h.t).filter(p => p !== h.p)); h.a = "stand"; }
function mmCol(t) { const k = getKit(t).home, c = [k.body, k.trim, k.yoke, k.pants].find(x => x && kitLum(x) < 0.85 && kitLum(x) > 0.05); return c || "#3b82f6"; }
function mmRing(t) { const k = getKit(t).home; return [k.body, k.trim, k.yoke, k.pants].find(x => x && kitLum(x) < 0.85 && kitLum(x) > 0.14) || "#3b82f6"; }      // barva týmu, která je vidět i na tmavém pozadí
/* ---------- playstyly ----------
   10 nejlepších hráčů každé ligy má zlatý, dalších 20 stříbrný. Při stejném hodnocení rozhodují body, pak jméno. Druh stylu určuje role hráče (ROLES). */
const PS_N = [10, 20], PS = {      // název a kresba 24 × 24
    sniper: ["Ostrostřelec", "M12 5a7 7 0 1 0 .01 0ZM12 2v5M12 17v5M2 12h5M17 12h5"], playmaker: ["Kouzelník", "M12 3l2.600 6.200 6.400.500-4.900 4.200 1.500 6.500L12 17l-5.600 3.400 1.500-6.500L3 9.700l6.400-.500Z"], power: ["Tank", "M3 9v6M6.500 6.500v11M17.500 6.500v11M21 9v6M6.500 12h11"], twoway: ["Výjimečná rychlost", "M13.500 2L5 13.500h6L10 22l9-12h-6.500Z"],
    rear: ["Zeď", "M12 2.500l8 3v6c0 5-3.400 8.300-8 10-4.600-1.700-8-5-8-10v-6Z"], passer: ["Dirigent", "M3 17C7 17 8 7 14 7h6M16 3l4 4-4 4"], bluelnr: ["Dělo", "M3 12h9M5 7h6M5 17h6M17 8a4 4 0 1 0 .01 0Z"], tough: ["Tvrďák", "M6 11V7h3V5h3v1h3v1h3v6l-2 4v3H8v-4l-2-2ZM9 7v4M12 6v5M15 7v4"], goalie: ["Reflexy", "M2 12c3-5 6.500-7 10-7s7 2 10 7c-3 5-6.500 7-10 7S5 17 2 12ZM12 9a3 3 0 1 0 .01 0Z"]
};
// Ručně určený styl: k = klíč z PS, má přednost před rolí. Hráč ho má vždycky, i mimo nejlepších 30; g: 1 = vždycky zlatý.
const PS_MOJE = { "D. Gruss": { k: "twoway", g: 1 }, "T. Gruss": { k: "goalie", g: 1 } };
function psDruh(p) { const x = PS_MOJE[p.n]; return x && (x.k === "goalie") === (p.p === "G") ? x.k : p.p === "G" ? "goalie" : getRole(p) || "twoway"; }
// Bonus v zápase: 1 = zlatý, 0.6 = stříbrný, 0 = hráč tenhle styl nemá.
function psOf(s) { const A = arc; if (!A || !s || !s.p) return null; if (!A.psM) A.psM = psMap(); return A.psM.get(s.p) || A.psM.get(s.p.n) || null; }
function psV(s, k) {
    const v = psOf(s); return v && v.k === k ? (v.g ? 1 : 0.6) : 0;
}
function psHit(s, o) { const v = (1 + 0.5 * psV(s, "power") + 0.7 * psV(s, "tough")) * (1 - 0.45 * psV(o, "power")); if (v > 1 && window.psZar) psZar(s); return v; }      // s = kdo hituje, o = koho
function psSteal(s, o) { return (1 + 0.9 * psV(s, "rear")) * (1 - 0.5 * psV(o, "power")) * (1 - 0.2 * psV(o, "playmaker")); }      // s = kdo obírá, o = kdo má míček
function psBlok(o, sh) { return (1 + 0.7 * psV(o, "rear")) * (1 - 0.5 * psV(sh, "bluelnr")); }      // o = kdo blokuje, sh = kdo střílí
function psChyt(s, P, rcv) { const v = P.asB && P.asS && arc.time - P.asT < 1.6 ? P.asB : 0; return !v ? 1 : rcv ? 1 + 0.35 * v : s.ti !== P.asS.ti ? 1 - 0.5 * v : 1; }      // přihrávka Kouzelníka a Dirigenta
// o kolik se změní šance brankáře na zákrok; střela po přihrávce Kouzelníka nebo Dirigenta je nebezpečnější
function psZakrok(g, P) { const s = P.shotBy, v = s && P.asB && P.asS && P.asS !== s && P.asS.ti === s.ti && P.shotT - P.asT < 2.2 ? P.asB : 0; return 0.045 * psV(g, "goalie") - 0.07 * psV(s, "sniper") - 0.03 * psV(s, "bluelnr") - 0.05 * v; }

/* ---------- playstyly v simulaci ----------
   psVaha = jak často dá hráč gól (g) nebo má asistenci (a), psSance = o kolik víc nebo míň gólů padne podle hráčů na hřišti, brankář je v gkMod */
const PS_VAHA = { sniper: { g: 0.9 }, bluelnr: { g: 0.8 }, power: { g: 0.35 }, twoway: { g: 0.45, a: 0.3 }, playmaker: { a: 0.9 }, passer: { a: 0.8 } }, PS_UTOK = { sniper: 0.04, playmaker: 0.035, bluelnr: 0.03, passer: 0.03, twoway: 0.025, power: 0.02 }, PS_OBRANA = { rear: 0.045, tough: 0.025, twoway: 0.02, power: 0.015 };
let _psN = null; function psNyni(p) { const t = Date.now(); if (!_psN || _psN.db !== db || t - _psN.t > 3000) _psN = { t, db, m: psMap() }; return p && (_psN.m.get(p) || _psN.m.get(p.n)) || null; }
function psS(p, k) { const v = psNyni(p); return v && v.k === k ? (v.g ? 1 : 0.6) : 0; }
function psVaha(p, d) { const v = psNyni(p), w = v && PS_VAHA[v.k]; return w && w[d] ? 1 + w[d] * (v.g ? 1 : 0.6) : 1; }
function psSance(utoci, brani) { const f = (t, W) => db.teams[t].roster.slice(1, 6).reduce((s, p) => { const v = psNyni(p); return s + (v && W[v.k] || 0) * (v && v.g ? 1 : 0.6); }, 0); return (1 + f(utoci, PS_UTOK)) * Math.max(0.8, 1 - f(brani, PS_OBRANA)); }// z hráčů ligy seřazených od nejlepšího vybere 10 zlatých a 20 stříbrných; ručně určení mají místo jisté
function psVyber(a) {
    const f = p => PS_MOJE[p.n] || {}, G = new Set(a.filter(p => f(p).g)); a.forEach(p => { if (G.size < PS_N[0]) G.add(p); });
    const S = new Set(a.filter(p => f(p).k && !G.has(p))); a.forEach(p => { if (S.size < PS_N[1] && !G.has(p)) S.add(p); }); return [...a.filter(p => G.has(p)).map(p => [p, true]), ...a.filter(p => S.has(p)).map(p => [p, false])];
}
function psMap() {
    const m = new Map(), pt = p => (p.g || 0) + (p.a || 0); [1, 2].forEach(l => psVyber(mmTeams().filter(t => (db.teams[t].league === 2 ? 2 : 1) === l).flatMap(t => db.teams[t].roster).filter(p => !/ ČR$/.test(p.n)).sort((a, b) => b.ovr - a.ovr || pt(b) - pt(a) || String(a.n).localeCompare(b.n, "cs"))).forEach(([p, g]) => { const v = { g, k: psDruh(p) }; m.set(p, v); m.set(p.n + " ČR", v); }));
    // týmy navíc: styl dostane, kdo je lepší než poslední zlatý / stříbrný v lize; nikoho z ligy tím nevytlačí
    const mn = (l, g) => Math.min(...mmTeams().filter(t => (db.teams[t].league === 2 ? 2 : 1) === l).flatMap(t => db.teams[t].roster).filter(p => m.has(p) && !PS_MOJE[p.n] && (!g || m.get(p).g)).map(p => p.ovr));
    mmXN().forEach(t => { const l = db.teams[t].league === 2 ? 2 : 1, g = mn(l, 1), z = mn(l, 0); db.teams[t].roster.forEach(p => { if (/ ČR$/.test(p.n) || !(p.ovr > z || PS_MOJE[p.n])) return; const v = { g: p.ovr > g || !!(PS_MOJE[p.n] || {}).g, k: psDruh(p) }; m.set(p, v); if (!m.has(p.n + " ČR")) m.set(p.n + " ČR", v); }); }); return m;      // reprezentant má stejný styl jako v klubu
}
// odznak playstylu; hra = výraznější podoba nad hráčem v zápase (tmavý střed, svítící znak a záře)
function psIcon(v, hra) {
    const e = mmE("span"), c = v.g ? ["#fff3b8", "#f5b91f", "#8a5a00", "#3a2500"] : ["#ffffff", "#aab6c6", "#566274", "#17202e"], id = "ps" + (psIcon.n = (psIcon.n || 0) + 1), gr = '<defs><linearGradient id="' + id + '" x1="0" y1="0" x2=".6" y2="1"><stop offset="0" stop-color="' + c[0] + '"/><stop offset=".55" stop-color="' + c[1] + '"/><stop offset="1" stop-color="' + c[2] + '"/></linearGradient></defs>', zn = (b, w, q) => v.k ? '<g transform="translate(' + (17 - 12 * q) + " " + (19 - 12 * q) + ") scale(" + q + ')" fill="none" stroke="' + b + '" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round"><path d="' + PS[v.k][1] + '"/></g>' : "";
    if (hra) e.innerHTML = '<svg viewBox="0 0 34 38" style="filter:drop-shadow(0 0 3px ' + (v.g ? "rgba(251,191,36,.95)" : "rgba(226,232,240,.8)") + ') drop-shadow(0 1px 2px #000)">' + gr + '<path d="M17 .5L33 9.700v18.600L17 37.500 1 28.300V9.700Z" fill="url(#' + id + ')" stroke="#05080f" stroke-width="1.200"/><path d="M17 4.600L29.400 11.800v14.400L17 33.400 4.600 26.200V11.800Z" fill="' + (v.g ? "#1c1403" : "#0f1826") + '"/>' + zn(v.g ? "#ffe27a" : "#ffffff", 3, 0.76) + "</svg>";
    else e.innerHTML = '<svg class="ps" viewBox="0 0 34 38">' + gr + '<path d="M17 1L32.500 10v18L17 37 1.500 28V10Z" fill="url(#' + id + ')" stroke="' + c[3] + '" stroke-width="1.500"/>' + zn(c[3], 2.3, 0.85) + "</svg>"; return e.firstChild;
}
/* ---------- playstyly v kariéře: soupiska, karta hráče, výměny ---------- */
const PS_INFO = { sniper: "přesnější střela, víc gólů", playmaker: "lepší přihrávky, víc asistencí", power: "silnější v soubojích a před brankou", twoway: "rychlejší běh a rozjezd", rear: "lépe bere míček a blokuje střely", passer: "přesné přihrávky, víc asistencí", bluelnr: "tvrdá střela z dálky", tough: "silnější hity", goalie: "rychlejší zákroky, pustí méně gólů" };
// typ: "i" = jen ikona, "s" = ikona s názvem, "r" = řádek do profilu, "t" = text do seznamu; bez playstylu vrátí prázdný text
function psZnak(p, typ) {
    const v = psNyni(p); if (!v || !PS[v.k]) return ""; const jm = PS[v.k][0], st = v.g ? "zlatý" : "stříbrný"; if (typ === "t") return " · " + (v.g ? "★ " : "☆ ") + jm;
    const im = psIcon(v).outerHTML, tip = `title="Playstyl ${jm} (${st}): ${PS_INFO[v.k]}"`, ic = (w, x) => `<span ${tip} style="display:inline-block;flex:none;width:${w}px;height:${Math.round(w * 1.12)}px;line-height:0;vertical-align:middle;${x || ""}">${im.replace("<svg ", '<svg style="display:block;width:100%;height:100%;position:static;margin:0" ')}</span>`;
    if (typ === "i") return ic(20, "margin-left:6px;"); if (typ === "k") return `<span class="pc4-ps" ${tip}>${im}</span>`;
    if (typ === "r") return `<b style="color:${v.g ? "#fcd34d" : "#dbe4f0"};">${jm}</b> (${st})<br><small style="color:#94a3b8;">${PS_INFO[v.k]}</small>`;
    return `<div style="display:flex;align-items:center;gap:9px;margin:9px 0 2px;">${ic(34)}<span style="font-size:17px;font-weight:700;color:${v.g ? "#fcd34d" : "#e2e8f0"};">${jm}</span></div>`;
}
// seznam hráčů s playstylem, jedna liga na obrazovku
function mmPsList(back, lg) {
    lg = lg === 2 ? 2 : 1; mmShow("psl", back); const T = mmE("div", "mm-top psl-t"), g = mmE("div", "psl"), sw = () => mmPsList(back, 3 - lg), l = mmTeams().filter(t => (db.teams[t].league === 2 ? 2 : 1) === lg), m = [...psMap()].filter(([p]) => typeof p === "object").map(([p, v]) => [p, v, l.find(t => db.teams[t].roster.includes(p))]).filter(x => x[2]);
    const o = mmB("mm-back", "X · " + (lg === 1 ? "1. liga" : "Extraliga"), sw); T.append(mmB("mm-back", "Zpět", back), mmE("h1", "", "Playstyly · " + (lg === 1 ? "Extraliga" : "1. liga")), o);
    m.forEach(([p, v, t], i) => { if (i % 10 === 0) g.append(mmE("h3", v.g ? "g" : "", v.g ? "Zlaté (1–10)" : "Stříbrné (" + (i + 1) + "–" + (i + 10) + ")")); const r = mmE("div"), n = mmE("span", "", p.n); n.append(mmE("small", "", PS[v.k][0] + " · " + (db.teams[t].abbr || t))); r.append(mmE("u", "", i + 1), mmImg(formatFileName(p.n), 1), n, psIcon(v), mmE("b", "", Math.round(p.ovr))); g.append(r); });
    MM.in.append(mmE("div", "mv-bg"), g, T, mmE("div", "psl-h", "Pořadí je podle hodnocení. Při shodě rozhodují body v sezóně a pak abeceda.")); MM.swap = sw; MM.tab = sw; MM.py = back; mmStage([], () => ({ xs: [] })); mmFit(); mmFoc(o);
}
function mmPick(kind) {
    mmXtra(1); const C = MM.pick = MM.pick || mmGet("hk_pick") || {}, n = mmTeams(); C.s = C.s && C.s.length === 2 ? C.s : [{}, {}]; if (!mmOk(C.s[0].t)) C.s[0] = { t: mmOk(db.userTeam) ? db.userTeam : n[0] }; if (!mmOk(C.s[1].t) || C.s[1].t === C.s[0].t) C.s[1] = { t: mmRnd(n.filter(t => t !== C.s[0].t && db.teams[t].league === db.teams[C.s[0].t].league)) }; C.p1 = C.p1 === 1 ? 1 : 0; C.n = C.n || 3;
    mmShow("pick", mmHome); const so = kind === "so", T = mmE("div", "mm-top"); T.append(mmB("mm-back", "Zpět", mmHome), mmE("h1", "", so ? "Nájezdy" : "Hrát teď"), mmB("mm-back", (matchMedia("(pointer:coarse)").matches && !MM.pn ? "" : "Y · ") + "Playstyly", () => MM.py())); MM.in.append(mmE("div", "mv-bg")); const H = [0, 1].map(i => { const e = mmE("div", "mv " + (i ? "l" : "r")); MM.in.append(e); return e; }), bot = mmE("div", "mm-bot v"), keys = mmE("div", "mv-key"), side = mmE("div", "mv-c"), hint = mmE("div", "mm-hint"), opt = mmE("div", "mm-opt"); MM.in.append(side, keys, bot, T);
    // ph = fáze výběru 1. a 2. hráče: 0 vybírá stranu a tým, 1 má potvrzeno. Na dotyku se nic nepotvrzuje.
    const X = mmXN(), lst = t => X.includes(t) ? X : n, co = !MM.pn && matchMedia("(pointer:coarse)").matches, ph = [co ? 1 : 0, co ? 1 : 0], tm = k => k ? 1 - C.p1 : C.p1, ps = psMap(), AV = []; let op = co ? 1 : 0; const opp = () => !!ph[0] && !C.two && !op;      // opp: můj tým je potvrzený a stejně se vybírá soupeř (počítač)
    const team = (i, d) => { const h = C.s[i], l = lst(h.t); let k = l.indexOf(h.t); do k = (k + d + l.length) % l.length; while (l[k] === C.s[1 - i].t); h.t = l[k]; half(i); };
    const extra = i => { const h = C.s[i], to = X.includes(h.t) ? n : X, o = C.s[1 - i].t, was = h.t, nx = h.o && h.o !== o && to.includes(h.o) ? h.o : to.find(t => t !== o); if (!nx) return; h.t = nx; h.o = was; half(i, X.includes(nx) ? 1 : 2); mmSnd("pass"); };
    // lepší číslo z dvojice svítí v barvě svého týmu
    const cmp = () => { if (AV[0] && AV[1]) [0, 1].forEach(i => H[i].querySelectorAll(".mv-st .r").forEach((r, k) => r.classList.toggle("up", AV[i][k] > AV[1 - i][k]))); };
    const half = (i, fx) => {      // fx: 1 = přepnuto na týmy navíc, 2 = zpět na ligové
        const h = C.s[i], t = db.teams[h.t], e = H[i], r = t.roster, f = MM.foc && e.contains(MM.foc) ? [...e.querySelectorAll("[data-f]")].indexOf(MM.foc) : -1; e.textContent = ""; const col = mmRing(h.t); e.style.setProperty("--c", col); e.style.setProperty("--i", kitLum(col) > 0.52 ? "#0b1220" : "#ffffff"); e.style.setProperty("--u", kitLum(col) < 0.3 ? "color-mix(in srgb," + col + " 66%,#8fb4ff)" : col); e.classList.toggle("x", !!fx);
        const top = mmE("div", "mv-top"), pan = mmE("div", "mv-pan"), fl = mmE("div", "mv-floor"), ab = mmE("div", "mv-abb"), lg = mmImg(t.logo), inf = mmE("div", "mv-inf"), lig = mmE("div", "mv-lig"), nm = mmE("div", "mv-nm"), ar = mmE("div", "mv-ar"), st = mmE("div", "mv-st"), av = p => { const l = r.filter(x => x.p === p); return l.length ? Math.round(l.reduce((s, x) => s + x.ovr, 0) / l.length) : 0; };
        for (let q = 0; q < 4; q++) ab.append(mmE("span", "", t.abbr || "")); pan.append(mmE("div", "mv-fog"), mmE("div", "mv-fog b"), ab); fl.append(mmE("div", "mv-fog")); lg.className = "mv-lg"; e.append(fl, pan); e.insertAdjacentHTML("beforeend", '<svg class="mv-ln" viewBox="0 0 100 100" preserveAspectRatio="none"><path d="' + (i ? "M40.800 0L50.500 100" : "M59.200 0L49.500 100") + '"/><path d="' + (i ? "M1 0L10 100" : "M99 0L90 100") + '"/></svg>');
        top.append(mmE("h3", "", "3 nejlepší hráči")); [...r].sort((a, b) => b.ovr - a.ovr).slice(0, 3).forEach(p => {
            const v = ps.get(p) || ps.get(p.n), c = mmE("div", "mv-p"), d = mmE("div", "tx", p.n.replace(/ ČR$/, "")), ph = mmE("div", "ph"); d.append(mmE("small", "", { G: "brankář", D: "obránce", F: "útočník" }[p.p])); ph.append(mmImg(formatFileName(p.n), 1));
            if (v) { const z = psIcon(v); ph.append(z); ph.title = PS[v.k][0] + (v.g ? " (zlatý)" : " (stříbrný)"); } c.append(ph, d, mmE("b", "", Math.round(p.ovr))); top.append(c);
        });
        lig.append(X.includes(h.t) ? "Tým navíc" : t.league === 2 ? "1. liga" : "Extraliga"); if (X.length) lig.append(mmB("mv-x", (co ? "" : "X · ") + (X.includes(h.t) ? "Ligové týmy" : "Týmy navíc"), () => extra(i)));
        const n1 = mmE("b", "", h.t); n1.style.setProperty("--f", Math.max(32, Math.min(76, 1020 / h.t.length)) + "px"); ar.append(mmB("", "▲", () => team(i, -1)), mmB("", "▼", () => team(i, 1))); nm.append(n1, ar);
        AV[i] = [av("F"), av("D"), Math.max(0, ...r.filter(x => x.p === "G").map(x => Math.round(x.ovr)))]; st.append(mmE("b", "", i ? "HOSTÉ" : "DOMÁCÍ")); { const z = ["ÚTO", "OBR", "BRA"].map((x, k) => mmE("div", "r", x + " " + AV[i][k])), o = mmE("div", "rs"); o.append(...z); st.append(o); } inf.append(lig, nm, st); e.append(lg, top, inf); cmp();
        if (fx) { const w = mmE("div", "mv-sw" + (fx === 2 ? " rev" : "")); w.append(mmE("i"), mmE("i"), mmE("i")); pan.append(w); e.append(mmE("div", "mv-tx", fx === 1 ? "Týmy navíc" : "Ligové týmy")); setTimeout(() => { if (w.isConnected) { w.remove(); e.querySelector(".mv-tx").remove(); e.classList.remove("x"); } }, 1400); } if (f >= 0) mmFoc(e.querySelectorAll("[data-f]")[f]);    };
    // mid[k]: ovladač hráče k stojí uprostřed (strana nevybraná). Na obsazenou stranu se nedá skočit, jen na volnou nebo zpět doprostřed.
    const mid = [!co, !co], kde = k => mid[k] ? -1 : k ? 1 - C.p1 : C.p1; let bum = -1; const bump = k => { bum = k; sides(); bum = -1; };
    const mv = (k, dx) => { const s = dx < 0 ? 1 : 0, o = 1 - k; if (!mid[k]) { if (kde(k) !== s) { mid[k] = true; ph[k] = 0; if (!k) op = 0; sides(); mmSnd("pass"); } return; } if (C.two && !mid[o] && kde(o) === s) { bump(k); return; } mid[k] = false; C.p1 = k ? 1 - s : s; sides(); mmSnd("pass"); };
    const to = p => { if (C.p1 === p) return; C.p1 = p; if (!co) ph[1] = 0; sides(); }, swap = () => { if (co) return to(1 - C.p1); if (ph[0]) return; if (mid[0]) { const s = C.two && !mid[1] ? 1 - kde(1) : C.p1; mv(0, s ? -1 : 1); return; } if (C.two && !mid[1]) { bump(0); return; } C.p1 = 1 - C.p1; sides(); }, two = () => { C.two = !C.two; if (!co) { ph[1] = op = 0; mid[1] = true; } sides(); opts(); };
    const yes = k => { if (!co && mid[k]) { bump(k); return; } if (!k && opp()) op = 1; else { ph[k] = 1; if (!k && !co) op = 0; } sides(); if (!k) mmFoc(opp() ? null : G); mmSnd("pass", 1); };
    MM.hint = () => {
        const k = MM.pn || 0, w = C.two && !ph[1]; if (co) return "Žlutý ovladač: změníš stranu. Šedý ovladač: přidáš 2. hráče";
        if (!ph[0]) return w && k < 2 ? "2. hráč: šipky ◄ ► strana, ▲ ▼ tým, Enter, pravý Shift týmy navíc" : mid[0] ? (k ? "Pákou" : "Šipkami") + " doleva nebo doprava si vyber stranu" : "";
        if (w) return k > 1 ? "2. hráč: páka do stran strana, nahoru a dolů tým, A potvrdit, X týmy navíc" : "2. hráč: šipky ◄ ► strana, ▲ ▼ tým, Enter potvrdit, pravý Shift týmy navíc";
        if (C.two) return "Oba týmy jsou potvrzené. Můžete hrát."; return (opp() ? "Teď vyber soupeře" : (k ? "B" : "Esc") + " tě vrátí k výběru soupeře") + (k > 1 ? ", druhý hráč se připojí tlačítkem A" : "");
    };
    const pad = (c, x, k, fn) => { const b = mmB(c, "", fn); b.dataset.k = k; b.innerHTML = '<svg viewBox="0 0 76 52" fill="currentColor"><path fill-rule="evenodd" d="M20 4c4 0 5 3 9 3h18c4 0 5-3 9-3 9 0 14 10 17 25 2 12 0 20-7 20-7 0-10-13-17-13H27C20 36 17 49 10 49 3 49 1 41 3 29 6 14 11 4 20 4ZM19 12v4h-4v5h4v4h5v-4h4v-5h-4v-4ZM55 10a3 3 0 1 0 .01 0ZM55 21a3 3 0 1 0 .01 0ZM49 15.500a3 3 0 1 0 .01 0ZM61 15.500a3 3 0 1 0 .01 0Z"/></svg>'; b.append(x); return b; };
    const was = []; const key = (c, k, x, fn) => { const b = mmB(c, "", fn); b.append(mmE("kbd", "", k), x); return b; };
    const sides = () => {       // ovladač stojí na straně svého týmu; dokud není tým potvrzený, svítí jen strana hráče a tlačítka jsou schovaná
        const f = MM.foc && side.contains(MM.foc) ? MM.foc.dataset.k : "", w = mmE("div", "mv-pads"), ok = k => !co && ph[k] ? " ✓" : "", sip = (k, z) => co || ph[k] || (k && !C.two) ? "" : z === 1 ? " mvR" : z === 0 ? " mvL" : " mvB", z0 = kde(0), z1 = C.two ? kde(1) : mid[0] ? -1 : 1 - C.p1, kl = (k, z) => { const p = was[k]; was[k] = z; return p === undefined || p === z ? "" : (z === 1 || (z === -1 && p === 0)) ? " sL" : " sR"; };
        const a = pad("p1" + sip(0, z0) + kl(0, z0) + (bum === 0 ? " mvX" : ""), "1. hráč" + ok(0), "a", swap), b = pad((C.two ? "p2" : "ai") + sip(1, z1) + kl(1, z1) + (bum === 1 ? " mvX" : ""), C.two ? "2. hráč" + ok(1) : "Počítač", "b", two), col = [mmE("div", "mvc"), mmE("div", "mvc m"), mmE("div", "mvc")], ci = z => z === 1 ? 0 : z === 0 ? 2 : 1;
        side.textContent = ""; [[a, z0], [b, z1]].forEach(([q, z], r) => { const t = mmE("div", "mvt"); t.style.gridRow = q.style.gridRow = String(r + 1); q.style.gridColumn = String(ci(z) + 1); w.append(t, q); }); /* jako v NHL: každý ovladač má svůj řádek a jezdí po něm doleva (hosté), doprava (domácí) nebo stojí uprostřed */ side.append(mmE("i", "", "VERSUS"), mmE("u"), mmE("b", "", !ph[0] ? "VYBRAT STRANU" : opp() ? "VYBRAT SOUPEŘE" : C.two && !ph[1] ? "ČEKÁ SE NA 2. HRÁČE" : "PŘIPRAVENO"), w); hint.dataset.hint = ""; hint.textContent = MM.hint();
        [0, 1].forEach(i => H[i].classList.toggle("off", !co && (C.two ? !(ph[0] && ph[1]) && kde(0) !== i && kde(1) !== i : !ph[0] && kde(0) !== i))); const o = opp(), ch = !ph[0] || o, kdo = () => opp() ? 1 - C.p1 : C.p1; bot.classList.toggle("lock", ch); keys.style.display = ch ? "" : "none"; const g = MM.pn > 0; keys.textContent = ""; keys.append(o ? key("", g ? "B" : "Esc", "Zpět", () => MM.no()) : key("", g || !C.two ? "◄ ►" : "A D", "Strana", swap), key("", g || !C.two ? "▲ ▼" : "W S", o ? "Soupeř" : "Tým", () => team(kdo(), 1)), key("a", g ? "A" : C.two ? "Mezera" : "Enter", "Potvrdit", () => yes(0)), key("", "X", "Týmy navíc", () => extra(kdo()))); if (ch) keys.append(hint); else bot.append(hint); if (f) mmFoc(side.querySelector('[data-k="' + f + '"]'));
    };
    const opts = () => { opt.textContent = ""; if (so) opt.append(mmRow("Počet sérií", () => C.n, d => { const l = [3, 5, 10]; C.n = l[(l.indexOf(C.n) + d + 3) % 3]; })); if (!C.two) opt.append(mmRow("Obtížnost", () => ["lehká", "normální", "těžká"][mmDiff()], d => { db.arcDiff = (mmDiff() + d + 3) % 3; save(); })); if (!so) opt.append(mmB("mm-b", "Náhodné týmy", () => { const a = mmRnd(n), b = mmRnd(n.filter(t => t !== a)); C.s = [{ t: a }, { t: b }]; half(0); half(1); })); };
    const go = () => { if (C.two && !ph[1]) { mmNote("2. hráč ještě nepotvrdil svůj tým"); return; } mmPut("hk_pick", { s: C.s.map(h => ({ t: h.t })), p1: C.p1, two: C.two, n: C.n }); mmPlay({ mode: kind, home: C.s[0].t, away: C.s[1].t, p1: C.p1, two: !!C.two, n: C.n }); }; const G = mmB("mm-go", "Hrát", go);
    half(0); half(1); bot.append(G, opt); sides(); opts(); mmStage([], () => ({ xs: [] })); 
    MM.padCh = sides; MM.nav = (dx, dy) => { if (opp()) { if (dy) { team(1 - C.p1, dy); mmSnd("pass"); } return true; } if (ph[0]) return false; if (dx) { if (co) { to(dx < 0 ? 1 : 0); mmSnd("pass"); } else mv(0, dx); } else if (!mid[0]) { team(C.p1, dy); mmSnd("pass"); } return true; };      // hosté jsou vlevo, domácí vpravo
    MM.yes = () => { if (ph[0] && !opp()) return false; yes(0); return true; }; MM.no = () => { if (co || !ph[0]) return false; if (C.two || opp()) ph[0] = 0; else op = 0; mmFoc(null); sides(); return true; };
    MM.tab = null; MM.swap = () => { if (!ph[0]) extra(C.p1); else if (!C.two) extra(1 - C.p1); }; MM.py = () => mmPsList(() => mmPick(kind)); MM.start = () => { if (ph[0] && !opp()) go(); else yes(0); };
    MM.p2 = (d, b) => { if (!C.two) { if (b.a) two(); return; } const i = tm(1); if (ph[1]) { if (b.b) { ph[1] = 0; sides(); } else if (b.s && ph[0]) go(); return; } if (d === "l" || d === "r") { if (!co) mv(1, d === "l" ? -1 : 1); return; } if ((d === "u" || d === "d") && !mid[1]) { team(i, d === "u" ? -1 : 1); mmSnd("pass"); } if (b.a || b.s) yes(1); else if (b.x) extra(i); else if (b.b) two(); };
    MM.k2 = (c, rep) => { if (!C.two || ph[1] || (MM.pn || 0) > 1) return false; if (c === "ArrowUp" || c === "ArrowDown") MM.p2(c === "ArrowUp" ? "u" : "d", {}); else if (c === "Enter" || c === "NumpadEnter") { if (!rep) yes(1); } else if (c === "ShiftRight") { if (!rep) extra(tm(1)); } else if (c === "ArrowLeft" || c === "ArrowRight") { if (!co) mv(1, c === "ArrowLeft" ? -1 : 1); } else return false; return true; };      // 2. hráč na klávesnici
    mmFit(); if (co) mmFoc(G);
}

/* ---------- načítání před zápasem: znaky, jména, průběh a rady ---------- */
const MM_RADY = ["Při střele zatlač páku do strany a vybereš si roh branky.", "Sprint stačí jednou zmáčknout (páka nebo E), nebo ho drž, jak ti to sedí.", "Podrž střelu déle a vystřelíš tvrději.", "Krátké zmáčknutí přihrávky je přesné, dlouhé je prudké.", "Bez míčku tlačítkem přihrávky přepneš na jiného hráče.", "Pravou páčkou do stran kvedláš a obejdeš obránce.", "Běh pozpátku se hodí, když bráníš protiútok.", "Kameru si změníš v Nastavení: za hráčem, boční TV nebo shora.", "Když brankář leží, zkus střelu nahoru."];
if (document.fonts && document.fonts.load) ["500", "700"].forEach(w => document.fonts.load(w + " 20px Oswald", "PŘÍŠTĚ").catch(() => { }));      // české znaky připravené předem
// úseky z módu pro načítání: během hry se občas uloží malý snímek 3D obrazu (bez nápisů), nejvýš 4 za hru a 6 na mód
function mmLdCap(A, R) {
    const q = A.quick, k = q && (q.mode === "as" || q.mode === "ones") ? q.mode : null; if (!k || A.headless || !R.rn || A.state !== "play" || (A.train && /^(wait|open|uvod|talk|cer|tab|end)$/.test(A.train.ph || ""))) return;
    const now = performance.now(); if (!A._ldT) { A._ldT = now + 7000 + Math.random() * 5000; A._ldN = 0; return; } if (now < A._ldT || A._ldN >= 4) return; A._ldT = now + 16000 + Math.random() * 12000; A._ldN++;
    try { const s = R.rn.domElement, c = document.createElement("canvas"), w = 640, h = Math.round(w * s.height / s.width); c.width = w; c.height = h; c.getContext("2d").drawImage(s, 0, 0, w, h); const u = c.toDataURL("image/jpeg", 0.72); if (u.length < 4000) return; let l = []; try { l = JSON.parse(localStorage.getItem("hk_ld_" + k) || "[]"); } catch (e) { } l.push(u); for (let n = 6; n > 0; n--) { try { localStorage.setItem("hk_ld_" + k, JSON.stringify(l.slice(-n))); break; } catch (e) { } } } catch (e) { }
}
function mmNacti(cfg, A) {
    if (!document.getElementById("mmld-css")) { const s = mmE("style"); s.id = "mmld-css"; s.textContent = `
        .mmld{position:fixed;inset:0;z-index:2147483000;overflow:hidden;background:#070c18;color:#fff;font-family:Oswald,"Barlow Condensed",sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4vh;transition:opacity .35s;}
        .mmld.out{opacity:0;pointer-events:none;} .mmld *{box-sizing:border-box;}
        .mmld .pl{position:absolute;inset:0;background:linear-gradient(160deg,var(--c),#070c18 88%);opacity:.9;} .mmld .p0{clip-path:polygon(0 0,56% 0,44% 100%,0 100%);animation:mmldL .6s cubic-bezier(.2,.8,.2,1) both;} .mmld .p1{clip-path:polygon(56% 0,100% 0,100% 100%,44% 100%);animation:mmldR .6s cubic-bezier(.2,.8,.2,1) both;}
        .mmld .pl img{position:absolute;top:50%;width:min(70vh,62vw);opacity:.09;transform:translateY(-50%);} .mmld .p0 img{left:-9vh;} .mmld .p1 img{right:-9vh;}
        .mmld .sh{position:absolute;inset:0;background:radial-gradient(ellipse at center,transparent 30%,rgba(3,6,14,.8));}
        .mmld .md{position:relative;letter-spacing:.32em;padding-left:.32em;font-size:max(13px,3vmin);color:#cbd5e1;text-transform:uppercase;}
        .mmld .vs{position:relative;display:grid;grid-template-columns:1fr auto 1fr;align-items:center;width:min(94vw,172vh);gap:min(3vw,5vh);} .mmld .tm{display:flex;flex-direction:column;align-items:center;gap:2.4vh;text-align:center;min-width:0;}
        .mmld .tm img{width:min(40vh,36vw);height:min(40vh,36vw);object-fit:contain;filter:drop-shadow(0 14px 26px rgba(0,0,0,.55));animation:mmldP .6s .15s cubic-bezier(.2,1.3,.4,1) both;} .mmld .tm b{font-size:max(17px,min(6vh,4.4vw));font-weight:700;line-height:1.1;text-transform:uppercase;text-wrap:balance;text-shadow:0 3px 12px rgba(0,0,0,.6);} .mmld .tm small{font-size:max(11px,2.4vmin);letter-spacing:.2em;color:#cbd5e1;}
        .mmld .vs>i{font-style:normal;font-weight:700;font-size:max(28px,13vmin);color:#fff;text-shadow:0 0 30px rgba(255,255,255,.35);animation:mmldP .5s .3s both;}
        .mmld .bt{position:relative;width:min(86vw,118vh);display:flex;flex-direction:column;gap:max(12px,2vmin);text-align:center;} .mmld .tr{--h:max(8px,1.5vmin);position:relative;height:var(--h);border-radius:9vh;background:rgba(255,255,255,.16);} .mmld .tr u{position:absolute;inset:0;border-radius:9vh;background:linear-gradient(90deg,#f97316,#fde047);transform-origin:left;transform:scaleX(0);}
        .mmld .tr s{position:absolute;inset:0;transform:translateX(0);} .mmld .tr s::after{content:"";position:absolute;left:calc(var(--h)*-1.6);top:calc(var(--h)*-1.1);width:calc(var(--h)*3.2);height:calc(var(--h)*3.2);border-radius:50%;background:radial-gradient(circle at 34% 30%,#ffd9a8,#ff7a1a 45%,#b8430a);box-shadow:0 4px 12px rgba(0,0,0,.5);}
        .mmld .st{font-size:max(14px,3vmin);letter-spacing:.12em;text-transform:uppercase;} .mmld .tp{font-family:system-ui,sans-serif;font-size:max(14px,2.6vmin);color:#dbe4f0;min-height:2.8em;line-height:1.4;}
        @keyframes mmldL{from{transform:translateX(-60%)}} @keyframes mmldR{from{transform:translateX(60%)}} @keyframes mmldP{from{transform:scale(.6);opacity:0}}
        .mmld .bgx{position:absolute;inset:0;background:radial-gradient(ellipse at 50% 28%,#3d2c07,#070c18 72%);} .mmld .bgx::before{content:"★";position:absolute;left:50%;top:46%;transform:translate(-50%,-50%);font-size:95vh;line-height:1;color:rgba(251,191,36,.06);} .mmld.m-ones .bgx{background:radial-gradient(ellipse at 50% 28%,#3d1906,#070c18 72%);} .mmld.m-ones .bgx::before{content:"1";font-family:"Bebas Neue",Oswald,sans-serif;color:rgba(251,146,60,.06);}
        .mmld .ttl{position:relative;text-align:center;} .mmld .ttl b{display:block;font:400 max(40px,12vmin)/1 "Bebas Neue",Oswald,sans-serif;letter-spacing:.04em;color:#fbbf24;text-shadow:0 0 40px rgba(251,191,36,.35);animation:mmldP .5s both;} .mmld.m-ones .ttl b{color:#fb923c;text-shadow:0 0 40px rgba(251,146,60,.35);} .mmld .ttl small{display:block;margin-top:1vh;font-size:max(13px,2.6vmin);letter-spacing:.2em;color:#cbd5e1;text-transform:uppercase;}
        .mmld .cast{position:relative;display:flex;align-items:flex-end;justify-content:center;gap:min(1.6vw,3vh);max-width:96vw;} .mmld .cd{display:flex;flex-direction:column;align-items:center;gap:.8vh;width:min(10vw,18vh);min-width:0;animation:mmldP .5s both;} .mmld .cd.me{width:min(14vw,25vh);}
        .mmld .cd .ph{position:relative;width:100%;aspect-ratio:3/4;overflow:hidden;background:linear-gradient(#1e293b,#0b1220);border-top:4px solid rgba(255,255,255,.25);clip-path:polygon(10% 0,100% 0,90% 100%,0 100%);} .mmld .cd .ph img{width:100%;height:100%;object-fit:cover;object-position:50% 15%;} .mmld .cd .ph img.lg{position:absolute;right:13%;bottom:4%;width:32%;height:auto;object-fit:contain;filter:drop-shadow(0 2px 4px #000);}
        .mmld .cd b{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:max(12px,2.2vmin);font-weight:600;text-transform:uppercase;} .mmld .cd small{font-size:max(10px,1.6vmin);letter-spacing:.15em;color:#94a3b8;} .mmld .cd.me .ph{border-top-color:#fbbf24;} .mmld .cd.me small{color:#fbbf24;} .mmld .cd.gk .ph{border-top-color:#38bdf8;} .mmld .cast>i{align-self:center;margin:0 1vw;font-style:normal;font-weight:700;font-size:max(24px,8vmin);}
        .mmld .clip{position:relative;width:min(80vw,90vh);aspect-ratio:16/9;overflow:hidden;background:#0b1220;border-top:4px solid #fbbf24;clip-path:polygon(3% 0,100% 0,97% 100%,0 100%);box-shadow:0 20px 60px rgba(0,0,0,.6);animation:mmldP .5s .1s both;} .mmld.m-ones .clip{border-top-color:#fb923c;} .mmld .clip img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0;transform:scale(1.12);transition:opacity .8s,transform 4s linear;} .mmld .clip img.on{opacity:1;transform:scale(1);} .mmld .clip span{position:absolute;left:5%;bottom:5%;padding:.4vh 1.2vh;background:rgba(0,0,0,.6);font-size:max(11px,1.8vmin);letter-spacing:.15em;text-transform:uppercase;color:#e2e8f0;}
        .mmld .clip.prazdny{display:flex;align-items:center;justify-content:center;background:radial-gradient(circle,#1e293b,#070c18 75%);} .mmld .clip.prazdny i{font:400 max(60px,26vh)/1 "Bebas Neue",Oswald,sans-serif;font-style:normal;color:#fbbf24;opacity:.85;text-shadow:0 0 60px rgba(251,191,36,.5);animation:mmldS 2.4s ease-in-out infinite alternate;} .mmld.m-ones .clip.prazdny i{color:#fb923c;text-shadow:0 0 60px rgba(251,146,60,.5);} @keyframes mmldS{from{transform:scale(.92) rotate(-4deg)}to{transform:scale(1.06) rotate(4deg)}}
        @media (prefers-reduced-motion:reduce){.mmld *{animation:none !important;}}`; document.head.append(s); }
    const el = mmE("div", "mmld"), H = A.homeTi, col = ti => window.arc3dTeamCol ? arc3dTeamCol(A.colors[ti]) : "#1d4ed8", logo = ti => (db.teams[A.teams[ti]] || {}).logo || "", vs = mmE("div", "vs"), bt = mmE("div", "bt"), tr = mmE("div", "tr"), bar = mmE("u"), ball = mmE("s"), st = mmE("div", "st", "Připravuji hřiště");
    // All-Star a Ball Ones mají vlastní načítání: prolínají se záběry z minulých her v tomto módu (ukládá je mmLdCap), napoprvé jen animovaný znak módu
    if (cfg.mode === "as" || cfg.mode === "ones") {
        const as = cfg.mode === "as", ttl = mmE("div", "ttl"), cl = mmE("div", "clip"); let l = []; try { l = JSON.parse(localStorage.getItem("hk_ld_" + cfg.mode) || "[]"); } catch (e) { }
        if (l.length) { l.sort(() => Math.random() - 0.5).forEach(u => { const im = new Image(); im.src = u; im.alt = ""; cl.append(im); }); cl.append(mmE("span", "", "Záběry z minulé hry")); const q = [...cl.querySelectorAll("img")]; let k = 0; q[0].classList.add("on"); if (q.length > 1) el._iv = setInterval(() => { q[k].classList.remove("on"); k = (k + 1) % q.length; q[k].classList.add("on"); }, 2200); }
        else { cl.classList.add("prazdny"); cl.append(mmE("i", "", as ? "★" : "3 × 1")); }
        ttl.append(mmE("b", "", as ? "ALL-STAR GAME" : "BALL ONES"), mmE("small", "", as ? "Dovednostní soutěže hvězd · " + (cfg.l || []).length + " hráčů" : "Tři útočníci proti brankáři"));
        el.classList.add(as ? "m-as" : "m-ones"); tr.append(bar, ball); bt.append(tr, st, mmE("div", "tp", MM_RADY[Math.floor(Math.random() * MM_RADY.length)])); el.append(mmE("div", "bgx"), mmE("div", "sh"), ttl, cl, bt); document.body.append(el);
    } else {
    [H, 1 - H].forEach((ti, i) => { const p = mmE("div", "pl p" + i), b = mmE("div", "tm"); p.style.setProperty("--c", col(ti)); p.append(mmImg(logo(ti))); el.append(p); b.append(mmImg(logo(ti)), mmE("b", "", A.teams[ti]), mmE("small", "", i ? "HOSTÉ" : "DOMÁCÍ")); vs.append(b); if (!i) vs.append(mmE("i", "", "VS")); });
    tr.append(bar, ball); bt.append(tr, st, mmE("div", "tp", MM_RADY[Math.floor(Math.random() * MM_RADY.length)])); el.append(mmE("div", "sh"), mmE("div", "md", cfg.mode === "ones" ? "Ball Ones" : cfg.mode === "so" ? "Nájezdy" : "Přátelský zápas"), vs, bt); document.body.append(el); }
    const go = (f, t, ms, e) => { const o = { duration: ms, easing: e, fill: "forwards" }; bar.animate([{ transform: `scaleX(${f})` }, { transform: `scaleX(${t})` }], o); ball.animate([{ transform: `translateX(${f * 100}%)` }, { transform: `translateX(${t * 100}%)` }], o); }; go(0, 0.9, 2600, "cubic-bezier(.15,.7,.3,1)");
    return { done() { clearInterval(el._iv); const w = tr.clientWidth || 1, f = Math.min(1, bar.getBoundingClientRect().width / w); st.textContent = "Jdeme na to!"; go(f, 1, 220, "ease-out"); setTimeout(() => { el.classList.add("out"); setTimeout(() => el.remove(), 380); }, 240); }, drop() { clearInterval(el._iv); el.remove(); } };
}

/* ---------- spuštění rychlého zápasu ---------- */
function mmStart(cfg, h, a, me) {
    const ut = db.userTeam, bp = db.bap, cl = db.club, wb = window.__bapArc; if (window.arc3dStage) arc3dStage.close(); MM.stK = "";
    try { db.userTeam = me; db.bap = null; if (me !== ut) db.club = null; startArcade(h, a); } finally { db.userTeam = ut; db.bap = bp; db.club = cl; window.__bapArc = wb; }
    const A = arc, ov = document.getElementById("arc-ov"), it = document.getElementById("arc-intro"), sim = document.getElementById("arc-sim"); A.bap = null; A.quick = cfg; sim.textContent = "🚪 Ukončit zápas"; sim.onclick = mmQuit; it.textContent = ""; const ld = mmNacti(cfg, A), t0 = performance.now();
    const wait = () => { if (arc !== A) { ld.drop(); return; } const t = performance.now() - t0; const tvare = !!(window.arc3dDebug && arc3dDebug.faceB) && t < 12000;      // obličeje se dodělají už při načítání, ať se začátek zápasu neseká
        if ((window.arc3dOn && arc3dOn() && t > 1300 && !tvare) || (db.arcGfx === "2d" && t > 400) || t > (tvare ? 12000 : 9000)) { it.style.display = "none"; ld.done(); A.qgo = 1; cfg.mode === "ones" ? onesBegin(A) : cfg.mode === "so" ? mmSo() : _mmGo(); } else setTimeout(wait, 120); }; wait(); return A;
}
let _mmGo = null;
function mmPlay(q) { mmStart(q, q.home, q.away, q.p1 ? q.away : q.home); }
function mmSo() { const A = arc; arcApplyMode(); arsCtx(); arsApply(); arsCrowdStart(); arcStartShootout(); A.so.rn = A.quick.n || 3; }
function mmQuit() { const q = arc && arc.quick; arcCleanup(); if (q && MM.on) { if (q.mode === "ones") mmOnes(); else mmPick(q.mode); } }
{
    const wrap = (n, f) => { const o = window[n]; if (typeof o !== "function") { console.warn("[mody] chybí", n); return; } window[n] = function () { return f.call(this, o, arguments); }; }, Q = () => arc && arc.quick, O = () => !!(arc && arc.train && arc.train.ones);
    const go0 = arcStartGame; _mmGo = () => go0(); wrap("arcStartGame", (o, a) => { if (Q()) return; return o.apply(null, a); });
    wrap("arcApplyMode", (o, a) => { const q = Q(); if (!q) return o.apply(null, a); const m = db.arcMode; db.arcMode = q.two ? 2 : 1; try { return o(); } finally { db.arcMode = m; } });
    wrap("arcSimRest", (o, a) => { if (Q()) { mmQuit(); return; } return o.apply(null, a); });
    wrap("arcCupWinner", (o, a) => Q() ? -1 : o.apply(null, a));
    wrap("arcPreTitle", (o, a) => Q() ? "PŘÁTELSKÝ ZÁPAS" : o.apply(null, a));
    wrap("arcBestStart", (o, a) => { const q = Q(); if (q && q.mode === "so") { arcFinish(); return true; } return o.apply(null, a); });
    wrap("arcFinish", (o, a) => { const q = Q(); if (!q) return o.apply(null, a); const A = arc, h = A.homeTi, pr = x => [x[h], x[1 - h]], d = { sc: pr(A.score), sh: pr(A.shots), so: A.soRes ? pr(A.soRes) : null, res: A.res ? A.res.type : "", ev: A.events.map(e => ({ s: e.ti === h ? 0 : 1, n: e.scorer.n, a: e.assists.map(x => x.n), per: e.per, p: e.scorer })) }; arcCleanup(); if (MM.on) mmRes(q, d); });
    wrap("arcNextPeriod", (o, a) => { const r = o.apply(null, a); if (arc && arc.per >= 4) arc.clock = ARC.PER / 3; return r; });
    wrap("arcTogglePause", (o, a) => { const A = arc; if (A && A.state === "so") { A.prev = "so"; A.state = "pause"; A.menuSel = 0; A.menuHelp = false; return; } return o.apply(null, a); });
    // Ball Ones
    wrap("arcStep", (o, a) => O() ? onesStep(a[0]) : o.apply(null, a)); wrap("arcTrainTick", (o, a) => { if (!O()) return o.apply(null, a); }); wrap("arcTrainGoal", (o, a) => O() ? onesGoal() : o.apply(null, a)); wrap("arcTrainExit", (o, a) => Q() ? mmQuit() : o.apply(null, a));
    ["arcTrainRun", "arcTrainBall", "arcTrainPick", "arcTrainHud"].forEach(n => wrap(n, (o, a) => { if (!O()) return o.apply(null, a); }));
    wrap("arcGoalieFreeze", (o, a) => { if (!O()) return o.apply(null, a); a[0].hold = 9; }); wrap("arcGoalieRelease", (o, a) => { if (!O()) return o.apply(null, a); a[0].hold = 9; }); wrap("arcPenalty", (o, a) => O() ? false : o.apply(null, a)); wrap("arcSetCtl", (o, a) => { if (!O()) return o.apply(null, a); }); wrap("arcPickDir", (o, a) => O() ? null : o.apply(null, a));
    wrap("arcAction", (o, a) => O() && arc.state === "play" ? onesAct(a[0], a[1] || 0) : o.apply(null, a));
    wrap("arcRTPress", (o, a) => { if (!O()) return o.apply(null, a); if (arc.state === "play") onesPoke(arcCtl(a[0] || 0)); }); wrap("arcRT", (o, a) => { if (!O()) return o.apply(null, a); const ti = a[0] || 0; if (arc.state === "play") { if (arc.puck.owner === arcCtl(ti)) onesAct(0, ti); else onesPoke(arcCtl(ti)); } });
    wrap("arcTrickDo", (o, a) => { if (!O()) return o.apply(null, a); const T = arc.T[1], k = T.sk; T.sk = arc.train.pl.filter(q => q !== a[0]); try { return o.apply(null, a); } finally { T.sk = k; } });
    wrap("arcTrainDraw2D", (o, a) => { o.apply(null, a); const A = arc; if (!O()) return; const c = A.ctx, m = A.lcam || { z: 1, ox: 0, oy: 0 }, p = arcScr(ONES_XL, ARC.Y0), q = arcScr(ONES_XL, ARC.Y1); c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.strokeStyle = "#ff6a13"; c.lineWidth = 7; c.beginPath(); c.moveTo(p.x * m.z + m.ox, p.y * m.z + m.oy); c.lineTo(q.x * m.z + m.ox, q.y * m.z + m.oy); c.stroke(); c.restore(); });
    wrap("bapWizClose", (o, a) => { const r = o.apply(null, a); setTimeout(() => { if (db.mode === "bap" && !db.userTeam && !MM.on) mmOpen(); }, 0); return r; });      // zrušený Be a Pro vrací do nabídky
    // nabídka uvnitř rozehrané hry
    wrap("render", (o, a) => { const r = o.apply(null, a); try { mmInject(); } catch (e) { console.error(e); } return r; }); wrap("showWinnerScreen", (o, a) => { const r = o.apply(null, a); try { mmSeasonEnd(); } catch (e) { console.error(e); } return r; });
}
// ovladač mimo nabídku: B v kariéře se zeptá na uložení a vrátí do hlavního menu
let mmB0 = true;
function mmPadVen() {
    let b = false; try { b = [...navigator.getGamepads()].some(g => g && g.connected && g.buttons[1] && g.buttons[1].pressed); } catch (e) { } const hit = b && !mmB0; mmB0 = b; if (!hit || performance.now() - (MM.zav || -999) < 350) return;
    if (arc) { if (arc.train && !arc.quick && arc.state === "intro") arcTrainExit(); return; } if (MM.on) return;
    mmOdejit();
}
setInterval(mmPadVen, 40);
function mmInject() {
    const ui = document.getElementById("sidebar-ui"), sel = document.querySelector("#app .selector-container"), home = mmOdejit;
    if (ui && !ui.querySelector(".mm-nav")) { const b = mmE("button", "nav-item alt mm-nav"), p = ui.querySelector("p"); b.innerHTML = '<span class="ic">☰</span>Hlavní menu'; b.onclick = home; const ul = mmE("button", "nav-item"); ul.innerHTML = '<span class="ic">💾</span>Uložit hru'; ul.onclick = mmUloz; ui.insertBefore(ul, ui.firstChild); ui.insertBefore(b, ul); if (db.mode === "sezona" || db.mode === "org") { const t = mmE("div", "mm-tag", db.mode === "sezona" ? "REŽIM SEZÓNY" : "ORGANIZACE · SEZÓNA " + db.seasonYear + " / " + (db.modeLen || "∞")); if (p) p.after(t); } }
    if (sel && !sel.querySelector(".mm-nav")) { const b = mmE("button", "btn mm-nav", "‹ HLAVNÍ MENU"); b.style.cssText = "width:auto;align-self:flex-start;padding:10px 22px;background:#334155;color:#fff;font-weight:700;border-radius:8px;cursor:pointer;"; b.onclick = home; sel.insertBefore(b, sel.firstChild); const h = sel.querySelector("h1"); if (h && MM_MODES[db.mode]) h.textContent = MM_MODES[db.mode] + (db.mode === "org" ? " (" + (db.modeLen ? db.modeLen + " SEZÓN" : "BEZ KONCE") + ")" : "") + " – VYBER SI TÝM"; if (db.mode === "sezona" || db.mode === "org") { const q = sel.querySelector('[onclick="bapOpenWizard()"]'); if (q) q.parentNode.style.display = "none"; } }
}
// konec sezóny: poslední sezóna módu vrací do hlavní nabídky
function mmSeasonEnd() {
    const b = document.querySelector('#app [onclick="startNextSeason()"]'); if (!b) return; const len = db.mode === "sezona" ? 1 : db.modeLen || 0, y = db.seasonYear, add = (x, col, fn) => { const q = mmE("button", "btn play-btn", x); q.style.cssText = "width:290px;margin:12px auto 0;background:" + col + ";"; q.onclick = fn; b.after(q); return q; };
    if (len && y >= len) {
        const S = db.history.seasons || [], ti = S.filter(s => s.champion === db.userTeam).length + (db.finaleWinner === db.userTeam ? 1 : 0), l = getLeagueTeams(db.teams[db.userTeam].league).sort((a, b) => db.teams[b].pts - db.teams[a].pts || (db.teams[b].gf - db.teams[b].ga) - (db.teams[a].gf - db.teams[a].ga)), rk = l.indexOf(db.userTeam) + 1, e = mmE("div"); e.style.cssText = "max-width:620px;margin:0 auto 22px;padding:18px 22px;border-radius:14px;background:#0f2148;color:#fff;";
        const t = mmE("div", "", db.mode === "sezona" ? "KONEC SEZÓNY" : "KONEC ORGANIZACE PO " + y + " SEZÓNÁCH"); t.style.cssText = "font-size:24px;font-weight:800;color:#fbbf24;"; e.append(t, mmE("div", "", db.userTeam + " · " + (db.mode === "sezona" ? rk + ". místo v základní části" + (ti ? " · MISTR!" : "") : "titulů: " + ti + " · nejlepší umístění: " + Math.min(rk, ...S.map(s => s.userRank || 99)) + ". místo"))); const w = document.querySelector("#app .winner-screen"); w.insertBefore(e, w.firstChild);
        b.style.display = "none"; if (db.mode === "org") add("HRÁT DÁL BEZ KONCE", "#475569", mmEndless); add("UKONČIT A DO HLAVNÍHO MENU", "#ea580c", mmFinish);
    } else { if (len) b.textContent = "ZAČÍT SEZÓNU " + (y + 1) + " / " + len; add("HLAVNÍ MENU", "#475569", () => mmOpen()); }
}

/* ---------- výsledek rychlého zápasu ---------- */
function mmRes(q, d) {
    const again = () => q.mode === "ones" ? mmOnesGo(q) : mmPlay(q), chg = () => q.mode === "ones" ? mmOnes() : mmPick(q.mode), b = mmDlg(q.mode === "ones" ? "Konec zápasu" : q.mode === "so" ? "Nájezdy" : "Konec zápasu", "", [["Znovu", "go", again], ["Změnit výběr", "", chg], ["Hlavní menu", "", mmHome]], mmHome); let hero;
    if (q.mode === "ones") {
        d.forEach((s, i) => { const c = mmE("div", "mm-card"), x = mmE("div", "", (i + 1) + ". " + s.p.n); c.style.setProperty("--c", s.c); if (!i) c.style.background = "#1e3a73"; x.append(mmE("small", "", s.t + " · " + s.who + " · střely " + s.sh)); c.append(mmImg(formatFileName(s.p.n), 1), x, mmE("b", "", s.g)); b.insertBefore(c, b.lastChild); }); hero = { t: d[0].t, p: d[0].p };
    } else {
        const sc = d.so && d.so[0] !== d.so[1] ? d.so : d.sc, s = mmE("div", "mm-sc"), tm = t => { const e = mmE("div"); e.append(mmImg(db.teams[t].logo), t); return e; }; s.append(tm(q.home), mmE("b", "", sc[0] + " : " + sc[1]), tm(q.away)); b.insertBefore(s, b.lastChild); const w = sc[0] > sc[1] ? 0 : 1, l = d.ev.filter(e => e.s === w), cnt = new Map(); l.forEach(e => cnt.set(e.p, (cnt.get(e.p) || 0) + 1)); const t = w ? q.away : q.home;
        hero = { t, p: [...cnt].sort((a, b) => b[1] - a[1]).map(x => x[0]).find(p => p.p !== "G") || mmSk(t)[0] }; if (q.mode !== "so") { const e = mmE("div", "mm-ev"), ln = x => { const r = mmE("div", "", x.n + " (" + (x.per > 3 ? "prodl." : x.per + ". tř.") + ")"); return r; }, a = [0, 1].map(i => d.ev.filter(v => v.s === i)); for (let i = 0; i < Math.max(a[0].length, a[1].length); i++) e.append(a[0][i] ? ln(a[0][i]) : mmE("div"), a[1][i] ? ln(a[1][i]) : mmE("div")); b.insertBefore(e, b.lastChild); const f = mmE("small", "", "střely " + d.sh[0] + " : " + d.sh[1] + (d.res === "OT" ? " · po prodloužení" : d.res ? " · po nájezdech" : "")); f.style.cssText = "display:block;text-align:center;margin-top:10px;"; b.insertBefore(f, b.lastChild); }
    }
    hero.a = "salute"; if (innerWidth > innerHeight) { b.style.left = "36%"; mmStage([hero], () => ({ xs: [0.62], h: 2.5, b: 0.1 })); } else mmStage([], () => ({ xs: [] })); mmFit();
}

/* =====================================================================
   BALL ONES: 1v1v1 v jedné třetině na jednu branku
   Pohyb, střela, kličky a brankář jsou ze zápasu, každý hraje sám za sebe.
   Všichni tři jsou v A.T[0].sk, brankář je A.T[1].g. s.pi = číslo ovládání (0, 1), počítač ho nemá.
   ===================================================================== */
var ONES_XL = 950, ONES_T = 90;
// výběr hráčů (mmOnes) je v menu.js
function mmOnesGo(q) { mmStart(q, q.s[0].t, q.g.t === q.s[0].t ? mmTeams().find(t => t !== q.g.t) : q.g.t, q.s[0].t); }
function onesBegin(A) {
    const q = A.quick, find = h => db.teams[h.t].roster.find(p => p.n === h.p), gp = find(q.g), T0 = A.T[0], T1 = A.T[1], ds = (a, b) => arcColDist(a.body, b.body) < 110; arcApplyMode(); A.human2 = false; const d = mmDiff(), gk = getKit(q.g.t); A.aiSpd = [0.86, 0.96, 1.05][d];
    const cols = []; q.s.forEach(h => { const k = getKit(h.t), o = [k.home, k.road, { body: "#f8fafc", trim: "#0f172a" }, { body: "#6b7280", trim: "#111827" }, { body: "#15803d", trim: "#fde047" }].filter(Boolean); cols.push(o.find(c => !cols.some(x => ds(x, c))) || o[0]); }); A.colors = [cols[0], gk.home, cols[1], cols[2]]; A.teams = [q.s[0].t, q.g.t, q.s[1].t, q.s[2].t];
    const pl = q.s.map((h, i) => { const p = find(h); return { p, idx: 3 + i, ti: 0, vt: [0, 2, 3][i], role: "F", ovr: p.ovr, x: 0, y: 0, vx: 0, vy: 0, fx: 1, fy: 0, anc: ARC_ANCH[4], hold: 0, nosteal: 0, rl: roleDef(p).arc, pi: i === 0 ? 0 : i === 1 && q.two ? 1 : undefined, go: 0, sh: 0, i }; });
    T0.sk = pl; T0.box = []; T0.pulled = true; T1.sk = []; T1.box = []; T1.pulled = false; Object.assign(T1.g, { p: gp, ovr: gp.ovr + 22, hold: 0, fool: 0, xo: 0 }); A.human = true; A.human2 = !!q.two; A.ctl = pl[0]; A.ctl2 = q.two ? pl[1] : null; A.hist = []; A.queued = null; A.ph = null; A.wd = null;
    A.train = { ones: 1, mode: "ones", lab: "BALL ONES", led: ["BALL ONES", pl[0].p.n.toUpperCase(), pl[1].p.n.toUpperCase(), pl[2].p.n.toUpperCase()], pl, gt: 0, ps: null, me: pl[0], foul: 0, fouls: 0 }; A.clock = ONES_T; if (window.arc3dDebug) arc3dDebug.match = null;
    A.state = "play"; arsCtx(); arsApply(); arsCrowdStart(); onesHud(A); onesFace(2.2);
}
function onesName(s) { return String(s.p.n).replace(/ ČR$/, ""); }
function onesSub() { return arc.train.pl.map(s => onesName(s) + " " + s.go).join("  ·  "); }
function onesFace(cd) {      // všichni stejně daleko od míčku, místa se losují
    const A = arc, K = A.train, P = A.puck, cx = ONES_XL + 175, cy = ARC.CY, an = [Math.PI, Math.PI / 3, -Math.PI / 3].sort(() => Math.random() - 0.5); K.ps = null; K.gt = 0; K.cd = cd; K.cd0 = cd;
    K.pl.forEach((s, i) => { Object.assign(s, { x: cx + Math.cos(an[i]) * 125, y: cy + Math.sin(an[i]) * 125, vx: 0, vy: 0, fx: -Math.cos(an[i]), fy: -Math.sin(an[i]), hold: 0, nosteal: 0, stun: 0, fall: 0, hitT: 0, hitCd: 0, dk: 0, trk: null, spr: 0, fool: 0, celeb: 0, plan: null, pokeCd: 0 }); });
    Object.assign(P, { x: cx, y: cy, px: cx, py: cy, vx: 0, vy: 0, owner: null, goalIn: false, shotBy: null, shotT: -9, passTo: null, tgt: null, hi: 0, airT: 0, cd: 0, cdS: null, gflag: -1, rebT: -9 }); A.hist = []; A.charging = false; A.wd = null; const g = A.T[1].g; g.hold = 0; g.fool = 0; g.y = ARC.CY; A.rip = null;
}
function onesAct(side, ti) {
    const A = arc, K = A.train, P = A.puck, s = arcCtl(ti), hi = !!(A.hiQ && A.hiQ[ti]); A.hiQ = [false, false]; if (!s || K.cd > 0 || K.gt > 0 || s.stun > 0 || (K.ps && K.ps.ph !== 1)) return;
    const near = !P.owner && A.time - (P.rebT || -9) < 2.2 && Math.hypot(P.x - s.x, P.y - s.y) < 34; if (P.owner === s || near) { if (near) arcGive(s); A.golfW = arcWindTake(ti); A.hiQ = [hi, false]; onesShoot(s, side, near ? 0.85 : 0.6); } else if (!K.ps) arcHit(s);
}
function onesShoot(s, side, pw) { const A = arc; if (s.x > ARC.GR - 8) return; s.sh++; arcShootAuto(s, A.T[0], side || 0, pw); A.puck.tipped = true; A.hiQ = [false, false]; }
function onesPoke(s) {      // vypíchnutí míčku hokejkou
    const A = arc, K = A.train, P = A.puck, o = P.owner; if (!s || K.cd > 0 || K.gt > 0 || K.ps || s.stun > 0 || (s.pokeCd || 0) > A.time || o === s) return; s.pokeCd = A.time + 0.9; s.swD = 0.26; s.swT = 0.2; s.swA = 0.5; arsFx("pass"); if (!o || o.goalie) return;
    const dx = P.x - s.x, dy = P.y - s.y, d = Math.hypot(dx, dy); if (d > 40) return; const bh = (o.x - s.x) * o.fx + (o.y - s.y) * o.fy > 6 && o.fx * s.fx + o.fy * s.fy > 0.4, pr = 0.5 * psSteal(s, o) * Math.pow(s.ovr / o.ovr, 1.5) * (bh ? 0.6 : 1) * (o.nosteal > 0 ? 0.3 : 1) * (o.spr > 0.5 ? 1.2 : 1);
    if (Math.random() < pr) { const a = Math.atan2(dy, dx) + (Math.random() - 0.5) * 1.8; P.owner = null; P.vx = Math.cos(a) * 210; P.vy = Math.sin(a) * 210; P.cdS = o; P.cd = 0.45; P.shotBy = null; s.nosteal = 0.4; arsFx("block"); } else { s.stun = 0.25; if (Math.random() < (bh ? 0.1 : 0.03)) onesFoul(s, o, "podražení"); }
}
function onesFoul(s, v, why) {
    const A = arc, K = A.train; if (K.ps || K.gt > 0 || K.cd > 0 || K.foul > A.time) return; K.foul = A.time + 6; K.fouls++; K.ps = { sh: v, by: s, ph: 0, t: 0 }; A.puck.owner = null; A.puck.vx *= 0.2; A.puck.vy *= 0.2; v.fall = 0.9; v.fallDir = 1; A.banner = { text: "NÁJEZD", sub: onesName(v) + " · faul: " + onesName(s) + " (" + why + ")", t: 1.9, mine: v.pi !== undefined }; arsFx("whistle"); arsOoh(1, 0.7, 1.2);
}
function onesGoal() {
    const A = arc, K = A.train, P = A.puck, s = P.shotBy && K.pl.includes(P.shotBy) ? P.shotBy : A.hist.length ? A.hist[A.hist.length - 1].s : K.last; P.goalIn = true; P.owner = null; P.vx = P.vy = 0; P.hi = 0; P.airT = 0; A.rip = { x: ARC.GR, t: 0, y: P.y }; if (!s || K.gt > 0) return; s.go++; K.last = s; K.gt = 2.4; s.celeb = 2.4; const me = s.pi !== undefined;
    arsGoal(me ? 0 : 1); A.flash = 0.6; arcFxShake(6); arcFxBurst(ARC.GR, ARC.CY, 60, [A.colors[s.vt].body === "#ffffff" ? "#93c5fd" : A.colors[s.vt].body, "#facc15", "#ffffff"], 300, 1.4); arcFxRing(ARC.GR, ARC.CY, "#facc15", 40); A.banner = { ti: 0, text: "GÓL", sub: onesName(s) + " · " + s.go + ". gól", t: 2, mine: me }; K.ps = null; K.end = K.gold && onesTop().length === 1;
}
function onesTop() { const l = arc.train.pl, m = Math.max(...l.map(s => s.go)); return l.filter(s => s.go === m); }
function onesStep(dt) {
    const A = arc, K = A.train, P = A.puck, T1 = A.T[1], g = T1.g; onesHud(A); K.pl.forEach(s => { if (s.celeb > 0) s.celeb -= dt; });
    if (K.fin !== undefined) { K.fin -= dt; K.pl.forEach(s => { s.vx = s.vy = 0; }); if (K.fin <= 0 && !K.over) { K.over = 1; setTimeout(() => { if (arc === A) onesEnd(); }, 0); } return; }
    if (K.cd > 0) { const a = Math.ceil(K.cd); K.cd -= dt; K.pl.forEach(s => { s.vx = s.vy = 0; }); arcMoveGoalie(T1, dt); if (K.cd0 > 2) A.banner = { text: String(Math.max(1, a)), sub: "", t: 0.1 }; if (K.cd <= 0) { arsFx("whistle"); arsFx("drop"); P.vx = (Math.random() - 0.5) * 50; P.vy = (Math.random() - 0.5) * 50; } return; }
    if (K.gt > 0) { K.gt -= dt; K.pl.forEach(s => { const c = s === K.last, f = Math.exp(-(c ? 1.1 : 3) * dt); s.vx *= f; s.vy *= f; s.x += s.vx * dt; s.y += s.vy * dt; if (c) arcFace(s, s.x - 60, s.y + 200, dt * 0.5); }); onesClamp(); if (K.gt <= 0) { if (K.end) onesFinal(); else onesFace(1.1); } return; }
    if (K.ps && onesPs(dt)) return; if (!K.ps) A.clock -= dt;
    arcWindTick(dt); if (A.charging) A.chargeT = Math.min(1, A.chargeT + dt / 0.8); K.pl.forEach(s => onesMove(s, dt)); onesClamp();
    if (P.owner === g) { g.hold = 9; K.gh = (K.gh || 0) + dt; if (K.ps) { arcMoveGoalie(T1, dt); arcPuckStep(dt); onesPsEnd("ZÁKROK"); return; } if (K.gh > 0.9) { const y = ARC.CY + (Math.random() < 0.5 ? -1 : 1) * (90 + Math.random() * 170), dx = ONES_XL + 110 - g.x, dy = y - g.y, l = Math.hypot(dx, dy); Object.assign(P, { owner: null, x: g.x + dx / l * 20, y: g.y + dy / l * 20, vx: dx / l * 430, vy: dy / l * 430, cdS: null, shotBy: null, gflag: -1, passTo: null }); K.gh = 0; arsFx("pass"); } } else K.gh = 0;
    arcMoveGoalie(T1, dt); arcPuckStep(dt); if (P.x < ONES_XL + 7) { P.x = ONES_XL + 7; P.vx = Math.abs(P.vx) * 0.65; if (P.owner === null) arsBoard(); }
    const own = P.owner; arcInteract(dt); if (P.owner && P.owner !== own) { const o = P.owner; o.plan = null; if (!o.goalie) K.last = o; } if (!K.ps) onesDuel(dt); if (A.train !== K) return; arcGoalCheck(); if (K.gt > 0) return;
    if (K.ps) { onesPsChk(dt); return; } if (A.clock <= 0 && !K.gold) { const t = onesTop(); arsFx("buzzer"); if (t.length === 1) { A.clock = 0; onesFinal(); } else { K.gold = true; A.clock = 0; A.banner = { text: "NEROZHODNĚ", sub: "rozhodne další gól", t: 2.2 }; onesFace(2); K.cd0 = 0; } } if (K.gold) A.clock = 0;
}
function onesClamp() { arcClampSkaters(); arc.train.pl.forEach(s => { if (s.x < ONES_XL + 14) { s.x = ONES_XL + 14; if (s.vx < 0) s.vx = 0; } }); }
// trestný nájezd: 0 = faul, 1 = jízda, 2 = výsledek; vrací true, když se nehraje
function onesPs(dt) {
    const A = arc, K = A.train, Z = K.ps, P = A.puck; Z.t += dt; if (Z.ph === 1) return false; K.pl.forEach(s => { s.vx *= 0.9; s.vy *= 0.9; }); arcMoveGoalie(A.T[1], dt); if (Z.ph === 0) { P.x = Math.max(ONES_XL + 8, Math.min(ARC.X1 - 8, P.x + P.vx * dt)); P.y = Math.max(ARC.Y0 + 8, Math.min(ARC.Y1 - 8, P.y + P.vy * dt)); }
    if (Z.ph === 0 && Z.t > 1.9) { let k = 0; K.pl.forEach(s => { const q = s === Z.sh; Object.assign(s, { x: ONES_XL + (q ? 60 : 16), y: ARC.CY + (q ? 0 : k++ ? 190 : -190), vx: 0, vy: 0, fx: 1, fy: 0, stun: 0, fall: 0, hitT: 0, trk: null, nosteal: 0, hold: 0, plan: null, spr: 0 }); }); Object.assign(P, { goalIn: false, shotBy: null, shotT: -9, hi: 0, airT: 0, cd: 0 }); arcGive(Z.sh); P.x = Z.sh.x + 13; P.y = Z.sh.y; P.px = P.x; P.py = P.y; Z.ph = 1; Z.t = 0; Z.sv = A.saves[1]; Z.shot = 0; arsFx("whistle"); }
    if (Z.ph === 2 && Z.t > 1.2) onesFace(1.1); return true;
}
function onesPsChk(dt) { const A = arc, Z = A.train.ps, P = A.puck, sp = Math.hypot(P.vx, P.vy); if (Z.ph !== 1) return; if (!P.owner) Z.shot += dt; if (P.owner && P.owner.goalie || A.saves[1] > Z.sv) onesPsEnd("ZÁKROK"); else if (Z.shot > 0.5 && sp < 45 || Z.shot > 2.2) onesPsEnd("VEDLE"); else if (Z.t > 9) onesPsEnd("ČAS VYPRŠEL"); }
function onesPsEnd(x) { const A = arc, K = A.train; K.ps.ph = 2; K.ps.t = 0; K.gh = 0; A.banner = { text: x, sub: onesName(K.ps.sh), t: 1.1 }; arsFx("save"); arsOoh(-1, 0.6, 0.9); }
// souboje: hity a odebrání mezi všemi navzájem
function onesDuel(dt) {
    const A = arc, K = A.train, P = A.puck;
    K.pl.forEach(s => { if (!(s.hitT > 0) || s.hitDone) return; for (const o of K.pl) {
        if (o === s) continue; const dx = o.x - s.x, dy = o.y - s.y; if (Math.hypot(dx, dy) >= 25 || dx * s.fx + dy * s.fy <= 0) continue; s.hitDone = true; const bh = o.fx * s.fx + o.fy * s.fy > 0.55, no = P.owner !== o;
        if (Math.random() < 0.62 * Math.pow(s.ovr / o.ovr, 2) * psHit(s, o)) { o.stun = 0.9; o.fall = 0.9; o.fallDir = Math.random() < 0.5 ? -1 : 1; o.nosteal = 0.6; o.trk = null; arsFx("hit"); arsExcite(0.2); arcFxBurst(o.x, o.y, 12, ["#ffffff", "#fde68a", "#f87171"], 180, 0.5); arcFxShake(3.5); if (!no) { P.owner = null; P.vx = s.fx * 200 + (Math.random() - 0.5) * 80; P.vy = s.fy * 200 + (Math.random() - 0.5) * 80; P.cdS = o; P.cd = 0.4; P.shotBy = null; } const far = no && Math.hypot(P.x - o.x, P.y - o.y) > 40; if (Math.random() < (bh ? 0.13 : far ? 0.16 : 0.02)) onesFoul(s, o, bh ? "hit zezadu" : far ? "hit bez míčku" : "nedovolený hit"); } else s.stun = 0.45; break; } });
    const o = P.owner; if (K.ps || !o || o.goalie) return; for (const s of K.pl) { if (s === o || s.nosteal > 0 || o.nosteal > 0 || s.stun > 0) continue; if (Math.hypot(s.x - o.x, s.y - o.y) < 18 && (Math.abs(o.dk || 0) < 0.3 || Math.hypot(s.x - P.x, s.y - P.y) < 17) && Math.random() < dt * 1.3 * (1 + 0.5 * (o.spr || 0)) * (s.pi === undefined ? [0.7, 1, 1.3][mmDiff()] : 1) * Math.pow(s.ovr / o.ovr, 3) * psSteal(s, o)) { o.nosteal = 0.6; s.nosteal = 0.5; arcGive(s); s.plan = null; K.last = s; break; } }
}
function onesMove(s, dt) {
    const A = arc, K = A.train, P = A.puck, hum = s.pi !== undefined, wt = K.ps && K.ps.sh !== s; let w = { x: 0, y: 0 }, spd = 1; const fx0 = s.fx, fy0 = s.fy; if (!wt) { if (hum) { const v = arcInputVec(s.pi), m = Math.max(1, Math.hypot(v.x, v.y)); w = { x: v.x / m, y: v.y / m }; if (A.charging && !s.pi) spd = 0.72; if (A.wd && A.wd[s.pi]) spd = 0.6; } else w = onesAI(s, dt); }
    if (Math.abs(s.fx) > 0.3) s.dkSg = s.fx >= 0 ? 1 : -1; const tg = hum && !wt ? arcDkInput(s.pi) : 0, od = s.dk || 0; s.dk = od + (tg - od) * Math.min(1, dt * 16); const dv = (s.dk - od) / (dt || 1e-3), g = A.T[1].g; s.dkCd = Math.max(0, (s.dkCd || 0) - dt);
    if (P.owner === s && hum && Math.abs(dv) > 3.2 && Math.abs(s.dk) > 0.35 && s.dkCd <= 0) { s.dkCd = 0.55; K.pl.forEach(d => { if (d !== s && Math.hypot(d.x - s.x, d.y - s.y) < 52 && Math.random() < 0.6 * s.ovr / (d.ovr + 8)) d.fool = 0.55; }); if (Math.hypot(g.x - s.x, g.y - s.y) < 150 && Math.random() < 0.65) { g.fool = 0.55; g.biteDir = Math.sign(dv) * (s.dkSg || 1); } }
    if (s.fool > 0) s.fool -= dt; const bk = arcBackStep(s, wt || w.sp ? null : arcBackDir(s, hum, s.pi, w.x, w.y), dt), on = !s.bkD && (hum ? !!(A.spr && A.spr[s.pi]) : !!w.sp) && Math.hypot(w.x, w.y) > 0.3 && !s.trk && !(s.stun > 0) && !(s.swT > 0) && !(hum && A.wd && A.wd[s.pi]); s.spr = Math.max(0, Math.min(1, (s.spr || 0) + (on ? dt / 0.22 : -dt / 0.18)));
    const vm = bk * (1 + 0.12 * psV(s, "twoway")) * (1 + 0.28 * s.spr) * (s.fool > 0 ? 0.35 : 1) * 165 * (0.8 + s.ovr / 250) * (P.owner === s ? 0.94 : 1) * spd * (hum ? 1 : A.aiSpd) * (s.stun > 0 ? 0.35 : 1), ax = w.x * vm - s.vx, ay = w.y * vm - s.vy, al = Math.hypot(ax, ay), md = 760 * (1 - 0.3 * s.spr) * dt; if (al > md) { s.vx += ax / al * md; s.vy += ay / al * md; } else { s.vx = w.x * vm; s.vy = w.y * vm; } s.x += s.vx * dt; s.y += s.vy * dt;
    if (hum && (w.x || w.y) && !wt) { s.fx = w.x; s.fy = w.y; } else { const v = Math.hypot(s.vx, s.vy); if (v > 30) { s.fx = s.vx / v; s.fy = s.vy / v; } } arcBackFace(s, fx0, fy0, dt); ["nosteal", "hitCd", "hitT", "stun"].forEach(k => { if (s[k] > 0) s[k] -= dt; });
}
function onesAI(s, dt) {
    const A = arc, K = A.train, P = A.puck, g = A.T[1].g, o = P.owner, GX = ARC.GR, CY = ARC.CY, riv = K.pl.filter(q => q !== s), df = [0.75, 1, 1.25][mmDiff()], go = (x, y, sp) => { const t = arcTo(s, x, y); return { x: t.x * t.s, y: t.y * t.s, sp }; };
    if (o === s) {
        s.hold += dt; const gd = Math.hypot(GX - s.x, CY - s.y); let nd = 999, nf = 999; riv.forEach(q => { const dx = q.x - s.x, dy = q.y - s.y, l = Math.hypot(dx, dy) || 1; nd = Math.min(nd, l); if ((dx * s.fx + dy * s.fy) / l > 0.3) nf = Math.min(nf, l); });
        if (!s.plan) s.plan = { y: (Math.random() < 0.5 ? -1 : 1) * (30 + Math.random() * 95), r: K.ps ? 95 + Math.random() * 60 : 120 + Math.random() * 130, n: 0 }; const L = s.plan; if (s.x > GX - 30) return go(GX - 110, CY + (Math.sign(s.y - CY) || 1) * 115, true);
        const reb = A.time - (P.rebT || -9) < 1.8, open = Math.abs(g.y - (CY + (s.y - CY) * 0.4)) > 9 || g.fool > 0, at = Math.hypot(GX - L.r - s.x, CY + L.y - s.y) < 35; let rate = gd > 330 || s.hold < (reb ? 0.1 : 0.4) ? 0 : reb ? 7 : (0.2 + (330 - gd) / 170 + (open ? 1.6 : 0) + (at ? 2.4 : 0) + (nd < 45 ? 1.2 : 0)) * df; if (K.ps) rate = gd < L.r + 45 ? 4 : 0;
        if (Math.random() < dt * rate) { A.hiQ = [Math.random() < 0.32, false]; onesShoot(s, 0, 0.62 + Math.random() * 0.36); return { x: 0, y: 0 }; } if (at) { L.y = -L.y * 0.8; L.r = Math.max(70, L.r * 0.8); if (gd < 230 && Math.random() < 0.5) arcTrickDo(s, "fake"); }
        if (!K.ps && nf < 52 && Math.random() < dt * 1.7 * s.ovr / 75) arcTrickDo(s, Math.random() < 0.5 ? "legs" : "spin"); let ax = GX - L.r - s.x, ay = CY + L.y - s.y; const m = Math.hypot(ax, ay) || 1; ax /= m; ay /= m; riv.forEach(q => { const dx = s.x - q.x, dy = s.y - q.y, d = Math.hypot(dx, dy) || 1; if (!K.ps && d < 80 && -dx * ax - dy * ay > -15) { const w = (80 - d) / 80 * 1.5; ax += dx / d * w; ay += dy / d * w; } }); const z = Math.hypot(ax, ay) || 1; return { x: ax / z, y: ay / z, sp: gd > 240 && nf > 80 };
    }
    s.plan = null; if (o && o.goalie) return go(ONES_XL + 130, CY + (s.i - 1) * 130, false);
    if (!o) { const t = P.shotBy && A.time - P.shotT < 0.8 ? 0 : 0.3, x = Math.max(ONES_XL + 14, Math.min(ARC.X1 - 14, P.x + P.vx * t)), y = P.y + P.vy * t, d = Math.hypot(x - s.x, y - s.y); if (!t) return go(GX - 95, CY + (P.y > CY ? 45 : -45), true); const z = arcTo(s, x, y); return { x: z.x, y: z.y, sp: d > 70 }; }
    const d = Math.hypot(o.x - s.x, o.y - s.y), other = riv.find(q => q !== o), first = !other || d <= Math.hypot(o.x - other.x, o.y - other.y) || other.stun > 0;
    if (d < 36 && Math.random() < dt * 1.25 * df) onesPoke(s); else if (d < 34 && !(s.hitCd > 0) && Math.random() < dt * 0.6 * (s.rl ? s.rl.hit : 1)) { const l = d || 1; s.fx = (o.x - s.x) / l; s.fy = (o.y - s.y) / l; arcHit(s); }
    const bx = GX - o.x, by = CY - o.y, bl = Math.hypot(bx, by) || 1; if (first) return go(o.x + o.vx * 0.22 + bx / bl * Math.min(22, d * 0.4), o.y + o.vy * 0.22 + by / bl * Math.min(22, d * 0.4), d > 60); const u = bl > 170 ? 0.55 : 0.3; return go(o.x + bx * u, o.y + by * u, d > 160);
}
function onesHud(A) {
    const K = A.train; if (!K.hud) { const ov = document.querySelector("#arc-ov .arc-box"); if (!ov) return; const h = K.hud = mmE("div"); h.id = "on-hud"; K.hp = K.pl.map((s, i) => { const e = mmE("div", "p"), d = mmE("div", "", onesName(s)), b = mmE("b", "", 0); e.style.setProperty("--c", A.colors[s.vt].body); d.append(mmE("small", "", s.pi === 0 ? "1. hráč" : s.pi === 1 ? "2. hráč" : "počítač")); e.append(mmImg(formatFileName(s.p.n), 1), d, b); return { e, b }; }); K.ht = mmE("div", "t"); h.append(K.hp[0].e, K.hp[1].e, K.hp[2].e, K.ht); ov.append(h); }
    const c = Math.max(0, Math.ceil(A.clock)), key = K.pl.map(s => s.go + (A.puck.owner === s ? "*" : "")).join() + c + K.gold; if (K.hk === key) return; K.hk = key; K.pl.forEach((s, i) => { K.hp[i].b.textContent = s.go; K.hp[i].e.classList.toggle("b", A.puck.owner === s); }); K.ht.textContent = K.gold ? "GÓL" : Math.floor(c / 60) + ":" + String(c % 60).padStart(2, "0");
}
function onesFinal() { const A = arc, K = A.train, w = onesTop()[0]; K.fin = 3; K.gt = 0; w.celeb = 3.2; A.banner = { text: "VÍTĚZ", sub: onesName(w), t: 3, mine: w.pi !== undefined }; arsFx("claps"); if (w.pi !== undefined) arsRoar(); }
function onesEnd() { const A = arc, q = A.quick, l = A.train.pl.slice().sort((a, b) => b.go - a.go || b.sh - a.sh).map(s => ({ p: s.p, t: A.teams[s.vt], g: s.go, sh: s.sh, c: mmCol(A.teams[s.vt]), who: s.pi === 0 ? "1. hráč" : s.pi === 1 ? "2. hráč" : "počítač" })); arcCleanup(); if (MM.on) mmRes(q, l); }

/* ---------- první spuštění ---------- */
if (typeof bpWiz === "function") window.bapWizRender = bpWiz;      // průvodce Be a Pro se kreslí jako obrazovka nabídky (menu.js)
{
    const nw = (() => { try { return JSON.parse(sessionStorage.getItem("hk_new")); } catch (e) { return null; } })(), go = sessionStorage.getItem("hk_go"); sessionStorage.removeItem("hk_new"); sessionStorage.removeItem("hk_go");
    if (db.userTeam && !MM_MODES[db.mode]) db.mode = db.bap ? "bap" : "org"; mmZaloha();
    if (nw && !db.userTeam) { db.mode = nw.m; db.modeLen = nw.len; if (nw.kid) db.kid = nw.kid; render(); if (nw.m === "bap") bapOpenWizard(); } else { if (db.finaleWinner || !db.userTeam) render(); else mmInject(); if (!(go && db.userTeam) && !/^#online=/.test(location.hash)) mmOpen(); }
}

/* =====================================================================
   BĚH POZPÁTKU
   Držení LT (klávesa B, druhý hráč Num tečka): hráč běží směrem páky, ale zády napřed a o něco pomaleji.
   Počítač takhle couvá v obraně čelem k soupeři s míčkem.
   ===================================================================== */
const BACK_SPD = 0.8;
function arcBackOn(ti) { const A = arc; return !!(A && (A.bk && A.bk[ti] || A.bkK && A.bkK[ti])); }
// vrací směr, kterým se má hráč při couvání dívat, nebo null
function arcBackDir(s, hum, ti, wx, wy) {
    const A = arc, P = A.puck, w = Math.hypot(wx, wy), o = P.owner;
    if (hum && arcBackOn(ti) && !s.trk && !(s.stun > 0) && P.passTo !== s) {      // hráč: dokud drží LT, zůstává otočený zády ke směru jízdy, i když stojí nebo střílí
        if (w >= 0.15) s.bkL = { x: -wx / w, y: -wy / w }; else if (!s.bkL || !s.bkW) s.bkL = { x: s.fx, y: s.fy }; s.bkW = 1; return s.bkL;
    }
    if (hum) { s.bkW = 0; s.bkL = null; }
    if (w < 0.15 || s.trk || s.stun > 0 || s.swT > 0 || s.hitT > 0 || P.passTo === s) return null;
    if (hum) return null;
    if (A.state !== "play" || !o || o === s || o.goalie) { s.bkT = 0; return null; }
    const ones = !!(A.train && A.train.ones); if (!ones && (o.ti === s.ti || (o.x - s.x) * A.T[s.ti].dir < 55)) { s.bkT = 0; return null; }
    const dx = o.x - s.x, dy = o.y - s.y, l = Math.hypot(dx, dy) || 1; if (l > 60 && l < 250 && (dx * wx + dy * wy) / (l * w) < -0.4) s.bkT = A.time + 0.25;
    return l > 45 && (s.bkT || 0) > A.time ? { x: dx / l, y: dy / l } : null;
}
function arcBackStep(s, d, dt) { s.bkD = d; s.bk = Math.max(0, Math.min(1, (s.bk || 0) + (d ? dt : -dt) / 0.15)); return 1 - (1 - BACK_SPD) * s.bk; }
// plynulé otočení z původního směru do směru couvání
function arcBackFace(s, fx, fy, dt) { const d = s.bkD; if (!d) return; const a = Math.atan2(fy, fx); let q = Math.atan2(d.y, d.x) - a; q = Math.atan2(Math.sin(q), Math.cos(q)); const n = a + Math.max(-11 * dt, Math.min(11 * dt, q)); s.fx = Math.cos(n); s.fy = Math.sin(n); }
{
    const spr = window.arcXSpr, mv = window.arcMoveSkater, pad = window.arcPad, key = window.arcXSprKey;
    window.arcXSpr = function (s, human, wx, wy, dt) {
        const k = arcBackStep(s, arcBackDir(s, human, s.ti, wx, wy), dt); if (!s.bkD) return k * spr(s, human, wx, wy, dt);
        const m = spr(s, human, wx, wy, dt); return k * (1 + (m - 1) * 0.5);      // sprint pozadu: poloviční zrychlení
    };
    window.arcMoveSkater = function (s, T, dt) { const fx = s.fx, fy = s.fy; s.bkD = null; mv(s, T, dt); arcBackFace(s, fx, fy, dt); };
    window.arcPad = function () { if (arc) arc.bk = [false, false]; return pad.apply(this, arguments); };
    window.arcXSprKey = function (code, down, e) {
        const A = arc, ti = code === "KeyB" ? 0 : code === "NumpadDecimal" && A.human2 ? 1 : -1; if (ti < 0) return key(code, down, e);
        e.preventDefault(); (A.bkK = A.bkK || [false, false])[ti] = down; return true;
    };
    const xp = window.arcXPad; window.arcXPad = function (gp, ti, f) { const q = gp.buttons[6]; if (arc.bk) arc.bk[ti] = !!(q && (q.pressed || q.value > 0.4)); return xp(gp, ti, f); };
    addEventListener("blur", () => { if (typeof arc !== "undefined" && arc) arc.bkK = null; });
    const st0 = window.arcStep; window.arcStep = function (dt) { if (arc && !arc.headless) arcSprTick(dt); return st0.apply(this, arguments); };
}