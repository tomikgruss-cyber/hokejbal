# Úpravy v index.html (sezona.html) pro arc3d.js

Čísla řádků platí pro původní soubor. Každý hledaný text je v souboru jen jednou. V souboru sezona_3d.html už jsou všechny hotové.

## 1. Načtení arc3d.js (úplný konec souboru)

Řádek 10930. Najdi:

```js
olJoinFromHash();
</script>
</body>
```

Nahraď:

```js
olJoinFromHash();
</script>
<script src="arc3d.js"></script>
</body>
```

## 2. Smyčka hry volá 3D místo 2D (funkce startArcade)

Řádek 5281. Najdi:

```js
if (arc) arcUpdate(dt); if (arc) arcDraw(); if (arc) arc.raf
```

Nahraď:

```js
if (arc) arcUpdate(dt); if (arc) (window.arc3dDraw || arcDraw)(); if (arc) arc.raf
```

## 3. Ve 3D se nekreslí 2D hřiště – začátek (funkce arcDraw)

Řádek 4650. Najdi:

```js
    c.drawImage(A.rinkCv, 0, 0);
```

Nahraď:

```js
    if (!A.hud3d) {   // 3D: hřiště, hráče i jmenovky kreslí arc3d.js, tady zůstane jen HUD
    c.drawImage(A.rinkCv, 0, 0);
```

## 4. Ve 3D se nekreslí 2D hřiště – konec (funkce arcDraw)

Řádek 4766. Najdi:

```js
    // horní tabule (NHL styl: týmy vedle sebe, logo + SOG)
```

Nahraď:

```js
    }
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1;
    // horní tabule (NHL styl: týmy vedle sebe, logo + SOG)
```

## 5. Směr ovládání podle kamery + dotyk přes raycast (funkce arcTouchLog)

Řádek 5125. Najdi:

```js
function arcTouchLog(p) { const c
```

Nahraď:

```js
// posun po obrazovce (dx doprava, dy dolů) -> směr na hřišti; ve 3D záleží na kameře
function arcDir(dx, dy) { return window.arc3dDir ? arc3dDir(dx, dy) : { x: -dy, y: dx }; }
function arcTouchLog(p) { const g3 = window.arc3dTouch && arc3dTouch(p); if (g3) return g3; const c
```

## 6. Páka ovladače (funkce arcInputVec)

Řádek 4892. Najdi:

```js
const m = Math.hypot(pd.lx, pd.ly) || 1; return { x: -pd.ly / m, y: pd.lx / m }; }
```

Nahraď:

```js
const m = Math.hypot(pd.lx, pd.ly) || 1; return arcDir(pd.lx / m, pd.ly / m); }
```

## 7. Klávesnice (funkce arcInputVec)

Řádek 4893. Najdi:

```js
const k = ti ? A.keys2 : A.keys; return { x: k.x, y: k.y };
```

Nahraď:

```js
const k = ti ? A.keys2 : A.keys; return arcDir(k.y, -k.x);
```

## 8. Dotyk: strana nabité střely (funkce arcTouchInit)

Řádek 5095. Najdi:

```js
const dxs = t.p.x - t.o.x, side
```

Nahraď:

```js
const dxs = arcDir(t.p.x - t.o.x, t.p.y - t.o.y).y, side
```

## 9. Dotyk: pustění prstu (funkce arcAimRelease)

Řádek 5115. Najdi:

```js
const d = { x: -dy / dl, y: dx / dl }, opp
```

Nahraď:

```js
const d = arcDir(dx / dl, dy / dl), opp
```

## 10. Dotyk: švih (funkce arcTouchSwipe)

Řádek 5138. Najdi:

```js
d = { x: -dy / len, y: dx / len };
```

Nahraď:

```js
d = arcDir(dx / len, dy / len);
```

## 11. Dotyk: jízda tažením (funkce arcTouchTick)

Řádek 5181. Najdi:

```js
A.tv = m ? { x: -dy / dd * m, y: dx / dd * m } : { x: 0, y: 0 };
```

Nahraď:

```js
A.tv = m ? arcDir(dx / dd * m, dy / dd * m) : { x: 0, y: 0 };
```

## 12. Menu pauzy: nová položka Grafika

Řádek 4547. Najdi:

```js
const ARC_MENU = ["resume", "cam", "snd", "sim", "help"];
```

Nahraď:

```js
const ARC_MENU = ["resume", "cam", "gfx", "snd", "sim", "help"];
```

## 13. Menu pauzy: přepnutí šipkami (funkce arcMenuAdj)

Řádek 4552. Najdi:

```js
 : 1) + d);
    else if (id === "snd")
```

Nahraď:

```js
 : 1) + d);
    else if (id === "gfx") { if (window.arc3dToggle) arc3dToggle(d); }
    else if (id === "snd")
```

## 14. Menu pauzy: přepnutí potvrzením (funkce arcMenuAct)

Řádek 4558. Najdi:

```js
 : 1) + 1);
    else if (id === "snd")
```

Nahraď:

```js
 : 1) + 1);
    else if (id === "gfx") { if (window.arc3dToggle) arc3dToggle(); }
    else if (id === "snd")
```

## 15. Menu pauzy: barva a název (funkce arcDrawPause)

Řádek 4581. Najdi:

```js
cam: "#7c3aed", snd: "#0f766e", sim: "#2563eb", help: "#475569" }, name = { resume: "POKRAČOVAT", cam: "KAMERA",
```

Nahraď:

```js
cam: "#7c3aed", gfx: "#b45309", snd: "#0f766e", sim: "#2563eb", help: "#475569" }, name = { resume: "POKRAČOVAT", cam: "KAMERA", gfx: "GRAFIKA",
```

## 16. Menu pauzy: názvy 3D kamer (funkce arcDrawPause)

Řádek 4591. Najdi:

```js
c.fillText(ARC_CAMN[cur].toUpperCase(),
```

Nahraď:

```js
c.fillText((window.arc3dCamName && arc3dCamName(cur) || ARC_CAMN[cur]).toUpperCase(),
```

## 17. Menu pauzy: hodnota Grafika (funkce arcDrawPause)

Řádek 4592. Najdi:

```js
        else if (id === "snd") { const vv
```

Nahraď:

```js
        else if (id === "gfx") { c.fillStyle = "#fff"; c.fillText(window.arc3dLabel ? arc3dLabel() : "2D", x + w - 20, y + rh / 2 + 6); }
        else if (id === "snd") { const vv
```

## 18. Úvodní text (funkce startArcade)

Řádek 5242. Najdi:

```js
<b>Útočíš nahoru ▲.</b> Hraje se
```

Nahraď:

```js
<b>Útočíš nahoru ▲, ve 3D s boční TV kamerou doprava ►.</b> Hraje se
```

## 19. Branka 183 cm (konstanta ARC, 1 jednotka = 4 cm)

Řádek 2788. Najdi:

```js
GR: 856, GH: 44, ND: 24
```

Nahraď:

```js
GR: 856, GH: 23, ND: 24
```

## 20. Dosah brankáře podle menší branky

Řádek 2790. Najdi:

```js
const ARC_GR = 36,
```

Nahraď:

```js
const ARC_GR = 28,
```

## 21. Střela nahoru: výpočet (konec funkce arcShootDir a nové funkce)

Řádek 3046. Najdi:

```js
160, 0.35); A.golfs = (A.golfs || 0) + 1; }
}
```

Nahraď:

```js
160, 0.35); A.golfs = (A.golfs || 0) + 1; }
    arcLift(s, T, gw);
}
// ---- střela nahoru: P.hz = výška u branky (1 = břevno). Přes hráče přeletí, hůř se chytá, ale může skončit na břevně nebo nad brankou ----
function arcHigh(side, ti) { const A = arc; if (!A) return; ti = ti || 0; A.hiQ = [false, false]; A.hiQ[ti] = true; A.queued = null; arcAction(side, ti); if (A.queued && A.queued.s.ti === ti) A.queued.hi = true; A.hiQ[ti] = false; }
function arcLift(s, T, gw) {
    const A = arc, P = A.puck; P.hi = 0; if (!A.hiQ || !A.hiQ[T.ti]) return; A.hiQ[T.ti] = false;
    const d = Math.abs(A.T[1 - T.ti].gx - s.x), sp = Math.hypot(P.vx, P.vy) || 1;
    P.hi = P.shotT; P.hiD = Math.sign(P.vx); P.airT = Math.max(0.15, Math.min(0.55, d / sp));
    P.hz = Math.max(0.5, 0.9 + (Math.random() + Math.random() - 1) * (0.2 + (100 - s.ovr) * 0.005 + 0.1 * gw));
}
function arcHiOn(P) { return !!P.hi && P.hi === P.shotT && P.vx * P.hiD > 0; }
function arcBar(ti) {
    const A = arc, P = A.puck, X = ti === 0 ? ARC.GR : ARC.GL; P.hi = 0; P.airT = 0;
    P.x = X + (ti === 0 ? -3 : 3); P.px = P.x; P.py = P.y; P.vx = -P.vx * 0.45; P.vy = P.vy * 0.6 + (Math.random() - 0.5) * 160; P.rebT = A.time;
    A.postT = A.time; A.post = { x: X, y: P.y, t: 0, bar: true }; arsFx("post"); arcFxBurst(X, P.y, 16, ["#fde68a", "#ffffff", "#ef4444"], 210, 0.5); arcFxShake(4); arsExcite(0.4);
    if (!A.headless) A.banner = { text: "BŘEVNO!", sub: "", t: 0.9, mine: false };
}
```

## 22. Střela nahoru: let nad brankou (funkce arcPuckStep)

Řádek 3326. Najdi:

```js
Math.abs(P.y - ARC.CY) < ARC.GH && !P.goalIn) {
```

Nahraď:

```js
Math.abs(P.y - ARC.CY) < ARC.GH && !P.goalIn && !arcHiOn(P)) {
```

## 23. Střela nahoru: konec letu (funkce arcGive)

Řádek 3335. Najdi:

```js
P.owner = s; P.gflag = -1; P.passTo = null; P.tgt = null; if
```

Nahraď:

```js
P.owner = s; P.hi = 0; P.gflag = -1; P.passTo = null; P.tgt = null; if
```

## 24. Střela nahoru z první (funkce arcInteract)

Řádek 3356. Najdi:

```js
A.queued = null; arcShootAuto(best, A.T[best.ti], q.side, 0.7);
```

Nahraď:

```js
A.queued = null; if (q.hi) { A.hiQ = [false, false]; A.hiQ[best.ti] = true; } arcShootAuto(best, A.T[best.ti], q.side, 0.7);
```

## 25. Střela nahoru: přes branku se nechytá (funkce arcInteract)

Řádek 3424. Najdi:

```js
        P.gflag = T.ti;
```

Nahraď:

```js
        P.gflag = T.ti; if (arcHiOn(P) && P.hz > 1.05) return;
```

## 26. Střela nahoru: těžší zákrok (funkce arcInteract)

Řádek 3428. Najdi:

```js
pSave = Math.min(0.99, pSave0 * edge + 0.06);
```

Nahraď:

```js
pSave = Math.min(0.99, pSave0 * edge + 0.06) - (arcHiOn(P) ? 0.05 : 0);
```

## 27. Střela nahoru: břevno a nad branku (funkce arcGoalCheck)

Řádek 3530. Najdi:

```js
    if (ti < 0 && A.state !== "so") {
```

Nahraď:

```js
    if (ti >= 0 && arcHiOn(P) && P.hz > 1) { if (P.hz <= 1.05) arcBar(ti); ti = -1; }
    if (ti < 0 && A.state !== "so") {
```

## 28. Střela nahoru: ovladač, drž RB nebo LB (funkce arcPad)

Řádek 5006. Najdi:

```js
if (flick && !f.flick) arcAction(rx
```

Nahraď:

```js
if (flick && !f.flick) (gp.buttons[5] && gp.buttons[5].pressed || gp.buttons[4] && gp.buttons[4].pressed ? arcHigh : arcAction)(rx
```

## 29. Střela nahoru: klávesy G a L (funkce arcKey)

Řádek 5041. Najdi:

```js
    { const wk1 = two && (code === "Numpad2"
```

Nahraď:

```js
    { const h1 = two && (code === "KeyL" || code === "Numpad3"), ti = h1 ? 1 : 0;      // G = střela nahoru, spolu s držením X nabitá
      if (h1 || code === "KeyG") { e.preventDefault(); A.hiK = A.hiK || [false, false]; A.hiK[ti] = down; if (down && !e.repeat && !(A.wd && A.wd[ti])) arcHigh(0, ti); return; } }
    { const wk1 = two && (code === "Numpad2"
```

## 30. Střela nahoru: puštění X s drženým G (funkce arcKey)

Řádek 5042. Najdi:

```js
arcWindStart(ti); } else arcAction(0, ti); return; } }
```

Nahraď:

```js
arcWindStart(ti); } else (A.hiK && A.hiK[ti] ? arcHigh : arcAction)(0, ti); return; } }
```

## 31. Střela nahoru: dotyk, posun prstu k brance (funkce arcTouchInit)

Řádek 5096. Najdi:

```js
A.tv = null; A.tvl = null; arcAction(side, 0); arcTouchLabel("STŘELA"); return;
```

Nahraď:

```js
const up = arcDir(t.p.x - t.o.x, t.p.y - t.o.y).x > 25; A.tv = null; A.tvl = null; (up ? arcHigh : arcAction)(side, 0); arcTouchLabel(up ? "NAHORU" : "STŘELA"); return;
```

## 32. Nápověda v pauze (funkce arcMenuHelp)

Řádek 4548. Najdi:

```js
"Pravá páka ▲ / mezerník – střela, hit", 
```

Nahraď:

```js
"Pravá páka ▲ / mezerník – střela, hit", "RB + páka ▲ / G – střela nahoru", 
```

## 33. Nápověda před zápasem, klávesnice (funkce startArcade)

Řádek 5247. Najdi:

```js
mezerník – střela / hit<br>
```

Nahraď:

```js
mezerník – střela / hit<br>G – střela nahoru (s držením X nabitá)<br>
```

## 34. Nápověda před zápasem, ovladač (funkce startArcade)

Řádek 5246. Najdi:

```js
(vlevo/vpravo nahoru = roh branky)<br>
```

Nahraď:

```js
(vlevo/vpravo nahoru = roh branky)<br>RB + pravá páka nahoru – střela nahoru<br>
```

## 35. Nápověda před zápasem, dotyk (funkce startArcade)

Řádek 5244. Najdi:

```js
posuň prst do strany = roh branky)
```

Nahraď:

```js
posuň prst do strany = roh branky, směrem k brance = střela nahoru)
```

## 36. Nápověda před zápasem, dva hráči (funkce startArcade)

Řádek 5239. Najdi:

```js
mezerník střela/hit · F přihrávka · buly S/mezerník<br>
```

Nahraď:

```js
mezerník střela/hit · G střela nahoru (P2: L) · F přihrávka · buly S/mezerník<br>
```

## 37. Počítač střílí občas nahoru (rozhodování hráče s míčkem)

Řádek 3139. Najdi:

```js
9 : 2 + (range - gd) / 110)) { arcShootAt(s, T, 0.65
```

Nahraď:

```js
9 : 2 + (range - gd) / 110)) { if (Math.random() < 0.3) { A.hiQ = A.hiQ || [false, false]; A.hiQ[T.ti] = true; } arcShootAt(s, T, 0.65
```

## 38. Ve 3D je jméno vlevo dole, ne v liště (funkce arcDraw)

Řádek 4820. Najdi:

```js
c.textAlign = "left"; c.fillText("#" + (A.ctl.num
```

Nahraď:

```js
c.textAlign = "left"; if (!A.hud3d) c.fillText("#" + (A.ctl.num
```

## 39. Ve 3D je jméno druhého hráče vpravo dole (funkce arcDraw)

Řádek 4824. Najdi:

```js
c.textAlign = "right"; c.fillText(A.ctl2.p.n
```

Nahraď:

```js
c.textAlign = "right"; if (!A.hud3d) c.fillText(A.ctl2.p.n
```

## 40. Nástup týmů před první třetinou (funkce arcStartGame)

Řádek 4895. Najdi:

```js
arsCrowdStart(); arcStartFaceoff();
```

Nahraď:

```js
arsCrowdStart(); if (!(window.arcWalkStart && arcWalkStart())) arcStartFaceoff();
```

## 41. Společný krok doplňků: kličky, oslavy, sestřih (funkce arcUpdate)

Řádek 3687. Najdi:

```js
if (A.banner) { A.banner.t -= dt; if (A.banner.t <= 0) A.banner = null; }
```

Nahraď:

```js
if (A.banner) { A.banner.t -= dt; if (A.banner.t <= 0) A.banner = null; } if (window.arcXTick) { arcXTick(dt); if (!arc) return; }
```

## 42. Oslavy ve 3D řídí arc3d.js (funkce arcCelebrate)

Řádek 3980. Najdi:

```js
if (A.headless || !G) return;
```

Nahraď:

```js
if (A.headless || !G || A.cele) return;
```

## 43. Začátek oslavy po gólu (funkce arcGoal)

Řádek 3577. Najdi:

```js
A.stTimer = A.headless ? 0 : 3.8; A.next = 1 - ti;
```

Nahraď:

```js
A.stTimer = A.headless ? 0 : 3.8; A.next = 1 - ti; if (!A.headless && window.arcCeleStart) arcCeleStart(ti, scorer, ast);
```

## 44. Zpomalení efektů jen na začátku oslavy (funkce arcUpdate)

Řádek 3686. Najdi:

```js
A.stTimer > 3.2 ? dt * 0.4
```

Nahraď:

```js
A.stTimer > (A.cele ? 5.9 : 3.2) ? dt * 0.4
```

## 45. Karta střelce až po oslavě (funkce arcDraw)

Řádek 4856. Najdi:

