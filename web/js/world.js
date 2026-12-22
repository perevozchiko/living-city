// The plot: tiles (terrain), objects on tiles (buildings, trees, props), damage, fire and collapse.
import * as THREE from 'three';
import { N, tileCenter, toTile, inMap, idx, mulberry, DIRS, rand, chance, pick } from './util.js';
import { STYLES } from './styles.js';
import { MODEL, rubble as rubbleModel, bridge as bridgeModel, GEO } from './models.js';
import { mergeGeometries } from './vendor/BufferGeometryUtils.js';

// Static objects are merged into chunks of CH x CH tiles, so the whole city costs a few dozen draw calls.
const CH = 6;
const NC = Math.ceil(N / CH);

export const T = { GRASS: 0, ROAD: 1, WATER: 2, PLAZA: 3, SAND: 4, FIELD: 5 };
export const OBJ_TYPES = ['', 'house', 'mansion', 'apartment', 'skyscraper', 'tower', 'factory', 'cooling', 'shop', 'hospital',
  'townhall', 'castle', 'lighthouse', 'turbine', 'ferris', 'fountain', 'watertower', 'tree', 'pine', 'palm', 'flowers', 'rock', 'lamp'];
export const OBJ_ID = Object.fromEntries(OBJ_TYPES.map((n, i) => [n, i]));
export const RUBBLE = 31;
const DOORS = new Set(['house', 'mansion', 'apartment', 'shop', 'hospital', 'townhall', 'factory', 'castle']);
const RESIDENTS = { house: 2, mansion: 3, apartment: 5, skyscraper: 4, shop: 2, hospital: 3, townhall: 2, factory: 3, castle: 1 };

const _v = new THREE.Vector3();

