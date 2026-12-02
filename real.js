import * as THREE from 'three';
import { TilesRenderer } from '3d-tiles-renderer';
import { CesiumIonAuthPlugin, GoogleCloudAuthPlugin, ReorientationPlugin, GLTFExtensionsPlugin, TileCompressionPlugin, UpdateOnChangePlugin } from '3d-tiles-renderer/plugins';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { Sky } from 'three/addons/objects/Sky.js';

// ---- API key: never stored in the repo. Asked once, kept in this browser only.
const qs = new URLSearchParams(location.search);
// public Cesium ion token (Swapnil's account, restricted to this site) so anyone can play without setup
const PUBLIC_TOKEN = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJub25jZSI6InhWWHc3UTR4THE1bG12U1UiLCJqdGkiOiIxNDM3OTMzZS1mN2U2LTQwZmMtOWFkNC03OTUwYTQ5ZThkYmQiLCJpZCI6NTYxMDUyLCJpc3MiOiJodHRwczovL2FwaS5jZXNpdW0uY29tIiwiYXVkIjoidW5kZWZpbmVkX2RlZmF1bHQiLCJpYXQiOjE3OTYxOTA5MTN9.K9qDSSjK1eHfmg2wxeTg8NWPUKUrusZKMmAwYcosCO4';
let KEY = qs.get('key') || localStorage.getItem('gmaps_key') || PUBLIC_TOKEN;
if (qs.get('key')) localStorage.setItem('gmaps_key', KEY);
if (!KEY) { KEY = (prompt('Cesium ion token ya Google Maps API key daalo. Ye sirf aapke browser mein save hogi.') || '').trim(); if (KEY) localStorage.setItem('gmaps_key', KEY); }
const LAT0 = 24.6000, LON0 = 73.7780;

// ---------- helpers ----------
let seed = 1411;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const rr = (a, b) => a + rnd() * (b - a);
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const PALETTE = {
  ground: 0xe9c9a2, groundRes: 0xeec7ad, park: 0x9fcf8a, forest: 0x7fb77a, scrub: 0xbfd08e,
  water: 0x6fc3e0, road: 0x9a8678, trunk: 0x6e625c, kerb: 0xfff6e8, line: 0xfff3d6,
  houses: [0xfff3e2, 0xf7e1c4, 0xf4c9a8, 0xe9a27b, 0xf2d59b, 0xbfe1ec, 0xf6d6dc, 0xffffff, 0xe7b88c, 0xd98c6a],
  roof: 0xfaf0e2, tree: [0x7fbf6a, 0x93c96f, 0x6aad63, 0xa7cf6e], trunkTree: 0x9a6b4c,
  hill: [0xd9a47c, 0xcf9a72, 0xc98f6a, 0xb7a06e],
};

// clay bump texture (fingerprint-ish noise)
function noiseTex(size = 256, scale = 1) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d'); const d = x.createImageData(size, size);
  for (let i = 0; i < d.data.length; i += 4) { const v = 128 + (rnd() - .5) * 70; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
  x.putImageData(d, 0, 0);
  // soft smudges
  for (let i = 0; i < 260; i++) { x.globalAlpha = .05; x.fillStyle = rnd() > .5 ? '#fff' : '#000'; x.beginPath(); x.arc(rnd() * size, rnd() * size, rr(4, 26), 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(scale, scale); return t;
}
const BUMP = noiseTex(64, 1);
function clay(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: .88, metalness: 0, bumpMap: BUMP, bumpScale: .9, ...extra });
}

// ---------- renderer / scene ----------
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true, logarithmicDepthBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.55;
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.5, 40000);
// physically based sky, warm late-morning sun over the Aravallis
const sky = new Sky(); sky.scale.setScalar(450000); scene.add(sky);
const su = sky.material.uniforms; su.turbidity.value = 6; su.rayleigh.value = 1.6; su.mieCoefficient.value = .004; su.mieDirectionalG.value = .8;
const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(58), THREE.MathUtils.degToRad(150)); su.sunPosition.value.copy(sunDir);
scene.fog = new THREE.Fog(0xcfd9e2, 1500, 9000);
scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7560, 2.2));
const sun = new THREE.DirectionalLight(0xfff0dd, 2.4); sun.position.copy(sunDir).multiplyScalar(500); scene.add(sun);

