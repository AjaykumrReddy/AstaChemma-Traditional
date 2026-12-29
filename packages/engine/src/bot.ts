import { cellKey, isSafeCell } from './board';
import {
  SHELL_COUNT,
  applyMove,
  applyThrow,
  boardOf,
  areTeammates,
  canCapture,
  controlledPlayer,
  makeThrow,
  pieceCell,
  piecesOf,
  seatOf,
  throwProbability,
} from './rules';
import { expectedTurnsToFinish } from './race';
import type { BotLevel, GameState, Move, Piece, ShellThrow } from './types';

// ---------------------------------------------------------------------------
// Capture risk over a whole turn of throws
// ---------------------------------------------------------------------------

/**
 * A turn's run of throws: any 4s and 8s, ending with a 1, 2 or 3. Runs with
 * more than three 4s/8s are rare enough (about 0.2%) to leave out.
 */
function turnRuns(): { values: number[]; p: number }[] {
  const p4 = throwProbability(4);
  const p8 = throwProbability(0) + throwProbability(SHELL_COUNT);
  const runs: { values: number[]; p: number }[] = [];
  for (let extra = 0; extra <= 3; extra++) {
    for (let eights = 0; eights <= extra; eights++) {
      const fours = extra - eights;
      let orders = 1;
      for (let i = 0; i < eights; i++) orders = (orders * (extra - i)) / (i + 1);
      const pre = orders * p4 ** fours * p8 ** eights;
      for (const last of [1, 2, 3]) {
        runs.push({ values: [...Array<number>(fours).fill(4), ...Array<number>(eights).fill(8), last], p: pre * throwProbability(last) });
      }
    }
  }
  return runs;
}

/** Totals of every non-empty choice of these values (each one a square the piece can stop on). */
function subsetSums(values: number[]): Set<number> {
  const sums = new Set<number>();
  for (let mask = 1; mask < 1 << values.length; mask++) {
    let total = 0;
    values.forEach((v, i) => {
      if (mask & (1 << i)) total += v;
    });
    sums.add(total);
  }
  return sums;
}

const REACH_MAX = 64;

/**
 * Chance that a piece can stop on a square during its next turn, by kind and
 * by where it starts. On the board the index is the distance ahead; from the
 * starting area it is the route index (0 = entry square). A piece may stop
 * after each throw it uses, so any part of the run can bring it there.
 */
const REACH = (() => {
  const table = {
    childOn: new Float64Array(REACH_MAX),
    childYard: new Float64Array(REACH_MAX),
    motherOn: new Float64Array(REACH_MAX),
    motherYard: new Float64Array(REACH_MAX),
  };
  const add = (into: Float64Array, spots: Set<number>, p: number) => {
    for (const d of spots) if (d >= 0 && d < REACH_MAX) into[d]! += p;
  };
  for (const { values, p } of turnRuns()) {
    add(table.childOn, subsetSums(values), p);
    // A Mother moves half of 2s, 4s and 8s (two 4s may join: same total).
    const halves = values.filter((v) => v % 2 === 0).map((v) => v / 2);
    add(table.motherOn, subsetSums(halves), p);
    // Coming on: a Child with a 4 (entry square) or an 8 (4 squares in);
    // a Mother with an 8 or two joined 4s.
    const yardChild = new Set<number>();
    values.forEach((v, i) => {
      if (v !== 4 && v !== 8) return;
      const at = v === 4 ? 0 : 4;
      yardChild.add(at);
      for (const s of subsetSums(values.filter((_, j) => j !== i))) yardChild.add(at + s);
    });
    add(table.childYard, yardChild, p);
    const yardMother = new Set<number>();
    const entries: number[][] = [];
    const e8 = values.indexOf(8);
    if (e8 >= 0) entries.push([e8]);
    const f1 = values.indexOf(4);
    const f2 = f1 < 0 ? -1 : values.indexOf(4, f1 + 1);
    if (f2 >= 0) entries.push([f1, f2]);
    for (const used of entries) {
      yardMother.add(0);
      const rest = values.filter((v, j) => !used.includes(j) && v % 2 === 0).map((v) => v / 2);
      for (const s of subsetSums(rest)) yardMother.add(s);
    }
    add(table.motherYard, yardMother, p);
  }
  return table;
})();

