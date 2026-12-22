// Low-poly model factories. Each model is baked into one or two merged geometries with
// vertex colours (body + glowing windows), so the whole city stays cheap to draw.
import * as THREE from 'three';
import { mergeGeometries } from './vendor/BufferGeometryUtils.js';
import { pick } from './util.js';

function prep(g) {
  const n = g.index ? g.toNonIndexed() : g;
  n.deleteAttribute('uv');
  if (!n.attributes.normal) n.computeVertexNormals();
  return n;
}

function prismGeo() {
  // gable roof: triangle in the XY plane (base y=0 from x=-0.5..0.5, apex y=1), extruded along Z
  const p = [];
  const A = [-0.5, 0], B = [0.5, 0], C = [0, 1];
  const tri = (a, b, c, z) => p.push(a[0], a[1], z, b[0], b[1], z, c[0], c[1], z);
  tri(A, B, C, 0.5);
  tri(B, A, C, -0.5);
  const quad = (a, b, z0, z1) => {
    p.push(a[0], a[1], z1, a[0], a[1], z0, b[0], b[1], z0);
    p.push(a[0], a[1], z1, b[0], b[1], z0, b[0], b[1], z1);
  };
  quad(C, A, 0.5, -0.5);
  quad(B, C, 0.5, -0.5);
  quad(A, B, 0.5, -0.5);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.computeVertexNormals();
  return g;
}

function latheTower() {
  const pts = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    const r = 0.5 - 0.22 * Math.sin(Math.PI * Math.min(1, t * 1.15));
    pts.push(new THREE.Vector2(r, t));
  }
  return new THREE.LatheGeometry(pts, 14);
}

export const GEO = {
  box: prep(new THREE.BoxGeometry(1, 1, 1)),
  cyl: prep(new THREE.CylinderGeometry(0.5, 0.5, 1, 12)),
  cyl6: prep(new THREE.CylinderGeometry(0.5, 0.5, 1, 6)),
  taper: prep(new THREE.CylinderGeometry(0.32, 0.5, 1, 12)),
  cone: prep(new THREE.ConeGeometry(0.5, 1, 10)),
  cone4: prep(new THREE.ConeGeometry(0.7072, 1, 4).rotateY(Math.PI / 4)),
  sph: prep(new THREE.IcosahedronGeometry(0.5, 1)),
  sph0: prep(new THREE.IcosahedronGeometry(0.5, 0)),
  dome: prep(new THREE.SphereGeometry(0.5, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2)),
  dodec: prep(new THREE.DodecahedronGeometry(0.5, 0)),
  prism: prep(prismGeo()),
  torus: prep(new THREE.TorusGeometry(0.5, 0.04, 6, 28)),
  lathe: prep(latheTower()),
};
// geometry pivots: everything is centred except prism/lathe/dome (base at y=0)
const BASE0 = new Set([GEO.prism, GEO.lathe, GEO.dome]);

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();

export class Bld {
  constructor() {
    this.b = [];
    this.g = [];
  }
  // generic part, (x,y,z) is the centre (or the base for prism/lathe/dome)
  part(geo, col, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0, glow = false) {
    const g = geo.clone();
    _e.set(rx, ry, rz);
    _q.setFromEuler(_e);
    _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
    g.applyMatrix4(_m);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    _c.set(col);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = _c.r;
      arr[i * 3 + 1] = _c.g;
      arr[i * 3 + 2] = _c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    (glow ? this.g : this.b).push(g);
    return this;
  }
  // box standing on y (bottom at y)
  box(col, x, y, z, sx, sy, sz, ry = 0) {
    return this.part(GEO.box, col, x, y + sy / 2, z, sx, sy, sz, 0, ry, 0);
  }
  gbox(col, x, y, z, sx, sy, sz, ry = 0) {
    return this.part(GEO.box, col, x, y + sy / 2, z, sx, sy, sz, 0, ry, 0, true);
  }
  cyl(col, x, y, z, r, h, geo = GEO.cyl) {
    return this.part(geo, col, x, y + h / 2, z, r * 2, h, r * 2);
  }
  // window grid on the four walls of a box (w x d), from y0, one row per floor
  windows(col, w, d, y0, fh, floors, perSide, ww = 0.08, wh = 0.09, skipDoor = false) {
    for (let f = 0; f < floors; f++) {
      const y = y0 + f * fh + fh * 0.35;
      for (let s = 0; s < 4; s++) {
        const along = s % 2 === 0 ? w : d;
        const k = s % 2 === 0 ? perSide : Math.max(1, perSide - (w > d ? 1 : 0));
        for (let n = 0; n < k; n++) {
          const t = (n + 0.5) / k - 0.5;
          if (skipDoor && f === 0 && s === 0 && Math.abs(t) < 0.2) continue;
          const off = t * along * 0.9;
          if (s === 0) this.gbox(col, off, y, d / 2 + 0.006, ww, wh, 0.02);
          else if (s === 2) this.gbox(col, off, y, -d / 2 - 0.006, ww, wh, 0.02);
          else if (s === 1) this.gbox(col, w / 2 + 0.006, y, off, 0.02, wh, ww);
          else this.gbox(col, -w / 2 - 0.006, y, off, 0.02, wh, ww);
        }
      }
    }
    return this;
  }
  done(extra = {}) {
    return {
      body: this.b.length ? mergeGeometries(this.b) : null,
      glow: this.g.length ? mergeGeometries(this.g) : null,
      parts: [],
      emitters: [],
      height: 0.5,
      ...extra,
    };
  }
}