```js
if (A.goalCard && A.state === "goal") arcDrawGoalCard
```

Nahraď:

```js
if (A.goalCard && A.state === "goal" && A.goalCard.age >= 0) arcDrawGoalCard
```

## 46. Zákrok pro sestřih a záběr na brankáře (zákroky brankářů na střely)

Řádek 3430. Najdi:

```js
A.saves[T.ti]++; arcFxRing(
```

Nahraď:

```js
A.saves[T.ti]++; if (window.arcBestSave) arcBestSave(g, 1 - pSave); arcFxRing(
```

## 47. Záběr na brankáře, když drží míček (funkce arcGoalieFreeze)

Řádek 3608. Najdi:

```js
pásmo", t: 1.4, mine: false };
```

Nahraď:

```js
pásmo", t: 1.4, mine: false }; if (window.arcSaveStop) arcSaveStop(g);
```

## 48. Přeskočení nástupu a záběru po zákroku (funkce arcSkip)

Řádek 4932. Najdi:

```js
if (A.subOpen) return true;
```

Nahraď:

```js
if (A.subOpen) return true; if (window.arcXSkip && arcXSkip()) return true;
```

## 49. Klávesy pro kličky 1, 2, 3 (funkce arcKey)

Řádek 5048. Najdi:

```js
if (code === "KeyV")
```

Nahraď:

```js
if (window.arcXKey && arcXKey(code, e)) return;
    if (code === "KeyV")
```

## 50. Tlačítka X, B, Y na ovladači pro kličky (funkce arcPad)

Řádek 5012. Najdi:

```js
arcRTRelease(ti); f.rt = rt;
```

Nahraď:

```js
arcRTRelease(ti); f.rt = rt; if (window.arcXPad) arcXPad(gp, ti, f);
```

## 51. Po zápase sestřih nejlepších momentů (funkce arcUpdate)

Řádek 3697. Najdi:

```js
arcFinish(); } else arcStartStars();
```

Nahraď:

```js
arcFinish(); } else if (!(window.arcBestStart && arcBestStart())) arcStartStars();
```

## 52. Další záběr sestřihu (funkce arcReplayStep)

Řádek 3935. Najdi:

```js
{ arcStartFaceoff(); return; }
```

Nahraď:

```js
{ if (A.best) arcBestNext(); else arcStartFaceoff(); return; }
```

## 53. Popisek sestřihu: pořadí záběru (funkce arcDraw)

Řádek 4834. Najdi:

```js
"ZÁZNAM  " +
```

Nahraď:

```js
A.best ? "TOP MOMENT  " + (A.best.i + 1) + " / " + A.best.n : "ZÁZNAM  " +
```

## 54. Popisek sestřihu: gól, nebo zákrok (funkce arcDraw)

Řádek 4835. Najdi:

```js
A.rp.tip ? "TEČ · " : "GÓL · "
```

Nahraď:

```js
A.rp.kind === "save" ? "ZÁKROK · " : A.rp.tip ? "TEČ · " : "GÓL · "
```

## 55. Dosimulovat zbytek jde i během nástupu

Řádek 5277. Najdi:

```js
arc.state === "intro" || arc.state === "period"
```

Nahraď:

```js
arc.state === "intro" || arc.state === "walk" || arc.state === "period"
```

## 56. Nápověda: kličky na klávesnici

Řádek 5247. Najdi:

```js
P – pauza</div>
```

Nahraď:

```js
1 – míček mezi nohy, 2 – otočka, 3 – naznačená střela (P2: Num 7, 8, 9)<br>P – pauza</div>
```

## 57. Nápověda: kličky na ovladači

Řádek 5246. Najdi:

```js
RT – přihrávka, bez míčku přepnutí hráče<br>
```

Nahraď:

```js
RT – přihrávka, bez míčku přepnutí hráče<br>X – míček mezi nohy, B – otočka, Y – naznačená střela<br>
```

## 58. Nápověda: kličky na dotyku

Řádek 5244. Najdi:

```js
buly: klepni ve chvíli
```

Nahraď:

```js
s pukem se vpravo ukážou tři tlačítka pro <b>kličky</b><br>buly: klepni ve chvíli
```

## 59. Trénink: gól se nepočítá do zápasu (funkce arcGoal)

Řádek 3547. Najdi:

```js
let scorer = (P.shotBy && P.shotBy.ti === ti && A.time - P.shotT < 3) ? P.shotBy : null;
```

Nahraď:

```js
if (A.train) { arcTrainGoal(ti); return; }
    let scorer = (P.shotBy && P.shotBy.ti === ti && A.time - P.shotT < 3) ? P.shotBy : null;
```

## 60. Trénink: brankář chytá stejně jako při nájezdech (zákroky brankářů), první část

Řádek 3428. Najdi:

```js
A.state === "so" ? SO_PMIN : 0.6
```

Nahraď:

```js
A.state === "so" || A.train ? SO_PMIN : 0.6
```

## 61. Trénink: brankář chytá stejně jako při nájezdech (zákroky brankářů), druhá část

Řádek 3428. Najdi:

```js
(A.state === "so" ? SO_PD : 0)
```

Nahraď:

```js
(A.state === "so" || A.train ? SO_PD : 0)
```

## 62. Trénink: místo dosimulování se ukončí (funkce arcSimRest)

Řádek 5299. Najdi:

```js
if (A.simmed) return; A.simmed = true;
```

Nahraď:

```js
if (A.train) { arcTrainExit(); return; } if (A.simmed) return; A.simmed = true;
```

## 63. Trénink: prázdná branka zůstane prázdná (odvolání brankáře)

Řádek 3261. Najdi:

```js
else if (!want && T.pulled) arcPull(T, false);
```

Nahraď:

```js
else if (!want && T.pulled && !A.train) arcPull(T, false);
```

## 64. Trénink: Enter, mezerník ani A v nabídce nespustí zápas (funkce arcStartGame)

Řádek 4895. Najdi:

```js
function arcStartGame() { const A = arc; 
```

Nahraď:

```js
function arcStartGame() { const A = arc; if (A && A.train) { if (A.state === "intro") arcTrainPick(); return; } 
```

## 65. Ovladač: RB + A = střela nahoru (funkce arcPad)

Řádek 5013. Najdi:

```js
if (!arcSkip()) arcAction(0, ti); } f.a = a;
```

Nahraď:

```js
if (!arcSkip()) (b(5) || b(4) ? arcHigh : arcAction)(0, ti); } f.a = a;
```

## 66. Trénink: popis položky v pauze (funkce arcDrawPause)

Řádek 4581. Najdi:

```js
sim: "DOSIMULOVAT ZBYTEK"
```

Nahraď:

```js
sim: A.quick ? "UKONČIT ZÁPAS" : A.train ? "UKONČIT TRÉNINK" : "DOSIMULOVAT ZBYTEK"
```

## 67. Trénink: tlačítko v levém menu hned pod zápasem

Řádek 2439. Najdi:

```js
<div id="side-play">${renderButton(currentOpponent)}</div>
```

Nahraď:

```js
<div id="side-play">${renderButton(currentOpponent)}</div>
                    <button class="nav-item alt" onclick="arcTrainOpen()"><span class="ic">🎯</span>Trénink</button>
```

## 68. Větší písmo: nápověda pod hřištěm

Řádek 4821. Najdi:

```js
c.font = "11px sans-serif"; c.textAlign = "right"; c.fillText(A.touchOn
```

Nahraď:

```js
c.font = "600 16px sans-serif"; c.textAlign = "right"; c.fillText(A.touchOn
```

## 69. Větší písmo: statistiky, názvy řádků

Řádek 4503. Najdi:

```js
c.font = "500 12px " + FO; c.fillText(r[0], W / 2, y + 8);
```

Nahraď:

```js
c.font = "500 16px " + FO; c.fillText(r[0], W / 2, y + 9);
```

## 70. Větší písmo: statistiky, góly po třetinách

Řádek 4508. Najdi:

```js
c.font = "500 12px " + FO; c.fillText("GÓLY PO TŘETINÁCH", W / 2, ty);
```

Nahraď:

```js
c.font = "500 15px " + FO; c.fillText("GÓLY PO TŘETINÁCH", W / 2, ty);
```

## 71. Větší písmo: statistiky, popisky třetin

Řádek 4512. Najdi:

```js
c.fillStyle = "#64748b"; c.font = "500 10px " + FO; [1, 2, 3]
```

Nahraď:

```js
c.fillStyle = "#94a3b8"; c.font = "500 13px " + FO; [1, 2, 3]
```

## 72. Větší písmo: statistiky, mapa střel

Řádek 4515. Najdi:

```js
c.font = "500 12px " + FO; c.fillText("MAPA STŘEL"
```

Nahraď:

```js
c.font = "500 15px " + FO; c.fillText("MAPA STŘEL"
```

## 73. Větší písmo: statistiky, směr útoku

Řádek 4525. Najdi:

```js
c.font = "600 11px " + FO; c.fillText("● " + a0
```

Nahraď:

```js
c.font = "600 14px " + FO; c.fillText("● " + a0
```

## 74. Větší písmo: třetina v ukazateli skóre

Řádek 4813. Najdi:

```js
c.font = "500 10px " + FO; c.fillText(arcPerTxt(A), W / 2, 20);
```

Nahraď:

```js
c.font = "600 13px " + FO; c.fillText(arcPerTxt(A), W / 2, 21);
```

## 75. Větší písmo: přeskočení záznamu

Řádek 4836. Najdi:

```js
c.font = "500 11px sans-serif"; c.fillStyle = "rgba(255,255,255,.75)"; c.textAlign = "center"; c.fillText("A = přeskočit"
```

Nahraď:

```js
c.font = "600 16px sans-serif"; c.fillStyle = "rgba(255,255,255,.75)"; c.textAlign = "center"; c.fillText("A = přeskočit"
```

## 76. Větší písmo: pokračování po hvězdách zápasu

Řádek 4634. Najdi:

```js
c.font = "500 12px sans-serif"; c.textAlign = "center"; c.fillText("A = pokračovat"
```

Nahraď:

```js
c.font = "600 16px sans-serif"; c.textAlign = "center"; c.fillText("A = pokračovat"
```

## 77. Větší písmo: podtitulek hlášek

Řádek 4868. Najdi:

```js
if (b.sub) { c.font = "13px sans-serif";
```

Nahraď:

```js
if (b.sub) { c.font = "600 16px sans-serif";
```

## 78. Číslo hráče: vlastní číslo má přednost (funkce arcNum)

Řádek 3965. Najdi:

```js
function arcNum(p) { let h = 0;
```

Nahraď:

```js
function arcNum(p) { if (p && p.nr) return p.nr; let h = 0;
```

## 79. Číslo hráče: políčko v kartě hráče (funkce playerHeaderHtml)

Řádek 8360. Najdi:

```js
color:#93c5fd; margin-top:4px;">${f.tn}</div>
```

Nahraď:

```js
color:#93c5fd; margin-top:4px;">${f.tn}</div>${window.nrBoxHtml ? nrBoxHtml(n, p) : ""}
```

## 80. Rivalita: v derby soupeř víc naráží (pohyb hráčů řízených počítačem)

Řádek 3187. Najdi:

```js
* sRl.hit * pBk.hit) arcHit(s);
```

Nahraď:

```js
* sRl.hit * pBk.hit * (A.derby ? 1.5 : 1)) arcHit(s);
```

## 81. Rivalita: na derby přijde víc diváků (funkce clubAtt)

Řádek 9549. Najdi:

```js
if ((db.teams[a].titles || 0) >= 3) fill += 0.05;
```

Nahraď:

```js
if ((db.teams[a].titles || 0) >= 3) fill += 0.05; if (window.rivFill) fill += rivFill(h, a);
```

## 82. Rivalita: plamínek v kalendáři

Řádek 8780. Najdi:

```js
<td>${lg(fx.opp)} <small
```

Nahraď:

```js
<td>${lg(fx.opp)} ${window.rivMark ? rivMark(fx.opp) : ""} <small
```

## 83. Rivalita: plamínek v nadcházejících zápasech

Řádek 6608. Najdi:

```js
<b>${db.teams[fx.opp].abbr || fx.opp}</b><small>
```

Nahraď:

```js
<b>${db.teams[fx.opp].abbr || fx.opp}${window.rivMark && rivMark(fx.opp) ? " 🔥" : ""}</b><small>
```

## 84. TV vstupy: položka v nabídce pauzy

Řádek 4547. Najdi:

```js
"snd", "sim", "help"];
```

Nahraď:

```js
"tv", "snd", "sim", "help"];
```

## 85. TV vstupy: barva položky v pauze (funkce arcDrawPause)

Řádek 4581. Najdi:

```js
snd: "#0f766e",
```

Nahraď:

```js
tv: "#be123c", snd: "#0f766e",
```

## 86. TV vstupy: název položky v pauze (funkce arcDrawPause)

Řádek 4581. Najdi:

```js
snd: "ZVUK",
```

Nahraď:

```js
tv: "TV VSTUPY", snd: "ZVUK",
```

## 87. TV vstupy: stav zapnuto / vypnuto v pauze (funkce arcDrawPause)

Řádek 4592. Najdi:

```js
else if (id === "snd") { const vv
```

Nahraď:

```js
else if (id === "tv") { c.fillStyle = "#fff"; c.fillText(db.tvOff ? "VYP" : "ZAP", x + w - 20, y + rh / 2 + 6); }
        else if (id === "snd") { const vv
```

## 88. TV vstupy: přepnutí šipkami (funkce arcMenuAdj)

Řádek 4553. Najdi:

```js
else if (id === "snd") { db.arcVol
```

Nahraď:

```js
else if (id === "tv") { if (window.arcTvToggle) arcTvToggle(); }
    else if (id === "snd") { db.arcVol
```

## 89. TV vstupy: přepnutí potvrzením (funkce arcMenuAct)

Řádek 4559. Najdi:

```js
else if (id === "snd") { db.arcSnd
```

Nahraď:

```js
else if (id === "tv") { if (window.arcTvToggle) arcTvToggle(); }
    else if (id === "snd") { db.arcSnd
```

## 90. Delší paměť pro opakované záběry, 10 sekund (funkce arcRecordTick)

Řádek 3925. Najdi:

```js
if (A.rec.length > 210) A.rec.shift();
```

Nahraď:

```js
if (A.rec.length > 300) A.rec.shift();
```

## 91. Skutečná velikost hřiště 56 x 28 m: rozměry (konstanta ARC)

Řádek 2788. Najdi:

```js
W: 960, H: 520, X0: 30, X1: 930, Y0: 30, Y1: 470, GL: 104, GR: 856,
```

Nahraď:

```js
/* 1 jednotka = 4 cm: 56 x 28 m */ W: 1460, H: 760, X0: 30, X1: 1430, Y0: 30, Y1: 730, GL: 130, GR: 1330,
```

## 92. Skutečná velikost hřiště: body pro buly 7 m od středu (nájezd, konec trestného střílení)

Řádek 3508. Najdi:

```js
A.fz = { x: O.gx + O.dir * 150, y: ARC.CY + (Math.random() < 0.5 ? -1 : 1) * 100 };
```

Nahraď:

```js
A.fz = { x: O.gx + O.dir * 150, y: ARC.CY + (Math.random() < 0.5 ? -1 : 1) * 175 };
```

## 93. Skutečná velikost hřiště: body pro buly (vyloučení)

Řádek 3592. Najdi:

```js
A.fz = { x: T.gx + T.dir * 150, y: ARC.CY + (P.y < ARC.CY ? -1 : 1) * 100 };
```

Nahraď:

```js
A.fz = { x: T.gx + T.dir * 150, y: ARC.CY + (P.y < ARC.CY ? -1 : 1) * 175 };
```

## 94. Skutečná velikost hřiště: body pro buly (brankář drží míček)

Řádek 3606. Najdi:

```js
A.fz = { x: T.gx + T.dir * 150, y: ARC.CY + (g.y < ARC.CY ? -1 : 1) * 100 };
```

Nahraď:

```js
A.fz = { x: T.gx + T.dir * 150, y: ARC.CY + (g.y < ARC.CY ? -1 : 1) * 175 };
```

## 95. Skutečná velikost hřiště: rozestavení při rozehrávce brankáře

Řádek 3170. Najdi:

```js
fx = s.role === "D" ? 120 : 330;
```

Nahraď:

```js
fx = s.role === "D" ? 170 : 500;
```

## 96. Skutečná velikost hřiště: rozestavení při rozehrávce brankáře do stran

Řádek 3171. Najdi:

```js
ARC.CY + side * (s.role === "D" ? 125 : 165)
```

Nahraď:

```js
ARC.CY + side * (s.role === "D" ? 190 : 250)
```

## 97. 2D: celé hřiště se vejde na plátno (měřítko)

Řádek 3963. Najdi:

```js
function arcScr(x, y) { return { x: y, y: ARC_TY - x }; }
```

Nahraď:

```js
const ARC_Q = 440 / (ARC.Y1 - ARC.Y0), ARC_OX = 30 - ARC.Y0 * ARC_Q, ARC_OY = ARC_TY - 40 + ARC.X0 * ARC_Q;      // ve 2D je hřiště zmenšené, aby se celé vešlo
function arcScr(x, y) { return { x: ARC_OX + y * ARC_Q, y: ARC_OY - x * ARC_Q }; }
```

## 98. 2D: kamera opakování gólu

Řádek 3930. Najdi:

```js
A.rcam = { x: f0.p[1], y: ARC_TY - f0.p[0] };
```

Nahraď:

```js
A.rcam = arcScr(f0.p[0], f0.p[1]);
```

## 99. 2D: převod dotyku na hřiště

Řádek 5125. Najdi:

```js
return { x: ARC_TY - (p.y - c.oy) / c.z, y: (p.x - c.ox) / c.z };
```

Nahraď:

