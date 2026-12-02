import * as THREE from 'three';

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
const BUMP = noiseTex(256, 1);
function clay(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: .88, metalness: 0, bumpMap: BUMP, bumpScale: .9, ...extra });
}

// ---------- renderer / scene ----------
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const SKY_TOP = new THREE.Color(0x8fc7f0), SKY_BOT = new THREE.Color(0xffe0bd);
scene.fog = new THREE.Fog(0xf8dcbf, 380, 1500);
{ // sky dome
  const g = new THREE.SphereGeometry(4000, 32, 16);
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: SKY_TOP }, bot: { value: SKY_BOT } },
    vertexShader: 'varying vec3 vP; void main(){ vP=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);}',
    fragmentShader: 'uniform vec3 top; uniform vec3 bot; varying vec3 vP; void main(){ float h=clamp(normalize(vP-cameraPosition).y*1.6+.08,0.,1.); gl_FragColor=vec4(mix(bot,top,pow(h,.8)),1.);}' });
  const sky = new THREE.Mesh(g, m); sky.name = 'sky'; scene.add(sky);
}
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.5, 6000);

scene.add(new THREE.HemisphereLight(0xfff1df, 0xc58b62, 1.15));
const sun = new THREE.DirectionalLight(0xffe1bb, 2.3);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
const SC = 140; Object.assign(sun.shadow.camera, { left: -SC, right: SC, top: SC, bottom: -SC, near: 10, far: 900 });
sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.6; sun.shadow.radius = 4;
scene.add(sun, sun.target);
const SUN_OFF = new THREE.Vector3(-220, 340, 160);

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

// ---------- ground ----------
{
  const g = new THREE.PlaneGeometry(14000, 14000, 1, 1); g.rotateX(-Math.PI / 2);
  const tex = noiseTex(256, 900);
  const m = new THREE.MeshStandardMaterial({ color: PALETTE.ground, roughness: 1, bumpMap: tex, bumpScale: 1.2 });
  const ground = new THREE.Mesh(g, m); ground.receiveShadow = true; scene.add(ground);
}

// ---------- areas ----------
function polyShape(pts) { const s = new THREE.Shape(); pts.forEach((p, i) => i ? s.lineTo(p[0], -p[1]) : s.moveTo(p[0], -p[1])); return s; }
const areaGeo = { res: [], park: [], forest: [], scrub: [], water: [] };
const forestPolys = [];
for (const a of D.areas) {
  if (a.line || a.p.length < 4 || !a.p.some(p => inR(p, LIM + 300))) continue;
  const k = a.k === 'water' ? 'water' : (a.k === 'residential' ? 'res' : (['park', 'pitch', 'playground', 'garden', 'grass'].includes(a.k) ? 'park' : (['forest', 'wood'].includes(a.k) ? 'forest' : (a.k === 'scrub' ? 'scrub' : null))));
  if (!k) continue;
  const g = new THREE.ShapeGeometry(polyShape(a.p)); g.rotateX(-Math.PI / 2);
  g.translate(0, { res: .03, park: .06, forest: .05, scrub: .04, water: .08 }[k], 0);
  areaGeo[k].push(g); if (k === 'forest' || k === 'scrub') forestPolys.push(a.p);
}
function merge(list) {
  // light-weight merge (positions + normals only)
  let n = 0, idx = 0; list.forEach(g => { n += g.attributes.position.count; idx += g.index ? g.index.count : g.attributes.position.count; });
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2); const ind = new Uint32Array(idx); let o = 0, io = 0;
  for (const g of list) {
    const c = g.attributes.position.count; pos.set(g.attributes.position.array, o * 3);
    if (g.attributes.normal) nor.set(g.attributes.normal.array, o * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
    if (g.index) { const I = g.index.array; for (let i = 0; i < I.length; i++) ind[io++] = I[i] + o; } else { for (let i = 0; i < c; i++) ind[io++] = o + i; }
    o += c;
  }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); out.setIndex(new THREE.BufferAttribute(ind, 1)); return out;
}
const AREA_COL = { res: PALETTE.groundRes, park: PALETTE.park, forest: PALETTE.forest, scrub: PALETTE.scrub, water: PALETTE.water };
for (const k in areaGeo) if (areaGeo[k].length) {
  const m = k === 'water' ? new THREE.MeshStandardMaterial({ color: PALETTE.water, roughness: .25, metalness: .05 }) : clay(AREA_COL[k], { bumpScale: .5 });
  const mesh = new THREE.Mesh(merge(areaGeo[k]), m); mesh.receiveShadow = true; scene.add(mesh);
}