const WIN_DAY = '#334a66';
const DOOR = '#5b3d2a';

// ---------- buildings ----------
function house(r, P) {
  const B = new Bld();
  const w = 0.46 + r() * 0.2, d = 0.42 + r() * 0.18, fh = 0.27 + r() * 0.06;
  const floors = r() < 0.35 ? 2 : 1, H = fh * floors;
  const wall = pick(P.walls, r), roof = pick(P.roofs, r);
  B.box('#cfc8bd', 0, 0, 0, w + 0.05, 0.04, d + 0.05);
  B.box(wall, 0, 0.04, 0, w, H, d);
  const rh = 0.17 + r() * 0.14;
  const hip = r() < 0.3;
  if (hip) B.part(GEO.cone4, roof, 0, 0.04 + H + rh / 2, 0, w + 0.1, rh, d + 0.1);
  else B.part(GEO.prism, roof, 0, 0.04 + H, 0, w + 0.1, rh, d + 0.12);
  B.box(DOOR, w * 0.18, 0.04, d / 2 + 0.006, 0.09, 0.17, 0.02);
  B.box('#ffffff', w * 0.18, 0.04, d / 2 + 0.03, 0.14, 0.015, 0.06);
  B.windows(WIN_DAY, w, d, 0.04, fh, floors, 2, 0.08, 0.09, true);
  let chim = null;
  if (r() < 0.6) {
    B.box('#8a5a4a', -w * 0.25, 0.04 + H + rh * 0.2, -d * 0.15, 0.07, rh * 0.85, 0.07);
    chim = [-w * 0.25, 0.04 + H + rh * 1.05, -d * 0.15];
  }
  if (r() < 0.5) {
    // little garden
    B.part(GEO.sph0, pick(P.trees, r), -w / 2 - 0.08, 0.08, d / 2 + 0.06, 0.16, 0.16, 0.16);
    B.part(GEO.sph0, pick(P.flowers, r), -w / 2 - 0.02, 0.05, d / 2 + 0.14, 0.06, 0.06, 0.06);
  }
  return B.done({ height: 0.04 + H + rh, colors: [wall, roof], emitters: chim && r() < 0.5 ? [{ type: 'chimney', p: chim }] : [] });
}

function mansion(r, P) {
  const B = new Bld();
  const wall = pick(P.walls, r), roof = pick(P.roofs, r);
  const w = 0.78, d = 0.5, fh = 0.27, H = fh * 2;
  B.box('#cfc8bd', 0, 0, -0.08, w + 0.06, 0.05, d + 0.06);
  B.box(wall, 0, 0.05, -0.08, w, H, d);
  B.part(GEO.cone4, roof, 0, 0.05 + H + 0.12, -0.08, w + 0.12, 0.24, d + 0.12);
  // porch with columns
  for (const x of [-0.16, 0.16]) B.cyl('#ffffff', x, 0.05, d / 2 - 0.02, 0.025, fh);
  B.box('#ffffff', 0, 0.05 + fh, d / 2 - 0.05, 0.42, 0.04, 0.16);
  B.box(DOOR, 0, 0.05, d / 2 - 0.075, 0.1, 0.18, 0.02);
  B.windows(WIN_DAY, w, d, 0.05, fh, 2, 3, 0.08, 0.1, true);
  // pool
  B.box('#e8e2d6', 0.22, 0, 0.36, 0.34, 0.03, 0.2);
  B.gbox('#3fc2e6', 0.22, 0.005, 0.36, 0.28, 0.03, 0.14);
  B.part(GEO.sph0, pick(P.trees, r), -0.3, 0.1, 0.36, 0.2, 0.2, 0.2);
  return B.done({ height: 0.05 + H + 0.24, colors: [wall, roof], poolGlowDay: true });
}

