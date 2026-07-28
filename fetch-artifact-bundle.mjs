#!/usr/bin/env node
/**
 * Download a public ShareOut artifact bundle via ?_raw serving.
 * Usage: node fetch-artifact-bundle.mjs <slug> [outputDir]
 */
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { dirname, join, normalize } from 'node:path';

const slug = process.argv[2];
const outDir = process.argv[3] || join(process.cwd(), slug);
const baseUrl = process.env.SHAREOUT_BASE_URL || 'https://shareout.site';
const serveBase = `${baseUrl.replace(/\/$/, '')}/a/${slug}`;

if (!slug) {
  console.error('Usage: node fetch-artifact-bundle.mjs <slug> [outputDir]');
  process.exit(1);
}

const queue = ['index.html'];
const seen = new Set();
const downloaded = [];

async function fetchRaw(path) {
  const url = `${serveBase}/${path}?_raw`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${path}`);
  const buf = Buffer.from(await res.arrayBuffer());
  return { path, buf, text: buf.toString('utf8'), contentType: res.headers.get('content-type') || '' };
}

function discoverPaths(text, fromPath) {
  const found = new Set();
  const patterns = [
    /(?:src|href)=["']([^"']+)["']/gi,
    /url\(\s*['"]?([^'")\s]+)['"]?\s*\)/gi,
    /import\s+[^'"]*['"]([^'"]+)['"]/gi,
    /from\s+['"]([^'"]+)['"]/gi,
  ];
  for (const re of patterns) {
    let m;
    while ((m = re.exec(text)) !== null) {
      const ref = m[1];
      if (!ref || ref.startsWith('data:') || ref.startsWith('http') || ref.startsWith('//') || ref.startsWith('#')) continue;
      if (ref.includes('shareout.site/sdk/')) continue;
      if (ref.includes('fonts.googleapis.com')) continue;
      let resolved = ref.split('?')[0];
      if (resolved.startsWith('/')) continue;
      if (fromPath.includes('/')) {
        const base = fromPath.slice(0, fromPath.lastIndexOf('/') + 1);
        resolved = normalize(join(base, resolved)).replace(/^\.\//, '');
      }
      if (resolved.startsWith('..')) continue;
      found.add(resolved.replace(/\\/g, '/'));
    }
  }
  return found;
}

while (queue.length) {
  const path = queue.shift();
  if (seen.has(path)) continue;
  seen.add(path);
  try {
    const asset = await fetchRaw(path);
    const outPath = join(outDir, path);
    await mkdir(dirname(outPath), { recursive: true });
    await writeFile(outPath, asset.buf);
    downloaded.push(path);
    console.log(`✓ ${path} (${asset.buf.length} bytes)`);

    const mime = asset.contentType;
    const isText = mime.includes('text/') || mime.includes('javascript') || mime.includes('json') ||
      /\.(html?|css|js|json|svg|txt|md)$/i.test(path);
    if (isText) {
      for (const next of discoverPaths(asset.text, path)) {
        if (!seen.has(next)) queue.push(next);
      }
    }
  } catch (err) {
    console.warn(`✗ ${path}: ${err.message}`);
  }
}

// Save wrapper page (non-raw) for reference
try {
  const wrapper = await fetch(`${serveBase}/`);
  if (wrapper.ok) {
    const html = await wrapper.text();
    await writeFile(join(outDir, '_shareout-wrapper.html'), html, 'utf8');
    console.log('✓ _shareout-wrapper.html (ShareOut sandbox viewer)');
  }
} catch {}

await writeFile(join(outDir, '_manifest.json'), JSON.stringify({
  slug,
  source: `${serveBase}/`,
  fetchedAt: new Date().toISOString(),
  files: downloaded.sort(),
}, null, 2));

console.log(`\nDownloaded ${downloaded.length} files to ${outDir}`);