// ---------- roads ----------
function ribbon(pts, w, y) {
  const P = [], I = []; const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let dx = b[0] - a[0], dz = b[1] - a[1]; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
    const nx = -dz, nz = dx; P.push(p[0] + nx * w / 2, y, p[1] + nz * w / 2, p[0] - nx * w / 2, y, p[1] - nz * w / 2);
    if (i < n - 1) { const q = i * 2; I.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(P.length / 3 * 2).fill(0), 2)); return g;
}
function discs(pts, r, y) { return pts.map(p => { const g = new THREE.CircleGeometry(r, 14); g.rotateX(-Math.PI / 2); g.translate(p[0], y, p[1]); return g; }); }
const roadG = { trunk: [], minor: [], kerb: [], line: [] };
for (const r of D.roads) {
  const pts = r.p; if (!pts.some(p => inR(p, LIM + 300))) continue;
  const big = r.c.startsWith('trunk') || r.c === 'primary' || r.c === 'secondary';
  const yy = big ? .16 : .12;
  (big ? roadG.trunk : roadG.minor).push(ribbon(pts, r.w, yy), ...discs(pts, r.w / 2, yy - .005));
  roadG.kerb.push(ribbon(pts, r.w + (big ? 3 : 2), .09), ...discs(pts, (r.w + (big ? 3 : 2)) / 2, .085));
  if (r.c === 'trunk') { // dashed centre line
    for (let k = 0; k < pts.length - 1; k++) {
      const a = pts[k], b = pts[k + 1]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let s = 2; s < L - 4; s += 12) { const t0 = s / L, t1 = (s + 5) / L; roadG.line.push(ribbon([[a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0], [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1]], .7, .2)); }
    }
  }
}
for (const [k, col] of [['kerb', PALETTE.kerb], ['minor', PALETTE.road], ['trunk', PALETTE.trunk], ['line', PALETTE.line]]) {
  if (!roadG[k].length) continue; const mesh = new THREE.Mesh(merge(roadG[k]), clay(col, { bumpScale: .4 })); mesh.receiveShadow = true; scene.add(mesh);
}
// railway
for (const pts of D.rail) {
  if (!pts.some(p => inR(p))) continue;
  const m = new THREE.Mesh(merge([ribbon(pts, 5, .1)]), clay(0x9b8a7c)); m.receiveShadow = true; scene.add(m);
  const m2 = new THREE.Mesh(merge([ribbon(pts, .5, .25)]), clay(0x5d5550)); scene.add(m2);
}

// ---------- buildings ----------
// real OSM footprints
const realB = [];
for (const b of D.bld) {
  if (!b.p.some(p => inR(p))) continue;
  const g = new THREE.ExtrudeGeometry(polyShape(b.p), { depth: Math.max(b.h, 8), bevelEnabled: true, bevelThickness: .6, bevelSize: .6, bevelSegments: 2 });
  g.rotateX(-Math.PI / 2); realB.push(g);
  b.p.forEach(p => occ.add(okey(p[0], p[1])));
  const xs = b.p.map(p => p[0]), zs = b.p.map(p => p[1]); const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
  mark(cx, cz, (Math.max(...xs) - Math.min(...xs)) / 2, (Math.max(...zs) - Math.min(...zs)) / 2);
}
if (realB.length) { const m = new THREE.Mesh(merge(realB), clay(0xfff0dc)); m.castShadow = m.receiveShadow = true; scene.add(m); }

