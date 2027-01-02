import { mkdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { backUp, restore, type Sql } from './backup.ts';
import { keptCopies } from './beforehand.ts';

/**
 * npm run db:backup                     a copy of a database into data/backup of the project (git leaves it alone)
 * npm run db:backup -- before           instead, the last copy the server made of it before it changed the tables (beforehand.ts)
 * npm run db:restore -- <file> [pglite://<folder>]   into an empty one
 * The address is asked for without being shown, and kept nowhere; BACKUP_DATABASE_URL instead for a script. Docs: DEPLOYMENT.md.
 */
const [what, file, target] = process.argv.slice(2);

function askHidden(question: string): Promise<string> {
  const { stdin, stdout } = process;
  if (!stdin.isTTY) throw new Error('run it in a terminal, or set BACKUP_DATABASE_URL');
  stdout.write(question);
  stdin.setRawMode(true).setEncoding('utf8').resume();
  return new Promise((done) => {
    let typed = '';
    const on = (keys: string) => {
      for (const key of keys.replace(/\u001b\[20[01]~/g, '')) {
        if (key === '\u0003') { stdout.write('\n'); process.exit(130); }
        if (key === '\r' || key === '\n') {
          stdin.off('data', on).setRawMode(false).pause();
          stdout.write('\n');
          done(typed.trim());
          return;
        }
        if (key === '\u007f' || key === '\b') typed = typed.slice(0, -1);
        else if (key >= ' ') typed += key;
      }
      stdout.write(`\r${question}${typed ? `(${typed.length}자 입력됨)` : ''}\u001b[K`);
    };
    stdin.on('data', on);
  });
}

async function connect(url: string): Promise<Sql & { close(): Promise<void> }> {
  if (url.startsWith('pglite://')) {
    const { PGlite } = await import('@electric-sql/pglite');
    const db = new PGlite(resolve(url.slice('pglite://'.length)));
    return { query: async (text, params) => db.query<Record<string, unknown>>(text, params), close: () => db.close() };
  }
  if (!/^postgres(ql)?:\/\//.test(url)) throw new Error('postgresql:// 로 시작하는 주소가 아닙니다. Render의 External Database URL 전체를 붙여 넣어 주세요.');
  const { default: pg } = await import('pg');
  const at = new URL(url);
  const near = ['localhost', '127.0.0.1'].includes(at.hostname);
  // over the internet only encrypted, and only to whom the certificate names
  at.search = '';
  const client = new pg.Client({ connectionString: at.href, connectionTimeoutMillis: 20_000, ...(!near && { ssl: true }) });
  await client.connect();
  return { query: (text, params) => client.query(text, params), close: () => client.end() };
}

try {
  if (!(what === 'backup' && (!file || file === 'before')) && !(what === 'restore' && file)) throw new Error('usage: backup [before] | restore <file> [address]');
  const url = target ?? process.env.BACKUP_DATABASE_URL ?? await askHidden('데이터베이스 주소를 붙여 넣고 Enter (화면에 보이지 않습니다): ');
  const db = await connect(url);
  try {
    if (what === 'backup') {
      const folder = resolve(import.meta.dirname, '../../../../data/backup');
      mkdirSync(folder, { recursive: true });
      const to = resolve(folder, `aincrad-${new Date().toISOString().slice(0, 19).replaceAll(':', '')}.gz`);
      const kept = file ? (await keptCopies(db))[0] : undefined;
      if (file && !kept) throw new Error('서버가 만들어 둔 복사본이 없습니다.');
      if (kept) console.log(`서버가 표를 바꾸기 전에 만든 복사본입니다: ${kept.at.toLocaleString('ko-KR')}`);
      const got = await backUp(db, to, kept);
      const rows = Object.values(got).reduce((n, t) => n + t.rows, 0);
      console.log(`백업을 마쳤습니다: 표 ${Object.keys(got).length}개, ${rows.toLocaleString('ko-KR')}줄, ${(statSync(to).size / 1e6).toFixed(2)} MB (다시 읽어 확인함)`);
      console.log(`계정 ${got.accounts?.rows ?? 0} · 캐릭터 ${got.characters?.rows ?? 0}`);
      console.log(to);
    } else {
      const got = await restore(db, resolve(process.env.INIT_CWD ?? '.', file!));
      console.log(`되살렸습니다: 계정 ${got.accounts?.rows ?? 0} · 캐릭터 ${got.characters?.rows ?? 0} (모든 줄을 대조함)`);
    }
  } finally {
    await db.close();
  }
} catch (err) {
  // never the address, which holds the password
  const e = err as Error & { code?: string };
  console.error(`실패했습니다: ${e.code ? `${e.code} ` : ''}${e.message.replace(/postgres(ql)?:\/\/\S+/g, '(주소)')}`);
  process.exitCode = 1;
}
