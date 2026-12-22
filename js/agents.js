// Living things and vehicles: people, animals, cars, boats and birds. Drawn with instancing.
import * as THREE from 'three';
import { N, tileCenter, toTile, inMap, idx, DIRS, rand, randi, pick, chance, clamp, dist2 } from './util.js';

const SKIN = ['#f1c9a5', '#e0ac85', '#c68863', '#8d5a3b', '#f5d6b8', '#6b4430'];
const SHIRT = ['#e74c3c', '#3498db', '#f1c40f', '#2ecc71', '#9b59b6', '#ecf0f1', '#e67e22', '#1abc9c', '#34495e', '#ff7eb6', '#ffffff'];
const PANTS = ['#2c3e50', '#34495e', '#5d4037', '#1f3a5f', '#555555', '#7f8c8d', '#3b5b2e'];
const CAR_COLS = ['#e74c3c', '#3498db', '#f1c40f', '#ecf0f1', '#2c3e50', '#16a085', '#8e44ad', '#e67e22', '#bdc3c7', '#c0392b'];

export const SPECIES = {
  dog: { len: 0.16, w: 0.06, h: 0.07, leg: 0.06, head: 0.06, cols: ['#c98d4b', '#3b2f2a', '#f2e6d0', '#8a6a4a', '#e8c07a'], speed: 0.5 },
  cat: { len: 0.13, w: 0.05, h: 0.055, leg: 0.045, head: 0.05, cols: ['#f39c12', '#2d2d2d', '#ecf0f1', '#95a5a6', '#d35400'], speed: 0.35 },
  cow: { len: 0.32, w: 0.14, h: 0.14, leg: 0.12, head: 0.1, cols: ['#ffffff', '#3b2f2a', '#a0522d'], speed: 0.12 },
  sheep: { len: 0.22, w: 0.14, h: 0.13, leg: 0.08, head: 0.07, headCol: '#2b2622', cols: ['#f4f1ea', '#ece6dc'], speed: 0.15 },
  horse: { len: 0.3, w: 0.1, h: 0.13, leg: 0.15, head: 0.08, cols: ['#8b5a2b', '#3e2a1e', '#d9c4a3', '#f2f2f2'], speed: 0.3 },
  chicken: { len: 0.07, w: 0.05, h: 0.06, leg: 0.03, head: 0.035, headCol: '#e74c3c', cols: ['#ffffff', '#c97b3b'], speed: 0.25 },
  duck: { len: 0.1, w: 0.06, h: 0.05, leg: 0, head: 0.045, headCol: '#2e7d32', cols: ['#f5f0e0', '#8d6e4a', '#ffe066'], speed: 0.18, water: true },
};

const VEH = {
  car: { body: [0.14, 0.06, 0.28, 0.05, 0], cab: [0.12, 0.055, 0.14, 0.105, -0.02], wheels: true, speed: 1.0 },
  taxi: { body: [0.14, 0.06, 0.28, 0.05, 0], cab: [0.12, 0.055, 0.14, 0.105, -0.02], wheels: true, speed: 1.0, col: '#f7c600' },
  bus: { body: [0.17, 0.13, 0.46, 0.09, 0], cab: [0.172, 0.04, 0.4, 0.11, 0], wheels: true, speed: 0.7 },
  truck: { body: [0.15, 0.09, 0.14, 0.07, 0.14], cab: [0.16, 0.13, 0.26, 0.1, -0.06], wheels: true, speed: 0.75 },
  police: { body: [0.14, 0.06, 0.28, 0.05, 0], cab: [0.12, 0.055, 0.14, 0.105, -0.02], wheels: true, speed: 1.4, col: '#f4f6f8', cabCol: '#1f3fbf' },
  fire: { body: [0.16, 0.1, 0.4, 0.08, 0], cab: [0.1, 0.03, 0.3, 0.145, -0.04], wheels: true, speed: 1.2, col: '#d62d20', cabCol: '#dddddd' },
  boat: { body: [0.16, 0.06, 0.34, 0.02, 0], cab: [0.1, 0.07, 0.12, 0.08, -0.04], wheels: false, speed: 0.35, water: true },
  ambulance: { body: [0.15, 0.12, 0.34, 0.08, 0], cab: [0.152, 0.03, 0.22, 0.12, -0.04], wheels: true, speed: 1.3, col: '#f8f8f6', cabCol: '#e53935' },
  garbage: { body: [0.15, 0.09, 0.13, 0.07, 0.15], cab: [0.16, 0.14, 0.27, 0.1, -0.06], wheels: true, speed: 0.6, col: '#2e8b57', cabCol: '#9aa3ab' },
  icecream: { body: [0.15, 0.1, 0.3, 0.07, 0], cab: [0.12, 0.05, 0.12, 0.15, -0.02], wheels: true, speed: 0.55, col: '#ffc8dd', cabCol: '#ffffff' },
};

const M = new THREE.Matrix4(), L = new THREE.Matrix4(), LM = new THREE.Matrix4(), T1 = new THREE.Matrix4(), R1 = new THREE.Matrix4(), S1 = new THREE.Matrix4();
const Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3(), C = new THREE.Color();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const PREV = new Int32Array(N * N), QUEUE = new Int32Array(N * N), SEEN = new Uint32Array(N * N);
let STAMP = 1, VID = 0;
const UP = new THREE.Vector3(0, 1, 0);

function local(tx, ty, tz, rx, sx, sy, sz, drop) {
  // translate(tx,ty,tz) * rotX(rx) * translate(0,-drop,0) * scale
  T1.makeTranslation(tx, ty, tz);
  R1.makeRotationX(rx);
  LM.multiplyMatrices(T1, R1);
  T1.makeTranslation(0, -drop, 0);
  LM.multiply(T1);
  S1.makeScale(sx, sy, sz);
  return LM.multiply(S1);
}

function mkIM(geo, cap, mat) {
  const m = new THREE.InstancedMesh(geo, mat, cap);
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  m.castShadow = true;
  m.frustumCulled = false;
  m.count = 0;
  m.setColorAt(0, C.set('#ffffff'));
  return m;
}