function apartment(r, P) {
  const B = new Bld();
  const wall = pick(P.walls, r), trim = pick([P.stone, '#ffffff', pick(P.walls, r)], r);
  const floors = 3 + Math.floor(r() * 5), fh = 0.21;
  const w = 0.68 + r() * 0.12, d = 0.6 + r() * 0.15, H = floors * fh + 0.05;
  B.box(trim, 0, 0, 0, w + 0.04, 0.07, d + 0.04);
  B.box(wall, 0, 0.05, 0, w, H - 0.05, d);
  for (let f = 1; f < floors; f++) B.box(trim, 0, 0.05 + f * fh - 0.01, 0, w + 0.02, 0.02, d + 0.02);
  B.box(trim, 0, H, 0, w + 0.03, 0.05, d + 0.03);
  B.windows(WIN_DAY, w, d, 0.05, fh, floors, 3, 0.09, 0.1, true);
  // balconies on the front
  if (r() < 0.6) for (let f = 1; f < floors; f++) B.box(trim, 0, 0.05 + f * fh, d / 2 + 0.05, w * 0.7, 0.025, 0.1);
  B.box('#7a828c', w * 0.2, H + 0.05, -d * 0.15, 0.14, 0.08, 0.12);
  B.box('#99a1aa', -w * 0.22, H + 0.05, d * 0.1, 0.1, 0.06, 0.1);
  B.box(DOOR, 0, 0.05, d / 2 + 0.006, 0.12, 0.16, 0.02);
  B.box(pick(P.accents, r), 0, 0.2, d / 2 + 0.05, 0.2, 0.02, 0.1);
  return B.done({ height: H + 0.1, colors: [wall, trim] });
}

function skyscraper(r, P) {
  const B = new Bld();
  const body = r() < 0.5 ? P.glass : pick(P.walls, r);
  const band = pick([P.metal, '#e8eef2', pick(P.accents, r)], r);
  const tiers = 1 + Math.floor(r() * 3);
  let w = 0.74, d = 0.74, y = 0;
  const total = 1.9 + r() * 2.1;
  B.box(P.stone, 0, 0, 0, 0.86, 0.08, 0.86);
  y = 0.08;
  for (let t = 0; t < tiers; t++) {
    const h = (total / tiers) * (t === 0 ? 1.15 : 0.9);
    B.box(body, 0, y, 0, w, h, d);
    const nb = Math.max(2, Math.floor(h / 0.25));
    for (let k = 1; k < nb; k++) B.box(band, 0, y + (k * h) / nb, 0, w + 0.012, 0.018, d + 0.012);
    // glowing vertical window strips
    const strips = 3;
    for (let s = 0; s < strips; s++) {
      const o = ((s + 0.5) / strips - 0.5) * w * 0.85;
      B.gbox(WIN_DAY, o, y + 0.04, d / 2 + 0.006, 0.07, h - 0.08, 0.012);
      B.gbox(WIN_DAY, o, y + 0.04, -d / 2 - 0.006, 0.07, h - 0.08, 0.012);
      B.gbox(WIN_DAY, w / 2 + 0.006, y + 0.04, o, 0.012, h - 0.08, 0.07);
      B.gbox(WIN_DAY, -w / 2 - 0.006, y + 0.04, o, 0.012, h - 0.08, 0.07);
    }
    y += h;
    B.box(band, 0, y, 0, w + 0.03, 0.04, d + 0.03);
    y += 0.04;
    w *= 0.78;
    d *= 0.78;
  }
  if (r() < 0.7) {
    B.cyl(P.metal, 0, y, 0, 0.015, 0.45);
    B.part(GEO.sph0, '#ff3b30', 0, y + 0.47, 0, 0.05, 0.05, 0.05, 0, 0, 0, true);
  } else {
    B.part(GEO.cone4, band, 0, y + 0.2, 0, w, 0.4, d);
  }
  return B.done({ height: y + 0.3, colors: [body, band], hp: 220 });
}

