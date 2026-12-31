// Checks on the built site for faults that a browser does not show. scripts/check-dist.mjs runs them.

const GUARDED_RE = /<!--email_off-->[\s\S]*?<!--\/email_off-->/g;
const EMAIL_RE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

/**
 * E-mail addresses that Cloudflare would replace with "[email protected]" and a script.
 * It leaves an address alone between <!--email_off--> and <!--/email_off-->.
 */
export function unguardedEmails(html) {
  return html.replace(GUARDED_RE, '').match(EMAIL_RE) ?? [];
}

/** Links to one of `pages` ("/docs/deploy/") without the final slash. Cloudflare Pages answers each with a redirect. */
export function linksWithoutSlash(html, pages) {
  return [...html.matchAll(/href="(\/[^"#?]*)([^"]*)"/g)]
    .filter(([, path]) => pages.has(`${path}/`))
    .map(([, path, rest]) => path + rest);
}

/** Rules of a _redirects file whose target `exists` does not know, as "from -> to". */
export function deadRedirects(text, exists) {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => line.split(/\s+/))
    .filter(([, to]) => !exists(to.split('#')[0]))
    .map(([from, to]) => `${from} -> ${to}`);
}