```js
return { x: (ARC_OY - (p.y - c.oy) / c.z) / ARC_Q, y: ((p.x - c.ox) / c.z - ARC_OX) / ARC_Q };
```

## 100. 2D: převod hřiště na plátno

Řádek 4657. Najdi:

```js
c.transform(0, -1, 1, 0, 0, ARC_TY); } else c.setTransform(0, -1, 1, 0, shk[0], ARC_TY + shk[1]);
```

Nahraď:

```js
c.transform(0, -ARC_Q, ARC_Q, 0, ARC_OX, ARC_OY); } else c.setTransform(0, -ARC_Q, ARC_Q, 0, ARC_OX + shk[0], ARC_OY + shk[1]);
```

## 101. 2D: převod hřiště na plátno (statická vrstva)

Řádek 4280. Najdi:

```js
c.setTransform(0, -1, 1, 0, 0, ARC_TY);
```

Nahraď:

```js
c.setTransform(0, -ARC_Q, ARC_Q, 0, ARC_OX, ARC_OY);
```

## 102. 2D: ztmavení plochy

Řádek 4651. Najdi:

```js
c.save(); arcPath(c, ARC.Y0, ARC_TY - ARC.X1, ARC.Y1 - ARC.Y0, ARC.X1 - ARC.X0, 56); c.fillStyle
```

Nahraď:

```js
const rq = [30, ARC_OY - ARC.X1 * ARC_Q, 440, (ARC.X1 - ARC.X0) * ARC_Q]; c.save(); arcPath(c, ...rq, 45); c.fillStyle
```

## 103. 2D: pohyblivý odlesk

Řádek 4653. Najdi:

```js
c.save(); arcPath(c, ARC.Y0, ARC_TY - ARC.X1, ARC.Y1 - ARC.Y0, ARC.X1 - ARC.X0, 56); c.clip();
```

Nahraď:

```js
c.save(); arcPath(c, ...rq, 45); c.clip();
```

## 104. 2D: pohyblivý odlesk, plocha

Řádek 4654. Najdi:

```js
c.fillRect(ARC.Y0, ARC_TY - ARC.X1, ARC.Y1 - ARC.Y0, ARC.X1 - ARC.X0); }
```

Nahraď:

```js
c.fillRect(...rq); }
```

## 105. 2D: kamera blíž, hráči jsou v poměru k hřišti menší

Řádek 3902. Najdi:

```js
let z = 1, fx, fy;
```

Nahraď:

```js
let z = 1.4, fx, fy;
```

## 106. 2D: přiblížení u branky

Řádek 3905. Najdi:

```js
z = 1 + 0.09 * Math.max(0
```

Nahraď:

```js
z += 0.09 * Math.max(0
```

## 107. 2D: diváci kolem hřiště

Řádek 4285. Najdi:

```js
y = side ? rnd() * (ARC.Y0 - 16) : ARC.Y1 + 16 + rnd() * (ARC_CW - ARC.Y1 - 16)
```

Nahraď:

```js
y = side ? rnd() * (ARC.Y0 - 16) : ARC.Y1 + 16 + rnd() * 34
```

## 108. 2D: blesky fotoaparátů

Řádek 4071. Najdi:

```js
ARC.Y1 + 18 + Math.random() * (ARC_CW - ARC.Y1 - 18)
```

Nahraď:

```js
ARC.Y1 + 18 + Math.random() * 30
```

## 109. 2D: řada fanoušků

Řádek 3858. Najdi:

```js
for (let i = 0; i < 38; i++) {
```

Nahraď:

```js
for (let i = 0; i < 59; i++) {
```

## 110. 2D: vlaječky fotoaparátů

Řádek 3890. Najdi:

```js
((q * 173 + id * 97) % 840)
```

Nahraď:

```js
((q * 173 + id * 97) % 1340)
```

## 111. 2D: reklamy na mantinelu, obsah

Řádek 3715. Najdi:

```js
const ax = ARC.X0 + 110 + i * 115, ph = T
```

Nahraď:

```js
const ax = ARC.X0 + 160 + i * 215, ph = T
```

## 112. 2D: reklamy na mantinelu, panely

Řádek 4312. Najdi:

```js
const ax = ARC.X0 + 110 + i * 115; c.fillStyle = "#03050a"
```

Nahraď:

```js
const ax = ARC.X0 + 160 + i * 215; c.fillStyle = "#03050a"
```

## 113. 2D: klubové proužky na mantinelu

Řádek 4309. Najdi:

```js
const gx = ARC.X0 + 110 + i * 115 + 57.5;
```

Nahraď:

```js
const gx = ARC.X0 + 160 + i * 215 + 107.5;
```

## 114. 2D: nápis klubu na mantinelu

Řádek 4308. Najdi:

```js
c.translate(ARC.X0 + 811, yy);
```

Nahraď:

```js
c.translate(ARC.X0 + 1330, yy);
```

## 115. 2D: barva podlahy

Řádek 4315. Najdi:

```js
c.createRadialGradient(ARC.CX, ARC.CY, 40, ARC.CX, ARC.CY, 520)
```

Nahraď:

```js
c.createRadialGradient(ARC.CX, ARC.CY, 60, ARC.CX, ARC.CY, 810)
```

## 116. 2D: ztmavení rohů

Řádek 4344. Najdi:

```js
c.createRadialGradient(ARC.CX, ARC.CY, 220, ARC.CX, ARC.CY, 560)
```

Nahraď:

```js
c.createRadialGradient(ARC.CX, ARC.CY, 340, ARC.CX, ARC.CY, 870)
```

## 117. 2D: středový kruh 4,5 m

Řádek 4330. Najdi:

```js
c.arc(ARC.CX, ARC.CY, 44, 0, 7)
```

Nahraď:

```js
c.arc(ARC.CX, ARC.CY, 112, 0, 7)
```

## 118. 2D: modré čáry

Řádek 4332. Najdi:

```js
c.strokeStyle = "#1e3a8a"; c.lineWidth = 6; [ARC.CX - 150, ARC.CX + 150]
```

Nahraď:

```js
c.strokeStyle = "#1e3a8a"; c.lineWidth = 6; [ARC.CX - 178, ARC.CX + 178]
```

## 119. 2D: kruhy pro buly, místa

Řádek 4334. Najdi:

```js
[[ARC.GL + 150, ARC.CY - 100], [ARC.GL + 150, ARC.CY + 100], [ARC.GR - 150, ARC.CY - 100], [ARC.GR - 150, ARC.CY + 100]].forEach(p => {
```

Nahraď:

```js
[[ARC.GL + 150, ARC.CY - 175], [ARC.GL + 150, ARC.CY + 175], [ARC.GR - 150, ARC.CY - 175], [ARC.GR - 150, ARC.CY + 175]].forEach(p => {
```

## 120. 2D: kruhy pro buly 4,5 m

Řádek 4335. Najdi:

```js
c.arc(p[0], p[1], 34, 0, 7)
```

Nahraď:

```js
c.arc(p[0], p[1], 112, 0, 7)
```

## 121. 2D: kruhy pro buly, značky

Řádek 4336. Najdi:

```js
c.moveTo(p[0] + q[0] * 34, p[1] + q[1] * 7); c.lineTo(p[0] + q[0] * 34, p[1] + q[1] * 15); c.moveTo(p[0] + q[0] * 4, p[1] + q[1] * 34); c.lineTo(p[0] + q[0] * 12, p[1] + q[1] * 34);
```

Nahraď:

```js
c.moveTo(p[0] + q[0] * 9, p[1] + q[1] * 7); c.lineTo(p[0] + q[0] * 24, p[1] + q[1] * 7); c.moveTo(p[0] + q[0] * 9, p[1] + q[1] * 7); c.lineTo(p[0] + q[0] * 9, p[1] + q[1] * 18);
```

## 122. 2D: světla nad hřištěm

Řádek 4660. Najdi:

```js
[130, 290, 480, 670, 830].forEach((lx, i)
```

Nahraď:

```js
[190, 460, 730, 1000, 1270].forEach((lx, i)
```

## 123. Statistiky zápasu: mapka střel, poměr stran

Řádek 4514. Najdi:

```js
mh = Math.round(mw * 0.488)
```

Nahraď:

```js
mh = Math.round(mw * 0.5)
```

## 124. Statistiky zápasu: mapka střel, modré čáry

Řádek 4518. Najdi:

```js
c.lineWidth = 3; [ARC.CX - 150, ARC.CX + 150]
```

Nahraď:

```js
c.lineWidth = 3; [ARC.CX - 178, ARC.CX + 178]
```

## 125. Statistiky zápasu: mapka střel, body pro buly

Řádek 4520. Najdi:

```js
[[ARC.GL + 150, ARC.CY - 100], [ARC.GL + 150, ARC.CY + 100], [ARC.GR - 150, ARC.CY - 100], [ARC.GR - 150, ARC.CY + 100]].forEach(q => {
```

Nahraď:

```js
[[ARC.GL + 150, ARC.CY - 175], [ARC.GL + 150, ARC.CY + 175], [ARC.GR - 150, ARC.CY - 175], [ARC.GR - 150, ARC.CY + 175]].forEach(q => {
```

## 126. Fyzika míčku: rychlejší start a výraznější zpomalování (ARC_K = kolik rychlosti zbude za sekundu)

Řádek 3052. Najdi:

```js
function arcPassTo(s, m, T, pw) {
```

Nahraď:

```js
const ARC_K = 0.42;
function arcPassTo(s, m, T, pw) {
```

## 127. Přihrávka: výpočet podle nové fyziky

Řádek 3054. Najdi:

```js
const A = arc, P = A.puck, K = 0.58, L = -Math.log(K);
```

Nahraď:

```js
const A = arc, P = A.puck, K = ARC_K, L = -Math.log(K);
```

## 128. Přihrávka: držení tlačítka = výrazně prudší

Řádek 3060. Najdi:

```js
t = Math.max(0.2, Math.min(0.8, 0.2 + D / 950) / (1 + 0.35 * pw));
```

Nahraď:

```js
t = Math.max(0.16, Math.min(0.85, 0.2 + D / 1000) / (1 + 0.9 * pw));
```

## 129. Přihrávka: rozsah rychlosti

Řádek 3062. Najdi:

```js
Math.max(235 + 90 * pw, Math.min(900, 
```

Nahraď:

```js
Math.max(260 + 160 * pw, Math.min(1400, 
```

## 130. Přihrávka: čas odehrání

Řádek 3064. Najdi:

```js
P.passTo = m; P.goalIn = false;
```

Nahraď:

```js
P.passTo = m; P.passT = A.time; P.goalIn = false;
```

## 131. Přihrávka: jde vždy na spoluhráče, který je nejblíž směru páky (funkce arcPickDir)

Řádek 3077. Najdi:

```js
if (cs < 0.76) return;
```

Nahraď:

```js
const an = Math.acos(Math.max(-1, Math.min(1, cs)));
```

## 132. Přihrávka: rozhoduje hlavně směr páky

Řádek 3079. Najdi:

```js
const sc = cs * 4 + Math.min(open, 60) / 80 - d / 2600;
```

Nahraď:

```js
const sc = -an * 4 + Math.min(open, 60) / 240 - d / 5000;
```

## 133. Příjem přihrávky: výpočet podle nové fyziky (funkce arcAI)

Řádek 3153. Najdi:

```js
const K = 0.58, L = -Math.log(K), vm
```

Nahraď:

```js
const K = ARC_K, L = -Math.log(K), vm
```

## 134. Příjem přihrávky: doběhne si i hráč, kterého ovládáš

Řádek 3148. Najdi:

```js
if (!P.owner && P.passTo === s && !arcIsHum(s)) {
```

Nahraď:

```js
if (!P.owner && P.passTo === s) {
```

## 135. Příjem přihrávky: ovládaný hráč (funkce arcMoveSkater)

Řádek 3203. Najdi:

```js
const iv = arcInputVec(s.ti); wx = iv.x; wy = iv.y;
```

Nahraď:

```js
const iv = window.arcXRecv && arcXRecv(s, T, dt) || arcInputVec(s.ti); wx = iv.x; wy = iv.y;
```

## 136. Příjem přihrávky: čelem k míčku

Řádek 3223. Najdi:

```js
if (human && (wx || wy)) { s.fx = wx; s.fy = wy; }
```

Nahraď:

```js
if (window.arcXFace && arcXFace(s)) { } else if (human && (wx || wy)) { s.fx = wx; s.fy = wy; }
```

## 137. Příjem přihrávky: dosah příjemce

Řádek 3350. Najdi:

```js
lim = rcv ? 22 : 15;
```

Nahraď:

```js
lim = rcv ? 30 : 15;
```

## 138. Příjem přihrávky: zpracuje i prudkou

Řádek 3351. Najdi:

```js
if (sp >= (rcv ? 720 : 460)) return;
```

Nahraď:

```js
if (sp >= (rcv ? 1500 : 460)) return;
```

## 139. Příjem přihrávky: míček neproletí skrz

Řádek 3352. Najdi:

```js
const d = Math.hypot(s.x - P.x, s.y - P.y); if (d < lim && d < bd)
```

Nahraď:

```js
const d = rcv && P.px !== undefined ? arcSegDist(s.x, s.y, P.px, P.py, P.x, P.y) : Math.hypot(s.x - P.x, s.y - P.y); if (d < lim && d < bd)
```

## 140. Zpracování míčku: odkud přiletěl (funkce arcGive)

Řádek 3334. Najdi:

```js
const byMe = P.byMe; P.byMe = false;
```

Nahraď:

```js
const byMe = P.byMe; P.byMe = false; P.rx = P.x; P.ry = P.y; P.rt = A.time;
```

## 141. Zpracování míčku: plynulé stažení na čepel (funkce arcPuckStep)

Řádek 3316. Najdi:

```js
P.vx = P.vy = 0; return;
```

Nahraď:

```js
if (window.arcXCarry) arcXCarry(); P.vx = P.vy = 0; return;
```

## 142. Fyzika míčku: zpomalování a navedení přihrávky

Řádek 3319. Najdi:

```js
const f = Math.pow(0.58, dt); P.vx *= f; P.vy *= f;
```

Nahraď:

```js
const f = Math.pow(ARC_K, dt); P.vx *= f; P.vy *= f; if (window.arcXBall) arcXBall(dt);
```

## 143. Fyzika míčku: střela letí zpočátku rychleji

Řádek 3034. Najdi:

```js
Math.min(1120, (470 + power * 340)
```

Nahraď:

```js
Math.min(1280, (535 + power * 388)
```

## 144. Sprint: rychlost

Řádek 3219. Najdi:

```js
const vmax = (s.fool > 0 ? 0.35 : 1) * 165
```

Nahraď:

```js
const vmax = (window.arcXSpr ? arcXSpr(s, human, wx, wy, dt) : 1) * (s.fool > 0 ? 0.35 : 1) * 165
```

## 145. Sprint: horší zatáčení

Řádek 3220. Najdi:

```js
md = 760 * dt;
```

Nahraď:

```js
md = 760 * (1 - 0.3 * (s.spr || 0)) * dt;
```

## 146. Sprint: míček dál před hráčem

Řádek 3315. Najdi:

```js
fw = 13 - Math.abs(dk) * 3,
```

Nahraď:

```js
fw = 13 - Math.abs(dk) * 3 + 14 * (o.spr || 0),
```

## 147. Sprint: míček v jedné ruce jde snáz odebrat

Řádek 3381. Najdi:

```js
Math.random() < dt * 1.7 * 
```

Nahraď:

```js
Math.random() < dt * 1.7 * (1 + 0.5 * (o.spr || 0)) * 
```

## 148. Sprint: klávesa

Řádek 5020. Najdi:

```js
const code = e.code, two = !!A.human2;
```

Nahraď:

```js
const code = e.code, two = !!A.human2; if (window.arcXSprKey && arcXSprKey(code, down, e)) return;
```

## 149. Sprint: stisknutá pravá páka nestřílí ani nekličkuje

Řádek 5003. Najdi:

```js
const rx = gp.axes[2] || 0, ry = gp.axes[3] || 0;
```

Nahraď:

```js
const r3 = gp.buttons[11] && gp.buttons[11].pressed ? 0 : 1, rx = (gp.axes[2] || 0) * r3, ry = (gp.axes[3] || 0) * r3; if (window.arcXSprPad) arcXSprPad(gp, ti, f);
```

## 150. Sprint na dotyku: druhý prst

Řádek 5073. Najdi:

```js
const t = A.tch; if (t.id !== null) return;
```

Nahraď:

```js
const t = A.tch; if (t.id !== null) { if (window.arcSprint) { arcSprint(0, true); A.spid = e.pointerId; } return; }
```

## 151. Sprint na dotyku: puštění druhého prstu

Řádek 5091. Najdi:

```js
const A = arc, t = A && A.tch; if (!t || e.pointerId !== t.id) return;
```

Nahraď:

```js
const A = arc, t = A && A.tch; if (A && A.spid === e.pointerId) { A.spid = null; arcSprint(0, false); return; } if (!t || e.pointerId !== t.id) return;
```

## 152. Sprint: nápověda v pauze

Řádek 4548. Najdi:

```js
"RT / F – přihrávka, přepnutí hráče"
```

Nahraď:

```js
"RT / F – přihrávka (držet = prudší), přepnutí hráče", "Stisk páky / E – sprint"
```

## 153. Sprint: nápověda ovladače

Řádek 5246. Najdi:

```js
RT – přihrávka, bez míčku přepnutí hráče<br>
```

Nahraď:

```js
RT – přihrávka (držet = prudší), bez míčku přepnutí hráče<br>stisk pravé páky – sprint s hokejkou v jedné ruce<br>
```

## 154. Sprint: nápověda klávesnice

Řádek 5247. Najdi:

```js
F nebo Shift – přihrávka / přepnutí hráče<br>
```

Nahraď:

```js
F nebo Shift – přihrávka (držet = prudší) / přepnutí hráče<br>E – sprint s hokejkou v jedné ruce (P2: Num 5 nebo pravý Ctrl)<br>
```

