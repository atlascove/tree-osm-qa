// Disegni dettagliati delle finestre di confronto (Tronco a confronto, Tronco visto dall'alto, i primi tre di Alberi
// da record): prepara le immagini dei modelli di SeedThree (https://github.com/SkyeShark/SeedThree, MIT) per le specie
// di seedthree/species.json. Uso, dalla cartella seedthree/: npm install (una volta), poi npm run bake.
//
// 1. Scarica SeedThree alla versione di species.json in seedthree/vendor/ (solo il codice e le texture delle specie).
// 2. Legge gli alberi delle regioni (data/regions) e dei monumentali (data/world): per ogni specie le varianti che
//    servono, cioè le coppie (classe di altezza, classe chioma/altezza) degli alberi con un'altezza leggibile.
// 3. Disegna con Chrome senza finestra le varianti che mancano (di lato e dall'alto, con il tronco sottile: quello
//    vero lo disegna la pagina), il tronco tagliato a 1,3 m di ogni specie e la corteccia; toglie le varianti che non
//    servono più. Scrive seedthree/img/<specie>/… e seedthree/img/manifest.json, letto dalla pagina.
// Opzioni: --all rifà tutte le immagini (per esempio dopo aver cambiato la versione di SeedThree).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import puppeteer from 'puppeteer-core';
import sharp from 'sharp';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '..');
const CFG = JSON.parse(fs.readFileSync(path.join(HERE, 'species.json'), 'utf8'));
const SHA = CFG.commit, VENDOR = path.join(HERE, 'vendor', `SeedThree-${SHA.slice(0, 12)}`), IMG = path.join(HERE, 'img');
const MAN = path.join(IMG, 'manifest.json');
const ALL = process.argv.includes('--all');
// classi: altezza a passi di ×1,6, chioma/altezza a passi di ×1,25 (la pagina usa le stesse: STEPS nel manifest)
const STEPS = { h: 1.6, wh: 1.25 };
const LIMITS = { h: [2, 120], wh: [0.1, 4] };   // fuori da qui niente variante: l'albero resta schematico
const THIN_HC = 50;   // tronco del modello nelle varianti (altezza/circonferenza): sottile, lo copre quello della pagina
const STOCKY_HC = 3;  // altezza/circonferenza minima per il disegno: tronchi più tozzi restano schematici (pagina e
                      // scripts/seedthree_report.py lo leggono dal manifest, come passi, limiti e thin)
const TYP_HC = 12;    // tronco del modello tagliato a 1,3 m (solo la forma: la pagina lo porta alla circonferenza)
// grandezza delle immagini: il doppio di quella della finestra (schermi ad alta densità), WebP qualità 60
const PX = { side: 336, top: 380, cut: 380, bark: 160 };
const WEBP = { quality: 60, alphaQuality: 70, effort: 6 };

