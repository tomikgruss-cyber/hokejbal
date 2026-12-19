/* =====================================================================
   TELEVIZNÍ VSTUPY: všechno, co si můžeš sám upravit, je v tomhle souboru.
   Po změně stačí ve hře Ctrl+F5.

   NOVÝ PŘÍBĚH: zkopíruj jeden řádek v poli "hraci" a uprav ho:
     id        jedinečné jméno (nesmí se opakovat)
     stitek    krátký žlutý nápis před textem
     priorita  1 = běžné, 5 = zajímavé, 10 = výjimečné (vybírá se náhodně, vyšší má větší šanci)
     kdy       podmínka; příběh se ukáže, jen když platí
     text      co se napíše (sklon(n, "gól", "góly", "gólů") doplní správný tvar)

   CO JE K DISPOZICI V "d":
     d.jmeno, d.brankar, d.obrance, d.kapitan, d.tym, d.souper
     d.kariera       kolikátý soutěžní zápas v kariéře dnes hraje
     d.sezona.z .g .a .b .nuly          zápasy, góly, asistence, body, nuly v sezóně (i s dneškem)
     d.dnes.g .a .b .strely .kmh .hity .tresty .buly .bulyVyhral .plus    dnešní čísla hráče
     d.dnes.zakroky .obdrzel .uspesnost   dnešní čísla brankáře (úspěšnost v %)
     d.minule        minulý zápas { g, a, o: soupeř, sa: střely na brankáře, c: obdržené góly } nebo null
     d.bodoval       kolik posledních zápasů v řadě bodoval (bez dneška)
     d.bezGolu       kolik zápasů v sezóně je bez gólu (0 = už gól dal)
     d.serie90       brankář: kolik posledních zápasů v řadě měl úspěšnost nad 90 %
     d.vynechal      kolik zápasů týmu před dneškem vynechal
     d.protiSouperi  góly proti dnešnímu soupeři, d.protiPresne = víme o všech
     d.nejStrelec    je sám nejlepší střelec týmu v sezóně
     d.nejStrela     má nejtvrdší střelu zápasu
     d.debut         hraje první soutěžní zápas
   ===================================================================== */
function sklon(n, jeden, dva, pet) { return n + " " + (n === 1 ? jeden : n >= 2 && n <= 4 ? dva : pet); }

