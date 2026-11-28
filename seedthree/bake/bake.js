// Disegna un modello di SeedThree adattato alle misure di un albero (altezza, larghezza della chioma, circonferenza a
// 1,3 m), su fondo trasparente: di lato e dall'alto (variante) oppure tagliato a 1,3 m e visto dall'alto, senza foglie
// (tronco). Lo usa seedthree/bake.mjs: window.bake(job) -> { images: { side, top } o { cut } (PNG data URL), meta }.
// Le misure in meta sono in metri del modello; la pagina del sito le porta alla scala dell'albero.
import * as THREE from 'three/webgpu';
import { generate, buildAssets, placeholderAssets, setWind } from '@st/api/seedthree.js';
import { generateSkeleton } from '@st/core/weber-penn.js';
import { Rng } from '@st/core/rng.js';
import { SPECIES } from '@st/species/index.js';

const renderer = new THREE.WebGPURenderer({ antialias: true, alpha: true, forceWebGL: new URLSearchParams(location.search).has('webgl') });
renderer.setPixelRatio(1);
renderer.setClearColor(0x000000, 0);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
document.body.appendChild(renderer.domElement);
await renderer.init();
setWind({ strength: 0 });   // albero fermo

const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0xe8f0ff, 0x5a4a38, 1.6));
const sun = new THREE.DirectionalLight(0xfff4e2, 2.6);
scene.add(sun, sun.target);

const loader = new THREE.TextureLoader(), assetCache = {};
const loadTexture = async (path, { srgb }) => {
  const t = await loader.loadAsync(path);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  return t;
};
const assetsFor = async (species) => assetCache[species] ??= await buildAssets({ species, loadTexture, assetsDir: '' });
const lod0 = (group) => (group.levels.find((l) => l.object.userData?.lodName === 'LOD0') ?? group.levels[0]).object;

// tronco dallo scheletro (lo stesso che SeedThree usa per la mesh): raggio e centro all'altezza y, raggio alla base,
// lunghezza, cima e base della chioma (il primo ramo principale)
function trunkAt(shaped, seed, y) {
  const { stems } = generateSkeleton(shaped.params, new Rng(`${shaped.name}:${seed}`));
  const t = stems.find((s) => s.level === 0);
  const hb = Math.min(...stems.filter((s) => s.level === 1).map((s) => s.points[0].y), Infinity);
  const extra = { rBase: t.radii[0], trunkLen: t.length, hb: isFinite(hb) ? hb : t.points.at(-1).y * 0.3, top: t.points.at(-1).y };
  for (let i = 1; i < t.points.length; i++) {
    const a = t.points[i - 1], b = t.points[i];
    if (b.y >= y) {
      const k = (y - a.y) / Math.max(b.y - a.y, 1e-9);
      return { r: t.radii[i - 1] + (t.radii[i] - t.radii[i - 1]) * k, x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, ...extra };
    }
  }
  return { r: t.radii.at(-1), x: 0, z: 0, ...extra };
}
const bbox = (obj) => { obj.updateMatrixWorld(true); return new THREE.Box3().setFromObject(obj, true); };
function measure(res, seed) {
  const b = bbox(lod0(res.group));
  return { H: b.max.y, Wx: b.max.x - b.min.x, Wz: b.max.z - b.min.z, box: b, tr: trunkAt(res.shaped, seed, 1.3) };
}

// valori della specie: il modello predefinito (altezza H0, chioma W0) e il preset, per tarare la densità
const baseCache = {};
function baseOf(species) {
  if (baseCache[species]) return baseCache[species];
  const sp = SPECIES[species];
  const m = measure(generate({ species, seed: 1, controls: { trunks: 1 }, assets: placeholderAssets(species), lod: {} }), 1);
  return baseCache[species] = { p: sp.params, H0: m.H, W0: (m.Wx + m.Wz) / 2, keys: new Set((sp.controls ?? []).map((d) => d.key)),
    leafSize: sp.foliage?.size, curtain: sp.foliage?.mode === 'willowCurtains' ? sp.foliage.length : null };
}

