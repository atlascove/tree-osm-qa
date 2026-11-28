// Disegni in scala comuni alla mappa (index.html: «Tronco a confronto», «Tronco visto dall'alto», i primi tre di
// Alberi da record) e alle schede delle specie (scripts/species_template.html: «Albero tipico»). Solo il disegno, senza
// testi: le pagine mettono le etichette e le note. Script classico, caricato prima del codice della pagina: le costanti
// e le funzioni sono globali. I colori sono variabili CSS --cmp-* che la pagina definisce sul contenitore del disegno
// (#cmp in index.html, .typ nella scheda: tenerle uguali).
"use strict";

// Tronco di Populus alba (anche nel «Tronco a confronto» e nel tronco visto dall'alto): grigio chiaro con lenticelle a
// rombo fino a ALBA_OLD_C m di circonferenza; da lì in su la corteccia è scura e solcata dalla base (dall'alto chiara al
// centro e scura ai bordi). Soglia scelta guardando le foto dei pioppi bianchi su Commons. La usa anche la mappa
const ALBA_OLD_C = 1.5;

// riferimenti accanto all'albero, in metri: persona e casa di due piani (questa solo per gli alberi più alti di
// CMP_HOUSE_FROM)
const CMP_PERSON_H = 1.75, CMP_PERSON_W = 0.5, CMP_HOUSE_H = 7, CMP_HOUSE_W = 6;
const CMP_HOUSE_FROM = 5;
// pittogrammi dei riferimenti, con l'angolo in basso a sinistra in x sul terreno gy, alla scala s (px per metro)
const cmpF = v => +v.toFixed(2);
const cmpPersonSvg = (x, gy, s) => `<g transform="translate(${cmpF(x)} ${cmpF(gy - CMP_PERSON_H * s)}) scale(${cmpF(s)})" fill="var(--cmp-ref)"><circle cx=".25" cy=".12" r=".12"/>`
  + `<path d="M.09.3h.32a.09.09 0 0 1 .09.09v.55h-.08v-.5h-.03v1.31h-.11v-.75h-.06v.75h-.11v-1.31h-.03v.5h-.08v-.55a.09.09 0 0 1 .09-.09z"/></g>`;
// sagoma di 6 × 7 m con tetto a due falde, porta e finestre
const cmpHouseSvg = (x, gy, s) => `<g transform="translate(${cmpF(x)} ${cmpF(gy - CMP_HOUSE_H * s)}) scale(${cmpF(s)})"><path d="M0 7V1.8L3 0l3 1.8V7z" fill="var(--cmp-ref)"/>`
  + `<path d="M.9 2.6h1.2v1.2H.9zM3.9 2.6h1.2v1.2H3.9zM.9 5h1.2v1.2H.9zM3.9 5h1.2v1.2H3.9zM2.5 5.1h1V7h-1z" fill="var(--cmp-bg)"/></g>`;
// barra della scala: la lunghezza «tonda» (1, 2, 5 × 10ⁿ m) più grande che sta in max px
const cmpScaleBar = (s, max = 90) => { const p10 = 10 ** Math.floor(Math.log10(max / s)); return [5, 2, 1].find(k => k * p10 * s <= max) * p10; };

// Colore del tronco nel disegno, lo stesso della mappa (issue #47; TRUNK_COLOR e RAINBOW_BARK di index.html, stesse
// specie riconosciute dall'inizio di species=*): bianco con un bordo sottile, rosso-arancio, arcobaleno, altrimenti
// marrone. fill: colore; edge: bordo che lo stacca dal fondo; bark: trama della corteccia sui tronchi larghi
// c: circonferenza in m, per il pioppo bianco (giovane «alba», vecchio «albaOld» da ALBA_OLD_C, come sulla mappa)
const cmpBark = (sp, c) => { const s = String(sp || "");
  return s.startsWith("Betula utilis") ? "white" : s.startsWith("Acer griseum") ? "cin" : s.startsWith("Eucalyptus deglupta") ? "rainbow"
    : s.startsWith("Populus alba") ? (c >= ALBA_OLD_C ? "albaOld" : "alba") : ""; };
