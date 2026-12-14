// QA on the local network: runs the normal dev stack (server :8787 + web :5180), reachable from other
// machines on the same Wi-Fi/LAN, with dev login protected by a one-time access code.
import { spawn } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { networkInterfaces } from 'node:os';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
const code = process.env.DEV_ACCESS_CODE || Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
const port = Number(process.env.PORT_WEB ?? 5180);

const isPrivate = (ip) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
const addresses = Object.entries(networkInterfaces())
  .flatMap(([name, list]) => (list ?? []).map((a) => ({ name, ...a })))
  .filter((a) => a.family === 'IPv4' && !a.internal)
  .sort((a, b) => Number(isPrivate(b.address)) - Number(isPrivate(a.address)));

const line = '─'.repeat(56);
console.log(`\n${line}\n AINCRAD QA — 같은 네트워크에서 접속\n${line}`);
console.log(` 이 PC:        http://localhost:${port}`);
for (const a of addresses) console.log(` 다른 기기:    http://${a.address}:${port}   (${a.name}${isPrivate(a.address) ? ' · 같은 공유기/사내망' : ' · 같은 VPN에 접속한 사람만'})`);
console.log(` 접속 코드:    ${code}   (개발용 로그인 화면에서 입력)`);
console.log(' 안 열리면:    Windows 방화벽에서 TCP ' + port + ' 인바운드 허용이 필요합니다 (README 참고)');
console.log(` 종료:         Ctrl+C\n${line}\n`);

const child = spawn('npm', ['run', 'dev'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: { ...process.env, ALLOW_LAN: 'true', DEV_LOGIN: 'true', DEV_ACCESS_CODE: code },
});
const stop = () => child.kill('SIGINT');
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
child.on('exit', (c) => process.exit(c ?? 0));
