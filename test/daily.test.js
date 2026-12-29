// Copyright (C) 2026 Florian Loitsch.

import assert from 'node:assert/strict';
import test from 'node:test';
import { allowsTile, cellIndex, tiles, verify, wallAt } from '../engine.js';
import { combineDfa, createSeededRng, dailyFor, dfaToGraph, minimizeDfa, runDfa } from '../daily_generator.js';
import { utcDate } from '../levels.js';
import { solveLayout } from '../planar_solver.js';

test('planar_solver routes a composed DFA cleanly around central obstacle walls', () => {
  // Odd number of Bs AND ends with R
  const oddB = {
    start: 0,
    states: [
      { B: 1, R: 0, accept: false },
      { B: 0, R: 1, accept: true },
    ],
  };
  const endsR = {
    start: 0,
    states: [
      { B: 0, R: 1, accept: false },
      { B: 0, R: 1, accept: true },
    ],
  };
  const combined = minimizeDfa(combineDfa(oddB, endsR, 'and'));
  assert.equal(combined.states.length, 3, 'Minimizes (even, notR) and (even, endsR) into 3 states');

  const level = {
    width: 11,
    height: 9,
    start: { x: 0, y: 4, direction: 0 },
    exit: { x: 10, y: 4 },
    walls: [{ x: 5, y: 3 }, { x: 5, y: 4 }, { x: 5, y: 5 }],
    samples: ['', 'B', 'BR', 'BBR', 'BBBR'],
    cases: ['', 'B', 'R', 'BR', 'RB', 'BB', 'RR', 'BBR', 'BRR', 'RBR', 'BBBR', 'BRBRR'],
    solve: tape => runDfa(combined, tape),
  };

  const board = solveLayout(level, dfaToGraph(combined), createSeededRng('wall-test'));
  assert.ok(board, 'Solver found a planar circuit around central walls');
  for (const wall of level.walls) {
    assert.equal(wallAt(level, wall.x, wall.y), true);
    assert.equal(board[cellIndex(level, wall.x, wall.y)], null, 'No part placed on a wall');
  }
  assert.equal(verify(level, board).passed, true, 'Synthesized circuit passes all test cases');
});

test('daily generator is bit-for-bit identical across different JS engine sort implementations', () => {
  const origSort = Array.prototype.sort;
  const insertionSort = function(cmp) {
    if (!cmp) return origSort.call(this);
    for (let i = 1; i < this.length; i++) {
      for (let j = i; j > 0 && cmp(this[j - 1], this[j]) > 0; j--) {
        [this[j - 1], this[j]] = [this[j], this[j - 1]];
      }
    }
    return this;
  };

  try {
    for (const date of ['2026-01-01', '2026-06-15', '2026-12-26', '2026-12-27']) {
      for (const tier of ['normal', 'difficult']) {
        const baseline = dailyFor(date, tier, { includeWitness: true, allowFuture: true });
        Array.prototype.sort = insertionSort;
        const altEngine = dailyFor(date, tier, { includeWitness: true, allowFuture: true });
        Array.prototype.sort = origSort;
        assert.equal(altEngine.description, baseline.description, `${date} ${tier} description matches`);
        assert.deepEqual(altEngine.start, baseline.start, `${date} ${tier} start matches`);
        assert.deepEqual(altEngine.exit, baseline.exit, `${date} ${tier} exit matches`);
        assert.deepEqual(altEngine.witness, baseline.witness, `${date} ${tier} witness layout matches`);
      }
    }
  } finally {
    Array.prototype.sort = origSort;
  }
});

test('daily generator blocks future dates by default', () => {
  const tomorrow = utcDate(new Date(Date.now() + 86_400_000));
  assert.equal(dailyFor(tomorrow, 'normal'), null, 'Tomorrow normal daily blocked');
  assert.equal(dailyFor(tomorrow, 'difficult'), null, 'Tomorrow difficult daily blocked');
  assert.equal(dailyFor('2099-01-01', 'normal'), null, 'Far-future normal daily blocked');
  assert.equal(dailyFor('2099-01-01', 'difficult'), null, 'Far-future difficult daily blocked');
  assert.ok(dailyFor(utcDate(), 'normal'), 'Today normal daily allowed');
  assert.ok(dailyFor(utcDate(), 'difficult'), 'Today difficult daily allowed');
});

test('daily generator produces verified, wall-free Normal and Difficult puzzles including binary engines across 90 days', () => {
  const normalDescs = new Set();
  const difficultDescs = new Set();
  const portShapes = new Set();
  let binaryNormal = 0;
  let binaryDifficultOutput = 0;
  let totalCells = 0;

  for (let day = 0; day < 90; day++) {
    const date = utcDate(new Date(Date.UTC(2026, 0, 1 + day)));
    for (const tier of ['normal', 'difficult']) {
      const puzzle = dailyFor(date, tier, { includeWitness: true, allowFuture: true });
      assert.ok(puzzle, `${date} ${tier} generated`);
      assert.equal(puzzle.id, `daily-v3-${tier}-${date}`);
      assert.equal(puzzle.tier, tier);
      assert.equal(puzzle.walls.length, 0, `${date} ${tier} has no walls`);
      for (const kind of tiles) {
        assert.equal(allowsTile(puzzle, kind), true, `${date} ${tier} unlocks all tools (${kind})`);
      }
      assert.ok(puzzle.start.x === 0 || puzzle.start.y === 0, `${date} ${tier} start is on left or top edge`);
      assert.ok(
        puzzle.exit.x === puzzle.width - 1 || puzzle.exit.y === puzzle.height - 1,
        `${date} ${tier} exit is on right or bottom edge`,
      );
      assert.ok(puzzle.width <= 11 && puzzle.height <= 9, `${date} ${tier} board is compact (${puzzle.width}x${puzzle.height})`);
      totalCells += puzzle.width * puzzle.height;
      assert.ok(puzzle.witness, `${date} ${tier} has verified witness layout`);
      assert.equal(verify(puzzle, puzzle.witness).passed, true, `${date} ${tier}: ${puzzle.title}`);

      const repeat = dailyFor(date, tier, { allowFuture: true });
      assert.equal(repeat.description, puzzle.description);

      if (tier === 'normal') {
        normalDescs.add(puzzle.description);
        if (puzzle.binaryOutput) binaryNormal++;
      } else {
        difficultDescs.add(puzzle.description);
        if (puzzle.binaryOutput || puzzle.title.includes('Binary trim') || puzzle.title.includes('Bitwise NOT')) {
          binaryDifficultOutput++;
        }
      }
      portShapes.add(`${puzzle.start.x},${puzzle.start.y}->${puzzle.exit.x},${puzzle.exit.y}`);
    }
  }

  assert.ok(normalDescs.size >= 40, `Expected >= 40 unique normal descriptions, got ${normalDescs.size}`);
  assert.ok(difficultDescs.size >= 55, `Expected >= 55 unique difficult descriptions, got ${difficultDescs.size}`);
  assert.ok(portShapes.size >= 5, `Expected varied port layouts, got ${portShapes.size}`);
  assert.ok(binaryNormal >= 8, `Expected binary output normal dailies, got ${binaryNormal}`);
  assert.ok(binaryDifficultOutput >= 5, `Expected binary output difficult dailies, got ${binaryDifficultOutput}`);
  assert.ok(totalCells / 180 < 75, `Expected compact avg board area < 75 cells, got ${(totalCells / 180).toFixed(1)}`);

  assert.equal(dailyFor('2026-06-15', 'invalid-tier'), null);
  assert.equal(dailyFor('2026-02-30', 'normal'), null);
});