window.TV_VSTUPY = {
    kanal: "MÍČEK TV",            // vymyšlený kanál ve štítku vpravo nahoře
    // šance na vstup při přerušení (0 = nikdy, 1 = vždy)
    sance: { gol: 0.6, brankar: 0.35, vylouceni: 0.35, jine: 0.35, tretina: 1, konec: 1 },
    sanceReplay: 0.5,             // když je v záloze pěkná akce, kolikrát dostane přednost před kartou
    sanceZajimavost: 0.22,        // místo karty hráče jen proužek o zápase
    rozestup: 150,                // nejméně tolik sekund HERNÍHO času mezi vstupy (třetina má 900)
    delka: { karta: 7.5, prouzek: 4.8, tretina: 9, hvezda: 7.5 },   // v sekundách
    pismenZaSekundu: 38,          // rychlost psacího stroje
    tvrdaStrela: 118,             // od kolika km/h se střela uloží jako pěkná akce

    hraci: [
        // výjimečné
        { id: "hattrick", stitek: "HATTRICK", priorita: 12, kdy: d => d.dnes.g === 3, text: d => "Třetí gól v zápase! " + d.jmeno + " má hattrick." },
        { id: "vic-nez-hattrick", stitek: "ŘÁDÍ", priorita: 12, kdy: d => d.dnes.g > 3, text: d => "Neuvěřitelné! Dnes už dal " + sklon(d.dnes.g, "gól", "góly", "gólů") + "." },
        { id: "hattrick-minule", stitek: "FORMA", priorita: 10, kdy: d => d.minule && d.minule.g >= 3, text: d => "V minulém zápase dal hattrick! Soupeřem byl " + d.minule.o + "." },
        { id: "navrat", stitek: "NÁVRAT", priorita: 9, kdy: d => d.vynechal >= 2 && d.kariera > 1, text: d => "Zpátky v sestavě! Vynechal " + sklon(d.vynechal, "zápas", "zápasy", "zápasů") + "." },
        { id: "jubileum", stitek: "JUBILEUM", priorita: 10, kdy: d => d.kariera >= 25 && d.kariera % 25 === 0, text: d => "Dnes hraje " + d.kariera + ". soutěžní zápas v kariéře. Jubileum!" },
        { id: "debut", stitek: "DEBUT", priorita: 9, kdy: d => d.debut, text: d => "Nováček! Dnes hraje svůj první soutěžní zápas." },
        { id: "jeden-do-hattricku", stitek: "DNES", priorita: 9, kdy: d => d.dnes.g === 2, text: d => "Dnes už má 2 góly. Do hattricku mu chybí jediný!" },
        // střelci
        { id: "serie-prodlouzil", stitek: "SÉRIE", priorita: 8, kdy: d => !d.brankar && d.bodoval >= 2 && d.bodoval < 10 && d.dnes.b > 0, text: d => "Boduje už " + (d.bodoval + 1) + ". zápas v řadě." },
        { id: "serie", stitek: "SÉRIE", priorita: 6, kdy: d => !d.brankar && d.bodoval >= 3 && d.bodoval < 10 && d.dnes.b === 0, text: d => "Bodoval v posledních " + d.bodoval + " zápasech v řadě. Dnes na bod zatím čeká." },
        { id: "serie-dlouha", stitek: "SÉRIE", priorita: 8, kdy: d => !d.brankar && d.bodoval >= 10, text: d => "Bodoval v každém z posledních 10 zápasů!" },
        { id: "bez-golu", stitek: "ČEKÁNÍ", priorita: 5, kdy: d => !d.brankar && !d.obrance && d.bezGolu >= 4, text: d => "Na první gól v sezóně čeká už " + sklon(d.bezGolu, "zápas", "zápasy", "zápasů") + "." },
        { id: "prvni-gol", stitek: "KONEČNĚ", priorita: 8, kdy: d => !d.brankar && d.dnes.g > 0 && d.sezona.g === d.dnes.g && d.sezona.z >= 4, text: d => "Dočkal se! První gól v sezóně dal až v " + d.sezona.z + ". zápase." },
        { id: "nej-strelec", stitek: "STŘELEC", priorita: 5, kdy: d => d.nejStrelec, text: d => "Nejlepší střelec týmu v sezóně. Na kontě má " + sklon(d.sezona.g, "gól", "góly", "gólů") + "." },
        { id: "dva-minule", stitek: "FORMA", priorita: 5, kdy: d => d.minule && d.minule.g === 2, text: d => "V minulém zápase dal 2 góly. Soupeřem byl " + d.minule.o + "." },
        { id: "proti-souperi", stitek: "OBLÍBENÝ SOUPEŘ", priorita: 5, kdy: d => d.protiSouperi >= 3, text: d => "Proti dnešnímu soupeři dal v kariéře " + (d.protiPresne ? "" : "nejméně ") + sklon(d.protiSouperi, "gól", "góly", "gólů") + "." },
        { id: "gol-a-asistence", stitek: "DNES", priorita: 6, kdy: d => d.dnes.g === 1 && d.dnes.a >= 1, text: d => "Dnes má gól a " + sklon(d.dnes.a, "asistenci", "asistence", "asistencí") + "." },
        { id: "nahravac", stitek: "DNES", priorita: 6, kdy: d => d.dnes.a >= 2, text: d => "Dnes rozdává! Už má " + sklon(d.dnes.a, "asistenci", "asistence", "asistencí") + "." },
        { id: "nej-strela", stitek: "DĚLO", priorita: 4, kdy: d => d.nejStrela && d.dnes.kmh >= 95, text: d => "Nejtvrdší střela zápasu: " + d.dnes.kmh + " km/h." },
        { id: "strelec-dnes", stitek: "DNES", priorita: 3, kdy: d => d.dnes.strely >= 4 && d.dnes.g === 0, text: d => "Dnes už vyslal " + sklon(d.dnes.strely, "střelu", "střely", "střel") + " na branku, gól mu ale zatím chybí." },
        { id: "buly", stitek: "BULY", priorita: 3, kdy: d => d.dnes.buly >= 4 && d.dnes.bulyVyhral / d.dnes.buly >= 0.6, text: d => "Na buly kraluje. Vyhrál " + Math.round(d.dnes.bulyVyhral / d.dnes.buly * 100) + " % vhazování (" + d.dnes.bulyVyhral + " z " + d.dnes.buly + ")." },
        { id: "hity", stitek: "TVRDÁK", priorita: 4, kdy: d => d.dnes.hity >= 3, text: d => "Dnes hraje tvrdě. Už rozdal " + sklon(d.dnes.hity, "hit", "hity", "hitů") + "." },
        { id: "kapitan", stitek: "KAPITÁN", priorita: 2, kdy: d => d.kapitan, text: d => "Kapitán týmu " + d.tym + "." },
        { id: "bodovani-sezona", stitek: "SEZÓNA", priorita: 2, kdy: d => !d.brankar && d.sezona.z >= 3 && d.sezona.b >= 4, text: d => "V sezóně nasbíral " + sklon(d.sezona.b, "bod", "body", "bodů") + " za " + sklon(d.sezona.z, "zápas", "zápasy", "zápasů") + "." },
        // brankáři
        { id: "nula-minule", stitek: "JISTOTA", priorita: 8, kdy: d => d.brankar && d.minule && d.minule.c === 0, text: d => "V minulém zápase vychytal nulu." + (d.dnes.zakroky ? " Dnes má zatím " + sklon(d.dnes.zakroky, "zákrok", "zákroky", "zákroků") + "." : "") },
        { id: "serie-90", stitek: "SÉRIE", priorita: 8, kdy: d => d.brankar && d.serie90 >= 2, text: d => "Už " + sklon(d.serie90, "zápas", "zápasy", "zápasů") + " v řadě chytá s úspěšností nad 90 %." },
        { id: "drzi-nulu", stitek: "DNES", priorita: 7, kdy: d => d.brankar && d.dnes.zakroky >= 6 && d.dnes.obdrzel === 0, text: d => "Dnes ho ještě nikdo nepřekonal. Má " + sklon(d.dnes.zakroky, "zákrok", "zákroky", "zákroků") + "." },
        { id: "hodne-zakroku", stitek: "DNES", priorita: 5, kdy: d => d.brankar && d.dnes.zakroky >= 12 && d.dnes.obdrzel > 0, text: d => "Má co dělat! Dnes už zvládl " + sklon(d.dnes.zakroky, "zákrok", "zákroky", "zákroků") + "." },
        { id: "nuly-sezona", stitek: "SEZÓNA", priorita: 4, kdy: d => d.brankar && d.sezona.nuly >= 2, text: d => "V sezóně už vychytal " + sklon(d.sezona.nuly, "nulu", "nuly", "nul") + "." }
    ],

    // Zajímavosti o zápase (proužek bez hráče).
    // z.domaci, z.hoste, z.skore [domácí, hosté], z.strely [d, h], z.hity [d, h], z.buly [d, h], z.vylouceni [d, h]
    // z.vzajemne = { n, d, h } letošní vzájemné zápasy a výhry, z.rychlyGol = sekundy od začátku třetiny nebo 0, z.minuta = odehrané herní minuty
    zapas: [
        { id: "strely", priorita: 3, kdy: z => z.strely[0] + z.strely[1] >= 8, text: z => "Střely na branku: " + z.domaci + " " + z.strely[0] + " : " + z.strely[1] + " " + z.hoste },
        { id: "vzajemne", priorita: 5, kdy: z => z.vzajemne.n >= 1, text: z => "Letošní vzájemné zápasy: " + z.domaci + " " + z.vzajemne.d + " : " + z.vzajemne.h + " " + z.hoste },
        { id: "rychly-gol", priorita: 7, kdy: z => z.rychlyGol > 0 && z.rychlyGol <= 90, text: z => "Rychlý gól! Padl v čase " + Math.floor(z.rychlyGol / 60) + ":" + String(Math.floor(z.rychlyGol % 60)).padStart(2, "0") + " od začátku třetiny" },
        { id: "hity-zapas", priorita: 3, kdy: z => z.hity[0] + z.hity[1] >= 8, text: z => "Hity: " + z.domaci + " " + z.hity[0] + " : " + z.hity[1] + " " + z.hoste },
        { id: "buly-zapas", priorita: 2, kdy: z => z.buly[0] + z.buly[1] >= 6, text: z => "Vyhraná buly: " + z.domaci + " " + z.buly[0] + " : " + z.buly[1] + " " + z.hoste },
        { id: "bez-golu-zapas", priorita: 4, kdy: z => z.skore[0] + z.skore[1] === 0 && z.minuta >= 15, text: z => "Ani po " + z.minuta + " minutách ještě nepadl gól" }
    ]
};

// Vymyšlená čísla jen pro testovací panel, když příběh u nikoho právě neplatí (na obrazovce je pak nápis UKÁZKA).
window.TV_UKAZKA = { kariera: 100, sezona: { z: 12, g: 9, a: 7, b: 16, nuly: 3 }, dnes: { g: 2, a: 2, b: 4, strely: 5, kmh: 127, hity: 4, tresty: 0, buly: 10, bulyVyhral: 7, plus: 2, zakroky: 14, obdrzel: 0, uspesnost: 100 }, minule: { g: 3, a: 1, o: "Vzorový soupeř", sa: 20, c: 0 }, bodoval: 4, bezGolu: 6, serie90: 3, vynechal: 5, protiSouperi: 6, protiPresne: true };