const CMP_RAINBOW = ["#e40303", "#ff8c00", "#ffed00", "#008026", "#004dff", "#4b0082", "#8f00ff"];   // come "rainbow-bark" sulla mappa
const CMP_PAINT = { "": { fill: "var(--cmp-trunk)", bark: "cmp-bark" },
  white: { fill: "var(--cmp-white)", edge: "var(--cmp-white-edge)", bark: "cmp-bark-white" },
  cin: { fill: "var(--cmp-cin)", bark: "cmp-bark-cin" }, rainbow: { fill: "url(#cmp-rainbow)" },
  // pioppo bianco: giovane grigio chiaro con lenticelle a rombo; vecchio scuro alla base e chiaro in alto, con solchi
  // diagonali che si schiariscono salendo (maschera cmp-fade-down) e i rombi solo in cima (cmp-fade-up). top: il colore
  // del tronco visto dall'alto (planSvg), chiaro al centro e scuro ai bordi
  alba: { fill: "var(--cmp-alba)", edge: "var(--cmp-white-edge)", bark: "cmp-bark-alba" },
  albaOld: { fill: "url(#cmp-alba-old)", bark: [["cmp-bark-alba-old", "cmp-fade-down"], ["cmp-bark-alba", "cmp-fade-up"]], top: "url(#cmp-alba-top)" } };
// rombo orizzontale (lenticella) centrato in x, y: metà lunghezza w, metà altezza 0,45 w
const cmpRhomb = (x, y, w) => `M${+(x - w).toFixed(2)} ${+y.toFixed(2)}l${w} ${-0.45 * w} ${w} ${0.45 * w} ${-w} ${0.45 * w}z`;
// definizioni del disegno: le trame della corteccia e l'arcobaleno, a fasce lungo l'altezza (così si vedono anche su
// un tronco largo 1 px e nel quadratino delle didascalie)
const CMP_DEFS = `<defs>` + [["cmp-bark", "--cmp-bark"], ["cmp-bark-white", "--cmp-white-bark"], ["cmp-bark-cin", "--cmp-cin-bark"]].map(([id, c]) =>
    `<pattern id="${id}" width="5" height="9" patternUnits="userSpaceOnUse"><path d="M1.5 0v9M4 0v5" stroke="var(${c})" stroke-width=".7" opacity=".6"/></pattern>`).join("")
  + `<linearGradient id="cmp-rainbow" x1="0" y1="0" x2="0" y2="1">`
  + CMP_RAINBOW.map((c, i) => `<stop offset="${+(i / 7).toFixed(4)}" stop-color="${c}"/><stop offset="${+((i + 1) / 7).toFixed(4)}" stop-color="${c}"/>`).join("")
  + `</linearGradient>`
  // pioppo bianco: lenticelle sparse (4 per riquadro, in posizioni irregolari), solchi diagonali incrociati e tenui
  + `<pattern id="cmp-bark-alba" width="14" height="19" patternUnits="userSpaceOnUse"><path d="${[[3, 3, 2.3], [10.5, 7.5, 2], [5.5, 12.5, 2.6], [11.5, 16.5, 1.9]].map(([x, y, w]) => cmpRhomb(x, y, w)).join("")}" fill="var(--cmp-alba-bark)" opacity=".85"/></pattern>`
  + `<pattern id="cmp-bark-alba-old" width="8" height="18" patternUnits="userSpaceOnUse"><path d="M0 18L8 0M0 0L8 18" stroke="var(--cmp-alba-furrow)" stroke-width=".8" opacity=".5"/></pattern>`
  + `<linearGradient id="cmp-alba-old" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#57534b"/><stop offset=".6" stop-color="#a5a198"/><stop offset="1" stop-color="#d3d3ca"/></linearGradient>`
  + `<radialGradient id="cmp-alba-top"><stop offset="0" stop-color="#bdbab1"/><stop offset=".55" stop-color="#8f8b81"/><stop offset="1" stop-color="#57534b"/></radialGradient>`
  + `<linearGradient id="cmp-fade-down-g" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#fff"/><stop offset=".8" stop-color="#000"/></linearGradient>`
  + `<linearGradient id="cmp-fade-up-g" x1="0" y1="1" x2="0" y2="0"><stop offset=".65" stop-color="#000"/><stop offset=".85" stop-color="#fff"/></linearGradient>`
  + ["down", "up"].map(k => `<mask id="cmp-fade-${k}" maskContentUnits="objectBoundingBox"><rect width="1" height="1" fill="url(#cmp-fade-${k}-g)"/></mask>`).join("")
  + `</defs>`;
