// Visual effects: particles (fire, smoke, dust, water), flying debris, shockwaves, craters, beams, flashes.
import * as THREE from 'three';
import { rand, pick, N } from './util.js';

const _c0 = new THREE.Color(), _c1 = new THREE.Color();

class Particles {
  constructor(scene, cap, additive) {
    this.cap = cap;
    this.n = 0;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(cap * 3);
    this.col = new Float32Array(cap * 4);
    this.size = new Float32Array(cap);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    this.geo = g;
    // particle state
    this.v = new Float32Array(cap * 3);
    this.life = new Float32Array(cap);
    this.max = new Float32Array(cap);
    this.s0 = new Float32Array(cap);
    this.s1 = new Float32Array(cap);
    this.c0 = new Float32Array(cap * 3);
    this.c1 = new Float32Array(cap * 3);
    this.a = new Float32Array(cap);
    this.grav = new Float32Array(cap);
    this.drag = new Float32Array(cap);
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uScale: { value: 100 } },
      vertexShader: `attribute float aSize; attribute vec4 aColor; varying vec4 vC; uniform float uScale;
        void main(){ vC=aColor; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mv; gl_PointSize=max(1.0,aSize*uScale); }`,
      fragmentShader: `varying vec4 vC;
        void main(){ vec2 c=gl_PointCoord-0.5; float d=length(c); float a=smoothstep(0.5,0.12,d)*vC.a; if(a<0.01) discard;
          gl_FragColor=vec4(vC.rgb,a);
          #include <colorspace_fragment>
        }`,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 3 : 2;
    scene.add(this.points);
  }
  spawn(x, y, z, vx, vy, vz, life, s0, s1, c0, c1, a, grav = 0, drag = 0.5) {
    if (this.n >= this.cap) return;
    const i = this.n++;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz;
    this.life[i] = 0; this.max[i] = life;
    this.s0[i] = s0; this.s1[i] = s1;
    _c0.set(c0); _c1.set(c1);
    this.c0[i * 3] = _c0.r; this.c0[i * 3 + 1] = _c0.g; this.c0[i * 3 + 2] = _c0.b;
    this.c1[i * 3] = _c1.r; this.c1[i * 3 + 1] = _c1.g; this.c1[i * 3 + 2] = _c1.b;
    this.a[i] = a; this.grav[i] = grav; this.drag[i] = drag;
  }
  _copy(d, s) {
    for (const arr of [this.pos, this.v, this.c0, this.c1]) { arr[d * 3] = arr[s * 3]; arr[d * 3 + 1] = arr[s * 3 + 1]; arr[d * 3 + 2] = arr[s * 3 + 2]; }
    for (const arr of [this.life, this.max, this.s0, this.s1, this.a, this.grav, this.drag]) arr[d] = arr[s];
  }
  update(dt, world, wind) {
    let i = 0;
    while (i < this.n) {
      this.life[i] += dt;
      const t = this.life[i] / this.max[i];
      if (t >= 1) {
        this.n--;
        if (i !== this.n) this._copy(i, this.n);
        continue;
      }
      const d = Math.max(0, 1 - this.drag[i] * dt);
      this.v[i * 3] = this.v[i * 3] * d + wind[0] * dt;
      this.v[i * 3 + 1] = this.v[i * 3 + 1] * d + this.grav[i] * dt;
      this.v[i * 3 + 2] = this.v[i * 3 + 2] * d + wind[1] * dt;
      this.pos[i * 3] += this.v[i * 3] * dt;
      this.pos[i * 3 + 1] += this.v[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.v[i * 3 + 2] * dt;
      if (this.grav[i] < 0 && this.pos[i * 3 + 1] < 0) {
        this.pos[i * 3 + 1] = 0;
        this.v[i * 3 + 1] *= -0.3;
        this.v[i * 3] *= 0.6;
        this.v[i * 3 + 2] *= 0.6;
      }
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
      this.col[i * 4] = this.c0[i * 3] + (this.c1[i * 3] - this.c0[i * 3]) * t;
      this.col[i * 4 + 1] = this.c0[i * 3 + 1] + (this.c1[i * 3 + 1] - this.c0[i * 3 + 1]) * t;
      this.col[i * 4 + 2] = this.c0[i * 3 + 2] + (this.c1[i * 3 + 2] - this.c0[i * 3 + 2]) * t;
      const fade = t < 0.1 ? t / 0.1 : 1 - (t - 0.1) / 0.9;
      this.col[i * 4 + 3] = this.a[i] * fade;
      i++;
    }
    this.geo.setDrawRange(0, this.n);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aColor.needsUpdate = true;
    this.geo.attributes.aSize.needsUpdate = true;
  }
}

