import { describe, it, expect } from 'vitest';
import type { APIContext } from 'astro';
import { GET } from '../pages/robots.txt';

describe('robots.txt', () => {
  it('allows every crawler, states that AI use is allowed, and names the sitemap', async () => {
    const res = GET({ site: new URL('https://continuo-data.com') } as APIContext);
    expect(await res.text()).toBe([
      'User-agent: *',
      'Content-Signal: search=yes, ai-input=yes, ai-train=yes',
      'Allow: /',
      '',
      'Sitemap: https://continuo-data.com/sitemap-index.xml',
      '',
    ].join('\n'));
  });
});
