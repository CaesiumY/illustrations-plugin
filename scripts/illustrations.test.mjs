#!/usr/bin/env node
/**
 * Tests for illustrations.mjs. No dependencies, no runner, no network:
 *
 *   node scripts/illustrations.test.mjs
 *
 * Add --online to also fetch every catalogued file and compare its hash.
 *
 * What gets tested, by agreement: the functions illustrations.mjs exports,
 * catalog.json, and the manifests. Ask before testing anywhere else.
 */

import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  assertSvg, decodeUtf8, digest, finish, listColors, loadCatalog, normalizeColor, parseArgs, recolor, resolveOutPath,
  resolveVersion, searchCatalog, shadeFor, swapColors, VERSION,
} from './illustrations.mjs';

let pass = 0;
let fail = 0;
const eq = (label, got, want) => {
  if (got === want) pass += 1;
  else {
    fail += 1;
    console.log(`FAIL  ${label}\n        got  ${got}\n        want ${want}`);
  }
};
const code = async (label, want, fn) => {
  let got = 'no throw';
  try {
    await fn();
  } catch (err) {
    got = err.code;
  }
  eq(label, got, want);
};
const color = (input) => normalizeColor(input).color;

// --- color -----------------------------------------------------------------
eq('percent rgb', color('rgb(50% 20% 90%)'), '#8033e6');
eq('rgb clamps', color('rgb(300 -10 0)'), '#ff0000');
eq('shadcn bare hsl', color('214 92% 58%'), '#3187f6');
eq('hsl saturation clamps', color('hsl(214 200% 58%)'), '#2986ff');
eq('negative hue wraps', color('hsl(-120 100% 50%)'), color('hsl(240 100% 50%)'));
eq('turn', color('hsl(0.5turn 100% 50%)'), '#00ffff');
eq('grad is not rad', color('hsl(200grad 100% 50%)'), '#00ffff');
eq('oklch white', color('oklch(1 0 0)'), '#ffffff');
eq('oklch red', color('oklch(0.62796 0.25768 29.234)'), '#ff0000');
eq('oklch percent lightness', color('oklch(62.796% 0.25768 29.234)'), '#ff0000');
eq('short hex expands', color('#abc'), '#aabbcc');
eq('alpha is dropped aloud', normalizeColor('#aabbcc80').note.includes('alpha dropped'), true);
eq('hsla alpha is dropped aloud', normalizeColor('hsla(214 92% 58% / 0.5)').note.includes('alpha dropped'), true);
for (const bad of ['#12345', '#1234567', 'hsl(5px 100% 50%)', 'var(--primary)', 'lab(50 0 0)', 'constructor(1 2 3)', '']) {
  await code(`rejects "${bad}"`, 1, () => normalizeColor(bad));
}

// --- recolor ---------------------------------------------------------------
const catalog = await loadCatalog();
const { flowbite, highlights } = catalog.sources;
eq('8-digit hex left alone', swapColors('<svg fill="#6c63ff80"/>', { '#6c63ff': '#000000' }).count, 0);
eq('either case', swapColors('<svg fill="#6C63FF"/>', { '#6c63ff': '#000000' }).count, 1);
eq('short hex is the same color', swapColors('<svg fill="#36F"/><a fill="#3366ff"/>', { '#3366ff': '#000000' }).count, 2);
eq('references are not colors', swapColors('<a fill="url(#abc)"/><use href="#abc"/>', { '#aabbcc': '#000000' }).count, 0);
eq('named and rgb() accents', swapColors('<a fill="red"/><style>.b{fill:rgb(1, 2, 3)}</style><text>red</text>',
  { red: '#000000', 'rgb(1, 2, 3)': '#000000' }).count, 2);
// Browsers use the last declaration, so a surviving twin keeps the old color on screen.
eq('figma display-p3 twin goes with its color',
  swapColors('<a fill="#6C63FF" style="fill:#6C63FF;fill:color(display-p3 0.4 0.3 1);fill-opacity:1"/>', { '#6c63ff': '#ff0000' }).svg,
  '<a fill="#ff0000" style="fill:#ff0000;fill-opacity:1"/>');
eq('other display-p3 colors stay', swapColors('<a style="fill:#111111;fill:color(display-p3 0 0 0)"/>', { '#6c63ff': '#ff0000' }).svg,
  '<a style="fill:#111111;fill:color(display-p3 0 0 0)"/>');