// ---------- Google Photorealistic 3D Tiles ----------
// Google key (AIza...) -> Google Map Tiles API directly; Cesium ion token (eyJ...) -> same Google 3D tiles via ion asset 2275207 (free plan, no card)
const ION = KEY.startsWith('eyJ');
const tiles = new TilesRenderer(ION ? undefined : 'https://tile.googleapis.com/v1/3dtiles/root.json');
tiles.registerPlugin(ION ? new CesiumIonAuthPlugin({ apiToken: KEY, assetId: '2275207', autoRefreshToken: true }) : new GoogleCloudAuthPlugin({ apiToken: KEY, autoRefreshToken: true }));
tiles.registerPlugin(new TileCompressionPlugin());
const draco = new DRACOLoader().setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
tiles.registerPlugin(new GLTFExtensionsPlugin({ dracoLoader: draco }));
// put Debari at the origin: ECEF -> local East-Up-South frame (x east, y up, z south)
{ const enu = new THREE.Matrix4(); tiles.ellipsoid.getEastNorthUpFrame(LAT0 * Math.PI / 180, LON0 * Math.PI / 180, 0, enu);
  const m = new THREE.Matrix4().makeRotationX(-Math.PI / 2).multiply(enu.invert());
  m.decompose(tiles.group.position, tiles.group.quaternion, tiles.group.scale); tiles.group.updateMatrixWorld(true); }
tiles.errorTarget = 6;
tiles.setCamera(camera); tiles.setResolutionFromRenderer(camera, renderer);
scene.add(tiles.group);
let tilesErr = '';
tiles.addEventListener('load-error', e => { tilesErr = String(e.error || e); console.warn('tiles', tilesErr); });

// ground height under a point, sampled from the photogrammetry mesh
const ray = new THREE.Raycaster(); ray.firstHitOnly = true; const DOWN = new THREE.Vector3(0, -1, 0);
let groundY = null; const gyCache = new Map();
function sampleGround(x, z, guess) {
  ray.set(new THREE.Vector3(x, 3000, z), DOWN); ray.far = 3600;
  const hit = ray.intersectObject(tiles.group, true)[0];
  return hit ? hit.point.y : null;
}

// ---------- data ----------
const D = await (await fetch('data.json')).json();
const LIM = 2900; // build radius around origin (m)
const inR = (p, r = LIM) => Math.abs(p[0]) < r && Math.abs(p[1]) < r;

// spatial hash of road segments
const CELL = 40; const roadGrid = new Map(); const segs = [];
const key = (i, j) => i * 100003 + j;
D.roads.forEach((r, ri) => {
  for (let k = 0; k < r.p.length - 1; k++) {
    const a = r.p[k], b = r.p[k + 1]; if (!inR(a, LIM + 400) && !inR(b, LIM + 400)) continue;
    const s = { a, b, w: r.w, ri }; const si = segs.push(s) - 1;
    const minx = Math.floor((Math.min(a[0], b[0]) - 20) / CELL), maxx = Math.floor((Math.max(a[0], b[0]) + 20) / CELL);
    const miny = Math.floor((Math.min(a[1], b[1]) - 20) / CELL), maxy = Math.floor((Math.max(a[1], b[1]) + 20) / CELL);
    for (let i = minx; i <= maxx; i++) for (let j = miny; j <= maxy; j++) { const kk = key(i, j); if (!roadGrid.has(kk)) roadGrid.set(kk, []); roadGrid.get(kk).push(si); }
  }
});
function segDist(x, z, s) {
  const [ax, az] = s.a, [bx, bz] = s.b; const dx = bx - ax, dz = bz - az; const L = dx * dx + dz * dz || 1;
  const t = clamp(((x - ax) * dx + (z - az) * dz) / L, 0, 1); const px = ax + dx * t, pz = az + dz * t;
  return [Math.hypot(x - px, z - pz), t];
}
function nearestRoad(x, z, ring = 1) {
  const i0 = Math.floor(x / CELL), j0 = Math.floor(z / CELL); let best = 1e9, bs = null, bt = 0;
  for (let i = i0 - ring; i <= i0 + ring; i++) for (let j = j0 - ring; j <= j0 + ring; j++) {
    const L = roadGrid.get(key(i, j)); if (!L) continue;
    for (const si of L) { const s = segs[si]; const [d, t] = segDist(x, z, s); const e = d - s.w / 2; if (e < best) { best = e; bs = s; bt = t; } }
  }
  return { d: best, s: bs, t: bt };
}

