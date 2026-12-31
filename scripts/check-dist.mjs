#!/usr/bin/env node
// Checks the built site for faults that a browser does not show: e-mail addresses that Cloudflare would hide
// from crawlers, links that cost a redirect, and redirects that lead nowhere. CI runs it after astro build.
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { unguardedEmails, linksWithoutSlash, deadRedirects } from './lib/dist-checks.mjs';

const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
const log = (msg) => console.error(`[check-dist] ${msg}`);

/** Does the built site have a file for this address? A page is served from its folder's index.html. */
const exists = (url) => existsSync(path.join(DIST, url.endsWith('/') ? `${url}index.html` : url));

async function main() {
  const files = (await readdir(DIST, { recursive: true })).filter((f) => f.endsWith('.html'));
  if (files.length === 0) throw new Error('no pages in dist; build first');
  const pages = new Set(files.filter((f) => path.basename(f) === 'index.html').map((f) => `/${f.slice(0, -'index.html'.length)}`));

  const faults = [];
  for (const file of files) {
    const html = await readFile(path.join(DIST, file), 'utf8');
    for (const email of unguardedEmails(html)) faults.push(`${file}: ${email} is outside <!--email_off-->, so Cloudflare hides it`);
    for (const link of linksWithoutSlash(html, pages)) faults.push(`${file}: the link ${link} misses its final slash`);
  }
  for (const rule of deadRedirects(await readFile(path.join(DIST, '_redirects'), 'utf8'), exists)) {
    faults.push(`_redirects: ${rule} leads to no page`);
  }

  faults.forEach(log);
  if (faults.length > 0) process.exit(1);
  log(`${files.length} pages, no faults`);
}

main().catch((err) => {
  log(`FAILED: ${err.message}`);
  process.exit(1);
});
