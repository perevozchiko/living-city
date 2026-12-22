// Destruction tools: every tool starts an "event" that lives for a while and breaks things.
import * as THREE from 'three';
import { N, tileCenter, toTile, inMap, idx, rand, randi, pick, chance, clamp, dist2, DIRS } from './util.js';

const std = (c, e = 0x000000, ei = 0) => new THREE.MeshStandardMaterial({ color: c, emissive: e, emissiveIntensity: ei, roughness: 0.7, flatShading: true });
const glowMat = (c, o = 1) => new THREE.MeshBasicMaterial({ color: c, transparent: o < 1, opacity: o, blending: o < 1 ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: o >= 1 });

export const DTOOLS = [
  { id: 'meteor', icon: '☄️' },
  { id: 'shower', icon: '🌠' },
  { id: 'missile', icon: '🚀' },
  { id: 'airstrike', icon: '✈️' },
  { id: 'tank', icon: 'tank' },
  { id: 'soldiers', icon: '🪖' },
  { id: 'bandits', icon: '🦹' },
  { id: 'zombies', icon: '🧟' },
  { id: 'fire', icon: '🔥' },
  { id: 'lightning', icon: '⚡' },
  { id: 'storm', icon: '⛈️' },
  { id: 'tornado', icon: '🌪️' },
  { id: 'quake', icon: '🫨' },
  { id: 'tsunami', icon: '🌊' },
  { id: 'volcano', icon: '🌋' },
  { id: 'ufo', icon: '🛸' },
  { id: 'mech', icon: '🤖' },
  { id: 'megaball', icon: '🎳' },
  { id: 'gravity', icon: '🎈' },
  { id: 'blackhole', icon: '🕳️' },
  { id: 'nuke', icon: '☢️' },
];

export class Disasters {
  constructor(G) {
    this.G = G;
    this.events = [];
    this.lastGun = 0;
  }
  get W() { return this.G.world; }
  get A() { return this.G.agents; }
  get fx() { return this.G.fx; }
  get au() { return this.G.audio; }

  clear() {
    for (const e of this.events) e.dispose && e.dispose();
    this.events = [];
    this.G.raining = false;
    this.G.darken = 0;
    this.fx.wind = [0, 0];
    this.fx.attract = null;
    this.fx.gravScale = 1;
  }

  use(id, x, z) {
    const f = this['t_' + id];
    if (f) f.call(this, x, z);
    this.G.stats.tools.add(id);
  }

  add(ev) {
    this.events.push(ev);
    return ev;
  }
  update(dt, time) {
    const cur = this.events;
    this.events = []; // events started during this update land here
    const keep = cur.filter((e) => {
      const k = e.update(dt, time);
      if (!k && e.dispose) e.dispose();
      return k;
    });
    this.events = keep.concat(this.events);
  }
  mesh(obj) {
    this.G.scene.add(obj);
    return obj;
  }
  drop(obj) {
    this.G.scene.remove(obj);
    obj.traverse((c) => {
      if (c.isMesh) { c.geometry.dispose(); }
    });
  }

  // ---------- shared pieces ----------
  blast(x, z, r, power, opts = {}) {
    const G = this.G, W = this.W;
    const fire = opts.fire ?? 0.5;
    for (const o of W.objsNear(x, z, r + 0.5)) {
      const d = Math.hypot(o.x - x, o.z - z);
      if (d > r + 0.5) continue;
      const f = 1 - d / (r + 0.5);
      const dx = (o.x - x) / (d || 1), dz = (o.z - z) / (d || 1);
      W.damage(o, power * f * (0.7 + Math.random() * 0.6), { fling: [dx * (1 + f * 3), 2 + f * 3, dz * (1 + f * 3)] });
      if (o.state === 'ok' && Math.random() < fire * f) W.ignite(o, f);
    }
    this.A.impulse(x, z, r * 1.5, 2.2 + r * 2.2, 1);
    if (opts.visual !== false) {
      this.fx.fireball(x, opts.y || 0, z, Math.max(0.4, r * 0.7));
      this.fx.ring(x, z, r * 1.8);
      this.fx.flash(x, 0.3, z, Math.min(3, r));
      if (opts.crater !== false && !W.isWaterAt(x, z)) this.fx.crater(x, z, r * 0.55);
      if (W.isWaterAt(x, z)) { this.fx.splash(x, z, r, 30); this.au.splashSnd(x, z, 1.5); }
      this.fx.debrisBurst(x, 0.05, z, Math.round(4 + r * 5), ['#7a5a3c', '#6b5040', '#8f8a80'], 1.5 + r, 0.07);
    }
    if (opts.sound !== false) this.au.boom(x, z, r * 0.7);
    G.shakeCam(0.06 * r + 0.04);
    G.threat(x, z, r * 2.5, 4);
  }
  grenade(x0, z0, x1, z1) {
    this.projectile(x0, 0.15, z0, x1 + rand(-0.4, 0.4), 0.1, z1 + rand(-0.4, 0.4), 1.0, 1.5, '#3c4a2a', 0.04, () => this.blast(x1, z1, 0.6, 60, { fire: 0.2 }));
  }
  molotov(x0, z0, o) {
    this.projectile(x0, 0.15, z0, o.x, 0.25, o.z, 0.7, 1.0, '#ff9a30', 0.035, () => {
      this.W.ignite(o, 0.8);
      this.fx.fireball(o.x, 0.2, o.z, 0.3);
    }, true);
  }
  // simple arcing projectile
  projectile(x0, y0, z0, x1, y1, z1, time, arc, col, size, onHit, glow = false, trail = false) {
    const m = this.mesh(new THREE.Mesh(new THREE.IcosahedronGeometry(size, 0), glow ? glowMat(col) : std(col)));
    let t = 0;
    const self = this;
    return this.add({
      update(dt) {
        t += dt;
        const k = Math.min(1, t / time);
        m.position.set(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k + Math.sin(k * Math.PI) * arc, z0 + (z1 - z0) * k);
        if (trail) self.fx.smoke(m.position.x, m.position.y, m.position.z, 0.3);
        if (glow && Math.random() < 0.5) self.fx.fire(m.position.x, m.position.y, m.position.z, 0.3);
        if (k >= 1) { onHit(); return false; }
        return true;
      },
      dispose() { self.drop(m); },
    });
  }

