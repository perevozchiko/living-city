// Living City — entry point: scene, camera, input, modes and the user interface.
import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { N, tileCenter, toTile, inMap, idx, rand, randi, pick, clamp } from './util.js';
import { STYLES, STYLE_KEYS } from './styles.js';
import { World, T, OBJ_ID } from './world.js';
import { Agents } from './agents.js';
import { FX } from './fx.js';
import { Audio } from './audio.js';
import { Disasters, DTOOLS } from './disasters.js';
import { generateCity } from './citygen.js';
import { encodeCity, decodeCity, cityLink, makeCard } from './share.js';
import { t, toggleLang } from './i18n.js';

const $ = (s) => document.querySelector(s);
const ICON_TANK = '<svg viewBox="0 0 32 32" width="26" height="26"><rect x="4" y="17" width="24" height="7" rx="3.5" fill="#3f4a2a"/><rect x="6" y="12" width="20" height="6" rx="2" fill="#6b7d3e"/><rect x="11" y="8" width="10" height="5" rx="2" fill="#7f9248"/><rect x="20" y="9.5" width="10" height="2" rx="1" fill="#3f4a2a"/><circle cx="9" cy="20.5" r="2" fill="#9aa"/><circle cx="16" cy="20.5" r="2" fill="#9aa"/><circle cx="23" cy="20.5" r="2" fill="#9aa"/></svg>';
const ICON_LIGHTHOUSE = '<svg viewBox="0 0 32 32" width="26" height="26"><path d="M12 28 L14 10 L18 10 L20 28 Z" fill="#fff"/><path d="M12.6 22 L19.4 22 L19.1 19 L12.9 19 Z M13.5 15 L18.5 15 L18.3 13 L13.7 13 Z" fill="#e53935"/><rect x="13" y="6" width="6" height="4" fill="#ffe082"/><path d="M12 6 L16 2 L20 6 Z" fill="#e53935"/><path d="M19 7 L30 3 L30 11 Z" fill="#fff6c0" opacity=".7"/></svg>';

// ---------- renderer & scene ----------
const lowEnd = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) || (navigator.hardwareConcurrency || 8) <= 4;
const canvas = $('#scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !lowEnd || devicePixelRatio < 2, alpha: true, powerPreference: 'high-performance' });
const PR_MAX = Math.min(devicePixelRatio, lowEnd ? 1.5 : 2);
const PR_LEVELS = [2, 1.75, 1.5, 1.25, 1, 0.85, 0.75].filter((p) => p <= PR_MAX + 0.01);
if (PR_LEVELS[0] !== PR_MAX) PR_LEVELS.unshift(PR_MAX);
let prLevel = 0;
renderer.setPixelRatio(PR_LEVELS[0]);
renderer.setClearColor(0x000000, 0);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
const scene = new THREE.Scene();
const F = 20;
const camera = new THREE.OrthographicCamera(-F, F, F, -F, -100, 200);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.12;
controls.minZoom = 0.6;
controls.maxZoom = 5;
controls.minPolarAngle = 0.35;
controls.maxPolarAngle = 1.2;
controls.zoomToCursor = true;
controls.target.set(0, 0, 0);
camera.position.set(28, 30, 28);
camera.zoom = 1.25;
controls.update();

const hemi = new THREE.HemisphereLight(0xdfefff, 0x6b5a45, 1.25);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1dc, 2.4);
sun.position.set(14, 22, 9);
sun.castShadow = true;
sun.shadow.mapSize.set(lowEnd ? 1024 : 2048, lowEnd ? 1024 : 2048);
const sc = sun.shadow.camera;
sc.left = -20; sc.right = 20; sc.top = 20; sc.bottom = -20; sc.near = 1; sc.far = 70;
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.02;
scene.add(sun);