function tower(r, P) {
  const B = new Bld();
  if (r() < 0.5) {
    // observation / TV tower
    B.cyl(P.stone, 0, 0, 0, 0.3, 0.12);
    B.part(GEO.taper, '#e9e4da', 0, 0.12 + 1.3, 0, 0.22, 2.6, 0.22);
    B.part(GEO.sph, pick(P.accents, r), 0, 2.0, 0, 0.46, 0.3, 0.46);
    B.part(GEO.cyl, WIN_DAY, 0, 2.0, 0, 0.48, 0.06, 0.48, 0, 0, 0, true);
    B.cyl('#ffffff', 0, 2.15, 0, 0.12, 0.25);
    B.cyl(P.metal, 0, 2.4, 0, 0.02, 0.55);
    B.part(GEO.sph0, '#ff3b30', 0, 2.96, 0, 0.05, 0.05, 0.05, 0, 0, 0, true);
    return B.done({ height: 2.95, colors: ['#e9e4da', P.stone], hp: 150 });
  }
  // clock tower
  const st = P.stone;
  B.box(st, 0, 0, 0, 0.5, 1.5, 0.5);
  B.box('#d9d2c4', 0, 1.5, 0, 0.56, 0.06, 0.56);
  B.box(st, 0, 1.56, 0, 0.44, 0.34, 0.44);
  for (let s = 0; s < 4; s++) {
    const a = (s * Math.PI) / 2;
    B.part(GEO.cyl, '#fff6d8', Math.sin(a) * 0.226, 1.72, Math.cos(a) * 0.226, 0.22, 0.02, 0.22, Math.PI / 2, a, 0, true);
  }
  B.part(GEO.cone4, pick(P.roofs, r), 0, 1.9 + 0.3, 0, 0.56, 0.6, 0.56);
  B.windows(WIN_DAY, 0.5, 0.5, 0.1, 0.35, 4, 1, 0.07, 0.14);
  B.box(DOOR, 0, 0, 0.256, 0.12, 0.2, 0.02);
  return B.done({ height: 2.5, colors: [st, '#d9d2c4'], hp: 160 });
}

function factory(r, P) {
  const B = new Bld();
  const wall = pick([P.stone, '#b4683f', '#9aa3ab', pick(P.walls, r)], r);
  const w = 0.86, d = 0.72, h = 0.36;
  B.box('#8f8a80', 0, 0, 0, 0.92, 0.04, 0.9);
  B.box(wall, -0.02, 0.04, -0.05, w, h, d);
  for (let k = 0; k < 3; k++) {
    const z = -0.05 - d / 2 + (k + 0.5) * (d / 3);
    B.part(GEO.prism, '#7d8690', -0.02, 0.04 + h, z, w, 0.14, d / 3 - 0.01, 0, Math.PI / 2, 0);
  }
  B.gbox(WIN_DAY, -0.02, 0.12, d / 2 - 0.044, w * 0.8, 0.1, 0.012);
  B.box('#6a5a48', 0.22, 0.04, d / 2 - 0.045, 0.2, 0.2, 0.02);
  const ch = 0.9 + r() * 0.5;
  const cx = 0.32, cz = -0.28;
  B.cyl('#a84432', cx, 0.04, cz, 0.08, ch);
  for (let k = 1; k <= 3; k++) B.cyl('#f2efe8', cx, 0.04 + (ch * k) / 4, cz, 0.083, 0.05);
  const em = [{ type: 'smoke', p: [cx, 0.04 + ch + 0.02, cz] }];
  if (r() < 0.5) {
    const ch2 = ch * 0.75;
    B.cyl('#8d96a0', cx - 0.2, 0.04, cz, 0.06, ch2);
    em.push({ type: 'steam', p: [cx - 0.2, 0.04 + ch2 + 0.02, cz] });
  }
  B.cyl('#c9ced4', -0.32, 0.04, 0.33, 0.1, 0.22);
  return B.done({ height: 0.04 + ch, colors: [wall, '#7d8690'], emitters: em, hp: 140, factory: true });
}

function cooling(r, P) {
  const B = new Bld();
  B.part(GEO.lathe, '#d3cfc7', 0, 0, 0, 0.88, 1.25, 0.88);
  B.part(GEO.torus, '#bdb8ae', 0, 1.22, 0, 0.52, 0.52, 3, Math.PI / 2, 0, 0);
  B.cyl('#a8a39a', 0, 0, 0, 0.45, 0.04);
  return B.done({ height: 1.25, colors: ['#d3cfc7', '#bdb8ae'], emitters: [{ type: 'bigsteam', p: [0, 1.3, 0] }], hp: 170 });
}

