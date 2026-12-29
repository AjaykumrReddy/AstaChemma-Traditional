import { RACE_TABLES } from './raceTables';
import { throwProbability } from './rules';

/**
 * Exact solution of the solo race: for every position of one player's
 * (Mother, Child, Child), the expected number of turns needed to bring all
 * three home when playing well and ignoring opponents.
 *
 * A turn is a run of throws: any 4s and 8s, ending with a 1, 2 or 3. Then
 * every throw must be used (two 4s may join into an 8); if they can't all be,
 * nothing moves and the turn is lost. Bringing a piece home earns another
 * run in the same turn, so that turn costs nothing.
 *
 * Every turn that moves strictly increases total progress, so one backward
 * pass in order of decreasing progress solves it; the only cycle is the lost
 * turn, solved in closed form.
 *
 * Each route length (24 steps on 5×5, 48 on 7×7) has its own table. Solving
 * one takes a moment (seconds on a phone), so both are worked out ahead and
 * shipped in raceTables.ts; `npm run race-tables` writes them again after a
 * rules change, and a test checks they still match.
 */


/** Index into the table for a route ending at `home` (positions -1 … home). */
function encode(home: number, m: number, c1: number, c2: number): number {
  const span = home + 2;
  return (m + 1) * span * span + (c1 + 1) * span + (c2 + 1);
}


/**
 * Runs of throws one turn can bring, with their chances. Runs with more than
 * two 4s/8s (about 1%) are left out and the rest scaled up to cover them.
 */
interface Run {
  fours: number;
  eights: number;
  last: number;
  p: number;
}

const MAX_EXTRA = 2;

function turnRuns(): Run[] {
  const p4 = throwProbability(4);
  const p8 = throwProbability(0) + throwProbability(5);
  const runs: Run[] = [];
  let covered = 0;
  for (let extra = 0; extra <= MAX_EXTRA; extra++) {
    for (let eights = 0; eights <= extra; eights++) {
      const fours = extra - eights;
      // Orders of the 4s and 8s don't matter: pieces move only after the run.
      let orders = 1;
      for (let i = 0; i < eights; i++) orders = (orders * (extra - i)) / (i + 1);
      const pre = orders * p4 ** fours * p8 ** eights;
      for (const last of [1, 2, 3]) {
        const p = pre * throwProbability(last);
        runs.push({ fours, eights, last, p });
        covered += p;
      }
    }
  }
  return runs.map((run) => ({ ...run, p: run.p / covered }));
}

/**
 * Where one piece ends after the throws given to it (`fours` 4s, `eights` 8s
 * and maybe the last throw of the run, `last` = 0 for none), or null if it
 * can't use them all. Pieces move in whatever order works best, so only the
 * totals matter:
 *  - A Child coming on needs a 4 or an 8 first; either way it ends on
 *    (total - 4). A Child on the board moves the total.
 *  - A Mother moves half of 2s, 4s and 8s and can't use a 1 or 3. Coming on
 *    takes an 8 or two joined 4s (worth 8, no steps).
 */
function pieceEnd(home: number, mother: boolean, progress: number, fours: number, eights: number, last: number): number | null {
  if (fours + eights + (last ? 1 : 0) === 0) return progress;
  if (progress >= home) return null;
  const total = 4 * fours + 8 * eights + last;
  let to: number;
  if (mother) {
    if (last === 1 || last === 3) return null;
    if (progress < 0) {
      if (eights === 0 && fours < 2) return null;
      to = (total - 8) / 2;
    } else to = progress + total / 2;
  } else if (progress < 0) {
    if (fours + eights === 0) return null;
    to = total - 4;
  } else to = progress + total;
  return to > home ? null : to;
}

const tables = new Map<number, Float64Array>();

