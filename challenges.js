// Copyright (C) 2026 Florian Loitsch.

import { allTapes } from './levels.js';

export const difficulties = ['easy', 'standard', 'expert'];
const pairs = ['BB', 'BR', 'RB', 'RR'];
const shortTapes = allTapes(7);
const otherSymbol = symbol => symbol === 'B' ? 'R' : 'B';

function parity(tape, symbol) {
  let odd = 0;
  for (const letter of tape) if (letter === symbol) odd ^= 1;
  return odd;
}

function relabel([stampB, stampR, stampEmpty]) {
  return {
    title: 'Three-way dispatch',
    description: `Deliver every tape. Remove its first symbol and append ${stampB} if it was B or ${stampR} if it was R. If the tape arrives empty, deliver ${stampEmpty}.`,
    hint: 'Use all three exits of one reader. Add a different label on each route, then merge the routes.',
    width: 11, height: 7,
    start: { x: 0, y: 3, direction: 0 }, exit: { x: 10, y: 3 },
    samples: ['BRB', 'RBBR', '', 'B', 'R'],
    solve: tape => tape ? tape.slice(1) + (tape[0] === 'B' ? stampB : stampR) : stampEmpty,
  };
}

function parityStamp(counted, [even, odd]) {
  return {
    title: 'Parity stamp',
    description: `Read the entire tape and deliver only a stamp. Use ${even} if the number of ${counted} symbols is even, including zero, and ${odd} if it is odd.`,
    hint: 'Use two readers to remember even and odd. Switch readers on the counted symbol and return to the same reader on the other symbol. The empty exits give the result.',
    width: 11, height: 7,
    start: { x: 0, y: 2, direction: 0 }, exit: { x: 10, y: 3 },
    samples: ['', counted, counted.repeat(2), otherSymbol(counted) + counted, 'RBRBBR'],
    solve: tape => parity(tape, counted) ? odd : even,
  };
}

function repeatingBlock(block, stamp) {
  const valid = tape => block.repeat(Math.floor(tape.length / block.length)) === tape;
  return {
    title: 'Block inspector',
    description: `Deliver only tapes made entirely of repeated ${block} blocks. An empty tape counts as zero blocks. Replace every accepted tape with ${stamp}.`,
    hint: 'Repeat a circuit that checks one whole block. Connect the empty exit to the outlet only where you expect a new block to start.',
    width: 11, height: 8,
    start: { x: 0, y: 4, direction: 0 }, exit: { x: 2, y: 0 },
    samples: ['', block, block.repeat(2), block.slice(0, -1), block + otherSymbol(block[0]) + block.slice(1)],
    extraCases: [block.repeat(3), block.repeat(5), block.repeat(5).slice(0, -1), block.repeat(4) + otherSymbol(block[0]) + block.slice(1)],
    solve: tape => valid(tape) ? stamp : null,
  };
}

function headerParity(countedForB, [evenB, oddB, evenR, oddR]) {
  const countedForR = otherSymbol(countedForB);
  return {
    title: 'Dual audit',
    description: `Reject an empty input. Read the header, then count a symbol in the rest of the tape. With header B, count ${countedForB} and deliver ${evenB} for even or ${oddB} for odd. With header R, count ${countedForR} and deliver ${evenR} for even or ${oddR} for odd. The delivered tape contains only the stamp.`,
    hint: 'Split on the header first. Build two independent parity counters. Each counter needs an even reader, an odd reader and two different stamps.',
    width: 12, height: 11,
    start: { x: 0, y: 5, direction: 0 }, exit: { x: 11, y: 5 },
    samples: ['B', 'B' + countedForB, 'R', 'R' + countedForR, ''],
    solve(tape) {
      if (!tape) return null;
      const rest = tape.slice(1);
      return tape[0] === 'B'
        ? (parity(rest, countedForB) ? oddB : evenB)
        : (parity(rest, countedForR) ? oddR : evenR);
    },
  };
}

export function challengeFor(difficulty, seed) {
  if (!difficulties.includes(difficulty) || typeof seed !== 'string' || !/^[0-9a-f]{8}$/.test(seed)) return null;

  const value = Number.parseInt(seed, 16);
  let state = value;
  function next() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state >>> 12;
  }

  const stamps = [...pairs];
  for (let index = stamps.length - 1; index > 0; index--) {
    const swap = next() % (index + 1);
    [stamps[index], stamps[swap]] = [stamps[swap], stamps[index]];
  }
  const counted = next() % 2 ? 'B' : 'R';
  const inner = pairs[next() % pairs.length];
  const block = counted + inner;
  const longerTapes = Array.from({ length: 20 }, (_, index) =>
    Array.from({ length: 8 + index }, () => next() % 2 ? 'B' : 'R').join(''));

  let puzzle;
  if (difficulty === 'easy') puzzle = relabel(stamps);
  else if (difficulty === 'expert') puzzle = headerParity(counted, stamps);
  else if (value % 2) puzzle = repeatingBlock(block, stamps[0]);
  else puzzle = parityStamp(counted, stamps);

  return {
    ...puzzle,
    extended: true,
    id: 'challenge-v1-' + difficulty + '-' + seed,
    difficulty,
    seed,
    cases: [...shortTapes, ...longerTapes, ...(puzzle.extraCases ?? [])],
  };
}