// Sagoma del tronco (issue #43): un trapezio largo il diametro misurato alla base e un po' meno in cima, per dare
// l'idea di un tronco che si restringe senza allontanarsi dal dato. In cima toglie CMP_TAPER della larghezza (almeno
// CMP_TAPER_MIN px, altrimenti non si nota); per i tronchi tozzi meno, fino a CMP_TAPER_WIDE, perché su un tronco
// basso e largo i lati inclinati sembrerebbero un vulcano: la quota scende in modo lineare tra un rapporto
// larghezza/altezza di CMP_TAPER_Q[0] e di CMP_TAPER_Q[1]. Sotto CMP_TAPER_FROM px di larghezza resta un rettangolo
// (il restringimento non si vedrebbe). Vale per il tronco dell'albero, per quello stimato e per quello tipico
const CMP_TAPER = 0.15, CMP_TAPER_WIDE = 0.05, CMP_TAPER_Q = [0.15, 0.6], CMP_TAPER_MIN = 2, CMP_TAPER_FROM = 4;
const cmpShape = (cx, gy, w, h) => {
  const f = v => +v.toFixed(2), t = Math.min(Math.max((w / h - CMP_TAPER_Q[0]) / (CMP_TAPER_Q[1] - CMP_TAPER_Q[0]), 0), 1);
  const top = w < CMP_TAPER_FROM ? w : Math.min(w * (1 - CMP_TAPER + (CMP_TAPER - CMP_TAPER_WIDE) * t), w - CMP_TAPER_MIN);
  return `M${f(cx - w / 2)} ${f(gy)}L${f(cx - top / 2)} ${f(gy - h)}H${f(cx + top / 2)}L${f(cx + w / 2)} ${f(gy)}z`;
};
// un tronco: box = attributo d della sagoma (cmpShape), w larghezza in px. mode "" = tronco misurato (pieno, con la trama della
// corteccia se è abbastanza largo); "typ" = tronco tipico (tenue, bordo tratteggiato se è abbastanza largo); "est" =
// tronco stimato (più chiaro, come sulla mappa, con il bordo a puntini)
const cmpTrunk = (box, w, kind, mode = "") => {
  const P = CMP_PAINT[kind], line = P.edge || P.fill;
  if (mode === "typ") return `<path ${box} fill="${P.fill}" fill-opacity="${w >= 4 ? .28 : .5}"`
    + (w >= 4 ? ` stroke="${line}" stroke-width="1" stroke-dasharray="3 2"` : P.edge ? ` stroke="${P.edge}" stroke-width=".8" stroke-opacity=".6"` : "") + "/>";
  if (mode === "est") return `<path ${box} fill="${P.fill}" fill-opacity=".45"`
    + (w >= 4 ? ` stroke="${line}" stroke-width="1" stroke-dasharray="1 2.5" stroke-linecap="round"` : P.edge ? ` stroke="${P.edge}" stroke-width=".8" stroke-opacity=".6"` : "") + "/>";
  // bark: una trama, o più trame [trama, maschera] una sopra l'altra
  const barks = w >= 6 && P.bark ? (Array.isArray(P.bark) ? P.bark : [[P.bark]]) : [];
  return `<path ${box} fill="${P.fill}"${P.edge ? ` stroke="${P.edge}" stroke-width=".8"` : ""}/>`
    + barks.map(([b, m]) => `<path ${box} fill="url(#${b})"${m ? ` mask="url(#${m})"` : ""}/>`).join("");
};

// ---- Disegno dettagliato (SeedThree, https://github.com/SkyeShark/SeedThree, MIT; idea da UrbanEye3D): per le specie
// di seedthree/species.json un albero generato da SeedThree e portato alle misure. Immagini e misure in seedthree/img
// (seedthree/bake.mjs): varianti per classe di altezza (passi di ×1,6) e di chioma/altezza (×1,25). La variante si
// porta all'altezza dell'albero e si allarga o stringe fino al diametro della chioma (entro ST_KX); il tronco lo
// disegna la pagina, con la circonferenza, la forma del tronco del modello e la corteccia della specie: dietro la
// chioma, davanti sotto il primo ramo (nelle immagini il tronco del modello è sottile)
// cartella delle immagini: accanto a js/, da qualunque pagina (anche la mappa dei monumentali e le schede)
const ST_DIR = new URL("../seedthree/img/", document.currentScript.src).href;
const ST_KX = [0.8, 1.25];   // quanto si può allargare o stringere la variante in larghezza
let stMan = null;            // promessa del manifest (letto la prima volta che serve)
const stNorm = s => String(s ?? "").trim().replace(/\s+/g, " ").toLowerCase();
const stManifest = () => stMan ??= fetch(ST_DIR + "manifest.json").then(r => r.ok ? r.json() : null).then(M => {
  if (M) M.byName = Object.fromEntries(Object.entries(M.species).map(([k, v]) => [stNorm(k), { ...v, latin: k }]));
  return M; }).catch(() => null);