/** Solve the table for a route ending at `home` (all positions, Children in either order). */
export function solveRace(home: number): Float64Array {
  const span = home + 2;
  const values = new Float64Array(span * span * span);
  const runs = turnRuns();
  // Children are interchangeable: solve c1 <= c2 and copy.
  const states: [number, number, number][] = [];
  for (let m = -1; m <= home; m++)
    for (let a = -1; a <= home; a++)
      for (let b = a; b <= home; b++) states.push([m, a, b]);
  states.sort((x, y) => y[0] + y[1] + y[2] - (x[0] + x[1] + x[2]));

  for (const pos of states) {
    if (pos[0] === home && pos[1] === home && pos[2] === home) continue;
    const homeNow = (pos[0] === home ? 1 : 0) + (pos[1] === home ? 1 : 0) + (pos[2] === home ? 1 : 0);
    let stuck = 0;
    let total = 0;
    for (const run of runs) {
      let best = Infinity;
      const { fours, eights, last } = run;
      // Share the run out among the three pieces in every possible way.
      for (let lastTo = 0; lastTo < 3; lastTo++)
        for (let f0 = 0; f0 <= fours; f0++)
          for (let f1 = 0; f0 + f1 <= fours; f1++)
            for (let e0 = 0; e0 <= eights; e0++)
              for (let e1 = 0; e0 + e1 <= eights; e1++) {
                const m = pieceEnd(home, true, pos[0], f0, e0, lastTo === 0 ? last : 0);
                if (m === null) continue;
                const a = pieceEnd(home, false, pos[1], f1, e1, lastTo === 1 ? last : 0);
                if (a === null) continue;
                const b = pieceEnd(home, false, pos[2], fours - f0 - f1, eights - e0 - e1, lastTo === 2 ? last : 0);
                if (b === null) continue;
                const homeAfter = (m === home ? 1 : 0) + (a === home ? 1 : 0) + (b === home ? 1 : 0);
                const value = homeAfter === 3 ? 0 : (homeAfter > homeNow ? 0 : 1) + values[encode(home, m, a, b)]!;
                if (value < best) best = value;
              }
      if (best === Infinity) {
        stuck += run.p;
        total += run.p;
      } else {
        total += run.p * best;
      }
    }
    const value = total / (1 - stuck);
    values[encode(home, pos[0], pos[1], pos[2])] = value;
    values[encode(home, pos[0], pos[2], pos[1])] = value;
  }
  return values;
}

/** Resolution of the shipped tables: values are stored in 1/500ths of a turn. */
const SCALE = 500;

/** Positions with the first Child no further on than the second, in a fixed order (the shipped tables' layout). */
function* halfOrder(home: number): Generator<[number, number, number]> {
  for (let m = -1; m <= home; m++)
    for (let a = -1; a <= home; a++)
      for (let b = a; b <= home; b++) yield [m, a, b];
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Pack a solved table into the shipped form (base64 of 16-bit values, high byte first). */
export function packRaceTable(home: number, values: Float64Array): string {
  const bytes: number[] = [];
  for (const [m, a, b] of halfOrder(home)) {
    const v = Math.round(values[encode(home, m, a, b)]! * SCALE);
    if (v < 0 || v > 0xffff) throw new Error(`Race value out of range: ${v}`);
    bytes.push(v >> 8, v & 0xff);
  }
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += B64[n >> 18]! + B64[(n >> 12) & 63]! + (i + 1 < bytes.length ? B64[(n >> 6) & 63]! : '=') + (i + 2 < bytes.length ? B64[n & 63]! : '=');
  }
  return out;
}

function unpack(home: number, packed: string): Float64Array {
  const lookup = new Int8Array(128).fill(-1);
  for (let i = 0; i < B64.length; i++) lookup[B64.charCodeAt(i)] = i;
  const bytes = new Uint8Array(Math.floor((packed.replace(/=+$/, '').length * 3) / 4));
  let o = 0;
  for (let i = 0; i < packed.length; i += 4) {
    const n = (lookup[packed.charCodeAt(i)]! << 18) | (lookup[packed.charCodeAt(i + 1)]! << 12) | (Math.max(0, lookup[packed.charCodeAt(i + 2)]!) << 6) | Math.max(0, lookup[packed.charCodeAt(i + 3)]!);
    if (o < bytes.length) bytes[o++] = n >> 16;
    if (o < bytes.length) bytes[o++] = (n >> 8) & 0xff;
    if (o < bytes.length) bytes[o++] = n & 0xff;
  }
  const span = home + 2;
  const values = new Float64Array(span * span * span);
  let k = 0;
  // Plain loops in halfOrder's order (quicker than the generator on phones).
  for (let m = -1; m <= home; m++)
    for (let a = -1; a <= home; a++)
      for (let b = a; b <= home; b++) {
        const v = ((bytes[k]! << 8) | bytes[k + 1]!) / SCALE;
        k += 2;
        values[encode(home, m, a, b)] = v;
        values[encode(home, m, b, a)] = v;
      }
  return values;
}

/**
 * Expected turns for one player to finish from these positions.
 * `mother`, `child1`, `child2` are route indices (-1 = starting area, `home` = home:
 * 24 on the 5×5 board, 48 on 7×7).
 */
export function expectedTurnsToFinish(mother: number, child1: number, child2: number, home = 24): number {
  let table = tables.get(home);
  if (!table) {
    const packed = RACE_TABLES[home];
    tables.set(home, (table = packed ? unpack(home, packed) : solveRace(home)));
  }
  return table[encode(home, mother, child1, child2)]!;
}