eq('entities are not colors', listColors('<text>Caf&#233;</text>').length, 0);
eq('every form is listed', listColors('<a fill="#f50"/><a fill="#FF5500"/><a stroke="red" fill="none"/>').join(' '), '#ff5500,2 red,1');
eq('one pass', swapColors('<a fill="#111111"/><a fill="#222222"/>', { '#111111': '#222222', '#222222': '#333333' }).svg,
  '<a fill="#222222"/><a fill="#333333"/>');
eq('primary maps to the color itself', shadeFor('#2563eb', '#2563eb', '#e11d48'), '#e11d48');
eq('light tone keeps light', shadeFor('#ffffff', '#2563eb', '#e11d48'), '#ffffff');
eq('black tone keeps black', shadeFor('#000000', '#2563eb', '#e11d48'), '#000000');
const fb = recolor('<svg><a fill="#2563EB"/><a stop-color="#D6E2FB"/><a fill="#FDBA8C"/></svg>', flowbite, '#e11d48');
eq('flowbite recolors the whole accent family', fb.count, 2);
eq('flowbite keeps skin tones', fb.svg.includes('#FDBA8C'), true);
eq('flowbite leaves no blue', /#2563eb|#d6e2fb/i.test(fb.svg), false);
eq('marks take currentColor in both inks', recolor('<svg><a fill="black"/><a fill="#4633FF"/></svg>', highlights, 'currentColor').svg,
  '<svg><a fill="currentColor"/><a fill="currentColor"/></svg>');
eq('"black" in text is not a color', recolor('<svg><text>black</text></svg>', highlights, '#ff0000').count, 0);

const { fluent } = catalog.sources;
const rocket = { item: catalog.items.find((i) => i.id === 'fluent/rocket'), source: fluent };
const mono = resolveVersion(rocket, { style: 'mono' });
eq('a mono spot takes the theme color and keeps its white', recolor('<svg><a fill="#212121"/><a fill="white"/></svg>', mono.palette, '#e11d48').svg,
  '<svg><a fill="#e11d48"/><a fill="white"/></svg>');
const kept = recolor('<svg><a fill="#212121"/></svg>', resolveVersion(rocket, {}).palette, '#e11d48');
eq('a multicolor spot keeps its own colors', `${kept.count} ${kept.svg}`, '0 <svg><a fill="#212121"/></svg>');

// --- versions --------------------------------------------------------------
eq('a spot is flat unless asked', resolveVersion(rocket, {}).url.endsWith('/assets/Rocket/Flat/rocket_flat.svg'), true);
eq('a style picks its own file', mono.url.endsWith('/assets/Rocket/High%20Contrast/rocket_high_contrast.svg'), true);
eq('spot urls are pinned to a commit', /\/fluentui-emoji\/[0-9a-f]{40}\/assets\//.test(mono.url), true);
eq('styles do not overwrite each other', ['flat', 'color', 'mono'].map((style) => resolveVersion(rocket, { style }).filename).join(),
  'rocket.svg,rocket-color.svg,rocket-mono.svg');
const cart = { item: catalog.items.find((i) => i.id === 'flowbite/woman-shopping-cart'), source: flowbite };
eq('a dark version has its own name', resolveVersion(cart, { dark: true }).filename, 'woman-shopping-cart-dark.svg');
await code('unknown style', 1, () => resolveVersion(rocket, { style: 'neon' }));
await code('a scene has no styles', 1, () => resolveVersion(cart, { style: 'mono' }));
await code('a spot has no dark version', 3, () => resolveVersion(rocket, { dark: true }));

// --- svg -------------------------------------------------------------------
await code('html with an inline logo is not an svg', 3, () => assertSvg('<html><svg></svg></html>', 't'));
await code('namespaced root is rejected', 3, () => assertSvg('<svg:svg/>', 't'));
assertSvg('<?xml version="1.0"?>\n<!-- a - b -->\n<!DOCTYPE svg [ <!ENTITY x "y"> ]>\n<svg/>', 't');
{
  const started = Date.now();
  await code('sibling comments do not backtrack', 3, () => assertSvg(`${'<!-- a -->'.repeat(40)}<html>`, 't'));
  eq('…and stay fast', Date.now() - started < 500, true);
}
const done = finish('<?xml version="1.0"?>\n<svg class="h-40" aria-hidden="true" width="1"><title>Character/x</title><path class="keep"/></svg>', flowbite);
eq('credit follows the xml declaration', done.startsWith('<?xml version="1.0"?>\n<!--! Flowbite Illustrations, Copyright (c) 2025 Themesberg, MIT License | https://'), true);
eq('site-only root attributes and title dropped', done.endsWith('<svg width="1"><path class="keep"/></svg>'), true);
assertSvg(done, 'finished svg');

// --- search ----------------------------------------------------------------
const ids = (q, opts) => searchCatalog(catalog.items, q, opts).map((r) => r.item.id);
eq('english', ids('login').includes('flowbite/authentication-form-fields'), true);
eq('korean', ids('장바구니')[0].startsWith('flowbite/'), true);
// The expected item sits deep in the catalog, so an unranked list fails this.
eq('full matches rank first', ids('delivery boxes', { kind: 'scene' })[0], 'flowbite/woman-scooter-transporting');
eq('hyphens are optional', ['sign-up', 'e-commerce', 'real-estate', 'arrow-13'].every((q) => !searchCatalog(catalog.items, q)[0].partial), true);
for (const [one, many] of [['selfie', 'selfies'], ['party', 'parties'], ['delivery', 'deliveries'], ['holiday', 'holidays']]) {
  eq(`${many} finds what ${one} finds`, ids(many).join(), ids(one).join());
}
eq('"news" is not "new"', ids('news', { kind: 'scene' }).length, 0);
eq('"notes" is not "not"', ids('notes').some((id) => id.includes('404')), false);
eq('"bus" is not "burst"', ids('bus', { kind: 'mark' }).length, 0);
eq('a prefix is only partial', searchCatalog(catalog.items, 'planes', { kind: 'scene' }).every((r) => r.partial), true);
eq('partial matches are marked', searchCatalog(catalog.items, 'hospital login')[0].partial, true);
eq('"art" does not find "cart"', ids('art').includes('flowbite/woman-shopping-cart'), false);
eq('no hit is empty', ids('hospital', { kind: 'scene' }).length, 0);
for (const word of ['arrow', 'circle', 'underline', 'star', 'box']) {
  const plural = word === 'box' ? 'boxes' : `${word}s`;
  eq(`${plural} finds every ${word}`, ids(word).every((id) => ids(plural).includes(id)), true);
}
eq('kind filter', ids('화살표', { kind: 'scene' }).length, 0);
eq('direction', ids('left arrow').slice(0, 3).sort().join(), 'highlights/arrow-2,highlights/arrow-3,highlights/arrow-9');

const spots = (q) => ids(q, { kind: 'spot' });
eq('a spot by english name', spots('rocket')[0], 'fluent/rocket');
eq('a spot by korean name', spots('자물쇠').includes('fluent/locked'), true);
eq('a spot by its glyph', spots('🚀')[0], 'fluent/rocket');
eq('a glyph typed with a variation selector', spots('❤️')[0], 'fluent/red-heart');
eq('a glyph typed with a skin tone', spots('👋🏽')[0], 'fluent/waving-hand');
eq('spots stay out of scene searches', ids('rocket', { kind: 'scene' }).some((id) => id.startsWith('fluent/')), false);
eq('a glyph that is a letter', spots('Ⓜ️')[0], 'fluent/circled-m');
eq('a glyph that faces the other way', spots('👩‍🦼‍➡️')[0], 'fluent/woman-in-motorized-wheelchair-facing-right');
eq('yellow hands are not tagged as another skin tone', spots('검은색').includes('fluent/waving-hand'), false);
const kinds = searchCatalog(catalog.items, '여자 쇼핑').map((r) => r.item.kind);
eq('spots never push a scene down', kinds.includes('spot') && kinds.lastIndexOf('scene') < kinds.indexOf('spot'), true);

// A lossy decode would replace the byte and write that over the user's file.
await code('non-utf8 svg is refused', 3, () => decodeUtf8(Buffer.from([0x63, 0x61, 0x66, 0xe9]), 't'));
eq('bom survives', decodeUtf8(Buffer.from('\uFEFF<svg/>'), 't'), '\uFEFF<svg/>');

// --- arguments and files ---------------------------------------------------
await code('unknown flag', 1, () => parseArgs(['--colour', 'red'], ['color'], []));
await code('missing value', 1, () => parseArgs(['--color', '--dark'], ['color'], ['dark']));
eq('inline value', parseArgs(['--color=#fff'], ['color'], []).color, '#fff');
const dir = await mkdtemp(path.join(tmpdir(), 'ill-'));
try {
  await writeFile(path.join(dir, 'hero.png'), 'x');
  await mkdir(path.join(dir, 'v1.0'));
  await code('refuses to replace a non-svg', 1, () => resolveOutPath(path.join(dir, 'hero.png'), 'a.svg'));
  await code('another image format is not a directory', 1, () => resolveOutPath(path.join(dir, 'new.png'), 'a.svg'));
  eq('dotted directory', await resolveOutPath(path.join(dir, 'v1.0'), 'a.svg'), path.join(dir, 'v1.0', 'a.svg'));
  eq('new directory', await resolveOutPath(path.join(dir, 'new'), 'a.svg'), path.join(dir, 'new', 'a.svg'));
  eq('svg file', await resolveOutPath(path.join(dir, 'b.svg'), 'a.svg'), path.join(dir, 'b.svg'));
} finally {
  await rm(dir, { recursive: true });
}

// --- catalog ---------------------------------------------------------------
/** Every file of an item: its styles, or its light and dark versions. */
const versionsOf = (item) => {
  const source = catalog.sources[item.id.split('/')[0]];
  const options = source.styles ? Object.keys(source.styles).map((style) => ({ style })) : [{}, ...(item.darkFile ? [{ dark: true }] : [])];
  return options.map((option) => ({ source, ...resolveVersion({ item, source }, option) }));
};
eq('ids are unique', new Set(catalog.items.map((i) => i.id)).size, catalog.items.length);
eq('every item is complete', catalog.items.every((i) =>
  catalog.sources[i.id.split('/')[0]] && ['scene', 'mark', 'spot'].includes(i.kind) && i.file &&
  versionsOf(i).every(({ hash }) => /^[0-9a-f]{32}$/.test(hash)) && Boolean(i.darkFile) === Boolean(i.darkHash) && i.tags.length > 1), true);
eq('every item has a korean tag', catalog.items.every((i) => i.tags.some((t) => /[가-힣]/.test(t))), true);
// Over every spot, because a wrong glyph or tag is one bad row that no example would hit.
const spotItems = catalog.items.filter((i) => i.kind === 'spot');
const lost = spotItems.filter((i) => {
  const [glyph] = i.tags;
  // Only a tag that starts with the glyph can match it. Searching all the others takes 13 seconds.
  const rivals = spotItems.filter((other) => other.tags.some((tag) => tag.startsWith(glyph)));
  return searchCatalog(rivals, glyph)[0]?.item !== i;
});
eq('every spot is the first hit for its own glyph', lost.map((i) => i.id).join(), '');
const toned = spotItems.filter((i) => i.tags.includes('피부') && i.tags.includes('검은색'));
eq('no spot is tagged as a skin tone it does not have', toned.map((i) => i.id).join(), '');
eq('unDraw is not a source', JSON.stringify(catalog).toLowerCase().includes('undraw'), false);

// --- manifests -------------------------------------------------------------
const manifest = async (file) => JSON.parse(await readFile(new URL(`../${file}`, import.meta.url), 'utf8'));
const marketplace = await manifest('.claude-plugin/marketplace.json');
const versions = {
  'marketplace.json metadata': marketplace.metadata.version,
  'marketplace.json plugin': marketplace.plugins[0].version,
};
for (const file of ['.claude-plugin/plugin.json', 'plugin.json', 'gemini-extension.json']) {
  versions[file] = (await manifest(file)).version;
}
for (const [where, version] of Object.entries(versions)) eq(`${where} has the CLI's version`, version, VERSION);

if (process.argv.includes('--online')) {
  const files = catalog.items.flatMap(versionsOf);
  let next = 0;
  await Promise.all(Array.from({ length: 24 }, async () => {
    while (next < files.length) {
      const { url, hash, source, palette } = files[next++];
      const res = await fetch(url);
      const bytes = Buffer.from(await res.arrayBuffer());
      eq(url, digest(bytes), hash);
      const svg = finish(bytes.toString('utf8'), source);
      // An embedded bitmap keeps its own colors, so the artwork cannot be themed.
      eq(`no bitmap: ${url}`, svg.includes('<image'), false);
      if (palette.primary) eq(`accent found: ${url}`, recolor(svg, palette, '#e11d48').count > 0, true);
    }
  }));
}

console.log(`${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;