// occupancy grid for buildings/trees (2m)
const OC = 4; const occ = new Set();
const okey = (x, z) => Math.floor(x / OC) * 100003 + Math.floor(z / OC);
function areaFree(x, z, hw, hd) { for (let a = x - hw; a <= x + hw; a += OC) for (let b = z - hd; b <= z + hd; b += OC) if (occ.has(okey(a, b))) return false; return true; }
function mark(x, z, hw, hd) { for (let a = x - hw; a <= x + hw; a += OC) for (let b = z - hd; b <= z + hd; b += OC) occ.add(okey(a, b)); }

// collision grid from real building footprints (Overture)
function inPolyB(x, z, P) { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { if (((P[i][1] > z) !== (P[j][1] > z)) && (x < (P[j][0] - P[i][0]) * (z - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0])) c = !c; } return c; }
for (const rec of D.ob) {
  const pts = []; for (let i = 1; i < rec.length; i += 2) pts.push([rec[i], rec[i + 1]]);
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
  for (let x = Math.floor(x0 / OC) * OC + OC / 2; x < x1; x += OC) for (let z = Math.floor(z0 / OC) * OC + OC / 2; z < z1; z += OC) if (inPolyB(x, z, pts)) occ.add(okey(x, z));
}
// ---------- landmarks ----------
const SPECIAL = { 'Pacific Institute of Technology': 'Pacific University (PAHER)', 'Pacific Ground': 'Pacific Ground' };
const landmarks = [];
function pin(x, z, col, h = 16) {
  const g = new THREE.Group();
  const stem = new THREE.Mesh(new THREE.ConeGeometry(2.2, 7, 16), clay(col)); stem.rotation.x = Math.PI; stem.position.y = h - 4; g.add(stem);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(3.6, 24, 16), clay(col)); ball.position.y = h; g.add(ball);
  const dot = new THREE.Mesh(new THREE.SphereGeometry(1.4, 16, 12), clay(0xfff7ec)); dot.position.set(0, h, 2.9); g.add(dot);
  g.children.forEach(c => c.castShadow = true); g.position.set(x, 0, z); scene.add(g); return g;
}
for (const p of D.pois) { if (!inR(p.p) || !SPECIAL[p.n]) continue; const sp = SPECIAL[p.n]; const g = null; landmarks.push({ name: sp || p.n, x: p.p[0], z: p.p[1], g, kind: sp ? 'me' : 'poi' }); }
for (const p of (D.op || [])) { if (!inR(p.p)) continue; const big = /college|university|hospital|high_school|school/.test(p.c); const g = null; landmarks.push({ name: p.n, icon: p.i, x: p.p[0], z: p.p[1], g, kind: p.key ? 'me' : (big ? 'poi' : 'shop') }); }
for (const p of D.places) { if (!p.n || !inR(p.p, LIM + 600)) continue; landmarks.push({ name: p.n, x: p.p[0], z: p.p[1], kind: 'place' }); }
// ---------- scooty + rider ----------
const scooty = new THREE.Group();
{
  const red = clay(0xe2573a), cream = clay(0xfff3e2), dark = clay(0x3a2a24), skin = clay(0xc98a62), dup = clay(0xf2b33d);
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(.55, 1.3, 6, 12), red); body.rotation.x = Math.PI / 2; body.position.y = .85; body.scale.set(1, 1, .9);
  const front = new THREE.Mesh(new THREE.BoxGeometry(.9, 1.4, .35), red); front.position.set(0, 1.25, .95); front.rotation.x = -.25;
  const seat = new THREE.Mesh(new THREE.CapsuleGeometry(.32, .7, 4, 10), dark); seat.rotation.x = Math.PI / 2; seat.position.set(0, 1.35, -.35);
  const bar = new THREE.Mesh(new THREE.CapsuleGeometry(.08, 1, 4, 6), dark); bar.rotation.z = Math.PI / 2; bar.position.set(0, 2.05, 1.05);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(.2, 12, 8), new THREE.MeshStandardMaterial({ color: 0xfff6c8, emissive: 0xffe9a0, emissiveIntensity: 1.2 })); lamp.position.set(0, 1.9, 1.22);
  const wheelG = new THREE.TorusGeometry(.42, .17, 10, 20); const w1 = new THREE.Mesh(wheelG, dark); w1.rotation.y = Math.PI / 2; w1.position.set(0, .45, 1.05); const w2 = w1.clone(); w2.position.z = -.95;
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(.36, .7, 6, 12), dup); torso.position.set(0, 2.15, -.3); torso.rotation.x = .25;
  const head = new THREE.Mesh(new THREE.SphereGeometry(.34, 18, 14), skin); head.position.set(0, 2.95, -.15);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(.4, 18, 12, 0, 7, 0, Math.PI * .55), cream); helmet.position.copy(head.position).y += .05;
  const arm = new THREE.Mesh(new THREE.CapsuleGeometry(.11, .8, 4, 8), dup); arm.position.set(.32, 2.15, .4); arm.rotation.x = 1.1; const arm2 = arm.clone(); arm2.position.x = -.32;
  const leg = new THREE.Mesh(new THREE.CapsuleGeometry(.13, .7, 4, 8), clay(0x7b4b8f)); leg.position.set(.25, 1.45, .25); leg.rotation.x = 1.3; const leg2 = leg.clone(); leg2.position.x = -.25;
  const scarf = new THREE.Mesh(new THREE.BoxGeometry(.5, .08, 1.0), dup); scarf.position.set(.15, 2.55, -.85); scarf.rotation.x = .5; scarf.name = 'scarf';
  [body, front, seat, bar, lamp, w1, w2, torso, head, helmet, arm, arm2, leg, leg2, scarf].forEach(o => { o.castShadow = true; scooty.add(o); });
  scooty.userData.wheels = [w1, w2]; scooty.userData.scarf = scarf;
  scooty.scale.setScalar(1.25);
}
scene.add(scooty);
new GLTFLoader().setDRACOLoader(draco).load('models/rider.glb', g => {
  const m = g.scene; const box = new THREE.Box3().setFromObject(m); const size = box.getSize(new THREE.Vector3());
  const len = Math.max(size.x, size.z); m.scale.setScalar(1.85 / len); // ~1.85 m long scooty
  const b2 = new THREE.Box3().setFromObject(m); const c = b2.getCenter(new THREE.Vector3()); m.position.set(-c.x, -b2.min.y, -c.z);
  m.rotation.y = window.__riderYaw ?? 0;
  scooty.clear(); const pivot = new THREE.Group(); pivot.add(m); scooty.add(pivot); scooty.scale.setScalar(1);
  scooty.userData.wheels = []; scooty.userData.scarf = { rotation: {} }; scooty.userData.glb = true;
}, undefined, () => console.log('rider.glb not found, using built-in scooty'));
const shadowBlob = new THREE.Mesh(new THREE.CircleGeometry(1.6, 20), new THREE.MeshBasicMaterial({ color: 0x5a2d1a, transparent: true, opacity: .18, depthWrite: false }));
shadowBlob.rotation.x = -Math.PI / 2; shadowBlob.position.y = .22; scene.add(shadowBlob);