// Densità dai valori del preset. Più alto del modello: più rami (rametti e foglie hanno misure assolute, altrimenti la
// chioma resta rada). Chioma più larga del modello rispetto all'altezza: più rami principali (non una stella di pochi
// rami lunghi). Rametti e foglie secondo la larghezza della chioma, non l'altezza (un albero alto con la chioma stretta
// li ha come uno piccolo, altrimenti da soli fanno la chioma larga). Il ciliegio, fatto per un albero da frutto, anche
// più pieno; il salice piangente con le tende ricadenti in proporzione all'albero
function density(job, B) {
  const { p, H0, W0, keys } = B;
  const cherry = job.species === 'cherry';
  const f = Math.max(1, job.h / H0);
  const wide = Math.max(1, (job.w / job.h) / (W0 / H0));
  const fs = Math.max(1, job.w / W0);
  const k = (e) => Math.pow(f, e) * Math.pow(wide, e * 1.2), ks = (e) => Math.pow(fs, e);
  const narrow = job.w / job.h < 0.65 * (W0 / H0);
  const b = p.branches, last = p.levels - 1, po = { branches: {}, length: {} };
  po.branches[1] = Math.min(Math.max(30, b[1]), Math.round(b[1] * (cherry ? 1.25 : 1) * k(0.6)));
  if (b[2]) po.branches[2] = Math.min(Math.max(48, b[2]), Math.round(b[2] * (cherry ? 1.375 : 1) * k(0.5)));
  if (b[3]) po.branches[3] = Math.min(Math.max(30, b[3]), Math.round(b[3] * (cherry ? 1.2 : 1) * k(0.3)));
  for (const key of ['lengthAbsolute', 'lengthMin', 'lengthMax']) if (p[key]?.[last]) po[key] = { [last]: p[key][last] * ks(0.6) };
  if (cherry && !narrow) po.length[2] = 0.44;   // rami secondari più lunghi: riempiono i vuoti, chioma più tonda
  const c = {};
  if (keys.has('leafSize') && B.leafSize) c.leafSize = B.leafSize * (cherry ? 1.18 : 1) * ks(0.45);
  if (cherry && keys.has('leavesPerBranch')) c.leavesPerBranch = Math.min(22, Math.round(14 * k(0.3)));
  if (keys.has('curtainLength') && B.curtain) {
    const r = Math.min(job.h / H0, (job.w / job.h) / (W0 / H0) * job.h / H0);
    c.curtainLength = Math.min(7, Math.max(2, B.curtain * r));
  }
  return { po, c };
}

// Adatta il modello: altezza (lunghezza del tronco), chioma (tre modi, uno dopo l'altro: rami principali più lunghi o
// più corti; al limite più aperti o più chiusi; chiusi del tutto e ancora troppo larga, rami secondari più corti),
// infine il tronco (il raggio a 1,3 m è proporzionale a ratio, con la stessa forma)
function fit(job) {
  const { species, seed = 1, h, c, w } = job;
  const ph = placeholderAssets(species), B = baseOf(species), D = density(job, B);
  const ctl = { trunks: 1, height: h * B.p.scale / B.H0, trunkThickness: 1, ...D.c };
  let L1 = B.p.length[1], L2 = D.po.length[2] ?? B.p.length[2], ang = B.p.downAngle[1], res, m;
  const set = () => { ctl.paramOverrides = { ...D.po, length: { ...D.po.length, 1: L1, ...(L2 != null ? { 2: L2 } : {}) }, downAngle: { 1: ang } }; };
  set();
  const run = () => { res = generate({ species, seed, controls: ctl, assets: ph, lod: {} }); m = measure(res, seed); };
  const N = 14;
  for (let it = 0; it < N; it++) {
    run();
    const W = (m.Wx + m.Wz) / 2;
    if (Math.abs(m.H / h - 1) < 0.01 && Math.abs(W / w - 1) < 0.02 && it > 0) break;
    ctl.height *= h / m.H;
    const want = L1 * Math.pow(w / W, 0.9);
    if (want < 0.15 && ang <= 12.01 && W > w && L2 != null) L2 = Math.max(0.1, L2 * Math.pow(w / W, 0.9));
    else if (want < 0.15 || want > 2.5) ang = Math.min(88, Math.max(12, ang * Math.pow(w / W, 1.2)));
    L1 = Math.min(2.5, Math.max(0.15, want));
    set();
    if (it === N - 1) run();
  }
  ctl.trunkThickness *= (c / (2 * Math.PI)) / m.tr.r;
  // forzata: rami aperti di oltre 30° rispetto al preset (chiome larghe: i rami scendono fino a terra); chiuderli per
  // le chiome strette dà alberi colonnari credibili
  return { ctl, forced: ang - B.p.downAngle[1] > 30 };
}

// rotazione attorno al tronco: di lato si vede la larghezza più vicina a quella voluta (la chioma non è tonda)
function bestTurn(obj, w) {
  let best = 0, err = Infinity;
  for (let a = 0; a < 180; a += 15) {
    obj.rotation.y = a * Math.PI / 180;
    const b = bbox(obj), e = Math.abs((b.max.x - b.min.x) - w);
    if (e < err) { err = e; best = obj.rotation.y; }
  }
  return obj.rotation.y = best;
}
// toglie l'albero dalla scena e libera la sua geometria (i materiali e le texture della specie restano, condivisi)
const clear = () => { for (const o of [...scene.children]) if (o.userData.tree) {
  scene.remove(o); o.traverse((x) => { if (x.geometry && !x.geometry.userData?.shared) x.geometry.dispose(); }); } };