function shop(r, P) {
  const B = new Bld();
  const wall = pick(P.walls, r), a1 = pick(P.accents, r);
  const w = 0.76, d = 0.56, h = 0.32;
  B.box('#cfc8bd', 0, 0, -0.06, w + 0.04, 0.04, d + 0.04);
  B.box(wall, 0, 0.04, -0.06, w, h, d);
  B.gbox('#79a9d1', 0, 0.06, d / 2 - 0.054, w * 0.8, 0.2, 0.012);
  B.box(DOOR, 0.22, 0.04, d / 2 - 0.05, 0.1, 0.19, 0.012);
  for (let k = 0; k < 6; k++) {
    const x = -w / 2 + (k + 0.5) * (w / 6);
    B.part(GEO.box, k % 2 ? '#ffffff' : a1, x, 0.29, d / 2 + 0.02, w / 6, 0.015, 0.18, 0.45, 0, 0);
  }
  B.gbox(pick(P.accents, r), 0, 0.04 + h + 0.02, d / 2 - 0.1, 0.4, 0.1, 0.03);
  B.box(wall, 0, 0.04 + h, -0.06, w + 0.02, 0.03, d + 0.02);
  if (r() < 0.6) {
    // cafe tables with parasols
    for (const x of [-0.22, 0.05]) {
      B.cyl('#ffffff', x, 0, 0.36, 0.05, 0.08);
      B.cyl('#666666', x, 0, 0.36, 0.008, 0.2);
      B.part(GEO.cone, pick(P.accents, r), x, 0.22, 0.36, 0.22, 0.07, 0.22);
    }
  }
  return B.done({ height: h + 0.12, colors: [wall, a1], hp: 70 });
}

function hospital(r, P) {
  const B = new Bld();
  const w = 0.8, d = 0.66, floors = 3, fh = 0.22, H = floors * fh;
  B.box('#d8d4cc', 0, 0, 0, w + 0.04, 0.05, d + 0.04);
  B.box('#f7f7f4', 0, 0.05, 0, w, H, d);
  B.windows('#6fa3c9', w, d, 0.05, fh, floors, 3, 0.12, 0.08, true);
  B.box('#e53935', 0, 0.05 + H - 0.16, d / 2 + 0.008, 0.06, 0.18, 0.02);
  B.box('#e53935', 0, 0.05 + H - 0.1, d / 2 + 0.008, 0.18, 0.06, 0.02);
  B.box('#c9ccd0', 0, 0.05 + H, 0, w + 0.02, 0.03, d + 0.02);
  B.cyl('#5e6670', 0, 0.08 + H, 0, 0.24, 0.01);
  B.box('#ffffff', 0, 0.09 + H, 0, 0.03, 0.005, 0.18);
  B.box('#ffffff', -0.06, 0.09 + H, 0, 0.03, 0.005, 0.18);
  B.box('#ffffff', -0.03, 0.09 + H, 0, 0.06, 0.005, 0.03);
  B.box('#3d8bd9', 0, 0.05, d / 2 + 0.05, 0.3, 0.03, 0.1);
  return B.done({ height: H + 0.1, colors: ['#f7f7f4', '#e53935'], hp: 120 });
}

function townhall(r, P) {
  const B = new Bld();
  const wall = pick([P.stone, '#efe6d4', pick(P.walls, r)], r);
  const w = 0.84, d = 0.6, h = 0.5;
  B.box('#d6cfc2', 0, 0, 0, 0.9, 0.05, 0.74);
  B.box('#d6cfc2', 0, 0.05, 0.02, 0.88, 0.03, 0.7);
  B.box(wall, 0, 0.08, -0.04, w, h, d);
  for (let k = 0; k < 6; k++) B.cyl('#fbf8f2', -0.3 + k * 0.12, 0.08, d / 2 + 0.02, 0.025, h * 0.85);
  B.box('#fbf8f2', 0, 0.08 + h * 0.85, d / 2 + 0.02, 0.76, 0.05, 0.1);
  B.part(GEO.prism, '#fbf8f2', 0, 0.08 + h * 0.85 + 0.05, d / 2 + 0.02, 0.8, 0.14, 0.12);
  B.windows(WIN_DAY, w, d, 0.1, 0.24, 2, 4, 0.07, 0.12);
  if (r() < 0.5) {
    B.cyl(wall, 0, 0.08 + h, -0.04, 0.2, 0.14);
    B.part(GEO.dome, pick(['#6fae9b', '#c9a227', pick(P.roofs, r)], r), 0, 0.08 + h + 0.14, -0.04, 0.42, 0.34, 0.42);
  } else {
    B.box(wall, 0, 0.08 + h, -0.04, 0.24, 0.36, 0.24);
    B.part(GEO.cyl, '#fff6d8', 0, 0.08 + h + 0.22, 0.083, 0.14, 0.01, 0.14, Math.PI / 2, 0, 0, true);
    B.part(GEO.cone4, pick(P.roofs, r), 0, 0.08 + h + 0.36 + 0.14, -0.04, 0.3, 0.28, 0.3);
  }
  B.cyl('#777777', 0.36, 0.08, 0.3, 0.008, 0.6);
  B.box(pick(P.accents, r), 0.41, 0.56, 0.3, 0.1, 0.06, 0.01);
  return B.done({ height: 1.1, colors: [wall, '#fbf8f2'], hp: 160 });
}

