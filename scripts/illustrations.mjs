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

const VERSION = '1.1.0';
const UA = `illustrations-plugin/${VERSION}`;
const MAX_LIMIT = 50;
const MAX_PREVIEW = 12;
/** Above this, a file is worth a warning before it lands in a web page. */
const LARGE_FILE = 100 * 1024;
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

/** `#36f` to `#3366ff`. Minifiers shorten colors, so both forms mean the same one. */
const longHex = (hex) =>
  (hex.length === 4 ? `#${[...hex.slice(1)].map((c) => c + c).join('')}` : hex).toLowerCase();

/** A hex color, but not `url(#abc)`, `href="#abc"`, the entity `&#233;` or half of an 8-digit one. */
const HEX = String.raw`(?<!url\(\s*["']?|href=["']|&)#(?:[0-9a-f]{6}|[0-9a-f]{3})(?![\w-])`;

/** Where a named color or `rgb()` is a color rather than text: a paint attribute or CSS declaration. */
const PAINT = String.raw`(?<=(?:fill|stroke|color)\s*(?:=\s*["']|:)\s*)`;

/** The key a color is looked up by, however the file writes it. */
const colorKey = (text) => (text.startsWith('#') ? longHex(text) : text.toLowerCase());

/** Figma follows each color with a wide-gamut twin that overrides it: `fill:#f00;fill:color(display-p3 …)`. */
const WIDE_GAMUT = /\b(fill|stroke|stop-color)(\s*:\s*)([^;"'{}]+?)\s*;\s*\1\s*:\s*color\([^)]*\)/gi;

/**
 * Swap colors. `map` is { color: replacement }, with hex keys in the 6-digit form.
 * Returns { svg, count }.
 *
 * One pass, so a replacement that equals another key is not replaced again.
 */
function swapColors(svg, map) {
  const literals = Object.keys(map)
    .filter((key) => !key.startsWith('#'))
    .map((key) => key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const pattern = literals.length ? `${HEX}|${PAINT}(?:${literals.join('|')})(?![\\w-])` : HEX;
  let count = 0;
  // Drop the twin of every color about to change, or the old color still shows.
  const single = svg.replace(WIDE_GAMUT, (whole, property, colon, value) =>
    Object.hasOwn(map, colorKey(value)) ? property + colon + value : whole,
  );
  const out = single.replace(new RegExp(pattern, 'gi'), (hit) => {
    const key = colorKey(hit);
    if (!Object.hasOwn(map, key)) return hit;
    count += 1;
    return map[key];
  });
  return { svg: out, count };
}

/** Every color in a file, most used first, written as `swapColors` keys. */
function listColors(svg) {
  const tally = new Map();
  const pattern = new RegExp(`${HEX}|${PAINT}(?:[a-z]+\\([^)]*\\)|[a-z]+)`, 'gi');
  for (const [hit] of svg.matchAll(pattern)) {
    if (/^(?:none|transparent|inherit|url\(.*)$/i.test(hit)) continue;
    const key = colorKey(hit);
    tally.set(key, (tally.get(key) ?? 0) + 1);
  }
  return [...tally].sort((a, b) => b[1] - a[1]);
}

/**
 * Recolor catalog artwork by its palette. Without a primary it has no single
 * accent to replace, so it is left alone. Highlights and mono spots are
 * single-color, so every tone becomes `color`.
 */
function recolor(svg, palette, color) {
  if (!palette.primary) return { svg, count: 0 };
  const singleInk = !palette.primary.startsWith('#');
  const map = { [palette.primary]: color };
  for (const tone of palette.tones) map[tone] = singleInk ? color : shadeFor(tone, palette.primary, color);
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

/** Applied to queries and tags alike, so it only has to be consistent, not perfect English. */
const singular = (word) =>
  word === 'news'
    ? word
    : word
        .replace(/(x|ch|sh|ss)es$/, '$1')
        .replace(/([^su])s$/, '$1')
        // "parties", "party", "selfies" and "selfie" all have to meet.
        .replace(/(?:ie|y)$/, 'i');

/**
 * An emoji without its variation selector or skin tone, which differ between
 * keyboards while the picture is the same.
 */
const plainGlyph = (text) => text.replace(/[\u{fe0f}\u{1f3fb}-\u{1f3ff}]/gu, '');

/** An item's search terms: its tags, the words of its name, and the name run together. */
function termsOf(item) {
  const name = item.id.split('/')[1];
  return [...name.split('-'), name.replaceAll('-', ''), ...item.tags].map(singular);
}

/**
 * Rank items by how many query words they match, exact matches first. In a tie,
 * a match on the name wins: "rocket" is the rocket before anything tagged with
 * it. Spots come after everything else, because they outnumber it and would
 * push scenes out of a search without a kind.
 *
 * `partial` marks a result that missed a word or matched only the start of one
 * ("plane" in "planet"), so the caller can tell a lead from a find.
 */
function searchCatalog(items, query, { kind, source } = {}) {
  const pool = items
    .filter((item) => (!kind || item.kind === kind) && (!source || item.id.startsWith(`${source}/`)))
    .map((item) => ({ item, terms: termsOf(item) }));
  const known = new Set(pool.flatMap(({ terms }) => terms));
  const words = plainGlyph(query)
    .toLowerCase()
    .split(/[\s,]+/)
    .flatMap((word) => {
      // "sign-up" is tagged "signup", while "real-estate" is two words.
      const joined = singular(word.replaceAll('-', ''));
      return known.has(joined) ? [joined] : word.split('-').map(singular);
    })
    .filter(Boolean);

  return pool
    .map(({ item, terms }) => {
      const exact = words.filter((word) => terms.includes(word)).length;
      // Prefixes only: a substring test finds "art" in "cart".
      const started = words.filter(
        (word) => word.length > 1 && !terms.includes(word) && terms.some((t) => t.startsWith(word)),
      ).length;
      const names = item.id.split('/')[1].split('-').map(singular);
      const named = words.filter((word) => names.includes(word)).length;
      const last = Number(item.kind === 'spot');
      return { item, last, hits: exact + started, exact, named, partial: exact < words.length };
    })
    .filter(({ hits }) => hits > 0)
    .sort((a, b) =>
      a.last - b.last || b.hits - a.hits || b.exact - a.exact || b.named - a.named);
}

function findItem(catalog, id) {
  const item = catalog.items.find((i) => i.id === id);
  if (!item) throw new CliError(`No artwork with id "${id}". Use an id from \`search\`.`, 3);
  return { item, source: catalog.sources[id.split('/')[0]] };
}

/**
 * The file behind one version of an item: a style of a spot, or the light or
 * dark version of anything else. `palette` holds the colors `recolor` may change.
 */
function resolveVersion({ item, source }, { dark, style } = {}) {
  const name = item.id.split('/')[1];
  if (dark && !item.darkFile) throw new CliError(`${item.id} has no dark version.`, 3);
  if (!source.styles) {
    if (style !== undefined) throw new CliError(`${item.id} has one style, so --style does not apply.`, 1);
    return {
      url: source.base + (dark ? item.darkFile : item.file),
      hash: dark ? item.darkHash : item.hash,
      filename: `${name}${dark ? '-dark' : ''}.svg`,
      palette: source,
    };
  }
  const [standard] = Object.keys(source.styles);
  const chosen = style ?? standard;
  if (!Object.hasOwn(source.styles, chosen)) {
    throw new CliError(`--style must be one of: ${Object.keys(source.styles).join(', ')}`, 1);
  }
  const palette = source.styles[chosen];
  return {
    url: source.base + item.file.replace('{folder}', palette.folder).replace('{suffix}', palette.suffix),
    hash: item.hashes[chosen],
    filename: `${name}${chosen === standard ? '' : `-${chosen}`}.svg`,
    palette,
  };
}

const digest = (bytes) => createHash('sha256').update(bytes).digest('hex').slice(0, 32);

/**
 * Fetch one file and check it against the recorded hash. Two of the hosts are
 * plain CDNs that can change under us, and this lands in the user's codebase.
 */
async function fetchArtwork({ url, hash }) {
  let bytes;
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    bytes = Buffer.from(await res.arrayBuffer());
  } catch (cause) {
    throw new CliError(`Could not fetch ${url}\n  ${cause.message}`, 2);
  }
  if (digest(bytes) !== hash) {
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

/** A size to warn about, or nothing. A few multicolor spots run to half a megabyte. */
const sizeNote = (svg) => {
  const size = Buffer.byteLength(svg);
  return size > LARGE_FILE ? `${Math.round(size / 1024)} KB` : '';
};

const say = (line = '') => process.stdout.write(`${line}\n`);

async function cmdSearch({ _: words, limit = '8', kind, source, json }) {
  const query = words.join(' ').trim();
  if (!query) throw new CliError('search needs a query, e.g. search "login"', 1);
  if (!/^[1-9]\d*$/.test(limit) || Number(limit) > MAX_LIMIT) {
    throw new CliError(`--limit must be 1 to ${MAX_LIMIT}, got "${limit}".`, 1);
  }
  const catalog = await loadCatalog();
  if (kind !== undefined && !['scene', 'mark', 'spot'].includes(kind)) {
    throw new CliError('--kind must be "scene", "mark" or "spot".', 1);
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

async function cmdPreview({ _: ids, color, out, dark, style }) {
  if (!ids.length || ids.length > MAX_PREVIEW) {
    throw new CliError(`preview takes 1 to ${MAX_PREVIEW} ids from \`search\`.`, 1);
  }
  const file = out ?? path.join(tmpdir(), 'illustrations-preview.html');
  if (!/\.html$/i.test(file)) throw new CliError('preview --out must end in .html', 1);
  const accent = color === undefined ? null : normalizeColor(color);
  const catalog = await loadCatalog();
  const found = ids.map((id) => findItem(catalog, id));
  if (style !== undefined && !found.some(({ source }) => source.styles)) {
    throw new CliError('--style applies to spots, and none of these ids is one.', 1);
  }
  const large = [];
  const cells = await Promise.all(
    found.map(async (entry, i) => {
      const useDark = dark && Boolean(entry.item.darkFile);
      const version = resolveVersion(entry, { dark: useDark, style: entry.source.styles && style });
      let svg = finish(await fetchArtwork(version), entry.source);
      if (accent) svg = recolor(svg, version.palette, accent.color).svg;
      const size = sizeNote(svg);
      if (size) large.push(`${entry.item.id} is ${size}`);
      const uri = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
      const { name, license } = entry.source;
      // Marks and spots have no dark version, so they are judged on the page's own background.
      const onDark = useDark || (dark && entry.item.kind !== 'scene');
      const notes = [
        dark && !onDark && 'No dark version',
        !version.palette.primary && 'Keeps its own colors',
        size,
      ];
      const note = notes.filter(Boolean).map((text) => `<br>${text}`).join('');
      return `<figure><div${onDark ? ' class="dark"' : ''}><img src="${uri}" alt=""></div><figcaption><b>${i + 1}. ${entry.item.id.split('/')[1]}</b><br>${name}, ${license}${note}</figcaption></figure>`;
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
  for (const line of large) say(`Large file: ${line}`);
}

async function cmdGet({ _: ids, out, color, dark, style }) {
  if (ids.length !== 1 || !out) {
    throw new CliError('get takes one id and a destination: get <id> --out <path>', 1);
  }
  const accent = color === undefined ? null : normalizeColor(color);
  const entry = findItem(await loadCatalog(), ids[0]);
  const { item, source } = entry;
  const version = resolveVersion(entry, { dark, style });
  const target = await resolveOutPath(out, version.filename);

  let svg = finish(await fetchArtwork(version), source);
  const { primary } = version.palette;
  // Single-color marks and spots default to currentColor so they follow the text beside them.
  const applied = accent?.color ?? (item.kind !== 'scene' && primary ? 'currentColor' : null);
  let count = 0;
  if (applied) ({ svg, count } = recolor(svg, version.palette, applied));
  await save(target, svg);

  say(`Saved ${target}`);
  if (accent && !primary) {
    say('Kept its own colors: this style cannot take a theme color. Pass --style mono for one that can.');
  } else if (accent) {
    say(count ? `Recolored to ${accent.color} (${count} places)` : 'No accent color found, so nothing was recolored.');
    if (accent.note) say(`  ${accent.note}`);
  } else if (applied) {
    say('Uses currentColor: inline the SVG to inherit the text color. In an <img> or CSS background it renders black, so pass --color there.');
  }
  const size = sizeNote(svg);
  if (size) say(`Large file: ${size}.${source.styles ? ' The flat style is much smaller.' : ''}`);
  say(`Credit: ${source.credit}`);
}

async function cmdRecolor({ _: files, color, from = UNDRAW_PRIMARY, out }) {
  if (files.length !== 1 || !color) {
    throw new CliError('recolor takes one file and a color: recolor <file.svg> --color <color> [--from <color>]', 1);
  }
  const [file] = files;
  const bytes = await readFile(file).catch(() => {
    throw new CliError(`Could not read ${file}`, 1);
  });
  const svg = decodeUtf8(bytes, file);
  assertSvg(svg, file);
  if (from.startsWith('#') && !/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(from)) {
    throw new CliError('--from takes a 3 or 6-digit hex color, or a color as the file writes it.', 1);
  }
  const accent = normalizeColor(color);
  const result = swapColors(svg, { [colorKey(from)]: accent.color });
  if (!result.count) {
    const colors = listColors(svg).slice(0, 8).map(([name, n]) => `${name} (${n}x)`);
    throw new CliError(
      `${file} has no ${from}, so it was left alone. Pass its accent with --from.\n` +
        `  Colors in the file: ${colors.join(', ') || 'none found'}`,
      3,
    );
  }
  const target = out ? await resolveOutPath(out, path.basename(file)) : file;
  await save(target, result.svg);
  say(`Saved ${target}\nRecolored ${from} to ${accent.color} (${result.count} places)`);
}

const USAGE = `illustrations: openly licensed SVG artwork for your project

  search <words> [--kind scene|mark|spot] [--source <name>] [--limit 8] [--json]
  preview <id...> [--color <c>] [--dark] [--style <s>] [--out <file.html>]
  get <id> --out <dir|file.svg> [--color <c>] [--dark] [--style <s>]
  recolor <file.svg> --color <c> [--from ${UNDRAW_PRIMARY}] [--out <dir|file.svg>]

Colors: #3b82f6, "214 92% 58%", hsl(), rgb(), oklch(), oklab()
Styles, for spots: flat (default), color, mono. Only mono takes --color.
Sources: flowbite, open-doodles (scenes), highlights (marks), fluent (spots)
`;

const COMMANDS = {
  search: [cmdSearch, ['kind', 'source', 'limit'], ['json']],
  preview: [cmdPreview, ['color', 'out', 'style'], ['dark']],
  get: [cmdGet, ['color', 'out', 'style'], ['dark']],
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
  decodeUtf8, digest, finish, hslToHex, listColors, loadCatalog, normalizeColor, parseArgs, plainGlyph, recolor, resolveOutPath,
  resolveVersion, searchCatalog, shadeFor, swapColors, assertSvg, VERSION,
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
