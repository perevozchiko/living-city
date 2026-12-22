// Quick checks that run in CI: every script parses, and the page lists only files that exist.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const dir = new URL('../web/js/', import.meta.url).pathname;
let n = 0;
for (const f of readdirSync(dir)) {
  if (!f.endsWith('.js')) continue;
  execFileSync(process.execPath, ['--check', dir + f]);
  n++;
}
const html = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
for (const m of html.matchAll(/(?:src|href)="([^"#:]+)"/g)) {
  const p = new URL('../web/' + m[1], import.meta.url).pathname;
  if (!existsSync(p)) throw new Error('missing file referenced by index.html: ' + m[1]);
}
for (const f of readdirSync(dir)) {
  if (!f.endsWith('.js')) continue;
  const src = readFileSync(dir + f, 'utf8');
  for (const m of src.matchAll(/from '(\.[^']+)'/g)) {
    if (!existsSync(new URL(m[1], 'file://' + dir + f).pathname)) throw new Error(`${f} imports missing ${m[1]}`);
  }
}
console.log(`ok: ${n} scripts parse, all files present`);
