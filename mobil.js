/* Telefon a iPad: velká loga (přes 1024 bodů) se načtou ze složky loga_m v menším rozlišení.
   iPhone/iPad nemají dost paměti na obrázek 8000×7000 (228 MB) a stránka by spadla. Na počítači se nic nemění. */
(function () {
    var ua = navigator.userAgent || "", mob = /iPhone|iPad|iPod|Android/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    if (!mob) return;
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
