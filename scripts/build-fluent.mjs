#!/usr/bin/env node
/**
 * Rebuild the Fluent Emoji entries in catalog.json. For maintainers only.
 *
 *   git clone --depth 1 -c core.autocrlf=false -c core.longpaths=true https://github.com/microsoft/fluentui-emoji
 *   node scripts/build-fluent.mjs fluentui-emoji
 *
 * The entries are pinned to the commit the clone is on. To rebuild the current
 * ones, check out the commit in `sources.fluent.base` first.
 */

import { execFileSync } from 'node:child_process';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { digest, loadCatalog, plainGlyph, resolveVersion } from './illustrations.mjs';

/** Unicode CLDR, for Korean: Fluent Emoji has English keywords only. Move this to pick up new emoji. */
const CLDR = 'https://raw.githubusercontent.com/unicode-org/cldr-json/7d2b9cb11cec08f4d333ad73209deb3df0711c3b/cldr-json';

const [clone] = process.argv.slice(2);
if (!clone) {
  console.error('usage: build-fluent.mjs <fluentui-emoji clone>');
  process.exit(1);
}
const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));

const korean = new Map();
for (const file of ['cldr-annotations-full/annotations', 'cldr-annotations-derived-full/annotationsDerived']) {
  const res = await fetch(`${CLDR}/${file}/ko/annotations.json`);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${res.url}`);
  const root = await res.json();
  const { annotations } = root.annotations ?? root.annotationsDerived;
  for (const [glyph, entry] of Object.entries(annotations)) {
    // Skin tones have entries of their own, which would tag the yellow picture "검은색".
    if (!/[\u{1f3fb}-\u{1f3ff}]/u.test(glyph)) korean.set(plainGlyph(glyph).toLowerCase(), entry.default ?? []);
  }
}

const NOISE = new Set(['a', 'an', 'and', 'in', 'of', 'on', 'or', 'the', 'to', 'with']);
const wordsOf = (phrases) =>
  phrases.flatMap((p) => p.toLowerCase().split(/[^\p{L}\p{N}]+/u)).filter((w) => w && !NOISE.has(w));
const slug = (name) =>
  name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const commit = execFileSync('git', ['-C', clone, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const source = {
  name: 'Fluent Emoji',
  license: 'MIT',
  licenseUrl: 'https://github.com/microsoft/fluentui-emoji/blob/main/LICENSE',
  credit: 'Fluent Emoji, Copyright (c) Microsoft Corporation, MIT License',
  base: `https://raw.githubusercontent.com/microsoft/fluentui-emoji/${commit}/assets/`,
  // The first style is the default. Only one with a `primary` can take a theme color.
  styles: {
    flat: { folder: 'Flat', suffix: 'flat' },
    color: { folder: 'Color', suffix: 'color' },
    mono: { folder: 'High%20Contrast', suffix: 'high_contrast', primary: 'black', tones: ['#212121', '#1c1c1c'] },
  },
};

const assets = path.join(clone, 'assets');
const items = await Promise.all(
  (await readdir(assets)).sort().map(async (name) => {
    const meta = await readJson(path.join(assets, name, 'metadata.json'));
    // Emoji that come in skin tones keep each in a folder; "Default" is the yellow one.
    const tone = meta.unicodeSkintones ? '/Default' : '';
    const [svg] = await readdir(path.join(assets, name + tone, 'Flat'));
    const file = `${encodeURIComponent(name)}${tone}/{folder}/${svg.replace(/_flat(?=(?:_default)?\.svg$)/, '_{suffix}')}`;
    // From the code points: `glyph` is wrong for one emoji. Lowercase, as queries are (Ⓜ has a small form).
    const points = meta.unicode.split(' ').map((hex) => Number.parseInt(hex, 16));
    const glyph = plainGlyph(String.fromCodePoint(...points)).toLowerCase();
    const id = `fluent/${slug(name)}`;
    const named = new Set(id.split('/')[1].split('-'));
    const tags = [...new Set([glyph, ...wordsOf(meta.keywords), ...wordsOf(korean.get(glyph) ?? [])])];
    const item = { id, kind: 'spot', file, hashes: {}, tags: tags.filter((tag) => !named.has(tag)) };
    for (const style of Object.keys(source.styles)) {
      const { url } = resolveVersion({ item, source }, { style });
      const bytes = await readFile(path.join(assets, decodeURIComponent(url.slice(source.base.length))));
      // Fluent Emoji's files are all LF, so a CRLF came from git on Windows and the hash would match nothing.
      if (bytes.includes('\r\n')) throw new Error(`${id} has CRLF line endings. Clone again with -c core.autocrlf=false.`);
      item.hashes[style] = digest(bytes);
    }
    return item;
  }),
);

const catalog = await loadCatalog();
catalog.sources.fluent = source;
catalog.items = [...catalog.items.filter((item) => !item.id.startsWith('fluent/')), ...items];
const rows = catalog.items.map((item) => `    ${JSON.stringify(item)}`).join(',\n');
const sources = JSON.stringify({ sources: catalog.sources }, null, 2).slice(0, -2);
await writeFile(new URL('./catalog.json', import.meta.url), `${sources},\n  "items": [\n${rows}\n  ]\n}\n`);
console.log(`${items.length} spots at ${commit}`);