// REAL building footprints (Overture Maps: Google + Microsoft open buildings)
const hsh = (n) => { n = (n ^ 61) ^ (n >>> 16); n = n + (n << 3); n = n ^ (n >>> 4); n = Math.imul(n, 0x27d4eb2d); return ((n ^ (n >>> 15)) >>> 0) / 4294967296; };
const BH = []; // for collision rasterising
{
  const P = [], N = [], Cl = [], WIN = []; const col = new THREE.Color(), top = new THREE.Color();
  let bi = 0;
  for (const rec of D.ob) {
    const area = rec[0]; const pts = []; for (let i = 1; i < rec.length; i += 2) pts.push([rec[i], rec[i + 1]]);
    if (!inR(pts[0])) continue; bi++;
    const r1 = hsh(bi * 7 + 3), r2 = hsh(bi * 13 + 5);
    const floors = area < 50 ? 1 : area < 140 ? (r1 < .5 ? 1 : 2) : area < 450 ? (r1 < .35 ? 1 : r1 < .8 ? 2 : 3) : (r1 < .5 ? 2 : 3 + Math.floor(r2 * 2));
    const h = floors * 3.2 + .7;
    col.setHex(PALETTE.houses[Math.floor(r2 * PALETTE.houses.length)]); top.copy(col).offsetHSL(0, -.08, .07);
    // orientation (signed area) -> outward normals
    let sa = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; sa += p[0] * q[1] - q[0] * p[1]; }
    const sgn = sa > 0 ? 1 : -1;
    // walls
    let longest = []; 
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length]; const ex = q[0] - p[0], ez = q[1] - p[1]; const L = Math.hypot(ex, ez); if (L < .01) continue;
      const nx = sgn * ez / L, nz = -sgn * ex / L;
      const shade = .86 + .14 * Math.max(0, nx * .5 + nz * -.3);
      const v = [[p[0], 0, p[1]], [q[0], 0, q[1]], [q[0], h, q[1]], [p[0], h, p[1]]];
      for (const k of [0, 1, 2, 0, 2, 3]) { P.push(...v[k]); N.push(nx, 0, nz); Cl.push(col.r * shade, col.g * shade, col.b * shade); }
      longest.push([L, p, ex / L, ez / L, nx, nz]);
    }
    // roof cap + parapet colour
    const contour = pts.map(p => new THREE.Vector2(p[0], p[1]));
    const tris = THREE.ShapeUtils.triangulateShape(contour, []);
    for (const t of tris) for (const k of (sgn > 0 ? [t[0], t[2], t[1]] : t)) { P.push(pts[k][0], h, pts[k][1]); N.push(0, 1, 0); Cl.push(top.r, top.g, top.b); }
    // windows on the two longest walls
    longest.sort((a, b) => b[0] - a[0]);
    for (const [L, p, dx, dz, nx, nz] of longest.slice(0, 2)) {
      if (L < 5) continue; const n = Math.floor((L - 1.5) / 3.4);
      for (let f = 0; f < floors; f++) for (let k = 0; k < n; k++) {
        const t = (L - (n - 1) * 3.4) / 2 + k * 3.4; const door = f === 0 && k === Math.floor(n / 2) && floors < 4;
        WIN.push(p[0] + dx * t + nx * .06, door ? 1.15 : f * 3.2 + 1.85, p[1] + dz * t + nz * .06, Math.atan2(nx, nz), door ? 1 : 0);
      }
    }
    BH.push(pts);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(Cl, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(P.length / 3 * 2), 2));
  const mesh = new THREE.Mesh(g, clay(0xffffff, { vertexColors: true, bumpScale: .6 })); mesh.castShadow = mesh.receiveShadow = true; scene.add(mesh);
  const nW = Math.min(WIN.length / 5, 90000); const wq = new THREE.PlaneGeometry(1, 1);
  const wm = new THREE.InstancedMesh(wq, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .6 }), nW);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), V = new THREE.Vector3(), C = new THREE.Color(), Y = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < nW; i++) { const o = i * 5; Q.setFromAxisAngle(Y, WIN[o + 3]); const door = WIN[o + 4]; M.compose(V.set(WIN[o], WIN[o + 1], WIN[o + 2]), Q, door ? S.set(1.3, 2.3, 1) : S.set(1.4, 1.3, 1)); wm.setMatrixAt(i, M); wm.setColorAt(i, C.setHex(door ? 0x8a4b2e : 0x4c6f86)); }
  scene.add(wm); console.log('real buildings', BH.length, 'windows', nW);
  // rasterise into occupancy grid for collisions / tree placement
  for (const pts of BH) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
    for (let x = Math.floor(x0 / OC) * OC + OC / 2; x < x1; x += OC) for (let z = Math.floor(z0 / OC) * OC + OC / 2; z < z1; z += OC) if (inPolyB(x, z, pts)) occ.add(okey(x, z));
  }
}
function inPolyB(x, z, P) { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { if (((P[i][1] > z) !== (P[j][1] > z)) && (x < (P[j][0] - P[i][0]) * (z - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0])) c = !c; } return c; }

