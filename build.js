// Bakes the CMS data into static HTML in /dist.
//   node build.js                  (local data/*.json)
//   SHEET_ID=<id> node build.js    (live Google Sheet)
//   BASE_PATH=/repo node build.js  (site served under /repo/, e.g. GitHub Pages)
// Inactive pages are not built, not linked, and left out of sitemap.xml.

import { mkdir, rm, writeFile, cp } from 'node:fs/promises';
import { loadLocal, loadSheet, withBase, siteOrigin, BASE_PATH } from './lib/data.js';
import { processImages } from './lib/images.js';
import * as t from './src/templates.js';

const OUT = 'dist';
const sheetId = (process.env.SHEET_ID || '').trim(); // empty secret = local data
if (BASE_PATH) console.log(`base path: ${BASE_PATH}`);
console.log(sheetId ? `data source: Google Sheet ${sheetId}` : 'data source: local data/*.json');
// In GitHub Actions, print failures as an annotation so they show on the
// run summary page (readable without logging in to view the full logs).
process.on('uncaughtException', (err) => {
  console.error(process.env.GITHUB_ACTIONS ? `::error title=Build failed::${err.message}` : err);
  process.exit(1);
});
const data = sheetId ? await loadSheet(sheetId) : await loadLocal();

const renderers = {
  index: t.homePage,
  shop: t.shopPage,
  gallery: t.galleryPage,
  urns: t.urnsPage,
  custom: t.customPage,
  about: t.aboutPage,
};

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
await cp('src/assets', `${OUT}/assets`, { recursive: true });
await cp('src/styles.css', `${OUT}/styles.css`);
await cp('src/main.js', `${OUT}/main.js`);
await processImages(data); // Drive photos -> dist/images/*.webp (cached in .cache/images)

for (const page of data.pages) {
  const render = renderers[page.slug];
  if (!render) {
    console.warn(`No template for page "${page.slug}", skipping`);
    continue;
  }
  const file = page.slug === 'index' ? 'index.html' : `${page.slug}.html`;
  await writeFile(`${OUT}/${file}`, render(data, page));
  console.log(`built ${file}`);
}

await writeFile(`${OUT}/404.html`, t.notFoundPage(data));
await writeFile(`${OUT}/.nojekyll`, ''); // GitHub Pages: serve files as-is

const base = siteOrigin(data.site);
const urls = data.pages.map((p) => `  <url><loc>${base}${p.href}</loc></url>`).join('\n');
await writeFile(
  `${OUT}/sitemap.xml`,
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
);
await writeFile(`${OUT}/robots.txt`, `User-agent: *\nAllow: /\nSitemap: ${base}${withBase('/sitemap.xml')}\n`);

console.log(`done: ${data.pages.length} pages, ${data.items.shop.length} shop items, ${data.items.gallery.length} gallery items, ${data.items.urns.length} urn examples`);
