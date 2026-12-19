/* =====================================================================
   OVLÁDÁNÍ: obrázková nápověda (Xbox, PlayStation, klávesnice, telefon)
   a podpora ovladačů PlayStation. Soubor se načítá před arc3d.js.
   ovlOpen(záložka) = otevře nápovědu, ovlPS() = hraje se na PlayStation ovladači?
   Texty a šipky: OVL_PAD (ovladače), OVL_K1 a OVL_K2 (klávesnice), OVL_TEL (telefon).
   ===================================================================== */

/* ---------- ovladače PlayStation ---------- */
const OVL = { el: null, tab: "", tabs: [], blk: false, prev: {}, yz: ["Y", "Z"], ps: false };
const ovlJePS = id => /054c|playstation|dualsense|dualshock|wireless controller/i.test(id || "") && !/xbox|xinput|045e/i.test(id || "");
{
    const raw = navigator.getGamepads ? navigator.getGamepads.bind(navigator) : () => [];
    OVL.raw = raw;
    const Z = { pressed: false, touched: false, value: 0 }, tl = (g, i) => g.buttons[i] || Z, os = v => v > 0.5 ? { pressed: true, touched: true, value: 1 } : Z;
    // Prohlížeč, který ovladač nezná, posílá tlačítka v jiném pořadí: 0 □, 1 ✕, 2 ○, 3 △, pravá páka na osách 2 a 5, šipky na ose 9.
    const prevod = g => {
        if (g.mapping === "standard" || !ovlJePS(g.id) || g.buttons.length < 13) return g;
        const a = g.axes, h = a.length > 9 ? a[9] : 9, s = h >= -1.05 && h <= 1.05 ? Math.round((h + 1) * 3.5) : -1, sm = l => s >= 0 && l.includes(s) ? 1 : 0, x = a.length > 9 ? 0 : a[6] || 0, y = a.length > 9 ? 0 : a[7] || 0;
        const D = [sm([7, 0, 1]) || -y, sm([3, 4, 5]) || y, sm([5, 6, 7]) || -x, sm([1, 2, 3]) || x];
        return { index: g.index, id: g.id, connected: g.connected, timestamp: g.timestamp, mapping: "standard", vibrationActuator: g.vibrationActuator, axes: [a[0] || 0, a[1] || 0, a[2] || 0, (a.length > 5 ? a[5] : a[3]) || 0],
            buttons: [tl(g, 1), tl(g, 2), tl(g, 0), tl(g, 3), tl(g, 4), tl(g, 5), tl(g, 6), tl(g, 7), tl(g, 8), tl(g, 9), tl(g, 10), tl(g, 11), os(D[0]), os(D[1]), os(D[2]), os(D[3]), tl(g, 12)] };
    };
    const drzi = g => g.buttons.some(b => b.pressed || b.value > 0.5) || g.axes.slice(0, 4).some(v => Math.abs(v) > 0.6), klid = g => ({ index: g.index, id: g.id, connected: true, timestamp: g.timestamp, mapping: "standard", axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => Z) });
    OVL.pads = () => { try { return [...OVL.raw()].map(g => g && g.connected ? prevod(g) : g); } catch (e) { return []; } };
    // Když je nápověda otevřená, hra ovladač vidí v klidu. Po zavření se čeká, až hráč tlačítka pustí.
    if (navigator.getGamepads) navigator.getGamepads = function () {
        const l = OVL.pads(); if (OVL.blk && !OVL.el && !l.some(g => g && g.connected && drzi(g))) OVL.blk = false;
        return OVL.blk ? l.map(g => g && g.connected ? klid(g) : g) : l;
    };
}
function ovlPS() { return OVL.ps; }

