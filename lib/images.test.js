import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { convertImage, processOne, processImages } from './images.js';

const jpeg = (width, height, extra = (s) => s) =>
  extra(sharp({ create: { width, height, channels: 3, background: { r: 180, g: 120, b: 90 } } })).jpeg().toBuffer();

const tmp = () => mkdtemp(join(tmpdir(), 'images-test-'));

test('converts a large JPEG to all WebP widths with meta.json', async () => {
  const dir = await tmp();
  try {
    const meta = await convertImage(await jpeg(2000, 2500), dir);
    assert.deepEqual(meta, { width: 2000, height: 2500, widths: [400, 800, 1200, 1600] });
    assert.deepEqual(JSON.parse(await readFile(join(dir, 'meta.json'), 'utf8')), meta);
    for (const w of meta.widths) {
      const info = await sharp(join(dir, `${w}.webp`)).metadata();
      assert.equal(info.format, 'webp');
      assert.equal(info.width, w);
      assert.equal(info.height, Math.round((w * 2500) / 2000));
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('never upscales, but always produces at least one size', async () => {
  const dir = await tmp();
  try {
    assert.deepEqual((await convertImage(await jpeg(600, 900), dir)).widths, [400]);
    const tiny = await convertImage(await jpeg(300, 200), dir);
    assert.deepEqual(tiny.widths, [300]);
    assert.equal((await sharp(join(dir, '300.webp')).metadata()).width, 300);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('applies EXIF orientation', async () => {
  const dir = await tmp();
  try {
    const rotated = await jpeg(1000, 500, (s) => s.withMetadata({ orientation: 6 }));
    const meta = await convertImage(rotated, dir);
    assert.deepEqual([meta.width, meta.height], [500, 1000]);
    assert.equal((await sharp(join(dir, '400.webp')).metadata()).height, 800);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('processOne copies SEO-named files and uses the cache', async () => {
  const root = await tmp();
  try {
    const buf = await jpeg(2000, 2500);
    let downloads = 0;
    const fetchImage = async () => (downloads++, buf);
    const opts = { outDir: join(root, 'dist'), cacheDir: join(root, 'cache'), fetchImage };
    const img = await processOne('AbCdEf123456', 'Moon Jar, Ash Glaze', opts);
    assert.equal(img.src, '/images/moon-jar-ash-glaze-abcdef-800.webp');
    assert.equal(img.large, '/images/moon-jar-ash-glaze-abcdef-1600.webp');
    assert.match(img.srcset, /-400\.webp 400w, .*-1600\.webp 1600w$/);
    assert.deepEqual([img.width, img.height], [800, 1000]);
    assert.equal((await readdir(join(root, 'dist/images'))).length, 4);
    await processOne('AbCdEf123456', 'Moon Jar, Ash Glaze', opts);
    assert.equal(downloads, 1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('a bogus Drive ID falls back to the hotlink without throwing', async () => {
  const root = await tmp();
  try {
    const id = 'bogus-id-that-does-not-exist-000';
    const data = {
      pages: [{ slug: 'index', hero: { src: 'x', width: 1, height: 1, driveId: id } }],
      items: { shop: [{ title: 'Bad', image: { src: 'x', width: 1, height: 1, driveId: id } }] },
    };
    // Real network (it may or may not be reachable: either way it must fall back).
    await processImages(data, { outDir: join(root, 'dist'), cacheDir: join(root, 'cache') });
    assert.equal(data.pages[0].hero.src, `https://lh3.googleusercontent.com/d/${id}=w1200`);
    assert.equal(data.items.shop[0].image.srcset, undefined);
    // Non-image bytes are rejected by sharp too.
    const img = await processOne('notAnImage1', 'x', {
      outDir: join(root, 'dist'),
      cacheDir: join(root, 'cache'),
      fetchImage: async () => Buffer.from('<html>nope</html>'),
    });
    assert.equal(img.src, 'https://lh3.googleusercontent.com/d/notAnImage1=w1200');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
