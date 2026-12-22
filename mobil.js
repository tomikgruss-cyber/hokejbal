/* Telefon a iPad: velká loga (přes 1024 bodů) se načtou ze složky loga_m v menším rozlišení.
   iPhone/iPad nemají dost paměti na obrázek 8000×7000 (228 MB) a stránka by spadla. Na počítači se nic nemění. */
(function () {
    var ua = navigator.userAgent || "", mob = /iPhone|iPad|iPod|Android/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    // hra jako aplikace (ikona na ploše, celá obrazovka, funguje i bez internetu)
    if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) addEventListener("load", function () { navigator.serviceWorker.register("sw.js").catch(function () { }); });
    if (!mob) return;
    // telefon (ne iPad): hraje se jen na šířku, na výšku se ukáže výzva k otočení
    var tel = Math.min(screen.width, screen.height) < 600;
    if (tel) {
        var st = document.createElement("style");
        st.textContent = "#otoc{display:none}@media (orientation:portrait){#otoc{display:flex;position:fixed;inset:0;z-index:2147483647;background:#0a1226;color:#fff;flex-direction:column;align-items:center;justify-content:center;gap:18px;font:700 22px Oswald,system-ui,sans-serif;text-align:center;padding:24px}#otoc i{font-style:normal;font-size:64px;animation:otoc 1.6s ease-in-out infinite}@keyframes otoc{0%,30%{transform:rotate(0)}60%,100%{transform:rotate(-90deg)}}}";
        document.head.appendChild(st);
        var ukaz = function () { if (document.getElementById("otoc")) return; var d = document.createElement("div"); d.id = "otoc"; d.innerHTML = "<i>📱</i>Otoč telefon na šířku"; document.body.appendChild(d); };
        if (document.body) ukaz(); else addEventListener("DOMContentLoaded", ukaz);
        // v aplikaci na ploše / celé obrazovce Android natočení zamkne
        var zamkni = function () { try { if (screen.orientation && screen.orientation.lock) screen.orientation.lock("landscape").catch(function () { }); } catch (e) { } };
        addEventListener("pointerdown", zamkni, { once: true }); zamkni();
    }
    var RE = /(^|[\/"'(\s=])loga\/(blatna|boleslav|brno|bulldogs|dobrany|hodonin|hostivar|hradec|jihlava|kladno|krasavci|kyjov|odreagovani|okrisky|plzen|sudomerice|svitkov|trinec)\.png/g;
    function fix(s) { return typeof s === "string" && s.indexOf("loga/") >= 0 ? s.replace(RE, "$1loga_m/$2.png") : s; }
    window.logoMobil = fix;
    function hookSet(proto, prop) {
        var d = Object.getOwnPropertyDescriptor(proto, prop); if (!d || !d.set) return;
        Object.defineProperty(proto, prop, { configurable: true, enumerable: d.enumerable, get: d.get, set: function (v) { d.set.call(this, fix(v)); } });
    }
    try {
        hookSet(HTMLImageElement.prototype, "src");
        hookSet(Element.prototype, "innerHTML");
        hookSet(Element.prototype, "outerHTML");
        var sa = Element.prototype.setAttribute; Element.prototype.setAttribute = function (n, v) { return sa.call(this, n, /^(src|style|href)$/i.test(n) ? fix(v) : v); };
        var ia = Element.prototype.insertAdjacentHTML; Element.prototype.insertAdjacentHTML = function (p, h) { return ia.call(this, p, fix(h)); };
        var dw = Document.prototype.write; Document.prototype.write = function () { return dw.apply(this, Array.prototype.map.call(arguments, fix)); };
    } catch (e) { }
})();