/* ---------- značky tlačítek ve hře: A B X Y, RB, RT → ✕ ○ □ △, R1, R2 ---------- */
const OVL_ZN = { A: "✕", B: "○", X: "□", Y: "△", RB: "R1", RT: "R2", LB: "L1", LT: "L2" };
function ovlText(s) { return s.replace(/\b(RT|RB|LT|LB)\b/g, m => OVL_ZN[m]).replace(/(^|[\s(·/+])([ABXY])(?=$|\s*[:=+/]|\s(?:potvrd|nebo|pokra|přesk|se připojí|začít|týmy|playst|zpět))/g, (m, a, b) => a + OVL_ZN[b]).replace(/(tlačítkem |páka a )A\b/g, "$1✕"); }
{
    let ft = null;
    const prepis = () => {
        const l = OVL.pads().filter(g => g && g.connected); OVL.ps = l.length > 0 && ovlJePS(l[0].id); if (!OVL.ps) return;
        if (!ft) { const P = CanvasRenderingContext2D.prototype; ft = P.fillText; P.fillText = function (t, ...a) { if (OVL.ps && typeof t === "string" && t.length > 8 && /[=·/]|RB|RT/.test(t)) t = ovlText(t); return ft.call(this, t, ...a); }; }
        document.querySelectorAll("kbd").forEach(e => { if (e.closest("#ovl")) return; const t = e.textContent; if (OVL_ZN[t]) e.textContent = OVL_ZN[t]; });
        document.querySelectorAll("[data-hint],.as-tip,.oz-tip,.kar-tip,#arc-trh").forEach(e => { if (e.children.length || !/\b(A|B|X|Y|RB|RT|LB|LT)\b/.test(e.textContent)) return; const n = ovlText(e.textContent); if (n !== e.textContent) e.textContent = n; });
    };
    setInterval(prepis, 250);
}
try { navigator.keyboard.getLayoutMap().then(m => { OVL.yz = [(m.get("KeyY") || "Y").toUpperCase(), (m.get("KeyZ") || "Z").toUpperCase()]; }, () => { }); } catch (e) { }      // česká klávesnice má Y a Z prohozené

/* ---------- texty ----------
   barvy: j = jízda, s = střela, p = přihrávka, k = kličky, o = ostatní */
const OVL_B = { j: "#5cc8ff", s: "#ffc83d", p: "#4ade80", k: "#d49bff", o: "#dbe4f3", h1: "#5cc8ff", h2: "#ffa24d" };
const OVL_TX = {
    lt: ["j", "Běh pozpátku", ["držet"], [6]], lb: ["s", "Střela nahoru", ["držet a vystřelit"], [4]], ls: ["j", "Jízda", ["páka všemi směry"], []], l3: ["j", "Sprint", ["zmáčknout páku nebo držet"], [10, 11]], dp: ["o", "Pohyb v menu", ["dolů v tréninku: nový míček"], [12, 13, 14, 15]],
    st: ["o", "Pauza", [], [9]], rt: ["p", "Přihrávka", ["držet = prudší", "bez míčku přepne hráče"], [7]], rb: ["s", "Střela nahoru", ["držet a vystřelit"], [5]], y: ["k", "Naznačená střela", [], [3]], b: ["k", "Otočka", ["v menu zpět"], [1]], a: ["s", "Střela", ["bez míčku hit, v menu potvrdit"], [0]], x: ["k", "Míček mezi nohy", [], [2]],
    rs: ["s", "Střela a kličky", ["nahoru: střela, bez míčku hit", "dolů: buly a nápřah", "do stran: klička s míčkem"], []]
};
// m = kam šipka míří na obrázku ovladače (1075 × 772), y = výška popisku, v = šipka jde nejdřív svisle
const OVL_PAD = {
    xbox: { jm: "Xbox", z: { lt: "LT", lb: "LB", ls: "L", l3: "LS", dp: "✚", st: "☰", rt: "RT", rb: "RB", y: "Y", b: "B", a: "A", x: "X", rs: "R" }, c: { y: "#f5d442", b: "#ff5a5a", a: "#7ddc4f", x: "#4fb8f5" },
        L: [["lt", 320, 4, 44, 1], ["lb", 222, 40, 134], ["ls", 186, 158, 226], ["l3", 214, 246, 354], ["dp", 320, 408, 490]], R: [["rt", 750, 4, 44, 1], ["rb", 853, 40, 148], ["y", 852, 102, 226], ["b", 937, 200, 306], ["a", 853, 288, 392], ["x", 768, 222, 488, 1], ["rs", 700, 402, 580, 1]], st: [[619, 170], [619, -84]] },
    ps: { jm: "PlayStation", z: { lt: "L2", lb: "L1", ls: "L", l3: "L3", dp: "✚", st: "≡", rt: "R2", rb: "R1", y: "△", b: "○", a: "✕", x: "□", rs: "R" }, c: { y: "#5fe0b8", b: "#ff7d7d", a: "#86b6ff", x: "#f4a0d6" },
        L: [["lt", 215, -42, 44, 1], ["lb", 148, 44, 134], ["dp", 142, 204, 240], ["ls", 303, 392, 400], ["l3", 340, 470, 520]], R: [["rt", 860, -42, 44, 1], ["rb", 927, 44, 148], ["y", 886, 140, 226], ["b", 950, 224, 318], ["a", 886, 294, 400], ["x", 804, 250, 488, 1], ["rs", 720, 478, 580, 1]], st: [[760, 90], [760, -20], [712, -72]] }
};
// [klávesy, barva, nadpis, poznámky, kódy kláves, x šipky (nic = střed první klávesy)]
const OVL_K1 = { u: 62, x: 304, y: 236, num: 0,
    nah: [[["1"], "k", "Míček mezi nohy", [], ["Digit1"]], [["2"], "k", "Otočka", [], ["Digit2"]], [["3"], "k", "Naznačená střela", [], ["Digit3"]], [["E"], "j", "Sprint", ["zmáčknout nebo držet"], ["KeyE"]], [["R"], "o", "Nový míček", ["v tréninku"], ["KeyR"]], [["F", "Q"], "p", "Přihrávka", ["držet = prudší"], ["KeyF", "KeyQ"]], [["T"], "o", "Cvičení znovu", ["v tréninku"], ["KeyT"]], [["G"], "s", "Střela nahoru", [], ["KeyG"]]],
    dol: [[["Z"], "k", "Klička vlevo", [], ["KeyZ"]], [["X"], "s", "Nápřah", ["držet a pustit"], ["KeyX"]], [["C"], "k", "Klička vpravo", [], ["KeyC"]], [["V"], "o", "Kamera", [], ["KeyV"]], [["B"], "j", "Běh pozpátku", ["držet"], ["KeyB"]], [["Mezera"], "s", "Střela", ["bez míčku hit, buly"], ["Space"], 7.9], [["M"], "o", "Zvuk", [], ["KeyM"]]],
    L: [[["Esc"], "o", "Pauza", ["nebo P"], ["Escape", "KeyP"], 235], [["A"], "j", "Jízda", ["W A S D"], ["KeyW", "KeyA", "KeyS", "KeyD"], 420], [["Shift"], "p", "Přihrávka", ["bez míčku přepne hráče"], ["ShiftLeft"], 540]],
    R: [[["Enter"], "s", "Střela, hit", ["v menu potvrdit"], ["Enter"], 420], [["PShift"], "p", "Přihrávka", ["bez míčku přepne hráče"], ["ShiftRight"], 500], [["→"], "j", "Jízda", ["šipky, v menu výběr"], ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"], 590]]
};
const OVL_K2 = { u: 50, x: 287, y: 262, num: 1,
    nah: [[["1"], "h1", "Mezi nohy", [], ["Digit1"]], [["2"], "h1", "Otočka", [], ["Digit2"]], [["3"], "h1", "Naznačená", ["střela"], ["Digit3"]], [["E"], "h1", "Sprint", [], ["KeyE"]], [["F", "Q"], "h1", "Přihrávka", ["přepnout hráče"], ["KeyF", "KeyQ"]], [["G"], "h1", "Střela nahoru", [], ["KeyG"]], [["P"], "o", "Pauza", ["nebo Esc"], ["KeyP", "Escape"]], [["n7"], "h2", "Mezi nohy", [], ["Numpad7"]], [["n8"], "h2", "Otočka", [], ["Numpad8"]], [["n9"], "h2", "Naznačená", ["střela"], ["Numpad9"]]],
    dol: [[["Z"], "h1", "Klička vlevo", [], ["KeyZ"]], [["X"], "h1", "Nápřah", ["držet a pustit"], ["KeyX"]], [["C"], "h1", "Klička vpravo", [], ["KeyC"]], [["B"], "h1", "Pozpátku", ["držet"], ["KeyB"]], [["Mezera"], "h1", "Střela, hit", ["buly"], ["Space"], 9.2], [["PCtrl"], "h2", "Sprint", ["nebo Num 5"], ["ControlRight", "Numpad5"]], [["PShift"], "h2", "Přihrávka", ["nebo Num 1"], ["ShiftRight", "Numpad1", "Slash", "Period"], 13], [["↓"], "h2", "Jízda", ["šipky"], ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]], [["n2"], "h2", "Nápřah", ["držet a pustit"], ["Numpad2", "Quote"], 18.1], [["n."], "h2", "Pozpátku", ["držet"], ["NumpadDecimal"]]],
    L: [[["A"], "h1", "Jízda", ["W A S D"], ["KeyW", "KeyA", "KeyS", "KeyD"], 400], [["Shift"], "h1", "Přihrávka", ["bez míčku přepne hráče"], ["ShiftLeft"], 510]],
    R: [[["n6"], "h2", "Kličky", ["Num 4 a Num 6"], ["Numpad4", "Numpad6", "BracketLeft", "BracketRight"], 345], [["n3"], "h2", "Střela nahoru", ["nebo L"], ["Numpad3", "KeyL"], 428], [["nE"], "h2", "Střela, hit", ["nebo Enter, Num 0"], ["NumpadEnter", "Enter", "Numpad0"], 512]]
};
const OVL_TEL = [["Táhni prstem", "j", "Jízda", "hráč běží směrem tahu"], ["Podrž a pusť", "s", "Střela", "posuň prst do strany = roh, k brance = nahoru"], ["Klepni", "p", "Přihrávka", "na spoluhráče, bez míčku vypíchnutí"], ["Rychle švihni", "p", "Přihrávka do směru", "bez míčku hit do soupeře"], ["Boční ťuk při jízdě", "k", "Klička", "další kličky mají tlačítka vpravo"], ["Druhý prst", "j", "Sprint", "držet při jízdě"], ["Klepni při buly", "o", "Buly", "ve chvíli, kdy míček dopadne"]];

/* ---------- kreslení ---------- */
const ovlE = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
let _ovlM = null; function ovlSir(t, f) { const c = _ovlM || (_ovlM = document.createElement("canvas").getContext("2d")); c.font = f; return c.measureText(t).width; }
const OVL_TV = { "✕": "M-8 -8L8 8M8 -8L-8 8", "○": "M10 0A10 10 0 1 1 -10 0A10 10 0 1 1 10 0Z", "□": "M-8.500 -8.500H8.500V8.500H-8.500Z", "△": "M0 -10L10 8H-10Z" };
function ovlZnak(x, y, t, col, k) {      // značka tlačítka, x = levý okraj, y = střed
    const w = Math.max(38, ovlSir(t, "600 20px Oswald,sans-serif") + 20); return { w, s: `<g class="zn"><rect x="${x}" y="${y - 19}" width="${w}" height="38" rx="${k ? 9 : 19}" fill="#0c1830" stroke="${col}" stroke-width="2"/>${OVL_TV[t] ? `<path d="${OVL_TV[t]}" transform="translate(${x + w / 2} ${y})" fill="none" stroke="${col}" stroke-width="2.800" stroke-linejoin="round" stroke-linecap="round"/>` : `<text x="${x + w / 2}" y="${y + 7}" text-anchor="middle" font-size="20" font-weight="600" fill="${col}">${ovlE(t)}</text>`}</g>` };
}
function ovlCara(p, col) {      // tenká zalomená čára s hrotem u tlačítka; první bod = tlačítko
    const a = Math.atan2(p[0][1] - p[1][1], p[0][0] - p[1][0]), h = 13, q = d => (p[0][0] - Math.cos(a + d) * h).toFixed(1) + " " + (p[0][1] - Math.sin(a + d) * h).toFixed(1), l = "M" + p.map(i => i[0].toFixed(1) + " " + i[1].toFixed(1)).join("L"), v = `M${q(0.5)}L${p[0][0].toFixed(1)} ${p[0][1].toFixed(1)}L${q(-0.5)}`;
    return `<path class="st" d="${l}"/><path class="st" d="${v}"/><path class="ca" d="${l}" stroke="${col}"/><path class="ca" d="${v}" stroke="${col}"/>`;
}
const ovlNazev = k => k === "Z" ? OVL.yz[1] : k === "PShift" ? "Shift" : k === "PCtrl" ? "Ctrl" : k === "nE" ? "Num Enter" : /^n/.test(k) ? "Num " + k.slice(1).replace(".", ",") : k;
function ovlPopis(id, x, y, side, col, zn, t, sub, k) {      // popisek vedle šipky: side -1 vlevo, 1 vpravo, 0 na střed pod sebe
    if (!side) {
        let w = 0; const zs = zn.map(z => { const q = ovlZnak(0, 0, z, col, k); w += q.w + 6; return q.w; }); let cx = x - (w - 6) / 2; const s = zn.map((z, i) => { const r = ovlZnak(cx, y, z, col, k).s; cx += zs[i] + 6; return r; }).join("");
        return s + `<text x="${x}" y="${y + 45}" text-anchor="middle" font-size="21" font-weight="600" fill="#fff">${ovlE(t)}</text>` + sub.map((q, i) => `<text x="${x}" y="${y + 67 + i * 19}" text-anchor="middle" font-size="16" fill="#b8c6dc">${ovlE(q)}</text>`).join("");
    }
    const z0 = ovlZnak(0, 0, zn[0], col, k), z = ovlZnak(side < 0 ? x - z0.w : x, y, zn[0], col, k), tx = side < 0 ? x - z0.w - 11 : x + z0.w + 11, an = side < 0 ? "end" : "start";
    return z.s + `<text x="${tx}" y="${y + 9}" text-anchor="${an}" font-size="27" font-weight="600" fill="#fff">${ovlE(t)}</text>` + sub.map((q, i) => `<text x="${x}" y="${y + 41 + i * 23}" text-anchor="${an}" font-size="19" fill="#b8c6dc">${ovlE(q)}</text>`).join("");
}
function ovlPSsvg() {      // ovladač PlayStation, stejné rozměry jako fotka Xboxu (1075 × 772)
    const sy = (x, y, d, c) => `<circle cx="${x}" cy="${y}" r="29" fill="url(#oB)" stroke="#aab2c0" stroke-width="1.500"/><path d="${d}" transform="translate(${x} ${y})" fill="none" stroke="${c}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>`;
    const pk = x => `<circle cx="${x}" cy="405" r="76" fill="#0a0c11"/><circle cx="${x}" cy="405" r="75" fill="none" stroke="#3b404c" stroke-width="2"/><ellipse cx="${x}" cy="416" rx="60" ry="58" fill="#050609"/><circle cx="${x}" cy="400" r="57" fill="url(#oP)"/><circle cx="${x}" cy="400" r="56" fill="none" stroke="#565c69" stroke-width="5" stroke-dasharray="3 3.500" opacity=".55"/><circle cx="${x}" cy="398" r="43" fill="url(#oS)" stroke="#14161c" stroke-width="2"/>`;
    const si = (r, d) => `<g transform="translate(215 215) rotate(${r})"><path d="M-21 -70Q-21 -76 -15 -76H15Q21 -76 21 -70V-38L0 -15L-21 -38Z" fill="url(#oB)" stroke="#aab2c0" stroke-width="1.500"/><path d="M0 -63l8 12h-16z" fill="#8b94a5"/></g>`;
    const tri = z => `<g${z ? ' transform="translate(1075 0) scale(-1 1)"' : ""}><path d="M150 18C152 -26 178 -46 222 -46C268 -46 292 -32 298 4L300 40L146 52Z" fill="url(#oT)" stroke="#0a0c11" stroke-width="2"/><path d="M122 74C134 36 168 26 232 22C282 19 312 24 322 44L326 64L130 98Z" fill="url(#oT)" stroke="#0a0c11" stroke-width="2"/><path d="M160 46C190 34 260 28 304 34" fill="none" stroke="#6b7280" stroke-width="2" opacity=".7"/></g>`;
    return `<defs><linearGradient id="oA" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbfcfe"/><stop offset=".55" stop-color="#e4e8ef"/><stop offset="1" stop-color="#aeb6c5"/></linearGradient><linearGradient id="oB" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#d3d9e3"/></linearGradient><linearGradient id="oT" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a505d"/><stop offset="1" stop-color="#16181f"/></linearGradient><linearGradient id="oC" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b2f39"/><stop offset="1" stop-color="#0e1015"/></linearGradient><radialGradient id="oP" cx=".5" cy=".3" r=".8"><stop offset="0" stop-color="#5a606e"/><stop offset="1" stop-color="#15171d"/></radialGradient><radialGradient id="oS" cx=".5" cy=".75" r=".9"><stop offset="0" stop-color="#4b505d"/><stop offset="1" stop-color="#1c1f27"/></radialGradient><radialGradient id="oG" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#000" stop-opacity=".16"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient></defs>
        ${tri(0)}${tri(1)}<path d="M235 58C330 44 745 44 840 58C905 68 940 96 957 150C1005 300 1062 470 1069 620C1073 722 1014 770 954 752C898 735 872 652 838 586C815 541 790 526 745 526H330C285 526 260 541 237 586C203 652 177 735 121 752C61 770 2 722 6 620C13 470 70 300 118 150C135 96 170 68 235 58Z" fill="url(#oA)" stroke="#8d96a7" stroke-width="2"/>
        <path d="M22 560C20 660 60 745 118 734C160 722 185 655 215 596M1053 560C1055 660 1015 745 957 734C915 722 890 655 860 596" fill="none" stroke="#8d96a7" stroke-width="10" opacity=".35" stroke-linecap="round"/>
        <path d="M336 256H739C764 300 834 322 846 392C856 462 852 560 826 566C806 538 786 526 745 526H330C289 526 269 538 249 566C223 560 219 462 229 392C241 322 311 300 336 256Z" fill="url(#oC)" stroke="#05060a" stroke-width="2"/>
        <path d="M344 60C420 50 655 50 731 60Q742 62 741 74L728 236Q726 254 708 254H367Q349 254 347 236L334 74Q333 62 344 60Z" fill="#eef1f6" stroke="#5aa8ff" stroke-width="4"/><path d="M350 66C425 57 650 57 725 66Q735 68 734 78L722 232Q720 247 704 247H371Q355 247 353 232L341 78Q340 68 350 66Z" fill="url(#oB)" stroke="#b8c0ce" stroke-width="1.500"/>
        <circle cx="215" cy="215" r="104" fill="url(#oG)"/><circle cx="860" cy="215" r="112" fill="url(#oG)"/>${si(0)}${si(90)}${si(180)}${si(270)}
        ${sy(860, 153, "M0 -13L13 10H-13Z", "#2fb58c")}${sy(922, 215, "M13 0A13 13 0 1 1 -13 0A13 13 0 1 1 13 0Z", "#e0524f")}${sy(860, 277, "M-10 -10L10 10M10 -10L-10 10", "#4f86d9")}${sy(798, 215, "M-11 -11H11V11H-11Z", "#cf6fae")}
        <rect x="306" y="92" width="17" height="38" rx="8.500" fill="url(#oB)" stroke="#9aa3b3"/><rect x="752" y="92" width="17" height="38" rx="8.500" fill="url(#oB)" stroke="#9aa3b3"/>${pk(372)}${pk(703)}
        <g fill="#05060a" stroke="#4b505d" stroke-width="2"><circle cx="537.500" cy="404" r="25"/><rect x="516" y="458" width="43" height="13" rx="6.500"/></g><g fill="#3a3f4b">${[-30, -18, -6, 6, 18, 30].map(x => `<circle cx="${537.5 + x}" cy="290" r="3"/><circle cx="${537.5 + x}" cy="302" r="3"/>`).join("")}</g>`;
}
function ovlPadObr(k) { return k === "ps" ? ovlPSsvg() : '<image href="img/ovladac_xbox.png" width="1075" height="772"/>'; }
function ovlPadSvg(k) {
    const P = OVL_PAD[k], S = (x, y) => [370 + 0.8 * x, 130 + 0.8 * y]; let s = `<g transform="translate(370 130) scale(.8)">${ovlPadObr(k)}</g>`;
    [["L", -1, 330], ["R", 1, 1270]].forEach(([o, d, x]) => P[o].forEach(([id, px, py, y, v]) => {
        const T = OVL_TX[id], t = S(px, py), c = P.c[id] || OVL_B[T[0]], e = [x - d * 12, y], dy = Math.abs(y - t[1]), sg = y > t[1] ? 1 : -1, r = v ? Math.min(22, dy) : dy;
        const p = v ? [t, [t[0], y - sg * r], [t[0] + d * r, y], e] : [t, [t[0] + d * dy, y], e]; s += `<g class="po" data-g="${T[3].join(" ")}" data-k="${id}">${ovlCara(p, c)}${ovlPopis(id, x, y, d, c, [P.z[id]], T[1], T[2])}</g>`;
    }));
    const st = P.st.map(q => S(q[0], q[1])), e = st[st.length - 1], c = OVL_B.o, zw = ovlZnak(0, 0, P.z.st, c).w, w = zw + 10 + ovlSir("Pauza", "600 25px Oswald,sans-serif"); s += `<g class="po" data-g="9" data-k="st">${ovlCara(st, c)}${ovlZnak(e[0] - w / 2, e[1] - 28, P.z.st, c).s}<text x="${e[0] - w / 2 + zw + 10}" y="${e[1] - 19}" font-size="25" font-weight="600" fill="#fff">Pauza</text></g>`;
    return `<svg viewBox="0 0 1600 780" preserveAspectRatio="xMidYMid meet">${s}</svg>`;
}
function ovlKlavesy(num) {      // [název, kód, sloupec, řada, šířka, tmavá, výška]
    const K = [], rada = (r, x, l) => l.forEach(q => { const [n, c, w, d] = q; if (n !== null) K.push([n, c, x, r, w || 1, d || 0, 1]); x += w || 1; });
    rada(0, 0, [["Esc", "Escape", 1, 1], [null, "", 0.5], ["F1", "F1"], ["F2", "F2"], ["F3", "F3"], ["F4", "F4"], [null, "", 0.5], ["F5", "F5", 1, 1], ["F6", "F6", 1, 1], ["F7", "F7", 1, 1], ["F8", "F8", 1, 1], [null, "", 0.5], ["F9", "F9"], ["F10", "F10"], ["F11", "F11"], ["F12", "F12"]]);
    rada(1, 0, [["~", "Backquote", 1, 1], ..."1234567890".split("").map(d => [d, "Digit" + d]), ["-", "Minus"], ["=", "Equal"], ["← Back", "Backspace", 2, 1], ["Del", "Delete", 1, 1]]);
    rada(2, 0, [["Tab", "Tab", 1.5, 1], ..."QWERTYUIOP".split("").map(d => [d === "Y" ? OVL.yz[0] : d, "Key" + d]), ["[", "BracketLeft"], ["]", "BracketRight"], ["\\", "Backslash", 1.5], ["PgUp", "PageUp", 1, 1]]);
    rada(3, 0, [["Caps", "CapsLock", 1.75, 1], ..."ASDFGHJKL".split("").map(d => [d, "Key" + d]), [";", "Semicolon"], ["'", "Quote"], ["Enter", "Enter", 2.25, 1], ["PgDn", "PageDown", 1, 1]]);
    rada(4, 0, [["⇧ Shift", "ShiftLeft", 2.25, 1], ..."ZXCVBNM".split("").map(d => [d === "Z" ? OVL.yz[1] : d, "Key" + d]), [",", "Comma"], [".", "Period"], ["/", "Slash"], ["⇧ Shift", "ShiftRight", 1.75, 1], ["↑", "ArrowUp", 1, 1], ["End", "End", 1, 1]]);
    rada(5, 0, [["Ctrl", "ControlLeft", 1.25, 1], ["Win", "MetaLeft", 1.25, 1], ["Alt", "AltLeft", 1.25, 1], ["", "Space", 6.25], ["Alt", "AltRight", 1, 1], ["Fn", "Fn", 1, 1], ["Ctrl", "ControlRight", 1, 1], ["←", "ArrowLeft", 1, 1], ["↓", "ArrowDown", 1, 1], ["→", "ArrowRight", 1, 1]]);
    if (num) { rada(1, 16.5, [["Num", "NumLock", 1, 1], ["/", "NumpadDivide", 1, 1], ["*", "NumpadMultiply", 1, 1], ["-", "NumpadSubtract", 1, 1]]); [["789", 2], ["456", 3], ["123", 4]].forEach(([t, r]) => rada(r, 16.5, t.split("").map(d => [d, "Numpad" + d]))); rada(5, 16.5, [["0", "Numpad0", 2], [",", "NumpadDecimal"]]); K.push(["+", "NumpadAdd", 19.5, 2, 1, 1, 2], ["Ent", "NumpadEnter", 19.5, 4, 1, 1, 2]); }
    return K;
}
const ovlVse = D => [...D.nah, ...D.dol, ...D.L, ...D.R];
function ovlKlObr(D) {
    const { u, x: X, y: Y, num } = D, bar = {}; ovlVse(D).forEach(q => q[4].forEach(c => { bar[c] = OVL_B[q[1]]; })); const W = (num ? 20.5 : 16) * u, H = 6 * u, p = u * 0.24;
    let s = `<defs><linearGradient id="kC" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2c2f37"/><stop offset="1" stop-color="#0d0e12"/></linearGradient><linearGradient id="kW" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#dfe3ea"/></linearGradient><linearGradient id="kT" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a4e59"/><stop offset="1" stop-color="#343741"/></linearGradient><radialGradient id="kK" cx=".4" cy=".3" r=".8"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#8e95a3"/></radialGradient></defs><rect x="${X - p}" y="${Y - p}" width="${W + 2 * p}" height="${H + 2 * p + 5}" rx="${u * 0.3}" fill="#05060a"/><rect x="${X - p}" y="${Y - p}" width="${W + 2 * p}" height="${H + 2 * p}" rx="${u * 0.3}" fill="url(#kC)" stroke="#4a4f5c" stroke-width="1.500"/>`;
    s += `<circle cx="${X + 15.5 * u}" cy="${Y + u / 2}" r="${u * 0.4}" fill="#0a0b0f"/><circle cx="${X + 15.5 * u}" cy="${Y + u / 2 - 1}" r="${u * 0.35}" fill="url(#kK)"/>`;
    ovlKlavesy(num).forEach(([n, c, kx, r, w, d, h]) => {
        const b = bar[c], x = X + kx * u + 1.5, y = Y + r * u + 1.5, ww = w * u - 3, hh = h * u - 3, fs = n.length > 1 ? u * 0.235 : u * 0.33;
        s += `<g class="kl${b ? " ak" : ""}" data-c="${c}"><rect x="${x}" y="${y}" width="${ww}" height="${hh}" rx="${u * 0.12}" fill="${b ? b : d ? "#1c1e25" : "#a9afbb"}"/><rect x="${x + u * 0.07}" y="${y + u * 0.03}" width="${ww - u * 0.14}" height="${hh - u * 0.16}" rx="${u * 0.1}" fill="url(#${d ? "kT" : "kW"})"/>${b ? `<rect x="${x + u * 0.07}" y="${y + u * 0.03}" width="${ww - u * 0.14}" height="${hh - u * 0.16}" rx="${u * 0.1}" fill="${b}" opacity="${d ? 0.5 : 0.62}"/>` : ""}<text x="${x + u * 0.19}" y="${y + u * 0.42}" font-size="${fs}" font-weight="600" fill="${d ? "#fff" : "#10131a"}" opacity="${b ? 1 : 0.8}">${ovlE(n)}</text></g>`;
    });
    return { s, W, H, p };
}
const OVL_KOD = { "Mezera": "Space", "Esc": "Escape", "Shift": "ShiftLeft", "PShift": "ShiftRight", "PCtrl": "ControlRight", "Enter": "Enter", "nE": "NumpadEnter", "n.": "NumpadDecimal", "→": "ArrowRight", "↓": "ArrowDown" };
const ovlKod = k => OVL_KOD[k] || (/^n\d/.test(k) ? "Numpad" + k[1] : /^\d$/.test(k) ? "Digit" + k : "Key" + k);
function ovlKlSvg(D) {
    const O = ovlKlObr(D), { u, x: X, y: Y } = D, M = {}; ovlKlavesy(D.num).forEach(q => { M[q[1]] = q; }); let s = O.s;
    const g = (q, p, x, y, d) => { s += `<g class="po" data-c="${q[4].join(" ")}">${ovlCara(p, OVL_B[q[1]])}${ovlPopis("", x, y, d, OVL_B[q[1]], q[0].map(ovlNazev), q[2], q[3], 1)}</g>`; };
    const pas = (l, nahoru) => {      // vějíř šipek: krajní popisky mají lom nejblíž klávesnici, takže se čáry nekříží
        const n = l.length, kx = l.map(q => X + (q[5] !== undefined ? q[5] : M[ovlKod(q[0][0])][2] + M[ovlKod(q[0][0])][4] / 2) * u), lx = l.map((q, i) => (i + 0.5) * 1600 / n), z = nahoru ? Y - O.p - 8 : Y + O.H + O.p + 12, sm = nahoru ? -1 : 1, kr = 13;
        const L = l.map((q, i) => i).filter(i => lx[i] < kx[i]), R = l.map((q, i) => i).filter(i => lx[i] >= kx[i]).reverse();
        l.forEach((q, i) => {
            const k = M[ovlKod(q[0][0])], lv = Math.max(L.indexOf(i), R.indexOf(i)), ty = Y + k[3] * u + (nahoru ? u * 0.1 : k[6] * u - u * 0.1), yl = z + sm * (14 + lv * kr), d = lx[i] < kx[i] ? -1 : 1, r = Math.min(10, Math.abs(lx[i] - kx[i]) / 2), ey = nahoru ? 112 : 688;
            g(q, [[kx[i], ty], [kx[i], yl - sm * r], [kx[i] + d * r, yl], [lx[i] - d * r, yl], [lx[i], yl + sm * r], [lx[i], ey]], lx[i], nahoru ? 24 : 710, 0);
        });
    };
    pas(D.nah, true); pas(D.dol, false);
    [[D.L, -1, 190, 0], [D.R, 1, 1410, 1]].forEach(([l, d, x0]) => l.forEach(q => {
        const k = M[ovlKod(q[0][0])], x = d < 0 ? Math.min(x0 + 60, X - O.p - 40) : Math.max(x0 - 60, X + O.W + O.p + 40), tx = X + (d < 0 ? k[2] : k[2] + k[4]) * u - d * u * 0.12, ty = Y + (k[3] + (k[6] > 1 ? 1.5 : 0.5)) * u, y = q[5], dy = Math.abs(y - ty), bx = d < 0 ? X - O.p - 8 : X + O.W + O.p + 8;
        const ex = x - d * 10, r = Math.min(dy, Math.abs(ex - bx)); g(q, dy < 2 ? [[tx, ty], [ex, y]] : [[tx, ty], [ex - d * r, ty], [ex, y]], x, y, d);
    }));
    return `<svg viewBox="0 0 1600 800" preserveAspectRatio="xMidYMid meet">${s}</svg>`;
}

/* ---------- okno s nápovědou ---------- */
const OVL_TABY = [["tel", "Telefon"], ["xbox", "Xbox"], ["ps", "PlayStation"], ["k1", "Klávesnice"], ["k2", "Klávesnice pro dva"]];
function ovlCss() {
    if (document.getElementById("ovl-css")) return; const s = document.createElement("style"); s.id = "ovl-css"; s.textContent = `
    #ovl{position:fixed;inset:0;z-index:2147483200;background:rgba(5,10,22,.965);color:#fff;font-family:Oswald,"Arial Narrow",sans-serif;display:flex;flex-direction:column;line-height:1.25;animation:ovl-in .2s ease-out;user-select:none;-webkit-user-select:none;}
    @keyframes ovl-in{from{opacity:0}} #ovl *{box-sizing:border-box;} #ovl header{display:flex;align-items:center;gap:clamp(8px,1.4vw,26px);padding:clamp(10px,2vh,22px) clamp(12px,2.4vw,44px) 0;flex-wrap:wrap;}
    #ovl h1{margin:0;font-size:clamp(22px,3.4vh,40px);font-weight:700;} #ovl nav{display:flex;gap:6px;flex-wrap:wrap;flex:1;} #ovl button{font:600 clamp(14px,2vh,21px) Oswald,"Arial Narrow",sans-serif;color:#b8c6dc;background:none;border:0;border-bottom:3px solid transparent;padding:6px 14px;cursor:pointer;} #ovl nav button:hover{color:#fff;} #ovl nav button.on{color:#fff;border-color:#ffc400;} #ovl button.x{background:#17294a;color:#fff;border:0;border-radius:10px;padding:8px 18px;} #ovl button.x:hover{background:#22406f;}
    #ovl .sc{flex:1;min-height:0;padding:clamp(4px,1vh,14px) clamp(8px,1.6vw,30px);animation:ovl-in .22s ease-out;} #ovl .sc svg{width:100%;height:100%;display:block;font-family:Oswald,"Arial Narrow",sans-serif;overflow:visible;}
    #ovl .ca{fill:none;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round;} #ovl .st{fill:none;stroke:#050a16;stroke-width:6;stroke-linecap:round;stroke-linejoin:round;opacity:.75;} #ovl .po.on .ca{stroke-width:4.500;} #ovl .po.on .zn rect{fill:#ffc400;stroke:#ffc400;} #ovl .po.on .zn text{fill:#101725;} #ovl .po.on .zn path{stroke:#101725;} #ovl .kl.on rect{fill:#ffc400;opacity:1;}
    #ovl footer{padding:0 20px clamp(8px,1.600vh,18px);text-align:center;font-size:clamp(13px,1.800vh,19px);color:#b8c6dc;} #ovl footer b{color:#fff;font-weight:600;}
    #ovl .li{height:100%;overflow:auto;display:flex;flex-direction:column;align-items:center;gap:14px;} #ovl .li svg{flex:0 0 auto;height:auto;width:min(100%,460px);} #ovl .li ul{list-style:none;margin:0;padding:0 0 12px;width:100%;max-width:1000px;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr));gap:9px 22px;} #ovl .li li{display:flex;gap:12px;align-items:center;font-size:17px;} #ovl .li i{font-style:normal;font-weight:600;min-width:52px;text-align:center;border:2px solid;border-radius:10px;padding:3px 9px;white-space:nowrap;font-size:16px;} #ovl .li small{display:block;color:#b8c6dc;font-size:14px;} #ovl.uz header{justify-content:space-between;} #ovl.uz nav{order:3;flex:1 0 100%;gap:0;} #ovl.uz nav button{padding:6px 10px;}`; document.head.append(s);
}
function ovlVyber() {      // záložka podle toho, na čem se hraje
    const l = OVL.pads().filter(g => g && g.connected); if (l.length) return ovlJePS(l[0].id) ? "ps" : "xbox"; if (matchMedia("(pointer:coarse)").matches) return "tel"; return typeof arc !== "undefined" && arc && arc.human2 ? "k2" : "k1";
}
function ovlSeznam(k) {
    const li = (z, c, t, s) => `<li><i style="color:${c}">${ovlE(z)}</i><span>${ovlE(t)}${s ? `<small>${ovlE(s)}</small>` : ""}</span></li>`; let o = "", l = "";
    if (k === "tel") l = OVL_TEL.map(q => li(q[0], OVL_B[q[1]], q[2], q[3])).join("");
    else if (OVL_PAD[k]) { const P = OVL_PAD[k]; o = `<svg viewBox="0 -50 1075 825">${ovlPadObr(k)}</svg>`; l = [...P.L, ...P.R, ["st"]].map(([id]) => li(id === "l3" ? "stisk páky" : id === "ls" ? "levá páka" : id === "rs" ? "pravá páka" : id === "dp" ? "křížek" : P.z[id], P.c[id] || OVL_B[OVL_TX[id][0]], OVL_TX[id][1], OVL_TX[id][2].join(", "))).join(""); }
    else { const D = k === "k2" ? OVL_K2 : OVL_K1, O = ovlKlObr(D); o = `<svg viewBox="${D.x - O.p - 2} ${D.y - O.p - 2} ${O.W + 2 * O.p + 4} ${O.H + 2 * O.p + 10}" style="width:min(100%,760px)">${O.s}</svg>`; l = ovlVse(D).map(q => li(q[0].map(ovlNazev).join(" / "), OVL_B[q[1]], q[2], q[3].join(", "))).join(""); }
    return `<div class="li">${o}<ul>${l}</ul></div>`;
}
function ovlKresli() {
    const E = OVL.el; if (!E) return; const k = OVL.tab, sc = E.querySelector(".sc"), W = innerWidth, H = innerHeight, maly = k === "tel" || W < 900 || W / H < 1.2 || H < 430, ns = document.createElement("div"); ns.className = "sc"; ns.innerHTML = maly ? ovlSeznam(k) : OVL_PAD[k] ? ovlPadSvg(k) : ovlKlSvg(k === "k2" ? OVL_K2 : OVL_K1); sc.replaceWith(ns); E.classList.toggle("uz", W <= 700);
    E.querySelectorAll("nav button").forEach(b => b.classList.toggle("on", b.dataset.t === k)); const pad = OVL.pads().some(g => g && g.connected), ps = OVL.pads().some(g => g && g.connected && ovlJePS(g.id));
    E.querySelector("footer").innerHTML = k === "tel" ? "" : k === "k2" ? `<b style="color:${OVL_B.h1}">1. hráč modře</b> &nbsp; <b style="color:${OVL_B.h2}">2. hráč oranžově</b> &nbsp; Zkus zmáčknout klávesu, rozsvítí se.` : OVL_PAD[k] ? (pad ? `Zkus zmáčknout tlačítko, rozsvítí se. &nbsp; <b>Křížek do stran</b> další obrázek &nbsp; <b>${ps ? "Kolečko" : "B"}</b> zavřít` : "Ovladač připoj kabelem nebo přes Bluetooth a zmáčkni na něm libovolné tlačítko.") + " &nbsp; Druhý hráč v zápase střílí pákou dolů." : "Zkus zmáčknout klávesu, rozsvítí se. &nbsp; <b>Šipky do stran</b> další obrázek &nbsp; <b>Esc</b> zavřít";
}
function ovlTab(d) { const i = OVL.tabs.indexOf(OVL.tab); OVL.tab = OVL.tabs[(i + d + OVL.tabs.length) % OVL.tabs.length]; ovlKresli(); }
function ovlOpen(tab) {
    if (OVL.el) return; ovlCss(); OVL.tabs = OVL_TABY.map(t => t[0]).filter(t => t !== "tel" || matchMedia("(pointer:coarse)").matches); OVL.tab = tab || ovlVyber(); OVL.blk = true; OVL.pust = true; OVL.prev = {}; OVL.n = -1;
    const E = document.createElement("div"); E.id = "ovl"; E.innerHTML = '<header><h1>Ovládání</h1><nav></nav><button class="x" tabindex="-1">Zavřít</button></header><div class="sc"></div><footer></footer>'; const N = E.querySelector("nav");
    OVL_TABY.forEach(([k, t]) => { if (!OVL.tabs.includes(k)) return; const b = document.createElement("button"); b.tabIndex = -1; b.dataset.t = k; b.textContent = t; b.onclick = () => { OVL.tab = k; ovlKresli(); b.blur(); }; N.append(b); });
    E.querySelector(".x").onclick = ovlClose; ["pointerdown", "touchstart", "wheel"].forEach(n => E.addEventListener(n, e => e.stopPropagation(), { passive: true })); OVL.el = E; document.body.append(E); ovlKresli(); if (document.fonts && document.fonts.load) document.fonts.load('600 20px Oswald').then(() => { if (OVL.el === E) ovlKresli(); }, () => { });
    const krok = () => { if (OVL.el !== E) return; ovlPadKrok(); OVL.t = setTimeout(krok, 33); }; krok();
}
function ovlClose() { if (!OVL.el) return; OVL.el.remove(); OVL.el = null; clearTimeout(OVL.t); }
function ovlSvit(sel, on) { OVL.el.querySelectorAll(sel).forEach(e => e.classList.toggle("on", on)); }
function ovlPadKrok() {
    const l = OVL.pads().filter(g => g && g.connected); if (l.length !== OVL.n) { if (OVL.n >= 0) { if (l.length && OVL.tab[0] === "k") OVL.tab = ovlVyber(); ovlKresli(); } OVL.n = l.length; } const B = {}; let ls = 0, rs = 0;
    l.forEach(g => { g.buttons.forEach((b, i) => { if (b.pressed || b.value > 0.5) B[i] = 1; }); if (Math.hypot(g.axes[0] || 0, g.axes[1] || 0) > 0.4) ls = 1; if (Math.hypot(g.axes[2] || 0, g.axes[3] || 0) > 0.4) rs = 1; });
    if (OVL.pust) { if (Object.keys(B).length) return; OVL.pust = false; } const hit = i => B[i] && !OVL.prev[i], h = { z: hit(1) || hit(9), l: hit(14), r: hit(15) }; OVL.prev = B;
    if (h.z) { ovlClose(); return; } if (h.l || h.r) ovlTab(h.l ? -1 : 1);
    if (OVL_PAD[OVL.tab]) OVL.el.querySelectorAll(".po").forEach(e => { const k = e.dataset.k; e.classList.toggle("on", k === "ls" ? !!ls : k === "rs" ? !!rs : e.dataset.g.split(" ").some(i => i && B[i])); });
}
addEventListener("keydown", e => {
    if (!OVL.el) return; if (/^F\d+$/.test(e.code)) return; e.preventDefault(); e.stopImmediatePropagation(); if (e.repeat) return;
    if (e.code === "Escape" || e.code === "Backspace") { ovlClose(); return; } if (e.code === "ArrowLeft" || e.code === "ArrowRight" || e.code === "Tab") ovlTab(e.code === "ArrowLeft" || e.shiftKey && e.code === "Tab" ? -1 : 1); if (OVL.tab[0] === "k") ovlSvit(`.po[data-c~="${e.code}"],.kl[data-c="${e.code}"]`, true);
}, true);
addEventListener("keyup", e => { if (!OVL.el) return; e.preventDefault(); if (OVL.tab[0] === "k") ovlSvit(`.po[data-c~="${e.code}"],.kl[data-c="${e.code}"]`, false); }, true);      // puštění klávesy hra dostane, aby hráč po zavření neběžel dál
{ let t = 0; addEventListener("resize", () => { clearTimeout(t); t = setTimeout(ovlKresli, 120); }); }
addEventListener("load", () => setTimeout(() => { OVL.im = new Image(); OVL.im.src = "img/ovladac_xbox.png"; }, 2500));      // fotka ovladače se načte předem
