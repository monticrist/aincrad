import { FIELD_VERSION, indexActions, type StageView, type StageEventView } from '@aincrad/shared';

export const scenarios = ['solo','multi','clash','broke','relay','cover','cut','death','rejoin','settle','hide','camp','found'] as const;
export type Scenario = typeof scenarios[number];

/** Deterministic, already committed fixture. No simulation code or server secrets in the browser. */
export function mockPacket(scenario: Scenario, names: { foe: string; partner: string; skill: string; move: string; dish?: string; blade?: string }) {
  const { foe, partner, skill, move, dish = '', blade = '' } = names;
  const ev: StageEventView[] = [{t:0,k:'enc',name:foe,sprite:'beast',amb:false}];
  const paired = scenario === 'relay' || scenario === 'cover' || scenario === 'rejoin' || scenario === 'camp';
  const act = { k:'act', a:'skill', skill, skillId:'slant', s:1100, d:2100 } as const;
  const wind = { k:'wind', ability:move, w:950 } as const;
  const hit = { k:'hit', skill, dmg:30, m:0.7 } as const;
  const mon = { k:'mon', res:'hit', ability:move, dmg:40, h:60 } as const;
  switch (scenario) {
    case 'solo':
      ev.push({t:550,...wind},{t:1500,...mon},{t:2200,...act},{t:3300,...hit});
      break;
    case 'multi':
      ev.push({t:650,...act,skillId:'horizontalSquare'},
        ...[0,1,2,3].map(n=>({t:1750+n*315,...hit,action:1,dmg:19,m:(81-19*n)/100})));
      break;
    case 'clash':
      ev.push({t:500,...act},{t:650,...wind},{t:1600,...hit,dmg:20,m:0.8},
        {t:1600,k:'clash',i:0,durability:99,action:1},{t:1600,...mon,dmg:26,h:74});
      break;
    case 'broke':
      ev.push({t:500,...act},{t:650,...wind},{t:1600,...hit,dmg:20,m:0.8},{t:1600,k:'clash',i:0,durability:0,action:1},
        {t:1600,k:'broke',weaponKo:blade,nextKo:null,weapon:null},{t:1600,...mon,dmg:26,h:74},{t:3400,k:'act',a:'basic',d:1400},{t:3400,k:'hit',skill:null,dmg:3,m:0.77});
      break;
    case 'relay':
    case 'rejoin':
      ev.push({t:500,...act},{t:1100,...act,i:1},{t:1600,...hit},
        {t:1600,k:'switch',from:0,to:1,prepared:1},
        {t:2200,k:'ally',i:1,skill,dmg:35,m:0.35},
        {t:3100,...wind,tgt:1},{t:4050,...mon,tgt:1,ah:60,h:100},
        {t:4800,k:'regen',i:1,h:63,gain:3,relieved:false,potion:true});
      break;
    case 'cover':
      ev.push({t:850,...wind},{t:1450,k:'switch',from:0,to:1,cover:1},
        {t:1800,...mon,res:'guard',tgt:1,ah:85,h:100,dmg:15});
      break;
    case 'cut':
      ev.push({t:400,...wind},{t:700,...act},{t:1350,...mon,startup:1},{t:1350,k:'cut',skill});
      break;
    case 'death':
      ev.push({t:600,...wind},{t:1550,...mon},{t:2350,...wind},{t:3300,...mon,dmg:60,h:0},{t:3300,k:'dead'});
      break;
    case 'settle':
      ev.splice(0,1,{t:0,k:'camp',why:'rest',known:true,setup:2},{t:0,k:'regen',i:0,h:58,gain:6,relieved:false,potion:false});
      break;
    case 'hide':
      ev.splice(0,1,{t:0,k:'camp',why:'rest',known:false},{t:0,k:'regen',i:0,h:67,gain:15,relieved:false,potion:false});
      break;
    case 'camp':
      ev.splice(0,1,{t:0,k:'camp',why:'stress',known:true,fish:1,cookKo:dish},{t:0,k:'regen',i:0,h:67,gain:15,relieved:false,potion:false});
      break;
    case 'found':
      ev.unshift({t:0,k:'camp',why:'rest',known:false},{t:0,k:'regen',i:0,h:67,gain:15,relieved:false,potion:false});
      ev.push({t:550,...wind},{t:1500,...mon,dmg:20,h:47},{t:2200,...act},{t:3300,...hit,dmg:100,m:0},{t:3300,k:'kill',h:47,effort:0,xp:0,col:0,drops:[]});
      break;
  }
  const resting = ev[0]?.k === 'camp';
  const packet: StageView = { version:FIELD_VERSION, scene:'meadow', weapon:'oneHandedSword', boutMs:15000, cursor:15000,
    bouts:[{ encounterId:'lab/'+scenario, at:new Date(0).toISOString(), phase:'hunting', h0:resting?52:100, maxHp:100,
      dur:ev.at(-1)!.t, slots:paired?[0,3]:[0], ev:indexActions(ev),
      party:paired?[{name:partner,role:'striker',weapon:'oneHandedSword',kind:'npc',hp:100,maxHp:100}]:[] }] };
  return JSON.stringify(packet);
}