/** Route indexes of every square, per board and seat (a route may pass a square twice). */
const routeIndex = new WeakMap<object, Map<string, number[]>[]>();
function indexesOn(board: ReturnType<typeof boardOf>, seat: number, key: string): number[] {
  let perSeat = routeIndex.get(board);
  if (!perSeat) {
    perSeat = [0, 1, 2, 3].map((s) => {
      const map = new Map<string, number[]>();
      board.routes[s as 0].forEach((cell, i) => {
        const k = cellKey(cell);
        map.set(k, [...(map.get(k) ?? []), i]);
      });
      return map;
    });
    routeIndex.set(board, perSeat);
  }
  return perSeat[seat]!.get(key) ?? [];
}

/**
 * Chance that some opponent can land on `piece` during their next turn
 * (all of its throws, not just one). Pieces on safe squares, at home or in
 * the starting area are never at risk.
 */
export function captureRisk(state: GameState, piece: Piece): number {
  const board = boardOf(state);
  if (piece.progress < 0 || piece.progress >= board.home) return 0;
  const target = pieceCell(state, piece);
  if (!target || isSafeCell(board, target)) return 0;
  const key = cellKey(target);

  let survive = 1;
  for (const other of state.pieces) {
    if (other.progress >= board.home) continue;
    if (!canCapture(state, other, piece)) continue;
    let hit = 0;
    for (const at of indexesOn(board, seatOf(state, other.owner), key)) {
      if (at >= board.home) continue;
      let chance = 0;
      if (other.progress < 0) chance = (other.kind === 'child' ? REACH.childYard : REACH.motherYard)[at] ?? 0;
      else if (at > other.progress) chance = (other.kind === 'child' ? REACH.childOn : REACH.motherOn)[at - other.progress] ?? 0;
      hit = Math.max(hit, chance);
    }
    survive *= 1 - Math.min(hit, 1);
  }
  return 1 - survive;
}

/**
 * Expected turns one player still needs to finish, including the expected
 * set-back from pieces that could be captured on the next throw.
 */
export function playerTurnsLeft(state: GameState, owner: number, riskWeight: number): number {
  const mine = piecesOf(state, owner);
  const home = boardOf(state).home;
  const pos = ['M', 'C1', 'C2'].map((k) => mine.find((p) => p.id === `${owner}-${k}`)?.progress ?? home);
  const at = (p: number[]) => expectedTurnsToFinish(p[0]!, p[1]!, p[2]!, home);
  const base = at(pos);
  if (riskWeight === 0) return base;
  let penalty = 0;
  mine.forEach((piece) => {
    const risk = captureRisk(state, piece);
    if (risk === 0) return;
    const i = piece.kind === 'mother' ? 0 : piece.id.endsWith('C1') ? 1 : 2;
    const reset = [...pos];
    reset[i] = -1;
    penalty += risk * (at(reset) - base);
  });
  return base + riskWeight * penalty;
}

/** Expected turns a side (a player, or a team of two) needs to finish. */
function sideTurnsLeft(state: GameState, members: number[], riskWeight: number): number {
  const turns = members.map((m) => playerTurnsLeft(state, m, riskWeight));
  if (turns.length === 1) return turns[0]!;
  // A team needs both players home; a finished player helps their teammate.
  return Math.max(...turns) * 0.6 + (turns.reduce((a, b) => a + b, 0) / turns.length) * 0.4;
}

/**
 * Score a position from `player`'s side, in turns: how far ahead of the
 * opponents they are. Higher is better. `riskWeight` scales how much the
 * evaluation fears being captured on the next throw.
 */