// ---------- shared game context ----------
const G = {
  scene, camera, renderer, lowEnd, mode: 'start', threats: [], darken: 0, raining: false, burningCount: 0,
  stats: { destroyed: 0, hurt: 0, abducted: 0, tools: new Set() },
};
let time = 0, shake = 0, flash = 0, nightTarget = 0;
G.threat = (x, z, r, dur) => G.threats.push({ x, z, r, until: time + dur });
G.shakeCam = (a) => (shake = Math.min(1.4, shake + a));
let lastGun = 0;
G.gunSound = (x, z) => {
  if (time - lastGun > 0.06) { lastGun = time; G.audio.gun(x, z); }
};
const _p = new THREE.Vector3();
G.screenX = (x, z) => _p.set(x, 0, z).project(camera).x;
const flashEl = $('#flash');
G.flashScreen = (s, col = '#ffffff') => { flash = Math.min(1, Math.max(flash, s)); flashEl.style.background = col; };
let toastTimer = 0;
G.toast = (key, raw) => {
  const el = $('#toast');
  el.textContent = raw || t(key);
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
};

G.audio = new Audio(G);
G.world = new World(G);
G.fx = new FX(G);
G.agents = new Agents(G);
G.disasters = new Disasters(G);
G.world.rebuildDecor();
const W = G.world, A = G.agents;

// ---------- sizing ----------
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  const a = w / h;
  const f = a < 1 ? F * 1.25 : F * 0.82;
  camera.left = -f * a; camera.right = f * a; camera.top = f; camera.bottom = -f;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// ---------- tools ----------
const BUILD = [
  { id: 'catLand', tools: [['grass', '🟩'], ['road', '🛣️'], ['water', '🌊'], ['plaza', '⬜'], ['sand', '🏖️'], ['field', '🌾'], ['bulldoze', '🚜']] },
  { id: 'catHome', tools: [['house', '🏠'], ['mansion', '🏡'], ['apartment', '🏢'], ['skyscraper', '🏙️']] },
  { id: 'catCity', tools: [['shop', '🏪'], ['hospital', '🏥'], ['townhall', '🏛️'], ['factory', '🏭'], ['cooling', '⚡'], ['tower', '🗼'], ['watertower', '🛢️'], ['lamp', '💡']] },
  { id: 'catFun', tools: [['ferris', '🎡'], ['fountain', '⛲'], ['castle', '🏰'], ['lighthouse', ICON_LIGHTHOUSE], ['turbine', '🌬️']] },
  { id: 'catNature', tools: [['tree', '🌳'], ['pine', '🌲'], ['palm', '🌴'], ['flowers', '🌷'], ['rock', '🪨']] },
  { id: 'catLife', tools: [['people', '🚶'], ['dog', '🐕'], ['cat', '🐈'], ['cow', '🐄'], ['sheep', '🐑'], ['horse', '🐎'], ['chicken', '🐔'], ['duck', '🦆'], ['birds', '🐦']] },
  { id: 'catTransport', tools: [['car', '🚗'], ['taxi', '🚕'], ['bus', '🚌'], ['truck', '🚚'], ['policecar', '🚓'], ['ambulance', '🚑'], ['firetruck', '🚒'], ['garbage', '🚛'], ['icecream', '🍦'], ['boat', '⛵']] },
];
const TERRAIN = { grass: T.GRASS, road: T.ROAD, water: T.WATER, plaza: T.PLAZA, sand: T.SAND, field: T.FIELD };
const ANIMALS = new Set(['dog', 'cat', 'cow', 'sheep', 'horse', 'chicken', 'duck']);
const VEHS = new Set(['car', 'taxi', 'bus', 'truck', 'boat', 'policecar', 'ambulance', 'firetruck', 'garbage', 'icecream']);
const VEH_KIND = { policecar: 'police', firetruck: 'fire' };
let tool = null, cat = 'catLand';

function setTool(id) {
  tool = id;
  document.querySelectorAll('.tool').forEach((b) => b.classList.toggle('on', b.dataset.id === id));
  const cam = !id;
  controls.mouseButtons = { LEFT: cam ? THREE.MOUSE.ROTATE : null, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: cam ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE };
  controls.touches = { ONE: cam ? THREE.TOUCH.ROTATE : null, TWO: THREE.TOUCH.DOLLY_PAN };
  cursor.visible = false;
}