const stCls = (x, s) => Math.round(Math.log(x) / Math.log(s));
// albero { k specie, h, c circonferenza (0: nessuna), w diametro della chioma (0: non mappato) } -> null se non si può
// disegnare (specie senza modello, misure fuori dai limiti, variante che il modello non sa fare) oppure { S specie,
// v variante, u scala, kx allargamento, noW chioma non mappata }
function stSideOf(M, t) {
  const S = M?.byName[stNorm(t.k)];
  if (!S || !(t.h >= M.limits.h[0] && t.h <= M.limits.h[1])) return null;
  // altezza/circonferenza: da stocky (tronchi più tozzi: schematico) al tronco del modello (thin). Passi e limiti sono
  // nel manifest perché li usano anche bake.mjs e scripts/seedthree_report.py (riepilogo di «Update tree data»)
  if (t.c > 0 && !(t.h / t.c >= M.stocky && t.h / t.c <= M.thin)) return null;
  const wh = t.w > 0 ? t.w / t.h : 0;
  if (wh && !(wh >= M.limits.wh[0] && wh <= M.limits.wh[1])) return null;
  const key = `${stCls(t.h, M.steps.h)}_${wh ? stCls(wh, M.steps.wh) : S.wk0}`, v = S.v[key];
  if (!v?.ok) return null;
  const u = t.h / v.H, kx = wh ? t.w / (v.Wx * u) : 1;
  return kx >= ST_KX[0] && kx <= ST_KX[1] ? { S, v, key, u, kx, noW: !wh } : null;
}
// tronco tagliato a 1,3 m: basta la specie e la circonferenza
const stCutOf = (M, t) => { const S = M?.byName[stNorm(t.k)]; return S && t.c > 0 && S.cut ? { S } : null; };
const stImg = (S, f) => `${ST_DIR}${S.key}/${f}.webp`;
const stSideImg = st => stImg(st.S, `${st.key}_side`);
const stTopImg = st => stImg(st.S, `${st.key}_top`);
// carica le immagini prima di disegnare: se una non arriva, il disegno resta schematico
const stLoad = urls => Promise.all([...new Set(urls)].map(u => new Promise((ok, ko) => { const i = new Image(); i.onload = ok; i.onerror = ko; i.src = u; })));
let stUid = 0;   // id unici per le definizioni (trame, ritagli) di ogni disegno
// trama della corteccia della specie (mattonella di tile metri alla scala s) e ombra del cilindro, per il tronco disegnato
const stBarkDefs = (S, s, id) => `<defs><pattern id="${id}" patternUnits="userSpaceOnUse" width="${+Math.max(S.tile * s, 6).toFixed(2)}" height="${+Math.max(S.tile * s, 6).toFixed(2)}">`
  + `<image href="${stImg(S, "bark")}" width="${+Math.max(S.tile * s, 6).toFixed(2)}" height="${+Math.max(S.tile * s, 6).toFixed(2)}" preserveAspectRatio="none"/></pattern>`
  + `<linearGradient id="${id}g" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity=".5"/><stop offset=".38" stop-color="#000" stop-opacity="0"/>`
  + `<stop offset=".62" stop-color="#fff" stop-opacity=".06"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></linearGradient></defs>`;
