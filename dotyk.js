/* Dotykové ovládání zápasu: jízda zůstává tahem prstu po hřišti, všechny akce jsou na tlačítkách vpravo dole.
   Tlačítka volají stejné funkce jako klávesy (X = nabitá střela, G = vysoká, F = přihrávka/přepnutí, Z/C = klička, sprint).
   Gesta (klepnutí = přihrávka, podržení = nabíjení, švih = klička/hit) se při tlačítkách vypnou, aby nic nevystřelilo samo.
   V tréninku a All-Star soutěžích zůstávají gesta, ty mají vlastní návod. */
(function () {
    const st = document.createElement("style");
    st.textContent = `
#arc-ov #arc-tpad{position:fixed!important;left:auto!important;top:auto!important;margin:0!important;width:auto!important;right:max(10px,env(safe-area-inset-right))!important;bottom:max(10px,env(safe-area-inset-bottom))!important;z-index:2147483000;display:none;grid-template-columns:auto auto;grid-template-areas:"dl dr" "hi sp" "pa sh";gap:8px;align-items:end;justify-items:center;user-select:none;-webkit-user-select:none;touch-action:none}
#arc-tpad button{all:unset;box-sizing:border-box;display:flex;align-items:center;justify-content:center;text-align:center;border-radius:50%;color:#fff;font:700 12px/1.05 Oswald,system-ui,sans-serif;letter-spacing:.03em;background:rgba(8,15,30,.6);border:2px solid rgba(255,255,255,.55);box-shadow:0 3px 10px rgba(0,0,0,.4);touch-action:none;-webkit-tap-highlight-color:transparent;transition:transform .06s,background .06s}
#arc-tpad button.on{transform:scale(.92);background:rgba(250,204,21,.45)}
#arc-tpad .sh{grid-area:sh;width:92px;height:92px;font-size:16px;border-color:#f97316;background:rgba(234,88,12,.55)}
#arc-tpad .pa{grid-area:pa;width:76px;height:76px;font-size:13px;border-color:#38bdf8;background:rgba(14,116,144,.5)}
#arc-tpad .hi{grid-area:hi;width:60px;height:60px;border-color:#fb923c}
#arc-tpad .sp{grid-area:sp;width:60px;height:60px;border-color:#4ade80}
#arc-tpad .dl{grid-area:dl;width:56px;height:56px;border-color:#facc15}
#arc-tpad .dr{grid-area:dr;width:56px;height:56px;border-color:#facc15}
#arc-tpad .sh.nab{background:rgba(220,38,38,.7)}
@media (max-height:430px){#arc-tpad{gap:6px}#arc-tpad .sh{width:80px;height:80px}#arc-tpad .pa{width:66px;height:66px}#arc-tpad .hi,#arc-tpad .sp{width:52px;height:52px}#arc-tpad .dl,#arc-tpad .dr{width:48px;height:48px;font-size:11px}}`;
    document.head.append(st);

    const zapas = () => (typeof arc !== "undefined" ? arc : null);      // arc je globální let, na window není
    const zap = A => !!(A && A.touchOn && !A.train && !A.headless && !A.human2 && /^(play|so|faceoff)$/.test(A.state));
    window.arcTlacitka = () => { const A = zapas(); return !!(A && A.touchOn && !A.train && !A.human2); };

    function tl(cls, txt, down, up) {
        const b = document.createElement("button"); b.type = "button"; b.className = cls; b.innerHTML = txt;
        let id = null;
        b.addEventListener("pointerdown", e => { e.preventDefault(); e.stopPropagation(); if (id !== null) return; id = e.pointerId; try { b.setPointerCapture(id); } catch (x) { } b.classList.add("on"); try { down && down(); } catch (x) { console.error(x); } }, { passive: false });
        const konec = e => { if (e.pointerId !== id) return; e.preventDefault(); e.stopPropagation(); id = null; b.classList.remove("on"); try { up && up(e.type === "pointerup"); } catch (x) { console.error(x); } };
        b.addEventListener("pointerup", konec); b.addEventListener("pointercancel", konec); b.addEventListener("contextmenu", e => e.preventDefault());
        return b;
    }
    function pad(A) {
        let el = A.tpad; const on = zap(A);
        if (!el) {
            if (!on) return; const box = document.getElementById("arc-ov"); if (!box) return;
            el = A.tpad = document.createElement("div"); el.id = "arc-tpad";
            const k = (n, v) => { const a = zapas(); if (a && a.keys) a.keys[n] = v; };
            el.append(
                tl("dl", "◀<br>KLIČKA", () => k("dl", 1), () => k("dl", 0)),
                tl("dr", "KLIČKA<br>▶", () => k("dr", 1), () => k("dr", 0)),
                tl("hi", "VYSOKÁ", () => { const a = zapas(); if (a && a.state === "play" || a && a.state === "so") arcHigh(0, 0); }),
                tl("sp", "SPRINT", () => { if (window.arcSprint) arcSprint(0, true); }, () => { if (window.arcSprint) arcSprint(0, false); }),
                tl("pa", "PŘIHR.", () => { const a = zapas(); if (a.state === "faceoff") { arcFaceoffPull(0); return; } arcRTPress(0); }, () => arcRTRelease(0)),
                tl("sh", "STŘELA", () => { const a = zapas(); if (a.state === "faceoff") { arcFaceoffPull(0); el.dataset.fo = 1; return; } el.dataset.fo = ""; arcWindStart(0); },
                    ok => { const a = zapas(); if (!a || el.dataset.fo) { el.dataset.fo = ""; return; } if (ok) arcAction(0, 0); else if (a.wd) a.wd[0] = null; })
            );
            box.appendChild(el);
        }
        const v = on ? "grid" : "none"; if (el.style.display !== v) el.style.display = v;
        if (!on) return;
        // popisky podle situace: s pukem střela/přihrávka, bez puku hit/přepnutí
        const s = window.arcCtl ? arcCtl(0) : A.ctl, P = A.puck, ma = !!(P && s && P.owner === s && !s.goalie), gk = !!(P && P.owner && P.owner.goalie && P.owner.ti === 0);
        const sh = el.querySelector(".sh"), pa = el.querySelector(".pa"), tS = A.state === "faceoff" ? "VHAZ." : ma ? "STŘELA" : "HIT", tP = A.state === "faceoff" ? "VHAZ." : ma || gk ? "PŘIHR." : "PŘEPNI";
        if (sh.textContent !== tS) sh.textContent = tS; if (pa.textContent !== tP) pa.textContent = tP;
        sh.classList.toggle("nab", !!(A.wd && A.wd[0]));
        ["dl", "dr", "hi"].forEach(c => { const b = el.querySelector("." + c), o = ma || A.state !== "play" ? "" : ".45"; if (b.style.opacity !== o) b.style.opacity = o; });
        if (A.trkEl) { const T = A.trkEl.style, b = "calc(" + Math.round(el.offsetHeight + 18) + "px + env(safe-area-inset-bottom))"; if (T.bottom !== b) { T.position = "fixed"; T.zIndex = "2147483000"; T.right = "max(10px, env(safe-area-inset-right))"; T.bottom = b; T.flexDirection = "row"; } }      // triky (mezi nohy, otočka, náznak) v řadě nad tlačítky
    }

    addEventListener("DOMContentLoaded", () => {
        const w = window, wrap = (k, f) => { const o = w[k]; if (typeof o === "function") w[k] = f(o); };
        wrap("arcTrickUI", o => function (A) { const r = o.apply(this, arguments); try { pad(A); } catch (e) { console.error(e); } return r; });
        // gesta pro akce vypnout, prst jen řídí jízdu
        wrap("arcTouchTick", o => function () { const A = zapas(); if (w.arcTlacitka() && A.tch && A.tch.id !== null && /^(play|so)$/.test(A.state)) A.tch.acted = true; return o.apply(this, arguments); });
        wrap("arcTouchSwipe", o => function () { return w.arcTlacitka() ? false : o.apply(this, arguments); });
        wrap("arcTouchTap", o => function () { return w.arcTlacitka() ? undefined : o.apply(this, arguments); });
        wrap("arcAimRelease", o => function () { return w.arcTlacitka() ? false : o.apply(this, arguments); });
        // na dotyku: lišta Pauza / Zvuk / Dosimulovat jen v pauze, během hry malé tlačítko ⏸ v rohu
        let pz = null;
        setInterval(() => {
            const A = zapas(), pb = document.getElementById("arc-pause"), bar = pb && pb.parentElement;
            const hra = !!(A && A.touchOn && !A.headless && bar && A.state !== "pause" && A.state !== "intro" && A.state !== "end");
            if (bar) { const v = hra ? "hidden" : ""; if (bar.style.visibility !== v) bar.style.visibility = v; }
            if (hra && !pz) {
                pz = document.createElement("button"); pz.type = "button"; pz.textContent = "⏸"; pz.id = "arc-tpz";
                pz.style.cssText = "position:fixed;left:max(10px,env(safe-area-inset-left));top:max(10px,env(safe-area-inset-top));z-index:2147483000;width:44px;height:44px;border-radius:50%;border:2px solid rgba(255,255,255,.55);background:rgba(8,15,30,.6);color:#fff;font:700 18px system-ui,sans-serif;padding:0;touch-action:none;";
                pz.addEventListener("pointerdown", e => { e.preventDefault(); e.stopPropagation(); const a = zapas(); if (a && a.state !== "pause" && w.arcTogglePause) arcTogglePause(); });
                document.body.appendChild(pz);
            }
            if (pz) { const tp = innerHeight > innerWidth ? "calc(max(10px, env(safe-area-inset-top)) + 54px)" : "max(10px, env(safe-area-inset-top))"; if (pz.style.top !== tp) pz.style.top = tp; } if (pz) { const d = hra && document.getElementById("arc-ov") ? "" : "none"; if (pz.style.display !== d) pz.style.display = d; }
        }, 200);
    });
})();