export class World {
  constructor(G) {
    this.G = G;
    this.terrain = new Uint8Array(N * N);
    this.obj = new Uint8Array(N * N);
    this.seed = new Uint8Array(N * N);
    this.bridge = new Uint8Array(N * N);
    this.objs = new Array(N * N).fill(null);
    this.bridgeMeshes = new Array(N * N).fill(null);
    this.live = new Set(); // objects that need a per-frame update
    this.styleKey = 'classic';
    this.P = STYLES.classic;
    this.night = 0;
    this.group = new THREE.Group();
    G.scene.add(this.group);

    this.matBody = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85 });
    this.matGlow = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.35, emissive: 0xffc86a, emissiveIntensity: 0 });
    this.matDamaged = this.matBody.clone();
    this.matDamaged.color.set(0x9a948c);
    this.matBurnt = this.matBody.clone();
    this.matBurnt.color.set(0x2e2a28);
    this.matBeam = new THREE.MeshBasicMaterial({ color: 0xfff3b0, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.chunks = Array.from({ length: NC * NC }, () => ({ meshes: [], dirty: false, at: 0 }));
    this.clock = 0;
    this._buildGround();
  }

  // ---------- static batching ----------
  _chunkOf(o) {
    return this.chunks[Math.floor(o.j / CH) * NC + Math.floor(o.i / CH)];
  }
  _touch(o) {
    const c = this._chunkOf(o);
    if (!c.dirty) c.at = this.clock;
    c.dirty = true;
  }
  // take an object out of its chunk so it can move or change on its own
  _unchunk(o) {
    if (!o.inChunk) return;
    o.inChunk = false;
    if (o.body) o.body.visible = true;
    if (o.glow) o.glow.visible = true;
    this._touch(o);
  }
  _chunkable(o) {
    return o.state === 'ok' && !o.shake && o.group.scale.x === 1 && o.group.parent === this.group;
  }
  _rebuildChunk(ci) {
    const c = this.chunks[ci];
    c.dirty = false;
    for (const m of c.meshes) {
      this.group.remove(m);
      m.geometry.dispose();
    }
    c.meshes = [];
    const cx = ci % NC, cz = Math.floor(ci / NC);
    const groups = new Map();
    const M = new THREE.Matrix4();
    for (let j = cz * CH; j < Math.min(N, cz * CH + CH); j++)
      for (let i = cx * CH; i < Math.min(N, cx * CH + CH); i++) {
        const o = this.objs[idx(i, j)];
        if (!o) continue;
        if (!this._chunkable(o)) {
          o.inChunk = false;
          if (o.body) o.body.visible = true;
          if (o.glow) o.glow.visible = true;
          continue;
        }
        o.group.updateMatrix();
        for (const mesh of [o.body, o.glow]) {
          if (!mesh) continue;
          mesh.updateMatrix();
          M.multiplyMatrices(o.group.matrix, mesh.matrix);
          const key = mesh.material.id + (mesh.castShadow ? 's' : '');
          if (!groups.has(key)) groups.set(key, { mat: mesh.material, shadow: mesh.castShadow, list: [] });
          groups.get(key).list.push(mesh.geometry.clone().applyMatrix4(M));
          mesh.visible = false;
        }
        o.inChunk = true;
      }
    for (const g of groups.values()) {
      const geo = mergeGeometries(g.list);
      g.list.forEach((x) => x.dispose());
      if (!geo) continue;
      geo.computeBoundingSphere();
      const m = new THREE.Mesh(geo, g.mat);
      m.castShadow = g.shadow;
      m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      this.group.add(m);
      c.meshes.push(m);
    }
  }
  _flushChunks(force = false) {
    let n = 0;
    for (let k = 0; k < this.chunks.length; k++) {
      const c = this.chunks[k];
      if (!c.dirty) continue;
      if (!force && this.clock - c.at < 0.3) continue;
      this._rebuildChunk(k);
      if (!force && ++n >= 3) break;
    }
  }

  // ---------- ground ----------
  _buildGround() {
    const G = this.G;
    const box = new THREE.BoxGeometry(1, 1, 1);
    this.groundMat = new THREE.MeshStandardMaterial({ roughness: 0.95 });
    this.ground = new THREE.InstancedMesh(box, this.groundMat, N * N);
    this.ground.receiveShadow = true;
    this.ground.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.ground);
    this.baseMat = new THREE.MeshStandardMaterial({ color: this.P.soil, roughness: 1 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(N + 0.001, 1.4, N + 0.001), this.baseMat);
    base.position.y = -0.4 - 0.7;
    base.receiveShadow = true;
    this.group.add(base);
    // a few soil stripes on the sides
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(N + 0.04, 0.06, N + 0.04), new THREE.MeshStandardMaterial({ color: 0x6b4630, roughness: 1 }));
    stripe.position.y = -0.95;
    this.group.add(stripe);
    this.stripeMat = stripe.material;

    this.waterMat = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(this.P.water) }, uLight: { value: 1 } },
      vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `varying vec3 vW; uniform float uTime; uniform vec3 uColor; uniform float uLight;
        void main(){
          float w = sin(vW.x*3.1+uTime*1.3)*sin(vW.z*2.7-uTime*1.1);
          float s = sin(vW.x*6.0+uTime*1.7+sin(vW.z*4.0+uTime*0.9)*1.5)*sin(vW.z*5.3-uTime*1.4);
          float spark = smoothstep(0.78,1.0,s);
          vec3 c = uColor*(0.88+0.12*w) + vec3(0.35)*spark;
          gl_FragColor = vec4(c*uLight, 0.86);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const wp = new THREE.Mesh(new THREE.PlaneGeometry(N, N), this.waterMat);
    wp.rotation.x = -Math.PI / 2;
    wp.position.y = -0.075;
    this.waterPlane = wp;
    this.group.add(wp);

    this.decorMat = new THREE.MeshStandardMaterial({ roughness: 0.9 });
    this.decor = new THREE.InstancedMesh(box, this.decorMat, N * N * 8);
    this.decor.receiveShadow = true;
    this.decor.count = 0;
    this.group.add(this.decor);

    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) this._updateTile(i, j);
    this.ground.instanceMatrix.needsUpdate = true;
  }

  _tileColor(i, j, t) {
    const P = this.P;
    const c = new THREE.Color();
    const h = ((i * 73856093) ^ (j * 19349663)) & 255;
    const v = (h / 255 - 0.5) * 0.06 + ((i + j) % 2 ? 0.012 : -0.012);
    switch (t) {
      case T.ROAD: c.set(P.road); break;
      case T.WATER: c.set(P.sand); c.multiplyScalar(0.75); break;
      case T.PLAZA: c.set(P.plaza); break;
      case T.SAND: c.set(P.sand); break;
      case T.FIELD: c.set(P.field); break;
      default: c.set(P.grass);
    }
    c.offsetHSL(0, 0, t === T.ROAD ? v * 0.3 : v);
    return c;
  }

  _updateTile(i, j) {
    const k = idx(i, j), t = this.terrain[k];
    const m = new THREE.Matrix4();
    const top = t === T.WATER ? -0.26 : 0;
    const h = top + 0.4;
    m.compose(_v.set(tileCenter(i), top - h / 2, tileCenter(j)), new THREE.Quaternion(), new THREE.Vector3(1, h, 1));
    this.ground.setMatrixAt(k, m);
    this.ground.setColorAt(k, this._tileColor(i, j, t));
    this.ground.instanceMatrix.needsUpdate = true;
    this.ground.instanceColor.needsUpdate = true;
  }

  isRoad(i, j) {
    if (!inMap(i, j)) return false;
    const k = idx(i, j);
    return this.terrain[k] === T.ROAD || this.bridge[k] === 1;
  }
  isWater(i, j) {
    return inMap(i, j) && this.terrain[idx(i, j)] === T.WATER && !this.bridge[idx(i, j)];
  }
  isWaterAt(x, z) {
    return this.isWater(toTile(x), toTile(z));
  }
  // walkable for people and animals
  isWalkable(i, j) {
    if (!inMap(i, j)) return false;
    const k = idx(i, j);
    if (this.terrain[k] === T.WATER && !this.bridge[k]) return false;
    const o = this.objs[k];
    return !o || o.kind !== 'building' || o.state !== 'ok';
  }
  groundY(x, z) {
    const i = toTile(x), j = toTile(z);
    if (!inMap(i, j)) return -3;
    const k = idx(i, j);
    if (this.bridge[k]) return 0.02;
    return this.terrain[k] === T.WATER ? -0.075 : 0;
  }

  rebuildDecor() {
    const P = this.P;
    let n = 0;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    const white = new THREE.Color('#f4f1e6'), col = new THREE.Color();
    const put = (x, y, z, sx, sy, sz, c) => {
      if (n >= this.decor.instanceMatrix.count) return;
      m.compose(_v.set(x, y, z), q, s.set(sx, sy, sz));
      this.decor.setMatrixAt(n, m);
      this.decor.setColorAt(n, c);
      n++;
    };
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const k = idx(i, j), cx = tileCenter(i), cz = tileCenter(j), t = this.terrain[k];
        if (this.isRoad(i, j)) {
          const y = this.bridge[k] ? 0.022 : 0.004;
          const con = DIRS.filter(([dx, dz]) => this.isRoad(i + dx, j + dz));
          if (con.length <= 2)
            for (const [dx, dz] of con) {
              for (const o of [0.16, 0.38]) put(cx + dx * o, y, cz + dz * o, dx ? 0.13 : 0.03, 0.008, dz ? 0.13 : 0.03, white);
            }
          if (con.length === 0) put(cx, y, cz, 0.05, 0.008, 0.05, white);
          // kerbs where the road meets land
          if (!this.bridge[k])
            for (const [dx, dz] of DIRS) {
              if (this.isRoad(i + dx, j + dz) || this.isWater(i + dx, j + dz) || !inMap(i + dx, j + dz)) continue;
              col.set(P.plaza);
              put(cx + dx * 0.46, 0.01, cz + dz * 0.46, dx ? 0.08 : 1, 0.02, dz ? 0.08 : 1, col);
            }
        } else if (t === T.FIELD) {
          col.set(P.crops[this.seed[k] % P.crops.length]);
          for (let r = 0; r < 4; r++) put(cx, 0.03, cz - 0.36 + r * 0.24, 0.86, 0.06, 0.1, col);
        } else if (t === T.WATER && !this.bridge[k]) {
          // little reeds on some banks
          if ((i * 7 + j * 13) % 5 === 0 && DIRS.some(([dx, dz]) => inMap(i + dx, j + dz) && !this.isWater(i + dx, j + dz))) {
            col.set('#6f9f3f');
            put(cx + 0.3, -0.1, cz + 0.3, 0.03, 0.22, 0.03, col);
            put(cx + 0.36, -0.1, cz + 0.26, 0.03, 0.17, 0.03, col);
          }
        }
      }
    this.decor.count = n;
    this.decor.instanceMatrix.needsUpdate = true;
    if (this.decor.instanceColor) this.decor.instanceColor.needsUpdate = true;
    // bridges
    for (let k = 0; k < N * N; k++) {
      const i = k % N, j = (k / N) | 0;
      const want = this.bridge[k] === 1;
      const has = this.bridgeMeshes[k];
      if (has) {
        this.group.remove(has);
        has.geometry.dispose();
        this.bridgeMeshes[k] = null;
      }
      if (want) {
        const along = this.isRoad(i + 1, j) || this.isRoad(i - 1, j) ? 'x' : 'z';
        const md = bridgeModel(mulberry(k), along);
        const mesh = new THREE.Mesh(md.body, this.matBody);
        mesh.position.set(tileCenter(i), 0, tileCenter(j));
        mesh.castShadow = mesh.receiveShadow = true;
        this.group.add(mesh);
        this.bridgeMeshes[k] = mesh;
      }
    }
  }

  // returns true if something changed
  setTerrain(i, j, t) {
    if (!inMap(i, j)) return false;
    const k = idx(i, j);
    const old = this.terrain[k];
    if (t === T.ROAD && old === T.WATER) {
      if (this.bridge[k]) return false;
      this.bridge[k] = 1;
      return true;
    }
    if (t === T.WATER && old === T.ROAD) {
      this.terrain[k] = T.WATER;
      this.bridge[k] = 1;
      this.removeObj(i, j);
      this._updateTile(i, j);
      return true;
    }
    if (old === t && !(t !== T.WATER && this.bridge[k])) return false;
    this.terrain[k] = t;
    this.bridge[k] = 0;
    if (t === T.ROAD || t === T.WATER) this.removeObj(i, j);
    this._updateTile(i, j);
    return true;
  }

  canPlace(i, j, type) {
    if (!inMap(i, j)) return false;
    const k = idx(i, j);
    if (this.terrain[k] === T.WATER || this.terrain[k] === T.ROAD || this.bridge[k]) return false;
    return true;
  }

  placeObj(i, j, type, seed) {
    if (!inMap(i, j)) return null;
    const k = idx(i, j);
    this.removeObj(i, j);
    this.obj[k] = type;
    this.seed[k] = seed & 255;
    return this._makeObj(i, j);
  }

  _makeObj(i, j) {
    const k = idx(i, j), type = this.obj[k];
    if (!type) return null;
    const r = mulberry(this.seed[k] * 7919 + k * 31 + type * 1013 + 1);
    const name = type === RUBBLE ? 'rubble' : OBJ_TYPES[type];
    const md = type === RUBBLE ? rubbleModel(r, null) : MODEL[name](r, this.P);
    const g = new THREE.Group();
    g.position.set(tileCenter(i), 0, tileCenter(j));
    g.rotation.y = md.tree || md.prop ? r() * Math.PI * 2 : (this.seed[k] & 3) * (Math.PI / 2);
    let body = null, glow = null;
    if (md.body) {
      body = new THREE.Mesh(md.body, this.matBody);
      body.castShadow = !(this.G.lowEnd && (md.tree || md.prop));
      body.receiveShadow = true;
      g.add(body);
    }
    if (md.glow) {
      glow = new THREE.Mesh(md.glow, this.matGlow);
      glow.receiveShadow = true;
      g.add(glow);
    }
    const parts = [];
    for (const p of md.parts) {
      const piv = new THREE.Group();
      piv.position.set(...p.pivot);
      const pm = new THREE.Mesh(p.geo, p.beam ? this.matBeam : this.matBody);
      if (!p.beam) pm.castShadow = true;
      piv.add(pm);
      g.add(piv);
      parts.push({ obj: piv, axis: p.axis, speed: p.speed });
    }
    this.group.add(g);
    g.updateMatrixWorld(true);
    const emitters = md.emitters.map((e) => ({ type: e.type, p: _v.set(...e.p).applyMatrix4(g.matrixWorld).clone(), acc: Math.random() }));
    const kind = md.tree ? 'tree' : md.prop ? 'prop' : type === RUBBLE ? 'rubble' : 'building';
    const o = {
      k, i, j, x: tileCenter(i), z: tileCenter(j), type, name, group: g, body, glow, parts, emitters, kind,
      hp: md.hp || 60, maxHp: md.hp || 60, height: md.height, colors: md.colors || ['#888888', '#666666'],
      door: DOORS.has(name), residents: RESIDENTS[name] || 0, occupants: 0,
      state: 'ok', burning: 0, shake: 0, t: 0, damaged: false, burnt: false,
    };
    this.objs[k] = o;
    if (parts.length || emitters.length) this.live.add(o);
    this._touch(o);
    return o;
  }

  removeObj(i, j) {
    const k = idx(i, j);
    const o = this.objs[k];
    if (o) {
      this.group.remove(o.group);
      o.group.traverse((c) => {
        if (c.isMesh) c.geometry.dispose();
      });
      this.live.delete(o);
      if (o.occupants) this.G.agents.evacuate(o, false);
      this._touch(o);
    }
    this.objs[k] = null;
    this.obj[k] = 0;
  }

  clearAll() {
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) this.removeObj(i, j);
    this.terrain.fill(0);
    this.bridge.fill(0);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) this._updateTile(i, j);
    this.rebuildDecor();
  }

  setStyle(key) {
    this.styleKey = key;
    this.P = STYLES[key];
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        this._updateTile(i, j);
        const k = idx(i, j);
        if (this.obj[k] && this.objs[k] && this.objs[k].state === 'ok') {
          const occ = this.objs[k].occupants;
          this.objs[k].occupants = 0;
          const t = this.obj[k], s = this.seed[k];
          this.removeObj(i, j);
          this.obj[k] = t;
          this.seed[k] = s;
          const o = this._makeObj(i, j);
          if (o) o.occupants = occ;
        }
      }
    this.baseMat.color.set(this.P.soil);
    this.waterMat.uniforms.uColor.value.set(this.P.water);
    this.rebuildDecor();
  }

  // ---------- queries ----------
  objAt(x, z) {
    const i = toTile(x), j = toTile(z);
    return inMap(i, j) ? this.objs[idx(i, j)] : null;
  }
  *objsNear(x, z, r) {
    const i0 = Math.max(0, toTile(x - r)), i1 = Math.min(N - 1, toTile(x + r));
    const j0 = Math.max(0, toTile(z - r)), j1 = Math.min(N - 1, toTile(z + r));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const o = this.objs[idx(i, j)];
        if (o) yield o;
      }
  }
  buildings() {
    return this.objs.filter((o) => o && o.kind === 'building' && o.state === 'ok');
  }
  stats() {
    let b = 0, trees = 0, rub = 0;
    for (const o of this.objs) {
      if (!o) continue;
      if (o.kind === 'building' && o.state === 'ok') b++;
      else if (o.kind === 'tree') trees++;
      else if (o.kind === 'rubble' || o.state !== 'ok') rub++;
    }
    return { buildings: b, trees, rubble: rub };
  }

  // ---------- damage ----------
  damage(o, amount, opts = {}) {
    if (!o || o.state !== 'ok' || o.kind === 'rubble') return;
    o.hp -= amount;
    o.shake = Math.min(0.5, o.shake + amount * 0.006);
    if (o.shake > 0) { this._unchunk(o); this.live.add(o); }
    const G = this.G;
    if (o.kind !== 'building') {
      if (o.hp <= 0) {
        if (o.kind === 'tree' && opts.fling) this.flingObj(o, opts.fling);
        else this.breakSmall(o);
      }
      return;
    }
    if (!o.damaged && o.hp < o.maxHp * 0.5) {
      o.damaged = true;
      if (o.body && !o.burnt) o.body.material = this.matDamaged;
      G.fx.glass(o.x, o.height * 0.5, o.z);
      if (o.occupants) G.agents.evacuate(o, false);
    }
    if (o.hp <= 0) this.collapse(o);
  }

  ignite(o, power = 1) {
    if (!o || o.kind === 'rubble' || o.kind === 'prop') return;
    if (o.state === 'collapsing') return;
    if (!o.burning) this.live.add(o);
    o.burning = Math.min(1.5, Math.max(o.burning, 0.4 + power * 0.6));
    if (o.occupants) this.G.agents.evacuate(o, false);
  }

  breakSmall(o) {
    const G = this.G;
    G.fx.debrisBurst(o.x, 0.15, o.z, 6, o.colors, 1.2, 0.08);
    this.removeObj(o.i, o.j);
  }

  flingObj(o, vel) {
    // a tree (or prop) flies away as a whole and lands on its side
    const G = this.G;
    this._unchunk(o);
    this._touch(o);
    this.objs[o.k] = null;
    this.obj[o.k] = 0;
    this.live.delete(o);
    G.fx.flyMesh(o.group, vel, this);
  }

  collapse(o) {
    if (o.state !== 'ok') return;
    const G = this.G;
    o.state = 'collapsing';
    o.t = 0;
    this._unchunk(o);
    this.live.add(o);
    for (const p of o.parts) p.speed *= 0.2;
    if (o.occupants) G.agents.evacuate(o, true);
    G.fx.debrisFromBuilding(o);
    G.fx.dust(o.x, o.z, 0.7 + o.height * 0.4, 18 + Math.min(40, o.height * 12));
    G.audio.crumble(o.x, o.z, Math.min(1.6, 0.5 + o.height * 0.4));
    G.shakeCam(0.05 + Math.min(0.25, o.height * 0.06));
    G.threat(o.x, o.z, 1.8, 2);
    G.stats.destroyed++;
  }

  _toRubble(o) {
    const k = o.k, burning = o.burning, colors = o.colors;
    this.group.remove(o.group);
    o.group.traverse((c) => c.isMesh && c.geometry.dispose());
    this.live.delete(o);
    this.obj[k] = RUBBLE;
    this.objs[k] = null;
    const r = this._makeObj(o.i, o.j);
    if (r) {
      r.colors = colors;
      if (burning > 0.2) {
        r.burning = Math.min(0.8, burning);
        this.live.add(r);
      }
    }
  }

  // ---------- per frame ----------
  update(dt, time) {
    const G = this.G;
    this.clock += dt;
    this._flushChunks();
    this.waterMat.uniforms.uTime.value = time;
    this.waterMat.uniforms.uLight.value = 1 - this.night * 0.55;
    this.matGlow.emissiveIntensity = this.night * 1.6;
    this.matBeam.opacity = 0.05 + this.night * 0.22;
    for (const o of this.live) {
      if (o.state === 'ok') {
        for (const p of o.parts) p.obj.rotation[p.axis] += p.speed * dt;
        for (const e of o.emitters) {
          e.acc += dt;
          const rate = e.type === 'bigsteam' ? 0.07 : e.type === 'fountain' ? 0.03 : e.type === 'chimney' ? 0.5 : 0.16;
          while (e.acc > rate) {
            e.acc -= rate;
            G.fx.emit(e.type, e.p.x, e.p.y, e.p.z);
          }
        }
      }
      if (o.shake > 0) {
        o.shake = Math.max(0, o.shake - dt * 0.9);
        if (o.state === 'ok') {
          o.group.position.x = o.x + (Math.random() - 0.5) * o.shake * 0.12;
          o.group.position.z = o.z + (Math.random() - 0.5) * o.shake * 0.12;
          if (!o.shake) { o.group.position.x = o.x; o.group.position.z = o.z; this._touch(o); }
        }
      }
      if (o.burning > 0) this._burn(o, dt);
      if (o.state === 'collapsing') {
        o.t += dt;
        const t = o.t;
        o.group.position.y = -t * t * Math.max(0.6, o.height) * 0.75;
        o.group.rotation.x = Math.sin(o.k) * t * 0.12;
        o.group.rotation.z = Math.cos(o.k) * t * 0.12;
        o.group.position.x = o.x + (Math.random() - 0.5) * 0.05;
        if (Math.random() < dt * 20) G.fx.dust(o.x + (Math.random() - 0.5) * 0.7, o.z + (Math.random() - 0.5) * 0.7, 0.4, 2);
        if (t > 1.25) this._toRubble(o);
      }
      if (o.state === 'ok' && !o.parts.length && !o.emitters.length && !o.burning && !o.shake) this.live.delete(o);
    }
  }

  _burn(o, dt) {
    const G = this.G;
    const h = Math.max(0.3, o.height);
    const rate = o.burning * (o.kind === 'rubble' ? 6 : 16) * dt;
    let n = rate + Math.random();
    while (n >= 1) {
      n--;
      G.fx.fire(o.x + (Math.random() - 0.5) * 0.6, Math.random() * h * 0.9 + 0.05, o.z + (Math.random() - 0.5) * 0.6, o.burning);
    }
    if (Math.random() < dt * 3) G.fx.smoke(o.x, h + 0.1, o.z, 0.8 + o.burning * 0.6);
    G.burningCount++;
    if (o.kind === 'rubble') {
      o.burning -= dt * 0.05;
      if (o.burning <= 0) o.burning = 0;
      return;
    }
    if (o.state !== 'ok') return;
    o.hp -= dt * (o.kind === 'tree' ? 6 : 5.5) * o.burning;
    if (!o.burnt && o.hp < o.maxHp * 0.55) {
      o.burnt = true;
      if (o.body) o.body.material = this.matBurnt;
      if (o.inChunk) { this._unchunk(o); this.live.add(o); o.shake = 0.05; }
    }
    // spread
    if (Math.random() < dt * 0.25 * o.burning) {
      const [dx, dz] = DIRS[(Math.random() * 4) | 0];
      const n2 = inMap(o.i + dx, o.j + dz) ? this.objs[idx(o.i + dx, o.j + dz)] : null;
      if (n2 && n2.state === 'ok' && !n2.burning && n2.kind !== 'prop') this.ignite(n2, 0.4);
    }
    if (G.raining) o.burning -= dt * 0.25;
    if (o.burning <= 0) o.burning = 0;
    if (o.hp <= 0) {
      if (o.kind === 'tree') this.breakSmall(o);
      else this.collapse(o);
    }
  }
}
