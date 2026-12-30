import { ko, type RaidPartyView } from '@aincrad/shared';

/** The steps of the theatre: three rows, eight parties of six side by side, seen from behind whoever speaks. */
const W = 460, H = 158, CX = W / 2, CY = 128, FLAT = 0.42;
const ROWS = [84, 136, 188] as const, RISE = 11, SEATS = 6, ACROSS = 2;
/** The raid leader speaks, so one seat of the first party stays free; it sits in the middle, the next ones right and left of it. */
const PLACES = [3, 4, 2, 5, 1, 6, 0, 7];
const at = (row: number, degrees: number) => {
  const a = (degrees * Math.PI) / 180, r = ROWS[row]!;
  return { x: CX - r * Math.cos(a), y: CY - r * FLAT * Math.sin(a) - row * RISE };
};
const step = (row: number) => {
  const r = ROWS[row]! + 24, y = CY - row * RISE + 9;
  return `M${CX - r} ${y} A${r} ${r * FLAT} 0 0 1 ${CX + r} ${y} L${CX + r} ${H} L${CX - r} ${H} Z`;
};
const seat = (place: number, i: number) => at(Math.floor(i / ACROSS), place * 22.5 + 6.5 + (i % ACROSS) * 9.5);

function Figure({ x, y, kind }: { x: number; y: number; kind: string }) {
  return (
    <g className="meet-one" data-kind={kind} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
      <path d="M-5.5 6 C-5.5 -0.5 -3 -2 0 -2 C3 -2 5.5 -0.5 5.5 6 Z" />
      <circle cy={-5} r={3.1} />
    </g>
  );
}

/**
 * Who has come to the strategy meeting (A64): one figure for everybody who would go in, the raid leader standing before
 * them, and an empty place for everybody still missing. It says what the line under it says in words, so nothing is told by the picture alone.
 */
export function MeetingScene({ parties, people, full }: { parties: RaidPartyView[]; people: number; full: number }) {
  return (
    <svg className="meet" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ko.raid.companies.scene(people, full)}>
      {[2, 1, 0].map((row) => <path key={row} className="meet-step" data-row={row} d={step(row)} />)}
      {[2, 1, 0].map((row) => PLACES.map((place, k) => Array.from({ length: SEATS }, (_, i) => i).filter((i) => Math.floor(i / ACROSS) === row).map((i) => {
        const p = parties[k], { x, y } = seat(place, i);
        return p && i < p.members - (k === 0 ? 1 : 0)
          ? <Figure key={`${p.id}-${i}`} x={x} y={y} kind={p.isMine ? 'mine' : p.company ? 'town' : 'party'} />
          : <ellipse key={`${place}-${i}`} className="meet-seat" cx={x} cy={y + 5} rx={5} ry={1.6} />;
      })))}
      <g className="meet-speaker" transform={`translate(${CX} ${CY + 8})`}>
        <path d="M-6.5 18 L-5.5 4 C-5 -2 -3 -3 0 -3 C3 -3 5 -2 5.5 4 L6.5 18 Z" />
        <circle cy={-6.5} r={3.8} />
      </g>
    </svg>
  );
}
