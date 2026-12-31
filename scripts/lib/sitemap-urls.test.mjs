import { describe, it, expect } from 'vitest';
import { sitemapUrls, changedSince } from './sitemap-urls.mjs';

describe('sitemapUrls', () => {
  it('returns every <loc> in document order', () => {
    const xml = '<urlset><url><loc>https://s.io/</loc></url><url><loc>https://s.io/blog/</loc><lastmod>x</lastmod></url></urlset>';
    expect(sitemapUrls(xml)).toEqual(['https://s.io/', 'https://s.io/blog/']);
  });

  it('returns an empty array when there are none', () => {
    expect(sitemapUrls('<urlset></urlset>')).toEqual([]);
  });
});

describe('changedSince', () => {
  const xml = [
    '<urlset>',
    '<url><loc>https://s.io/</loc></url>',
    '<url><loc>https://s.io/docs/old/</loc><lastmod>2026-12-01T08:00:00.000Z</lastmod></url>',
    '<url><loc>https://s.io/docs/new/</loc><lastmod>2026-12-30T08:00:00.000Z</lastmod></url>',
    '</urlset>',
  ].join('');

  it('returns the URLs whose lastmod is on or after the date', () => {
    expect(changedSince(xml, new Date('2026-12-30T08:00:00Z'))).toEqual(['https://s.io/docs/new/']);
  });

  it('leaves out a URL without a lastmod, because nothing says that it changed', () => {
    expect(changedSince(xml, new Date('2020-01-01T00:00:00Z'))).toEqual(['https://s.io/docs/old/', 'https://s.io/docs/new/']);
  });
});
