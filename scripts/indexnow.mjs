#!/usr/bin/env node
// Tells IndexNow which pages to crawl again. Bing uses it, and so do the services that read Bing's index,
// ChatGPT search among them.
//
//   node scripts/indexnow.mjs                            every page of the site just built in dist/
//   node scripts/indexnow.mjs --changed-within-hours 48  the pages of the live site that changed since then
//   --dry-run                                            print the payload and send nothing
//
// CI runs the first form on every push to main. Cloudflare Pages deploys in parallel, so the crawl may land a
// minute before the new build; IndexNow queues the fetch, so that is fine. .github/workflows/indexnow.yml runs the
// second form every day.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { sitemapUrls, changedSince } from './lib/sitemap-urls.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOST = 'continuo-data.com';
const KEY_FILE = 'indexnow-key.txt';
const log = (msg) => console.error(`[indexnow] ${msg}`);

async function builtPages() {
  const urls = sitemapUrls(await readFile(path.join(ROOT, 'dist/sitemap-0.xml'), 'utf8'));
  if (urls.length === 0) throw new Error('no URLs in dist/sitemap-0.xml; build first');
  return urls;
}

async function livePagesChangedWithin(hours) {
  if (!(hours > 0)) throw new Error('--changed-within-hours needs a number above 0');
  const sitemap = `https://${HOST}/sitemap-0.xml`;
  const res = await fetch(sitemap);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${sitemap}`);
  return changedSince(await res.text(), new Date(Date.now() - hours * 3_600_000));
}

async function main() {
  const { values: args } = parseArgs({
    options: { 'changed-within-hours': { type: 'string' }, 'dry-run': { type: 'boolean', default: false } },
  });
  const hours = args['changed-within-hours'];
  const urlList = hours === undefined ? await builtPages() : await livePagesChangedWithin(Number(hours));
  if (urlList.length === 0) {
    log(`no page changed in the last ${hours} hours`);
    return;
  }

  const key = (await readFile(path.join(ROOT, 'public', KEY_FILE), 'utf8')).trim();
  const payload = { host: HOST, key, keyLocation: `https://${HOST}/${KEY_FILE}`, urlList };
  if (args['dry-run']) {
    console.log(JSON.stringify(payload, null, 2));
    return;
  }

  const res = await fetch('https://api.indexnow.org/indexnow', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(payload),
  });
  log(`${res.status} ${res.statusText} for ${urlList.length} URLs`);
  if (res.status !== 200 && res.status !== 202) process.exit(1);
}

main().catch((err) => {
  log(`FAILED: ${err.message}`);
  process.exit(1);
});
