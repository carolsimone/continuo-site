import { describe, it, expect } from 'vitest';
import { unguardedEmails, linksWithoutSlash, deadRedirects } from './dist-checks.mjs';

describe('unguardedEmails', () => {
  it('finds an address outside the email_off comments', () => {
    const html = '<main><!--email_off--><p>admin@example.com</p><!--/email_off--></main><footer>hi@s.io</footer>';
    expect(unguardedEmails(html)).toEqual(['hi@s.io']);
  });

  it('accepts an address inside them, over many elements and lines', () => {
    const html = '<!--email_off-->\n<p>a@s.io</p>\n<pre>-d username=b@s.io</pre>\n<!--/email_off-->';
    expect(unguardedEmails(html)).toEqual([]);
  });

  it('counts an address after a comment that is never closed as unguarded', () => {
    expect(unguardedEmails('<!--email_off--><p>a@s.io</p>')).toEqual(['a@s.io']);
  });
});

describe('linksWithoutSlash', () => {
  const pages = new Set(['/docs/deploy/', '/blog/']);

  it('finds a link to a page that lacks the final slash, with or without an anchor', () => {
    const html = '<a href="/docs/deploy">a</a> <a href="/docs/deploy#x">b</a> <a href="/blog/">c</a>';
    expect(linksWithoutSlash(html, pages)).toEqual(['/docs/deploy', '/docs/deploy#x']);
  });

  it('leaves files, anchors and other sites alone', () => {
    const html = '<a href="/rss.xml">a</a> <a href="#top">b</a> <a href="https://x.io/docs/deploy">c</a>';
    expect(linksWithoutSlash(html, pages)).toEqual([]);
  });
});

describe('deadRedirects', () => {
  it('finds a redirect whose target the site does not have', () => {
    const redirects = '# old addresses\n/a  /docs/deploy/  301\n/b  /gone/  301\n\n/c  /sitemap-index.xml  301\n';
    const exists = (p) => ['/docs/deploy/', '/sitemap-index.xml'].includes(p);
    expect(deadRedirects(redirects, exists)).toEqual(['/b -> /gone/']);
  });

  it('ignores the anchor of a target', () => {
    expect(deadRedirects('/a /docs/deploy/#x 301', (p) => p === '/docs/deploy/')).toEqual([]);
  });
});
