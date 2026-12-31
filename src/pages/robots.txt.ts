import type { APIContext } from 'astro';

/**
 * Allow every crawler. The AI-bot policy for this site is "allow all" (spec, Decisions), and Content-Signal says so
 * to the crawlers that read it: the text may be searched, used in an AI answer and used for training.
 */
export function GET(context: APIContext) {
  const body = [
    'User-agent: *',
    'Content-Signal: search=yes, ai-input=yes, ai-train=yes',
    'Allow: /',
    '',
    `Sitemap: ${new URL('/sitemap-index.xml', context.site)}`,
    '',
  ].join('\n');
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