// ---------- state & spawn ----------
const car = { x: 0, z: 0, h: 0, v: 0, steer: 0 };
let camInit = false; let intro = 0; let frameN = 0;
function spawnAt(x, z) {
  let nr = nearestRoad(x, z); for (let r = 2; !nr.s && r < 30; r += 2) nr = nearestRoad(x, z, r);
  if (nr.s) { const s = nr.s; car.x = s.a[0] + (s.b[0] - s.a[0]) * nr.t; car.z = s.a[1] + (s.b[1] - s.a[1]) * nr.t; car.h = Math.atan2(s.b[0] - s.a[0], s.b[1] - s.a[1]); }
  else { car.x = x; car.z = z; }
  car.v = 0; camInit = false;
}
const startP = D.pois.find(p => p.n === 'Pacific Institute of Technology') || { p: [0, 0] };
{ // start: road in front of St. George (USM) School, Jamuna Nagar, Debari
  const S0 = D.start || [0, 0]; let best = null, bd = 1e9, bt = 0;
  for (const s of segs) { const [d, t] = segDist(S0[0], S0[1], s); if (d < bd) { bd = d; best = s; bt = t; } }
  if (best) { car.x = best.a[0] + (best.b[0] - best.a[0]) * bt; car.z = best.a[1] + (best.b[1] - best.a[1]) * bt; car.h = Math.atan2(best.b[0] - best.a[0], best.b[1] - best.a[1]); }
  const sp = pin(S0[0], S0[1], 0xf2b33d, 12); landmarks.push({ name: 'Start', icon: '🏠', x: car.x, z: car.z, g: sp, kind: 'me' }); sp.position.set(car.x + (S0[0] - car.x) * -1.6, 0, car.z + (S0[1] - car.z) * -1.6); window.__start = [car.x, car.z, car.h];
}

