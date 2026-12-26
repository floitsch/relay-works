// Copyright (C) 2026 Florian Loitsch.

import assert from 'node:assert/strict';
import test from 'node:test';
import { cellIndex, verify, wallAt } from '../engine.js';
import { combineDfa, createSeededRng, dfaToGraph, minimizeDfa, runDfa } from '../daily_generator.js';
import { dailyFor, utcDate } from '../levels.js';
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
    assert.equal(board[cellIndex(level, wall.x, wall.y)], null, 'No part placed on a wall');
  }
  assert.equal(verify(level, board).passed, true, 'Synthesized circuit passes all test cases');
});

test('daily generator produces verified, diverse Normal and Difficult puzzles across 90 consecutive days', () => {
  const normalDescs = new Set();
  const difficultDescs = new Set();
  const portShapes = new Set();
  let walledCount = 0;

  for (let day = 0; day < 90; day++) {
    const date = utcDate(new Date(Date.UTC(2026, 0, 1 + day)));
    for (const tier of ['normal', 'difficult']) {
      const puzzle = dailyFor(date, tier, { includeWitness: true });
      assert.ok(puzzle, `${date} ${tier} generated`);
      assert.equal(puzzle.id, `daily-v2-${tier}-${date}`);
      assert.equal(puzzle.tier, tier);
      assert.ok(puzzle.witness, `${date} ${tier} has verified witness layout`);

      // Witness must respect all walls and pass every test case.
      for (const wall of puzzle.walls) {
        assert.equal(wallAt(puzzle, wall.x, wall.y), true);
        assert.equal(puzzle.witness[cellIndex(puzzle, wall.x, wall.y)], null);
      }
      assert.equal(verify(puzzle, puzzle.witness).passed, true, `${date} ${tier}: ${puzzle.title}`);

      // Determinism check: cached / repeated call returns identical contract.
      const repeat = dailyFor(date, tier);
      assert.equal(repeat.description, puzzle.description);
      assert.deepEqual(repeat.walls, puzzle.walls);

      if (tier === 'normal') normalDescs.add(puzzle.description);
      else difficultDescs.add(puzzle.description);
      portShapes.add(`${puzzle.start.x},${puzzle.start.y}->${puzzle.exit.x},${puzzle.exit.y}`);
      if (puzzle.walls.length > 0) walledCount++;
    }
  }

  assert.ok(normalDescs.size >= 40, `Expected >= 40 unique normal descriptions, got ${normalDescs.size}`);
  assert.ok(difficultDescs.size >= 60, `Expected >= 60 unique difficult descriptions, got ${difficultDescs.size}`);
  assert.ok(portShapes.size >= 5, `Expected varied port layouts, got ${portShapes.size}`);
  assert.ok(walledCount >= 80, `Expected walled boards on majority of days, got ${walledCount}`);

  assert.equal(dailyFor('2026-06-15', 'invalid-tier'), null);
  assert.equal(dailyFor('2026-02-30', 'normal'), null);
});
