/**
 * The link somebody came by (/i/<code>): kept until their first character is made, through the way to Google and back. A browser that
 * keeps nothing loses it, and nothing else.
 */
const KEY = 'aincrad.invite', CODE = /^\/i\/([a-z0-9]{8})\/?$/;

export function rememberInvite(path = location.pathname): void {
  const code = CODE.exec(path)?.[1];
  if (code) try { localStorage.setItem(KEY, code); } catch { /* no storage */ }
}
export function invite(): string | null {
  try { return localStorage.getItem(KEY); } catch { return CODE.exec(location.pathname)?.[1] ?? null; }
}
export function forgetInvite(): void {
  try { localStorage.removeItem(KEY); } catch { /* no storage */ }
}
