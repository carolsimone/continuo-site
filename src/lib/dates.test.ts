import { afterEach, describe, it, expect, vi } from 'vitest';
import { displayDate } from './dates';

describe('displayDate', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  // localDay is the day on that machine's own calendar. It shows that the test runs in the time zone it names.
  it.each([
    { zone: 'America/Los_Angeles', localDay: 22 },
    { zone: 'UTC', localDay: 23 },
    { zone: 'Pacific/Kiritimati', localDay: 23 },
  ])('shows the day of the frontmatter when the site is built in $zone', ({ zone, localDay }) => {
    vi.stubEnv('TZ', zone);
    const updated = new Date('2026-12-23');
    expect(updated.getDate()).toBe(localDay);
    expect(displayDate(updated)).toBe('23 Dec 2026');
  });

  it.each([
    { zone: 'America/Los_Angeles', localDay: 31 },
    { zone: 'UTC', localDay: 31 },
    { zone: 'Pacific/Kiritimati', localDay: 1 },
  ])('shows the UTC day of a moment when the site is built in $zone', ({ zone, localDay }) => {
    vi.stubEnv('TZ', zone);
    const syncedAt = new Date('2026-12-31T18:02:11.085Z');
    expect(syncedAt.getDate()).toBe(localDay);
    expect(displayDate(syncedAt)).toBe('31 Dec 2026');
  });
});
