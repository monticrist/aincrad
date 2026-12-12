import type { ApiError, DashboardResponse, MeResponse } from '@aincrad/shared';

export class ApiFailure extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(code);
  }
}

async function call<T>(method: 'GET' | 'POST', url: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: body !== undefined ? { 'content-type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiFailure(0, 'network');
  }
  if (!res.ok) {
    const err = (await res.json().catch(() => ({ error: 'generic' }))) as Partial<ApiError>;
    throw new ApiFailure(res.status, err.error ?? 'generic');
  }
  return (await res.json()) as T;
}

export const api = {
  me: () => call<MeResponse>('GET', '/api/me'),
  devLogin: (name: string) => call<{ ok: true }>('POST', '/api/auth/dev-login', { name }),
  logout: () => call<{ ok: true }>('POST', '/api/auth/logout', {}),
  dashboard: () => call<DashboardResponse>('GET', '/api/dashboard'),
  createCharacter: (name: string, startingWeapon: string) =>
    call<DashboardResponse>('POST', '/api/characters', { name, startingWeapon }),
  chooseGrowth: (choiceId: string, optionIndex: number) =>
    call<DashboardResponse>('POST', '/api/character/growth', { choiceId, optionIndex }),
  slotSkill: (skillId: string, slot: number | null) =>
    call<DashboardResponse>('POST', '/api/character/skills/slot', { skillId, slot }),
  startTraining: (skillId: string) => call<DashboardResponse>('POST', '/api/activity/start', { type: 'training', skillId }),
  stopActivity: () => call<DashboardResponse>('POST', '/api/activity/stop', {}),
  devAdvance: (minutes: number) => call<DashboardResponse>('POST', '/api/dev/advance', { minutes }),
};
