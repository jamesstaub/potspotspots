// Build-time image pipeline: downloads each Google Drive photo once, converts
// it to responsive WebP and copies it into dist/images/.
//
//   .cache/images/<id>/<w>.webp + meta.json   (kept between builds, keyed by ID)
//   dist/images/<slug>-<id6>-<w>.webp          (what the site serves)
//
// A failed image never fails the build: it falls back to the Drive hotlink.

import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import sharp from 'sharp';
import { withBase } from './data.js';

export const WIDTHS = [400, 800, 1200, 1600];
export const QUALITY = 78;
const CONCURRENCY = 4;
const TIMEOUT_MS = 30_000;

export const hotlink = (id) => ({ src: `https://lh3.googleusercontent.com/d/${id}=w1200`, width: 1200, height: 1500 });

const slugify = (s) =>
  String(s ?? '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

// Converts an image buffer into WebP files in `dir` (no network involved).
// Returns and writes meta.json: { width, height, widths }.
export async function convertImage(buffer, dir) {
  const info = await sharp(buffer).metadata(); // throws if it isn't an image
  if (!info.width || !info.height) throw new Error('could not read image size');
  const turned = (info.orientation || 1) >= 5; // EXIF 5-8: rotated 90/270 degrees
  const width = turned ? info.height : info.width;
  const height = turned ? info.width : info.height;
  let widths = WIDTHS.filter((w) => w <= width);
  if (!widths.length) widths = [width]; // smaller than 400px: keep its own size
  await mkdir(dir, { recursive: true });
  for (const w of widths) {
    await sharp(buffer).rotate().resize({ width: w, withoutEnlargement: true }).webp({ quality: QUALITY }).toFile(`${dir}/${w}.webp`);
  }
  const meta = { width, height, widths };
  await writeFile(`${dir}/meta.json`, JSON.stringify(meta));
  return meta;
}

async function readMeta(dir) {
  try {
    const meta = JSON.parse(await readFile(`${dir}/meta.json`, 'utf8'));
    return meta?.widths?.length ? meta : null;
  } catch {
    return null;
  }
}

// Downloads the original from Drive, trying the full-size lh3 URL first.
export async function download(id) {
  const urls = [
    `https://lh3.googleusercontent.com/d/${encodeURIComponent(id)}=s0`,
    `https://drive.google.com/uc?export=download&id=${encodeURIComponent(id)}`,
  ];
  const errors = [];
  for (const url of urls) {
    try {
      const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const type = res.headers.get('content-type') || '';
      if (!type.startsWith('image/')) throw new Error(`not an image (${type || 'no content-type'})`);
      return Buffer.from(await res.arrayBuffer());
    } catch (err) {
      errors.push(`${new URL(url).host}: ${err.message}`);
    }
  }
  throw new Error(errors.join('; '));
}

// Cached result for `id`, downloading and converting it if needed.
export async function ensureImage(id, { cacheDir = '.cache/images', fetchImage = download } = {}) {
  const dir = `${cacheDir}/${id}`;
  const cached = await readMeta(dir);
  if (cached) return { dir, meta: cached, cached: true };
  const meta = await convertImage(await fetchImage(id), dir);
  return { dir, meta, cached: false };
}

function warn(id, reason) {
  console.warn(`image ${id} failed, using Drive hotlink: ${reason}`);
  if (process.env.GITHUB_ACTIONS) console.log(`::warning title=Image failed::${id}: ${reason}`);
}

// Processes one Drive ID into dist; returns the image object for templates.
export async function processOne(id, title, { outDir = 'dist', cacheDir, fetchImage } = {}) {
  try {
    if (!/^[\w-]+$/.test(id)) throw new Error('not a valid Drive file ID');
    const { dir, meta } = await ensureImage(id, { cacheDir, fetchImage });
    await mkdir(`${outDir}/images`, { recursive: true });
    const name = `${slugify(title) || 'photo'}-${slugify(id.slice(0, 6)) || 'img'}`;
    const files = [];
    for (const w of meta.widths) {
      const file = `${name}-${w}.webp`;
      await copyFile(`${dir}/${w}.webp`, `${outDir}/images/${file}`);
      files.push({ w, url: withBase(`/images/${file}`) });
    }
    const main = files.find((f) => f.w === 800) || files[files.length - 1];
    const largest = files[files.length - 1];
    const ratio = meta.height / meta.width;
    return {
      src: main.url,
      srcset: files.map((f) => `${f.url} ${f.w}w`).join(', '),
      width: main.w,
      height: Math.round(main.w * ratio),
      large: largest.url,
    };
  } catch (err) {
    warn(id, err.message);
    return hotlink(id);
  }
}

async function mapLimit(list, limit, fn) {
  const out = new Array(list.length);
  let next = 0;
  const worker = async () => {
    while (next < list.length) {
      const i = next++;
      out[i] = await fn(list[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, list.length) }, worker));
  return out;
}

// Replaces every Drive-backed image object in normalized data (active pages
// and items) with { src, srcset, width, height, large }. Mutates `data`.
export async function processImages(data, opts = {}) {
  const targets = [
    ...data.pages.map((p) => ({ obj: p, key: 'hero', title: p.page_title || p.nav_label || p.slug })),
    ...Object.values(data.items).flat().map((i) => ({ obj: i, key: 'image', title: i.title })),
  ].filter((t) => t.obj[t.key]?.driveId);

  const titles = new Map(); // id -> first title
  for (const t of targets) if (!titles.has(t.obj[t.key].driveId)) titles.set(t.obj[t.key].driveId, t.title);
  const ids = [...titles.keys()];
  if (!ids.length) return data;

  console.log(`images: processing ${ids.length} Drive photo(s)`);
  const results = await mapLimit(ids, CONCURRENCY, (id) => processOne(id, titles.get(id), opts));
  const byId = new Map(ids.map((id, i) => [id, results[i]]));
  for (const t of targets) t.obj[t.key] = byId.get(t.obj[t.key].driveId);
  return data;
}
