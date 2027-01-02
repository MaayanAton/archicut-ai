// Collects the licences of everything that is part of the app: writes src/credits/licences.txt (shown in the "credits and
// licences" window, also offline) and THIRD_PARTY.md. Run after changing a dependency or src/credits/credits.ts:
//   node scripts/licences.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CREDITS, LIBRARIES } from '../src/credits/credits.ts';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const mod = (p) => path.join(root, 'node_modules', p);
const clean = (t) => t.replace(/\r/g, '').split('\n').map((l) => l.trimEnd()).join('\n').trim();
const groups = new Map();
const rows = [];
for (const name of LIBRARIES) {
  const pkg = JSON.parse(fs.readFileSync(path.join(mod(name), 'package.json'), 'utf8'));
  const file = fs.readdirSync(mod(name)).find((f) => /^licen[cs]e(-mit|-ofl)?(\.\w+)?$/i.test(f));
  const author = typeof pkg.author === 'string' ? pkg.author.replace(/\s*[<(].*$/, '') : pkg.author?.name;
  const text = file ? clean(fs.readFileSync(path.join(mod(name), file), 'utf8')) : `${pkg.license} License\n\nCopyright (c) ${author ?? 'the authors'}`;
  const url = (pkg.homepage ?? pkg.repository?.url ?? pkg.repository ?? '').toString().replace(/^git\+/, '').replace(/^github:/, 'https://github.com/').replace(/\.git$/, '').replace(/^([\w-]+\/[\w.-]+)$/, 'https://github.com/$1');
  rows.push({ name, version: pkg.version, licence: pkg.license, url });
  // The same text (Apache 2.0) is printed once for everything under it.
  const key = /Apache License[\s\S]{0,60}Version 2\.0/.test(text.slice(0, 200)) ? 'apache' : text;
  if (!groups.has(key)) groups.set(key, { names: [], text });
  groups.get(key).names.push(`${name} ${pkg.version}`);
}
const works = CREDITS.filter((c) => c.licence.startsWith('Apache'));
if (works.length) groups.get('apache').names.unshift(...works.map((c) => `${c.name} (${c.by})`));

const line = '='.repeat(100);
fs.writeFileSync(path.join(root, 'src/credits/licences.txt'), [...groups.values()].map((g) => `${line}\n${g.names.join(', ')}\n${line}\n\n${g.text}\n`).join('\n'));

const md = ['# Works of others in ArchiCut AI', '', 'Written by `scripts/licences.mjs`; the full licence texts are in [src/credits/licences.txt](src/credits/licences.txt) and in the app (home page, "קרדיטים ורישיונות").', '',
  '## Data, pictures and models', '', '| Work | By | Licence | Changes |', '|---|---|---|---|',
  ...CREDITS.map((c) => `| [${c.name}](${c.url}) | ${c.by} | ${c.licenceUrl ? `[${c.licence}](${c.licenceUrl})` : c.licence} | ${c.changes ?? '—'} |`), '',
  '## Libraries', '', '| Package | Version | Licence |', '|---|---|---|', ...rows.map((r) => `| ${r.url ? `[${r.name}](${r.url})` : r.name} | ${r.version} | ${r.licence} |`), ''];
fs.writeFileSync(path.join(root, 'THIRD_PARTY.md'), md.join('\n'));
console.log(rows.length, 'libraries,', CREDITS.length, 'works,', groups.size, 'licence texts');
