// City links (the whole plot packed into the URL) and shareable pictures.
import { N, idx } from './util.js';
import { STYLE_KEYS } from './styles.js';
import { SPECIES } from './agents.js';
import { t } from './i18n.js';

const SP = Object.keys(SPECIES);
const VK = ['car', 'taxi', 'bus', 'truck', 'police', 'fire', 'boat', 'ambulance', 'garbage', 'icecream'];

function b64url(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function unb64url(str) {
  const s = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
async function pipe(bytes, stream) {
  const r = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await r.arrayBuffer());
}

export function packCity(G) {
  const W = G.world, A = G.agents;
  const head = [2, STYLE_KEYS.indexOf(W.styleKey), N];
  const tiles = new Uint8Array(N * N * 3);
  for (let k = 0; k < N * N; k++) {
    tiles[k * 3] = W.terrain[k] | (W.bridge[k] << 3);
    tiles[k * 3 + 1] = W.objs[k] && W.objs[k].kind === 'rubble' ? 0 : W.obj[k];
    tiles[k * 3 + 2] = W.seed[k];
  }
  const civ = Math.min(255, A.people.filter((p) => p.role === 'civ' && p.state !== 'down').length);
  const sp = SP.map((s) => Math.min(255, A.animals.filter((a) => a.sp === s).length));
  const vk = VK.map((k) => Math.min(255, A.vehicles.filter((v) => v.kind === k && !v.wreck).length));
  const birds = Math.min(255, A.birds.length);
  return new Uint8Array([...head, ...tiles, civ, ...sp, ...vk, birds]);
}

export async function encodeCity(G) {
  const raw = packCity(G);
  if (window.CompressionStream) {
    try {
      return 'z' + b64url(await pipe(raw, new CompressionStream('deflate-raw')));
    } catch (e) {}
  }
  return 'r' + b64url(raw);
}

export async function decodeCity(code) {
  let bytes;
  if (code[0] === 'z') bytes = await pipe(unb64url(code.slice(1)), new DecompressionStream('deflate-raw'));
  else bytes = unb64url(code.slice(1));
  if (bytes[0] !== 2 || bytes[2] !== N) throw new Error('bad city code');
  const style = STYLE_KEYS[bytes[1]] || 'classic';
  let o = 3;
  const tiles = bytes.slice(o, o + N * N * 3);
  o += N * N * 3;
  const civ = bytes[o++];
  const animals = Object.fromEntries(SP.map((s) => [s, bytes[o++] || 0]));
  const vehicles = Object.fromEntries(VK.map((k) => [k, bytes[o++] || 0]));
  const birds = bytes[o++] || 0;
  return { style, tiles, civ, animals, vehicles, birds };
}

export function cityLink(code) {
  return location.origin + location.pathname + '#c=' + code;
}

// ---------- pictures ----------
function drawSky(ctx, w, h, sky) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, sky[0]);
  g.addColorStop(1, sky[1]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}
function rounded(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function loadImg(src) {
  return new Promise((res) => {
    const i = new Image();
    i.onload = () => res(i);
    i.src = src;
  });
}

// one picture with a caption, or "before / after" side by side
export async function makeCard({ shots, labels, sky, title, lines }) {
  const imgs = await Promise.all(shots.map(loadImg));
  const W1 = 900, H1 = Math.round((W1 * imgs[0].height) / imgs[0].width);
  const pad = 28, cap = 110;
  const cw = imgs.length * W1 + (imgs.length + 1) * pad, ch = H1 + pad * 2 + cap;
  const c = document.createElement('canvas');
  c.width = cw;
  c.height = ch;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#16181d';
  ctx.fillRect(0, 0, cw, ch);
  imgs.forEach((img, k) => {
    const x = pad + k * (W1 + pad), y = pad;
    ctx.save();
    rounded(ctx, x, y, W1, H1, 22);
    ctx.clip();
    drawSky(ctx, W1 + x, H1 + y, sky[k] || sky[0]);
    ctx.drawImage(img, x, y, W1, H1);
    ctx.restore();
    if (labels && labels[k]) {
      ctx.font = '600 30px system-ui, -apple-system, Segoe UI, sans-serif';
      const tw = ctx.measureText(labels[k]).width;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      rounded(ctx, x + 18, y + 18, tw + 32, 48, 24);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillText(labels[k], x + 34, y + 52);
    }
  });
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 40px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText(title, pad, H1 + pad * 2 + 46);
  ctx.fillStyle = '#aab3c2';
  ctx.font = '400 26px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText(lines, pad, H1 + pad * 2 + 88);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffd166';
  ctx.font = '600 26px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText('🏙️ ' + t('builtWith'), cw - pad, H1 + pad * 2 + 46);
  ctx.fillStyle = '#7d8594';
  ctx.font = '400 22px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText(location.host + location.pathname, cw - pad, H1 + pad * 2 + 88);
  return c;
}