// ---------- input ----------
const keys = {};
const map = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'brake' };
addEventListener('keydown', e => { if (map[e.code]) { keys[map[e.code]] = true; e.preventDefault(); } if (e.code === 'KeyC') toggleCam(); });
addEventListener('keyup', e => { if (map[e.code]) keys[map[e.code]] = false; });
document.querySelectorAll('#pad button').forEach(b => {
  const k = b.dataset.k; const on = e => { e.preventDefault(); keys[k] = true; b.classList.add('on'); }; const off = e => { e.preventDefault(); keys[k] = false; b.classList.remove('on'); };
  b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointerleave', off); b.addEventListener('pointercancel', off);
});
let camMode = 0; function toggleCam() { camMode = (camMode + 1) % 3; camInit = false; }
document.getElementById('btnCam').onclick = toggleCam;
const placesEl = document.getElementById('places'), helpEl = document.getElementById('help');
document.getElementById('btnHelp').onclick = () => { helpEl.classList.toggle('hidden'); placesEl.classList.add('hidden'); };
document.getElementById('btnPlaces').onclick = () => { placesEl.classList.toggle('hidden'); helpEl.classList.add('hidden'); };
{
  const list = landmarks.filter(l => l.kind !== 'place').concat(landmarks.filter(l => l.kind === 'place'));
  placesEl.innerHTML = '<b>Kahan jaana hai?</b><br><br>';
  list.forEach(l => { const b = document.createElement('button'); b.innerHTML = `${l.kind === 'place' ? '🏘️' : (l.kind === 'me' ? '🎓' : '📍')} ${l.name} <small>${l.kind === 'place' ? 'gaon/basti' : ''}</small>`; b.onclick = () => { spawnAt(l.x, l.z); placesEl.classList.add('hidden'); }; placesEl.appendChild(b); });
}

// ---------- labels ----------
const labelEls = landmarks.map(l => { const d = document.createElement('div'); d.className = 'lbl ' + l.kind; d.textContent = (l.icon ? l.icon + ' ' : '') + l.name; document.body.appendChild(d); return d; });
const v3 = new THREE.Vector3();
function updateLabels() {
  const cand = [];
  landmarks.forEach((l, i) => {
    const el = labelEls[i]; const dist = Math.hypot(l.x - car.x, l.z - car.z);
    const maxD = l.kind === 'place' ? 1400 : l.kind === 'shop' ? 220 : l.kind === 'me' ? 900 : 450;
    el._show = false;
    if (dist > maxD || (l.name === 'Start' && dist < 35)) return;
    v3.set(l.x, (groundY ?? 540) + (l.kind === 'place' ? 40 : (l.g ? 26 : 9)), l.z).project(camera);
    if (v3.z > 1 || Math.abs(v3.x) > 1.05 || Math.abs(v3.y) > 1.05) return;
    const pr = l.kind === 'me' ? 0 : l.kind === 'place' ? 1 : l.kind === 'poi' ? 2 : 3;
    cand.push({ el, l, dist, pr, x: (v3.x + 1) / 2 * innerWidth, y: (1 - v3.y) / 2 * innerHeight });
  });
  cand.sort((a, b) => a.pr - b.pr || a.dist - b.dist);
  const placed = []; const MAX = innerWidth < 600 ? 6 : 10;
  for (const c of cand) {
    if (placed.length >= MAX) break;
    const w = c.l.name.length * 7.5 + 34, h = 28; const r = [c.x - w / 2, c.y - h, c.x + w / 2, c.y];
    if (r[1] < 150 && r[2] > innerWidth - 170) continue; // keep minimap area clear
    if (placed.some(p => !(r[2] < p[0] || r[0] > p[2] || r[3] < p[1] || r[1] > p[3]))) continue;
    placed.push(r); c.el._show = true; c.el.style.left = c.x + 'px'; c.el.style.top = c.y + 'px';
    c.el.style.opacity = clamp(1.3 - c.dist / 900, .55, 1);
  }
  labelEls.forEach(el => { const d = el._show ? 'block' : 'none'; if (el.style.display !== d) el.style.display = d; });
}