// sagoma del tronco disegnato: la forma del tronco del modello (cono, allargamento alla base del 15% più basso, flare),
// larga a 1,3 m quanto la circonferenza c; fino a poco sotto la cima del tronco del modello
function stTrunkPath(cx, gy, s, c, st) {
  const { v, u, S } = st, L = v.L * u, fl = S.flare || 0, f = x => +x.toFixed(2);
  const prof = z => (1 - z) * (z < 0.15 ? 1 + fl * (1 - z / 0.15) : 1);
  const R0 = c / (2 * Math.PI) / prof(Math.min(1.3 / L, 0.9)), yEnd = Math.min(v.top * u, L) * 0.92, N = 30, a = [], b = [];
  for (let i = 0; i <= N; i++) { const y = yEnd * i / N, r = Math.max(R0 * prof(y / L) * s, 0.5);
    a.push(`${f(cx - r)} ${f(gy - y * s)}`); b.unshift(`${f(cx + r)} ${f(gy - y * s)}`); }
  return `M${a.join("L")}L${b.join("L")}z`;
}
// larghezza dell'immagine di lato, in metri (lo spazio che occupa nel disegno)
const stSideW = st => st.v.side.w * st.u * st.kx;
// albero dettagliato di lato, centrato in cx sul terreno gy, alla scala s: tronco dietro, immagine, tronco davanti
// sotto il primo ramo. est: tronco stimato (più chiaro, come nel disegno schematico)
function stSide(cx, gy, s, c, st, est) {
  const { v, u, kx, S } = st, iw = v.side.w * u * kx * s, ih = v.side.h * u * s, x0 = cx - iw / 2, f = x => +x.toFixed(2);
  const tx = x0 + v.side.tx * u * kx * s, id = `st${++stUid}`, yb = gy - v.hb * u * s;
  const trunk = c > 0 ? `<g${est ? ' opacity=".55"' : ""}><path d="${stTrunkPath(tx, gy, s, c, st)}" fill="url(#${id})"/><path d="${stTrunkPath(tx, gy, s, c, st)}" fill="url(#${id}g)"/></g>` : "";
  return stBarkDefs(S, s, id) + trunk
    + `<image href="${stSideImg(st)}" x="${f(x0)}" y="${f(gy - v.side.gy * u * s)}" width="${f(iw)}" height="${f(ih)}" preserveAspectRatio="none"/>`
    + (trunk ? `<clipPath id="${id}c"><rect x="0" y="${f(yb)}" width="9999" height="${f(gy - yb + 1)}"/></clipPath><g clip-path="url(#${id}c)">${trunk}</g>` : "");
}
// legno della sezione a 1,3 m: cerchio della circonferenza mappata, con qualche anello
const stWood = (cx, cy, R) => { const f = x => +x.toFixed(2), id = `st${++stUid}w`;
  return `<defs><radialGradient id="${id}"><stop offset="0" stop-color="#e6c690"/><stop offset=".85" stop-color="#d4ad72"/><stop offset="1" stop-color="#b98a4e"/></radialGradient></defs>`
    + `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(R)}" fill="url(#${id})" stroke="#5a3514" stroke-width="1"/>`
    + (R >= 6 ? [0.3, 0.55, 0.78].map(k => `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(R * k)}" fill="none" stroke="#a87a43" stroke-opacity=".45" stroke-width=".7"/>`).join("") : ""); };
// tronco tagliato a 1,3 m visto dall'alto, raggio R px (la circonferenza mappata): la corteccia del modello sotto 1,3 m
// (l'allargamento alla base), ritagliata a 1,5 R (i rami che partono più in basso non si vedono), e il legno
function stCut(cx, cy, R, st) {
  const S = st.S, iw = S.cut.span / S.cut.r * R, id = `st${++stUid}k`, f = x => +x.toFixed(2);
  return `<clipPath id="${id}"><circle cx="${f(cx)}" cy="${f(cy)}" r="${f(R * 1.5)}"/></clipPath>`
    + `<image href="${stImg(S, "cut")}" x="${f(cx - iw / 2)}" y="${f(cy - iw / 2)}" width="${f(iw)}" height="${f(iw)}" clip-path="url(#${id})"/>` + stWood(cx, cy, R);
}
// chioma vista dall'alto, centrata, larga in media quanto il diameter_crown w (px)
function stTop(cx, cy, Wpx, st) {
  const { v } = st, k = Wpx / ((v.Wx + v.Wz) / 2), iw = v.topv.w * k, ih = v.topv.h * k, f = x => +x.toFixed(2);
  return `<image href="${stTopImg(st)}" x="${f(cx - iw / 2)}" y="${f(cy - ih / 2)}" width="${f(iw)}" height="${f(ih)}"/>`;
}