## 155. Přihrávka počítače: pod tlakem a na dálku prudší (funkce arcPassBest)

Řádek 3125. Najdi:

```js
if (best) { arcPassTo(s, best, T); return true; }
```

Nahraď:

```js
if (best) { arcPassTo(s, best, T, window.arcXPassPw ? arcXPassPw(s, best) : 0); return true; }
```

## 156. Hlavní menu: načtení menu.css a menu.js

Řádek 115. Najdi:

```js
<script src="https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js"></script>
```

Nahraď:

```js
<script src="https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js"></script>
<link rel="stylesheet" href="menu.css"><script src="menu.js"></script>
```

## 157. Nájezdy: volitelný počet sérií, předčasné rozhodnutí (funkce arcSoStep)

Řádek 3780. Najdi:

```js
if (n0 <= 3 && n1 <= 3) { if (g0 > g1 + (3 - n1)) w = 0; else if (g1 > g0 + (3 - n0)) w = 1; }
```

Nahraď:

```js
const RN = S.rn || 3; if (n0 <= RN && n1 <= RN) { if (g0 > g1 + (RN - n1)) w = 0; else if (g1 > g0 + (RN - n0)) w = 1; }
```

## 158. Nájezdy: volitelný počet sérií, konec (funkce arcSoStep)

Řádek 3781. Najdi:

```js
if (w < 0 && n0 === n1 && n0 >= 3 && g0 !== g1)
```

Nahraď:

```js
if (w < 0 && n0 === n1 && n0 >= RN && g0 !== g1)
```

## 159. Nájezdy: volitelný počet sérií, tabulka (funkce arcDrawSoHud)

Řádek 3820. Najdi:

```js
const cols = Math.max(3, S.res[0].length
```

Nahraď:

```js
const cols = Math.max(S.rn || 3, S.res[0].length
```

## 160. Ball Ones ve 2D: každý hráč má vlastní dres (funkce arcDraw)

Řádek 4685. Najdi:

```js
all.push({ g: 0, o: s, k: A.colors[T.ti] })
```

Nahraď:

```js
all.push({ g: 0, o: s, k: A.colors[s.vt === undefined ? T.ti : s.vt] })
```

## 161. Ball Ones: stav v pauze (funkce arcDrawPause)

Řádek 4580. Najdi:

```js
c.fillText(db.teams[A.teams[0]].abbr + " " + A.score[0] + " : " + A.score[1] + " " + db.teams[A.teams[1]].abbr + "  ·  " + A.per + ". třetina"
```

Nahraď:

```js
c.fillText(A.train && A.train.ones ? onesSub() : db.teams[A.teams[0]].abbr + " " + A.score[0] + " : " + A.score[1] + " " + db.teams[A.teams[1]].abbr + "  ·  " + A.per + ". třetina"
```

## Hlavní stránka a módy

Celá hlavní stránka, nastavení, sezóna, organizace, Hrát teď, nájezdy a Ball Ones jsou na konci `arc3d.js` (část HLAVNÍ STRÁNKA A MÓDY). Rozehraná hra každého módu se při přepnutí odkládá do IndexedDB (klíče `slot_sezona`, `slot_org`, `slot_bap`). Rychlé zápasy do uložené hry nic nezapisují.

Vzhled hlavní stránky: `menu.js` (texty, pořadí a obrázky dlaždic jsou hned na začátku), `menu.css` a složka `img`.


## 162. Běh pozpátku: nápověda v pauze

V sezona_3d.html najdi:

```js
"Stisk páky / E – sprint", 
```

Nahraď:

```js
"Stisk páky / E – sprint", "LT / B (držet) – běh pozpátku", 
```

## 163. Běh pozpátku: nápověda ovladače

V sezona_3d.html najdi:

```js
stisk pravé páky – sprint s hokejkou v jedné ruce<br>
```

Nahraď:

```js
stisk pravé páky – sprint s hokejkou v jedné ruce<br>LT (držet) – běh pozpátku<br>
```

## 164. Běh pozpátku: nápověda klávesnice

V sezona_3d.html najdi:

```js
(P2: Num 5 nebo pravý Ctrl)<br>
```

Nahraď:

```js
(P2: Num 5 nebo pravý Ctrl)<br>B (držet) – běh pozpátku (P2: Num tečka)<br>
```

## 165. Peníze v trejdech: výpočet (funkce evaluateTrade)

V sezona_3d.html najdi:

```js
function evaluateTrade(myP, theirP) {
    const ratio = tradeValue(myP) / tradeValue(theirP);
```

Nahraď:

```js
// Peníze v trejdu: TRADE_KC korun = 1 bod hodnoty, pokryjí nejvýš TRADE_MAX z hodnoty požadovaného hráče
const TRADE_KC = 1000, TRADE_MAX = 0.5;
const tradeRound = n => Math.ceil(n / 5000 - 1e-6) * 5000;
function tradeCashMax(theirP) { return tradeRound(tradeValue(theirP) * TRADE_MAX * TRADE_KC); }
// přirážka klubu: rivalita, liga, hvězda týmu, potřeby sestavy (počítá ji tradeK ve vyjednavani.js)
function tradeKof(myP, theirP) { return window.tradeK ? tradeK(myP, theirP).k : 0.95; }
function tradeCashNeed(myP, theirP) { return Math.max(0, tradeRound((tradeValue(theirP) * tradeKof(myP, theirP) * 1.0001 - tradeValue(myP)) * TRADE_KC)); }
// soupeři mají na trejdy vlastní rozpočet, každou sezónu nový
function tradeBudget(t) {
    if (!db.tradeCash || db.tradeCash.y !== db.seasonYear) db.tradeCash = { y: db.seasonYear, d: {} };
    return Math.max(0, 100000 + hashStr(t + ":cash") % 200000 + ((db.teams[t] && db.teams[t].titles) || 0) * 15000 + (db.tradeCash.d[t] || 0));
}
function tradePay(from, to, cash) {
    if (!(cash > 0)) return;
    [[from, -cash], [to, cash]].forEach(([t, n]) => {
        if (t === db.userTeam) { const C = db.club; C.cash += n; if (n > 0) C.earned += n; else C.spent -= n; }
        else { tradeBudget(t); db.tradeCash.d[t] = (db.tradeCash.d[t] || 0) + n; }
    });
}
// kolik tým přihodí, když dává slabšího hráče (0 = nemá na to)
function tradeTopUp(t, better, worse) { const c = Math.round((tradeValue(better) * (0.94 + Math.random() * 0.1) - tradeValue(worse)) * TRADE_KC / 5000) * 5000; return c >= 5000 && c <= tradeBudget(t) ? c : 0; }
function tradeCashInput() { const el = document.getElementById("trade-cash"), C = db.club; return el && C ? Math.max(0, Math.min(Math.floor(C.cash), Math.round(Number(el.value) || 0))) : 0; }
function tradeCashSet(n) { const el = document.getElementById("trade-cash"); if (!el) return; el.value = Math.max(0, Math.min(Math.floor(db.club.cash), n)); updateTradeVerdict(); }
function tradeCashHint(myP, theirP) {
    const need = tradeCashNeed(myP, theirP), have = tradeCashInput(); if (have >= need) return "";
    if (need > tradeCashMax(theirP)) return `<div style="font-size:12px;color:#64748b;margin-top:4px;">Penězi jde pokrýt nejvýš polovina hodnoty hráče. Nabídni lepšího hráče.</div>`;
    if (need > db.club.cash) return `<div style="font-size:12px;color:#64748b;margin-top:4px;">Musel bys přihodit ${kc(need)}, v klubu máš ${kc(db.club.cash)}.</div>`;
    return `<button type="button" onclick="tradeCashSet(${need})" style="margin-top:8px;padding:8px 14px;border:0;border-radius:8px;background:#16a34a;color:#fff;font-weight:700;cursor:pointer;">Přihodit ${kc(need)}, aby to vyšlo</button>`;
}

function evaluateTrade(myP, theirP, cash) {
    const their = tradeValue(theirP), ratio = (tradeValue(myP) + Math.min((cash || 0) / TRADE_KC, their * TRADE_MAX)) / (their * tradeKof(myP, theirP)) * 0.85;      // 0.85 = přesně to, co klub chce
    if (cash > 0 && ratio >= 1.15) return { accept: true, ratio, color: "#f59e0b", text: "AI to přijme – ale přihazuješ víc, než je potřeba." };
```

## 166. Peníze v trejdech: verdikt (funkce updateTradeVerdict)

V sezona_3d.html najdi:

```js
const ev = evaluateTrade(myP, theirP);
    box.innerHTML = `<div style="font-size:12px; color:#64748b;">Tvůj hráč: <b>${Math.round(tradeValue(myP))}</b> &nbsp;
```

Nahraď:

```js
const cash = tradeCashInput(), ev = evaluateTrade(myP, theirP, cash);
    box.innerHTML = `<div style="font-size:12px; color:#64748b;">Tvůj hráč: <b>${Math.round(tradeValue(myP))}</b>${cash ? ` + peníze <b>${Math.round(Math.min(cash / TRADE_KC, tradeValue(theirP) * TRADE_MAX))}</b>` : ""} &nbsp;
```

## 167. Peníze v trejdech: tlačítko s potřebnou částkou

V sezona_3d.html najdi:

```js
<div style="color:${ev.color}; margin-top:4px;">${ev.text}</div>`;
```

Nahraď:

```js
<div style="color:${ev.color}; margin-top:4px;">${ev.text}</div>${ev.accept ? "" : tradeCashHint(myP, theirP)}`;
```

## 168. Peníze v trejdech: políčko (funkce showTradeMarket)

V sezona_3d.html najdi:

```js
            <div id="trade-verdict" style="
```

Nahraď:

```js
            <div style="margin-top:22px; text-align:center;">
                <label for="trade-cash" style="font-weight:bold; font-size:12px; color:#64748b; text-transform:uppercase;">Přihodit peníze (v klubu ${kc(db.club.cash)}):</label>
                <div style="display:flex; gap:8px; justify-content:center; align-items:center; flex-wrap:wrap; margin-top:6px;">
                    <input id="trade-cash" type="number" inputmode="numeric" min="0" step="5000" max="${Math.max(0, Math.floor(db.club.cash))}" value="0" class="trade-select-box" style="width:130px; text-align:right;" oninput="updateTradeVerdict()"> <b>Kč</b>
                    ${[10000, 50000].map(n => `<button type="button" class="btn" style="background:#475569; color:#fff; padding:8px 12px; width:auto; margin:0;" onclick="tradeCashSet(tradeCashInput() + ${n})">+${n.toLocaleString("cs-CZ")}</button>`).join("")}
                    <button type="button" class="btn" style="background:#475569; color:#fff; padding:8px 12px; width:auto; margin:0;" onclick="tradeCashSet(0)">Vynulovat</button>
                </div>
            </div>
            <div id="trade-verdict" style="
```

## 169. Peníze v trejdech: odeslání (funkce submitUserTrade)

V sezona_3d.html najdi:

```js
    const ev = evaluateTrade(myP, theirP);
    if (ev.accept) {
```

Nahraď:

```js
    const cash = tradeCashInput(), ev = evaluateTrade(myP, theirP, cash);
    if (ev.accept) {
```

## 170. Peníze v trejdech: zaplacení

V sezona_3d.html najdi:

```js
afterTrade(db.userTeam, partnerTeam, myP, theirP);
```

Nahraď:

```js
afterTrade(db.userTeam, partnerTeam, myP, theirP); tradePay(db.userTeam, partnerTeam, cash);
```

## 171. Peníze v trejdech: zápis do historie

V sezona_3d.html najdi:

```js
<b>${myPlayerName}</b> (${Math.round(myP.ovr)}) do ${partnerTeam}
```

Nahraď:

```js
<b>${myPlayerName}</b> (${Math.round(myP.ovr)})${cash ? " a " + kc(cash) : ""} do ${partnerTeam}
```

## 172. Peníze v trejdech: zpráva po výměně

V sezona_3d.html najdi:

```js
msgEl.innerText = `Výměna schválena! ${theirPlayerName} se připojuje k tvému týmu.`;
```

Nahraď:

```js
showTradeMarket(); document.getElementById("trade-partner-select").value = partnerTeam; msgEl = document.getElementById("trade-result-msg"); msgEl.style.color = "#22c55e";
        msgEl.innerText = `Výměna schválena! ${theirPlayerName} se připojuje k tvému týmu.${cash ? " Zaplaceno " + kc(cash) + "." : ""}`;
```

## 173. Peníze v trejdech: odmítnutí

V sezona_3d.html najdi:

```js
tvůj hráč jen ${Math.round(tradeValue(myP))}. Potřebuješ nabídnout víc.`;
```

Nahraď:

```js
tvůj hráč jen ${Math.round(tradeValue(myP))}${cash ? " a peníze nestačí" : ""}. Potřebuješ nabídnout víc.`;
```

## 174. Peníze v trejdech: text nad výběrem

V sezona_3d.html najdi:

```js
Pod výběrem vidíš, jak by AI rozhodlo.
```

Nahraď:

```js
Když tvůj hráč nestačí, můžeš přihodit peníze z klubu (1 000 Kč = 1 bod hodnoty). Pod výběrem vidíš, jak by AI rozhodlo.
```

## 175. Peníze v trejdech: výměny mezi soupeři (funkce handleAITrades)

V sezona_3d.html najdi:

```js
let player2 = findFairCounterpart(player1, t2, 0.9, 1.1);
    if (!player2) return;
```

Nahraď:

```js
let cash = 0, wantCash = Math.random() < 0.4, player2 = wantCash ? findFairCounterpart(player1, t2, 0.6, 0.9) : null;
    if (player2) cash = tradeTopUp(t2, player1, player2);
    if (!cash) player2 = findFairCounterpart(player1, t2, 0.9, 1.1);
    if (!player2) return;
```

## 176. Peníze v trejdech: platba mezi soupeři

V sezona_3d.html najdi:

```js
afterTrade(t1, t2, player1, player2);
```

Nahraď:

```js
afterTrade(t1, t2, player1, player2); tradePay(t2, t1, cash);
```

## 177. Peníze v trejdech: zápis výměny soupeřů

V sezona_3d.html najdi:

```js
za <b>${player2.n}</b> (${Math.round(player2.ovr)})`);
```

Nahraď:

```js
za <b>${player2.n}</b> (${Math.round(player2.ovr)})${cash ? " a " + kc(cash) : ""}`);
```

## 178. Peníze v trejdech: nabídka od soupeře (funkce triggerIncomingUserTradeOffer)

V sezona_3d.html najdi:

```js
let cand = findFairCounterpart(userPlayer, shuffledTeams[k], 0.88, 1.0);
        if (cand) {
```

Nahraď:

```js
let cand = findFairCounterpart(userPlayer, shuffledTeams[k], wantCash ? 0.55 : 0.88, wantCash ? 0.9 : 1.0);
        if (cand && wantCash && !(offerCash = tradeTopUp(shuffledTeams[k], userPlayer, cand))) cand = null;
        if (cand) {
```

## 179. Peníze v trejdech: nabídka od soupeře, proměnné

V sezona_3d.html najdi:

```js
let offeringTeamName = null, aiPlayer = null;
```

Nahraď:

```js
let offeringTeamName = null, aiPlayer = null, offerCash = 0, wantCash = Math.random() < 0.45;
```

## 180. Peníze v trejdech: nabídka od soupeře, částka

V sezona_3d.html najdi:

```js
<small style="color:#64748b;">hodnota ${Math.round(tradeValue(aiPlayer))}</small>
```

Nahraď:

```js
<small style="color:#64748b;">hodnota ${Math.round(tradeValue(aiPlayer))}</small>
                        ${offerCash ? `<b style="color:#22c55e; margin-top:6px;">+ ${kc(offerCash)}</b>` : ""}
```

## 181. Peníze v trejdech: přijetí nabídky, tlačítko

V sezona_3d.html najdi:

```js
'${aiPlayer.n}')">Přijmout
```

Nahraď:

```js
'${aiPlayer.n}', ${offerCash})">Přijmout
```

## 182. Peníze v trejdech: přijetí nabídky (funkce acceptIncomingTrade)

V sezona_3d.html najdi:

```js
function acceptIncomingTrade(aiTeam, userPlayerName, aiPlayerName) {
```

Nahraď:

```js
function acceptIncomingTrade(aiTeam, userPlayerName, aiPlayerName, cash) {
```

## 183. Peníze v trejdech: přijetí nabídky, platba

V sezona_3d.html najdi:

```js
afterTrade(db.userTeam, aiTeam, uPlayer, aPlayer);
```

Nahraď:

```js
afterTrade(db.userTeam, aiTeam, uPlayer, aPlayer); tradePay(aiTeam, db.userTeam, cash);
```

## 184. Peníze v trejdech: přijetí nabídky, historie

V sezona_3d.html najdi:

```js
do ${aiTeam} za <b>${aiPlayerName}</b>`);
```

Nahraď:

```js
do ${aiTeam} za <b>${aiPlayerName}</b>${cash ? " a " + kc(cash) : ""}`);
```

## 185. Trejdy: tým se vybírá šipkami, seznam je schovaný (funkce showTradeMarket)

V sezona_3d.html najdi:

```js
                    <div id="trade-partner-logo-container" style="height: 70px; display: flex; align-items: center; justify-content: center;">
                        <span style="font-size: 40px; color: #cbd5e1;">?</span>
                    </div>
                    <br>
                    <select id="trade-partner-select" class="trade-select-box" style="font-weight: bold; width: 100%; max-width: 280px; margin-bottom: 15px;"
```

Nahraď:

```js
                    <div style="display:flex; align-items:center; justify-content:center; gap:14px; width:100%;">
                        <button type="button" aria-label="Předchozí tým" onclick="tradeTeamStep(-1)" class="trade-arr">◀&#xFE0E;</button>
                        <div id="trade-partner-logo-container" style="width: 80px; height: 70px; display: flex; align-items: center; justify-content: center;">
                            <span style="font-size: 40px; color: #cbd5e1;">?</span>
                        </div>
                        <button type="button" aria-label="Další tým" onclick="tradeTeamStep(1)" class="trade-arr">▶&#xFE0E;</button>
                    </div>
                    <b id="trade-partner-name" style="font-size:1.2em; display:block; margin-top:8px;"></b>
                    <small id="trade-partner-league" style="color:#64748b; display:block; margin-bottom:12px;"></small>
                    <select id="trade-partner-select" class="trade-select-box" style="display:none;"
```

## 186. Trejdy: po otevření je rovnou vybraný tým

V sezona_3d.html najdi:

```js
    document.getElementById('view').innerHTML = html;
}

function updateTradePartnerOptions(partnerTeam) {
```

Nahraď:

```js
    document.getElementById('view').innerHTML = html;
    const sel = document.getElementById("trade-partner-select"), has = t => [...sel.options].some(o => o.value && o.value === t);
    sel.value = has(window._tradeTeam) ? window._tradeTeam : (sel.options[1] || {}).value || ""; updateTradePartnerOptions(sel.value); tradeFit();
}
// tabulka trejdu se zvětší tak, aby vyplnila volné místo okna
function tradeFit() {
    const b = document.getElementById("trade-box"); if (!b) return; b.style.zoom = 1;
    const v = document.getElementById("view"), z = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--ui-z")) || 1, top = (b.getBoundingClientRect().top + window.scrollY) / z;
    b.style.zoom = Math.max(1, Math.min(2.2, (v.clientWidth - 50) / 900, (innerHeight / z - top - 20) / 600)).toFixed(3);
}
addEventListener("resize", () => setTimeout(tradeFit, 60));
function tradeTeamStep(d) {
    const sel = document.getElementById("trade-partner-select"); if (!sel) return; const l = [...sel.options].map(o => o.value).filter(Boolean); if (!l.length) return;
    const i = l.indexOf(sel.value); sel.value = l[i < 0 ? (d > 0 ? 0 : l.length - 1) : (i + d + l.length) % l.length]; updateTradePartnerOptions(sel.value);
    const m = document.getElementById("trade-result-msg"); if (m) m.innerText = "";
}
// šipky vlevo a vpravo na klávesnici přepínají tým, když se zrovna nepíše částka nebo nevybírá hráč
addEventListener("keydown", e => {
    if ((e.code !== "ArrowLeft" && e.code !== "ArrowRight") || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || !document.getElementById("trade-partner-select")) return;
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName || "") || (typeof arc !== "undefined" && arc) || (typeof MM !== "undefined" && MM.on) || document.getElementById("modal-container").innerHTML) return;
    e.preventDefault(); tradeTeamStep(e.code === "ArrowLeft" ? -1 : 1);
});

function updateTradePartnerOptions(partnerTeam) {
    window._tradeTeam = partnerTeam;
    { const n = document.getElementById("trade-partner-name"), l = document.getElementById("trade-partner-league"), t = db.teams[partnerTeam]; if (n) n.textContent = t ? partnerTeam : "Vyber tým"; if (l) l.textContent = t ? (t.league === 2 ? "1. liga" : "Extraliga") : ""; }
```

## 187. Trejdy: větší tabulka a šipky bez pozadí (funkce showTradeMarket)

V sezona_3d.html najdi:

```js
<div class="nhl-scoreboard" style="padding: 30px 20px; max-width: 900px; margin: 0 auto;">
```

Nahraď:

```js
<style>
            .trade-arr { width: 48px; height: 56px; flex: none; padding: 0; border: 0; background: none; color: #fff; opacity: .75; font-size: 30px; line-height: 1; cursor: pointer; transition: transform .15s, opacity .15s; }
            .trade-arr:hover, .trade-arr:focus-visible { color: #FFC400; opacity: 1; transform: scale(1.2); outline: none; }
            .trade-arr:active { transform: scale(.95); }
            #trade-box .trade-select-box { max-width: 350px !important; }
        </style>
        <div id="trade-box" class="nhl-scoreboard" style="padding: 30px 20px; width: 100%; max-width: 900px; margin: 0 auto; box-sizing: border-box; flex: none;">
```

## 188. Vyjednávání: načtení vyjednavani.js

V sezona_3d.html najdi:

```js
<script src="menu.js"></script>
```

Nahraď:

```js
<script src="menu.js"></script><script src="vyjednavani.js"></script>
```

## 189. Vyjednávání: tlačítko v trejdech (funkce showTradeMarket)

V sezona_3d.html najdi:

```js
onclick="submitUserTrade()">ODESLAT NÁVRH VÝMĚNY 🔄</button>
```

Nahraď:

```js
onclick="submitUserTrade()">ODESLAT NÁVRH VÝMĚNY 🔄</button>
                <button type="button" class="btn" style="background:#1d4ed8; color:#fff; width:100%; max-width:350px; margin:10px auto 0;" onclick="vjZTrhu()">VYJEDNÁVAT 💬</button>
```

## 190. Vyjednávání: uražený klub nebere ani rychlý návrh (funkce submitUserTrade)

V sezona_3d.html najdi:

```js
    const cash = tradeCashInput(), ev = evaluateTrade(myP, theirP, cash);
    if (ev.accept) {
```

Nahraď:

```js
    if (vjKonec(partnerTeam, theirPlayerName)) { msgEl.style.color = "#ef4444"; msgEl.innerText = `${partnerTeam} o hráči ${theirPlayerName} tohle kolo dál nejedná.`; return; }
    const cash = tradeCashInput(), ev = evaluateTrade(myP, theirP, cash);
    if (ev.accept) {
```

## 191. Vyjednávání: uražený klub ve verdiktu (funkce updateTradeVerdict)

V sezona_3d.html najdi:

```js
    const cash = tradeCashInput(), ev = evaluateTrade(myP, theirP, cash);
    box.innerHTML
```

Nahraď:

```js
    if (vjKonec(partner, theirName)) { box.innerHTML = `<span style="color:#ef4444;">Klub o tomhle hráči dál nejedná. Zkus to příští kolo.</span>`; return; }
    const cash = tradeCashInput(), ev = evaluateTrade(myP, theirP, cash);
    box.innerHTML
```

## 192. Vyjednávání: tlačítko u nabídky od soupeře (funkce triggerIncomingUserTradeOffer)

V sezona_3d.html najdi:

```js
${offerCash})">Přijmout</button>
```

Nahraď:

```js
${offerCash})">Přijmout</button>
                    <button class="btn" style="background:#1d4ed8; width: 140px;" onclick="vjOtevri('${offeringTeamName}', '${userPlayer.n}', '${aiPlayer.n}', ${offerCash})">Vyjednávat</button>
```

## 193. Trejdy: větší rozdíly v hodnotě hráčů (funkce tradeValue)

V sezona_3d.html najdi:

```js
return Math.pow(1.07, p.ovr - 60) * 100 * form;
```

Nahraď:

```js
return Math.pow(p.p === "G" ? 1.16 : 1.14, p.ovr - 75) * 200 * form;      // +1 OVR = o 14 % dražší hráč, brankář o 16 %
```

## 194. Trejdy: verdikt ukáže, proč klub chce víc (funkce updateTradeVerdict)

V sezona_3d.html najdi:

```js
Požadovaný: <b>${Math.round(tradeValue(theirP))}</b></div>
```

Nahraď:

```js
Požadovaný: <b>${Math.round(tradeValue(theirP))}</b> &nbsp;|&nbsp; Klub za něj chce: <b>${Math.round(tradeValue(theirP) * tradeKof(myP, theirP))}</b></div>
        ${window.tradeWhy ? `<div style="font-size:12px; color:#FFC400; margin-top:3px;">${tradeWhy(myP, theirP)}</div>` : ""}
```

## 195. Trejdy: soupeři si rozmýšlí výměny mezi sebou (funkce handleAITrades)

V sezona_3d.html najdi:

```js
    let p2Idx = r2.findIndex(p => p.n === player2.n);
```

Nahraď:

```js
    if (window.tradeAiOk && !tradeAiOk(t1, t2, player1, player2, cash)) return;
    let p2Idx = r2.findIndex(p => p.n === player2.n);
```

## 196. Trejdy: nabídku pošle klub, kterému se hráč hodí (funkce triggerIncomingUserTradeOffer)

V sezona_3d.html najdi:

```js
let shuffledTeams = aiTeams.slice().sort(() => Math.random() - 0.5);
```

Nahraď:

```js
let shuffledTeams = window.tradeSuitors ? tradeSuitors(userPlayer, aiTeams) : aiTeams.slice().sort(() => Math.random() - 0.5);
```

## 197. Trejdy: klub si pamatuje, kdy hráče získal (funkce afterTrade)

V sezona_3d.html najdi:

```js
delete pA.cap; delete pB.cap;
```

Nahraď:

```js
delete pA.cap; delete pB.cap; pA.trd = pB.trd = { y: db.seasonYear, r: db.currentRound };
```

## 198. Dresy na sezónu: načtení dresy.js

V sezona_3d.html najdi:

```js
<script src="vyjednavani.js"></script>
```

Nahraď:

```js
<script src="vyjednavani.js"></script><script src="dresy.js"></script>
```

## 199. Dresy na sezónu: aktuální dres (funkce getKit)

V sezona_3d.html najdi:

```js
    return k;
}
function kitLum(h) {
```

Nahraď:

```js
    return window.kitSeason ? kitSeason(tn, k) : k;
}
function kitLum(h) {
```

## 200. Dresy na sezónu: vzor na dresu (funkce kitSvg)

V sezona_3d.html najdi:

```js
        <rect x="50" y="164" width="150" height="8" fill="${c.trim}"/>
```

Nahraď:

```js
        ${c.pat && window.kitPat ? kitPat(c, uid) : ""}
        <rect x="50" y="164" width="150" height="8" fill="${c.trim}"/>
```

## 201. Dresy na sezónu: obrazovka DRESY (funkce showJerseys)

V sezona_3d.html najdi:

```js
function showJerseys() {
```

Nahraď:

```js
function showJerseys() {
    if (window.dresyOkno) { dresyOkno(); return; }
```

## 202. Dresy na sezónu: soupeři mění dresy (funkce startNextSeason)

V sezona_3d.html najdi:

```js
    db.seasonYear++;
```

Nahraď:

```js
    db.seasonYear++; if (window.kitNewSeason) try { kitNewSeason(); } catch (e) { console.error(e); }
```

## 203. Dresy na sezónu: nabídka po začátku sezóny (funkce startNextSeason)

V sezona_3d.html najdi:

```js
    try { bapPostSeason(); } catch (e) { console.error(e); }
    save();
    render();
```

Nahraď:

```js
    try { bapPostSeason(); } catch (e) { console.error(e); }
    save();
    render(); if (window.kitSeasonInfo) kitSeasonInfo();
```

## 204. Pomalá simulace: odchod na jinou obrazovku zápas zastaví (funkce startLiveMatch)

V sezona_3d.html najdi:

```js
    window._liveTick = () => {
```

Nahraď:

```js
    liveSimData.kdo = [h, a, db.seasonYear, db.currentRound].join("|");
    window._liveTick = () => {
        if (!liveSimData || !document.getElementById("l-score")) { clearInterval(liveSimInterval); return; }
```

## 205. Pomalá simulace: po návratu jde v zápase pokračovat (funkce startMatch)

V sezona_3d.html najdi:

```js
        <div id="side-goals"></div>`;
}

const RATING_GREEN_FROM
```

Nahraď:

```js
        <div id="side-goals"></div>`;
    if (liveSimData) {
        clearInterval(liveSimInterval); const L = liveSimData;
        if (L.kdo !== [HM, AW, db.seasonYear, db.currentRound].join("|")) liveSimData = null;
        else {
            document.getElementById("l-score").innerHTML = `<div style="font-size: 14px; color: #64748b; margin-bottom: 5px;">${L.minute}. MINUTA</div>${L.hS} - ${L.aS}`;
            document.getElementById("l-shots").innerText = `STŘELY: ${L.hSh} - ${L.aSh}`;
            document.getElementById("side-goals").innerHTML = `<div class="goal-log"><h3>GÓLY A UDÁLOSTI </h3></div>`;
            document.getElementById("button-container").innerHTML = `<button class="btn play-btn" style="background: #ff6600;" onclick="startLiveMatch('${HM}', '${AW}')">POKRAČOVAT V ZÁPASE</button>${liveCtlHtml(HM, AW)}`;
        }
    }
}

const RATING_GREEN_FROM
```

## 206. Hlášení chyby: jde zavřít, neopakuje se a smazání hry se nejdřív zeptá

V sezona_3d.html najdi:

```js
window.addEventListener('error', function (e) {
    var box = document.createElement('div');
```

Nahraď:

```js
window.addEventListener('error', function (e) {
    var old = document.getElementById('chyba-box'); if (old) old.remove();
    var box = document.createElement('div'); box.id = 'chyba-box';
```

## 207. Hlášení chyby: potvrzení před smazáním

V sezona_3d.html najdi:

```js
    b.onclick = function () {
        try { Object.keys(localStorage)
```

Nahraď:

```js
    var z = document.createElement('button'); z.textContent = 'Zavřít a hrát dál'; z.style.cssText = 'padding:10px;font-size:14px;cursor:pointer;margin-right:12px;font-weight:bold'; z.onclick = function () { box.remove(); }; box.appendChild(z);
    b.onclick = function () {
        if (!confirm('Opravdu smazat uložení hry? Přijdeš o rozehranou sezónu a nejde to vrátit.')) return;
        try { Object.keys(localStorage)
```

## Obrazovka Hrát teď a Nájezdy

Velká loga proti sobě (hosté vlevo, domácí vpravo), VS a ovladače uprostřed, 3 nejlepší hráči po krajích. Funkce `mmPick` a styly `.mv*` v `arc3d.js`. Ovladačem se nejdřív vybere strana (do stran) a tým (nahoru a dolů), A potvrdí a teprve pak jde na ostatní tlačítka. X přepíná na týmy z `RESERVE_TEAMS`; půjčí je `mmXtra` jen pro rychlý zápas, do uložené hry se nezapíšou.

Přepnutí na týmy navíc a zpět má animaci (`.mv-sw`, `.mv-tx`, třída `.mv.x`). Má `!important`, aby se přehrála i při vypnutých animacích ve Windows; `style.css` jinak všechny animace ruší.

Hodnocení ÚTO / OBR / BRA: vyšší číslo z dvojice svítí v barvě svého týmu (`cmp` v `mmPick`, třída `.up`), při shodě nesvítí nic.

Playstyly: `psMap` dá v každé lize 10 nejlepším hráčům zlatý a dalším 20 stříbrný. Pořadí se počítá z aktuálního hodnocení, pak bodů a jména. Druh stylu určuje role hráče (`ROLES`), názvy a ikony jsou v `PS`. Ručně se styl určí v `PS_MOJE` (takový hráč ho má vždycky, `g: 1` = vždycky zlatý). Seznam všech 30 hráčů každé ligy ukáže `mmPsList` (Y na obrazovce Hrát teď). Proti počítači se po potvrzení svého týmu stejně vybírá soupeř (`opp()` v `mmPick`: nahoru a dolů tým, X týmy navíc, A potvrdit, B zpět) a teprve pak se ukáže Hrát. Do uložené hry se nic nezapisuje. Hráč z týmu navíc dostane styl navíc k těm 30, když má vyšší hodnocení než poslední vybraný v lize. V zápase dává styl bonus (`psV`, `psHit`, `psSteal`; zlatý plný, stříbrný 60 %), simulace ligy ho nepočítá. All-Star Game má vlastní výpočet pohybu, bonusy rychlosti a přesnosti na terče jsou proto i v `allstar.js` (`asMove`, `asMir`).

## 208. Kladno: na dresu modré logo, jinde bílé (funkce kitSvg)

Řádek 10066. Najdi:

```js
if (abbr === "CZE") logo = CZ_EMBLEM_SRC; // na hrudi dresu Česka je státní znak
```

Nahraď:

```js
if (abbr === "CZE") logo = CZ_EMBLEM_SRC; // na hrudi dresu Česka je státní znak
    if (/loga\/kladno\.png$/.test(logo)) logo = "loga/kladno_dres.png"; // bílé logo by na světlém dresu nebylo vidět
```

## 209. All-Star Game: nový soubor allstar.js

V sezona_3d.html najdi:

```js
<script src="arc3d.js"></script>
```

Nahraď:

```js
<script src="arc3d.js"></script><script src="allstar.js"></script>
```

## 210. Playstyly: Ostrostřelec střílí přesněji (arcShootDir)

Najdi:

```js
arcNoise(s.ovr, power) * (s.rl ? s.rl.acc : 1);
```

Nahraď:

```js
arcNoise(s.ovr, power) * (s.rl ? s.rl.acc : 1) * (window.psV ? 1 - 0.35 * psV(s, "sniper") : 1);
```

## 211. Playstyly: Dělo střílí tvrději (arcShootDir)

Najdi:

```js
(0.92 + s.ovr / 600) * (1 + 0.55 * gw));
```

Nahraď:

```js
(0.92 + s.ovr / 600) * (1 + 0.55 * gw) * (window.psV ? 1 + 0.12 * psV(s, "bluelnr") : 1));
```

## 212. Playstyly: Kouzelník a Dirigent přihrávají rychleji (arcPassTo)

Najdi:

```js
pw = pw || 0;
```

Nahraď:

```js
pw = (pw || 0) + (window.psV ? 0.35 * psV(s, "playmaker") + 0.45 * psV(s, "passer") : 0);
```

## 213. Playstyly: Výjimečná rychlost, hráč je rychlejší (arcMoveSkater)

Najdi:

```js
const vmax = (window.arcXSpr ?
```

Nahraď:

```js
const vmax = (window.psV ? 1 + 0.06 * psV(s, "twoway") : 1) * (window.arcXSpr ?
```

## 214. Playstyly: Tank a Tvrďák při hitech (arcInteract)

Najdi:

```js
* (s.rl ? Math.sqrt(s.rl.hit) : 1)) {
```

Nahraď:

```js
* (s.rl ? Math.sqrt(s.rl.hit) : 1) * (window.psHit ? psHit(s, o) : 1)) {
```

## 215. Playstyly: Zeď při obírání, Tank při krytí míčku (arcInteract)

Najdi:

```js
* (s.ti === 1 ? A.stealK : 1) * Math.pow(s.ovr / o.ovr, 3)) {
```

Nahraď:

```js
* (s.ti === 1 ? A.stealK : 1) * Math.pow(s.ovr / o.ovr, 3) * (window.psSteal ? psSteal(s, o) : 1)) {
```

## 216. Playstyly: Reflexy proti Ostrostřelci (arcInteract)

Najdi:

```js
* edge + 0.06) - (arcHiOn(P) ? 0.05 : 0);
```

Nahraď:

```js
* edge + 0.06) - (arcHiOn(P) ? 0.05 : 0) + (window.psV ? 0.025 * psV(g, "goalie") - 0.025 * psV(P.shotBy, "sniper") : 0);
```

## 217. Nový soubor ai.js (chování hráčů podle stylu týmu)

Najdi:

```js
<script src="arc3d.js"></script><script src="allstar.js"></script>
```

Nahraď:

```js
<script src="arc3d.js"></script><script src="ai.js"></script><script src="allstar.js"></script>
```

## 218. Playstyly: větší rozdíl u Ostrostřelce (arcShootDir)

Najdi:

```js
1 - 0.35 * psV(s, "sniper")
```

Nahraď:

```js
1 - 0.6 * psV(s, "sniper")
```

## 219. Playstyly: větší rozdíl u Děla (arcShootDir)

Najdi:

```js
1 + 0.12 * psV(s, "bluelnr")
```

Nahraď:

```js
1 + 0.2 * psV(s, "bluelnr")
```

## 220. Playstyly: větší rozdíl u Kouzelníka a Dirigenta (arcPassTo)

Najdi:

```js
0.35 * psV(s, "playmaker") + 0.45 * psV(s, "passer")
```

Nahraď:

```js
0.5 * psV(s, "playmaker") + 0.65 * psV(s, "passer")
```

## 221. Playstyly: Výjimečná rychlost je znát (arcMoveSkater)

Najdi:

```js
const vmax = (window.psV ? 1 + 0.06 * psV(s, "twoway") : 1)
```

Nahraď:

```js
const vmax = (window.psV ? 1 + 0.12 * psV(s, "twoway") : 1)
```

## 222. Playstyly: Výjimečná rychlost, rychlejší rozjezd (arcMoveSkater)

Najdi:

```js
md = 760 * (1 - 0.3 * (s.spr || 0)) * dt;
```

Nahraď:

```js
md = 760 * (window.psV ? 1 + 0.3 * psV(s, "twoway") : 1) * (1 - 0.3 * (s.spr || 0)) * dt;
```

## 223. Playstyly: Reflexy, brankář se rychleji přesune (arcMoveGoalie)

Najdi:

```js
(150 + g.ovr * 2.2), dy = ty - g.y;
```

Nahraď:

```js
(150 + g.ovr * 2.2) * (window.psV ? 1 + 0.2 * psV(g, "goalie") : 1), dy = ty - g.y;
```

## 224. Playstyly: přihrávky Kouzelníka a Dirigenta se hůř chytají soupeři a líp spoluhráčům (arcInteract)

Najdi:

```js
const rcv = P.passTo === s, lim = rcv ? 30 : 15;
```

Nahraď:

```js
const rcv = P.passTo === s, lim = (rcv ? 30 : 15) * (window.psChyt ? psChyt(s, P, rcv) : 1);
```

## 225. Playstyly: Zeď víc blokuje, Dělo střely prorazí (arcInteract)

Najdi:

```js
if (Math.random() < ARC_BLK) {
```

Nahraď:

```js
if (Math.random() < ARC_BLK * (window.psBlok ? psBlok(o, sh) : 1)) {
```

## 226. Playstyly: šance brankáře podle stylů (arcInteract)

Najdi:

```js
(window.psV ? 0.025 * psV(g, "goalie") - 0.025 * psV(P.shotBy, "sniper") : 0);
```

Nahraď:

```js
(window.psZakrok ? psZakrok(g, P) : 0);
```

## 227. Simulace: Reflexy brankáře (gkMod)

Najdi:

```js
return g ? gkModOvr(g.ovr) : 1; }
```

Nahraď:

```js
return g ? gkModOvr(g.ovr) * (window.psS ? 1 - 0.13 * psS(g, "goalie") : 1) : 1; }
```

## 228. Simulace: šance na gól podle playstylů obou týmů (simulateScoring)

Najdi:

```js
* 0.092 * userEffMod(tn) * gkMod(R[tn].opp);
```

Nahraď:

```js
* 0.092 * userEffMod(tn) * gkMod(R[tn].opp) * (window.psSance ? psSance(tn, R[tn].opp) : 1);
```

## 229. Simulace: totéž v živém zápase (startLiveMatch)

Najdi:

```js
* 0.092 * userEffMod(tn) * gkMod(tn === h ? a : h);
```

Nahraď:

```js
* 0.092 * userEffMod(tn) * gkMod(tn === h ? a : h) * (window.psSance ? psSance(tn, tn === h ? a : h) : 1);
```

## 230. Simulace: góly a asistence podle playstylů (rolePick)

Najdi:

```js
Math.max(0.01, roleDef(getP(x))[kind] || 1));
```

Nahraď:

```js
Math.max(0.01, roleDef(getP(x))[kind] || 1) * (window.psVaha ? psVaha(getP(x), kind) : 1));
```

## 231. Simulace: góly v přesilovce podle playstylů (ppPickIdx)

Najdi:

```js
const w = unit.map(x => x.slot.w * Math.pow(Math.max(1, x.eff) / 80, 4));
```

Nahraď:

```js
const w = unit.map(x => x.slot.w * Math.pow(Math.max(1, x.eff) / 80, 4) * (window.psVaha ? psVaha(x.p, "g") : 1));
```

## 232. Simulace ostatních zápasů: střelec podle role a playstylu (quickSim)

Najdi:

```js
let sIdx = Math.floor(Math.random() * players.length);
```

Nahraď:

```js
const strelec = rolePick(players, "g"), nahr = players.filter(p => p !== strelec); let sIdx = players.indexOf(strelec);
```

## 233. Simulace ostatních zápasů: první asistence (quickSim)

Najdi:

```js
let a1 = (sIdx + 1) % players.length;
```

Nahraď:

```js
const n1 = rolePick(nahr, "a"); let a1 = players.indexOf(n1);
```

## 234. Simulace ostatních zápasů: druhá asistence (quickSim)

Najdi:

```js
let a2 = (sIdx + 2) % players.length;
```

Nahraď:

```js
let a2 = players.indexOf(rolePick(nahr, "a", [n1]));
```

## 235. Playstyl na kartě v soupisce: umístění ikony (styly)

Najdi:

```js
.pc4-ovr.ovr-up { color: #16a34a; } .pc4-ovr.ovr-down
```

Nahraď:

```js
.pc4-ps { position: absolute; top: 42px; right: 9px; z-index: 3; width: 27px; height: 30px; line-height: 0; filter: drop-shadow(0 1px 3px rgba(0,0,0,.55)); } .pc4-ps svg { display: block; width: 100%; height: 100%; } #view:has(> #field) .pc4-ps { top: 31px; right: 7px; width: 23px; height: 26px; } .pc4-ovr.ovr-up { color: #16a34a; } .pc4-ovr.ovr-down
```

## 236. Playstyl na kartě v soupisce (createPlayerCardHtml)

Najdi:

```js
<span class="pc4-ovr ${ovrStyleClass}">${effOvr}</span>
```

Nahraď:

```js
<span class="pc4-ovr ${ovrStyleClass}">${effOvr}</span>${window.psZnak ? psZnak(pl, "k") : ""}
```

## 237. Playstyl po rozkliknutí hráče, nahoře pod týmem (playerHeaderHtml)

Najdi:

```js
${window.nrBoxHtml ? nrBoxHtml(n, p) : ""}
```

Nahraď:

```js
${window.psZnak ? psZnak(p, "s") : ""}${window.nrBoxHtml ? nrBoxHtml(n, p) : ""}
```

## 238. Playstyl po rozkliknutí hráče, v profilu (openPlayerDetail)

Najdi:

```js
${rd ? r("Herní role", roleSel) : ""}
```

Nahraď:

```js
${window.psZnak && psZnak(p, "r") ? r("Playstyl", psZnak(p, "r")) : ""}${rd ? r("Herní role", roleSel) : ""}
```

## 239. Playstyl ve výměnách (tradeOptionLabel)

Najdi:

```js
OVR) - hodnota ${Math.round(tradeValue(p))}`
```

Nahraď:

```js
OVR) - hodnota ${Math.round(tradeValue(p))}${window.psZnak ? psZnak(p, "t") : ""}`
```

## 240. Playstyl ve vyhledávání hráčů (runPlayerSearch)

Najdi:

```js
<td style="text-align:left;">${plink(p.n, t.logo)}</td>
```

Nahraď:

```js
<td style="text-align:left;">${plink(p.n, t.logo)}${window.psZnak ? psZnak(p, "i") : ""}</td>
```

## 241. Nový soubor vyvoj.js (věk a vývoj hráčů)

Najdi:

```js
<script src="ai.js"></script>
```

Nahraď:

```js
<script src="ai.js"></script><script src="vyvoj.js"></script>
```

## 242. Vývoj během sezóny podle věku (evolvePlayerPerformance)

Najdi:

```js
let ovrChange = diff * 0.025 * Math.max(0.2, growthFactor);
```

Nahraď:

```js
let ovrChange = diff * 0.025 * Math.max(0.2, growthFactor) * (window.vekRust ? vekRust(player, diff) : 1);
```

## 243. Konec sezóny: jak se komu povedla (startNextSeason)

Najdi:

```js
try { bapSeasonEnd(); } catch (e) { console.error(e); }
```

Nahraď:

```js
try { bapSeasonEnd(); } catch (e) { console.error(e); } let vySez = null; if (window.vyvojSezona) try { vySez = vyvojSezona(); } catch (e) { console.error(e); }
```

## 244. Konec sezóny: změna hodnocení (startNextSeason)

Najdi:

```js
    try { loanReturnAll(); } catch (e) { console.error(e); }
```

Nahraď:

```js
    if (vySez) try { vyvojPouzij(vySez); } catch (e) { console.error(e); } try { loanReturnAll(); } catch (e) { console.error(e); } if (window.vyvojStart) vyvojStart();
```

## 245. Okno s vývojem na začátku sezóny (startNextSeason)

Najdi:

```js
render(); if (window.kitSeasonInfo) kitSeasonInfo();
```

Nahraď:

```js
render(); const kitOkno = () => { if (window.kitSeasonInfo) kitSeasonInfo(); }; if (window.vyvojInfo) vyvojInfo(kitOkno); else kitOkno();
```

## 246. Věk po rozkliknutí hráče (playerHeaderHtml)

Najdi:

```js
${window.nrBoxHtml ? nrBoxHtml(n, p) : ""}
```

Nahraď:

```js
${window.nrBoxHtml ? nrBoxHtml(n, p) : ""}${window.vekBox ? vekBox(n, p) : ""}
```

## 247. Vývoj v profilu hráče (openPlayerDetail)

Najdi:

```js
${r("OVR", Math.round(p.ovr))}
```

Nahraď:

```js
${r("OVR", Math.round(p.ovr))}${window.vyvojText ? r("Vývoj", vyvojText(p)) : ""}
```

## 248. Věk ve výměnách (tradeOptionLabel)

Najdi:

```js
return `${p.n} (${p.p}, ${Math.round(p.ovr)} OVR)
```

Nahraď:

```js
return `${p.n} (${p.p}, ${window.vekP ? vekP(p) + " let, " : ""}${Math.round(p.ovr)} OVR)
```

## 249. Zlepšení po každém zápase (evolvePlayerPerformance)

Najdi:

```js
let ovrChange = diff * 0.025 * Math.max(0.2, growthFactor) * (window.vekRust ? vekRust(player, diff) : 1);
```

Nahraď:

```js
const rust = window.vyvojZapas ? vyvojZapas(player, matchRating) : null;      // v zápasech a simulaci se zlepšuje každý (vyvoj.js)
            let ovrChange = rust !== null ? rust : diff * 0.025 * Math.max(0.2, growthFactor) * (window.vekRust ? vekRust(player, diff) : 1);
```

## 250. Cena hráče podle zlepšení (evolvePlayerPerformance)

Najdi:

```js
let valChange = diff * 1000;
```

Nahraď:

```js
let valChange = rust !== null ? rust * 10000 : diff * 1000;
```

## 251. Bez okna s vývojem na začátku sezóny (startNextSeason, ruší úpravu 245)

Najdi:

```js
render(); const kitOkno = () => { if (window.kitSeasonInfo) kitSeasonInfo(); }; if (window.vyvojInfo) vyvojInfo(kitOkno); else kitOkno();
```

Nahraď:

```js
render(); if (window.kitSeasonInfo) kitSeasonInfo();
```

## Chování hráčů a taktiky (ai.js)

Soubor `ai.js` nahrazuje původní `arcAI`. Řídí soupeře i spoluhráče. Nahoře v `AI_STYL` je pro každý styl týmu, kolik hráčů napadá, jak vysoko tým brání, jak daleko před míčkem běží útočníci, odkud se střílí a kolik hráčů stojí před brankářem. Posuvník útok / obrana posouvá celý tým, styl střelby mění, jak často a odkud se střílí. V obraně si tým rozdělí soupeře (`aiPlan`), hráč s míčkem hledá volného spoluhráče a vyhýbá se obráncům (`aiMicek`). Podle obtížnosti soupeř reaguje rychleji nebo pomaleji (`aiUm`).

Playstyly v zápase mají hodnoty v `arc3d.js` (`psHit`, `psSteal`, `psBlok`, `psChyt`, `psZakrok`), v simulaci `PS_VAHA` (kdo dává góly a asistence), `PS_UTOK` a `PS_OBRANA` (kolik gólů padne).

## Rozehrané kariéry a odchod z kariéry

Organizací může být rozehraných víc, každá má klíč `slot_org:<číslo>`. Karty kreslí `mmKarty` v `menu.js`. B na ovladači i tlačítko Hlavní menu v kariéře otevřou dotaz na uložení (`mmOdchod`). Bez uložení se načte záloha z posledního uložení (`mmZaloha`, `mmBezUlozeni`).

## Výběr v tréninku

Tým, hráč, brankář a cvičení se vybírají v nabídce pákou do stran (`mmTrn` v `menu.js`), hřiště se otevře až potom (`arcTrainGo` v `arc3d.js`).

## All-Star Game

Celý režim je v souboru `allstar.js` (nahoře se dají měnit body, popisy a trestné vteřiny). Hraje se v aréně Česka, pohyb, střela a brankář jsou stejné jako v zápase. V `arc3d.js` jsou jen malá napojení (kužely, čáry, znak na středu, schovaný míček při běhu).

Úvodní animace všech režimů je v `menu.js` (`UVODY` = texty, barvy a tempo, `uvod` = průběh, `uvodZnak` = kresby znaků, `UV_MOTIV` = jednoduché animace všech režimů kromě All-Star). Číslo v soutěži zvedá playstyl (`AS_STYL`, `asUm`). Hrají i týmy navíc z `RESERVE_TEAMS`; reprezentant nehraje zároveň za klub (`soupisk`). Výběr má dva kroky (v `mmAs`): `tym` s logem uprostřed a 3 nejlepšími hráči, pak `hrac` s řadou pěti 3D hráčů a kartou statistik. Obojí se vybírá do stran, X mění soupeře, Y obtížnost. Řadu hráčů kreslí `arc3dStage.frame` v `arc3d.js` podle `zs` a `ids`. X během pokusů soupeřů (`asNaRadu`) dopočítá všechny až k mojí řadě, po mém pokusu skočí na výsledky. Postoj v nabídce je póza `opre` v `arc3d.js`.

Přenos All-Star Game (světla, létající loga, kostka, tabulky, záběry na lavičku a fanoušky, rozhovory) je v `allstar.js` v části TELEVIZNÍ PŘENOS. Otázky a odpovědi se mění v `AS_OTAZKY` a `AS_DALSI`.

## Nový soubor tv_vstupy.js

Leží vedle arc3d.js, který si ho načte sám (do html se nic dalšího nepřidává). Jsou v něm texty příběhů, šance a délky televizních vstupů i návod, jak přidat vlastní příběh. Když soubor chybí, hra funguje dál, jen bez vstupů.

Testovací panel: na konec adresy hry přidej ?tv=test

## Ovladač v menu a v kariéře

Tlačítko menu (☰) v hlavní nabídce spustí naposledy hranou kariéru (`mmKar`, `mmPokr`), Y ji uloží (`mmUloz`). V kariéře se B zeptá, jestli hru uložit, a vrátí do nabídky (`mmPadVen`, `mmOdejit` v `arc3d.js`), v levém menu je tlačítko Uložit hru. B během úvodní animace nebo na obrazovce tréninku vrátí do nabídky.

## Dým ve výběru týmů

V arc3d.js posouvá vrstvy .mv-fog funkce mmLoop, ne CSS animace. Hýbe se proto i s vypnutými animacemi ve Windows.

## Playstyly v kariéře

Ikony a popisy kreslí `psZnak` v `arc3d.js`, krátké vysvětlení stylů je v `PS_INFO`.

