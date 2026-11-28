import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'src/assets/placeholders');
mkdirSync(outDir, { recursive: true });

const glaze = { ash: '#cfc8b8', iron: '#6b4a3a', sage: '#8a9a86', white: '#ece9e2',
  tenmoku: '#4a3226', charcoal: '#3a3a38', celadon: '#9fb3a6' };

// Vessel paths (centred on x=400); each returns { d, floorY, rx }
const shapes = {
  moonjar: { d: 'M340 330 Q340 300 350 280 L450 280 Q460 300 460 330 C640 400 660 700 560 780 Q480 830 400 830 Q320 830 240 780 C140 700 160 400 340 330 Z', y: 830, rx: 250 },
  bottle: { d: 'M375 150 L425 150 L425 360 C560 440 570 700 540 800 Q530 830 500 830 L300 830 Q270 830 260 800 C230 700 240 440 375 360 Z', y: 830, rx: 200 },
  cylinder: { d: 'M290 240 L510 240 L520 800 Q520 830 490 830 L310 830 Q280 830 280 800 Z', y: 830, rx: 190 },
  bowl: { d: 'M150 520 L650 520 C650 700 560 790 400 790 C240 790 150 700 150 520 Z', y: 790, rx: 280 },
  cup: { d: 'M290 560 L510 560 C510 700 490 790 400 790 C310 790 290 700 290 560 Z', y: 790, rx: 170 },
  urn: { d: 'M385 250 Q385 220 400 215 Q415 220 415 250 L415 280 L470 285 L470 320 Q470 340 440 345 C560 400 580 650 530 780 Q520 830 480 830 L320 830 Q280 830 270 780 C220 650 240 400 360 345 Q330 340 330 320 L330 285 L385 280 Z', y: 830, rx: 220 },
};

const bgs = ['#f7f7f5', '#f6f6f3', '#f8f7f4', '#f5f6f4', '#f7f6f3'];

function svg(name, i) {
  const [type, g] = name === 'hero-moonjar' ? ['moonjar', 'ash'] : name.split('-');
  const t = type === 'moonjar' ? 'moonjar' : type;
  const s = shapes[t];
  const c = glaze[g];
  const bg = bgs[i % bgs.length];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1000" width="800" height="1000">
<defs>
<linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#000" stop-opacity=".06"/></linearGradient>
<linearGradient id="v" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity=".22"/><stop offset=".3" stop-color="#fff" stop-opacity=".22"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".28"/></linearGradient>
<radialGradient id="s"><stop offset="0" stop-color="#000" stop-opacity=".22"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
</defs>
<rect width="800" height="1000" fill="${bg}"/>
<rect width="800" height="1000" fill="url(#b)"/>
<ellipse cx="400" cy="${s.y + 8}" rx="${s.rx}" ry="26" fill="url(#s)"/>
<path d="${s.d}" fill="${c}"/>
<path d="${s.d}" fill="url(#v)"/>
</svg>
`;
}

const names = ['hero-moonjar', 'bottle-ash', 'cylinder-iron', 'urn-sage', 'bowl-white',
  'cup-tenmoku', 'cylinder-charcoal', 'bowl-celadon', 'urn-ash', 'urn-charcoal'];
names.forEach((n, i) => writeFileSync(path.join(outDir, `${n}.svg`), svg(n, i)));

writeFileSync(path.join(root, 'src/assets/favicon.svg'),
`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64"><path d="M28 8h8v10c14 6 16 22 12 34-1 3-3 4-6 4H22c-3 0-5-1-6-4-4-12-2-28 12-34z" fill="#6b7f73"/></svg>
`);
