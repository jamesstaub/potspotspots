// Loads the three CMS tabs (Pages, Items, Site_Copy) and normalizes them.
//
// Rows come either from local JSON files in /data that mirror the Google
// Sheet columns (`loadLocal`), or from the sheet itself via its gviz CSV
// export (`loadSheet`). Everything downstream of `normalize()` is the same.

import { readFile } from 'node:fs/promises';
import { parseCsv } from './csv.js';

// Path prefix for hosting under a subdirectory, e.g. "/potspotspots" on a
// GitHub Pages project site. "" (the default) means the site is at the root.
export const BASE_PATH = (process.env.BASE_PATH || '').trim().replace(/\/+$/, '');

// "/shop.html" -> "/potspotspots/shop.html". Only root-relative paths change.
export const withBase = (path) => (typeof path === 'string' && path.startsWith('/') ? BASE_PATH + path : path);

// site_url without a trailing slash, and without BASE_PATH if it was included,
// so that siteOrigin(site) + withBase(path) never doubles the prefix.
export function siteOrigin(site) {
  let url = String(site?.site_url || '').trim().replace(/\/+$/, '');
  if (BASE_PATH && url.endsWith(BASE_PATH)) url = url.slice(0, -BASE_PATH.length);
  return url;
}

const isActive = (row) =>
  row.active === true || String(row.active ?? '').trim().toUpperCase() === 'TRUE';

// "" / null -> null; "$240", "1,200", " 22 " -> number; unparseable -> null.
const toNumber = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v ?? '').replace(/[$,\s]/g, '');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};
const sortKey = (r) => toNumber(r.sort_order) ?? Infinity;
const bySort = (a, b) => sortKey(a) - sortKey(b);

// Maps a sheet image reference to a URL the templates can use.
// "placeholder:name" -> bundled SVG placeholder.
// Anything else is treated as a Google Drive file ID; build.js then calls
// processImages (lib/images.js) to download and convert it to local WebP.
export function imageFor(ref) {
  if (!ref) return null;
  ref = String(ref).trim();
  if (!ref) return null;
  if (ref.startsWith('placeholder:')) {
    return { src: withBase(`/assets/placeholders/${ref.slice('placeholder:'.length)}.svg`), width: 800, height: 1000 };
  }
  // `driveId` lets lib/images.js swap this hotlink for local WebP files.
  return { src: `https://lh3.googleusercontent.com/d/${ref}=w1200`, width: 1200, height: 1500, driveId: ref };
}

export function normalize({ pages, items, siteCopy }) {
  const site = Object.fromEntries(siteCopy.filter(isActive).map((r) => [r.key, r.value]));

  const activePages = pages.filter(isActive).sort(bySort).map((p) => ({
    ...p,
    href: withBase(p.slug === 'index' ? '/' : `/${p.slug}.html`),
    closed: String(p.status_mode).toLowerCase() === 'closed',
    hero: imageFor(p.hero_drive_id),
  }));

  const activeItems = items.filter(isActive).sort(bySort).map((i) => ({
    ...i,
    price: toNumber(i.price),
    usps_shipping: toNumber(i.usps_shipping),
    image: imageFor(i.drive_image_id),
  }));

  return {
    site,
    pages: activePages,
    pageBySlug: Object.fromEntries(activePages.map((p) => [p.slug, p])),
    items: {
      shop: activeItems.filter((i) => i.destination === 'shop'),
      gallery: activeItems.filter((i) => i.destination === 'gallery'),
      urns: activeItems.filter((i) => i.destination === 'urn_example'),
    },
  };
}

export async function loadLocal(dir = 'data') {
  const read = async (f) => JSON.parse(await readFile(`${dir}/${f}`, 'utf8'));
  return normalize({
    pages: await read('pages.json'),
    items: await read('items.json'),
    siteCopy: await read('site_copy.json'),
  });
}

const SHEET_TABS = { pages: 'Pages', items: 'Items', siteCopy: 'Site_Copy' };
// gviz silently returns the FIRST tab when a tab name doesn't exist, so check
// that each tab has the columns we expect.
const REQUIRED_COLS = {
  Pages: ['slug', 'active', 'nav_label'],
  Items: ['id', 'active', 'destination', 'title'],
  Site_Copy: ['key', 'active', 'value'],
};

async function fetchTab(sheetId, tab) {
  const url = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(tab)}`;
  let res;
  try {
    res = await fetch(url, { redirect: 'follow' });
  } catch (err) {
    throw new Error(`Could not fetch sheet tab "${tab}": ${err.message}`);
  }
  if (!res.ok) {
    throw new Error(`Fetching sheet tab "${tab}" failed: HTTP ${res.status} ${res.statusText}`);
  }
  const text = await res.text();
  const type = res.headers.get('content-type') || '';
  if (type.includes('text/html') || /^\s*<(!doctype|html)/i.test(text)) {
    throw new Error(
      `Sheet tab "${tab}" returned HTML instead of CSV. Make sure the sheet is shared as "Anyone with the link can view" and the tab is named "${tab}".`,
    );
  }
  const rows = parseCsv(text);
  const cols = Object.keys(rows[0] || {});
  const missing = REQUIRED_COLS[tab].filter((c) => !cols.includes(c));
  if (missing.length) {
    throw new Error(`Sheet tab "${tab}" is missing columns: ${missing.join(', ')}. Check the tab name and header row.`);
  }
  return rows;
}

export async function loadSheet(sheetId) {
  if (!sheetId) throw new Error('loadSheet: missing sheet ID');
  const entries = await Promise.all(
    Object.entries(SHEET_TABS).map(async ([k, tab]) => [k, await fetchTab(sheetId, tab)]),
  );
  return normalize(Object.fromEntries(entries));
}
