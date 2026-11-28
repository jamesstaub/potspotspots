// Writes data/*.json out as CSVs (one per sheet tab) into cms/ for importing into Google Sheets.
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const tabs = { Pages: 'pages.json', Items: 'items.json', Site_Copy: 'site_copy.json' };
const cell = (v) => {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

await mkdir('cms', { recursive: true });
for (const [tab, file] of Object.entries(tabs)) {
  const rows = JSON.parse(await readFile(`data/${file}`, 'utf8'));
  const cols = [...new Set(rows.flatMap(Object.keys))];
  const csv = [cols, ...rows.map((r) => cols.map((c) => r[c]))].map((r) => r.map(cell).join(',')).join('\n') + '\n';
  await writeFile(`cms/${tab}.csv`, csv);
  console.log(`cms/${tab}.csv  ${rows.length} rows`);
}