export class Agents {
  constructor(G) {
    this.G = G;
    const lowEnd = G.lowEnd;
    this.PMAX = lowEnd ? 260 : 450;
    this.AMAX = lowEnd ? 90 : 160;
    this.VMAX = lowEnd ? 60 : 100;
    this.people = [];
    this.animals = [];
    this.vehicles = [];
    this.birds = [];
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.8, flatShading: true });
    const box = new THREE.BoxGeometry(1, 1, 1);
    const sph = new THREE.IcosahedronGeometry(0.5, 1);
    this.g = new THREE.Group();
    G.scene.add(this.g);
    this.pBody = mkIM(box, this.PMAX, mat);
    this.pHead = mkIM(sph, this.PMAX, mat);
    this.pLegs = mkIM(box, this.PMAX * 2, mat);
    this.pArms = mkIM(box, this.PMAX * 2, mat);
    this.aBody = mkIM(box, this.AMAX, mat);
    this.aHead = mkIM(box, this.AMAX, mat);
    this.aLegs = mkIM(box, this.AMAX * 4, mat);
    this.vBody = mkIM(box, this.VMAX, mat);
    this.vCab = mkIM(box, this.VMAX, mat);
    this.vWheels = mkIM(new THREE.CylinderGeometry(0.5, 0.5, 1, 8).rotateZ(Math.PI / 2), this.VMAX * 4, mat);
    this.vLights = mkIM(box, this.VMAX, new THREE.MeshBasicMaterial());
    this.vLights.castShadow = false;
    const wing = new THREE.BufferGeometry();
    wing.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.04, -0.12, 0.03, -0.02, 0, 0, -0.03, 0, 0, 0.04, 0, 0, -0.03, 0.12, 0.03, -0.02], 3));
    wing.computeVertexNormals();
    this.bMesh = mkIM(wing, 120, new THREE.MeshBasicMaterial({ color: 0x333333, side: THREE.DoubleSide }));
    this.bMesh.castShadow = false;
    for (const m of [this.pBody, this.pHead, this.pLegs, this.pArms, this.aBody, this.aHead, this.aLegs, this.vBody, this.vCab, this.vWheels, this.vLights, this.bMesh]) this.g.add(m);
  }

  get world() {
    return this.G.world;
  }

  // ---------- spawning ----------
  _freeSpot(x, z, r = 2, water = false) {
    for (let tries = 0; tries < 20; tries++) {
      const px = x + rand(-r, r) * (tries / 20 + 0.2), pz = z + rand(-r, r) * (tries / 20 + 0.2);
      const i = toTile(px), j = toTile(pz);
      if (water ? this.world.isWater(i, j) : this.world.isWalkable(i, j)) return [px, pz];
    }
    return null;
  }

  spawnPerson(x, z, role = 'civ', opts = {}) {
    if (this.people.length >= this.PMAX) return null;
    const s = opts.exact ? [x, z] : this._freeSpot(x, z, opts.r || 0.8);
    if (!s) return null;
    const p = {
      x: s[0], z: s[1], y: 0, vx: 0, vy: 0, vz: 0, yaw: rand(0, 6.28), tx: s[0], tz: s[1],
      state: 'idle', t: rand(0, 2), phase: rand(0, 6), speed: rand(0.22, 0.34), panic: 0, role,
      skin: pick(SKIN), shirt: pick(SHIRT), pants: pick(PANTS), size: rand(0.85, 1.1), check: rand(0, 0.5),
      tumble: [0, 0], spin: [0, 0], cool: rand(0, 1), hp: 1, ox: rand(-0.28, 0.28), oz: rand(-0.28, 0.28),
    };
    if (Math.random() < 0.15) p.size *= 0.7; // kids
    this.setRole(p, role);
    this.people.push(p);
    return p;
  }
  setRole(p, role) {
    p.role = role;
    if (role === 'soldier') { p.shirt = '#4b5d32'; p.pants = '#3e4a2a'; p.hat = '#3a4628'; p.size = 1; p.speed = 0.4; }
    else if (role === 'bandit') { p.shirt = '#1c1c1c'; p.pants = '#2b2b2b'; p.skin = '#222222'; p.size = 1; p.speed = 0.75; }
    else if (role === 'zombie') { p.skin = '#7fbf6a'; p.shirt = '#5d6b4a'; p.speed = 0.17; p.panic = 0; }
  }
  spawnAnimal(sp, x, z, opts = {}) {
    if (this.animals.length >= this.AMAX) return null;
    const S0 = SPECIES[sp];
    const s = opts.exact ? [x, z] : this._freeSpot(x, z, 1.2, S0.water);
    if (!s) return null;
    const a = { sp, S: S0, x: s[0], z: s[1], y: 0, vx: 0, vy: 0, vz: 0, yaw: rand(0, 6.28), tx: s[0], tz: s[1], state: 'idle', t: rand(0, 3), phase: rand(0, 6), col: pick(S0.cols), panic: 0, check: rand(0, 0.5), tumble: [0, 0], spin: [0, 0], size: rand(0.85, 1.15), ox: rand(-0.3, 0.3), oz: rand(-0.3, 0.3) };
    this.animals.push(a);
    return a;
  }
  spawnVehicle(kind, i, j) {
    if (this.vehicles.length >= this.VMAX) return null;
    const D = VEH[kind];
    const ok = D.water ? this.world.isWater(i, j) : this.world.isRoad(i, j);
    if (!ok) return null;
    const v = {
      kind, D, i, j, di: 1, dj: 0, prog: rand(0, 0.8), x: tileCenter(i), z: tileCenter(j), y: 0, yaw: 0,
      id: ++VID, speed: D.speed * rand(0.8, 1.15), state: 'drive', hp: kind === 'bus' || kind === 'truck' || kind === 'fire' ? 60 : 35,
      mission: kind === 'police' || kind === 'fire' || kind === 'ambulance', missT: rand(0, 2), stopCount: randi(2, 6), passengers: randi(0, 4), boarding: 0,
      col: D.col || pick(CAR_COLS), cab: D.cabCol || (kind === 'boat' ? '#ffffff' : '#30343a'),
      off: [0, 0], vx: 0, vy: 0, vz: 0, spin: [0, 0], tumble: [0, 0], stuck: 0, t: 0, light: kind === 'police' || kind === 'fire' || kind === 'ambulance',
    };
    if (kind === 'boat') v.col = pick(['#ffffff', '#f4f1ea', '#e74c3c', '#2980b9']);
    if (kind === 'bus') v.col = pick(['#f1c40f', '#e74c3c', '#2e86de', '#27ae60']);
    if (kind === 'truck') v.col = pick(['#ecf0f1', '#e67e22', '#2c3e50', '#16a085']);
    this._pickDir(v, true);
    this.vehicles.push(v);
    return v;
  }
  spawnBirds(x, z, n = 6) {
    for (let k = 0; k < n && this.birds.length < 120; k++)
      this.birds.push({ cx: x + rand(-1, 1), cz: z + rand(-1, 1), r: rand(1.2, 3), h: rand(2, 3.2), a: rand(0, 6.28), sp: rand(0.5, 0.9) * (Math.random() < 0.5 ? 1 : -1), flap: rand(0, 6), x, y: 2.5, z, flee: 0 });
  }

  clear() {
    this.people = [];
    this.animals = [];
    this.vehicles = [];
    this.birds = [];
  }

  // ---------- helpers ----------
  _vehOk(v, i, j) {
    return v.D.water ? this.world.isWater(i, j) : this.world.isRoad(i, j);
  }
  _pickDir(v, any = false, avoidCurrent = false) {
    const opts = DIRS.filter(([dx, dz]) => this._vehOk(v, v.i + dx, v.j + dz) && (any || !(dx === -v.di && dz === -v.dj)) && !(avoidCurrent && dx === v.di && dz === v.dj));
    if (avoidCurrent && !opts.length) return false;
    if (opts.length) {
      const [dx, dz] = pick(opts);
      v.di = dx;
      v.dj = dz;
      return true;
    }
    if (this._vehOk(v, v.i - v.di, v.j - v.dj)) {
      v.di = -v.di;
      v.dj = -v.dj;
      return true;
    }
    return false;
  }
  // move toward (tx,tz); returns true when arrived. Respects walls and water.
  _step(a, sp, dt, water = false) {
    const dx = a.tx - a.x, dz = a.tz - a.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.04) return true;
    const st = Math.min(d, sp * dt);
    const nx = a.x + (dx / d) * st, nz = a.z + (dz / d) * st;
    const ok = (x, z) => {
      const i = toTile(x), j = toTile(z);
      if (water) return this.world.isWater(i, j);
      if (!this.world.isWalkable(i, j)) {
        // allowed to stand in a building tile only when walking to its door
        return a.door && a.door.i === i && a.door.j === j;
      }
      return true;
    };
    if (ok(nx, nz)) { a.x = nx; a.z = nz; }
    else if (ok(nx, a.z)) a.x = nx;
    else if (ok(a.x, nz)) a.z = nz;
    else return 'blocked';
    const ty = Math.atan2(dx, dz);
    let dy = ty - a.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    a.yaw += dy * Math.min(1, dt * 10);
    return false;
  }
  _nearestThreat(x, z) {
    let best = null, bd = 1e9;
    for (const t of this.G.threats) {
      const d = dist2(x, z, t.x, t.z);
      const rr = t.r * 1.7;
      if (d < rr * rr && d < bd) { bd = d; best = t; }
    }
    return best;
  }
  // throw someone/something through the air
  fling(a, vx, vy, vz) {
    if (a.state === 'inside' || a.state === 'gone') return;
    a.state = 'fly';
    a.vx = vx; a.vy = vy; a.vz = vz;
    a.spin = [rand(-12, 12), rand(-12, 12)];
    a.door = null;
  }
  // blast impulse to everyone near (x,z)
  impulse(x, z, r, power, lift = 1) {
    const hit = (a, k) => {
      const d = Math.hypot(a.x - x, a.z - z);
      if (d > r) return false;
      const f = (1 - d / r) * power * k;
      const dx = (a.x - x) / (d || 1), dz = (a.z - z) / (d || 1);
      if (f > 0.6) { this.fling(a, dx * f, (1.5 + f * 0.8) * lift, dz * f); return true; }
      a.panic = 1;
      return false;
    };
    for (const p of this.people) if (hit(p, 1.2) && p.role !== 'zombie') this.G.audio.scream(p.x, p.z);
    for (const a of this.animals) hit(a, 1.0);
    for (const v of this.vehicles) {
      const d = Math.hypot(v.x - x, v.z - z);
      if (d > r) continue;
      const f = (1 - d / r) * power * 0.7;
      v.hp -= f * 15;
      if (f > 0.8 && v.kind !== 'boat') {
        v.state = 'fly';
        v.vx = ((v.x - x) / (d || 1)) * f; v.vz = ((v.z - z) / (d || 1)) * f; v.vy = 1.5 + f;
        v.spin = [rand(-6, 6), rand(-6, 6)];
      }
      if (v.hp <= 0 && !v.wreck) this.wreck(v);
    }
    for (const b of this.birds) if (Math.hypot(b.x - x, b.z - z) < r * 2) b.flee = 4;
  }
  wreck(v) {
    v.wreck = true;
    v.col = '#2b2724';
    v.cab = '#1a1716';
    v.light = false;
    v.burn = rand(6, 14);
    this.G.fx.fireball(v.x, 0.1, v.z, 0.5);
    this.G.audio.boom(v.x, v.z, 0.5);
    if (v.state === 'drive') v.state = 'park';
  }
  // people come out of a building (running, or thrown if it collapses)
  evacuate(o, fly) {
    const n = o.occupants;
    o.occupants = 0;
    for (const p of this.people) {
      if (p.state === 'inside' && p.home === o) {
        p.state = 'walk';
        p.x = o.x + rand(-0.4, 0.4);
        p.z = o.z + (Math.random() < 0.5 ? -0.5 : 0.5);
        p.panic = 1;
        p.home = null;
        if (fly) this.fling(p, rand(-1.5, 1.5), rand(1.5, 3), rand(-1.5, 1.5));
        else this.G.audio.scream(p.x, p.z);
      }
    }
    return n;
  }
  // grabbed by a tornado / UFO / black hole: the caller moves it
  grab(a, by) {
    if (a.state === 'inside' || a.state === 'gone' || a.state === 'grabbed') return false;
    a.state = 'grabbed';
    a.by = by;
    a.door = null;
    return true;
  }
  release(a, vx, vy, vz) {
    if (a.state !== 'grabbed') return;
    this.fling(a, vx, vy, vz);
  }
  remove(a) {
    a.state = 'gone';
  }

  counts() {
    let people = 0, panic = 0, hurt = 0, zombies = 0;
    for (const p of this.people) {
      if (p.state === 'down') hurt++;
      else if (p.role === 'zombie') zombies++;
      else if (p.role === 'civ') { people++; if (p.panic > 0.1) panic++; }
    }
    return { people, panic, hurt, zombies, animals: this.animals.length, vehicles: this.vehicles.filter((v) => !v.wreck).length };
  }

  // ---------- update ----------
  update(dt, time) {
    const G = this.G;
    const W = this.world;
    // people
    for (const p of this.people) {
      if (p.state === 'gone') continue;
      p.phase += dt * (p.panic > 0.2 ? 16 : 8);
      if (p.state === 'grabbed') continue;
      if (p.state === 'fly') { this._ballistic(p, dt, true); continue; }
      if (p.state === 'down') {
        p.t += dt;
        if (p.getup && p.t > p.getup) { p.state = 'walk'; p.tumble = [0, 0]; this._newTarget(p, 3); }
        else if (p.t > 9) { G.fx.puff(p.x, 0.05, p.z, '#dddddd'); p.state = 'gone'; }
        continue;
      }
      if (p.state === 'swim') {
        p.y = -0.12 + Math.sin(time * 4 + p.phase) * 0.01;
        if (W.isWalkable(toTile(p.x), toTile(p.z))) { p.y = 0; this._newTarget(p, 3); }
        else if (W.isWater(toTile(p.x), toTile(p.z))) {
          // paddle toward the nearest land tile
          if (Math.random() < dt) {
            const i = toTile(p.x), j = toTile(p.z);
            for (const [dx, dz] of DIRS) if (W.isWalkable(i + dx, j + dz)) { p.tx = tileCenter(i + dx); p.tz = tileCenter(j + dz); break; }
          }
          const dx = p.tx - p.x, dz = p.tz - p.z, d = Math.hypot(dx, dz) || 1;
          p.x += (dx / d) * 0.25 * dt; p.z += (dz / d) * 0.25 * dt;
        }
        continue;
      }
      if (p.state === 'inside') {
        p.t -= dt;
        if (p.t <= 0) {
          if (p.home) p.home.occupants = Math.max(0, p.home.occupants - 1);
          if (p.exitX !== undefined) { p.x = p.exitX; p.z = p.exitZ; }
          p.home = null;
          p.state = 'idle';
          p.t = 0;
          this._newTarget(p, 4);
        }
        continue;
      }
      // threats
      p.check -= dt;
      if (p.check <= 0 && p.role === 'civ') {
        p.check = 0.35;
        const th = this._nearestThreat(p.x, p.z);
        if (th) {
          if (p.panic < 0.3) { G.audio.scream(p.x, p.z); }
          const fresh = p.panic < 0.5 || !p.fleeing || p.state !== 'walk';
          p.panic = 1;
          p.door = null;
          p.board = null;
          if (fresh) { p.check = 0.9; this._flee(p, th); }
        }
      }
      if (p.panic > 0) p.panic = Math.max(0, p.panic - dt * 0.12);
      if (p.role === 'soldier') this._soldier(p, dt);
      else if (p.role === 'bandit') this._bandit(p, dt);
      else if (p.role === 'zombie') this._zombie(p, dt);
      else this._civ(p, dt);
      // fell into water?
      if (W.isWater(toTile(p.x), toTile(p.z))) { p.state = 'swim'; }
    }
    this.people = this.people.filter((p) => p.state !== 'gone');

    // animals
    for (const a of this.animals) {
      if (a.state === 'gone' || a.state === 'grabbed') continue;
      a.phase += dt * (a.panic > 0.2 ? 18 : 7);
      if (a.state === 'fly') { this._ballistic(a, dt, false); continue; }
      if (a.state === 'down') {
        a.t += dt;
        if (a.t > 3 && a.getup !== false) { a.state = 'walk'; a.panic = 1; a.tumble = [0, 0]; }
        continue;
      }
      a.check -= dt;
      if (a.check <= 0) {
        a.check = 0.4;
        const th = this._nearestThreat(a.x, a.z);
        if (th) {
          if (a.panic < 0.3 && Math.random() < 0.3) G.audio.animal(a.sp, a.x, a.z);
          const fresh = a.panic < 0.5 || a.state !== 'walk';
          a.panic = 1;
          if (fresh) { a.check = 1; this._flee(a, th); }
        }
      }
      if (a.panic > 0) a.panic = Math.max(0, a.panic - dt * 0.15);
      const water = !!a.S.water;
      if (water) a.y = -0.075 + Math.sin(time * 2 + a.phase) * 0.006;
      if (a.state === 'idle') {
        a.t -= dt;
        if (a.t <= 0) this._newTarget(a, water ? 2 : 2.5);
      } else {
        const sp = a.S.speed * (a.panic > 0.2 ? 4 : 1);
        const r = this._follow(a, sp, dt, water);
        if (r === true || r === 'blocked') {
          if (a.panic > 0.2 || r === 'blocked') this._newTarget(a, 2.5);
          else { a.state = 'idle'; a.t = rand(1, 4); if (Math.random() < 0.03) G.audio.animal(a.sp, a.x, a.z); }
        }
      }
    }
    this.animals = this.animals.filter((a) => a.state !== 'gone');

    // vehicles
    this._vehicles(dt, time);

    // birds
    for (const b of this.birds) {
      b.flap += dt * (b.flee > 0 ? 22 : 12);
      if (b.flee > 0) {
        b.flee -= dt;
        b.y += dt * 1.2;
        b.a += b.sp * dt * 2.5;
        b.r += dt * 1.5;
      } else {
        b.a += b.sp * dt * 0.5;
        b.y += (b.h - b.y) * dt;
        b.r += (2 - b.r) * dt * 0.1;
      }
      b.x = b.cx + Math.cos(b.a) * b.r;
      b.z = b.cz + Math.sin(b.a) * b.r;
      if (b.y > 8) { b.y = 8; b.flee = 0; }
    }
    this._draw(time);
  }

  // ---------- path finding (breadth-first search over the tile grid) ----------
  _bfs(si, sj, ok, goal, maxN = 700) {
    if (!inMap(si, sj)) return null;
    STAMP++;
    let h = 0, t = 0;
    const s = idx(si, sj);
    QUEUE[t++] = s;
    SEEN[s] = STAMP;
    PREV[s] = -1;
    const off = (Math.random() * 4) | 0;
    while (h < t && h < maxN) {
      const k = QUEUE[h++];
      const i = k % N, j = (k / N) | 0;
      if (k !== s && goal(i, j)) {
        const path = [];
        for (let c = k; c !== s && c !== -1; c = PREV[c]) path.push([c % N, (c / N) | 0]);
        return path.reverse();
      }
      for (let d = 0; d < 4; d++) {
        const [dx, dz] = DIRS[(d + off) & 3];
        const ni = i + dx, nj = j + dz;
        if (!inMap(ni, nj)) continue;
        const nk = idx(ni, nj);
        if (SEEN[nk] === STAMP) continue;
        SEEN[nk] = STAMP;
        if (!ok(ni, nj) && !goal(ni, nj)) continue;
        PREV[nk] = k;
        QUEUE[t++] = nk;
      }
    }
    return null;
  }
  _okFn(a) {
    const W = this.world;
    return a.S && a.S.water ? (i, j) => W.isWater(i, j) : (i, j) => W.isWalkable(i, j);
  }
  // follow a path of tiles, then walk to the final point (fx, fz)
  _go(a, path, fx, fz) {
    a.path = path;
    a.pi = 0;
    a.fx = fx;
    a.fz = fz;
    a.moveT = 0;
    a.lastX = a.x;
    a.lastZ = a.z;
    a.state = 'walk';
    this._wp(a);
  }
  _wp(a) {
    if (a.path && a.pi < a.path.length) {
      const [i, j] = a.path[a.pi];
      a.tx = tileCenter(i) + a.ox;
      a.tz = tileCenter(j) + a.oz;
    } else {
      a.tx = a.fx;
      a.tz = a.fz;
    }
  }
  // returns true on arrival, 'blocked' when stuck, false while walking
  _follow(a, sp, dt, water = false) {
    const r = this._step(a, sp, dt, water);
    if (r === true) {
      if (a.path && a.pi < a.path.length) {
        a.pi++;
        this._wp(a);
        return false;
      }
      return true;
    }
    a.moveT = (a.moveT || 0) + dt;
    if (a.moveT > 1.2) {
      const d = Math.hypot(a.x - a.lastX, a.z - a.lastZ);
      a.moveT = 0;
      a.lastX = a.x;
      a.lastZ = a.z;
      if (d < sp * 0.25) return 'blocked';
    }
    return r;
  }
  // pick a random reachable spot within r tiles and walk there
  _newTarget(a, r = 3) {
    const si = toTile(a.x), sj = toTile(a.z);
    const ok = this._okFn(a);
    const R = Math.max(2, Math.round(r * 1.6));
    for (let k = 0; k < 4; k++) {
      const ti = si + randi(-R, R), tj = sj + randi(-R, R);
      if ((ti === si && tj === sj) || !inMap(ti, tj) || !ok(ti, tj)) continue;
      const path = this._bfs(si, sj, ok, (i, j) => i === ti && j === tj, 500);
      if (path) {
        const last = path.pop();
        this._go(a, path, tileCenter(last[0]) + rand(-0.3, 0.3), tileCenter(last[1]) + rand(-0.3, 0.3));
        return true;
      }
    }
    a.state = 'idle';
    a.t = rand(0.5, 1.5);
    return false;
  }
  _flee(a, th) {
    const si = toTile(a.x), sj = toTile(a.z);
    const R = th.r * 1.9;
    const tx = th.x, tz = th.z;
    const path = this._bfs(si, sj, this._okFn(a), (i, j) => this._okFn(a)(i, j) && Math.hypot(tileCenter(i) - tx, tileCenter(j) - tz) > R, 900);
    if (path && path.length) {
      const last = path.pop();
      this._go(a, path, tileCenter(last[0]) + rand(-0.3, 0.3), tileCenter(last[1]) + rand(-0.3, 0.3));
    } else this._newTarget(a, 3);
    a.fleeing = true;
  }
  // walk toward a (possibly moving) target, finding a way around buildings
  _chase(a, tx, tz, sp, dt, enterTile = null) {
    a.repath = (a.repath || 0) - dt;
    if (a.repath <= 0 || !a.path) {
      a.repath = 1;
      const ti = toTile(tx), tj = toTile(tz);
      const si = toTile(a.x), sj = toTile(a.z);
      if (si === ti && sj === tj) this._go(a, [], tx, tz);
      else {
        const ok = this._okFn(a);
        const path = this._bfs(si, sj, ok, (i, j) => i === ti && j === tj, 900);
        if (path) {
          path.pop();
          this._go(a, path, tx, tz);
        } else this._go(a, [], tx, tz);
      }
    }
    a.fx = tx;
    a.fz = tz;
    if (a.pi >= (a.path ? a.path.length : 0)) { a.tx = tx; a.tz = tz; }
    const r = this._follow(a, sp, dt);
    if (r === 'blocked') a.repath = 0;
    return r;
  }

  _civ(p, dt) {
    const W = this.world, G = this.G;
    // boarding a bus
    if (p.board) {
      const v = p.board;
      if (v.state !== 'stop' || p.panic > 0.2) { p.board = null; this._newTarget(p, 2); return; }
      p.tx = v.x; p.tz = v.z;
      const r = this._step(p, p.speed * 1.4, dt);
      if (r === true || dist2(p.x, p.z, v.x, v.z) < 0.03) { v.passengers = (v.passengers || 0) + 1; p.state = 'gone'; }
      return;
    }
    if (p.state === 'idle') {
      p.t -= dt;
      if (p.t > 0) return;
      // visit a building, often
      if (Math.random() < 0.55 && p.panic < 0.2 && G.mode !== 'start') {
        const bs = [];
        for (const o of W.objsNear(p.x, p.z, 4)) if (o.door && o.state === 'ok') bs.push(o);
        const b = bs.length ? pick(bs) : null;
        if (b) {
          const si = toTile(p.x), sj = toTile(p.z);
          const path = this._bfs(si, sj, this._okFn(p), (i, j) => i === b.i && j === b.j, 900);
          if (path && path.length) {
            path.pop();
            const prev = path.length ? path[path.length - 1] : [si, sj];
            const dx = tileCenter(prev[0]) - b.x, dz = tileCenter(prev[1]) - b.z;
            p.door = b;
            p.exitX = b.x + dx * 0.55;
            p.exitZ = b.z + dz * 0.55;
            this._go(p, path, b.x + dx * 0.25, b.z + dz * 0.25);
            return;
          }
        }
      }
      this._newTarget(p, 2.5);
      return;
    }
    const sp = p.speed * (p.panic > 0.2 ? 3.6 : 1) * (p.size < 0.8 ? 0.9 : 1);
    const r = this._follow(p, sp, dt);
    if (r === true) {
      if (p.door && p.door.state === 'ok' && p.panic < 0.2) {
        p.state = 'inside';
        p.home = p.door;
        p.door.occupants++;
        p.t = rand(4, 14);
        p.door = null;
      } else if (p.panic > 0.2) this._newTarget(p, 3);
      else { p.state = 'idle'; p.t = rand(0.3, 2.5); p.door = null; p.fleeing = false; }
    } else if (r === 'blocked') {
      p.door = null;
      this._newTarget(p, 3);
    }
  }

  _nearestPerson(p, filter, maxD) {
    let best = null, bd = maxD * maxD;
    for (const q of this.people) {
      if (q === p || q.state === 'gone' || q.state === 'inside' || q.state === 'down' || q.state === 'grabbed' || !filter(q)) continue;
      const d = dist2(p.x, p.z, q.x, q.z);
      if (d < bd) { bd = d; best = q; }
    }
    return best;
  }

  _zombie(p, dt) {
    const G = this.G;
    p.cool -= dt;
    if (p.cool <= 0) {
      p.cool = 0.5;
      G.threat(p.x, p.z, 0.9, 0.6);
      p.prey = this._nearestPerson(p, (q) => q.role === 'civ', 6);
      if (Math.random() < 0.05) G.audio.groan(p.x, p.z);
    }
    p.state = 'walk';
    if (p.prey && p.prey.state !== 'gone' && p.prey.role === 'civ') {
      this._chase(p, p.prey.x, p.prey.z, p.speed * 1.6, dt);
      if (dist2(p.x, p.z, p.prey.x, p.prey.z) < 0.02) {
        this.setRole(p.prey, 'zombie');
        p.prey.state = 'walk';
        p.prey.path = null;
        G.fx.puff(p.prey.x, 0.1, p.prey.z, '#8fd16a');
        G.audio.groan(p.x, p.z);
        p.prey = null;
      }
    } else {
      const r = this._follow(p, p.speed, dt);
      if (r !== false) this._newTarget(p, 3);
    }
  }

  _soldier(p, dt) {
    const G = this.G, W = this.world;
    p.cool -= dt;
    p.state = 'walk';
    const bad = (t) => !t || t.dead || (t.role ? t.state === 'gone' || t.state === 'down' || t.role === 'civ' : t.state !== 'ok');
    if (bad(p.target)) {
      p.target = this._nearestPerson(p, (q) => q.role === 'bandit' || q.role === 'zombie', 7);
      if (!p.target) {
        let best = null, bd = 1e9;
        for (const o of W.objsNear(p.x, p.z, 7)) if (o.kind === 'building' && o.state === 'ok') { const d = dist2(p.x, p.z, o.x, o.z); if (d < bd) { bd = d; best = o; } }
        p.target = best;
      }
      if (!p.target) { const r = this._follow(p, p.speed, dt); if (r !== false) this._newTarget(p, 4); return; }
    }
    const t = p.target;
    const d = Math.hypot(t.x - p.x, t.z - p.z);
    const range = t.role ? 2.2 : 1.8;
    if (d > range) { this._chase(p, t.x, t.z, p.speed * 1.3, dt); return; }
    p.path = null;
    p.yaw = Math.atan2(t.x - p.x, t.z - p.z);
    p.aim = 1;
    if (p.cool <= 0) {
      p.cool = rand(0.3, 0.6);
      const ty = t.role ? 0.1 : rand(0.1, Math.min(1.2, t.height || 0.5));
      G.fx.tracer(p.x, 0.12, p.z, t.x + rand(-0.15, 0.15), ty, t.z + rand(-0.15, 0.15));
      G.gunSound(p.x, p.z);
      G.threat(p.x, p.z, 1.0, 0.8);
      if (t.role) {
        if (Math.random() < 0.35) { t.state = 'down'; t.t = 0; t.tumble = [-Math.PI / 2, 0]; t.getup = 0; G.fx.puff(t.x, 0.1, t.z, '#cccccc'); p.target = null; }
      } else {
        W.damage(t, 3);
        G.fx.sparks(t.x + rand(-0.3, 0.3), ty, t.z + rand(-0.3, 0.3), 3);
        if (Math.random() < 0.05) G.disasters.grenade(p.x, p.z, t.x, t.z);
      }
    }
  }

  _bandit(p, dt) {
    const G = this.G, W = this.world;
    p.cool -= dt;
    p.state = 'walk';
    if (p.cool < -0.5 && Math.random() < dt * 2) G.threat(p.x, p.z, 0.8, 0.8);
    const t0 = p.target;
    if (!t0 || t0.dead || t0.wreck || t0.state === 'gone' || (t0.kind === 'building' && t0.state !== 'ok')) {
      p.target = null;
      if (Math.random() < 0.55) {
        let best = null, bd = 49;
        for (const v of this.vehicles) if (!v.wreck && v.kind !== 'boat') { const d = dist2(p.x, p.z, v.x, v.z); if (d < bd) { bd = d; best = v; } }
        p.target = best;
      }
      if (!p.target) {
        const list = [...W.objsNear(p.x, p.z, 5)].filter((o) => o.kind === 'building' && o.state === 'ok' && !o.burning);
        p.target = list.length ? pick(list) : null;
      }
      if (!p.target) { const r = this._follow(p, p.speed, dt); if (r !== false) this._newTarget(p, 4); return; }
    }
    const t = p.target;
    const reach = t.kind === 'building' ? 0.8 : 0.25;
    if (Math.hypot(t.x - p.x, t.z - p.z) > reach) { this._chase(p, t.x, t.z, p.speed * 1.2, dt); return; }
    if (p.cool > 0) return;
    p.cool = rand(1.2, 2.2);
    if (t.kind === 'building') {
      G.disasters.molotov(p.x, p.z, t);
      G.fx.glass(t.x, 0.25, t.z);
      G.audio.glassBreak(t.x, t.z);
      W.damage(t, 10);
    } else {
      t.hp -= 18;
      G.fx.glass(t.x, 0.1, t.z);
      G.audio.glassBreak(t.x, t.z);
      G.audio.carAlarm(t.x, t.z);
      if (t.state === 'drive') t.state = 'park';
      if (t.hp <= 0 || Math.random() < 0.3) this.wreck(t);
    }
    G.threat(p.x, p.z, 1.3, 1.5);
    p.target = null;
  }

  _ballistic(a, dt, person) {
    const W = this.world, G = this.G;
    a.vy -= 7 * dt;
    a.x += a.vx * dt; a.y += a.vy * dt; a.z += a.vz * dt;
    a.tumble[0] += a.spin[0] * dt; a.tumble[1] += a.spin[1] * dt;
    if (Math.abs(a.x) > N / 2 + 3 || Math.abs(a.z) > N / 2 + 3 || a.y < -6) { a.state = 'gone'; return; }
    const gy = W.groundY(a.x, a.z);
    if (a.y <= gy && a.vy < 0) {
      a.y = gy;
      if (gy < -0.05) {
        G.fx.splash(a.x, a.z, 0.5, 8);
        if (a.S && a.S.water) { a.state = 'walk'; a.tumble = [0, 0]; return; }
        if (person) { a.state = 'swim'; a.tumble = [0, 0]; return; }
        a.state = 'gone';
        return;
      }
      const sp = Math.hypot(a.vx, a.vy, a.vz);
      a.vx = a.vy = a.vz = 0;
      G.fx.dust(a.x, a.z, 0.25, 2);
      if (sp > 3.5) {
        a.state = 'down';
        a.t = 0;
        a.tumble = [-Math.PI / 2, 0];
        a.getup = person ? (Math.random() < 0.45 ? rand(2, 4) : 0) : rand(2, 4);
        if (person) G.stats.hurt++;
      } else {
        a.state = 'walk';
        a.tumble = [0, 0];
        a.panic = 1;
        this._newTarget(a, 2);
      }
    }
  }

  _vehicles(dt, time) {
    const G = this.G, W = this.world;
    for (const v of this.vehicles) {
      if (v.state === 'gone' || v.state === 'grabbed') continue;
      v.t += dt;
      if (v.burn > 0) {
        v.burn -= dt;
        if (Math.random() < dt * 8) G.fx.fire(v.x, 0.12, v.z, 0.5);
        if (Math.random() < dt * 3) G.fx.smoke(v.x, 0.2, v.z, 0.5);
      }
      if (v.state === 'fly') {
        v.vy -= 7 * dt;
        v.x += v.vx * dt; v.y += v.vy * dt; v.z += v.vz * dt;
        v.tumble[0] += v.spin[0] * dt; v.tumble[1] += v.spin[1] * dt;
        if (Math.abs(v.x) > N / 2 + 3 || Math.abs(v.z) > N / 2 + 3 || v.y < -6) { v.state = 'gone'; continue; }
        const gy = W.groundY(v.x, v.z);
        if (v.y <= gy && v.vy < 0) {
          v.y = gy;
          if (gy < -0.05) { G.fx.splash(v.x, v.z, 0.8, 14); G.audio.splashSnd(v.x, v.z); v.state = 'gone'; continue; }
          v.state = 'park';
          v.tumble = [Math.round(v.tumble[0] / Math.PI) * Math.PI, Math.round(v.tumble[1] / Math.PI) * Math.PI];
          G.fx.dust(v.x, v.z, 0.4, 5);
          G.fx.debrisBurst(v.x, 0.1, v.z, 3, [v.col, '#222222'], 1, 0.05);
          if (!v.wreck && Math.random() < 0.6) this.wreck(v);
        }
        continue;
      }
      if (v.state === 'work') { this._work(v, dt); this._place(v, dt, time); continue; }
      if (v.state === 'stop') {
        v.stopT -= dt;
        this._busStop(v, dt);
        if (v.stopT <= 0) v.state = 'drive';
        this._place(v, dt, time);
        continue;
      }
      if (v.state !== 'drive') continue;
      // still on a road?
      if (!this._vehOk(v, v.i, v.j)) { v.state = 'park'; continue; }
      if (v.mission) {
        v.missT -= dt;
        if (v.missT <= 0) { v.missT = 2.5; if (!v.path) this._plan(v); }
      }
      if (!this._vehOk(v, v.i + v.di, v.j + v.dj)) {
        v.path = null;
        if (!this._pickDir(v, false)) { v.state = 'park'; continue; }
      }
      // don't drive into anything in front (also across junctions)
      if (!v.D.water && this._blocked(v)) {
        v.stuck += dt;
        if (v.stuck > 3 && v.prog < 0.15 && this._pickDir(v, false, true)) { v.stuck = 0; v.path = null; }
        if (v.stuck < 7) { this._place(v, dt, time); continue; }
      } else v.stuck = 0;
      const fast = (G.mode === 'destroy' ? 1.5 : 1) * (v.target ? 1.4 : 1);
      v.prog += v.speed * fast * dt;
      if (v.prog >= 1) {
        v.prog -= 1;
        v.i += v.di; v.j += v.dj;
        let chosen = false;
        if (v.path) {
          if (!v.path.length) {
            v.path = null;
            if (v.target) { v.state = 'work'; v.workT = 0; v.prog = 0; chosen = true; }
          } else {
            const [ni, nj] = v.path.shift();
            if (Math.abs(ni - v.i) + Math.abs(nj - v.j) === 1 && this._vehOk(v, ni, nj)) { v.di = ni - v.i; v.dj = nj - v.j; chosen = true; }
            else v.path = null;
          }
        }
        if (!chosen) this._pickDir(v, false);
        if (v.kind === 'bus' && v.state === 'drive' && --v.stopCount <= 0) {
          v.stopCount = randi(3, 7);
          v.state = 'stop';
          v.stopT = 2.6;
          v.prog = 0;
          v.unload = true;
        }
        if (Math.random() < 0.01 && !v.D.water) G.audio.honk(v.x, v.z);
      }
      this._place(v, dt, time);
    }
    this.vehicles = this.vehicles.filter((v) => v.state !== 'gone');
  }

  _place(v, dt, time) {
    const G = this.G, W = this.world;
    const lane = v.D.water ? 0 : 0.15;
    const tx = -v.dj * lane, tz = v.di * lane;
    v.off[0] += (tx - v.off[0]) * Math.min(1, dt * 6);
    v.off[1] += (tz - v.off[1]) * Math.min(1, dt * 6);
    v.x = tileCenter(v.i) + v.di * v.prog + v.off[0];
    v.z = tileCenter(v.j) + v.dj * v.prog + v.off[1];
    v.y = v.D.water ? -0.075 + Math.sin(time * 2 + v.i) * 0.008 : W.groundY(v.x, v.z);
    const ty = Math.atan2(v.di, v.dj);
    let dy = ty - v.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    v.yaw += dy * Math.min(1, dt * 8);
    if (v.D.water && v.state === 'drive' && Math.random() < dt * 3) G.fx.soft.spawn(v.x - Math.sin(v.yaw) * 0.18, -0.06, v.z - Math.cos(v.yaw) * 0.18, 0, 0.02, 0, 1.2, 0.05, 0.2, '#ffffff', '#cfefff', 0.5, 0, 1);
  }

  // is there a vehicle right in front of v? Crossing cars give way by id, so two cars never wait for each other
  _blocked(v) {
    const fx = v.di, fz = v.dj;
    for (const u of this.vehicles) {
      if (u === v || u.state === 'gone' || u.state === 'fly' || u.state === 'grabbed' || u.D.water) continue;
      const dx = u.x - v.x, dz = u.z - v.z;
      const ahead = dx * fx + dz * fz;
      if (ahead <= 0.02 || ahead > 0.4) continue;
      if (Math.abs(dx * fz - dz * fx) > 0.17) continue;
      if (u.state === 'drive' && (u.di !== v.di || u.dj !== v.dj)) {
        // u is crossing; if v is also in u's way, the lower id goes first
        const a2 = -dx * u.di - dz * u.dj;
        if (a2 > 0.02 && a2 < 0.4 && Math.abs(-dx * u.dj + dz * u.di) < 0.17 && v.id < u.id) continue;
      }
      return true;
    }
    return false;
  }

  // emergency services pick a job and a route over the roads
  _plan(v) {
    const W = this.world;
    let target = null, bd = 1e9;
    const near = (x, z) => dist2(v.x, v.z, x, z);
    const taken = (o) => o.crew && o.crew !== v && o.crew.target === o && (o.crew.state === 'drive' || o.crew.state === 'work');
    if (v.kind === 'fire') {
      for (const o of W.objs) if (o && o.burning > 0.15 && o.state !== 'collapsing' && !taken(o)) { const d = near(o.x, o.z); if (d < bd) { bd = d; target = o; } }
    } else if (v.kind === 'ambulance') {
      for (const p of this.people) if (p.state === 'down' && p.role === 'civ' && !taken(p)) { const d = near(p.x, p.z); if (d < bd) { bd = d; target = p; } }
    } else if (v.kind === 'police') {
      for (const p of this.people) if ((p.role === 'bandit' || p.role === 'zombie') && p.state !== 'gone' && p.state !== 'down' && !taken(p)) { const d = near(p.x, p.z); if (d < bd) { bd = d; target = p; } }
    }
    if (!target) return;
    const ti = toTile(target.x), tj = toTile(target.z);
    const si = v.prog > 0 ? v.i + v.di : v.i, sj = v.prog > 0 ? v.j + v.dj : v.j;
    if (!W.isRoad(si, sj)) return;
    const goal = (i, j) => W.isRoad(i, j) && Math.abs(i - ti) <= 1 && Math.abs(j - tj) <= 1;
    let path;
    if (goal(si, sj)) path = [];
    else path = this._bfs(si, sj, (i, j) => W.isRoad(i, j), goal, 900);
    if (!path) return;
    if (v.prog === 0) {
      if (path.length) { const [ni, nj] = path.shift(); v.di = ni - v.i; v.dj = nj - v.j; }
      else { v.state = 'work'; v.workT = 0; }
    }
    v.path = path;
    v.target = target;
    target.crew = v;
  }

  _work(v, dt) {
    const G = this.G, W = this.world;
    v.workT += dt;
    const t = v.target;
    let done = v.workT > 14 || !t;
    if (!done && v.kind === 'fire') {
      if (t.burning <= 0 || !W.objs[t.k] || W.objs[t.k] !== t) done = true;
      else {
        for (let n = 0; n < 3; n++) {
          const k = Math.random();
          G.fx.soft.spawn(v.x, 0.2, v.z, (t.x - v.x) * 1.3 + rand(-0.15, 0.15), 1.6 + rand(-0.2, 0.3), (t.z - v.z) * 1.3 + rand(-0.15, 0.15), 0.8, 0.05, 0.09 + k * 0.05, '#e8f6ff', '#9fd4ff', 0.8, -4, 0);
        }
        if (Math.random() < dt * 2) G.fx.soft.spawn(t.x, Math.max(0.3, t.height * 0.6), t.z, 0, 0.5, 0, 2, 0.2, 0.7, '#ffffff', '#e6eef4', 0.6, 0, 0.3);
        t.burning = Math.max(0, t.burning - dt * 0.4);
        for (const o of W.objsNear(t.x, t.z, 1.3)) if (o !== t && o.burning) o.burning = Math.max(0, o.burning - dt * 0.15);
        v.yaw = Math.atan2(t.x - v.x, t.z - v.z);
      }
    } else if (!done && v.kind === 'ambulance') {
      if (v.workT > 1.5) {
        for (const p of this.people) if (p.state === 'down' && p.role === 'civ' && dist2(p.x, p.z, v.x, v.z) < 2.6) {
          p.t = 0;
          p.getup = rand(0.3, 1.2);
          p.crew = null;
          G.fx.puff(p.x, 0.15, p.z, '#ffffff');
          G.fx.glow.spawn(p.x, 0.25, p.z, 0, 0.5, 0, 0.8, 0.12, 0.05, '#ff5a5a', '#ffffff', 0.9, 0, 0);
        }
        done = true;
      }
    } else if (!done && v.kind === 'police') {
      if (v.workT > 1) {
        for (const p of this.people) if ((p.role === 'bandit' || p.role === 'zombie') && p.state !== 'gone' && dist2(p.x, p.z, v.x, v.z) < 2.3) {
          G.fx.puff(p.x, 0.12, p.z, '#4a78ff');
          p.state = 'gone';
          G.stats.arrested = (G.stats.arrested || 0) + 1;
        }
        if (v.workT > 2.5) done = true;
      }
    }
    if (done) {
      if (t) t.crew = null;
      v.target = null;
      v.path = null;
      v.state = 'drive';
      v.missT = 1;
      this._pickDir(v, true);
    }
  }

  _busStop(v, dt) {
    if (v.unload) {
      v.unload = false;
      const n = Math.min(v.passengers || 0, randi(0, 2));
      for (let k = 0; k < n; k++) {
        const p = this.spawnPerson(v.x - v.dj * 0.35, v.z + v.di * 0.35, 'civ', { r: 0.25 });
        if (p) { v.passengers--; this._newTarget(p, 4); }
      }
      v.boarding = 0;
    }
    if (v.boarding < 2 && Math.random() < dt * 2) {
      const p = this._nearestPerson({ x: v.x, z: v.z }, (q) => q.role === 'civ' && (q.state === 'idle' || q.state === 'walk') && q.panic < 0.2 && !q.board && !q.door, 1.4);
      if (p) { p.board = v; v.boarding++; }
    }
  }

  // ---------- drawing ----------
  _base(a, extraTilt = true) {
    Q.setFromAxisAngle(UP, a.yaw);
    if (extraTilt && (a.tumble[0] || a.tumble[1])) {
      E.set(a.tumble[0], 0, a.tumble[1]);
      Q2.setFromEuler(E);
      Q.multiply(Q2);
    }
    return M.compose(V.set(a.x, a.y, a.z), Q, S.set(a.size || 1, a.size || 1, a.size || 1));
  }

  _draw(time) {
    const night = this.G.world.night;
    // people
    let n = 0;
    const B = new THREE.Matrix4();
    for (const p of this.people) {
      if (p.state === 'inside' || p.state === 'gone') continue;
      const base = this._base(p);
      B.copy(base);
      const moving = p.state === 'walk' || p.state === 'fly' || p.state === 'grabbed' || p.state === 'swim';
      const sw = moving ? Math.sin(p.phase) * (p.panic > 0.2 ? 0.9 : 0.55) : 0;
      const k = n * 2;
      this.pLegs.setMatrixAt(k, L.copy(B).multiply(local(0.014, 0.062, 0, sw, 0.022, 0.062, 0.024, 0.031)));
      this.pLegs.setMatrixAt(k + 1, L.copy(B).multiply(local(-0.014, 0.062, 0, -sw, 0.022, 0.062, 0.024, 0.031)));
      let arm = -sw * 0.8;
      if (p.role === 'zombie') arm = -Math.PI / 2 + Math.sin(p.phase * 0.5) * 0.1;
      else if (p.role === 'soldier' && p.aim) arm = -Math.PI / 2;
      else if (p.panic > 0.2 || p.state === 'fly' || p.state === 'grabbed') arm = Math.PI - 0.3 + Math.sin(p.phase * 1.5) * 0.4;
      this.pArms.setMatrixAt(k, L.copy(B).multiply(local(0.041, 0.135, 0, arm, 0.018, 0.058, 0.02, 0.028)));
      const arm2 = p.role === 'zombie' || (p.role === 'soldier' && p.aim) ? arm : p.panic > 0.2 || p.state === 'fly' || p.state === 'grabbed' ? Math.PI - 0.3 - Math.sin(p.phase * 1.5) * 0.4 : sw * 0.8;
      this.pArms.setMatrixAt(k + 1, L.copy(B).multiply(local(-0.041, 0.135, 0, arm2, 0.018, 0.058, 0.02, 0.028)));
      this.pBody.setMatrixAt(n, L.copy(B).multiply(local(0, 0.098, 0, 0, 0.062, 0.074, 0.04, 0)));
      this.pHead.setMatrixAt(n, L.copy(B).multiply(local(0, 0.162, 0, 0, 0.052, 0.052, 0.052, 0)));
      this.pBody.setColorAt(n, C.set(p.shirt));
      this.pHead.setColorAt(n, C.set(p.role === 'soldier' ? p.hat : p.skin));
      C.set(p.pants);
      this.pLegs.setColorAt(k, C);
      this.pLegs.setColorAt(k + 1, C);
      C.set(p.role === 'civ' ? p.shirt : p.skin);
      if (p.role === 'soldier') C.set(p.shirt);
      this.pArms.setColorAt(k, C);
      this.pArms.setColorAt(k + 1, C);
      p.aim = 0;
      n++;
    }
    for (const m of [this.pBody, this.pHead]) m.count = n;
    for (const m of [this.pLegs, this.pArms]) m.count = n * 2;

    // animals
    n = 0;
    for (const a of this.animals) {
      const S0 = a.S;
      const base = this._base(a);
      B.copy(base);
      const moving = a.state === 'walk' || a.state === 'fly';
      const sw = moving ? Math.sin(a.phase) * 0.6 : 0;
      this.aBody.setMatrixAt(n, L.copy(B).multiply(local(0, S0.leg + S0.h / 2, 0, 0, S0.w, S0.h, S0.len, 0)));
      const hb = Math.sin(a.phase * 0.5) * 0.01;
      this.aHead.setMatrixAt(n, L.copy(B).multiply(local(0, S0.leg + S0.h * 0.95 + hb, S0.len / 2 + S0.head * 0.25, 0, S0.head * 0.85, S0.head, S0.head * 1.1, 0)));
      this.aBody.setColorAt(n, C.set(a.col));
      this.aHead.setColorAt(n, C.set(S0.headCol || a.col));
      const k = n * 4;
      for (let l = 0; l < 4; l++) {
        if (!S0.leg) { this.aLegs.setMatrixAt(k + l, ZERO); continue; }
        const lx = (l % 2 ? 1 : -1) * S0.w * 0.3, lz = (l < 2 ? 1 : -1) * S0.len * 0.32;
        const s = (l === 0 || l === 3 ? 1 : -1) * sw;
        this.aLegs.setMatrixAt(k + l, L.copy(B).multiply(local(lx, S0.leg, lz, s, 0.025, S0.leg, 0.025, S0.leg / 2)));
        this.aLegs.setColorAt(k + l, C.set(a.sp === 'chicken' ? '#f0a020' : a.col));
      }
      n++;
    }
    this.aBody.count = this.aHead.count = n;
    this.aLegs.count = n * 4;

    // vehicles
    n = 0;
    for (const v of this.vehicles) {
      const D = v.D;
      const base = this._base(v);
      B.copy(base);
      const b = D.body, c = D.cab;
      this.vBody.setMatrixAt(n, L.copy(B).multiply(local(0, b[3], b[4], 0, b[0], b[1], b[2], 0)));
      this.vCab.setMatrixAt(n, L.copy(B).multiply(local(0, c[3], c[4], 0, c[0], c[1], c[2], 0)));
      this.vBody.setColorAt(n, C.set(v.col));
      this.vCab.setColorAt(n, C.set(v.wreck ? '#1a1716' : v.cab));
      const k = n * 4;
      for (let w = 0; w < 4; w++) {
        if (!D.wheels) { this.vWheels.setMatrixAt(k + w, ZERO); continue; }
        const wx = (w % 2 ? 1 : -1) * (b[0] / 2), wz = (w < 2 ? 1 : -1) * (b[2] * 0.32);
        this.vWheels.setMatrixAt(k + w, L.copy(B).multiply(local(wx, 0.028, wz, 0, 0.022, 0.056, 0.056, 0)));
        this.vWheels.setColorAt(k + w, C.set('#1b1b1b'));
      }
      // lights: emergency bar or headlights at night
      if (v.light) {
        this.vLights.setMatrixAt(n, L.copy(B).multiply(local(0, c[3] + c[1] / 2 + 0.01, c[4], 0, 0.1, 0.02, 0.03, 0)));
        this.vLights.setColorAt(n, C.set(Math.sin(time * 14) > 0 ? '#ff2a2a' : '#2a6bff'));
      } else if (night > 0.3 && !v.wreck && v.state === 'drive') {
        this.vLights.setMatrixAt(n, L.copy(B).multiply(local(0, b[3], b[4] + b[2] / 2 + 0.004, 0, b[0] * 0.8, 0.02, 0.01, 0)));
        this.vLights.setColorAt(n, C.set('#fff6c8'));
      } else this.vLights.setMatrixAt(n, ZERO);
      n++;
    }
    this.vBody.count = this.vCab.count = this.vLights.count = n;
    this.vWheels.count = n * 4;

    // birds
    n = 0;
    for (const b of this.birds) {
      const f = 0.4 + Math.abs(Math.sin(b.flap)) * 0.8;
      Q.setFromAxisAngle(UP, -b.a * Math.sign(b.sp) + (b.sp > 0 ? 0 : Math.PI));
      M.compose(V.set(b.x, b.y, b.z), Q, S.set(f, 1 + (1 - f), 1));
      this.bMesh.setMatrixAt(n++, M);
    }
    this.bMesh.count = n;

    for (const m of [this.pBody, this.pHead, this.pLegs, this.pArms, this.aBody, this.aHead, this.aLegs, this.vBody, this.vCab, this.vWheels, this.vLights, this.bMesh]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
}