// ---------- trees & hills ----------
function inPoly(x, z, P) { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { if (((P[i][1] > z) !== (P[j][1] > z)) && (x < (P[j][0] - P[i][0]) * (z - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0])) c = !c; } return c; }
const trees = [];
for (let n = 0; n < 26000 && trees.length < 5200; n++) {
  const x = rr(-LIM, LIM), z = rr(-LIM, LIM); const nr = nearestRoad(x, z);
  const inF = forestPolys.some(P => inPoly(x, z, P));
  const near = nr.d > 2.5 && nr.d < 14; const far = nr.d > 60;
  if (!(inF || (near && rnd() < .5) || (far && rnd() < .12))) continue;
  if (nr.d < 2.5 || !areaFree(x, z, 2, 2)) continue; mark(x, z, 2, 2);
  trees.push({ x, z, s: rr(.8, 1.6), c: pick(PALETTE.tree), t: rnd() < .7 ? 0 : 1 });
}
{
  const blob = new THREE.IcosahedronGeometry(2.6, 1); blob.translate(0, 5.2, 0);
  const cone = new THREE.ConeGeometry(2.4, 6, 8); cone.translate(0, 5.6, 0);
  const trunk = new THREE.CylinderGeometry(.35, .5, 3.2, 6); trunk.translate(0, 1.6, 0);
  const A = trees.filter(t => !t.t), B = trees.filter(t => t.t);
  const ma = new THREE.InstancedMesh(blob, clay(0xffffff, { flatShading: true }), A.length), mb = new THREE.InstancedMesh(cone, clay(0xffffff, { flatShading: true }), B.length), mt = new THREE.InstancedMesh(trunk, clay(PALETTE.trunkTree), trees.length);
  [ma, mb, mt].forEach(m => { m.castShadow = true; });
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), V = new THREE.Vector3(), C = new THREE.Color(), Y = new THREE.Vector3(0, 1, 0);
  A.forEach((t, i) => { Q.setFromAxisAngle(Y, rnd() * 6); M.compose(V.set(t.x, 0, t.z), Q, S.set(t.s, t.s * rr(.85, 1.15), t.s)); ma.setMatrixAt(i, M); ma.setColorAt(i, C.setHex(t.c)); });
  B.forEach((t, i) => { M.compose(V.set(t.x, 0, t.z), Q.identity(), S.set(t.s, t.s, t.s)); mb.setMatrixAt(i, M); mb.setColorAt(i, C.setHex(t.c).offsetHSL(0, 0, -.06)); });
  trees.forEach((t, i) => { M.compose(V.set(t.x, 0, t.z), Q.identity(), S.set(t.s, t.s, t.s)); mt.setMatrixAt(i, M); });
  scene.add(ma, mb, mt);
}
{ // Aravalli clay hills: only where no road nearby
  const hills = []; for (let n = 0; n < 4000 && hills.length < 90; n++) {
    const x = rr(-5000, 5000), z = rr(-5000, 5000); const r = rr(60, 220);
    const nr = nearestRoad(x, z); if (Math.hypot(x, z) < 500) continue;
    if (Math.abs(x) < LIM + 200 && Math.abs(z) < LIM + 200 && nr.d < r * 1.1) continue;
    hills.push({ x, z, r, h: r * rr(.35, .7), c: pick(PALETTE.hill) });
  }
  const g = new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  const m = new THREE.InstancedMesh(g, clay(0xffffff, { bumpScale: 2 }), hills.length); m.receiveShadow = true;
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), V = new THREE.Vector3(), C = new THREE.Color();
  hills.forEach((h, i) => { M.compose(V.set(h.x, -2, h.z), Q, S.set(h.r, h.h, h.r * rr(.7, 1.2))); m.setMatrixAt(i, M); m.setColorAt(i, C.setHex(h.c)); });
  scene.add(m);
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
for (const p of D.pois) { if (!inR(p.p) || !SPECIAL[p.n]) continue; const sp = SPECIAL[p.n]; const g = pin(p.p[0], p.p[1], sp ? 0xe2573a : 0x4a90c9, sp ? 22 : 15); landmarks.push({ name: sp || p.n, x: p.p[0], z: p.p[1], g, kind: sp ? 'me' : 'poi' }); }
for (const p of (D.op || [])) { if (!inR(p.p)) continue; const big = /college|university|hospital|high_school|school/.test(p.c); const g = big ? pin(p.p[0], p.p[1], p.key ? 0xe2573a : 0x4a90c9, p.key ? 22 : 16) : null; landmarks.push({ name: p.n, icon: p.i, x: p.p[0], z: p.p[1], g, kind: p.key ? 'me' : (big ? 'poi' : 'shop') }); }
for (const p of D.places) { if (!p.n || !inR(p.p, LIM + 600)) continue; landmarks.push({ name: p.n, x: p.p[0], z: p.p[1], kind: 'place' }); }
// campus: clay gate + blocks around PAHER node (stylised marker, not real footprint)
{
  const c = D.pois.find(p => p.n === 'Pacific Institute of Technology');
  if (c) {
    const [x, z] = c.p; const nr = nearestRoad(x, z);
    const gate = new THREE.Group(); const m = clay(0xf4c9a8);
    const l = new THREE.Mesh(new THREE.BoxGeometry(2.4, 9, 2.4), m); l.position.set(-7, 4.5, 0);
    const r = l.clone(); r.position.x = 7; const top = new THREE.Mesh(new THREE.BoxGeometry(18, 2.6, 3), clay(0xe2573a)); top.position.y = 9.6;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(2, 16, 10, 0, 7, 0, Math.PI / 2), clay(0xfff7ec)); dome.position.y = 10.9;
    gate.add(l, r, top, dome); gate.children.forEach(o => o.castShadow = true);
    if (nr.s) { const s = nr.s; const ang = Math.atan2(s.b[0] - s.a[0], s.b[1] - s.a[1]); gate.rotation.y = ang + Math.PI / 2; }
    gate.position.set(x, 0, z); scene.add(gate);
  }
}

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
const shadowBlob = new THREE.Mesh(new THREE.CircleGeometry(1.6, 20), new THREE.MeshBasicMaterial({ color: 0x5a2d1a, transparent: true, opacity: .18, depthWrite: false }));
shadowBlob.rotation.x = -Math.PI / 2; shadowBlob.position.y = .22; scene.add(shadowBlob);