function castle(r, P) {
  const B = new Bld();
  const st = '#9c958a', st2 = '#b8b1a5';
  if (r() < 0.5) {
    B.cyl(st, 0, 0, 0, 0.3, 1.1);
    B.cyl(st2, 0, 1.1, 0, 0.33, 0.06);
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      B.box(st2, Math.sin(a) * 0.3, 1.16, Math.cos(a) * 0.3, 0.07, 0.08, 0.07, a);
    }
    B.part(GEO.cone, pick(P.roofs, r), 0, 1.16 + 0.3, 0, 0.5, 0.6, 0.5);
    for (const y of [0.4, 0.75]) B.gbox(WIN_DAY, 0, y, 0.3, 0.06, 0.12, 0.02);
    B.box(DOOR, 0, 0, 0.29, 0.12, 0.2, 0.04);
    B.cyl('#555555', 0, 1.7, 0, 0.008, 0.25);
    B.box('#e53935', 0.06, 1.85, 0, 0.12, 0.07, 0.01);
    return B.done({ height: 1.95, colors: [st, st2], hp: 200 });
  }
  B.box(st, 0, 0, 0, 0.62, 0.62, 0.62);
  for (const [x, z] of [[-0.32, -0.32], [0.32, -0.32], [-0.32, 0.32], [0.32, 0.32]]) {
    B.cyl(st2, x, 0, z, 0.12, 0.85);
    B.part(GEO.cone, pick(P.roofs, r), x, 0.85 + 0.13, z, 0.28, 0.26, 0.28);
  }
  for (let k = 0; k < 4; k++) {
    B.box(st2, -0.2 + k * 0.13, 0.62, 0.31, 0.07, 0.07, 0.04);
    B.box(st2, -0.2 + k * 0.13, 0.62, -0.31, 0.07, 0.07, 0.04);
  }
  B.box(DOOR, 0, 0, 0.312, 0.16, 0.24, 0.02);
  B.windows(WIN_DAY, 0.62, 0.62, 0.15, 0.3, 2, 2, 0.06, 0.1, true);
  return B.done({ height: 1.1, colors: [st, st2], hp: 220 });
}

function lighthouse(r, P) {
  const B = new Bld();
  B.cyl('#8f8a80', 0, 0, 0, 0.32, 0.1);
  B.part(GEO.taper, '#ffffff', 0, 0.1 + 0.6, 0, 0.42, 1.2, 0.42);
  for (const y of [0.35, 0.75]) B.part(GEO.taper, '#d63a2f', 0, y, 0, 0.44 - y * 0.08, 0.16, 0.44 - y * 0.08);
  B.cyl('#333333', 0, 1.3, 0, 0.2, 0.04);
  B.part(GEO.cyl, '#fff3b0', 0, 1.43, 0, 0.24, 0.2, 0.24, 0, 0, 0, true);
  B.part(GEO.cone, '#d63a2f', 0, 1.6, 0, 0.3, 0.16, 0.3);
  const beam = new Bld();
  beam.part(GEO.cone, '#fff6c0', 0.75, 0, 0, 0.32, 1.5, 0.32, 0, 0, Math.PI / 2);
  beam.part(GEO.cone, '#fff6c0', -0.75, 0, 0, 0.32, 1.5, 0.32, 0, 0, -Math.PI / 2);
  return B.done({ height: 1.7, colors: ['#ffffff', '#d63a2f'], hp: 120, parts: [{ geo: beam.done().body, pivot: [0, 1.43, 0], axis: 'y', speed: 1.4, beam: true }] });
}

function turbine(r, P) {
  const B = new Bld();
  B.cyl('#d9d6cf', 0, 0, 0, 0.12, 0.05);
  B.part(GEO.taper, '#f4f4f2', 0, 0.05 + 0.75, 0, 0.09, 1.5, 0.09);
  B.box('#f4f4f2', 0, 1.53, -0.04, 0.1, 0.1, 0.22);
  const bl = new Bld();
  bl.part(GEO.sph0, '#f4f4f2', 0, 0, 0, 0.08, 0.08, 0.08);
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2;
    bl.part(GEO.box, '#ffffff', Math.sin(a) * 0.34, Math.cos(a) * 0.34, 0, 0.05, 0.66, 0.02, 0, 0, -a);
  }
  return B.done({ height: 1.6, colors: ['#f4f4f2', '#d9d6cf'], hp: 80, parts: [{ geo: bl.done().body, pivot: [0, 1.58, 0.09], axis: 'z', speed: 2.2 + r() }] });
}

