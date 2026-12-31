/**
 * A date as a page shows it: "23 Dec 2026". It is the day in UTC, whatever the time zone of the machine that builds
 * the site, so it is the day that the frontmatter, schema.org, the sitemap and the Markdown twin name.
 */
export function displayDate(date: Date): string {
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}
