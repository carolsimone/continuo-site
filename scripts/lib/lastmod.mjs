// Last-modified dates for the sitemap, read straight from content frontmatter.
// astro.config.mjs cannot use astro:content, so this reads the files itself.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { parse } from 'yaml';

/** Frontmatter of a markdown file as an object, or {} when there is none. */
export function frontmatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n/);
  return m ? parse(m[1]) ?? {} : {};
}

/**
 * Map of site pathname -> ISO date. A blog post uses `updated`, or `date` when it has no `updated`; a doc uses
 * `sourceDate`. The blog index takes the date of its most recently changed post. Drafts are skipped.
 */
export async function contentLastmod(contentDir) {
  const out = new Map();
  const collect = async (sub, dateOf) => {
    const dir = path.join(contentDir, sub);
    for (const file of await readdir(dir)) {
      if (!file.endsWith('.md')) continue;
      const fm = frontmatter(await readFile(path.join(dir, file), 'utf8'));
      const date = dateOf(fm);
      if (fm.draft || !date) continue;
      out.set(`/${sub}/${file.slice(0, -3)}/`, new Date(date).toISOString());
    }
  };
  await collect('blog', (fm) => fm.updated ?? fm.date);
  const newest = [...out.values()].sort().at(-1);
  if (newest) out.set('/blog/', newest);
  await collect('docs', (fm) => fm.sourceDate);
  return out;
}