// ---------- state & spawn ----------
const car = { x: 0, z: 0, h: 0, v: 0, steer: 0 };
let camInit = false; let intro = 0;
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
    v3.set(l.x, l.kind === 'place' ? 40 : (l.g ? 26 : 9), l.z).project(camera);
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
  scooty.position.set(car.x, .2 + Math.abs(Math.sin(t * 14)) * .03 * Math.min(1, Math.abs(car.v) / 5), car.z);
  scooty.rotation.set(0, car.h, -car.steer * .18 * clamp(car.v / 10, 0, 1));
  scooty.userData.wheels.forEach(w => w.rotation.x += car.v * dt * 2);
  scooty.userData.scarf.rotation.x = .5 + Math.sin(t * 18) * .15 * clamp(car.v / 8, 0, 1);
  shadowBlob.position.x = car.x; shadowBlob.position.z = car.z;
  // camera
  const back = [15, 40, 75][camMode], up = [7.2, 36, 130][camMode];
  const tp = new THREE.Vector3(car.x - Math.sin(car.h) * back, up, car.z - Math.cos(car.h) * back);
  const tl = new THREE.Vector3(car.x + Math.sin(car.h) * (camMode ? 6 : 14), camMode ? 0 : 2.6, car.z + Math.cos(car.h) * (camMode ? 6 : 14));
  if (intro < 1) { intro = Math.min(1, intro + dt / 3.2); const e = 1 - Math.pow(1 - intro, 3); tp.lerp(new THREE.Vector3(car.x - 260, 260, car.z - 180), 1 - e); }
  if (!camInit) { camPos.copy(tp); camLook.copy(tl); camInit = true; }
  if (intro < 1) camPos.copy(tp); else camPos.lerp(tp, 1 - Math.pow(.02, dt)); camLook.lerp(tl, 1 - Math.pow(.001, dt));
  camera.position.copy(camPos); camera.lookAt(camLook);
  camera.fov += ((55 + clamp(car.v, 0, 17) * .6) - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix();
  // sun follows
  sun.position.set(car.x + SUN_OFF.x, SUN_OFF.y, car.z + SUN_OFF.z); sun.target.position.set(car.x, 0, car.z);
  landmarks.forEach(l => { if (l.g) { l.g.children.forEach(c => { }); l.g.position.y = Math.sin(t * 2 + l.x) * .8; l.g.rotation.y = t * .8; } });
  renderer.render(scene, camera);
  updateLabels(); drawMini();
  hudT -= dt; if (hudT <= 0) { updateHUD(nr); hudT = .2; }
  requestAnimationFrame(frame);
}
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

// expose for screenshots / debugging
window.__clayT = performance.now();
window.__clay = { car, spawnAt, keys, setCam: m => { camMode = m; camInit = false; }, landmarks, skipIntro: () => { intro = 1; camInit = false; } };
document.getElementById('loader').classList.add('gone');
requestAnimationFrame(frame);
