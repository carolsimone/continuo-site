/** Every <loc> in a sitemap XML, in document order. */
export function sitemapUrls(xml) {
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
}

/** The URLs whose <lastmod> is on or after `since`, in document order. A URL without a <lastmod> is left out. */
export function changedSince(xml, since) {
  return [...xml.matchAll(/<url>[\s\S]*?<\/url>/g)]
    .map(([entry]) => ({ entry, lastmod: entry.match(/<lastmod>([^<]+)<\/lastmod>/)?.[1] }))
    .filter(({ lastmod }) => lastmod && new Date(lastmod) >= since)
    .flatMap(({ entry }) => sitemapUrls(entry));
}
