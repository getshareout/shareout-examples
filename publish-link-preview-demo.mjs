#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const dir = dirname(fileURLToPath(import.meta.url));
const credPath = process.env.SHAREOUT_CREDENTIALS
  || join(process.env.HOME || '', '.shareout/credentials');

const { token } = JSON.parse(readFileSync(credPath, 'utf8'));
const html = readFileSync(join(dir, 'link-preview-demo.html'), 'utf8');
const slug = process.env.SLUG || 'link-preview-demo';

const publishRes = await fetch('https://shareout.site/v1/publish', {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    name: 'Link Preview Demo',
    slug,
    visibility: 'public',
    files: [{ path: 'index.html', content: html, mime: 'text/html' }],
  }),
});

const published = await publishRes.json();
if (!publishRes.ok) {
  console.error('Publish failed:', published);
  process.exit(1);
}

const artifactId = published.artifact.id;
const url = published.deployment.url;

console.log('Published:', url);
console.log('Artifact:', artifactId);

const shotRes = await fetch(`https://shareout.site/v1/artifacts/${artifactId}/screenshot`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${token}` },
});
const shot = await shotRes.json();
if (!shotRes.ok) {
  console.error('Screenshot failed:', shot);
  process.exit(1);
}

console.log('Thumbnail:', shot.thumbnail_url);
console.log('\nTest unfurl:');
console.log(url);
console.log('\nVerify OG tags:');
console.log(`curl -sS "${url}" -A "Slackbot-LinkExpanding 1.0" | grep -E 'og:|twitter:'`);