function ferris(r, P) {
  const B = new Bld();
  const c = pick(P.accents, r);
  B.box('#d6cfc2', 0, 0, 0, 0.9, 0.04, 0.4);
  for (const z of [-0.1, 0.1]) {
    B.part(GEO.box, '#7a828c', -0.2, 0.36, z, 0.04, 0.76, 0.04, 0, 0, -0.5);
    B.part(GEO.box, '#7a828c', 0.2, 0.36, z, 0.04, 0.76, 0.04, 0, 0, 0.5);
  }
  B.box('#f2d27a', 0.3, 0.04, 0.12, 0.14, 0.1, 0.1);
  const wh = new Bld();
  wh.part(GEO.torus, c, 0, 0, 0, 1.0, 1.0, 1.0);
  wh.part(GEO.torus, c, 0, 0, 0, 0.6, 0.6, 1.0);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    wh.part(GEO.box, '#e9e4da', Math.sin(a) * 0.25, Math.cos(a) * 0.25, 0, 0.015, 0.5, 0.015, 0, 0, -a);
    wh.part(GEO.box, pick(P.accents, r), Math.sin(a) * 0.5, Math.cos(a) * 0.5 - 0.04, 0, 0.08, 0.07, 0.12);
  }
  wh.part(GEO.cyl, '#7a828c', 0, 0, 0, 0.06, 0.24, 0.06, Math.PI / 2, 0, 0);
  return B.done({ height: 1.25, colors: [c, '#7a828c'], hp: 90, parts: [{ geo: wh.done().body, pivot: [0, 0.72, 0], axis: 'z', speed: 0.35 }] });
}

function fountain(r, P) {
  const B = new Bld();
  B.cyl(P.stone, 0, 0, 0, 0.36, 0.08);
  B.part(GEO.cyl, '#5fc2ee', 0, 0.075, 0, 0.62, 0.02, 0.62, 0, 0, 0, true);
  B.cyl(P.stone, 0, 0.06, 0, 0.05, 0.22);
  B.cyl(P.stone, 0, 0.26, 0, 0.14, 0.04);
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + 0.4;
    B.part(GEO.sph0, pick(P.flowers, r), Math.sin(a) * 0.44, 0.05, Math.cos(a) * 0.44, 0.08, 0.08, 0.08);
  }
  return B.done({ height: 0.3, colors: [P.stone, '#5fc2ee'], hp: 50, emitters: [{ type: 'fountain', p: [0, 0.32, 0] }] });
}

function watertower(r, P) {
  const B = new Bld();
  const c = pick([P.metal, '#c9d6df', pick(P.accents, r)], r);
  for (const [x, z] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) B.box('#7a828c', x, 0, z, 0.04, 0.8, 0.04);
  B.box('#7a828c', 0, 0.4, 0, 0.4, 0.03, 0.03);
  B.box('#7a828c', 0, 0.4, 0, 0.03, 0.03, 0.4);
  B.cyl(c, 0, 0.8, 0, 0.26, 0.34);
  B.part(GEO.cone, c, 0, 1.14 + 0.08, 0, 0.56, 0.16, 0.56);
  return B.done({ height: 1.3, colors: [c, '#7a828c'], hp: 70 });
}

// ---------- nature & props ----------
function tree(r, P, kind) {
  const B = new Bld();
  const k = kind || (r() < 0.75 ? 'oak' : 'birch');
  const leaf = pick(P.trees, r);
  const s = 0.8 + r() * 0.45;
  if (k === 'pine') {
    B.cyl(P.trunk, 0, 0, 0, 0.04 * s, 0.16 * s);
    for (let t = 0; t < 3; t++) B.part(GEO.cone, t === 2 && P.roofs[0] === '#f4f8fc' ? '#f4f8fc' : pick(P.trees.slice(0, 2), r), 0, (0.24 + t * 0.17) * s, 0, (0.46 - t * 0.11) * s, 0.3 * s, (0.46 - t * 0.11) * s);
    return B.done({ height: 0.7 * s, colors: [leaf, P.trunk], hp: 20, tree: true });
  }
  if (k === 'palm') {
    let x = 0, y = 0;
    for (let t = 0; t < 5; t++) {
      B.part(GEO.cyl, '#9a7a52', x, y + 0.07, 0, 0.06, 0.15, 0.06, 0, 0, -0.12);
      x += 0.018;
      y += 0.14;
    }
    for (let t = 0; t < 6; t++) {
      const a = (t / 6) * Math.PI * 2;
      B.part(GEO.box, '#4caf50', x + Math.sin(a) * 0.15, y, Math.cos(a) * 0.15, 0.08, 0.02, 0.34, 0.35, a, 0);
    }
    return B.done({ height: y + 0.1, colors: ['#4caf50', '#9a7a52'], hp: 20, tree: true });
  }
  if (k === 'birch') {
    B.cyl('#f2efe8', 0, 0, 0, 0.035, 0.36 * s);
    B.part(GEO.sph0, leaf, 0, 0.46 * s, 0, 0.3 * s, 0.46 * s, 0.3 * s);
    return B.done({ height: 0.68 * s, colors: [leaf, '#f2efe8'], hp: 20, tree: true });
  }
  B.cyl(P.trunk, 0, 0, 0, 0.045 * s, 0.22 * s);
  B.part(GEO.sph0, leaf, 0, 0.36 * s, 0, 0.38 * s, 0.34 * s, 0.38 * s);
  B.part(GEO.sph0, pick(P.trees, r), 0.08 * s, 0.5 * s, 0.04 * s, 0.26 * s, 0.24 * s, 0.26 * s);
  if (r() < 0.5) B.part(GEO.sph0, leaf, -0.1 * s, 0.44 * s, -0.06 * s, 0.22 * s, 0.2 * s, 0.22 * s);
  return B.done({ height: 0.62 * s, colors: [leaf, P.trunk], hp: 20, tree: true });
}

