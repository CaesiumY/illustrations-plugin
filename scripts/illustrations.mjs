#!/usr/bin/env node
/**
 * illustrations.mjs: find, preview, save and recolor openly licensed SVG artwork.
 *
 * Zero dependencies, Node 18+. The catalog beside this file holds names, search
 * terms and URLs only; artwork is fetched one file at a time, when asked for.
 *
 * Exit codes:
 *   0  success
 *   1  usage error
 *   2  network or HTTP error
 *   3  nothing matched, or a file is not what the catalog recorded
 *   4  could not write the output file
 */

import { createHash } from 'node:crypto';
import { mkdir, readFile, realpath, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const VERSION = '1.0.0';
const UA = `illustrations-plugin/${VERSION}`;
const MAX_LIMIT = 50;
const MAX_PREVIEW = 12;
const UNDRAW_PRIMARY = '#6c63ff';

class CliError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

const loadCatalog = async () =>
  JSON.parse(await readFile(new URL('./catalog.json', import.meta.url), 'utf8'));

// ---------------------------------------------------------------------------
// Color
// ---------------------------------------------------------------------------

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

const toHex = (...channels) =>
  `#${channels.map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('')}`;

const channelsOf = (hex) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));

function hslToHex(h, s, l) {
  // CSS clamps out-of-range saturation and lightness rather than erroring.
  const sat = clamp(s, 0, 100) / 100;
  const lum = clamp(l, 0, 100) / 100;
  const a = sat * Math.min(lum, 1 - lum);
  const k = (n) => (((n + h / 30) % 12) + 12) % 12;
  const f = (n) => (lum - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))) * 255;
  return toHex(f(0), f(8), f(4));
}

