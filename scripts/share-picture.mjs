/**
 * The picture a messenger shows beside a link to the game (apps/web/public/share.jpg, 1200x630): the sky of the pages, the mark and what
 * the game is. Made anew after either has changed: node scripts/share-picture.mjs
 */
import { chromium } from '@playwright/test';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const at = (p) => pathToFileURL(resolve(p)).href;
const mark = readFileSync('apps/web/src/components/CastleTiers.tsx', 'utf8').match(/<svg[\s\S]*<\/svg>/)[0]
  .replace('className="castle"', '').replaceAll('strokeWidth', 'stroke-width').replaceAll('strokeDasharray', 'stroke-dasharray').replaceAll('strokeDashoffset', 'stroke-dashoffset').replace('var(--sun)', '#ffb52b');
const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8">
<link rel="stylesheet" href="${at('node_modules/pretendard/dist/web/variable/pretendardvariable.css')}">
<link rel="stylesheet" href="${at('node_modules/@fontsource/noto-serif-kr/600.css')}">
<style>
  * { box-sizing: border-box; margin: 0; }
  body { width: 1200px; height: 630px; background: url('${at('apps/web/public/skyreach.jpg')}') 50% 22% / cover; font-family: 'Pretendard Variable'; color: #213447; word-break: keep-all; }
  div { position: absolute; left: 0; top: 0; bottom: 0; width: 540px; padding: 0 56px; background: rgb(249 251 252 / .94); border-right: 6px solid #ffb52b; display: flex; flex-direction: column; justify-content: center; }
  svg { width: 104px; height: 94px; margin-bottom: 22px; }
  h1 { font: 600 76px/1 'Noto Serif KR'; letter-spacing: .1em; }
  h2 { font-size: 28px; font-weight: 600; color: #b36b06; margin: 14px 0 34px; }
  p { font-size: 29px; line-height: 1.55; }
</style></head><body><div>${mark}<h1>AINCRAD</h1><h2>아인크라드 · 100층의 성</h2>
<p>사냥은 창을 닫아도 이어진다.<br>죽은 캐릭터는 돌아오지 않는다.</p></div></body></html>`;
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  // from a file, so that it may read the fonts and the picture beside it
  mkdirSync('test-results', { recursive: true });
  writeFileSync('test-results/share.html', html);
  await page.goto(at('test-results/share.html'), { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: 'apps/web/public/share.jpg', type: 'jpeg', quality: 84 });
  rmSync('test-results/share.html');
} finally {
  await browser.close();
}