export function evaluate(state: GameState, player: number, riskWeight: number, opponentRiskWeight = riskWeight): number {
  const sides = new Map<string, number[]>();
  for (const p of state.players) {
    const key = p.team !== undefined ? `t${p.team}` : `p${p.index}`;
    sides.set(key, [...(sides.get(key) ?? []), p.index]);
  }
  let own = 0;
  const opponents: number[] = [];
  for (const members of sides.values()) {
    const mine = members.some((m) => areTeammates(state, m, player));
    const turns = sideTurnsLeft(state, members, mine ? riskWeight : opponentRiskWeight);
    if (mine) own = turns;
    else opponents.push(turns);
  }
  if (opponents.length === 0) return -own;
  // The leading opponent matters most, the rest a little.
  const nearest = Math.min(...opponents);
  const average = opponents.reduce((a, b) => a + b, 0) / opponents.length;
  return nearest * 0.7 + average * 0.3 - own;
}

/** Noise is in turns; one good move typically gains 0.5–5 turns. */
const LEVELS: Record<BotLevel, { randomChance: number; riskWeight: number; noise: number }> = {
  easy: { randomChance: 0.5, riskWeight: 0, noise: 3 },
  medium: { randomChance: 0.05, riskWeight: 0.6, noise: 0.5 },
  hard: { randomChance: 0, riskWeight: 1, noise: 0 },
};

/** Pick a move for the current player. `random` defaults to Math.random. */
export function chooseBotMove(
  state: GameState,
  level: BotLevel,
  random: () => number = Math.random,
): Move {
  const moves = state.legalMoves;
  const first = moves[0];
  if (!first) throw new Error('Bot asked to move with no legal moves');
  if (moves.length === 1) return first;

  const params = LEVELS[level];
  if (random() < params.randomChance) {
    return moves[Math.floor(random() * moves.length)] ?? first;
  }

  let best = first;
  let bestScore = -Infinity;
  for (const move of moves) {
    const after = applyMove(state, move.id);
    let score = evaluate(after, state.current, params.riskWeight);
    if (after.phase === 'finished' && after.winners.includes(state.current)) score += 1000;
    score += (random() - 0.5) * params.noise;
    if (score > bestScore) {
      bestScore = score;
      best = move;
    }
  }
  return best;
}

export type BotAction = { type: 'move'; move: Move } | { type: 'throw' };

/**
 * The simpler computer player (Easy and Medium): take the move that looks
 * best right now. (In games saved under the old rules it may still keep a 4
 * while the Mother waits to be released.)
 */
export function greedyBotAction(state: GameState, level: BotLevel, random: () => number = Math.random): BotAction {
  if (state.phase === 'awaitingThrow') return { type: 'throw' };
  if (state.canHold) {
    const owner = controlledPlayer(state, state.current);
    const motherWaiting = state.pieces.some((p) => p.owner === owner && p.kind === 'mother' && p.progress < 0);
    const holds = motherWaiting && state.pending.every((t) => t.open === 4) && (level !== 'easy' || random() < 0.5);
    if (holds) return { type: 'throw' };
  }
  return { type: 'move', move: chooseBotMove(state, level, random) };
}

// ---------------------------------------------------------------------------
// Hard: look ahead through the rest of the turn
// ---------------------------------------------------------------------------

/** One representative throw for each number of open shells. */
const THROW_OUTCOMES: { result: ShellThrow; p: number }[] = Array.from({ length: SHELL_COUNT + 1 }, (_, open) => ({
  result: makeThrow(Array.from({ length: SHELL_COUNT }, (_, i) => i < open)),
  p: throwProbability(open),
}));

export interface SearchOptions {
  /**
   * How many future throws to average over. Each one multiplies the work by
   * about 6; two throws ahead can take seconds on a phone, so Hard uses one.
   */
  throwsAhead: number;
  /** How much its own pieces' capture risk counts (they face the very next throw). */
  ownRisk: number;
  /** How much opponents' capture risk counts (they face its throw only after theirs). */
  opponentRisk: number;
}

/**
 * Tuned by self-play: counting opponents' risk at half weight beat equal
 * weighting about 55–45 under the old rules (opponents move before Hard
 * throws again). Re-checked under throw-first rules: 0.25, 0.5 and 1 play
 * the same, within 1%.
 */
export const HARD_SEARCH: SearchOptions = { throwsAhead: 1, ownRisk: 1, opponentRisk: 0.5 };

const WIN_SCORE = 1000;

