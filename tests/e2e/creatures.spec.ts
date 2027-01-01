import { expect, test } from '@playwright/test';
import { ko } from '@aincrad/shared';
import { BALANCE, habitsOf, HUNTING_AREAS, MONSTERS } from '../../packages/game-data/src/index.ts';
import { openSpecies, pickGround, sidewaysScroll, squeezedText } from './fixtures.ts';
import { newcomer, post } from './people.ts';

/** What lives on a ground, and how each of them wants to be met (A86): told as far as one knows it. */
const FIELD = HUNTING_AREAS['f1-west-field']!, HARE = MONSTERS.drumHare!, TURTLE = MONSTERS.lidTurtle!;
const drum = HARE.abilities.find((a) => a.manner === 'flurry')!, lid = TURTLE.front!;
const facts = (id: string, counts: Record<string, number>) => Object.fromEntries(Object.entries(counts).map(([fact, n]) => [`monster:${id}:${fact}`, n]));

test('the creatures of a ground: how to meet them, as far as one knows it', async ({ page }, info) => {
  await newcomer(page.request, 'kinds');
  // the boar was met, the hare was seen at its drumming once, the turtle is known well; of the worm nobody has heard
  await post(page.request, '/api/dev/knowledge', { counts: {
    [`map:${FIELD.id}:visited`]: 1, ...facts('frenzyBoar', { sighted: 1 }), ...facts(HARE.id, { sighted: 3, [`ability:${drum.id}`]: 1 }),
    ...facts(TURTLE.id, { sighted: 30, attack: 60, ...Object.fromEntries(habitsOf(TURTLE).map((a) => [`ability:${a.id}`, 30])) }),
  } });
  await page.goto('/hunting');
  await pickGround(page, FIELD.nameKo);
  const kind = (name: string) => page.locator('.hloc-monsters > li').filter({ has: page.locator('.hloc-mname', { hasText: name }) });
  await expect(kind('프렌지 보어')).toHaveCount(1);
  await expect(page.locator('.hloc-monsters > li')).toHaveCount(3);

  // one sight of it gives the move a name; what it does and how it is met is not told, here or anywhere on the page
  const hare = kind(HARE.nameKo), turtle = kind(TURTLE.nameKo);
  await expect(hare).toContainText(drum.nameKo);
  await expect(hare.getByRole('button')).toHaveCount(0);
  const page0 = await page.content();
  for (const secret of [drum.factKo, HARE.hintKo!, '그린 웜']) expect(page0.includes(secret), secret).toBe(false);

  // what one knows well stands there: beside the list all of it, in a row of a narrow page its advice, and the rest at a touch
  await expect(turtle).toContainText(TURTLE.hintKo!);
  const open = turtle.getByRole('button', { name: TURTLE.nameKo });
  if (await open.count()) {
    await expect(turtle).not.toContainText(lid.factKo);
    await open.click();
    await expect(open).toHaveAttribute('aria-expanded', 'true');
  }
  await expect(turtle).toContainText(`${lid.nameKo} — ${lid.factKo}`);
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  expect(await squeezedText(page)).toEqual([]);
  await turtle.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `test-results/screens/${info.project.name}/creatures-ground.png` });

  // a guess is enough to hear what the drumming is, and its chip says so among the moves
  await post(page.request, '/api/dev/knowledge', { counts: facts(HARE.id, { [`ability:${drum.id}`]: BALANCE.knowledge.thresholds.ability[0] }) });
  await page.goto('/hunting?view=monsters');
  await openSpecies(page, HARE.nameKo);
  const moves = page.getByRole('group', { name: HARE.nameKo });
  await moves.getByText('동작별 대응과 경직 판정').click();
  const drumming = moves.locator('.move').filter({ hasText: drum.nameKo });
  await expect(drumming.getByText(ko.hunting.moves.manner.flurry.name, { exact: true })).toBeVisible();
  await expect(drumming).toContainText(ko.hunting.moves.manner.flurry.advice);
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  expect(await squeezedText(page)).toEqual([]);
  await drumming.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `test-results/screens/${info.project.name}/creatures-moves.png` });
});
