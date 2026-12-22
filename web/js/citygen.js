// Random city generator: river, roads, zones, parks, farms, people and traffic.
import { N, idx, tileCenter, rand, randi, pick, chance, DIRS, inMap } from './util.js';
import { T, OBJ_ID } from './world.js';
import { STYLE_KEYS } from './styles.js';

export function generateCity(G, styleKey) {
  const W = G.world, A = G.agents;
  const style = styleKey || pick(STYLE_KEYS.filter((s) => s !== 'neon' || Math.random() < 0.5));
  W.setStyle(style);
  const set = (i, j, t) => inMap(i, j) && W.setTerrain(i, j, t);
  const seaside = style === 'seaside';

  // river
  if (Math.random() < 0.85) {
    const horiz = Math.random() < 0.5;
    let c = randi(6, N - 7);
    const w = randi(1, 2);
    for (let s = 0; s < N; s++) {
      for (let k = 0; k < w; k++) horiz ? set(s, c + k, T.WATER) : set(c + k, s, T.WATER);
      if (Math.random() < 0.3) c = Math.max(3, Math.min(N - 4, c + randi(-1, 1)));
    }
  }
  // lake
  if (Math.random() < 0.6) {
    const cx = randi(4, N - 5), cz = randi(4, N - 5), r = rand(1.8, 3);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (Math.hypot(i - cx, j - cz) < r + Math.sin(i * 1.3 + j) * 0.4) set(i, j, T.WATER);
  }
  // sandy banks
  if (seaside || Math.random() < 0.4)
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++)
      if (!W.isWater(i, j) && DIRS.some(([dx, dz]) => W.isWater(i + dx, j + dz)) && Math.random() < (seaside ? 0.8 : 0.35)) set(i, j, T.SAND);

  // road grid with some gaps
  const sp = randi(5, 6);
  const o1 = randi(1, sp - 1), o2 = randi(1, sp - 1);
  const ring = Math.random() < 0.5;
  const lines = (o) => {
    const out = [];
    for (let k = o; k < N; k += sp) if (k >= (ring ? 4 : 1) && k <= N - (ring ? 5 : 2)) out.push(k);
    if (ring) out.push(1, N - 2);
    return out;
  };
  const lx = lines(o1), lz = lines(o2);
  for (let s = 0; s < N; s++) {
    const inRing = !ring || (s >= 1 && s <= N - 2);
    for (const k of lx) if (inRing && !(Math.random() < 0.03)) set(k, s, T.ROAD);
    for (const k of lz) if (inRing && !(Math.random() < 0.03)) set(s, k, T.ROAD);
  }
  // drop some road pieces that are bridges in a row (keep at most a few bridges)
  W.rebuildDecor();

  const cx = N / 2 + rand(-3, 3), cz = N / 2 + rand(-3, 3);
  const ind = pick([[3, 3], [N - 4, 3], [3, N - 4], [N - 4, N - 4]]);
  const farm = pick([[3, 3], [N - 4, 3], [3, N - 4], [N - 4, N - 4]].filter((c) => c !== ind));
  const place = (i, j, name) => {
    if (!W.canPlace(i, j)) return null;
    const o = W.placeObj(i, j, OBJ_ID[name], randi(0, 255));
    return o;
  };
  const once = { ferris: Math.random() < 0.8, castle: Math.random() < 0.5, tower: Math.random() < 0.8, townhall: true, hospital: true, lighthouse: true, cooling: Math.random() < 0.6 };
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = idx(i, j);
      if (W.terrain[k] === T.WATER || W.terrain[k] === T.ROAD || W.bridge[k]) continue;
      const nearRoad = DIRS.some(([dx, dz]) => W.isRoad(i + dx, j + dz));
      const nearWater = DIRS.some(([dx, dz]) => W.isWater(i + dx, j + dz));
      const dc = Math.hypot(i - cx, j - cz) / (N / 2);
      const di = Math.hypot(i - ind[0], j - ind[1]);
      const df = Math.hypot(i - farm[0], j - farm[1]);
      if (W.terrain[k] === T.SAND) {
        if (nearWater && once.lighthouse && Math.random() < 0.08) { place(i, j, 'lighthouse'); once.lighthouse = false; }
        else if (Math.random() < 0.25) place(i, j, 'palm');
        continue;
      }
      if (df < 3.5) {
        set(i, j, T.FIELD);
        if (Math.random() < 0.08) place(i, j, 'tree');
        continue;
      }
      if (di < 3.2) {
        const r = Math.random();
        if (once.cooling && r < 0.12) { place(i, j, 'cooling'); once.cooling = false; }
        else if (r < 0.55) place(i, j, 'factory');
        else if (r < 0.65) place(i, j, 'watertower');
        else if (r < 0.75) set(i, j, T.PLAZA);
        continue;
      }
      if (!nearRoad) {
        // parks and nature between blocks
        const r = Math.random();
        if (dc < 0.35 && r < 0.3) { set(i, j, T.PLAZA); if (Math.random() < 0.3) place(i, j, 'fountain'); else if (Math.random() < 0.3) place(i, j, 'tree'); }
        else if (r < 0.45) place(i, j, pick(style === 'winter' ? ['pine', 'pine', 'tree'] : seaside ? ['palm', 'tree', 'tree'] : ['tree', 'tree', 'pine']));
        else if (r < 0.55) place(i, j, 'flowers');
        else if (r < 0.6) place(i, j, 'rock');
        else if (dc > 0.8 && r < 0.7) place(i, j, 'turbine');
        else if (dc < 0.7 && r < 0.85) place(i, j, dc < 0.4 ? 'apartment' : 'house');
        continue;
      }
      const r = Math.random();
      if (dc < 0.25) {
        if (once.townhall && r < 0.1) { place(i, j, 'townhall'); once.townhall = false; }
        else if (once.tower && r < 0.14) { place(i, j, 'tower'); once.tower = false; }
        else if (r < 0.55) place(i, j, 'skyscraper');
        else if (r < 0.8) place(i, j, 'apartment');
        else if (r < 0.92) place(i, j, 'shop');
        else { set(i, j, T.PLAZA); place(i, j, 'fountain'); }
      } else if (dc < 0.55) {
        if (once.hospital && r < 0.05) { place(i, j, 'hospital'); once.hospital = false; }
        else if (once.ferris && r < 0.08) { place(i, j, 'ferris'); once.ferris = false; }
        else if (r < 0.4) place(i, j, 'apartment');
        else if (r < 0.62) place(i, j, 'shop');
        else if (r < 0.85) place(i, j, 'house');
        else if (r < 0.92) place(i, j, 'lamp');
        else place(i, j, 'tree');
      } else {
        if (once.castle && r < 0.04) { place(i, j, 'castle'); once.castle = false; }
        else if (r < 0.6) place(i, j, 'house');
        else if (r < 0.72) place(i, j, 'mansion');
        else if (r < 0.85) place(i, j, pick(['tree', 'pine', 'flowers']));
        else if (r < 0.9) place(i, j, 'lamp');
      }
    }
  W.rebuildDecor();

  // life
  for (const o of W.objs) if (o && o.residents) for (let n = 0; n < Math.ceil(o.residents * 0.6); n++) A.spawnPerson(o.x, o.z, 'civ', { r: 1.2 });
  for (let n = 0; n < 25; n++) A.spawnPerson(rand(-N / 2, N / 2), rand(-N / 2, N / 2));
  const fx = tileCenter(farm[0]), fz = tileCenter(farm[1]);
  for (const [sp2, n] of [['cow', 4], ['sheep', 5], ['horse', 2], ['chicken', 5]]) for (let k = 0; k < n; k++) A.spawnAnimal(sp2, fx + rand(-2, 2), fz + rand(-2, 2));
  for (let k = 0; k < 6; k++) A.spawnAnimal('dog', rand(-N / 3, N / 3), rand(-N / 3, N / 3));
  for (let k = 0; k < 4; k++) A.spawnAnimal('cat', rand(-N / 3, N / 3), rand(-N / 3, N / 3));
  const water = [], roads = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { if (W.isWater(i, j)) water.push([i, j]); else if (W.isRoad(i, j)) roads.push([i, j]); }
  for (let k = 0; k < Math.min(8, water.length / 6); k++) { const [i, j] = pick(water); A.spawnAnimal('duck', tileCenter(i), tileCenter(j), { exact: true }); }
  for (let k = 0; k < Math.min(5, water.length / 15); k++) { const [i, j] = pick(water); A.spawnVehicle('boat', i, j); }
  const nCars = Math.min(40, Math.floor(roads.length / 6));
  for (let k = 0; k < nCars; k++) { const [i, j] = pick(roads); A.spawnVehicle(pick(['car', 'car', 'car', 'car', 'taxi', 'bus', 'bus', 'truck', 'garbage', 'icecream']), i, j); }
  if (roads.length) for (const kind of ['police', 'ambulance', 'fire']) { const [i, j] = pick(roads); A.spawnVehicle(kind, i, j); }
  A.spawnBirds(rand(-6, 6), rand(-6, 6), 7);
  A.spawnBirds(rand(-6, 6), rand(-6, 6), 6);
  return style;
}