function shot(cam, w, h) {
  renderer.setSize(w, h, false);
  renderer.domElement.width = w; renderer.domElement.height = h;
  renderer.render(scene, cam);
  return renderer.domElement.toDataURL('image/png');
}
const r3 = (v) => +v.toFixed(3);

window.bake = async (job) => {
  const { species, seed = 1, w } = job;
  const { ctl, forced } = fit(job);
  const assets = await assetsFor(species);
  ctl.paramOverrides = { ...ctl.paramOverrides, radialSegments: { 0: 32, 1: 10 } };   // tronco rotondo: solo la mesh
  const LOD = { meshQuality: 1 };
  clear();
  const bare = job.views.includes('cut');
  const res = generate({ species, seed, controls: bare ? { ...ctl, showLeaves: false } : ctl, assets, lod: LOD });
  const tree = lod0(res.group);
  tree.userData.tree = true;
  scene.add(tree);
  const turn = bestTurn(tree, w);
  const m = measure(res, seed);
  { const ca = Math.cos(turn), sa = Math.sin(turn), { x, z } = m.tr; m.tr.x = x * ca + z * sa; m.tr.z = -x * sa + z * ca; }
  const b = m.box, images = {}, meta = {
    H: r3(m.H), Wx: r3(m.Wx), Wz: r3(m.Wz), c: r3(2 * Math.PI * m.tr.r), L: r3(m.tr.trunkLen), top: r3(m.tr.top), hb: r3(m.tr.hb),
    flare: res.shaped.params.flare || 0, tile: res.shaped.tileWorldSize ?? SPECIES[species].tileWorldSize ?? 1.5, forced,
  };
  if (job.views.includes('side')) {   // di lato, guardando lungo -z; terreno in basso (y = 0); 2 px di margine
    const S = 900 / b.max.y, x0 = b.min.x - 2 / S, y1 = b.max.y + 2 / S;
    const sw = Math.ceil((b.max.x - b.min.x) * S) + 4, sh = Math.ceil(b.max.y * S) + 4;
    const cam = new THREE.OrthographicCamera(x0, x0 + sw / S, y1, y1 - sh / S, 0.1, 500);
    cam.position.set(0, 0, 200); cam.lookAt(0, 0, 0);
    sun.position.set(-30, 50, 60); sun.target.position.set(0, b.max.y / 2, 0);
    images.side = shot(cam, sw, sh);
    meta.side = { w: r3(sw / S), h: r3(sh / S), gy: r3(y1), tx: r3(m.tr.x - x0) };   // metri: immagine, terreno dall'alto, tronco da sinistra
  }
  if (job.views.includes('top')) {   // dall'alto: x a destra, z in basso; il centro dell'immagine è il centro della chioma
    const ST = 600 / Math.max(b.max.x - b.min.x, b.max.z - b.min.z), x0 = b.min.x - 2 / ST, z0 = b.min.z - 2 / ST;
    const tw = Math.ceil((b.max.x - b.min.x) * ST) + 4, th = Math.ceil((b.max.z - b.min.z) * ST) + 4;
    const cam = new THREE.OrthographicCamera(x0, x0 + tw / ST, -z0, -z0 - th / ST, 0.1, 500);
    cam.up.set(0, 0, -1); cam.position.set(0, 300, 0); cam.lookAt(0, 0, 0);
    sun.position.set(-20, 80, 30); sun.target.position.set(0, 0, 0);
    images.top = shot(cam, tw, th);
    meta.topv = { w: r3(tw / ST), h: r3(th / ST) };
  }
  if (bare) {   // tagliato a 1,3 m: la camera sta a 1,3 m sul tronco e guarda in basso (sopra non c'è nulla)
    const R = Math.max(m.tr.rBase * 1.6, m.tr.r * 2.2), SC = 500 / (2 * R), cw = Math.ceil(2 * R * SC);
    const cam = new THREE.OrthographicCamera(-R, R, R, -R, 0, 20);
    cam.up.set(0, 0, -1); cam.position.set(m.tr.x, 1.3, m.tr.z); cam.lookAt(m.tr.x, 0, m.tr.z);
    sun.position.set(m.tr.x - 3, 10, m.tr.z + 2); sun.target.position.set(m.tr.x, 0, m.tr.z);
    images.cut = shot(cam, cw, cw);
    meta.cut = { span: r3(2 * R), r: r3(m.tr.r) };   // larghezza dell'immagine e raggio del tronco a 1,3 m
  }
  clear();
  return { images, meta };
};
window.bakeReady = true;
