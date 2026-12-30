import { isOrder, type CombatInit, type CombatState, type Command, type MissionRuntime, type OrderCommand } from '@aincrad/game-engine';
import { ko, type BattleOperationView, type MissionStep, type MissionView, type OrderView, type PositionRef, type ZoneDef } from '@aincrad/shared';
import { BALANCE } from '@aincrad/game-data';

const O = ko.operation;
const R = BALANCE.raid;

interface Viewer {
  viewerParty: string;
  raidLeader: boolean;
  ledParty: string | null;
  over: boolean;
  leaders: { id: string; name: string }[];
}

const round = (v: number) => Math.round(v * 10) / 10;

/** Text for a destination reference (no hidden information: zones are authored markers, the boss stands on the field). */
export function destinationKo(step: Pick<MissionStep, 'kind' | 'destination' | 'reinforce'>, zones: readonly ZoneDef[], partyName: (id: string) => string): string | null {
  if (step.kind === 'reinforce' && step.reinforce && !step.destination) return O.reinforceOf(partyName(step.reinforce));
  const d: PositionRef | undefined = step.destination;
  if (!d) return null;
  if (d.kind === 'point') return O.point(round(d.x), round(d.y));
  if (d.kind === 'zone') return zones.find((z) => z.id === d.zoneId)?.nameKo ?? O.zone;
  const sector = O.sectors[d.sector] ?? d.sector;
  return d.ref === 'boss' ? O.relativeBoss(sector, d.distance) : O.relativeParty(partyName(d.partyId ?? ''), sector, d.distance);
}

/** The operation as every raid participant sees it: plan, mission states, destinations, progress and orders. */
export function operationView(init: CombatInit, s: CombatState, commands: Command[], v: Viewer): BattleOperationView {
  const op = s.op!;
  const zones = init.operation!.zones;
  const partyName = (id: string) => v.leaders.find((l) => l.id === id)?.name ?? id;
  const missionName = (id: string) => {
    const m = op.missions.find((x) => x.id === id);
    return m ? O.kinds[m.kind] ?? m.kind : id;
  };
  const view = (m: MissionRuntime): MissionView => {
    const live = s.units.filter((u) => u.side === 'enemy' && u.state === 'active');
    let remaining: number | null = null;
    if (m.kind === 'clearAdds') {
      remaining = m.targets ? live.filter((e) => m.targets!.includes(e.id)).length
        : live.filter((e) => init.operation!.enemyClass[e.monsterId ?? ''] !== 'boss').length;
      if (m.state === 'pending') remaining = null;
    }
    // a party waiting for guard waves: the adds on the field it is to deal with
    if (m.kind === 'standbyAdds' && m.state !== 'pending') remaining = live.filter((e) => init.operation!.enemyClass[e.monsterId ?? ''] === 'add').length;
    const movement = m.kind === 'move' || m.kind === 'hold' || m.kind === 'regroup' || m.kind === 'reinforce' || m.kind === 'standbyAdds';
    const waiting: string[] = [];
    if (m.state === 'pending') {
      const p = op.parties[m.partyId];
      const active = op.missions.find((x) => x.id === p?.active);
      const running = active && !['completed', 'failed', 'aborted'].includes(active.state);
      // a persistent mission (boss, hold, reinforce) hands over on the next step's own conditions
      const blocking = running && !['engageBoss', 'hold', 'reinforce', 'standbyAdds'].includes(active.kind);
      if ((p?.queue ?? [])[0] !== m.id || blocking) waiting.push(O.waitPrevious);
      for (const tr of m.step.start ?? []) {
        if (tr.kind === 'elapsed' && s.tick < tr.tick) waiting.push(O.waitTick(Math.round((tr.tick * BALANCE.combat.tickMs) / 1000)));
        if (tr.kind === 'missionComplete' && op.missions.find((x) => x.id === tr.missionId)?.state !== 'completed') waiting.push(O.waitAfter(missionName(tr.missionId)));
      }
    }
    return {
      id: m.id, partyId: m.partyId, kind: m.kind, state: m.state, source: m.source,
      destination: m.dest ? { x: round(m.dest.x), y: round(m.dest.y) } : null,
      destinationKo: destinationKo(m.step, zones, partyName),
      arrived: movement && m.arrived !== undefined ? m.arrived : null,
      required: movement && m.required !== undefined ? m.required : null,
      remaining,
      activatedAt: m.activatedAt ?? null, expectedAt: m.expectedAt ?? null, contactAt: m.contactAt ?? null,
      arrivedAt: m.arrivedAt ?? null, endedAt: m.endedAt ?? null, reason: m.reason ?? null,
      waitingKo: waiting.length ? O.waitingFor(waiting.join(' · ')) : null,
    };
  };
  // in the order they stand in the field: the database keeps the keys of an object in one of its own
  const line = [...new Set(init.combatants.flatMap((c) => c.partyId ?? []))];
  const parties = Object.keys(init.tactics).sort((x, y) => line.indexOf(x) - line.indexOf(y)).map((partyId) => {
    const p = op.parties[partyId]!;
    const missions = op.missions.filter((m) => m.partyId === partyId).map(view);
    return {
      partyId, name: partyName(partyId), isMine: partyId === v.viewerParty,
      current: missions.find((m) => m.id === p.active) ?? null,
      missions,
      orderLockKo: v.over ? O.overReadOnly
        : v.raidLeader || v.ledParty === partyId ? null
          : v.ledParty ? O.raidLeaderOnlyOrder : O.partyLeaderOnlyOrder,
    };
  });
  const orders: OrderView[] = commands.filter((c): c is OrderCommand => isOrder(c)).map((c) => ({
    seq: c.seq, partyId: c.partyId, kind: c.order.kind, atTick: c.atTick, issuerRole: c.issuerRole,
    status: c.atTick > s.tick ? 'pending' : 'applied',
    summaryKo: [O.kinds[c.order.kind] ?? c.order.kind, destinationKo({ kind: c.order.kind, ...(c.order.destination ? { destination: c.order.destination } : {}), ...(c.order.reinforce ? { reinforce: c.order.reinforce } : {}) }, zones, partyName)]
      .filter(Boolean).join(' · '),
  }));
  return { zones: zones.map((z) => ({ ...z })), parties, orders, orderTicks: { ...R.operation.orderTicks } };
}