function toolBtn(id, icon) {
  const b = document.createElement('button');
  b.className = 'tool';
  b.dataset.id = id;
  b.innerHTML = `<span class="ic">${icon === 'tank' ? ICON_TANK : icon}</span><span class="lb">${t(id)}</span>`;
  b.onclick = () => { G.audio.init(); setTool(tool === id ? null : id); G.audio.tap(); };
  return b;
}

function renderToolbar() {
  const tabs = $('#tabs'), row = $('#tools');
  tabs.innerHTML = '';
  row.innerHTML = '';
  const camBtn = document.createElement('button');
  camBtn.className = 'tool cam' + (tool ? '' : ' on');
  camBtn.dataset.id = '';
  camBtn.innerHTML = `<span class="ic">✋</span><span class="lb">${t('camera')}</span>`;
  camBtn.onclick = () => setTool(null);
  if (G.mode === 'build') {
    for (const c of BUILD) {
      const b = document.createElement('button');
      b.className = 'tab' + (c.id === cat ? ' on' : '');
      b.textContent = t(c.id);
      b.onclick = () => { cat = c.id; renderToolbar(); };
      tabs.appendChild(b);
    }
    row.appendChild(camBtn);
    for (const [id, icon] of BUILD.find((c) => c.id === cat).tools) row.appendChild(toolBtn(id, icon));
  } else {
    const h = document.createElement('div');
    h.className = 'tabhint';
    h.textContent = '💥 ' + t('tip_destroy');
    tabs.appendChild(h);
    row.appendChild(camBtn);
    for (const d of DTOOLS) row.appendChild(toolBtn(d.id, d.icon));
  }
  document.querySelectorAll('.tool').forEach((b) => b.classList.toggle('on', (b.dataset.id || null) === tool));
}

// a mouse wheel scrolls the tool row sideways when it is a single row (phones in landscape, narrow windows)
document.querySelector('#tools').addEventListener('wheel', (e) => {
  const el = e.currentTarget;
  if (el.scrollWidth > el.clientWidth + 2 && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { el.scrollLeft += e.deltaY; e.preventDefault(); }
}, { passive: false });

// ---------- top bar ----------
function topButton(icon, label, fn, cls = '') {
  const b = document.createElement('button');
  b.className = 'tb ' + cls;
  b.innerHTML = `<span>${icon}</span><span class="tl">${label}</span>`;
  b.onclick = () => { G.audio.init(); fn(b); };
  return b;
}
function renderTop() {
  const bar = $('#actions');
  bar.innerHTML = '';
  if (G.mode === 'build') {
    bar.appendChild(topButton('🎲', t('random'), () => newCity(true)));
    bar.appendChild(topButton('🧹', t('clear'), () => newCity(false)));
    const sel = document.createElement('select');
    sel.className = 'tb sel';
    sel.title = t('style');
    for (const k of STYLE_KEYS) { const o = document.createElement('option'); o.value = k; o.textContent = '🎨 ' + t('styles')[k]; sel.appendChild(o); }
    sel.value = W.styleKey;
    sel.onchange = () => applyStyle(sel.value);
    bar.appendChild(sel);
  } else {
    bar.appendChild(topButton('♻️', t('rebuild'), restoreCity));
    bar.appendChild(topButton('🏗️', t('backToBuild'), () => setMode('build')));
  }
  bar.appendChild(topButton('🌓', t('day'), () => { nightTarget = nightTarget > 0.5 ? 0 : 1; }));
  bar.appendChild(topButton(G.audio.muted ? '🔇' : '🔊', t('sound'), (b) => { G.audio.setMuted(!G.audio.muted); b.firstChild.textContent = G.audio.muted ? '🔇' : '🔊'; }));
  bar.appendChild(topButton('📸', t('shot'), takePicture));
  bar.appendChild(topButton('🔗', t('share'), copyLink));
  bar.appendChild(topButton('🌐', t('lang'), () => { toggleLang(); renderAll(); }));
  if (G.mode === 'build') bar.appendChild(topButton('✅', t('done'), finishCity, 'done'));
}
function renderAll() {
  renderTop();
  renderToolbar();
  document.title = t('title') + ' — ' + t('subtitle');
  $('#start h1').textContent = t('title');
  $('#start p').textContent = t('subtitle');
  $('#bEmpty').textContent = '🌱 ' + t('startEmpty');
  $('#bRandom').textContent = '🎲 ' + t('startRandom');
  $('#hint').textContent = t('hint');
}

// ---------- modes ----------
let beforeShot = null, beforeCode = null, beforeSky = null;
function setMode(m) {
  G.mode = m;
  document.body.dataset.mode = m;
  if (m === 'build') { cat = cat || 'catLand'; G.disasters.clear(); }
  setTool(null);
  renderAll();
}
function clearScene() {
  G.disasters.clear();
  G.fx.clearAll();
  A.clear();
  W.clearAll();
  G.threats = [];
  G.stats = { destroyed: 0, hurt: 0, abducted: 0, tools: new Set() };
  G.audio.stopAll();
}
function newCity(random) {
  clearScene();
  if (random) generateCity(G);
  else W.setStyle(W.styleKey);
  applySky();
  setMode('build');
}
function applyStyle(k) {
  W.setStyle(k);
  applySky();
  if (STYLES[k].night) nightTarget = 1;
}
function skyColors() {
  const P = W.P;
  const n = W.night, d = Math.min(1, (G.darken || 0) * 1.4);
  const mix = (a, b, c) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), n).lerp(new THREE.Color(c), d).getHexString();
  return [mix(P.sky[0], '#0b1026', '#3d4450'), mix(P.sky[1], '#2a2f5a', '#6b7380')];
}
let skyCss = '';
function applySky() {
  const [a, b] = skyColors();
  const css = `linear-gradient(180deg, ${a} 0%, ${b} 100%)`;
  if (css !== skyCss) { skyCss = css; document.body.style.background = css; }
}

