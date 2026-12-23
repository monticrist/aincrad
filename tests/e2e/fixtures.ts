import { expect, type Page } from '@playwright/test';

/**
 * Dev-only QA fixtures (server routes exist only with DEV_LOGIN). They pin randomness; they never change rules:
 * - the origin of the next character (attributes, features, character seed), before it is created;
 * - the hunt's random state, together with the dev time skip, before any bout has been settled.
 * apps/server/test/dev-fixture.api.test.ts checks the server side of both.
 */
export async function pinOrigin(page: Page, seed: number) {
  expect((await page.request.post('/api/dev/origin', { data: { seed } })).ok()).toBe(true);
}

/** Skip time on the current activity from a pinned random state, then show the settled result. */
export async function advancePinned(page: Page, minutes: number, rngState: number) {
  const res = await page.request.post('/api/dev/advance', { data: { minutes, rngState } });
  expect(res.ok(), await res.text()).toBe(true);
  await page.reload();
}

/**
 * By how much the page is wider than the screen it was opened on: over 0, it scrolls sideways. Measured against the size asked
 * for, because a phone widens its own `innerWidth` to a page that is too wide, and a comparison with that finds nothing.
 */
export const sidewaysScroll = (page: Page) =>
  page.evaluate((width) => document.documentElement.scrollWidth - width, page.viewportSize()!.width);