/**
 * Most positions Hard scores for one decision. Long runs of throws (say
 * 4, 8, 4, 8, 3) can be used in thousands of orders; past this many the rest
 * are judged as they stand, so a move never takes more than a moment.
 */
const SEARCH_BUDGET = 1500;

/** One decision's search: positions already scored (many move orders meet), and work done so far. */
interface Search {
  me: number;
  opts: SearchOptions;
  seen: Map<string, number>;
  nodes: number;
}

/** Positions that play out the same: pieces, throws still to use (in any order), and what comes next. */
function positionKey(state: GameState, throwsLeft: number): string {
  const pending = state.pending.map((t) => t.open).sort().join('');
  const pieces = state.pieces.map((p) => p.progress).join(',');
  return `${state.phase}|${state.current}|${state.bonusThrow ? 1 : 0}|${throwsLeft}|${pending}|${pieces}`;
}

/**
 * Best score `me` can reach from `state` before the turn passes on.
 * Moves are free to explore; each extra throw costs one unit of `throwsLeft`
 * and is averaged over all six results by their probability.
 */
function searchTurn(state: GameState, throwsLeft: number, search: Search): number {
  const { me, opts } = search;
  if (state.phase === 'finished') {
    return state.winners.some((w) => areTeammates(state, w, me)) ? WIN_SCORE : -WIN_SCORE;
  }
  // The turn has passed on (or the search has done enough): judge the position as it stands.
  if (state.current !== me || search.nodes >= SEARCH_BUDGET) return evaluate(state, me, opts.ownRisk, opts.opponentRisk);

  const key = positionKey(state, throwsLeft);
  const known = search.seen.get(key);
  if (known !== undefined) return known;
  search.nodes++;

  let best: number;
  if (state.phase === 'awaitingMove') {
    best = -Infinity;
    for (const move of state.legalMoves) best = Math.max(best, searchTurn(applyMove(state, move.id), throwsLeft, search));
    // (Games saved under the old rules may still offer to keep a 4 or 8.)
    if (state.canHold && throwsLeft > 0) best = Math.max(best, expectThrow(state, throwsLeft - 1, search));
  } else {
    // Another throw is due (an extra throw, or kept throws waiting).
    best = throwsLeft > 0 ? expectThrow(state, throwsLeft - 1, search) : evaluate(state, me, opts.ownRisk, opts.opponentRisk);
  }
  search.seen.set(key, best);
  return best;
}

/** Average outcome of throwing now, over all six possible results. */
function expectThrow(state: GameState, throwsLeft: number, search: Search): number {
  let total = 0;
  for (const { result, p } of THROW_OUTCOMES) total += p * searchTurn(applyThrow(state, result), throwsLeft, search);
  return total;
}

/**
 * Hard: try every move, every order of kept throws, and keeping vs using a
 * 4 or 8, looking one throw ahead, and pick what leaves it furthest ahead.
 */
export function searchBotAction(state: GameState, opts: SearchOptions = HARD_SEARCH): BotAction {
  if (state.phase === 'awaitingThrow') return { type: 'throw' };
  const first = state.legalMoves[0];
  if (!first) return { type: 'throw' };
  const search: Search = { me: state.current, opts, seen: new Map(), nodes: 0 };

  let best: BotAction = { type: 'move', move: first };
  let bestScore = -Infinity;
  for (const move of state.legalMoves) {
    const score = searchTurn(applyMove(state, move.id), opts.throwsAhead, search);
    if (score > bestScore) {
      bestScore = score;
      best = { type: 'move', move };
    }
  }
  if (state.canHold && opts.throwsAhead > 0) {
    const holdScore = expectThrow(state, opts.throwsAhead - 1, search);
    if (holdScore > bestScore) best = { type: 'throw' };
  }
  return best;
}

/**
 * What a computer player does now: throw (when a throw is due, or to keep a
 * 4 or 8 and throw again) or make a move.
 */
export function chooseBotAction(
  state: GameState,
  level: BotLevel,
  random: () => number = Math.random,
): BotAction {
  return level === 'hard' ? searchBotAction(state) : greedyBotAction(state, level, random);
}