async function finishCity() {
  beforeShot = snapshot();
  beforeSky = skyColors();
  beforeCode = await encodeCity(G);
  G.flashScreen(0.6);
  G.audio.pop();
  setMode('destroy');
  spawnEmergency();
  G.toast('tip_destroy');
}
function spawnEmergency() {
  const roads = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (W.isRoad(i, j)) roads.push([i, j]);
  if (!roads.length) return;
  const want = { police: 2, fire: 2, ambulance: 2 };
  for (const v of A.vehicles) if (want[v.kind] && !v.wreck) want[v.kind]--;
  for (const [k, n] of Object.entries(want)) for (let c = 0; c < n; c++) { const [i, j] = pick(roads); A.spawnVehicle(k, i, j); }
}
async function restoreCity() {
  if (!beforeCode) return;
  const d = await decodeCity(beforeCode);
  clearScene();
  applyCity(d);
  setMode('destroy');
  spawnEmergency();
}

function applyCity(d) {
  W.setStyle(d.style);
  for (let k = 0; k < N * N; k++) {
    const tb = d.tiles[k * 3];
    W.terrain[k] = tb & 7;
    W.bridge[k] = (tb >> 3) & 1;
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) W._updateTile(i, j);
  for (let k = 0; k < N * N; k++) {
    const o = d.tiles[k * 3 + 1];
    if (o && o < 31) W.placeObj(k % N, (k / N) | 0, o, d.tiles[k * 3 + 2]);
  }
  W.rebuildDecor();
  const blds = W.objs.filter((o) => o && o.residents);
  for (let n = 0; n < d.civ; n++) {
    const o = blds.length ? pick(blds) : null;
    A.spawnPerson(o ? o.x : rand(-N / 2, N / 2), o ? o.z : rand(-N / 2, N / 2), 'civ', { r: 1.2 });
  }
  const water = [], roads = [], land = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { if (W.isWater(i, j)) water.push([i, j]); else if (W.isRoad(i, j)) roads.push([i, j]); else land.push([i, j]); }
  for (const [sp, n] of Object.entries(d.animals)) for (let k = 0; k < n; k++) {
    const src = sp === 'duck' ? water : land;
    if (!src.length) break;
    const [i, j] = pick(src);
    A.spawnAnimal(sp, tileCenter(i), tileCenter(j), { exact: sp === 'duck' });
  }
  for (const [kind, n] of Object.entries(d.vehicles)) for (let k = 0; k < n; k++) {
    const src = kind === 'boat' ? water : roads;
    if (!src.length) break;
    const [i, j] = pick(src);
    A.spawnVehicle(kind, i, j);
  }
  for (let k = 0; k < d.birds; k += 6) A.spawnBirds(rand(-6, 6), rand(-6, 6), Math.min(6, d.birds - k));
  applySky();
}

