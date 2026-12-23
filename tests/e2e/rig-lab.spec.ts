import { expect, test } from '@playwright/test';
import { sidewaysScroll } from './fixtures.ts';

test('v0.4 equipment follows the chosen animation and supports absolute seek', async ({page}, info) => {
  test.setTimeout(90000);
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/rig-lab');
  const show=page.getByLabel('장비 표시',{exact:true});
  const canvas=page.locator('.rig-view canvas');
  const frame=()=>canvas.evaluate(el=>{
    const pixels=(el as HTMLCanvasElement).getContext('2d')!.getImageData(0,0,512,512).data;
    let hash=0, count=0;
    // Compare silhouettes. Premultiplied edge colours vary after a GPU-to-CPU canvas readback.
    for(let i=3;i<pixels.length;i+=4)if(pixels[i]){count++; hash=Math.imul(hash^i,16777619);}
    return {hash,count};
  });
  const action=page.getByLabel('동작',{exact:true});
  const scrub=page.locator('.rig-tools input[type=range]').last();
  await expect(page.getByRole('status')).toContainText('도끼 · 방패');
  await page.getByRole('button',{name:'일시 정지'}).click();
  for(const weapon of ['axe','spear']){
    if(weapon==='spear')await page.getByRole('button',{name:'창',exact:true}).click();
    await expect(page.getByRole('status')).toContainText(weapon==='axe'?'도끼 · 방패':'창 ·');
    const names=await action.locator('option').evaluateAll(opts=>opts.map(o=>(o as HTMLOptionElement).value));
    expect(names).toHaveLength(6);
    for(const name of names){
      await action.selectOption(name);
      // The spear thrust holds its pose at 0.35 s. Sample moving frames in both sets.
      const sample=0.8;
      await scrub.fill(String(sample));
      await expect(scrub).toHaveValue(String(sample));
      await expect(page.locator('.rig-tools')).toContainText(sample.toFixed(2)+' /');
      const attached=await frame();
      expect(attached.count).toBeGreaterThan(2000);
      await show.uncheck();
      await expect.poll(async()=>(await frame()).count).toBeLessThan(attached.count);
      await show.check();
      await expect.poll(frame).toEqual(attached);
      if(name===names[0]){
        await page.getByRole('button',{name:'다음 프레임'}).click();
        expect(Number(await scrub.inputValue())).toBeCloseTo(sample+1/60,5);
        await expect.poll(frame).not.toEqual(attached);
        await page.getByRole('button',{name:'이전 프레임'}).click();
        expect(Number(await scrub.inputValue())).toBeCloseTo(sample,5);
        await expect.poll(frame).toEqual(attached);
        await page.screenshot({path:'test-results/screens/'+info.project.name+'/rig-'+weapon+'.png',fullPage:true});
      }
    }
    expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  }
  for(const speed of ['0.25','0.5','1']){
    await page.getByLabel('재생 속도').selectOption(speed);
    const t=await scrub.inputValue();
    await page.getByRole('button',{name:'재생',exact:true}).click();
    await expect.poll(()=>scrub.inputValue()).not.toBe(t);
    await page.getByRole('button',{name:'일시 정지'}).click();
  }
  expect(errors).toEqual([]);
});

test('a seeded raid uses the real rig and preserves the fallback on GLB load failure', async ({page}, info) => {
  test.setTimeout(90000);
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  const login=await page.request.post('/api/auth/dev-login',{data:{name:'rig'+Date.now()}});
  expect(login.ok()).toBe(true);
  await page.goto('/raid-lab?preset=party6&rules=combat-1.9&seed=7&loadout=experienced&rig=1');
  const res=page.waitForResponse(r=>r.url().includes('/raid-lab/run'));
  await page.getByText('새 레이드 시작',{exact:true}).click();
  const result=await (await res).json();
  expect(result.rulesVersion).toBe('combat-1.9');
  await page.getByText('일시 정지',{exact:true}).click();
  const status=page.locator('.stg-lod');
  const toggle=page.getByRole('checkbox',{name:/3D/}).first();
  await expect(status).toContainText('3D 준비됨');
  const stage=page.locator('canvas.stg-canvas');
  const boss=result.view.units.find((u:{boss:boolean})=>u.boss);
  await expect(stage).toBeVisible();
  await stage.screenshot({path:'test-results/screens/'+info.project.name+'/rig-hall.png'});
  await page.locator('.stg select').first().selectOption('unit:'+boss.id);
  const scrub=page.locator('.rl-scrub');
  for(const t of [1,3,33,35,66]){
    await scrub.fill(String(t));
    await page.waitForTimeout(550);
    await stage.screenshot({path:'test-results/screens/'+info.project.name+'/rig-t'+t+'.png'});
  }
  await toggle.uncheck();
  await page.route('**/illfang_axe.glb*',route=>route.abort());
  await toggle.check();
  await expect(status).toContainText('Canvas 대체');
  await expect(stage).toBeVisible();
  expect(await scrub.inputValue()).toBe('66');
  // A short expedition rarely reaches 25%. Replay its real frames with both visible phase events at one tick.
  await toggle.uncheck();
  await page.unroute('**/illfang_axe.glb*');
  const events=[...result.view.events,
    {t:60,k:'phase',u:boss.id,nameKo:'근위병 호출'},
    {t:60,k:'phase',u:boss.id,nameKo:'무기 교체',weaponChange:'spear'},
  ].sort((a,b)=>a.t-b.t).map((e,seq)=>({...e,seq}));
  await page.route('**/raid-lab/run',route=>route.fulfill({json:{...result,view:{...result.view,events}}}));
  await toggle.check();
  await page.getByText('새 레이드 시작',{exact:true}).click();
  await page.getByText('일시 정지',{exact:true}).click();
  for(const [t,clip] of [[59,/^axe_/],[60,/^spear_/],[66,/^spear_/],[59,/^axe_/]] as const){
    await scrub.fill(String(t));
    await expect(stage).toHaveAttribute('data-boss-clip',clip);
  }
  expect(errors).toEqual([]);
});
