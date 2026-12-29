import type { GameConfig, GameState, Move } from '@asta/engine';

/**
 * The guided first game: a real game against the computer where the shell
 * results are scripted, so every lesson is guaranteed to come up. Each step
 * shows a coach message and allows only the action it asks for.
 *
 * Every throw of a turn is used once the throwing ends (a 4 or an 8 means
 * throw again first), so your first turn is 4, 4, 4, 3: a Child comes out on a
 * 4, two 4s join to release the Mother, and the 3 moves the Child.
 *
 * Route check (bottom player route index → square): the Child enters at 0,
 * moves 3 to (3,4); the computer's Child enters at its 0 and moves 3 to
 * (1,0), a plain square that is the bottom route's index 11 = 3 + 8, so the
 * scripted 8 lets your Child capture it.
 */

/** Open-shell counts for every throw in the guided game, in order (yours and the computer's). */
export const TUTORIAL_THROWS: readonly number[] = [
  4, // you: throw again…
  4, // you: …and again…
  4, // you: …and again…
  3, // you: the throwing ends. A Child enters (4), 4 + 4 releases the Mother, the Child moves 3
  4, // computer: throw again…
  3, // computer: its Child enters and moves 3, next to yours
  5, // you: an 8, throw again…
  1, // you: the 8 captures, then the Child moves 1
];

/** The guided game: you (bottom) against an easy computer (top). */
export const TUTORIAL_CONFIG: GameConfig = {
  mode: 'individual',
  players: [
    { name: 'You', seat: 0 },
    { name: 'Computer 2', seat: 2, bot: 'easy' },
  ],
};

export type TutorialKey =
  | 'welcome'
  | 'pieces'
  | 'route'
  | 'throwFirst'
  | 'enterChild'
  | 'throwAgain'
  | 'useAll'
  | 'join'
  | 'moveChild'
  | 'computer'
  | 'throwEight'
  | 'capture'
  | 'useOne'
  | 'safe'
  | 'finish';

export interface TutorialStep {
  key: TutorialKey;
  /** An explanation the player reads and taps "Next" on. */
  next?: boolean;
  /** The last step: offers "Keep playing" or "Back to start". */
  finish?: boolean;
  allowThrow?: boolean;
  /** Which of the player's moves are allowed (only these glow). */
  allowMove?: (move: Move, state: GameState) => boolean;
  /** Moves on to the next step once this is true (checked when nothing is animating). */
  done?: (state: GameState) => boolean;
}

const YOU = 0;
const pieceOf = (state: GameState, move: Move) => state.pieces.find((p) => p.id === move.pieceId);
const yourChildrenOnBoard = (s: GameState) => s.pieces.filter((p) => p.owner === YOU && p.kind === 'child' && p.progress >= 0);

export const TUTORIAL_STEPS: readonly TutorialStep[] = [
  { key: 'welcome', next: true },
  { key: 'pieces', next: true },
  { key: 'route', next: true },
  { key: 'throwFirst', allowThrow: true, done: (s) => s.pending.length > 0 },
  { key: 'throwAgain', allowThrow: true, done: (s) => s.phase === 'awaitingMove' },
  { key: 'useAll', next: true },
  {
    key: 'enterChild',
    allowMove: (m, s) => m.enters && !m.join && pieceOf(s, m)?.kind === 'child',
    done: (s) => yourChildrenOnBoard(s).length > 0,
  },
  {
    key: 'join',
    allowMove: (m, s) => m.join && pieceOf(s, m)?.kind === 'mother',
    done: (s) => s.pieces.some((p) => p.owner === YOU && p.kind === 'mother' && p.progress >= 0),
  },
  {
    key: 'moveChild',
    allowMove: (m, s) => !m.enters && pieceOf(s, m)?.kind === 'child',
    done: (s) => s.current !== YOU,
  },
  { key: 'computer', done: (s) => s.current === YOU && s.phase === 'awaitingThrow' },
  { key: 'throwEight', allowThrow: true, done: (s) => s.phase === 'awaitingMove' },
  {
    key: 'capture',
    allowMove: (m) => m.captures.length > 0,
    // Index 11 is reachable only by the capturing 8 in this script.
    done: (s) => yourChildrenOnBoard(s).some((p) => p.progress === 11),
  },
  { key: 'useOne', allowMove: () => true, done: (s) => s.pending.length === 0 },
  { key: 'safe', next: true },
  { key: 'finish', finish: true },
];