// ---------- pictures & links ----------
function snapshot() {
  const saveShake = shake;
  shake = 0;
  render();
  shake = saveShake;
  return renderer.domElement.toDataURL('image/png');
}
async function takePicture() {
  const now = snapshot();
  const s = W.stats(), c = A.counts();
  let card;
  if (G.mode === 'destroy' && beforeShot) {
    const total = s.buildings + G.stats.destroyed;
    const pct = total ? Math.round((G.stats.destroyed / total) * 100) : 0;
    card = await makeCard({ shots: [beforeShot, now], labels: [t('before'), t('after')], sky: [beforeSky, skyColors()], title: t('myCity'), lines: `💥 ${pct}% ${t('destroyed')} · 🤕 ${G.stats.hurt} ${t('hurt')} · 🏢 ${s.buildings} ${t('bld')}` });
  } else {
    card = await makeCard({ shots: [now], sky: [skyColors()], title: t('myCity'), lines: `👥 ${c.people} ${t('pop')} · 🏢 ${s.buildings} ${t('bld')} · 🐾 ${c.animals} · 🚗 ${c.vehicles}` });
  }
  showPicture(card);
}
function showPicture(card) {
  const m = $('#modal');
  const url = card.toDataURL('image/png');
  m.innerHTML = `<div class="card"><h2>${t('shotTitle')}</h2><img src="${url}" alt=""><div class="row">
    <a class="btn primary" download="living-city.png" href="${url}">💾 ${t('shotSave')}</a>
    <button class="btn" id="mShare">📤 ${t('shotShare')}</button>
    <button class="btn" id="mLink">🔗 ${t('shotCopyLink')}</button>
    <button class="btn ghost" id="mClose">${t('close')}</button></div></div>`;
  m.classList.add('show');
  $('#mClose').onclick = () => m.classList.remove('show');
  $('#mLink').onclick = copyLink;
  const sh = $('#mShare');
  card.toBlob((blob) => {
    const file = new File([blob], 'living-city.png', { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      sh.onclick = () => navigator.share({ files: [file], title: t('title'), text: t('subtitle') }).catch(() => {});
    } else sh.style.display = 'none';
  });
}
async function copyLink() {
  const code = G.mode === 'destroy' && beforeCode ? beforeCode : await encodeCity(G);
  const link = cityLink(code);
  history.replaceState(null, '', '#c=' + code);
  try {
    await navigator.clipboard.writeText(link);
    G.toast('linkCopied');
  } catch (e) {
    const m = $('#modal');
    m.innerHTML = `<div class="card"><h2>🔗 ${t('share')}</h2><p>${t('linkFail')}</p><input class="linkbox" readonly value="${link}"><div class="row"><button class="btn ghost" id="mClose">${t('close')}</button></div></div>`;
    m.classList.add('show');
    $('#mClose').onclick = () => m.classList.remove('show');
    const inp = m.querySelector('input');
    inp.focus();
    inp.select();
  }
}

// ---------- input ----------
const raycaster = new THREE.Raycaster();
const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const ndc = new THREE.Vector2();
const cursor = new THREE.Group();
const cbox = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 0.06, 1)), new THREE.LineBasicMaterial({ color: 0xffffff }));
const cfill = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.18, depthWrite: false }));
cfill.position.y = 0.02;
const cring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff4040, transparent: true, opacity: 0.7, depthWrite: false }));
cring.position.y = 0.05;
cursor.add(cbox, cfill, cring);
cursor.visible = false;
scene.add(cursor);

