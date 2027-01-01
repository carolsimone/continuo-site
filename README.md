# continuo-site

Source of https://continuo-data.com. Landing page, blog, and a read-only mirror of five docs from [continuo](https://github.com/carolsimone/continuo).

## Stack

Astro, static output, on Cloudflare Pages. Decided 2026-09-03, not revisited this quarter. Design: `docs/superpowers/specs/2026-09-03-continuo-site-design.md` in the continuo-strategy repo.

## Run

```bash
npm ci
npm run sync-docs   # fetches the mirrored docs from continuo main
npm run dev
```

## Test

```bash
npm test              # unit tests
npm run check         # astro check
npm run build         # sync the docs, build dist/
npm run check-dist    # faults in dist/ that a browser does not show
```

## Docs mirror

`docs.manifest.yaml` lists the continuo files shown under `/docs`. Add an entry, rebuild. Source of truth stays in continuo. continuo CI triggers a rebuild when a listed file changes.

Each entry has a `search_title`, which becomes the page's `<title>`, and a `description` of at most 160 characters, which search results and `/llms.txt` show. The sync fails when one is missing or too long.

## Blog posts

The frontmatter of a post has `title`, `description`, `date`, `draft` and, when they apply, `video` and `updated`. `video` is the ID of a YouTube video, which must be in HD, because the page shows its 1280x720 picture. Set `updated` to the day of an edit that changes the content. The page shows it, and search engines get it as `dateModified` and as the page's date in the sitemap.

Every date on a page is the day in UTC, whatever the time zone of the machine that builds the site. `displayDate` in `src/lib/dates.ts` writes it.

## Crawlers and answer engines

- **Access.** `/robots.txt` allows every crawler, and its `Content-Signal` line allows search, AI answers and training. Cloudflare's "Block AI bots" and managed robots.txt must stay off in the dashboard, or Cloudflare prepends its own rules.
- **E-mail addresses.** On continuo-data.com, Cloudflare replaces each e-mail address in a page with `[email protected]` and a script that shows it again. A crawler that runs no script would read broken commands. `Base.astro` puts the page content between `<!--email_off-->` and `<!--/email_off-->`, and Cloudflare leaves that part alone. `npm run check-dist` fails on an address outside these comments. A local build and `pages.dev` never show the replacement.
- **Questions.** `src/lib/faq.ts` holds the questions and answers that the landing page and `/llms.txt` show. Check each answer when a chart release changes what continuo does.
- **Text versions.** `/llms.txt` is the short index, `/llms-full.txt` has every page inline, and each doc and post has a Markdown twin at the same path with `.md`. `public/_headers` names them in a `Link` header for AI agents, and marks them `noindex` so that a search engine shows the HTML page and not its copy.
- **One address per page.** `public/_headers` marks every page on `continuo-site.pages.dev` `noindex`. `public/_redirects` answers the addresses of removed pages, and `/sitemap.xml`, which some crawlers ask for although `robots.txt` names `/sitemap-index.xml`. A link inside the site ends with a slash, or it costs a redirect: `npm run check-dist` fails on one that does not, and on a redirect that leads to no page.
- **IndexNow.** `public/indexnow-key.txt` is the key. `ci.yml` submits every page on a push to main. A changed doc rebuilds the site without a push, so `indexnow.yml` submits the pages that changed in the last 48 hours, once a day. `npm run indexnow -- --dry-run` prints the payload.