function flowers(r, P) {
  const B = new Bld();
  for (let k = 0; k < 4; k++) {
    const x = (r() - 0.5) * 0.6, z = (r() - 0.5) * 0.6;
    B.part(GEO.sph0, pick(P.trees, r), x, 0.06, z, 0.16, 0.12, 0.16);
    for (let f = 0; f < 4; f++) B.part(GEO.sph0, pick(P.flowers, r), x + (r() - 0.5) * 0.14, 0.11 + r() * 0.03, z + (r() - 0.5) * 0.14, 0.04, 0.04, 0.04);
  }
  return B.done({ height: 0.15, colors: [P.trees[0], P.flowers[0]], hp: 8, prop: true });
}

function rock(r, P) {
  const B = new Bld();
  const c = pick(['#8f8b85', '#a39e96', '#7d7872'], r);
  B.part(GEO.dodec, c, 0, 0.12, 0, 0.36, 0.26, 0.3, r(), r() * 3, 0);
  B.part(GEO.dodec, c, 0.18, 0.07, 0.12, 0.18, 0.14, 0.18, r(), r(), 0);
  return B.done({ height: 0.25, colors: [c, c], hp: 60, prop: true });
}

function lamp(r, P) {
  const B = new Bld();
  B.cyl('#3a3f46', 0, 0, 0, 0.018, 0.42);
  B.box('#3a3f46', 0.05, 0.4, 0, 0.12, 0.015, 0.015);
  B.part(GEO.sph0, '#fff2b8', 0.1, 0.38, 0, 0.06, 0.06, 0.06, 0, 0, 0, true);
  return B.done({ height: 0.45, colors: ['#3a3f46', '#3a3f46'], hp: 15, prop: true, lamp: [0.1, 0.36, 0] });
}

export function rubble(r, colors) {
  const B = new Bld();
  for (let k = 0; k < 9; k++) {
    const c = colors && r() < 0.6 ? colors[k % colors.length] : pick(['#6b6560', '#57524d', '#7e7670'], r);
    B.part(GEO.box, c, (r() - 0.5) * 0.6, 0.04 + r() * 0.05, (r() - 0.5) * 0.6, 0.12 + r() * 0.16, 0.06 + r() * 0.1, 0.12 + r() * 0.14, r(), r() * 3, r());
  }
  return B.done({ height: 0.15 });
}

export function bridge(r, along) {
  const B = new Bld();
  const L = 1.0, W = 0.62;
  B.box('#9a8f80', 0, -0.04, 0, along === 'x' ? L : W, 0.06, along === 'x' ? W : L);
  for (const s of [-1, 1]) {
    if (along === 'x') B.box('#7a6a58', 0, 0.02, s * (W / 2 - 0.02), L, 0.06, 0.025);
    else B.box('#7a6a58', s * (W / 2 - 0.02), 0.02, 0, 0.025, 0.06, L);
  }
  B.box('#8a8075', 0, -0.4, 0, 0.12, 0.36, 0.12);
  return B.done({ height: 0.1 });
}

export const MODEL = {
  house, mansion, apartment, skyscraper, tower, factory, cooling, shop, hospital, townhall, castle, lighthouse,
  turbine, ferris, fountain, watertower,
  tree: (r, P) => tree(r, P), pine: (r, P) => tree(r, P, 'pine'), palm: (r, P) => tree(r, P, 'palm'),
  flowers, rock, lamp,
};