## Věk a vývoj hráčů (vyvoj.js)

Nahoře v `vyvoj.js` je seznam `VEKY` (věk na začátku 1. sezóny) a tabulka `VYVOJ` (kolik přidá nebo ubere věk a kolik sezóna). Kdo v seznamu není, má věk odhadem. Věk změněný ve hře se ukládá do `hk_veky` v prohlížeči.

Po každém zápase i v simulaci se zlepší každý hráč (`vyvojZapas`, čísla `VY_ZAPAS` a `VY_ZNAMKA`). Režimy mimo kariéru hrají s původním hodnocením (`vyvojPuvodni`).

## 252. Nápověda ke sprintu: „držet“

Najdi: `Stisk páky / E – sprint` → nahraď: `Stisk páky / E (držet) – sprint`

Najdi: `stisk pravé páky – sprint s hokejkou` → nahraď: `stisk páky (držet) – sprint s hokejkou`

Najdi: `<br>E – sprint s hokejkou` → nahraď: `<br>E (držet) – sprint s hokejkou`

## 253. Přesnější míření

Kam hráč míří, počítá `arcAimY`. Používá to střela `arcShootAuto`. Počítačem řízení hráči střílejí jako dřív.

Najdi:

```
    const m = Math.hypot(dx, dy) || 1; let ang = Math.atan2(dy / m, dx / m) + arcNoise(s.ovr, power) * (s.rl ? s.rl.acc : 1) * (window.psV ? 1 - 0.6 * psV(s, "sniper") : 1);
    const gw = A.golfW || 0; A.golfW = 0; if (gw > 0) ang += (Math.random() + Math.random() - 1) * 0.07 * gw;
```

Nahraď:

```
    const m = Math.hypot(dx, dy) || 1; const hk = arcAimHum(s) ? 0.3 : 1; let ang = Math.atan2(dy / m, dx / m) + hk * arcNoise(s.ovr, power) * (s.rl ? s.rl.acc : 1) * (window.psV ? 1 - 0.6 * psV(s, "sniper") : 1);
    const gw = A.golfW || 0; A.golfW = 0; if (gw > 0) ang += (Math.random() + Math.random() - 1) * 0.07 * gw * (hk < 1 ? 0.4 : 1);
```

Najdi:

```
    P.hz = Math.max(0.5, 0.9 + (Math.random() + Math.random() - 1) * (0.2 + (100 - s.ovr) * 0.005 + 0.1 * gw));
```

Nahraď:

```
    P.hz = Math.max(0.5, (arcAimHum(s) ? 0.86 : 0.9) + (arcAimHum(s) ? 0.55 : 1) * (Math.random() + Math.random() - 1) * (0.2 + (100 - s.ovr) * 0.005 + 0.1 * gw));
```

Najdi:

```
function arcShootAuto(s, T, side, power) {
    const A = arc, g = A.T[1 - T.ti].g;
```

Nahraď:

```
// kam míří hráč ovládaný člověkem: páka do strany = ten roh branky (čím víc, tím blíž k tyči), jinak roh, který brankář nekryje.
function arcAimHum(s) { const A = arc; return arcIsHum(s) && !(A.train && A.train.hum === false); }
function arcAimY(s, T, side) {
    const A = arc, g = A.T[1 - T.ti].g, M = ARC.GH * 0.8; if (side) return Math.sign(side) * M;
    const iv = arcInputVec(T.ti), m = Math.hypot(iv.x, iv.y), y = m > 0.25 ? iv.y / m : 0;
    if (Math.abs(y) > 0.28) return Math.sign(y) * M * (0.55 + 0.45 * Math.min(1, (Math.abs(y) - 0.28) / 0.4));
    const gy = g.y + (g.fool > 0 ? (g.biteDir || 1) * 30 : 0) - ARC.CY;
    if (Math.abs(gy) > 3 || !s.aimS) s.aimS = gy >= 0 ? -1 : 1;      // malé pohyby brankáře roh nemění
    return s.aimS * M;
}
function arcShootAuto(s, T, side, power) {
    const A = arc, g = A.T[1 - T.ti].g;
    if (arcAimHum(s)) { if (A.golfW > 0) power = 0.8 + 0.2 * A.golfW; arcShootAt(s, T, power || 0.6, arcAimY(s, T, side)); return; }
```

Najdi:

```
        const pd = { lx: dz(gp.axes[0] || 0), ly: dz(gp.axes[1] || 0), rx: Math.abs(ry) < 0.55 && Math.abs(rx) > 0.3 ? rx : 0 }; if (ti) A.pad2 = pd; else A.pad = pd;
```

Nahraď:

```
        const pd = { lx: dz(gp.axes[0] || 0), ly: dz(gp.axes[1] || 0), rx: Math.abs(ry) < 0.55 && Math.abs(rx) > 0.3 ? rx : 0, hi: !!(gp.buttons[4] && gp.buttons[4].pressed || gp.buttons[5] && gp.buttons[5].pressed) }; if (ti) A.pad2 = pd; else A.pad = pd;
```

Najdi:

```
        const cr = gd.x * d.y - gd.y * d.x, side = Math.abs(cr) > 0.15 ? Math.sign(cr) : 0;
        arcAction(side, 0); arcTouchLabel("STŘELA"); return true;
```

Nahraď:

```
        A.tvHint = d; arcAction(0, 0); A.tvHint = null; arcTouchLabel("STŘELA"); return true;
```

## 254. Přihrávku jde držet libovolně dlouho

Odehraje se až při puštění. Ztráta míčku nebo pauza držení zruší.

Najdi: `if (h) { h.t += dt; if (h.t > 0.6) arcRTRelease(ti); } });` → nahraď: `if (h) { h.t += dt; if (A.puck.owner !== arcCtl(ti)) A.ph[ti] = null; } });`

Najdi: `if (A.state === "play") { A.prev = "play"; A.state = "pause";` → nahraď: `if (A.state === "play") { A.ph = null; A.prev = "play"; A.state = "pause";`

## Kamera, sprint, načítání a nástup (arc3d.js)

Kamera „za hráčem“ sleduje míček, vzdálenost a výšku určuje `CAM_NHL`. Sprint platí jen při držení (`arcSprint`, `arcXSpr`) a po přepnutí hráče končí. Načítací obrazovku kreslí `mmNacti` (`mmLoad` otevírá uloženou kariéru), rady jsou v `MM_RADY`. Tunel staví `buildShow` a barví `paintArch`. Kam se hráči při nástupu dívají, určuje `arcWalkLook`, osobní styl běhu `gaitOf`.

## Vzhled hráčů (arc3d.js)

Záhyby a tvar chráničů určuje `FOLD`, jemnost sítě `finer`. Švy a stíny kreslí `seams` a `clothShade`, látku nastavuje `clothMat`. Límec, kalhoty a boty staví `bodyGeo`.

## Animace při otevření rozehrané hry (menu.js)

Spouští ji `uvodTym`, vzhled je v `UV_MOTIV.tym`. Po znovunačtení stránky na ni naváže `uvodPo`.

## Ball Ones a obrázky v menu (19. 12. 2026)

- **Výběr v Ball Ones** (`mmOnes`) je v `menu.js` (na konci) a `menu.css` (třídy `oz`). Vybírá se postupně: ty, 1. soupeř, 2. soupeř; tlačítka (brankář, obtížnost, náhodní soupeři, Hrát) naskočí až po potvrzení všech. Spuštění zápasu (`mmOnesGo`) zůstalo v `arc3d.js`.
- `arc3dStage.frame` umí vlastní kreslené pozadí: `bg` = plátno, `bk` = jeho verze.
- **Obrázky dlaždic** v `img` jsou snímky přímo z 3D hry. Původní fotky jsou v `img/puvodni`; vrátí se zkopírováním zpět do `img`.
- **Brankář a obtížnost v Ball Ones:** řádek se odemkne tlačítkem A (Enter), šipky pak mění hodnotu a další A ji potvrdí (`zamek` a `uprav` v `mmOnes`).

## Kariéra oddělená od ostatních režimů a vyhlášení All-Star (19. 12. 2026)

- `vyvoj.js`, `vyvojPuvodni()`: All-Star, Hrát teď, Nájezdy, Ball Ones a Trénink z hlavní nabídky hrají s týmy z `TEAMS_DATA` (soupisky, hodnocení, ligy) a s původními dresy, taktikou a klubem. Kariéra leží v `vySkut`, `save()` ukládá vždycky ji a `mmHome` / `mmClose` ji vrátí. Trénink otevřený z kariéry nechává data kariéry.
- `allstar.js`, `asSlava()`: po poslední soutěži se vyhlašují první tři na stupních vítězů. Časový plán je v `AS_SLED`, kamera v `asSlavaCam`, stupně, cena Zlatá hvězda, světla a konfety v `asSlava3D`. Bez 3D se jde rovnou na výsledky. Přeskočit jde X nebo podržením A / Enter.
- `arc3d.js`: do `R.api` přibylo jen `fxAdd` (konfety).

## All-Star: šest soutěží, chůze a řev (19. 12. 2026)

- `allstar.js`: nové soutěže `tvrda` (nejtvrdší střela: síla podle puštění nápřahu `AS_NAPRAH`, hodnocení a rozběhu, výpočet v `asRychl`, ukazatel `asSila`, pokusy `AS_RANY`) a `hvezdy` (honba za hvězdami: `AS_HVEZD` hvězd, `asHvez`, 3D `asHvezdy3D`). Cestu počítače vybírá `asTrasa`, obě soutěže hraje počítač v `asAI`. Pořadí soutěží určuje `AS_SOUTEZE`.
- `asRev(síla, délka)`: řev haly s vlastní zvukovou cestou, řídí se hlasitostí hry. Vyhlášení má nové časy v `AS_SLED`.
- `arc3d.js`: hráč s `nat: 1` chodí vzpřímeně s volnýma rukama (`animate`), při honbě za hvězdami je kamera 1 širší, modrá čára i u nejtvrdší střely.

## All-Star: osm soutěží, úvodní animace, hlasy fanoušků a hráči za stupni

Nový soubor `allstar_show.js` (načítá se hned za `allstar.js`).

- **Nové soutěže:** `prih` (přesné přihrávky: osm malých branek, deset přihrávek, pořadí branek je pro všechny stejné) a `palba` (rychlopalba: osm míčků v oblouku, rozhodují góly, potom čas). Hraje je i počítač.
- **Animace před soutěží:** stav `K.ph = "uvod"`, funkce `asUvod…`; 6,4 s ve třech záběrech, časy v `AS_UV`, hesla v `AS_HESLO`. Přeskočí se podržením A / Enter nebo X. Bez 3D se rovnou ukáže zadání.
- **Zvuk lidí:** `asRev` už nehraje šum, ale nahrané výkřiky jednotlivých hlasů, potlesk, hvízdání a „hej“. Připraví se jednou v `asHlasyPriprav`.
- **Vyhlášení:** ostatní hráči stojí za stupni a tleskají (`asRada`).
- **Náhodní soupeři:** `asNahodni`, z jednoho týmu nejvýš tři hráči.
- **Sprint (`arc3d.js`, všechny režimy):** krátký stisk zapne a druhý vypne, držení platí jen po dobu držení. Zapnutý sprint skončí i tím, že hráč pustí páku.
- **`sezona_3d.html`:** přidané načtení `allstar_show.js` a texty nápovědy ke sprintu.

## Galavečer na konci sezóny

Soubory `galavecer_pohyb.js` (pohyb lidí, režie, efekty, focení) a `galavecer.js` (ceny, sál, ovládání, spuštění), v tomto pořadí za `allstar_show.js`.

- **Spuštění (`gvCekej`):** začne sám, jakmile je po skončení sezóny vidět obrazovka s mistrem a nic ji nepřekrývá. Každou sezónu jednou (`db.galaRok`); znovu jde pustit tlačítkem na téže obrazovce (`gvTlacitko`).
- **Ceny (`GV_CENY`):** nováček (do 21 let, `GV_VEK`, jen jednou za kariéru), brankář a trenér mají tři nominované a obálku. Bodovač a střelec se vyhlásí rovnou ze žebříčku (`pr`); když mají dva nebo tři stejně, jsou nominovaní jen oni (`sh`) a rozhodne druhé číslo jako v tabulce ocenění.
- **Průběh (`gvKroky`):** krok = délka, začátek, časované akce `ak` a záběr. Řeči jsou v `GV_REC`, výběr pro vlastní tým v `GV_ODP`.
- **Pohyb (`gvHyb`, pózy `GV_PO`):** chodidlo po došlapu stojí na místě, ruce, trup a hlava jsou na pružinách, při řeči se hýbe čelist (`gvCelist`).
- **Focení:** na závěr si vítězové, moderátor a předávající stoupnou k sobě a vzniknou dvě fotky (`gvFotkaZ`); ukážou se na plátně a nikam se neukládají.
- **Ovládání:** Enter / A další krok, Esc / B konec, šipky nebo 1 až 3 při volbě řeči. **Bez 3D** běží totéž na plátně s fotkami, jen bez focení.
- **Uložení:** `db.galaRok` a v `db.history.awards[rok][liga]` klíče `rookie` a `coach`. Na výkony, peníze ani přestupy galavečer nemá vliv.
- **`arc3d.js`:** druh postavy `"s"` (oblek; síť `gvOblek`, barvy `gvLatka`), celé vlasy bez helmy (`H.full` v `hairGeo`) a v `R.api` navíc `legs, torso, arm, animateHead`.

## Skutečné věky hráčů

Tabulka `VEKY` ve `vyvoj.js` je podle dat narození na hokejbal.cz (k 19. 12. 2026). `vekyPrepis` je jednou zapíše i do rozehrané kariéry (`db.vekyV`), dřív ručně zadané věky odloží do `hk_veky_zaloha`. Na webu se nenašli R. Kohout, J. Halsman, K. Odrová, M. Štos, L. Matoušek, R. Kolda, P. Paprika a M. Bouček, ti mají dál odhad. J. Bílý má v `sezona_3d.html` hodnocení 95 (dřív 93).

## All-Star pro dva hráče na jednom počítači

Přepínač je na první obrazovce All-Star (X). Hráči se v soutěžích střídají, `x.me` je 1 nebo 2, `K.two` znamená hru ve dvou. `asPady` (`allstar.js`) vybírá ovladač podle toho, kdo je na řadě; volá se z `arcPad` v `sezona_3d.html` (jediná úprava html). S jedním ovladačem nebo klávesnicí se oba střídají u stejného ovládání. Každému patří to ovládání, kterým si potvrdil svou hvězdu (`K.dev`, číslo ovladače nebo -1 pro klávesnici): při jeho pokusu ovládání druhého hráče nefunguje. Ve výběru to hlídá `MM.gp` a `MM.dev` (`mmPad` v `arc3d.js`), u klávesnice obal `arcKey` v `allstar.js`. Vzájemný souboj počítá `asVzaj`. Výhry ve dvou se nepřičítají k `hk_as.w`.

## Obrázková nápověda ovládání a ovladač PlayStation
- Nový soubor `ovladani.js` (v `sezona_3d.html` se načítá před `arc3d.js`) a obrázek `img/ovladac_xbox.png` (průhledné pozadí). PlayStation a klávesnice jsou kreslené v kódu.
- Nápověda se otevírá v nastavení (Ovládání), v pauze (OVLÁDÁNÍ) a tlačítkem v okně před zápasem, kde nahradila dlouhý text. Texty, barvy a místa šipek: `OVL_TX`, `OVL_PAD`, `OVL_K1`, `OVL_K2`, `OVL_TEL`.
- `navigator.getGamepads` je obalený: ovladač PlayStation s nestandardním pořadím tlačítek se převede na standardní a při otevřené nápovědě hra ovladač vidí v klidu. Nápisy A B X Y, RB, RT se u ovladače PlayStation mění na jeho značky.
- V `sezona_3d.html` se změnila jen `arcMenuAct` (položka help) a text okna `arc-intro`. Herní logika zůstala stejná.

## Galavečer hned po sezóně
- `galavecer.js`: tabulku s mistrem kryje opona (`gvOpona`), dokud nezačne galavečer. Tabulka se ukáže až po něm, pokračuje se z ní do další sezóny.
- `sezona_3d.html`: `musWant` vypne chill hudbu, když běží galavečer.

## All-Star: volba kamery
- `allstar.js`: všechny soutěže berou kameru z `db.arcCam` (dřív měly kolo, přihrávky a hvězdy natvrdo boční TV). Volí se při výběru hráče (V, RB), při soutěži klávesou V, tlačítkem 8 na ovladači nebo v pauze.
- `arc3d.js` (updateCamera): pohled za hráčem a shora má pro přihrávky a hvězdy vlastní záběr, aby byly vidět branky i hvězdy.

## Stejné ovládání pro oba hráče

- `arcPad`: 2. hráč má pravou páku stejně jako 1. hráč (nahoru střela, dolů nápřah a buly), nezáleží na straně hřiště.
- `arcKey`: buly 2. hráče na klávesnici je šipka dolů nebo Enter (dřív šipka nahoru).
- Upravené texty nápovědy v úvodu zápasu, u buly a v `ovladani.js`.

## Počítadlo návštěv

- Před `</head>` v `sezona_3d.html` je skript GoatCounter (účet hokejbal.goatcounter.com). Na localhostu se nespouští, takže se počítá jen hra z GitHubu.

## Online liga

