import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

const slug = 'shareout-mobile-pwa-showcase';
const baseUrl = process.env.SHAREOUT_BASE_URL || 'https://shareout.site';
const token = process.env.SHAREOUT_TOKEN || await readStoredToken();

if (!token) {
  throw new Error('Missing ShareOut token. Set SHAREOUT_TOKEN or create ~/.shareout/credentials.');
}

const [webHtml, mobileHtml] = await Promise.all([
  readFile(new URL('./mobile-pwa-showcase.html', import.meta.url), 'utf8'),
  readFile(new URL('./mobile-pwa-showcase.mobile.html', import.meta.url), 'utf8'),
]);

const payload = {
  name: 'ShareOut Mobile PWA Showcase',
  slug,
  entrypoint: 'index.html',
  visibility: 'public',
  files: [
    {
      path: 'index.html',
      content: webHtml,
      mime: 'text/html',
      encoding: 'utf8',
    },
  ],
  mobile_html: mobileHtml,
  mobile_entrypoint: 'mobile.html',
  pwa: {
    enabled: true,
    name: 'ShareOut Field Kit',
    short_name: 'Field Kit',
    icon: `data:image/png;base64,${createIconBase64()}`,
    theme_color: '#f2c14e',
    background_color: '#0d0e12',
    display: 'standalone',
    orientation: 'portrait',
    start_url: `/a/${slug}/?v=mobile`,
    offline: {
      enabled: true,
      strategy: 'cache-first',
      cacheName: `${slug}-v1`,
    },
  },
};

const response = await fetch(`${baseUrl.replace(/\/$/, '')}/v1/publish`, {
  method: 'POST',
  headers: {
    'Authorization': `Bearer ${token}`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify(payload),
});

const text = await response.text();
let result;
try {
  result = JSON.parse(text);
} catch {
  result = { raw: text };
}

if (!response.ok) {
  console.error(JSON.stringify(result, null, 2));
  throw new Error(`Publish failed with ${response.status}`);
}

console.log(JSON.stringify(result, null, 2));

async function readStoredToken() {
  try {
    const credentials = JSON.parse(
      await readFile(join(homedir(), '.shareout', 'credentials'), 'utf8')
    );
    return credentials.token;
  } catch {
    return null;
  }
}

function createIconBase64() {
  const size = 512;
  const rows = [];

  for (let y = 0; y < size; y += 1) {
    const row = Buffer.alloc(1 + size * 4);
    row[0] = 0;
    for (let x = 0; x < size; x += 1) {
      const index = 1 + x * 4;
      const diagonal = (x + y) / (size * 2);
      const glow = Math.max(0, 1 - Math.hypot(x - 178, y - 154) / 360);
      row[index] = Math.round(242 + diagonal * 13);
      row[index + 1] = Math.round(193 - diagonal * 86 + glow * 32);
      row[index + 2] = Math.round(78 - diagonal * 34 + glow * 18);
      row[index + 3] = 255;

      if (x > 132 && x < 380 && y > 132 && y < 380) {
        const edge = Math.min(x - 132, 380 - x, y - 132, 380 - y);
        if (edge > 0) {
          const inset = Math.min(edge / 46, 1);
          row[index] = Math.round(row[index] * (1 - inset) + 18 * inset);
          row[index + 1] = Math.round(row[index + 1] * (1 - inset) + 16 * inset);
          row[index + 2] = Math.round(row[index + 2] * (1 - inset) + 12 * inset);
        }
      }

      if ((x > 174 && x < 214 && y > 178 && y < 336) ||
          (x > 298 && x < 338 && y > 178 && y < 336) ||
          (Math.abs((x - 256) - (y - 184) * 0.52) < 20 && y > 184 && y < 314) ||
          (Math.abs((256 - x) - (y - 184) * 0.52) < 20 && y > 184 && y < 314)) {
        row[index] = 255;
        row[index + 1] = 247;
        row[index + 2] = 223;
      }
    }
    rows.push(row);
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
    pngChunk('IHDR', Buffer.concat([
      uint32(size),
      uint32(size),
      Buffer.from([8, 6, 0, 0, 0]),
    ])),
    pngChunk('IDAT', deflateSync(Buffer.concat(rows))),
    pngChunk('IEND', Buffer.alloc(0)),
  ]).toString('base64');
}

function pngChunk(type, data) {
  const typeBuffer = Buffer.from(type);
  const body = Buffer.concat([typeBuffer, data]);
  return Buffer.concat([uint32(data.length), body, uint32(crc32(body))]);
}

function uint32(value) {
  const buffer = Buffer.alloc(4);
  buffer.writeUInt32BE(value >>> 0);
  return buffer;
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}