const log = (...a) => console.log(...a);
const exists = (p) => fs.existsSync(p);
const norm = (s) => String(s ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

// ---- 1. SeedThree alla versione scelta: il codice (src/) e le texture di corteccia e foglie delle specie usate
const UA = { 'User-Agent': 'dendrosm-seedthree-bake' };
async function getJSON(u) { const r = await fetch(u, { headers: UA }); if (!r.ok) throw new Error(`${u}: ${r.status}`); return r.json(); }
async function download(rel) {
  const out = path.join(VENDOR, rel);
  if (exists(out)) return;
  const r = await fetch(`https://raw.githubusercontent.com/SkyeShark/SeedThree/${SHA}/${rel}`, { headers: UA });
  if (!r.ok) throw new Error(`${rel}: ${r.status}`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, Buffer.from(await r.arrayBuffer()));
}
// preset di una specie (src/species/*.js): nome latino, corteccia, foglie
function presets() {
  const dir = path.join(VENDOR, 'src', 'species'), out = {};
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.js'))) {
    const s = fs.readFileSync(path.join(dir, f), 'utf8'), key = s.match(/export const (\w+) = \{/)?.[1];
    const g = (k) => s.match(new RegExp(`\\n\\s+${k}: '([^']+)'`))?.[1];
    if (key && g('latin')) out[key] = { key, latin: g('latin'), bark: g('bark'), leaf: g('leaf'), tile: Number(s.match(/tileWorldSize: ([\d.]+)/)?.[1]) || 1.5 };
  }
  return out;
}
async function ensureVendor() {
  let tree = null;
  const listing = async () => tree ??= (await getJSON(`https://api.github.com/repos/SkyeShark/SeedThree/git/trees/${SHA}?recursive=1`)).tree.filter((t) => t.type === 'blob').map((t) => t.path);
  if (!exists(path.join(VENDOR, 'src', 'api', 'seedthree.js'))) {
    log(`Scarico SeedThree ${SHA.slice(0, 7)} (codice)…`);
    for (const p of (await listing()).filter((p) => p.startsWith('src/') || p === 'LICENSE')) await download(p);
  }
  const P = presets();
  for (const key of Object.values(CFG.species)) {
    const sp = P[key];
    if (!sp) throw new Error(`SeedThree non ha la specie "${key}" (species.json)`);
    const pre = [`assets/bark/${sp.bark.replace('_albedo.png', '')}`, `assets/leaves/${sp.leaf.replace(/(_albedo)?\.png$/, '')}`];
    const mark = path.join(VENDOR, `.assets-${key}`);
    if (exists(mark)) continue;
    log(`Scarico le texture di ${sp.latin}…`);
    for (const p of (await listing()).filter((p) => pre.some((x) => p.startsWith(x)))) await download(p);
    fs.writeFileSync(mark, '');
  }
  return P;
}

// ---- 2. Varianti necessarie, dagli alberi dei dati (le stesse regole della pagina: lenM, classi, limiti)
const LEN_UNITS = { m: 1, cm: 0.01, mm: 0.001, km: 1000, ft: 0.3048, in: 0.0254 };
const LEN_ALIASES = { metre: 'm', metres: 'm', meter: 'm', meters: 'm', mt: 'm', mtr: 'm', feet: 'ft', foot: 'ft', inch: 'in', inches: 'in' };
const LEN_RE = /^\s*([+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+))(\s*)([a-zA-Z]*)\s*$/;
const FEET_INCH = /^\s*(?:(\d+)\s*(?:'|’|′|ft|feet|foot)\s*)?(?:(\d+(?:[.,]\d+)?)\s*(?:"|''|”|″|in|inch|inches)\s*)?$/i;
const AMBIG_COMMA = /^[+-]?[1-9]\d{0,2},\d{3}$/;
function lenM(v) {   // come lenM di index.html (metri; null se non è leggibile)
  if (v == null) return null;
  const s = String(v);
  let m = LEN_RE.exec(s);
  if (m) {
    if (AMBIG_COMMA.test(m[1])) return null;
    const n = Number(m[1].replace(',', '.'));
    if (!m[3]) return n;
    const u = m[3].toLowerCase(), c = Object.hasOwn(LEN_ALIASES, u) ? LEN_ALIASES[u] : u;
    return Object.hasOwn(LEN_UNITS, c) ? n * LEN_UNITS[c] : null;
  }
  m = FEET_INCH.exec(s);
  return m && (m[1] || m[2]) ? Number(m[1] || 0) * 0.3048 + Number((m[2] || '0').replace(',', '.')) * 0.0254 : null;
}
const cls = (x, s) => Math.round(Math.log(x) / Math.log(s));
function readTrees(latins) {
  const want = new Map(latins.map((l) => [norm(l), l])), out = Object.fromEntries(latins.map((l) => [l, []]));
  const files = fs.readdirSync(path.join(ROOT, 'data', 'regions')).filter((f) => f.endsWith('.geojson.gz') && !f.endsWith('.min.geojson.gz'))
    .map((f) => path.join(ROOT, 'data', 'regions', f));
  const world = path.join(ROOT, 'data', 'world', 'monumental.geojson.gz');
  if (exists(world)) files.push(world);
  const seen = new Set();
  for (const f of files) {
    const d = JSON.parse(zlib.gunzipSync(fs.readFileSync(f)).toString('utf8'));
    for (const ft of d.features ?? []) {
      const p = ft.properties ?? {};
      if (p.stump || !p.species) continue;
      const l = want.get(norm(p.sp_key || p.species));
      if (!l || seen.has(p.id)) continue;
      seen.add(p.id);
      const h = lenM(p.height), cd = lenM(p.diameter_crown);
      if (h > 0) out[l].push({ h, wh: cd > 0 ? cd / h : null });
    }
  }
  return out;
}
function plan(trees) {
  const ok = (v, [a, b]) => v >= a && v <= b;
  const t = trees.filter((x) => ok(x.h, LIMITS.h));
  const wks = t.filter((x) => x.wh && ok(x.wh, LIMITS.wh)).map((x) => cls(x.wh, STEPS.wh)).sort((a, b) => a - b);
  const wk0 = wks.length ? wks[wks.length >> 1] : cls(0.6, STEPS.wh);   // chioma non mappata: la classe mediana della specie
  const need = new Set();
  for (const x of t) {
    if (x.wh && !ok(x.wh, LIMITS.wh)) continue;
    need.add(`${cls(x.h, STEPS.h)}_${x.wh ? cls(x.wh, STEPS.wh) : wk0}`);
  }
  const hks = t.map((x) => cls(x.h, STEPS.h)).sort((a, b) => a - b);
  return { need, wk0, hk0: hks.length ? hks[hks.length >> 1] : cls(8, STEPS.h), n: trees.length };
}
// «Albero tipico» della scheda della specie (species_template.html, typTree): alto la mediana dell'altezza, con la
// circonferenza altezza ÷ mediana di altezza/circonferenza e la chioma circonferenza × mediana di chioma/circonferenza,
// dalle mediane di species/records.json (scripts/build_species.py). La sua variante si prepara anche se nessun albero
// mappato la usa. { latino: { h, wh } }; vuoto senza il file
function typicalTrees() {
  const f = path.join(ROOT, 'species', 'records.json'), out = {};
  if (!exists(f)) return out;
  for (const r of JSON.parse(fs.readFileSync(f, 'utf8')).list ?? []) {
    const h = r.med?.height?.[0], hc = r.med?.h_c?.[0], rc = r.med?.cr_c?.[0];
    if (h > 0 && hc > 0) out[norm(r.name)] = { h, wh: rc > 0 ? rc / hc : null }   // chioma/altezza = (h / hc × rc) / h;
  }
  return out;
}

// ---- 3. Disegno
const toWebp = (dataUrl, size, side, out) => {
  const img = sharp(Buffer.from(dataUrl.split(',')[1], 'base64'));
  return img.metadata().then((m) => {
    const k = side ? size / m.height : size / Math.max(m.width, m.height);
    return sharp(Buffer.from(dataUrl.split(',')[1], 'base64')).resize(Math.max(1, Math.round(m.width * k)), Math.max(1, Math.round(m.height * k)))
      .webp(WEBP).toFile(out);
  });
};
function chrome() {
  const c = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];
  const p = c.find((x) => x && exists(x));
  if (!p) throw new Error('Chrome o Edge non trovato: indicarne il percorso nella variabile CHROME');
  return p;
}

const P = await ensureVendor();
const latins = Object.keys(CFG.species);
log('Leggo gli alberi delle regioni e dei monumentali…');
const allLatin = Object.values(P).map((p) => p.latin);
const trees = readTrees([...new Set([...latins, ...allLatin])]);
const old = exists(MAN) ? JSON.parse(fs.readFileSync(MAN, 'utf8')) : null;
const reuse = old && old.seedthree === SHA && !ALL;
const man = { seedthree: SHA, steps: STEPS, limits: LIMITS, thin: THIN_HC, stocky: STOCKY_HC, species: {} };

const server = await createServer({
  configFile: false, root: path.join(HERE, 'bake'), publicDir: path.join(VENDOR, 'assets'), logLevel: 'warn', clearScreen: false,
  resolve: { alias: { '@st': path.join(VENDOR, 'src') } }, server: { port: 5392, strictPort: false, fs: { allow: [HERE] } },
});
await server.listen();
const browser = await puppeteer.launch({ executablePath: chrome(), headless: true, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--enable-gpu'] });
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => log('  [pagina]', e.message));
  await page.goto(server.resolvedUrls.local[0], { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction('window.bakeReady === true', { timeout: 300000 });
  const typ = typicalTrees();
  for (const latin of latins) {
    const key = CFG.species[latin], sp = P[key], dir = path.join(IMG, key), pl = plan(trees[latin]);
    // la variante dell'albero tipico della scheda, se le sue misure sono dentro i limiti (come plan)
    const ty = typ[norm(latin)];
    if (ty && ty.h >= LIMITS.h[0] && ty.h <= LIMITS.h[1] && (!ty.wh || (ty.wh >= LIMITS.wh[0] && ty.wh <= LIMITS.wh[1]))) {
      pl.need.add(`${cls(ty.h, STEPS.h)}_${ty.wh ? cls(ty.wh, STEPS.wh) : pl.wk0}`);
    }
    fs.mkdirSync(dir, { recursive: true });
    const prev = reuse ? old.species[latin] : null;
    const S = man.species[latin] = { key, tile: sp.tile, wk0: pl.wk0, flare: prev?.flare ?? null, cut: prev?.cut ?? null, v: {} };
    let made = 0, kept = 0;
    for (const k of [...pl.need].sort()) {
      if (prev?.v?.[k] && exists(path.join(dir, `${k}_side.webp`)) && exists(path.join(dir, `${k}_top.webp`))) { S.v[k] = prev.v[k]; kept++; continue; }
      const [hk, wk] = k.split('_').map(Number), h = STEPS.h ** hk, w = h * STEPS.wh ** wk;
      const r = await page.evaluate((j) => window.bake(j), { species: key, h, w, c: h / THIN_HC, views: ['side', 'top'] });
      await toWebp(r.images.side, PX.side, true, path.join(dir, `${k}_side.webp`));
      await toWebp(r.images.top, PX.top, false, path.join(dir, `${k}_top.webp`));
      const m = r.meta;
      // ok: la chioma di lato entro il 15% e i rami non aperti o chiusi a forza (altrimenti la pagina resta schematica)
      S.v[k] = { ok: !m.forced && Math.abs(m.Wx / w - 1) <= 0.15 ? 1 : 0, H: m.H, Wx: m.Wx, Wz: m.Wz, L: m.L, top: m.top, hb: m.hb, side: m.side, topv: m.topv };
      S.flare = m.flare;
      made++;
      if (made % 10 === 0) log(`  ${latin}: ${made} varianti disegnate…`);
    }
    if (!S.cut || !exists(path.join(dir, 'cut.webp'))) {   // il tronco tagliato: uno per specie, la classe mediana
      const h = STEPS.h ** pl.hk0, w = h * STEPS.wh ** pl.wk0;
      const r = await page.evaluate((j) => window.bake(j), { species: key, h, w, c: h / TYP_HC, views: ['cut'] });
      await toWebp(r.images.cut, PX.cut, false, path.join(dir, 'cut.webp'));
      S.cut = r.meta.cut; S.flare = r.meta.flare;
    }
    if (!exists(path.join(dir, 'bark.webp'))) {
      await sharp(path.join(VENDOR, 'assets', 'bark', sp.bark)).resize(PX.bark, PX.bark).webp({ quality: 70 }).toFile(path.join(dir, 'bark.webp'));
    }
    // varianti che non servono più
    let removed = 0;
    for (const f of fs.readdirSync(dir)) {
      const k = f.match(/^(-?\d+_-?\d+)_(side|top)\.webp$/)?.[1];
      if (k && !S.v[k]) { fs.unlinkSync(path.join(dir, f)); removed += f.endsWith('_side.webp') ? 1 : 0; }
    }
    const usable = Object.values(S.v).filter((v) => v.ok).length;
    log(`${latin}: ${pl.n} alberi con altezza, ${pl.need.size} varianti (${usable} usabili): ${made} nuove, ${kept} già pronte, ${removed} tolte`);
    // manifest dopo ogni specie (con le specie non ancora rifatte com'erano): se il comando si interrompe, le varianti
    // già disegnate restano buone per la volta dopo
    fs.writeFileSync(MAN, JSON.stringify({ ...man, species: { ...(reuse ? old.species : {}), ...man.species } }));
  }
} finally {
  await browser.close();
  await server.close();
}
// specie che non servono più (tolte da species.json): via le cartelle
for (const f of fs.readdirSync(IMG, { withFileTypes: true })) {
  if (f.isDirectory() && !Object.values(CFG.species).includes(f.name)) { fs.rmSync(path.join(IMG, f.name), { recursive: true }); log(`Tolta la cartella ${f.name}`); }
}
fs.writeFileSync(MAN, JSON.stringify(man));
fs.copyFileSync(path.join(VENDOR, 'LICENSE'), path.join(IMG, 'SeedThree-LICENSE.txt'));   // licenza MIT di SeedThree, con le immagini
const kb = (d) => fs.readdirSync(d, { withFileTypes: true }).reduce((a, f) => a + (f.isDirectory() ? kb(path.join(d, f.name)) : fs.statSync(path.join(d, f.name)).size), 0);
log(`Immagini in seedthree/img: ${(kb(IMG) / 1048576).toFixed(1)} MB`);
// specie di SeedThree con alberi nelle regioni ma senza immagini (da aggiungere a species.json, dopo averle provate)
const missing = Object.values(P).filter((p) => !latins.includes(p.latin) && trees[p.latin]?.length).map((p) => `${p.latin} (${trees[p.latin].length})`);
if (missing.length) log(`Specie di SeedThree con alberi nei dati ma senza disegni: ${missing.join(', ')}`);
