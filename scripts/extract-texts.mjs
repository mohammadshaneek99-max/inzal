// Collects every Arabic text written in the app's code into public/texts.json, so the admin can
// search for any text and replace it from the panel. Run before each web build.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const roots = ['app', 'src'];
const skip = /(^|\/)(mock\.ts|textCatalog|__tests__)/;
const files = [];
const walk = (d) => readdirSync(d).forEach((n) => {
  const p = join(d, n);
  if (statSync(p).isDirectory()) walk(p);
  else if (/\.(tsx?|json)$/.test(n) && !skip.test(p)) files.push(p);
});
roots.forEach(walk);

const arabic = /[؀-ۿ]/;
const found = new Map();
const add = (raw, file) => {
  let t = raw.replace(/\$\{[^}]*\}/g, '…').replace(/\\u206[69]|\\u2068/g, '').replace(/\\n/g, ' ').replace(/\s+/g, ' ').trim();
  t = t.replace(/[⁦-⁩]/g, '');
  if (!arabic.test(t) || t.length < 2 || t.length > 400) return;
  const where = file.replace(/^(app|src)\//, '');
  const e = found.get(t) ?? { t, n: 0, f: new Set() };
  e.n += 1; e.f.add(where); found.set(t, e);
};
for (const f of files) {
  const s = readFileSync(f, 'utf8');
  // Code comments are not shown to people.
  const code = s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
  for (const m of code.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)) add(m[1] ?? m[2] ?? m[3] ?? '', f);
  // Text written straight between tags: <Label>نص</Label>
  for (const m of code.matchAll(/>\s*([^<>{}\n]*[؀-ۿ][^<>{}\n]*)\s*</g)) add(m[1], f);
}
const out = [...found.values()].sort((a, b) => b.n - a.n || a.t.localeCompare(b.t, 'ar'))
  .map((e) => ({ t: e.t, n: e.n, f: [...e.f].slice(0, 3) }));
writeFileSync('public/texts.json', JSON.stringify({ updated: new Date().toISOString(), texts: out }));
console.log(`texts: ${out.length}`);
