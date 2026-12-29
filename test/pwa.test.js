// Copyright (C) 2026 Florian Loitsch.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const root = new URL('../', import.meta.url);

function readPngSize(fileUrl) {
  const buf = fs.readFileSync(fileUrl);
  assert.deepEqual([...buf.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 'Valid PNG header');
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

test('PWA manifest, PNG/SVG icons, index.html tags, and service worker are valid', () => {
  const html = fs.readFileSync(new URL('index.html', root), 'utf8');
  assert.match(html, /rel="manifest"\s+href="\.\/manifest\.webmanifest"/);
  assert.match(html, /rel="apple-touch-icon"[^>]*href="\.\/icons\/apple-touch-icon\.png"/);
  assert.match(html, /name="apple-mobile-web-app-capable"\s+content="yes"/);
  assert.match(html, /viewport-fit=cover/);

  const manifest = JSON.parse(fs.readFileSync(new URL('manifest.webmanifest', root), 'utf8'));
  assert.equal(manifest.name, 'Relay Works');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, './');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 3);

  for (const icon of manifest.icons) {
    const iconUrl = new URL(icon.src, root);
    assert.ok(fs.existsSync(iconUrl), `Missing manifest icon ${icon.src}`);
    if (icon.type === 'image/png') {
      const [w, h] = icon.sizes.split('x').map(Number);
      assert.deepEqual(readPngSize(iconUrl), { width: w, height: h }, icon.src);
    }
  }
  assert.deepEqual(readPngSize(new URL('icons/apple-touch-icon.png', root)), { width: 180, height: 180 });

  const sw = fs.readFileSync(new URL('sw.js', root), 'utf8');
  assert.match(sw, /pathname\.startsWith\('\/api\/'\)/, 'Service worker never caches /api/*');
  assert.match(sw, /skipWaiting/);
});