  // ---------- meteors ----------
  meteor(x, z, r, power, delay = 0) {
    const self = this, G = this.G;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22 * r + 0.1, 0), std(0x3a2a20, 0xff5a10, 0.8));
    const dir = new THREE.Vector3(rand(2, 5), 12, rand(-5, -2));
    let t = -delay, played = false;
    const T = 1.2;
    return this.add({
      update(dt) {
        t += dt;
        if (t < 0) return true;
        if (!rock.parent) self.mesh(rock);
        if (!played) { self.au.whistle(x, z, T); played = true; }
        const k = Math.min(1, t / T);
        rock.position.set(x + dir.x * (1 - k), dir.y * (1 - k), z + dir.z * (1 - k));
        rock.rotation.x += dt * 5;
        rock.rotation.y += dt * 3;
        for (let n = 0; n < 3; n++) self.fx.glow.spawn(rock.position.x + rand(-0.1, 0.1), rock.position.y, rock.position.z + rand(-0.1, 0.1), rand(-0.2, 0.2), rand(0, 0.3), rand(-0.2, 0.2), rand(0.3, 0.6), 0.35 * r, 0.05, '#ffe08a', '#ff3a10', 0.9, 0, 1);
        if (Math.random() < 0.7) self.fx.smoke(rock.position.x, rock.position.y, rock.position.z, 0.5 * r);
        if (k >= 1) {
          self.blast(x, z, r, power, { fire: 0.7 });
          G.flashScreen(0.25 * r);
          return false;
        }
        return true;
      },
      dispose() { self.drop(rock); },
    });
  }
  t_meteor(x, z) { this.meteor(x, z, 1.7, 280); }
  t_shower(x, z) {
    for (let i = 0; i < 16; i++) {
      const a = rand(0, Math.PI * 2), d = rand(0, 6);
      this.meteor(clamp(x + Math.cos(a) * d, -N / 2 + 1, N / 2 - 1), clamp(z + Math.sin(a) * d, -N / 2 + 1, N / 2 - 1), rand(0.6, 1.0), 120, i * rand(0.2, 0.45));
    }
  }

  // ---------- missile ----------
  t_missile(x, z) {
    const self = this;
    const sx = x > 0 ? -N / 2 - 2 : N / 2 + 2, sz = z > 0 ? -N / 2 - 2 : N / 2 + 2;
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.5, 8), std(0xdddddd));
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.14, 8), std(0xd62d20));
    tip.position.y = 0.32;
    g.add(body, tip);
    this.mesh(g);
    let t = 0;
    const T = 2.0;
    this.au.whistle(x, z, T);
    const prev = new THREE.Vector3(sx, 0.5, sz);
    this.add({
      update(dt) {
        t += dt;
        const k = Math.min(1, t / T);
        const p = new THREE.Vector3(sx + (x - sx) * k, 0.5 + Math.sin(k * Math.PI) * 5 * (1 - k * 0.3), sz + (z - sz) * k);
        g.position.copy(p);
        const d = p.clone().sub(prev);
        if (d.lengthSq() > 1e-8) g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
        prev.copy(p);
        self.fx.smoke(p.x, p.y, p.z, 0.3);
        self.fx.fire(p.x, p.y, p.z, 0.4);
        if (k >= 1) { self.blast(x, z, 1.5, 220, { fire: 0.8 }); self.G.flashScreen(0.2); return false; }
        return true;
      },
      dispose() { self.drop(g); },
    });
  }

  // ---------- airstrike ----------
  t_airstrike(x, z) {
    const self = this;
    const ang = rand(0, Math.PI * 2);
    const dx = Math.cos(ang), dz = Math.sin(ang);
    const plane = new THREE.Group();
    const mat = std(0x6b7a87);
    const f = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 1.3), mat);
    const w = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.04, 0.36), mat);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.04, 0.2), mat);
    tail.position.z = -0.55;
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.3, 0.22), mat);
    fin.position.set(0, 0.15, -0.55);
    plane.add(f, w, tail, fin);
    plane.rotation.y = Math.atan2(dx, dz);
    this.mesh(plane);
    const L = N + 8;
    let s = -L / 2;
    const bombs = [];
    for (let k = -5; k <= 5; k++) bombs.push(k * 0.75);
    let bi = 0;
    const jet = this.au.loop('jet' + Math.random(), 'wind');
    this.add({
      update(dt) {
        s += dt * 7;
        const px = x + dx * s, pz = z + dz * s;
        plane.position.set(px, 4.5, pz);
        if (jet) jet.set(Math.max(0, 0.35 - Math.abs(s) * 0.02));
        while (bi < bombs.length && s >= bombs[bi] - 1.2) {
          const bx = x + dx * (bombs[bi] + 0.3), bz = z + dz * (bombs[bi] + 0.3);
          self.projectile(px, 4.3, pz, bx, 0, bz, 1.0, -0.2, '#2b2b2b', 0.07, () => self.blast(bx, bz, 1.0, 130, { fire: 0.6 }));
          bi++;
        }
        if (s > L / 2) { jet && jet.stop(); return false; }
        return true;
      },
      dispose() { self.drop(plane); jet && jet.stop(); },
    });
  }

  // ---------- tank ----------
  t_tank(x, z) {
    const self = this, W = this.W, G = this.G;
    let i = toTile(x), j = toTile(z);
    if (!W.isWalkable(i, j)) {
      const s = this.A._freeSpot(x, z, 3);
      if (!s) return;
      x = s[0]; z = s[1];
    }
    const g = new THREE.Group();
    const olive = std(0x5b6b3a), dark = std(0x2f3424);
    const hull = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.6), olive);
    hull.position.y = 0.12;
    const t1 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 0.64), dark);
    t1.position.set(0.22, 0.07, 0);
    const t2 = t1.clone();
    t2.position.x = -0.22;
    const tur = new THREE.Group();
    tur.position.y = 0.22;
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.3), olive);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.45, 6).rotateX(Math.PI / 2), dark);
    barrel.position.set(0, 0.02, 0.32);
    tur.add(top, barrel);
    g.add(hull, t1, t2, tur);
    for (const c of [hull, t1, t2, top, barrel]) c.castShadow = true;
    g.position.set(x, 0, z);
    g.scale.setScalar(0.01);
    this.mesh(g);
    this.fx.dust(x, z, 0.6, 10);
    let target = null, cool = 1.5, t = 0, yaw = rand(0, 6);
    const eng = this.au.loop('tank' + Math.random(), 'engine');
    const ev = this.add({
      update(dt) {
        t += dt;
        g.scale.setScalar(Math.min(1, t * 3));
        if (eng) eng.set(0.06);
        G.threat(g.position.x, g.position.z, 1.4, 0.5);
        if (!target || target.state !== 'ok') {
          let best = null, bd = 1e9;
          for (const o of W.objs) if (o && o.kind === 'building' && o.state === 'ok') { const d = dist2(g.position.x, g.position.z, o.x, o.z) * rand(0.7, 1.3); if (d < bd) { bd = d; best = o; } }
          target = best;
        }
        if (!target) return t < 60;
        const dx = target.x - g.position.x, dz = target.z - g.position.z, d = Math.hypot(dx, dz);
        const want = Math.atan2(dx, dz);
        tur.rotation.y += (((want - yaw - tur.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * Math.min(1, dt * 3);
        if (d > 3) {
          let dy = ((want - yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
          yaw += dy * Math.min(1, dt * 2);
          const nx = g.position.x + Math.sin(yaw) * 0.6 * dt, nz = g.position.z + Math.cos(yaw) * 0.6 * dt;
          const o = W.objAt(nx, nz);
          if (W.isWalkable(toTile(nx), toTile(nz))) { g.position.x = nx; g.position.z = nz; }
          else if (o && o.kind === 'building') W.damage(o, 40 * dt);
          else target = null;
          if (Math.random() < dt * 4) self.fx.dust(g.position.x, g.position.z, 0.2, 1);
          // crush cars and trees
          for (const v of self.A.vehicles) if (!v.wreck && v.state !== 'fly' && dist2(v.x, v.z, g.position.x, g.position.z) < 0.09) { self.A.wreck(v); v.tumble = [0, 0]; }
          for (const o2 of W.objsNear(g.position.x, g.position.z, 0.3)) if (o2.kind === 'tree' || o2.kind === 'prop') W.damage(o2, 100);
        }
        g.rotation.y = yaw;
        cool -= dt;
        if (cool <= 0 && d < 4.5) {
          cool = rand(1.8, 2.6);
          const bx = g.position.x + Math.sin(yaw + tur.rotation.y) * 0.5, bz = g.position.z + Math.cos(yaw + tur.rotation.y) * 0.5;
          self.fx.fireball(bx, 0.24, bz, 0.25);
          self.au.boom(bx, bz, 0.4);
          const tx = target.x + rand(-0.2, 0.2), tz = target.z + rand(-0.2, 0.2), ty = rand(0.1, Math.min(1, target.height * 0.6));
          self.projectile(bx, 0.24, bz, tx, ty, tz, d / 12, 0.1, '#ffe08a', 0.04, () => self.blast(tx, tz, 0.8, 90, { fire: 0.5, y: ty, crater: false }), true);
        }
        return true;
      },
      dispose() { self.drop(g); eng && eng.stop(); },
    });
    this.au.boom(x, z, 0.3);
  }

  // ---------- people ----------
  t_soldiers(x, z) {
    for (let k = 0; k < 6; k++) {
      const p = this.A.spawnPerson(x, z, 'soldier', { r: 1 });
      if (p) this.fx.puff(p.x, 0.1, p.z, '#cfd8b0');
    }
    this.au.boom(x, z, 0.2);
  }
  t_bandits(x, z) {
    for (let k = 0; k < 5; k++) {
      const p = this.A.spawnPerson(x, z, 'bandit', { r: 1 });
      if (p) this.fx.puff(p.x, 0.1, p.z, '#555555');
    }
    this.au.carAlarm(x, z);
  }
  t_zombies(x, z) {
    const civs = this.A.people.filter((p) => p.role === 'civ' && p.state !== 'inside' && p.state !== 'down').sort((a, b) => dist2(a.x, a.z, x, z) - dist2(b.x, b.z, x, z));
    let n = 0;
    for (const p of civs.slice(0, 3)) { this.A.setRole(p, 'zombie'); this.fx.puff(p.x, 0.1, p.z, '#8fd16a'); n++; }
    for (; n < 3; n++) {
      const p = this.A.spawnPerson(x, z, 'zombie', { r: 1 });
      if (p) this.fx.puff(p.x, 0.1, p.z, '#8fd16a');
    }
    this.au.groan(x, z);
  }

  // ---------- fire & lightning ----------
  t_fire(x, z) {
    const W = this.W;
    let any = false;
    for (const o of W.objsNear(x, z, 1)) {
      if (Math.hypot(o.x - x, o.z - z) < 1.1) { W.ignite(o, 1); any = true; }
    }
    this.fx.fireball(x, 0, z, 0.35);
    this.au.boom(x, z, 0.2);
    if (!any) for (let k = 0; k < 20; k++) this.fx.fire(x + rand(-0.3, 0.3), 0.05, z + rand(-0.3, 0.3), 1);
  }
  strike(x, z) {
    const W = this.W;
    const o = W.objAt(x, z);
    const h = o && o.state === 'ok' ? o.height : 0;
    this.fx.bolt(x + rand(-1, 1), 9, z + rand(-1, 1), x, h, z);
    this.fx.flash(x, h, z, 3, 0xbfd8ff);
    this.G.flashScreen(0.35, '#e8f0ff');
    this.au.thunder(x, z);
    if (o) { W.damage(o, 45); W.ignite(o, 0.9); }
    this.fx.sparks(x, h + 0.05, z, 25, '#dfe9ff');
    this.A.impulse(x, z, 0.8, 3, 1);
    this.G.threat(x, z, 2, 3);
  }
  t_lightning(x, z) { this.strike(x, z); }
  t_storm(x, z) {
    const self = this, G = this.G;
    let t = 0, next = 0.8;
    G.raining = true;
    const rain = this.au.loop('rain', 'rain');
    this.add({
      update(dt) {
        t += dt;
        const k = Math.min(1, t / 1.5) * Math.min(1, (16 - t) / 1.5);
        G.darken = Math.max(G.darken, 0.55 * k);
        if (rain) rain.set(0.25 * k);
        const n = Math.floor(80 * dt * 60 * k * (G.lowEnd ? 0.4 : 1) / 6);
        for (let i = 0; i < n; i++) self.fx.soft.spawn(rand(-N / 2, N / 2), 6, rand(-N / 2, N / 2), 0.4, -9, 0.2, 0.75, 0.055, 0.05, '#d6e6f7', '#bcd2ea', 0.75, 0, 0);
        next -= dt;
        if (next <= 0 && t < 15) {
          next = rand(0.5, 1.4);
          const tall = self.W.objs.filter((o) => o && o.state === 'ok' && o.height > 0.8);
          const o = tall.length && Math.random() < 0.7 ? pick(tall) : null;
          self.strike(o ? o.x : rand(-N / 2, N / 2), o ? o.z : rand(-N / 2, N / 2));
        }
        if (t > 16) { G.raining = false; rain && rain.stop(); return false; }
        return true;
      },
      dispose() { G.raining = false; rain && rain.stop(); },
    });
  }

  // ---------- tornado ----------
  t_tornado(x, z) {
    const self = this, G = this.G, W = this.W, A = this.A;
    const pts = [];
    for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push(new THREE.Vector2(0.12 + t * t * 1.4, t * 4.5)); }
    const funnel = new THREE.Mesh(new THREE.LatheGeometry(pts, 20, 0, Math.PI * 2), new THREE.MeshStandardMaterial({ color: 0x8d8a86, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false, flatShading: true }));
    const inner = funnel.clone();
    inner.material = funnel.material.clone();
    inner.material.opacity = 0.35;
    inner.scale.set(0.7, 1.02, 0.7);
    const g = new THREE.Group();
    g.add(funnel, inner);
    g.position.set(x, 0, z);
    this.mesh(g);
    let t = 0, vx = rand(-1, 1), vz = rand(-1, 1);
    const held = [];
    const wind = this.au.loop('tornado' + Math.random(), 'wind');
    this.add({
      update(dt) {
        t += dt;
        const grow = Math.min(1, t / 1.5) * Math.min(1, (20 - t) / 1.5);
        g.scale.set(grow, Math.max(0.05, grow), grow);
        funnel.rotation.y += dt * 6;
        inner.rotation.y -= dt * 9;
        g.rotation.z = Math.sin(t * 1.3) * 0.08;
        if (wind) wind.set(0.5 * grow);
        // wander toward the city
        if (Math.random() < dt * 0.8) {
          const b = pick(W.buildings());
          if (b) { const d = Math.hypot(b.x - g.position.x, b.z - g.position.z) || 1; vx = (b.x - g.position.x) / d; vz = (b.z - g.position.z) / d; }
          else { vx = rand(-1, 1); vz = rand(-1, 1); }
        }
        g.position.x = clamp(g.position.x + vx * dt * 1.1, -N / 2 + 1, N / 2 - 1);
        g.position.z = clamp(g.position.z + vz * dt * 1.1, -N / 2 + 1, N / 2 - 1);
        const cx = g.position.x, cz = g.position.z;
        G.threat(cx, cz, 3, 0.5);
        G.shakeCam(0.01 * grow);
        for (let i = 0; i < 4 * grow; i++) {
          const a = rand(0, Math.PI * 2), r = rand(0.2, 1.2);
          self.fx.soft.spawn(cx + Math.cos(a) * r, rand(0, 0.5), cz + Math.sin(a) * r, -Math.sin(a) * 3, rand(1, 2.5), Math.cos(a) * 3, rand(0.8, 1.6), 0.15, 0.5, '#a59d92', '#cfc8bd', 0.5, 0, 0.5);
        }
        if (grow > 0.5) {
          for (const o of W.objsNear(cx, cz, 1)) {
            const d = Math.hypot(o.x - cx, o.z - cz);
            if (d > 1) continue;
            if (o.kind === 'building') { W.damage(o, (110 + o.maxHp * 0.5) * dt * (1.3 - d)); if (Math.random() < dt * 4) self.fx.debrisBurst(o.x, o.height * 0.7, o.z, 1, o.colors, 3, 0.08); }
            else if (o.kind === 'tree' || o.kind === 'prop') W.damage(o, 200, { fling: [rand(-3, 3), 6, rand(-3, 3)] });
          }
          const grabR = 1.25;
          for (const list of [A.people, A.animals, A.vehicles]) for (const a of list) {
            if (held.length > 40) break;
            if (a.state === 'grabbed' || a.state === 'inside' || a.state === 'gone') continue;
            if (dist2(a.x, a.z, cx, cz) < grabR * grabR && A.grab(a, g)) { held.push({ a, ang: Math.atan2(a.z - cz, a.x - cx), r: Math.hypot(a.x - cx, a.z - cz), h: a.y || 0, t: 0, dur: rand(1.5, 3.5) }); if (list === A.people) self.au.scream(a.x, a.z); }
          }
          for (const d of self.fx.debris) if (!d.lift && dist2(d.x, d.z, cx, cz) < 1.2) { d.rest = false; d.vy = 5; d.vx = rand(-3, 3); d.vz = rand(-3, 3); d.lift = true; }
        }
        for (let k = held.length - 1; k >= 0; k--) {
          const h = held[k];
          h.t += dt;
          h.ang += dt * 5;
          h.h += dt * 1.6;
          h.r = 0.3 + h.h * 0.25;
          h.a.x = cx + Math.cos(h.ang) * h.r;
          h.a.z = cz + Math.sin(h.ang) * h.r;
          h.a.y = h.h;
          h.a.tumble = [h.t * 4, h.t * 3];
          if (h.t > h.dur || grow < 0.4) {
            A.release(h.a, -Math.sin(h.ang) * 4 + rand(-1, 1), 2, Math.cos(h.ang) * 4 + rand(-1, 1));
            held.splice(k, 1);
          }
        }
        if (t > 20) { for (const h of held) A.release(h.a, 0, 0, 0); wind && wind.stop(); return false; }
        return true;
      },
      dispose() { self.drop(g); for (const h of held) A.release(h.a, 0, 0, 0); wind && wind.stop(); },
    });
  }

  // ---------- earthquake ----------
  t_quake(x, z) {
    const self = this, G = this.G, W = this.W, A = this.A;
    let t = 0, tick = 0;
    const rum = this.au.loop('quake', 'rumble');
    this.au.boom(x, z, 1.2);
    this.add({
      update(dt) {
        t += dt;
        const k = Math.min(1, t / 0.8) * Math.min(1, (7 - t) / 1);
        G.shakeCam(0.12 * k);
        W.group.position.set(rand(-1, 1) * 0.04 * k, rand(-1, 1) * 0.02 * k, rand(-1, 1) * 0.04 * k);
        if (rum) rum.set(0.9 * k);
        G.threat(0, 0, N, 0.5);
        tick -= dt;
        if (tick <= 0) {
          tick = 0.15;
          for (let n = 0; n < 16; n++) {
            const o = W.objs[randi(0, N * N - 1)];
            if (o && o.state === 'ok') {
              W.damage(o, rand(12, 40) * (o.kind === 'building' ? 0.6 + o.height * 0.5 : 3), { fling: [rand(-0.5, 0.5), 0.6, rand(-0.5, 0.5)] });
              if (o.factory && Math.random() < 0.2) self.blast(o.x, o.z, 0.8, 80, { fire: 1 });
            }
          }
          const cx = rand(-N / 2, N / 2), cz = rand(-N / 2, N / 2);
          const crack = new THREE.Mesh(self.fx.craterGeo, self.fx.craterMat);
          crack.position.set(cx, 0.013, cz);
          crack.scale.set(rand(0.05, 0.09), 1, rand(0.8, 1.8));
          crack.rotation.y = rand(0, Math.PI);
          G.scene.add(crack);
          self.fx.craters.push(crack);
          self.fx.dust(cx, cz, 0.5, 3);
          for (const p of A.people) if (p.state === 'walk' && Math.random() < 0.04) { p.state = 'down'; p.t = 0; p.tumble = [-Math.PI / 2, 0]; p.getup = rand(1, 2.5); }
        }
        if (t > 7) { W.group.position.set(0, 0, 0); rum && rum.stop(); return false; }
        return true;
      },
      dispose() { W.group.position.set(0, 0, 0); rum && rum.stop(); },
    });
  }

  // ---------- tsunami ----------
  t_tsunami(x, z) {
    const self = this, G = this.G, W = this.W, A = this.A;
    // come from the edge nearest to the click
    const opts = [[1, 0, -N / 2 - 1], [-1, 0, N / 2 + 1], [0, 1, -N / 2 - 1], [0, -1, N / 2 + 1]];
    const de = [x + N / 2, N / 2 - x, z + N / 2, N / 2 - z];
    const e = opts[de.indexOf(Math.min(...de))];
    const [dx, dz] = e;
    const wave = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(N + 2, 1.6, 1.2), new THREE.MeshStandardMaterial({ color: 0x2b8fd0, transparent: true, opacity: 0.82, roughness: 0.2 }));
    body.position.y = 0.6;
    const crest = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, N + 2, 12, 1).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.9 }));
    crest.position.set(0, 1.4, 0.35);
    wave.add(body, crest);
    wave.rotation.y = Math.atan2(dx, dz) - Math.PI / 2 + Math.PI / 2;
    if (dx) wave.rotation.y = Math.PI / 2 * dx;
    else wave.rotation.y = dz > 0 ? 0 : Math.PI;
    this.mesh(wave);
    let s = e[2] * (dx || dz);
    s = -N / 2 - 1.5;
    const sound = this.au.loop('wave' + Math.random(), 'water');
    let t = 0;
    this.add({
      update(dt) {
        t += dt;
        s += dt * 3.2;
        const h = Math.min(1, t / 0.8) * (s > N / 2 - 2 ? Math.max(0, 1 - (s - N / 2 + 2) / 3) : 1);
        const px = dx ? s * dx : 0, pz = dz ? s * dz : 0;
        wave.position.set(px, -0.4, pz);
        wave.scale.set(1, Math.max(0.01, h), 1);
        if (sound) sound.set(0.6 * h);
        G.shakeCam(0.02 * h);
        // spray along the front
        for (let i = 0; i < 10 * h; i++) {
          const u = rand(-N / 2, N / 2);
          const fx = dx ? px + dx * 0.6 : u, fz = dz ? pz + dz * 0.6 : u;
          self.fx.soft.spawn(fx, 1.0 * h, fz, dx * 2 + rand(-0.5, 0.5), rand(0.5, 2), dz * 2 + rand(-0.5, 0.5), rand(0.6, 1.2), 0.12, 0.3, '#ffffff', '#bfe8ff', 0.8, -4, 0.5);
        }
        // everything in the band is hit
        const line = s;
        for (const o of W.objs) {
          if (!o || o.state !== 'ok') continue;
          const along = dx ? o.x * dx : o.z * dz;
          if (Math.abs(along - line) < 0.7) {
            if (o.kind === 'building') W.damage(o, (o.height < 0.9 ? 120 : 60) * dt * 3);
            else W.damage(o, 200, { fling: [dx * 4, 1.5, dz * 4] });
            if (o.burning) o.burning = 0;
          }
        }
        for (const list of [A.people, A.animals, A.vehicles]) for (const a of list) {
          if (a.state === 'gone' || a.state === 'inside' || a.state === 'grabbed') continue;
          const along = dx ? a.x * dx : a.z * dz;
          if (Math.abs(along - line) < 0.8) A.fling(a, dx * rand(3, 5), rand(1.5, 3), dz * rand(3, 5));
          else if (line - along < -0 && line - along > -5) a.panic = 1;
        }
        for (const d of self.fx.debris) { const along = dx ? d.x * dx : d.z * dz; if (Math.abs(along - line) < 0.8) { d.rest = false; d.vx = dx * 4; d.vz = dz * 4; d.vy = 1.5; } }
        G.threat(px - dx * -3, pz - dz * -3, 5, 0.5);
        if (s > N / 2 + 2) { sound && sound.stop(); return false; }
        return true;
      },
      dispose() { self.drop(wave); sound && sound.stop(); },
    });
  }

  // ---------- volcano ----------
  t_volcano(x, z) {
    const self = this, G = this.G, W = this.W;
    const i = toTile(x), j = toTile(z);
    x = tileCenter(i); z = tileCenter(j);
    for (const o of W.objsNear(x, z, 1.2)) W.damage(o, o.kind === 'building' ? 999 : 200, { fling: [rand(-2, 2), 4, rand(-2, 2)] });
    const g = new THREE.Group();
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 1.5, 1.6, 12, 3), std(0x4a3a32));
    cone.position.y = 0.8;
    cone.castShadow = cone.receiveShadow = true;
    const lava = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.05, 12), glowMat(0xff5a10));
    lava.position.y = 1.6;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.6, 0.5, 12, 1, true), std(0x3a2c26, 0xff4400, 0.25));
    rim.position.y = 1.35;
    g.add(cone, lava, rim);
    g.position.set(x, -1.8, z);
    this.mesh(g);
    let t = 0, next = 1.6;
    const rum = this.au.loop('volcano' + Math.random(), 'rumble');
    this.add({
      update(dt) {
        t += dt;
        g.position.y = Math.min(0, -1.8 + t * 1.0);
        if (t < 2) { G.shakeCam(0.05); self.fx.dust(x + rand(-1, 1), z + rand(-1, 1), 0.6, 2); }
        const erupt = t > 2 && t < 16;
        if (rum) rum.set(erupt ? 0.6 : t < 2 ? 0.4 : 0.1);
        lava.material.color.setHSL(0.05, 1, 0.45 + Math.sin(t * 8) * 0.08);
        if (erupt) {
          G.threat(x, z, 4, 0.5);
          for (let n = 0; n < 4; n++) self.fx.glow.spawn(x + rand(-0.2, 0.2), 1.6, z + rand(-0.2, 0.2), rand(-0.8, 0.8), rand(2, 4.5), rand(-0.8, 0.8), rand(0.6, 1.3), 0.16, 0.05, '#ffe08a', '#ff2a00', 1, -5, 0.2);
          if (Math.random() < dt * 10) self.fx.soft.spawn(x + rand(-0.2, 0.2), 1.8, z + rand(-0.2, 0.2), rand(-0.1, 0.1), rand(1, 1.6), rand(-0.1, 0.1), rand(4, 7), 0.6, 2.4, '#3a3330', '#77706a', 0.7, 0, 0.15);
          next -= dt;
          if (next <= 0) {
            next = rand(0.15, 0.45);
            const a = rand(0, Math.PI * 2), d = rand(1.5, 6.5);
            const tx = clamp(x + Math.cos(a) * d, -N / 2 + 0.5, N / 2 - 0.5), tz = clamp(z + Math.sin(a) * d, -N / 2 + 0.5, N / 2 - 0.5);
            self.projectile(x, 1.6, z, tx, 0, tz, 1.2 + d * 0.1, 2 + d * 0.3, '#ff7a20', 0.09, () => self.blast(tx, tz, 0.6, 70, { fire: 0.95, sound: Math.random() < 0.5 }), true);
            if (Math.random() < 0.15) { self.au.boom(x, z, 0.6); G.shakeCam(0.08); }
          }
        }
        if (t > 16 && Math.random() < dt * 2) self.fx.smoke(x, 1.7, z, 0.6);
        if (t > 20) { rum && rum.stop(); this.done = true; }
        return t < 60;
      },
      dispose() { rum && rum.stop(); self.drop(g); },
    });
  }

  // ---------- UFO ----------
  t_ufo(x, z) {
    const self = this, G = this.G, W = this.W, A = this.A;
    const g = new THREE.Group();
    const disc = new THREE.Mesh(new THREE.SphereGeometry(0.8, 20, 8), new THREE.MeshStandardMaterial({ color: 0xb8c2cc, metalness: 0.6, roughness: 0.3 }));
    disc.scale.y = 0.22;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x7fffd4, emissive: 0x2affc0, emissiveIntensity: 0.6, transparent: true, opacity: 0.85 }));
    dome.position.y = 0.1;
    g.add(disc, dome);
    const lights = [];
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), glowMat(0xffee55));
      l.position.set(Math.cos(a) * 0.72, -0.02, Math.sin(a) * 0.72);
      g.add(l);
      lights.push(l);
    }
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.9, 3, 18, 1, true), new THREE.MeshBasicMaterial({ color: 0x8dffc8, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    beam.position.y = -1.5;
    g.add(beam);
    g.position.set(x, 10, z);
    this.mesh(g);
    const hum = this.au.loop('ufo' + Math.random(), 'ufo');
    let t = 0, laser = 2.5, tx = x, tz = z;
    const held = [];
    this.add({
      update(dt) {
        t += dt;
        const leaving = t > 22;
        const hy = leaving ? 3 + (t - 22) * (t - 22) * 4 : Math.max(3, 10 - t * 5);
        if (Math.random() < dt * 0.4) { tx = clamp(g.position.x + rand(-4, 4), -N / 2 + 1, N / 2 - 1); tz = clamp(g.position.z + rand(-4, 4), -N / 2 + 1, N / 2 - 1); }
        g.position.x += (tx - g.position.x) * dt * 0.5;
        g.position.z += (tz - g.position.z) * dt * 0.5;
        g.position.y = hy + Math.sin(t * 2) * 0.1;
        g.rotation.y += dt * 1.5;
        lights.forEach((l, k) => l.material.color.setHSL(((t * 0.5 + k / 10) % 1), 1, 0.6));
        if (hum) hum.set(leaving ? 0.05 : 0.15);
        const on = !leaving && t > 1.6;
        beam.visible = on;
        beam.material.opacity = 0.18 + Math.sin(t * 10) * 0.05;
        const cx = g.position.x, cz = g.position.z;
        if (on) {
          G.threat(cx, cz, 2.5, 0.5);
          for (const list of [A.people, A.animals, A.vehicles]) for (const a of list) {
            if (held.length > 25) break;
            if (a.state === 'grabbed' || a.state === 'inside' || a.state === 'gone') continue;
            if (dist2(a.x, a.z, cx, cz) < 0.8 && A.grab(a, g)) { held.push({ a, t: 0 }); if (list === A.people) self.au.scream(a.x, a.z, true); }
          }
          laser -= dt;
          if (laser <= 0) {
            laser = rand(1.5, 3);
            const bs = [...W.objsNear(cx, cz, 4)].filter((o) => o.kind === 'building' && o.state === 'ok');
            const b = pick(bs.length ? bs : [null]);
            if (b) {
              self.fx.beam(cx, g.position.y - 0.1, cz, b.x, b.height * 0.5, b.z, 0x55ff99, 0.35, 0.05);
              self.au.laser(b.x, b.z);
              self.blast(b.x, b.z, 0.7, 110, { fire: 0.7, y: b.height * 0.5, crater: false });
            }
          }
        }
        for (let k = held.length - 1; k >= 0; k--) {
          const h = held[k];
          h.t += dt;
          h.a.x += (cx - h.a.x) * dt * 2;
          h.a.z += (cz - h.a.z) * dt * 2;
          h.a.y += dt * 1.1;
          h.a.tumble = [Math.sin(h.t * 3) * 0.5, h.t * 2];
          if (Math.random() < 0.3) self.fx.glow.spawn(h.a.x, h.a.y, h.a.z, 0, 0.2, 0, 0.5, 0.06, 0.01, '#aaffdd', '#33ff99', 0.8, 0, 0);
          if (h.a.y > g.position.y - 0.2 || !on) {
            if (on) { self.fx.sparks(h.a.x, h.a.y, h.a.z, 5, '#aaffdd'); A.remove(h.a); self.G.stats.abducted++; }
            else A.release(h.a, 0, 0, 0);
            held.splice(k, 1);
          }
        }
        if (t > 26) { hum && hum.stop(); return false; }
        return true;
      },
      dispose() { self.drop(g); hum && hum.stop(); for (const h of held) A.release(h.a, 0, 0, 0); },
    });
  }

  // ---------- giant robot ----------
  t_mech(x, z) {
    const self = this, G = this.G, W = this.W;
    const g = new THREE.Group();
    const body = std(0xc9ccd1), dark = std(0x3a3f46), acc = std(0xff8a00);
    const part = (geo, mat, px, py, pz, parent = g) => { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); m.castShadow = true; parent.add(m); return m; };
    const hips = new THREE.Group(); hips.position.y = 1.3; g.add(hips);
    const legs = [];
    for (const s of [-1, 1]) {
      const leg = new THREE.Group(); leg.position.set(s * 0.32, 0, 0); hips.add(leg);
      part(new THREE.BoxGeometry(0.28, 0.7, 0.3), body, 0, -0.35, 0, leg);
      part(new THREE.BoxGeometry(0.24, 0.6, 0.26), dark, 0, -0.95, 0, leg);
      part(new THREE.BoxGeometry(0.36, 0.12, 0.5), acc, 0, -1.25, 0.06, leg);
      legs.push(leg);
    }
    const torso = new THREE.Group(); torso.position.y = 1.3; g.add(torso);
    part(new THREE.BoxGeometry(0.9, 0.8, 0.55), body, 0, 0.5, 0, torso);
    part(new THREE.BoxGeometry(0.6, 0.3, 0.1), acc, 0, 0.55, 0.3, torso);
    const head = part(new THREE.BoxGeometry(0.4, 0.3, 0.38), dark, 0, 1.06, 0, torso);
    const visor = part(new THREE.BoxGeometry(0.34, 0.08, 0.02), glowMat(0xff2244), 0, 1.08, 0.2, torso);
    const arms = [];
    for (const s of [-1, 1]) {
      const arm = new THREE.Group(); arm.position.set(s * 0.6, 0.8, 0); torso.add(arm);
      part(new THREE.BoxGeometry(0.24, 0.24, 0.24), acc, 0, 0, 0, arm);
      part(new THREE.BoxGeometry(0.2, 0.75, 0.22), body, 0, -0.45, 0, arm);
      part(new THREE.BoxGeometry(0.26, 0.22, 0.26), dark, 0, -0.9, 0, arm);
      arms.push(arm);
    }
    // enter from the nearest edge
    const ex = Math.abs(x) > Math.abs(z) ? Math.sign(x) * (N / 2 + 1.5) : x;
    const ez = Math.abs(x) > Math.abs(z) ? z : Math.sign(z || 1) * (N / 2 + 1.5);
    g.position.set(ex, 0, ez);
    const SC = 1.7;
    g.scale.setScalar(SC);
    this.mesh(g);
    let t = 0, phase = 0, yaw = Math.atan2(x - ex, z - ez), tx = x, tz = z, laser = 3, lastStep = 0;
    this.au.stomp(ex, ez);
    this.add({
      update(dt) {
        t += dt;
        const leaving = t > 32;
        if (leaving) { tx = g.position.x + Math.sin(yaw) * 10; tz = g.position.z + Math.cos(yaw) * 10; }
        else if (dist2(g.position.x, g.position.z, tx, tz) < 0.3) {
          const b = pick(W.buildings());
          if (b) { tx = b.x; tz = b.z; } else { tx = rand(-N / 2, N / 2); tz = rand(-N / 2, N / 2); }
        }
        const want = Math.atan2(tx - g.position.x, tz - g.position.z);
        let dy = ((want - yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        yaw += dy * Math.min(1, dt * 1.5);
        g.rotation.y = yaw;
        phase += dt * 3.2;
        g.position.x += Math.sin(yaw) * dt * 1.0;
        g.position.z += Math.cos(yaw) * dt * 1.0;
        legs[0].rotation.x = Math.sin(phase) * 0.45;
        legs[1].rotation.x = -Math.sin(phase) * 0.45;
        arms[0].rotation.x = -Math.sin(phase) * 0.5;
        arms[1].rotation.x = Math.sin(phase) * 0.5;
        g.position.y = Math.abs(Math.cos(phase)) * 0.12;
        head.rotation.y = Math.sin(t * 0.7) * 0.4;
        visor.rotation.y = head.rotation.y;
        const step = Math.floor(phase / Math.PI);
        if (step !== lastStep) {
          lastStep = step;
          const s = step % 2 ? 1 : -1;
          const fx = g.position.x + (Math.cos(yaw) * 0.32 * s + Math.sin(yaw) * 0.2) * SC, fz = g.position.z + (-Math.sin(yaw) * 0.32 * s + Math.cos(yaw) * 0.2) * SC;
          if (Math.abs(fx) < N / 2 && Math.abs(fz) < N / 2) {
            self.au.stomp(fx, fz);
            G.shakeCam(0.08);
            self.fx.dust(fx, fz, 0.6, 6);
            self.fx.crater(fx, fz, 0.25);
            for (const o of W.objsNear(fx, fz, 0.9)) if (Math.hypot(o.x - fx, o.z - fz) < 0.95) W.damage(o, 200, { fling: [rand(-2, 2), 3, rand(-2, 2)] });
            self.A.impulse(fx, fz, 1.0, 3, 1);
          }
        }
        // body checks: smash what's right in front
        const bx = g.position.x + Math.sin(yaw) * 0.8, bz = g.position.z + Math.cos(yaw) * 0.8;
        const o = W.objAt(bx, bz);
        if (o && o.kind === 'building' && o.state === 'ok' && o.height > 0.4) { W.damage(o, 120 * dt); if (Math.random() < dt * 6) self.fx.debrisBurst(o.x, Math.min(2, o.height) * 0.7, o.z, 2, o.colors, 2, 0.09); }
        G.threat(g.position.x, g.position.z, 3.5, 0.5);
        laser -= dt;
        if (laser <= 0 && !leaving) {
          laser = rand(2.5, 4.5);
          const bs = [...W.objsNear(g.position.x, g.position.z, 5)].filter((o2) => o2.kind === 'building' && o2.state === 'ok');
          const b = pick(bs.length ? bs : [null]);
          if (b) {
            const hx = g.position.x, hz = g.position.z;
            self.fx.beam(hx + Math.sin(yaw) * 0.35, 2.42 * SC, hz + Math.cos(yaw) * 0.35, b.x, b.height * 0.5, b.z, 0xff2244, 0.4, 0.04);
            self.au.laser(b.x, b.z);
            self.blast(b.x, b.z, 0.8, 120, { fire: 0.8, y: b.height * 0.5, crater: false });
          }
        }
        if (Math.abs(g.position.x) > N / 2 + 3 || Math.abs(g.position.z) > N / 2 + 3) return !leaving ? (tx = 0, tz = 0, true) : false;
        return t < 45;
      },
      dispose() { self.drop(g); },
    });
  }

  // ---------- giant bowling ball ----------
  t_megaball(x, z) {
    const self = this, G = this.G, W = this.W, A = this.A;
    const ang = rand(0, Math.PI * 2);
    const dx = Math.cos(ang), dz = Math.sin(ang);
    const R = 0.85;
    const c = document.createElement('canvas');
    c.width = 64; c.height = 32;
    const cx2 = c.getContext('2d');
    cx2.fillStyle = '#7b2ff7'; cx2.fillRect(0, 0, 64, 32);
    cx2.fillStyle = '#ff4fd8'; for (let k = 0; k < 8; k++) cx2.fillRect(k * 8, 0, 3, 32);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const ball = new THREE.Mesh(new THREE.SphereGeometry(R, 24, 16), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.25, metalness: 0.2 }));
    ball.castShadow = true;
    this.mesh(ball);
    let s = -N / 2 - 3;
    const rum = this.au.loop('ball' + Math.random(), 'rumble');
    this.add({
      update(dt) {
        s += dt * 4;
        const px = x + dx * s, pz = z + dz * s;
        ball.position.set(px, R, pz);
        ball.rotation.x += (dz * dt * 4) / R;
        ball.rotation.z -= (dx * dt * 4) / R;
        if (rum) rum.set(0.6);
        G.shakeCam(0.02);
        G.threat(px, pz, 3, 0.5);
        for (const o of W.objsNear(px, pz, R + 0.4)) {
          if (o.state !== 'ok' || Math.hypot(o.x - px, o.z - pz) > R + 0.4) continue;
          const side = Math.sign((o.x - px) * -dz + (o.z - pz) * dx) || 1;
          W.damage(o, 500, { fling: [dx * 3 - dz * side * 2, 3, dz * 3 + dx * side * 2] });
          self.au.boom(o.x, o.z, 0.5);
        }
        for (const list of [A.people, A.animals, A.vehicles]) for (const a of list) {
          if (a.state === 'gone' || a.state === 'inside' || a.state === 'grabbed' || a.state === 'fly') continue;
          if (dist2(a.x, a.z, px, pz) < (R + 0.15) ** 2) {
            const side = Math.sign((a.x - px) * -dz + (a.z - pz) * dx) || 1;
            A.fling(a, dx * 3 - dz * side * 3, 2.5, dz * 3 + dx * side * 3);
          }
        }
        if (Math.random() < dt * 10) self.fx.dust(px - dx * R, pz - dz * R, 0.4, 1);
        if (s > N / 2 + 3) { rum && rum.stop(); return false; }
        return true;
      },
      dispose() { self.drop(ball); tex.dispose(); rum && rum.stop(); },
    });
  }

  // ---------- anti-gravity ----------
  t_gravity(x, z) {
    const self = this, G = this.G, W = this.W, A = this.A;
    let t = 0;
    const held = [];
    const trees = [];
    for (const list of [A.people, A.animals, A.vehicles]) for (const a of list) if (A.grab(a, 'grav')) held.push({ a, vy: rand(0.2, 0.6), y0: a.y, spin: [rand(-1, 1), rand(-1, 1)] });
    for (const o of W.objs) if (o && (o.kind === 'tree' || o.kind === 'prop') && Math.random() < 0.7) {
      W._unchunk(o); W._touch(o);
      W.objs[o.k] = null; W.obj[o.k] = 0; W.live.delete(o);
      trees.push({ g: o.group, vy: rand(0.15, 0.45), s: [rand(-0.8, 0.8), rand(-0.8, 0.8)] });
    }
    for (const d of this.fx.debris) { d.rest = false; d.vy = rand(0.3, 0.8); }
    this.fx.gravScale = -0.02;
    G.flashScreen(0.2, '#d9c8ff');
    this.au.zap(x, z);
    const hum = this.au.loop('grav', 'ufo');
    this.add({
      update(dt) {
        t += dt;
        if (hum) hum.set(t < 7 ? 0.08 : 0);
        for (const h of held) {
          h.a.y += h.vy * dt;
          h.a.tumble = [h.a.tumble[0] + h.spin[0] * dt, h.a.tumble[1] + h.spin[1] * dt];
        }
        for (const tr of trees) { tr.g.position.y += tr.vy * dt; tr.g.rotation.x += tr.s[0] * dt; tr.g.rotation.z += tr.s[1] * dt; }
        for (const o of W.objs) if (o && o.kind === 'building' && o.state === 'ok' && Math.random() < dt * 0.5) o.shake = 0.3;
        if (t > 7) {
          self.fx.gravScale = 1;
          for (const h of held) A.release(h.a, 0, -0.5, 0);
          for (const tr of trees) self.fx.flyMesh(tr.g, [0, -0.5, 0], W);
          hum && hum.stop();
          self.au.boom(x, z, 0.4);
          return false;
        }
        return true;
      },
      dispose() { self.fx.gravScale = 1; hum && hum.stop(); },
    });
  }

  // ---------- black hole ----------
  t_blackhole(x, z) {
    const self = this, G = this.G, W = this.W, A = this.A;
    const g = new THREE.Group();
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.35, 20, 14), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    const disk = new THREE.Mesh(new THREE.RingGeometry(0.45, 1.3, 48, 1), new THREE.MeshBasicMaterial({ color: 0xff8a3d, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    disk.rotation.x = -Math.PI / 2 + 0.12;
    const disk2 = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.8, 48, 1), new THREE.MeshBasicMaterial({ color: 0xb36bff, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    disk2.rotation.x = -Math.PI / 2 - 0.1;
    g.add(core, disk, disk2);
    g.position.set(x, 1.6, z);
    g.scale.setScalar(0.01);
    this.mesh(g);
    const held = [];
    let t = 0;
    const rum = this.au.loop('bh' + Math.random(), 'rumble');
    const wind = this.au.loop('bhw' + Math.random(), 'wind');
    this.au.zap(x, z);
    this.add({
      update(dt) {
        t += dt;
        const grow = Math.min(1, t / 9);
        const s = 0.3 + grow * 1.4;
        g.scale.setScalar(t > 12 ? Math.max(0.01, s * (1 - (t - 12) * 2)) : s);
        disk.rotation.z += dt * 3;
        disk2.rotation.z -= dt * 4;
        const pullR = 1 + grow * 4.5;
        if (rum) rum.set(0.4 + grow * 0.5);
        if (wind) wind.set(0.2 + grow * 0.3);
        G.shakeCam(0.02 + grow * 0.04);
        self.fx.attract = { x, y: 1.6, z, s: 6 + grow * 10, r: pullR * 1.5 };
        G.threat(x, z, pullR + 3, 0.5);
        if (t < 12) {
          for (const o of W.objsNear(x, z, pullR)) {
            const d = Math.hypot(o.x - x, o.z - z);
            if (d > pullR) continue;
            const f = 1 - d / pullR;
            if (o.kind === 'building') { W.damage(o, (60 + o.maxHp * 0.6) * f * dt * (1 + grow * 2)); if (Math.random() < dt * 8 * f) self.fx.debrisBurst(o.x, Math.min(2, o.height) * Math.random(), o.z, 1, o.colors, 1, 0.09); }
            else if (Math.random() < dt * 3 * f) W.damage(o, 300, { fling: [(x - o.x) * 1.2, 3, (z - o.z) * 1.2] });
          }
          for (const list of [A.people, A.animals, A.vehicles]) for (const a of list) {
            if (held.length > 60) break;
            if (a.state === 'grabbed' || a.state === 'inside' || a.state === 'gone') continue;
            if (dist2(a.x, a.z, x, z) < pullR * pullR * 0.5 && Math.random() < dt * 2 && A.grab(a, g)) { held.push({ a, ang: Math.atan2(a.z - z, a.x - x), r: Math.hypot(a.x - x, a.z - z), y: a.y }); if (list === A.people) self.au.scream(a.x, a.z); }
          }
          for (let i = 0; i < 6; i++) {
            const a = rand(0, Math.PI * 2), r = pullR * rand(0.6, 1);
            self.fx.glow.spawn(x + Math.cos(a) * r, 1.6 + rand(-0.3, 0.3), z + Math.sin(a) * r, -Math.cos(a) * r * 0.8 - Math.sin(a) * 2, 0, -Math.sin(a) * r * 0.8 + Math.cos(a) * 2, 0.6, 0.06, 0.02, '#ffcf8a', '#b36bff', 0.8, 0, 0);
          }
        }
        for (let k = held.length - 1; k >= 0; k--) {
          const h = held[k];
          h.ang += dt * (3 + 3 / (h.r + 0.2));
          h.r = Math.max(0, h.r - dt * 1.6);
          h.y += (1.6 - h.y) * dt * 2;
          h.a.x = x + Math.cos(h.ang) * h.r;
          h.a.z = z + Math.sin(h.ang) * h.r;
          h.a.y = h.y;
          h.a.tumble = [h.ang * 2, h.ang];
          if (h.r < 0.25) { A.remove(h.a); held.splice(k, 1); self.G.stats.abducted++; }
        }
        if (t > 12.5) {
          self.fx.attract = null;
          for (const h of held) A.remove(h.a);
          held.length = 0;
          rum && rum.stop(); wind && wind.stop();
          G.flashScreen(0.7, '#ffffff');
          self.blast(x, z, 3, 140, { fire: 0.6, y: 1 });
          self.fx.ring(x, z, 9, '#d9b3ff', 1.4);
          return false;
        }
        return true;
      },
      dispose() { self.fx.attract = null; self.drop(g); rum && rum.stop(); wind && wind.stop(); for (const h of held) A.remove(h.a); },
    });
  }

  // ---------- nuke ----------
  t_nuke(x, z) {
    const self = this, G = this.G, W = this.W, A = this.A;
    if (this.events.some((e) => e.nuke)) return;
    const siren = this.au.loop('siren', 'siren');
    G.toast('nukeWarn');
    let t = 0, boomed = false, ringR = 0;
    const hitDone = new Set();
    const bomb = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.35, 4, 8), std(0x3a4048));
    let bombIn = false;
    this.add({
      nuke: true,
      update(dt) {
        t += dt;
        if (siren) siren.set(t < 4 ? 0.22 : 0);
        if (t < 4) { G.threat(0, 0, N, 0.5); }
        if (t > 3 && t < 4.2) {
          if (!bombIn) { self.mesh(bomb); bombIn = true; self.au.whistle(x, z, 1.2); }
          const k = (t - 3) / 1.2;
          bomb.position.set(x, 9 * (1 - k), z);
        }
        if (t >= 4.2 && !boomed) {
          boomed = true;
          siren && siren.stop();
          self.drop(bomb);
          G.flashScreen(1.6, '#ffffff');
          self.au.boom(x, z, 3.2);
          setTimeout(() => self.au.boom(x, z, 2.5), 400);
          G.shakeCam(1.2);
          self.fx.flash(x, 1, z, 6, 0xffe0a0);
          for (let i = 0; i < 260; i++) {
            const a = rand(0, Math.PI * 2), sp = rand(0.5, 4);
            self.fx.glow.spawn(x, 0.3, z, Math.cos(a) * sp, rand(0.5, 3), Math.sin(a) * sp, rand(0.8, 1.8), rand(0.6, 1.4), 0.2, '#ffffff', '#ff5010', 1, 0, 1.5);
          }
          self.fx.crater(x, z, 3.2);
        }
        if (boomed) {
          const tb = t - 4.2;
          // mushroom cloud
          if (tb < 7) {
            const n = G.lowEnd ? 3 : 7;
            for (let i = 0; i < n; i++) {
              const a = rand(0, Math.PI * 2);
              const stem = Math.random() < 0.4;
              if (stem) self.fx.soft.spawn(x + Math.cos(a) * 0.4, rand(0, 3) * Math.min(1, tb), z + Math.sin(a) * 0.4, 0, rand(1, 2), 0, rand(4, 7), 0.6, 1.4, '#ff9a50', '#6d625a', 0.75, 0, 0.3);
              else {
                const r = rand(0.5, 2.6) * Math.min(1.4, 0.5 + tb * 0.3);
                self.fx.soft.spawn(x + Math.cos(a) * r, 4.5 * Math.min(1, 0.3 + tb * 0.35) + rand(-0.4, 0.6), z + Math.sin(a) * r, Math.cos(a) * 0.4, rand(0.1, 0.5), Math.sin(a) * 0.4, rand(5, 8), 1.0, 2.6, '#ffb070', '#5d544e', 0.75, 0, 0.2);
              }
              if (Math.random() < 0.5) self.fx.glow.spawn(x + rand(-0.5, 0.5), rand(0.5, 4) * Math.min(1, tb), z + rand(-0.5, 0.5), 0, 1, 0, 1.2, 0.8, 0.2, '#ffd080', '#ff4010', 0.6, 0, 0.5);
            }
          }
          // shockwave
          if (ringR < N * 1.5) {
            ringR += dt * 9;
            if (tb < 0.1) { self.fx.ring(x, z, N * 1.2, '#fff2c0', 3); self.fx.ring(x, z, N * 0.8, '#ffb070', 2.2); }
            G.darken = Math.max(G.darken, 0.25 * Math.max(0, 1 - tb / 12));
            for (const o of W.objs) {
              if (!o || hitDone.has(o.k)) continue;
              const d = Math.hypot(o.x - x, o.z - z);
              if (d > ringR) continue;
              hitDone.add(o.k);
              const f = Math.max(0, 1 - d / (N * 0.9));
              const dx = (o.x - x) / (d || 1), dz = (o.z - z) / (d || 1);
              W.damage(o, d < 5 ? 9999 : 600 * f * f + 30, { fling: [dx * (2 + f * 6), 2 + f * 4, dz * (2 + f * 6)] });
              if (o.state === 'ok' && Math.random() < f) W.ignite(o, f);
            }
            for (const list of [A.people, A.animals, A.vehicles]) for (const a of list) {
              if (a.nuked || a.state === 'gone' || a.state === 'inside') continue;
              const d = Math.hypot(a.x - x, a.z - z);
              if (d > ringR) continue;
              a.nuked = true;
              const f = Math.max(0.15, 1 - d / (N * 0.9));
              if (a.state === 'grabbed') continue;
              if (list === A.vehicles) { a.state = 'fly'; a.vx = ((a.x - x) / d) * f * 6; a.vz = ((a.z - z) / d) * f * 6; a.vy = 2 + f * 3; a.spin = [rand(-6, 6), rand(-6, 6)]; if (!a.wreck) A.wreck(a); }
              else A.fling(a, ((a.x - x) / (d || 1)) * f * 7, 2 + f * 3, ((a.z - z) / (d || 1)) * f * 7);
            }
            for (const d of self.fx.debris) { const dd = Math.hypot(d.x - x, d.z - z); if (Math.abs(dd - ringR) < 0.6) { d.rest = false; d.vx = ((d.x - x) / dd) * 5; d.vz = ((d.z - z) / dd) * 5; d.vy = 2; } }
            for (const b of A.birds) b.flee = 5;
          }
          if (tb > 14) return false;
        }
        return true;
      },
      dispose() { siren && siren.stop(); if (bombIn && !boomed) self.drop(bomb); },
    });
  }
}