function pick3(e) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hit = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(plane, hit)) return null;
  if (Math.abs(hit.x) > N / 2 || Math.abs(hit.z) > N / 2) return null;
  return hit;
}
const pointers = new Map();
let painting = false, lastTile = -1, lastApply = 0, decorDirty = false;

canvas.addEventListener('pointerdown', (e) => {
  G.audio.init();
  pointers.set(e.pointerId, e);
  if (pointers.size > 1) { painting = false; return; }
  if (!tool || e.button !== 0) return;
  const p = pick3(e);
  if (!p) return;
  painting = true;
  lastTile = -1;
  lastP = p;
  apply(p, true);
});
let lastP = null;
// fill the gaps between two pointer samples so fast drags leave no holes
function paintLine(p) {
  if (!lastP || G.mode === 'destroy' || tool === 'people') { apply(p, false); lastP = p; return; }
  const d = Math.hypot(p.x - lastP.x, p.z - lastP.z);
  const n = Math.max(1, Math.ceil(d / 0.3));
  for (let k = 1; k <= n; k++) apply({ x: lastP.x + ((p.x - lastP.x) * k) / n, z: lastP.z + ((p.z - lastP.z) * k) / n }, false);
  lastP = p;
}
canvas.addEventListener('pointermove', (e) => {
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, e);
  const p = pick3(e);
  updateCursor(p);
  if (painting && p && pointers.size === 1) paintLine(p);
});
const endPtr = (e) => {
  pointers.delete(e.pointerId);
  if (!pointers.size) painting = false;
};
canvas.addEventListener('pointerup', endPtr);
canvas.addEventListener('pointercancel', endPtr);
canvas.addEventListener('pointerleave', () => { cursor.visible = false; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

function updateCursor(p) {
  if (!p || !tool) { cursor.visible = false; return; }
  cursor.visible = true;
  const destroy = G.mode === 'destroy';
  cring.visible = destroy;
  cbox.visible = cfill.visible = !destroy;
  if (destroy) { cursor.position.set(p.x, 0, p.z); return; }
  const i = toTile(p.x), j = toTile(p.z);
  cursor.position.set(tileCenter(i), 0.03, tileCenter(j));
  const ok = canUse(tool, i, j);
  cbox.material.color.set(ok ? 0xffffff : 0xff4040);
  cfill.material.color.set(ok ? 0xffffff : 0xff4040);
}

function canUse(id, i, j) {
  if (!inMap(i, j)) return false;
  if (id in TERRAIN || id === 'bulldoze' || id === 'people' || id === 'birds') return true;
  if (ANIMALS.has(id)) return id === 'duck' ? W.isWater(i, j) : W.isWalkable(i, j);
  if (VEHS.has(id)) return id === 'boat' ? W.isWater(i, j) : W.isRoad(i, j);
  return W.canPlace(i, j);
}

function popIn(o) {
  if (!o) return;
  o.group.scale.setScalar(0.01);
  popping.push({ o, t: 0 });
}
const popping = [];

function apply(p, first) {
  const i = toTile(p.x), j = toTile(p.z);
  const k = idx(i, j);
  if (G.mode === 'destroy') {
    const drag = tool === 'fire' || tool === 'lightning';
    if (!first && (!drag || time - lastApply < 0.35)) return;
    lastApply = time;
    G.disasters.use(tool, p.x, p.z);
    return;
  }
  const sameTile = k === lastTile;
  lastTile = k;
  const x = tileCenter(i), z = tileCenter(j);
  if (tool === 'people') {
    if (!first && time - lastApply < 0.12) return;
    lastApply = time;
    for (let n = 0; n < 3; n++) A.spawnPerson(p.x, p.z, 'civ', { r: 0.6 });
    G.audio.pop(p.x, p.z);
    return;
  }
  if (sameTile && !first) return;
  if (!canUse(tool, i, j)) { if (first) G.toast('cantPlace'); return; }
  if (tool in TERRAIN) {
    if (W.setTerrain(i, j, TERRAIN[tool])) { decorDirty = true; G.audio.tap(x, z); G.fx.puff(x, 0.02, z, tool === 'water' ? '#bfe8ff' : '#e8dcc8'); }
    return;
  }
  if (tool === 'bulldoze') {
    const o = W.objs[k];
    if (o) {
      G.fx.debrisBurst(x, 0.1, z, 6, o.colors, 1, 0.07);
      G.fx.dust(x, z, 0.5, 6);
      W.removeObj(i, j);
      G.audio.crumble(x, z, 0.4);
    } else if (W.terrain[k] !== T.GRASS || W.bridge[k]) {
      W.setTerrain(i, j, T.GRASS);
      decorDirty = true;
      G.audio.tap(x, z);
    }
    return;
  }
  if (ANIMALS.has(tool)) { A.spawnAnimal(tool, p.x, p.z, { exact: true }); G.audio.animal(tool, x, z); return; }
  if (VEHS.has(tool)) { A.spawnVehicle(VEH_KIND[tool] || tool, i, j); G.audio.honk(x, z); return; }
  if (tool === 'birds') { A.spawnBirds(p.x, p.z, 6); G.audio.chirp(); return; }
  // building / nature
  const id = OBJ_ID[tool];
  if (W.obj[k] === id) return;
  const o = W.placeObj(i, j, id, randi(0, 255));
  popIn(o);
  G.audio.pop(x, z);
  G.fx.puff(x, 0.05, z, '#f2ead8');
  if (o && o.residents) for (let n = 0; n < Math.ceil(o.residents / 2); n++) A.spawnPerson(x, z, 'civ', { r: 0.9 });
}

// ---------- stats ----------
function renderStats() {
  const s = W.stats(), c = A.counts();
  let h = `<span>👥 ${c.people}</span><span>🏢 ${s.buildings}</span><span>🐾 ${c.animals}</span><span>🚗 ${c.vehicles}</span>`;
  if (G.mode === 'destroy') {
    const total = s.buildings + G.stats.destroyed;
    const pct = total ? Math.round((G.stats.destroyed / total) * 100) : 0;
    h = `<span>👥 ${c.people}</span><span>😱 ${c.panic}</span><span>🤕 ${G.stats.hurt}</span>${c.zombies ? `<span>🧟 ${c.zombies}</span>` : ''}<span>💥 ${pct}%</span>`;
  }
  $('#stats').innerHTML = h;
}

// ---------- start screen ----------
$('#bEmpty').onclick = () => { G.audio.init(); $('#start').classList.add('hide'); W.styleKey = 'classic'; newCity(false); cat = 'catLand'; renderToolbar(); };
$('#bRandom').onclick = () => { G.audio.init(); $('#start').classList.add('hide'); newCity(true); };

async function boot() {
  renderAll();
  const m = location.hash.match(/c=([\w-]+)/);
  if (m) {
    try {
      const d = await decodeCity(m[1]);
      $('#start').classList.add('hide');
      clearScene();
      applyCity(d);
      setMode('build');
      G.toast('sharedLoaded');
      return;
    } catch (e) {
      console.warn('could not open city link', e);
    }
  }
  // a pretty city behind the start screen
  generateCity(G);
  applySky();
  G.mode = 'start';
  document.body.dataset.mode = 'start';
}

// ---------- main loop ----------
const clock = new THREE.Clock();
let ambient = 0, statT = 0, frames = 0, fpsT = 0;
const camSave = new THREE.Vector3();
function render() {
  camSave.copy(camera.position);
  if (shake > 0.001) camera.position.add(new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(shake * 0.35));
  renderer.render(scene, camera);
  camera.position.copy(camSave);
}
// lower the resolution when the device can't keep up, raise it back when it can
let perfT = 0, perfFrames = 0, perfGood = 0;
function adaptResolution(raw) {
  perfT += raw;
  perfFrames++;
  if (perfT < 1.5) return;
  const fps = perfFrames / perfT;
  perfT = 0;
  perfFrames = 0;
  if (document.hidden) return;
  if (fps < 42 && prLevel < PR_LEVELS.length - 1) { prLevel++; perfGood = 0; }
  else if (fps > 57 && prLevel > 0) { if (++perfGood >= 3) { prLevel--; perfGood = 0; } else return; }
  else return;
  renderer.setPixelRatio(PR_LEVELS[prLevel]);
  resize();
}
function loop() {
  const raw = clock.getDelta();
  const dt = Math.min(0.05, raw);
  if (G.mode !== 'start') adaptResolution(raw);
  tick(dt);
  render();
  frames++;
  requestAnimationFrame(loop);
}
// advance the simulation (also used by the headless test to fast-forward)
G.step = (n, dt = 1 / 30) => { const t0 = performance.now(); for (let k = 0; k < n; k++) tick(dt); return (performance.now() - t0) / n; };
function tick(dt) {
  time += dt;
  G.time = time;
  G.threats = G.threats.filter((th) => th.until > time);
  G.burningCount = 0;
  if (G.mode === 'start') controls.autoRotate = true, (controls.autoRotateSpeed = 0.6);
  else controls.autoRotate = false;
  // keep the view over the plot
  const tg = controls.target, b = N / 2;
  const cx = clamp(tg.x, -b, b), cz = clamp(tg.z, -b, b);
  if (cx !== tg.x || cz !== tg.z) { camera.position.x += cx - tg.x; camera.position.z += cz - tg.z; tg.x = cx; tg.z = cz; }
  tg.y = 0;
  controls.update();

  W.night += (nightTarget - W.night) * Math.min(1, dt * 1.5);
  const night = W.night, dark = Math.max(G.darken, 0);
  G.darken = Math.max(0, G.darken - dt * 0.3);
  sun.intensity = (2.4 * (1 - night) + 0.35 * night) * (1 - dark * 0.7);
  sun.color.setRGB(1 - night * 0.45, 0.95 - night * 0.3, 0.86 + night * 0.14);
  hemi.intensity = (1.25 * (1 - night) + 0.7 * night) * (1 - dark * 0.5);
  if (frames % 10 === 0) applySky();

  for (let k = popping.length - 1; k >= 0; k--) {
    const pp = popping[k];
    pp.t += dt;
    const x = Math.min(1, pp.t / 0.35);
    const s = x < 1 ? 1 + Math.sin(x * Math.PI) * 0.25 - (1 - x) * (1 - x) : 1;
    pp.o.group.scale.setScalar(Math.max(0.01, s));
    if (x >= 1) { popping.splice(k, 1); W._touch(pp.o); }
  }

  W.update(dt, time);
  A.update(dt, time);
  G.disasters.update(dt, time);
  G.fx.update(dt);
  if (decorDirty) { W.rebuildDecor(); decorDirty = false; }

  // sounds of the city
  if (G.audio.ok) {
    ambient -= dt;
    if (ambient <= 0) {
      ambient = rand(2.5, 6);
      if (G.mode !== 'destroy' || G.threats.length === 0) night > 0.5 ? G.audio.cricket() : A.birds.length || W.stats().trees ? G.audio.chirp() : 0;
    }
    const fire = G.audio.loop('fireloop', 'fire');
    fire && fire.set(Math.min(0.35, G.burningCount * 0.02));
  }

  shake *= Math.pow(0.02, dt);
  flash = Math.max(0, flash - dt * 1.2);
  flashEl.style.opacity = flash;

  statT -= dt;
  if (statT <= 0) { statT = 0.4; renderStats(); }
}

boot();
loop();
window.__G = G;
G.ui = { finishCity, newCity, takePicture, restoreCity, setMode, copyLink, applyStyle, setNight: (v) => (nightTarget = v) };
