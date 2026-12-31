#!/usr/bin/env node
// Fetches the docs listed in docs.manifest.yaml from the continuo repo,
// rewrites links, and writes them into src/content/docs. Runs before astro build.
import { mkdir, rm, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseManifest } from './lib/manifest.mjs';
import { rewriteLinks, extractTitle, buildDocFrontmatter } from './lib/rewrite-links.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'src/content/docs');
const ASSETS_DIR = path.join(ROOT, 'public/docs-assets');

const log = (msg) => console.error(`[sync-docs] ${msg}`);

async function fetchOk(url, init) {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  return res;
}

/** Short SHA and committer date of the last commit that touched `filePath`. Falls back to the ref and now. */
async function latestCommit(repo, ref, filePath) {
  const url = `https://api.github.com/repos/${repo}/commits?path=${encodeURIComponent(filePath)}&sha=${ref}&per_page=1`;
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'continuo-site-sync' };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const fallback = { sha: ref, date: new Date().toISOString() };
  try {
    const [first] = await (await fetchOk(url, { headers })).json();
    if (!first?.sha) return fallback;
    return { sha: first.sha.slice(0, 7), date: first.commit.committer.date };
  } catch (err) {
    log(`commit lookup failed for ${filePath} (${err.message}); using "${ref}" and now`);
    return fallback;
  }
}

async function main() {
  const manifest = parseManifest(await readFile(path.join(ROOT, 'docs.manifest.yaml'), 'utf8'));
  const { source_repo: repo, ref, docs } = manifest;
  const routes = new Map(docs.map((d) => [d.path, `/docs/${d.slug}/`]));
  const raw = (p) => `https://raw.githubusercontent.com/${repo}/${ref}/${p}`;

  await rm(OUT_DIR, { recursive: true, force: true });
  await rm(ASSETS_DIR, { recursive: true, force: true });
  await mkdir(OUT_DIR, { recursive: true });
  await writeFile(path.join(OUT_DIR, '.gitkeep'), '');

  for (const [i, doc] of docs.entries()) {
    const source = await (await fetchOk(raw(doc.path))).text();
    const { sha, date } = await latestCommit(repo, ref, doc.path);
    const { title, body } = extractTitle(source, doc.title);
    const { markdown, images } = rewriteLinks(body, { sourcePath: doc.path, slug: doc.slug, repo, ref, routes });

    for (const img of images) {
      const dest = path.join(ROOT, img.publicPath);
      await mkdir(path.dirname(dest), { recursive: true });
      const bytes = Buffer.from(await (await fetchOk(raw(img.repoPath))).arrayBuffer());
      await writeFile(dest, bytes);
    }

    const frontmatter = buildDocFrontmatter({
      title,
      searchTitle: doc.search_title,
      tab: doc.title,
      order: i + 1,
      description: doc.description,
      sourcePath: doc.path,
      sourceSha: sha,
      sourceDate: date,
      syncedAt: new Date().toISOString(),
      editUrl: `https://github.com/${repo}/edit/${ref}/${doc.path}`,
    });
    await writeFile(path.join(OUT_DIR, `${doc.slug}.md`), frontmatter + markdown);
    log(`${doc.path} -> src/content/docs/${doc.slug}.md (${sha}, ${images.length} images)`);
  }
}

main().catch((err) => {
  log(`FAILED: ${err.message}`);
  process.exit(1);
});