export class FX {
  constructor(G) {
    this.G = G;
    const scene = G.scene;
    const lowEnd = G.lowEnd;
    this.soft = new Particles(scene, lowEnd ? 2500 : 5000, false);
    this.glow = new Particles(scene, lowEnd ? 2500 : 5000, true);
    this.wind = [0, 0];
    this.gravScale = 1;
    this.attract = null;

    // debris
    this.dcap = lowEnd ? 600 : 1200;
    this.debrisMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true }), this.dcap);
    this.debrisMesh.castShadow = true;
    this.debrisMesh.count = 0;
    this.debrisMesh.frustumCulled = false;
    this.debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.debrisMesh);
    this.debrisMesh.setColorAt(0, new THREE.Color());
    this.debris = [];

    this.flyers = [];
    this.rings = [];
    this.ringGeo = new THREE.RingGeometry(0.85, 1, 48).rotateX(-Math.PI / 2);
    this.craters = [];
    this.craterGeo = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2);
    this.craterMat = new THREE.MeshBasicMaterial({ color: 0x1d1a17, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    this.bolts = [];
    this.beams = [];

    // tracers (bullets) as line segments
    this.tcap = 160;
    const tg = new THREE.BufferGeometry();
    this.tpos = new Float32Array(this.tcap * 6);
    tg.setAttribute('position', new THREE.BufferAttribute(this.tpos, 3).setUsage(THREE.DynamicDrawUsage));
    this.tracerLines = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ color: 0xfff1a0, transparent: true, opacity: 0.9 }));
    this.tracerLines.frustumCulled = false;
    scene.add(this.tracerLines);
    this.tracers = [];

    this.lights = [0, 1, 2].map(() => {
      const l = new THREE.PointLight(0xffa040, 0, 9, 1.4);
      scene.add(l);
      return { l, t: 1, peak: 0 };
    });
    this.li = 0;
  }

  // ---------- particle recipes ----------
  emit(type, x, y, z) {
    const s = this.soft;
    if (type === 'smoke') s.spawn(x, y, z, rand(-0.05, 0.05), rand(0.35, 0.5), rand(-0.05, 0.05), rand(2.5, 4), 0.12, 0.6, '#9a958f', '#d8d4cf', 0.55, 0, 0.2);
    else if (type === 'steam') s.spawn(x, y, z, rand(-0.04, 0.04), rand(0.4, 0.6), rand(-0.04, 0.04), rand(2, 3), 0.1, 0.5, '#ffffff', '#f4f6f8', 0.5, 0, 0.3);
    else if (type === 'bigsteam') s.spawn(x + rand(-0.15, 0.15), y, z + rand(-0.15, 0.15), rand(-0.05, 0.05), rand(0.4, 0.6), rand(-0.05, 0.05), rand(3, 4.5), 0.35, 1.2, '#ffffff', '#eef2f5', 0.5, 0, 0.2);
    else if (type === 'chimney') s.spawn(x, y, z, 0, rand(0.2, 0.3), 0, rand(1.5, 2.5), 0.05, 0.25, '#b0aaa4', '#e0ddd9', 0.45, 0, 0.2);
    else if (type === 'fountain') {
      const a = rand(0, Math.PI * 2);
      s.spawn(x, y, z, Math.cos(a) * 0.35, rand(1.0, 1.3), Math.sin(a) * 0.35, 0.75, 0.05, 0.035, '#bfeaff', '#7fd0ff', 0.8, -3.2, 0);
    }
  }
  fire(x, y, z, k = 1) {
    this.glow.spawn(x, y, z, rand(-0.08, 0.08), rand(0.4, 0.8), rand(-0.08, 0.08), rand(0.4, 0.8), 0.18 * k + 0.08, 0.02, '#ffd24a', '#ff3a10', 0.9, 0, 0.6);
  }
  smoke(x, y, z, k = 1) {
    this.soft.spawn(x + rand(-0.1, 0.1), y, z + rand(-0.1, 0.1), rand(-0.05, 0.05), rand(0.3, 0.55), rand(-0.05, 0.05), rand(3, 5), 0.25 * k, 1.0 * k, '#3a3633', '#6d6863', 0.65, 0, 0.25);
  }
  dust(x, z, size = 1, n = 10) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(0.2, 0.9) * size;
      this.soft.spawn(x + Math.cos(a) * 0.2, rand(0.05, 0.3), z + Math.sin(a) * 0.2, Math.cos(a) * sp, rand(0.05, 0.4), Math.sin(a) * sp, rand(1.5, 3), 0.25 * size, 0.9 * size, '#b8ab98', '#d9d0c4', 0.6, 0, 1.2);
    }
  }
  splash(x, z, size = 1, n = 16) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(0.3, 1.2) * size;
      this.soft.spawn(x, -0.05, z, Math.cos(a) * sp * 0.5, rand(1, 2.4) * size, Math.sin(a) * sp * 0.5, rand(0.6, 1.1), 0.08 * size, 0.04, '#e8f8ff', '#8fd3f5', 0.85, -5, 0.2);
    }
  }
  sparks(x, y, z, n = 12, col = '#ffe08a') {
    for (let i = 0; i < n; i++) this.glow.spawn(x, y, z, rand(-2, 2), rand(0.5, 3), rand(-2, 2), rand(0.3, 0.8), 0.06, 0.01, col, '#ff6020', 1, -6, 0.5);
  }
  glass(x, y, z) {
    for (let i = 0; i < 10; i++) this.glow.spawn(x + rand(-0.3, 0.3), y, z + rand(-0.3, 0.3), rand(-1, 1), rand(0, 1.5), rand(-1, 1), rand(0.5, 0.9), 0.05, 0.02, '#e8f6ff', '#9ad0ff', 0.8, -6, 0.2);
  }
  puff(x, y, z, col = '#ffffff') {
    for (let i = 0; i < 8; i++) this.soft.spawn(x, y, z, rand(-0.4, 0.4), rand(0.1, 0.5), rand(-0.4, 0.4), rand(0.5, 0.9), 0.08, 0.22, col, '#ffffff', 0.8, 0, 2);
  }
  fireball(x, y, z, r) {
    const n = Math.min(90, 20 + r * 30);
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), e = rand(0, 1), sp = rand(0.5, 2.2) * r;
      this.glow.spawn(x, y + 0.1, z, Math.cos(a) * sp * (1 - e * 0.5), rand(0.4, 2) * r, Math.sin(a) * sp * (1 - e * 0.5), rand(0.4, 1.0), 0.35 * r + 0.1, 0.05, i % 3 ? '#ffd76a' : '#ffffff', '#ff4010', 1, 0, 2.4);
    }
    for (let i = 0; i < n * 0.7; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(0.2, 1.3) * r;
      this.soft.spawn(x, y + 0.2, z, Math.cos(a) * sp, rand(0.3, 1.2) * r, Math.sin(a) * sp, rand(2.5, 5), 0.3 * r, 1.4 * r, '#2d2926', '#8a837b', 0.7, 0.05, 1.0);
    }
    this.sparks(x, y + 0.1, z, 14 + r * 8);
  }

  // ---------- debris ----------
  addDebris(x, y, z, vx, vy, vz, size, color, life = 12) {
    if (this.debris.length >= this.dcap) this.debris.shift();
    this.debris.push({
      x, y, z, vx, vy, vz, rx: rand(0, 6), ry: rand(0, 6), rz: rand(0, 6),
      ax: rand(-8, 8), ay: rand(-8, 8), az: rand(-8, 8),
      sx: size * rand(0.6, 1.4), sy: size * rand(0.5, 1.1), sz: size * rand(0.6, 1.4),
      col: new THREE.Color(color), life, t: 0, rest: false,
    });
  }
  debrisBurst(x, y, z, n, colors, speed = 2, size = 0.08) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(0.3, 1) * speed;
      this.addDebris(x, y, z, Math.cos(a) * sp, rand(1, 3) * speed * 0.6, Math.sin(a) * sp, size * rand(0.6, 1.4), pick(colors));
    }
  }
  debrisFromBuilding(o) {
    const n = Math.min(this.G.lowEnd ? 16 : 30, 10 + Math.floor(o.height * 8));
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(0.3, 1.6);
      this.addDebris(o.x + rand(-0.3, 0.3), rand(0.1, o.height), o.z + rand(-0.3, 0.3), Math.cos(a) * sp, rand(0.5, 2.5), Math.sin(a) * sp, rand(0.07, 0.17), pick(o.colors), rand(10, 18));
    }
  }

  // a whole object (tree etc) flies, then lies down and fades
  flyMesh(obj3d, vel, world) {
    this.flyers.push({ o: obj3d, vx: vel[0], vy: vel[1], vz: vel[2], ax: rand(-6, 6), az: rand(-6, 6), t: 0, landed: false, world });
  }

  ring(x, z, r, col = '#fff2c0', life = 0.7) {
    const m = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.position.set(x, 0.06, z);
    this.G.scene.add(m);
    this.rings.push({ m, r, t: 0, life });
  }
  crater(x, z, r) {
    const m = new THREE.Mesh(this.craterGeo, this.craterMat);
    m.position.set(x, 0.012 + this.craters.length * 0.0001, z);
    m.scale.set(r, 1, r * rand(0.8, 1.1));
    m.rotation.y = rand(0, 6);
    this.G.scene.add(m);
    this.craters.push(m);
    if (this.craters.length > 50) {
      const old = this.craters.shift();
      this.G.scene.remove(old);
    }
  }
  clearCraters() {
    for (const c of this.craters) this.G.scene.remove(c);
    this.craters = [];
  }
  flash(x, y, z, power = 1, color = 0xffa040) {
    const L = this.lights[this.li++ % this.lights.length];
    L.l.position.set(x, y + 0.6, z);
    L.l.color.set(color);
    L.peak = 25 * power;
    L.l.distance = 4 + power * 5;
    L.t = 0;
  }
  bolt(x0, y0, z0, x1, y1, z1, col = 0xe8f0ff) {
    const pts = [];
    const n = 12;
    for (let i = 0; i <= n; i++) {
      const t = i / n, j = i === 0 || i === n ? 0 : 0.25;
      pts.push(new THREE.Vector3(x0 + (x1 - x0) * t + rand(-j, j), y0 + (y1 - y0) * t, z0 + (z1 - z0) * t + rand(-j, j)));
    }
    const g = new THREE.BufferGeometry().setFromPoints(pts);
    const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: col, transparent: true }));
    this.G.scene.add(l);
    this.bolts.push({ l, t: 0 });
  }
  tracer(x0, y0, z0, x1, y1, z1) {
    if (this.tracers.length >= this.tcap) this.tracers.shift();
    this.tracers.push({ a: [x0, y0, z0], b: [x1, y1, z1], t: 0 });
  }
  beam(x0, y0, z0, x1, y1, z1, col = 0xff3355, life = 0.25, width = 0.06) {
    const a = new THREE.Vector3(x0, y0, z0), b = new THREE.Vector3(x1, y1, z1);
    const len = a.distanceTo(b);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(width, width, len, 6, 1, true), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    this.G.scene.add(m);
    this.beams.push({ m, t: 0, life });
  }

  clearAll() {
    this.soft.n = this.glow.n = 0;
    this.debris = [];
    for (const f of this.flyers) f.o.parent && f.o.parent.remove(f.o);
    this.flyers = [];
    this.clearCraters();
  }

  update(dt) {
    const G = this.G;
    const cam = G.camera;
    const scale = (G.renderer.domElement.height / ((cam.top - cam.bottom) / cam.zoom));
    this.soft.mat.uniforms.uScale.value = scale;
    this.glow.mat.uniforms.uScale.value = scale;
    this.soft.update(dt, G.world, this.wind);
    this.glow.update(dt, G.world, [0, 0]);

    // debris physics
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
    let n = 0;
    const keep = [];
    for (const d of this.debris) {
      d.t += dt;
      if (d.t > d.life) continue;
      if (d.rest && (this.attract || this.gravScale < 0.5)) d.rest = false;
      if (!d.rest) {
        d.vy -= 7 * dt * this.gravScale;
        const at = this.attract;
        if (at) {
          const ax = at.x - d.x, ay = at.y - d.y, az = at.z - d.z, dd = Math.hypot(ax, ay, az);
          if (dd < at.r) {
            const f = (at.s * dt) / Math.max(0.4, dd);
            d.vx += ax * f; d.vy += ay * f + 7 * dt; d.vz += az * f;
            d.vx *= 0.97; d.vy *= 0.97; d.vz *= 0.97;
            if (dd < 0.35) d.t = d.life;
          }
        }
        d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
        d.rx += d.ax * dt; d.ry += d.ay * dt; d.rz += d.az * dt;
        const gy = G.world.groundY(d.x, d.z);
        if (d.y < gy + d.sy * 0.5) {
          if (gy < -0.05) {
            if (!d.splashed) { this.splash(d.x, d.z, 0.4, 4); d.splashed = true; }
            d.vy *= 0.2; d.vx *= 0.5; d.vz *= 0.5;
            if (d.y < gy - 0.4) d.t = d.life;
          } else {
            d.y = gy + d.sy * 0.5;
            if (Math.abs(d.vy) < 0.8) { d.rest = true; d.rx = Math.round(d.rx / 1.57) * 1.57; d.rz = Math.round(d.rz / 1.57) * 1.57; }
            d.vy = -d.vy * 0.3; d.vx *= 0.6; d.vz *= 0.6; d.ax *= 0.5; d.az *= 0.5;
          }
        }
        if (Math.abs(d.x) > N / 2 + 2 || Math.abs(d.z) > N / 2 + 2) { if (d.y < -4) d.t = d.life; }
      }
      const fade = Math.min(1, (d.life - d.t) / 1.2);
      e.set(d.rx, d.ry, d.rz);
      q.setFromEuler(e);
      m.compose(p.set(d.x, d.y, d.z), q, s.set(d.sx * fade, d.sy * fade, d.sz * fade));
      this.debrisMesh.setMatrixAt(n, m);
      this.debrisMesh.setColorAt(n, d.col);
      n++;
      keep.push(d);
    }
    this.debris = keep;
    this.debrisMesh.count = n;
    this.debrisMesh.instanceMatrix.needsUpdate = true;
    if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;

    // flying objects
    this.flyers = this.flyers.filter((f) => {
      f.t += dt;
      const o = f.o;
      if (!f.landed) {
        f.vy -= 7 * dt;
        o.position.x += f.vx * dt; o.position.y += f.vy * dt; o.position.z += f.vz * dt;
        o.rotation.x += f.ax * dt; o.rotation.z += f.az * dt;
        const gy = G.world.groundY(o.position.x, o.position.z);
        if (o.position.y < gy && f.vy < 0) {
          if (gy < -0.05) { this.splash(o.position.x, o.position.z, 0.6, 10); f.sink = true; }
          f.landed = true;
          o.position.y = gy;
          o.rotation.x = Math.PI / 2 * Math.sign(o.rotation.x || 1);
          o.rotation.z = 0;
          this.dust(o.position.x, o.position.z, 0.4, 4);
          f.t = 0;
        }
      } else {
        if (f.sink) o.position.y -= dt * 0.3;
        if (f.t > 8) {
          const k = Math.max(0, 1 - (f.t - 8));
          o.scale.setScalar(k);
          if (k <= 0) {
            o.parent && o.parent.remove(o);
            o.traverse((c) => c.isMesh && c.geometry.dispose());
            return false;
          }
        }
      }
      return true;
    });

    this.rings = this.rings.filter((r) => {
      r.t += dt;
      const k = r.t / r.life;
      r.m.scale.setScalar(0.2 + r.r * Math.sqrt(k));
      r.m.material.opacity = 0.8 * (1 - k);
      if (k >= 1) { G.scene.remove(r.m); r.m.material.dispose(); return false; }
      return true;
    });
    this.bolts = this.bolts.filter((b) => {
      b.t += dt;
      b.l.material.opacity = b.t < 0.08 ? 1 : Math.random() < 0.5 ? 0.2 : 1 - b.t * 3;
      if (b.t > 0.35) { G.scene.remove(b.l); b.l.geometry.dispose(); b.l.material.dispose(); return false; }
      return true;
    });
    this.beams = this.beams.filter((b) => {
      b.t += dt;
      b.m.material.opacity = 0.9 * (1 - b.t / b.life);
      if (b.t > b.life) { G.scene.remove(b.m); b.m.geometry.dispose(); b.m.material.dispose(); return false; }
      return true;
    });
    let tn = 0;
    this.tracers = this.tracers.filter((tr) => {
      tr.t += dt;
      if (tr.t > 0.09) return false;
      const k = tr.t / 0.09;
      const ax = tr.a[0] + (tr.b[0] - tr.a[0]) * k, ay = tr.a[1] + (tr.b[1] - tr.a[1]) * k, az = tr.a[2] + (tr.b[2] - tr.a[2]) * k;
      const k2 = Math.min(1, k + 0.35);
      this.tpos.set([ax, ay, az, tr.a[0] + (tr.b[0] - tr.a[0]) * k2, tr.a[1] + (tr.b[1] - tr.a[1]) * k2, tr.a[2] + (tr.b[2] - tr.a[2]) * k2], tn * 6);
      tn++;
      return true;
    });
    this.tracerLines.geometry.setDrawRange(0, tn * 2);
    this.tracerLines.geometry.attributes.position.needsUpdate = true;
    for (const L of this.lights) {
      L.t += dt;
      L.l.intensity = L.peak * Math.max(0, 1 - L.t / 0.5) ** 2;
    }
  }
}