// ---------- minimap ----------
const mini = document.getElementById('mini'), mg = mini.getContext('2d');
const MM_SCALE = 0.55; // px per m at base canvas
const mmBase = document.createElement('canvas'); const MMR = 3200; mmBase.width = mmBase.height = Math.round(MMR * 2 * MM_SCALE);
{
  const g = mmBase.getContext('2d'); g.fillStyle = '#f6e2c7'; g.fillRect(0, 0, mmBase.width, mmBase.height);
  const T = (p) => [(p[0] + MMR) * MM_SCALE, (p[1] + MMR) * MM_SCALE];
  for (const a of D.areas) { if (a.line) continue; const c = a.k === 'water' ? '#8fd0ea' : a.k === 'residential' ? '#f1d3bd' : ['forest', 'wood', 'scrub'].includes(a.k) ? '#b9dca0' : ['park', 'pitch', 'playground'].includes(a.k) ? '#b9dca0' : null; if (!c) continue; g.fillStyle = c; g.beginPath(); a.p.forEach((p, i) => { const [x, y] = T(p); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.fill(); }
  g.lineCap = g.lineJoin = 'round';
  for (const pass of [0, 1]) for (const r of D.roads) {
    const big = r.c.startsWith('trunk'); g.strokeStyle = pass ? (big ? '#e9a27b' : '#ffffff') : '#d6b796'; g.lineWidth = Math.max(2.2, r.w * MM_SCALE) + (pass ? 0 : 2.5);
    g.beginPath(); r.p.forEach((p, i) => { const [x, y] = T(p); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke();
  }
}
function drawMini() {
  const W = mini.width, R = W / 2; const z = 2.2; // zoom
  mg.save(); mg.clearRect(0, 0, W, W); mg.beginPath(); mg.arc(R, R, R, 0, 7); mg.clip();
  mg.translate(R, R); mg.rotate(car.h + Math.PI); mg.scale(z, z);
  mg.drawImage(mmBase, -(car.x + MMR) * MM_SCALE, -(car.z + MMR) * MM_SCALE);
  for (const l of landmarks) { if (l.kind === 'place') continue; mg.fillStyle = l.kind === 'me' ? '#e2573a' : '#4a90c9'; mg.beginPath(); mg.arc((l.x - car.x) * MM_SCALE, (l.z - car.z) * MM_SCALE, 4 / z * 1.6, 0, 7); mg.fill(); }
  mg.restore();
  // player arrow
  mg.fillStyle = '#5a2d1a'; mg.beginPath(); mg.moveTo(R, R - 13); mg.lineTo(R + 9, R + 9); mg.lineTo(R, R + 4); mg.lineTo(R - 9, R + 9); mg.closePath(); mg.fill();
  // north marker
  const na = car.h + Math.PI; const nx = R + Math.sin(-na) * (R - 14), ny = R - Math.cos(-na) * (R - 14);
  mg.fillStyle = '#e2573a'; mg.font = 'bold 20px sans-serif'; mg.textAlign = 'center'; mg.textBaseline = 'middle'; mg.fillText('N', nx, ny);
}

// ---------- HUD ----------
const roadEl = document.getElementById('roadname'), spdEl = document.querySelector('#speed b');
let lastRoad = '';
function nearestPlace() { let b = null, bd = 1e9; for (const l of landmarks) if (l.kind === 'place') { const d = Math.hypot(l.x - car.x, l.z - car.z); if (d < bd) { bd = d; b = l; } } return b; }
function updateHUD(nr) {
  const r = nr.s ? D.roads[nr.s.ri] : null; const pl = nearestPlace();
  let txt = nr.d > 6 ? 'Kachchi zameen' : (r && r.n ? r.n : 'Gali (bina naam)');
  if (pl) txt += ' · ' + pl.name;
  if (txt !== lastRoad) { roadEl.textContent = txt; lastRoad = txt; }
  spdEl.textContent = Math.round(Math.abs(car.v) * 3.6);
}

// ---------- loop ----------
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
const clock = new THREE.Clock(); let hudT = 0;
function step(dt) {
  const nr = nearestRoad(car.x, car.z); const off = nr.d > 1.5;
  const maxV = off ? 9 : 17; const acc = keys.up ? 9 : 0; const brk = keys.down ? (car.v > .5 ? 22 : 6) : 0;
  car.v += (acc - (keys.down ? (car.v > .5 ? brk : brk) : 0)) * dt;
  if (keys.down && car.v <= .5) car.v = Math.max(car.v, -5);
  if (keys.brake) car.v *= Math.pow(.05, dt);
  if (!keys.up && !keys.down) car.v *= Math.pow(off ? .25 : .55, dt);
  car.v = clamp(car.v, -5, maxV); if (car.v > maxV) car.v = maxV;
  const st = (keys.left ? 1 : 0) - (keys.right ? 1 : 0); car.steer += (st - car.steer) * Math.min(1, dt * 8);
  car.h += car.steer * dt * 1.9 * clamp(Math.abs(car.v) / 6, 0, 1) * Math.sign(car.v || 1);
  const nx = car.x + Math.sin(car.h) * car.v * dt, nz = car.z + Math.cos(car.h) * car.v * dt;
  if (occ.has(okey(nx, nz)) && nr.d > 1) { car.v *= -.3; } else { car.x = nx; car.z = nz; }
  car.x = clamp(car.x, -LIM, LIM); car.z = clamp(car.z, -LIM, LIM);
  return nr;
}
function frame() {
  const dt = Math.min(clock.getDelta(), 1 / 20); const t = clock.elapsedTime;
  const nr = step(dt);
  if ((frameN++ % 3) === 0) { const gy = sampleGround(car.x, car.z, groundY); if (gy !== null && gy > 300 && gy < 1200) groundY = groundY === null ? gy : groundY + (gy - groundY) * .5; }
  const GY = groundY ?? 540;
  scooty.position.set(car.x, GY + .05 + Math.abs(Math.sin(t * 14)) * .03 * Math.min(1, Math.abs(car.v) / 5), car.z);
  scooty.rotation.set(0, car.h, -car.steer * .18 * clamp(car.v / 10, 0, 1));
  scooty.userData.wheels.forEach(w => w.rotation.x += car.v * dt * 2);
  scooty.userData.scarf.rotation.x = .5 + Math.sin(t * 18) * .15 * clamp(car.v / 8, 0, 1);
  shadowBlob.position.set(car.x, GY + .08, car.z);
  // camera
  const back = [15, 40, 75][camMode], up = [7.2, 36, 130][camMode];
  const tp = new THREE.Vector3(car.x - Math.sin(car.h) * back, GY + up, car.z - Math.cos(car.h) * back);
  const tl = new THREE.Vector3(car.x + Math.sin(car.h) * (camMode ? 6 : 14), GY + (camMode ? 0 : 2.6), car.z + Math.cos(car.h) * (camMode ? 6 : 14));
  if (intro < 1) { intro = Math.min(1, intro + dt / 3.2); const e = 1 - Math.pow(1 - intro, 3); tp.lerp(new THREE.Vector3(car.x - 520, GY + 480, car.z - 360), 1 - e); }
  if (!camInit) { camPos.copy(tp); camLook.copy(tl); camInit = true; }
  if (intro < 1) camPos.copy(tp); else camPos.lerp(tp, 1 - Math.pow(.02, dt)); camLook.lerp(tl, 1 - Math.pow(.001, dt));
  camera.position.copy(camPos); camera.lookAt(camLook);
  camera.fov += ((60 + clamp(car.v, 0, 17) * .6) - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix();
  // sun follows
  landmarks.forEach(l => { if (l.g) { l.g.children.forEach(c => { }); l.g.position.y = (l.gy ?? GY) + Math.sin(t * 2 + l.x) * .8; l.g.rotation.y = t * .8; } });
  camera.updateMatrixWorld(); tiles.setResolutionFromRenderer(camera, renderer); tiles.update();
  renderer.render(scene, camera);
  updateLabels(); drawMini();
  hudT -= dt; if (hudT <= 0) { updateHUD(nr); hudT = .2; }
  requestAnimationFrame(frame);
}
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

// expose for screenshots / debugging
window.__clayT = performance.now();
window.__clay = { car, spawnAt, keys, setCam: m => { camMode = m; camInit = false; }, landmarks, sampleGround, tiles, gy: () => groundY, skipIntro: () => { intro = 1; camInit = false; } };
document.getElementById('loader').classList.add('gone');
requestAnimationFrame(frame);
