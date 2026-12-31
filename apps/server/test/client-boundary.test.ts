import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as publicData from '@aincrad/game-data/public';

const webSrc = resolve(__dirname, '../../web/src');
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.(tsx?|css)$/.test(f) ? [p] : [];
  });
}

describe('client data boundary', () => {
  it('the web app imports only the client-safe game-data entry, never the engine or hidden data', () => {
    const offenders = files(webSrc).filter((f) => {
      const s = readFileSync(f, 'utf8');
      return /from '@aincrad\/game-data'/.test(s) || /@aincrad\/game-engine'/.test(s) || /game-data\/src\/(monsters|floors|items|attacks|stories|errands|chests|sights|fieldBeasts|townWorks)/.test(s);
    });
    expect(offenders).toEqual([]);
  });

  it('the public entry exposes no monster, area or item tables', () => {
    const keys = Object.keys(publicData);
    for (const hidden of ['MONSTERS', 'getMonster', 'HUNTING_AREAS', 'getHuntingArea', 'ITEMS', 'getItem', 'shopStock', 'shopWeapon', 'QUESTS', 'ERRANDS', 'getErrand', 'ERRAND_LOTS', 'CHESTS', 'getChest', 'TOWN_WORKS', 'getTownWork']) {
      expect(keys).not.toContain(hidden);
    }
  });
});