/** OKLab to sRGB (Björn Ottosson's matrices). Out-of-gamut channels are clipped. */
function oklabToHex(L, a, b) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const gamma = (v) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
  return toHex(
    gamma(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    gamma(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    gamma(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  );
}

const NUMBER = /^[-+]?(?:\d+\.?\d*|\.\d+)$/;

/** A number, or a percentage of `full`. Any other unit yields NaN. */
function parseNumber(token = '', full = 100) {
  if (token.endsWith('%')) {
    const n = token.slice(0, -1);
    return NUMBER.test(n) ? (Number(n) / 100) * full : NaN;
  }
  return NUMBER.test(token) ? Number(token) : NaN;
}

/** Degrees from a CSS <angle>. Unknown units yield NaN rather than a wrong hue. */
function parseAngle(token = '') {
  const [, n, unit] = token.match(/^([-+]?[\d.]+)([a-z]*)$/i) ?? [];
  const scale = { '': 1, deg: 1, grad: 0.9, rad: 180 / Math.PI, turn: 360 }[unit?.toLowerCase()];
  return NUMBER.test(n ?? '') && scale ? Number(n) * scale : NaN;
}

/**
 * Read a color in whatever form stylesheets store it, and return it as 6-digit hex.
 *
 * Always hex, because Flowbite's shades are computed from the channels and some
 * SVG renderers ignore CSS Color 4. Returns { color, note }.
 */
function normalizeColor(input) {
  const raw = String(input).trim();
  const done = (color, dropped) => ({
    color,
    note: color === raw.toLowerCase() ? '' : `${raw} -> ${color}${dropped ? ' (alpha dropped)' : ''}`,
  });

  const hex = raw.match(/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i)?.[1].toLowerCase();
  if (hex) {
    const short = hex.length < 6;
    const full = short ? [...hex].map((c) => c + c).join('') : hex;
    return done(`#${full.slice(0, 6)}`, full.length === 8);
  }

  const fn = raw.match(/^([a-z]+)\(([^()]*)\)$/i);
  const tokens = (fn ? fn[2] : raw).split(/[\s,/]+/).filter(Boolean);
  // shadcn/ui stores bare channels: `--primary: 214 92% 58%`.
  const bareHsl = !fn && /^\S+\s+[\d.]+%\s+[\d.]+%(\s*\/.*)?$/.test(raw);
  const name = bareHsl ? 'hsl' : fn?.[1].toLowerCase().replace(/^(rgb|hsl)a$/, '$1');
  const [x, y, z] = tokens;

  const readers = {
    hsl: () => [[parseAngle(x), parseNumber(y), parseNumber(z)], hslToHex],
    rgb: () => [[x, y, z].map((t) => parseNumber(t, 255)), toHex],
    oklab: () => [[parseNumber(x, 1), parseNumber(y, 0.4), parseNumber(z, 0.4)], oklabToHex],
    oklch: () => [
      [parseNumber(x, 1), parseNumber(y, 0.4), parseAngle(z)],
      (L, C, h) => {
        const rad = (h * Math.PI) / 180;
        return oklabToHex(L, C * Math.cos(rad), C * Math.sin(rad));
      },
    ],
  };
  if (Object.hasOwn(readers, name ?? '')) {
    const [values, convert] = readers[name]();
    if (values.every(Number.isFinite)) return done(convert(...values), tokens.length > 3);
  }
  throw new CliError(
    `Could not read --color "${raw}".\n` +
      '  Accepted: #3b82f6 | "214 92% 58%" | hsl(...) | rgb(...) | oklch(...) | oklab(...)',
    1,
  );
}

const lightness = (hex) => {
  const c = channelsOf(hex);
  return (Math.max(...c) + Math.min(...c)) / 510;
};

/**
 * The new color for one tone of an artwork's accent family.
 *
 * A tone is stored as its distance from the primary toward white or black, and
 * that distance is reapplied to the new color. Replacing the primary alone
 * leaves the original hue showing in gradients and backgrounds.
 */
function shadeFor(tone, primary, color) {
  const from = lightness(primary);
  const to = lightness(tone);
  const target = to > from ? 255 : 0;
  const amount = to > from ? (to - from) / (1 - from) : (from - to) / from;
  return toHex(...channelsOf(color).map((c) => c + (target - c) * amount));
}

/**
 * Swap color literals. `map` is { literal: replacement }. Returns { svg, count }.
 *
 * One pass, so a replacement that happens to equal another literal is not
 * replaced again. The trailing guard keeps `#6c63ff` off the front of an
 * 8-digit `#6c63ff80`. Named colors match only as a whole attribute value.
 */
function swapColors(svg, map) {
  const hexes = Object.keys(map).filter((k) => k.startsWith('#'));
  const names = Object.keys(map).filter((k) => !k.startsWith('#'));
  const parts = [];
  if (hexes.length) parts.push(`(?:${hexes.join('|')})(?![0-9a-f])`);
  if (names.length) parts.push(`(?<=(?:fill|stroke|stop-color)=")(?:${names.join('|')})(?=")`);
  let count = 0;
  const out = svg.replace(new RegExp(parts.join('|'), 'gi'), (hit) => {
    count += 1;
    return map[hit.toLowerCase()];
  });
  return { svg: out, count };
}

/** Recolor catalog artwork. Highlights is single-color, so every tone becomes `color`. */
function recolor(svg, source, color) {
  const flat = !source.primary.startsWith('#');
  const map = { [source.primary]: color };
  for (const tone of source.tones) map[tone] = flat ? color : shadeFor(tone, source.primary, color);
  return swapColors(svg, map);
}

// ---------------------------------------------------------------------------
// SVG
// ---------------------------------------------------------------------------

/**
 * Anchored to the document root: an unanchored `<svg` also matches the inline
 * logo of an HTML error page. The comment body avoids a lazy dot, which
 * backtracks exponentially across sibling comments.
 */
const ROOT_SVG =
  /^\uFEFF?\s*(?:<\?xml[^>]*\?>\s*|<!DOCTYPE(?:[^>[]|\[[^\]]*\])*>\s*|<!--(?:[^-]|-(?!->))*-->\s*)*<svg(?=[\s/>])/i;

function assertSvg(text, label) {
  if (!ROOT_SVG.test(text)) throw new CliError(`${label} is not an SVG.`, 3);
}

/**
 * Credit the artwork and drop what the source site added for its own pages:
 * layout classes on the root, and a <title> that browsers show as a tooltip.
 *
 * `<!--!` is the marker SVGO and other minifiers keep. MIT needs that notice to
 * survive a build, so it is not decoration.
 */
function finish(svg, source) {
  assertSvg(svg, source.name);
  const at = svg.match(ROOT_SVG)[0].length - '<svg'.length;
  const root = svg
    .slice(at)
    .replace(/^<svg[^>]*>/i, (tag) => tag.replace(/\s(?:class|aria-hidden)="[^"]*"/g, ''))
    .replace(/\s*<(title|desc)>[^<]*<\/\1>/g, '');
  return `${svg.slice(0, at)}<!--! ${source.credit} | ${source.licenseUrl} -->\n${root}`;
}

// ---------------------------------------------------------------------------
// Catalog
// ---------------------------------------------------------------------------

/** "arrows" and "boxes" have to find "arrow" and "box". */
const singulars = (word) => [word, word.replace(/s$/, ''), word.replace(/es$/, '')];

/** Rank items by how many query words they match, then by how exactly. */
function searchCatalog(items, query, { kind, source } = {}) {
  const words = query.toLowerCase().split(/[\s,]+/).filter(Boolean);
  const scored = [];
  for (const item of items) {
    if (kind && item.kind !== kind) continue;
    if (source && !item.id.startsWith(`${source}/`)) continue;
    const terms = [...item.id.split('/')[1].split('-'), ...item.tags];
    let hits = 0;
    let score = 0;
    for (const word of words) {
      const forms = singulars(word);
      const exact = terms.some((t) => forms.includes(t));
      // Prefixes only: a substring test finds "art" in "cart". Single letters
      // and digits must match whole, or "4" finds every numbered mark.
      if (!exact && !(word.length > 1 && terms.some((t) => forms.some((f) => f.length > 1 && t.startsWith(f))))) continue;
      hits += 1;
      score += exact ? 3 : 1;
    }
    if (hits) scored.push({ item, hits, score });
  }
  return scored
    .sort((a, b) => b.hits - a.hits || b.score - a.score)
    .map(({ item, hits }) => ({ item, partial: hits < words.length }));
}

function findItem(catalog, id) {
  const item = catalog.items.find((i) => i.id === id);
  if (!item) throw new CliError(`No artwork with id "${id}". Use an id from \`search\`.`, 3);
  return { item, source: catalog.sources[id.split('/')[0]] };
}

const digest = (bytes) => createHash('sha256').update(bytes).digest('hex').slice(0, 32);

/**
 * Fetch one file and check it against the recorded hash. Two of the hosts are
 * plain CDNs that can change under us, and this lands in the user's codebase.
 */
async function fetchArtwork({ item, source }, dark) {
  if (dark && !item.darkFile) throw new CliError(`${item.id} has no dark version.`, 3);
  const url = source.base + (dark ? item.darkFile : item.file);
  let bytes;
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    bytes = Buffer.from(await res.arrayBuffer());
  } catch (cause) {
    throw new CliError(`Could not fetch ${url}\n  ${cause.message}`, 2);
  }
  if (digest(bytes) !== (dark ? item.darkHash : item.hash)) {
    throw new CliError(`${url} has changed since it was catalogued, so it was not used.`, 3);
  }
  return bytes.toString('utf8');
}

// ---------------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------------

/** Refuse other encodings: a lossy decode would be written back over the user's file. */
function decodeUtf8(bytes, label) {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new CliError(`${label} is not UTF-8, so it was left alone.`, 3);
  }
}

/** `--out` is a file when it ends in .svg, and a directory otherwise. */
async function resolveOutPath(out, filename) {
  const existing = await stat(out).catch(() => null);
  const isFile = /\.svg$/i.test(out);
  if (!existing && /\.(?:png|jpe?g|gif|webp|avif)$/i.test(out)) {
    throw new CliError(`${out} names another image format. Artwork is saved as .svg.`, 1);
  }
  if (existing && !existing.isDirectory() && !isFile) {
    throw new CliError(`${out} exists and is not an .svg, so it was left alone.`, 1);
  }
  return existing?.isDirectory() || !isFile ? path.join(out, filename) : out;
}

async function save(file, text) {
  try {
    await mkdir(path.dirname(path.resolve(file)), { recursive: true });
    await writeFile(file, text, 'utf8');
  } catch (cause) {
    throw new CliError(`Could not write ${file}\n  ${cause.message}`, 4);
  }
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

const say = (line = '') => process.stdout.write(`${line}\n`);

async function cmdSearch({ _: words, limit = '8', kind, source, json }) {
  const query = words.join(' ').trim();
  if (!query) throw new CliError('search needs a query, e.g. search "login"', 1);
  if (!/^[1-9]\d*$/.test(limit) || Number(limit) > MAX_LIMIT) {
    throw new CliError(`--limit must be 1 to ${MAX_LIMIT}, got "${limit}".`, 1);
  }
  const catalog = await loadCatalog();
  if (kind !== undefined && !['scene', 'mark'].includes(kind)) {
    throw new CliError('--kind must be "scene" or "mark".', 1);
  }
  if (source !== undefined && !Object.hasOwn(catalog.sources, source)) {
    throw new CliError(`--source must be one of: ${Object.keys(catalog.sources).join(', ')}`, 1);
  }
  const results = searchCatalog(catalog.items, query, { kind, source }).slice(0, Number(limit));
  if (!results.length) throw new CliError(`Nothing matched "${query}".`, 3);
  if (json) {
    const rows = results.map(({ item, partial }) => ({
      id: item.id,
      kind: item.kind,
      tags: item.tags,
      dark: Boolean(item.darkFile),
      partial,
    }));
    say(JSON.stringify(rows, null, 2));
    return;
  }
  for (const { item, partial } of results) {
    const flags = [item.darkFile && 'dark version', partial && 'partial match'].filter(Boolean);
    say(`${item.id}${flags.length ? `  [${flags.join(', ')}]` : ''}\n    ${item.tags.join(', ')}`);
  }
}

async function cmdPreview({ _: ids, color, out, dark }) {
  if (!ids.length || ids.length > MAX_PREVIEW) {
    throw new CliError(`preview takes 1 to ${MAX_PREVIEW} ids from \`search\`.`, 1);
  }
  const file = out ?? path.join(tmpdir(), 'illustrations-preview.html');
  if (!/\.html$/i.test(file)) throw new CliError('preview --out must end in .html', 1);
  const accent = color === undefined ? null : normalizeColor(color);
  const catalog = await loadCatalog();
  const found = ids.map((id) => findItem(catalog, id));
  const cells = await Promise.all(
    found.map(async (entry, i) => {
      const useDark = dark && Boolean(entry.item.darkFile);
      let svg = finish(await fetchArtwork(entry, useDark), entry.source);
      if (accent) svg = recolor(svg, entry.source, accent.color).svg;
      const uri = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
      const { name, license } = entry.source;
      const note = dark && !useDark ? '<br>No dark version' : '';
      return `<figure><div${useDark ? ' class="dark"' : ''}><img src="${uri}" alt=""></div><figcaption><b>${i + 1}. ${entry.item.id.split('/')[1]}</b><br>${name}, ${license}${note}</figcaption></figure>`;
    }),
  );
  await save(
    file,
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Illustration candidates</title>
<style>body{font:15px/1.5 system-ui,sans-serif;color:#1f2937;background:#fff;margin:24px;display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:20px}figure{margin:0}div{height:200px;padding:16px;background:#f3f4f6;border-radius:8px}.dark{background:#111827}img{width:100%;height:100%;object-fit:contain}figcaption{margin-top:6px;overflow-wrap:anywhere}</style>
${cells.join('\n')}
</html>
`,
  );
  say(`Preview ${path.resolve(file)}`);
}

async function cmdGet({ _: ids, out, color, dark }) {
  if (ids.length !== 1 || !out) {
    throw new CliError('get takes one id and a destination: get <id> --out <path>', 1);
  }
  const accent = color === undefined ? null : normalizeColor(color);
  const entry = findItem(await loadCatalog(), ids[0]);
  const { item, source } = entry;
  const target = await resolveOutPath(out, `${item.id.split('/')[1]}${dark ? '-dark' : ''}.svg`);

  let svg = finish(await fetchArtwork(entry, dark), source);
  // Marks default to currentColor so they follow the text beside them.
  const applied = accent?.color ?? (item.kind === 'mark' ? 'currentColor' : null);
  let count = 0;
  if (applied) ({ svg, count } = recolor(svg, source, applied));
  await save(target, svg);

  say(`Saved ${target}`);
  if (accent) {
    say(count ? `Recolored to ${accent.color} (${count} places)` : 'No accent color found, so nothing was recolored.');
    if (accent.note) say(`  ${accent.note}`);
  } else if (applied) {
    say('Uses currentColor: inline the SVG to inherit the text color. In an <img> or CSS background it renders black, so pass --color there.');
  }
  say(`Credit: ${source.credit}`);
}

async function cmdRecolor({ _: files, color, from = UNDRAW_PRIMARY, out }) {
  if (files.length !== 1 || !color) {
    throw new CliError('recolor takes one file and a color: recolor <file.svg> --color <color> [--from <hex>]', 1);
  }
  const [file] = files;
  const bytes = await readFile(file).catch(() => {
    throw new CliError(`Could not read ${file}`, 1);
  });
  const svg = decodeUtf8(bytes, file);
  assertSvg(svg, file);
  if (!/^#[0-9a-f]{6}$/i.test(from)) throw new CliError('--from must be a 6-digit hex color.', 1);
  const accent = normalizeColor(color);
  const result = swapColors(svg, { [from.toLowerCase()]: accent.color });
  if (!result.count) {
    const tally = {};
    for (const [hit] of svg.matchAll(/#[0-9a-f]{6}(?![0-9a-f])/gi)) {
      tally[hit.toLowerCase()] = (tally[hit.toLowerCase()] ?? 0) + 1;
    }
    const top = Object.entries(tally).sort((a, b) => b[1] - a[1]).slice(0, 8);
    throw new CliError(
      `${file} has no ${from}, so it was left alone. Pass its accent with --from.\n` +
        `  Colors in the file: ${top.map(([hex, n]) => `${hex} (${n}x)`).join(', ') || 'none in hex'}`,
      3,
    );
  }
  const target = out ? await resolveOutPath(out, path.basename(file)) : file;
  await save(target, result.svg);
  say(`Saved ${target}\nRecolored ${from} to ${accent.color} (${result.count} places)`);
}

const USAGE = `illustrations: openly licensed SVG artwork for your project

  search <words> [--kind scene|mark] [--source <name>] [--limit 8] [--json]
  preview <id...> [--color <c>] [--dark] [--out <file.html>]
  get <id> --out <dir|file.svg> [--color <c>] [--dark]
  recolor <file.svg> --color <c> [--from ${UNDRAW_PRIMARY}] [--out <dir|file.svg>]

Colors: #3b82f6, "214 92% 58%", hsl(), rgb(), oklch(), oklab()
Sources: flowbite, open-doodles (scenes), highlights (marks)
`;

const COMMANDS = {
  search: [cmdSearch, ['kind', 'source', 'limit'], ['json']],
  preview: [cmdPreview, ['color', 'out'], ['dark']],
  get: [cmdGet, ['color', 'out'], ['dark']],
  recolor: [cmdRecolor, ['color', 'from', 'out'], []],
};

/** Unknown flags and missing values are errors: a typo must not be a silent no-op. */
function parseArgs(argv, valued, booleans) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    if (!argv[i].startsWith('--')) {
      args._.push(argv[i]);
      continue;
    }
    const [key, inline] = argv[i].slice(2).split(/=(.*)/s);
    if (booleans.includes(key) && inline === undefined) {
      args[key] = true;
    } else if (valued.includes(key)) {
      const value = inline ?? argv[(i += 1)];
      if (!value || (inline === undefined && value.startsWith('--'))) {
        throw new CliError(`--${key} needs a value.`, 1);
      }
      args[key] = value;
    } else {
      throw new CliError(`Unknown option --${key}.\n\n${USAGE}`, 1);
    }
  }
  return args;
}

async function main([command, ...rest]) {
  if (!command || ['help', '--help', '-h'].includes(command) || rest.some((arg) => ['--help', '-h'].includes(arg))) {
    process.stdout.write(USAGE);
    return;
  }
  if (!Object.hasOwn(COMMANDS, command)) {
    throw new CliError(`Unknown command "${command}".\n\n${USAGE}`, 1);
  }
  const [run, valued, booleans] = COMMANDS[command];
  await run(parseArgs(rest, valued, booleans));
}

export {
  decodeUtf8, digest, finish, hslToHex, loadCatalog, normalizeColor, parseArgs, recolor, resolveOutPath,
  searchCatalog, shadeFor, swapColors, assertSvg,
};

/**
 * Compared by real path: hosts often reach the plugin through a symlink, where
 * a plain string comparison makes the CLI exit 0 having done nothing.
 */
async function isEntryPoint() {
  if (!process.argv[1]) return false;
  const self = fileURLToPath(import.meta.url);
  const entry = path.resolve(process.argv[1]);
  const real = (p) => realpath(p).catch(() => p);
  return (await real(self)) === (await real(entry));
}

if (await isEntryPoint()) {
  main(process.argv.slice(2)).catch((err) => {
    process.stderr.write(`${err.message}\n`);
    process.exitCode = err instanceof CliError ? err.code : 2;
  });
}