- Nový soubor `online.js` (načítá se za `galavecer.js`): přihlášení přes Google, herní jméno, ligy s kamarády přes Firebase, pozvánky na jedno použití, kolo každý den ve 20:00, nabídky výměn mezi kamarády.
- V hlavním menu je vpravo nahoře oranžové tlačítko ONLINE.
- V online režimu se offline uložení nepřepisuje (`save()` posílá změny do ligy, odchod z online = načtení stránky znovu).
- Pravidla zabezpečení pro Firestore jsou v `firebase_pravidla.txt`.
- Online liga hraje jen Extraligu: tým z 1. ligy postoupí místo nejslabšího týmu počítače (jen před spuštěním sezóny).
- Pod týmy, které řídí člověk, je jeho herní jméno s ikonkou (řádek tabulky se nezvětší).
- Funkce v `online.js` přejmenovány (`olVyber`, `olOdejdi`, `olAplikuj`), aby nekolidovaly se starým Online soubojem.
- Živý zápas dvou kamarádů (online.js, část ŽIVÝ ZÁPAS): oba potvrdí tlačítko Chci hrát živě, ve 20:00 se spojí přes PeerJS. Domácí hraje 3D zápas ve dvou, kamarád vidí video a jeho ovládání chodí jako druhý ovladač. Výsledek se uloží do s.ol.live a kolo ho použije místo simulace. Když se nespojí do 20:15 (nebo zápas nedohrají do 21:15), odsimuluje se.
- Férovost živého zápasu: hra průběžně měří zpoždění ke kamarádovi (ping) a o stejnou dobu (cesta tam a zpět + 80 ms, 60–450 ms) zdrží klávesnici i ovladač domácího.
- Online výběr týmu: přepínač se šipkami (klik, šipky/A D na klávesnici, Enter). Obsazený tým je šedý s nápisem „obsazeno: jméno“. Dokud je otevřené online okno, hlavní menu pod ním nereaguje na klávesy (MM.k2).
- V seznamu lig je u každé ligy tlačítko Smazat (zakladatel) nebo Opustit (člen; jeho tým převezme počítač). Pravidla Firebase povolují členovi odebrat ze seznamu členů jen sebe.
- Online vzhled: poznámka o týmech kamarádů je nad trhem hráčů (ne uvnitř rozložení), jmenovka se nedává doprostřed věty („X versus Y“), panel Kamarádi a nabídky má stejný styl a zvětšení jako trh hráčů (olPanFit). V online lize je v levém menu tlačítko Hlavní menu.
- Nabídky kamarádům jsou v Trzích a nabídkách (zvláštní panel Kamarádi a nabídky zrušen). Týmy kamarádů jsou v přepínači týmů trhu, u nich se místo verdiktu počítače posílá nabídka (submitUserTrade → olOfferNew), Vyjednávat je schované. Nabídky s kamarády jsou nad trhem (olNabHtml), počet příchozích je u položky Trhy a nabídky. Otevřený trh zůstane otevřený i po změně od kamaráda (olView).
- Telefon a iPad: v hlavičce je `<script src="mobil.js"></script>`. Na mobilu (iPhone, iPad, Android) mobil.js při načítání obrázků mění `loga/X.png` na `loga_m/X.png` pro 18 log větších než 1024 bodů (loga_m = zmenšené kopie, max. 1024). Důvod: loga/hostivar.png má 8000×7132 (228 MB v paměti) a iPad/iPhone hned po otevření spadl. Na PC se nic nemění.
- Online: změna herního jména (odkaz „změnit jméno“ v online okně, přepíše se i ve všech ligách), kopírování pozvánky má náhradní způsob, když prohlížeč nepustí schránku. Chyby v online režimu se ukážou v červeném rámečku (olChyba), načítání má časové limity (olCas).
- Online zprávy: přijetí, odmítnutí, zrušení i neplatnost nabídky (a nová nabídka) se uloží do s.ol.ozn[uid] (olOzn). Kamarádovi se ukážou v okně „Zprávy z ligy“, jakmile ligu otevře nebo přijde změna (olOznUkaz), po OK se smažou (olOznOk). Neplatná nabídka (hráč už v týmu není, chybí peníze) se při přijetí smaže a odesílatel dostane zprávu.
## Telefon, aplikace a protinabídka
- `dotyk.js` (nový): na dotyku tlačítka STŘELA (podržet = nabít), PŘIHR./PŘEPNI, VYSOKÁ, SPRINT, KLIČKA ◀ ▶; jízda tahem prstu zůstává. Gesta pro akce se při tlačítkách vypnou (ne v tréninku a All-Star). Během hry se lišta Pauza/Zvuk/Dosimulovat schová, místo ní ⏸ v rohu.
- `sezona_3d.html`: `<script src="dotyk.js">` za online.js; v hlavičce manifest a ikony; návod dole na dotyku „táhni prstem = jízda · akce na tlačítkách“.
- `arc3d.js`: `MOB` (telefon/iPad) -> automaticky nízká kvalita, bez vyhlazování hran, menší helmy (na nízké kvalitě) a dresové kresby (KA 2). PC beze změny.
- `mobil.js`: registrace `sw.js`; na telefonu jen na šířku (výzva „Otoč telefon na šířku“).
- `manifest.json`, `sw.js`, `ikona192.png`, `ikona512.png` (nové): instalace na plochu, celá obrazovka, hra jde i bez internetu.
- `online.js`: tlačítko Protinabídka u příchozí nabídky (`olProti`), odeslání smaže původní nabídku a kamarádovi přijde zpráva 🔁.
## Brankáři a zkušební vzhled hráčů
- `arc3d.js` updateFigs: brankář se ve 3D natáčí vždy k míčku (max. ±75° do stran, nikdy zády ke hřišti); při oslavách a nástupu původní směr. Herní logika beze změny.
- `arc3d.js` NOVY (jen s `?novy=1` v adrese): nízký tenký límec, výstřih do V, kulatější ramena, hlubší záhyby (FOLD2), teplejší obličej. Bez parametru se nic nemění.- Brankáři: `sezona_3d.html` arcMoveGoalie vykrývá úhel (g.xo až 24 jednotek ven proti míčku, při ostrém úhlu/za brankou zpět, při letící střele drží); `arc3d.js` rozklek při útočníkovi s míčkem těsně před brankou a schování míčku do lapačky u hrudi (vyrážečka ji přikryje).
- Záznam: nový `zaznam.js` (načten za `dotyk.js`). V pauze položka ZÁZNAM · 30 S ZPĚT (`ARC_MENU` + `arcMenuAct` + kreslení v `arcDrawPause`) přehraje posledních 30 s s lištou: stop, ±5 s, po snímku, rychlost 0,25–2×, posuvník, Zpět. Po zavření se zápas vrátí přesně do pauzy. `arc3d.js`: při záznamu bez dojezdu ke gólu a bez nápisu o přeskočení.
- Záznam a ovladač: LT/RT přetáčení, X přepíná kameru (8 pohledů; výchozí = herní kamera). `arc3d.js` repShot: při záznamu bere kameru z `zzKamera`.
- Hrát teď / Nájezdy, výběr stran (`arc3d.js` mmPick): ovladače začínají uprostřed, pákou do strany si hráč vybere stranu, na obsazenou stranu skočit nejde (ovladač se jen zatřese), zpět doprostřed opačným směrem. Potvrdit jde jen ze strany. Ovladače jsou menší. Dotyk beze změny.
## Be a Pro – nový průvodce založení kariéry
- `menu.js` (bpWiz, bpTvor, bpTym, bpHrac, bpPotv): okno Be a Pro je obrazovka nové nabídky. Vytvořit vlastního = karta hráče (OVR, pozice, fotka, jméno, vlastnosti, role) + formulář (jméno s 🎲 náhodným jménem, pozice, typ, věk, startovní tým, posuvníky vlastností). Vybrat existujícího = stejný výběr jako v tréninku (tým → hráč s 3D postavami → potvrzení s věkem a rolí). Ovládání myší, dotykem, šipkami/Enter/Esc/Tab i ovladačem (páka, A, B, Start, LB/RB).
- `menu.css`: styly `.bp-*`. `arc3d.js`: před prvním spuštěním `window.bapWizRender = bpWiz`.
- `sezona_3d.html` beze změny: stav `window.__bw`, bapWizSet/bapWizAttr/bapWizPhoto/bapWizGo/bapStart (uložení do `db.bap`, hodnocení, role) zůstávají stejné; staré `bapWizRender` se jen nepoužívá.

## Výběr hráčů: načítání, postoje a pohyb
- `arc3d.js` mmStage / mmNcKrok: řada hráčů (Be a Pro, Trénink, All-Star) se ukáže, až když mají všichni obličej, dres i logo; do té doby běží načítací obrazovka s počtem hráčů (nejdéle 25 s). mmChystej začne tým chystat už na výběru týmu. Fronta obličejů (faceJede, hotN) bere první ty, které jsou potřeba teď.
- `arc3d.js` ACTS.post0 až post4: pět postojů s hokejkou, lehké pohupování, rozhlížení a občasný pohyb (poklepání, helma, zamávání, protažení, kvedlání). Použito v `menu.js` a `allstar.js`. Zápas beze změny.
- Ruce: `arc3d.js` loket / vTrupu: když by loket nebo předloktí šly skrz trup, loket se vytočí ven; ruka ani úchop nikdy nejsou uvnitř těla (bodyOut). Platí pro všechny postavy kromě brankářů: zápas, nabídka, All-Star, galavečer. Postoj post4 používá stejný základ jako hráč v zápase.
## All-Star: velký úvod
- `allstar_uvod.js` (nový, načten za `allstar_show.js`): obraz (auKresli) i zvuk (auHudba) úvodu, časy v objektu AU. `menu.js` uvod("as") ho jen spouští; starý All-Star úvod a uvodZvuk odstraněny. Přeskočení zvuk plynule ztlumí. Počet soutěží se bere z AS_SOUTEZE.
- `allstar_uvod.js`: pojistka zvuku (když se zvuk zasekne, do 2 vteřin se sám založí znovu, platí i pro hudbu). `arc3d.js` trimFaces: na začátku zápasu se zahodí nedokončená fronta obličejů z nabídky.
- `arc3d.js` mmStart: načítání zápasu počká na obličeje (nejvýš 12 s).
## Střela podle videa
- `arc3d.js` SHOT_W / SHOT_S / SHOT_Q + shotClip: pohyb převzatý ze snímků dvou videí. Nabitá střela (nápřah): hůl přes zadní rameno, ruce u sebe pod hlavou, kopnutí zadní nohy, nízké protažení v předklonu. Rychlá střela a přihrávka (menší): švih zápěstím, ruce a hůl natažené k bráně, výpad zadní nohy. Protažení dobíhá v 3D i po skončení švihu ze hry. Za běhu se mění jen horní polovina těla. Herní logika (kdy míček odletí) beze změny; platí pro hráče i počítač.
- Nápřah: horní ruka zůstává před hrudníkem (SHOT_W), ruce se při nápřahu sjedou jen na 24 cm, paže se nekříží.
## Záznam a míření
- `zaznam.js` pad(): LT/RT přetáčí plynule podle síly stisku (0,1× až 6×), funguje i u ovladačů, které posílají spouště jako osy.
- `sezona_3d.html` arcAimY / arcShootAt / arcShootDir / arcPad: páka doleva = levá tyč z pohledu střelce na obou stranách hřiště; šikmé švihnutí pravou pákou stačí asi 18°; mířená střela má menší rozptyl. `arc3d.js` updateMarkers: krátký žlutý kroužek u tyče, kam se mířilo.
## Brankář podle videa
- `arc3d.js` goalie(): hlubší postoj s předklonem, nohy široko a kolena k sobě, lapačka a vyrážečka u stehen; v motýlkovi ruce široko do stran (i při nízké střele doprostřed); vstávání z motýlka přes jednu nohu (f.rc). Tělo po gólu zůstává čelem do hřiště, hlava vždy sleduje míček (i za sebou) a při blízkém míčku se dívá dolů.
- Lapačka podle fotek (trapper): vysoký tvar s rovnou palcovou stranou, síťový košíček mezi palcem a prsty, rovná manžeta se značkou (trapLogo, destička na kosti ruky), polstrovaný hřbet, šněrovaný lem. Nová kost `lap` (prsty lapačky) + trapClose: při chycení míčku se lapačka zaklapne. setBone("haL") nese kost lap s sebou, takže jinde se nic nemění.
## Běh pozadu, chytání, míření (logika na přání)
- `arc3d.js` arcBackDir / arcXSpr (BĚH POZPÁTKU): dokud hráč drží LT (klávesa B), zůstává otočený, i když stojí; sprint pozadu = poloviční zrychlení. Animace: f.bw = backpedal (kratší rychlé krůčky, níž v kolenou, mírný předklon), sprint pozadu bez držení hole jednou rukou (readState.bk).
- `sezona_3d.html` zákroky brankářů: chycený a podržený míček 50–90 % zákroků (podle rychlosti a místa) místo 30 %; vyražený míček letí ostře do strany do rohu. Počítač po dorážce střílí pomaleji (0,22 s, menší četnost) – žádné spamování střel před brankou. Platí všude (zápas, All-Star, nájezdy, trénink).
- `sezona_3d.html` arcFlickSide / arcAimY: míření pravou pákou je plynulé podle úhlu švihnutí (rovně = roh vybere hra, do strany postupně až k tyči), levou pákou také plynule; mířená střela má rozptyl jen asi ±1 bod.
- `arc3d.js` mmPick / sides: výběr strany jako v NHL – každý ovladač má vlastní řádek (1. hráč nahoře, pod ním počítač nebo 2. hráč) a jezdí po něm doleva (hosté), doprava (domácí) nebo stojí uprostřed.
## Tabule, karta gólu, chytání podle brankáře, tyč a gól bez efektů
- `sezona_3d.html` horní tabule a arcDrawGoalCard: přepsané do stylu menu Hrát teď (ploché dlaždice, barva týmu, bílé čipy skóre, Bebas/Oswald, proužek uběhlé třetiny; karta střelce s řádkem statistik jako v menu). Záloha před úpravou ve scratchpadu.
- `sezona_3d.html` zákroky: podržení závisí na kvalitě brankáře (horšímu vypadává častěji) a straně – na lapačku chytá, na vyrážečku dobrý brankář vyrazí 80 % (horší víc); do břicha a mezi ruku a tělo chytá.
- `sezona_3d.html` + `arc3d.js` tyč/břevno: žádný nápis TYČ!/BŘEVNO! ani jiskry, zůstává cinknutí a otřes.
- `sezona_3d.html` gól: bez ohňostroje, jisker, kruhů, záblesku a otřesu; zůstává zvuk, vlnění sítě, oslava a karta střelce.
- `sezona_3d.html` horní tabule = návrh B (šikmý střed): ploché šikmé dlaždice v barvě týmu (logo v kruhu, bílé logo dostane tmavý kruh, zkratka, SOG, skóre), uprostřed černý šestiúhelník se žlutou linkou, třetinou a časem.
- `sezona_3d.html` arcDrawGoalCard = návrh 3: velké průhledné číslo dresu v barvě týmu, fotka přes něj, GÓL!, velké jméno, čipy ZÁPASY / GÓLY / ASISTENCE.
- `allstar.js` (CSS před mobilním řádkem): karta hráče nahoře je asi dvakrát větší ve stylu tabule (fotka na barvě týmu, velké jméno, černý šikmý blok s výsledkem a žlutou linkou), průběžné pořadí vpravo větší (řádky 40 px). Mobilní úpravy na konci stylu.
- `sezona_3d.html` tabule B: ve 3D bez černého pruhu kolem; loga bez kruhu, velká a do ztracena ve vnějším šikmém rohu dlaždice (bílé logo u bílého dresu dostane tmavou dlaždici).
- `arc3d.js` mmNacti: každý mód má vlastní načítání. All-Star = zlatý nápis ALL-STAR GAME a karty hráčů (tvůj hráč větší a první), Ball Ones = oranžový nápis, tvoji tři útočníci proti brankáři. Zápas a nájezdy dál tým proti týmu.

## Načítání All-Star a Ball Ones, Pavel Křivan, Bedrwood Studio, fotka mistrů
- **Tabule:** měřítko Z = 1,32; Plzeň má světle šedou dlaždici (`#d4d9e0`).
- **Načítání All-Star / Ball Ones:** místo karet hráčů se prolínají záběry z minulé hry v tom módu (`mmLdCap` v `arc3d.js` během hry uloží až 4 malé snímky 3D obrazu, v `localStorage` `hk_ld_as` / `hk_ld_ones`, nejvýš 6). Napoprvé je animovaná hvězda / „3 × 1“.
- **Pavel Křivan** (`KRIVAN`, `krivanFig` v `arc3d.js`): moderátor Bedrwood Studia, vždy v obleku s mikrofonem Bedrwood (`arcMic`). Obličej se dělá z fotky `hraci/pavel krivan.png` stejně jako hráčům, vlasy jsou nastavené krátké (`hairFix`, protože na fotce má čepici).
  - All-Star: dělá rozhovory místo „Reportéra“ (`allstar.js`).
  - Galavečer: moderuje (`G.H` v `galavecer.js`), v ruce drží mikrofon (`galavecer_pohyb.js`), v titulcích je „Pavel Křivan · moderátor“.
- **Bedrwood Studio:** vysílací kanál vedle Míček TV (logo `loga/bedrwood.webp` ve štítku vpravo nahoře).
- **Předzápasový záběr „kam“** (asi v každém třetím zápase): Pavel na tribuně u moderní kamery Bedrwood na stativu (`bwKamera`). Nastavuje ji, zamává do vysílací kamery a pak je pohled přes hledáček (rámeček, REC, časový kód). Diváci kolem kamery se na chvíli skryjí.
- **Po finále** (`ARC_CUP_T` má 6. část): po společné fotce se fotí trojice a dvojice. Před nimi stojí na zemi nízká černá cedule „MISTR ČESKÉ REPUBLIKY“ se sezónou, znakem a sponzory a před ní velký pohár za finále. Pohár za základní část je tam jen tehdy, když ji mistr vyhrál (`A.cup.zc`). Hráči jsou v předklonu s medailemi nebo se objímají, brankář stojí normálně (ne v postoji).
  - Nové pózy: `foto`, `medaile`, `objim`.