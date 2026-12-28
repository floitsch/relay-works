// Copyright (C) 2026 Florian Loitsch.

import assert from 'node:assert/strict';
import test from 'node:test';
import { cellIndex, emptyBoard, formatBoard, readBoard, startRun, verify, wallAt } from '../engine.js';
import { dailyFor } from '../daily_generator.js';
import { legacyDailyFor, utcDate, workshop } from '../levels.js';

function build(level, plan) {
  const tiles = { '>': ['belt', 0], v: ['belt', 1], '<': ['belt', 2], '^': ['belt', 3],
    '?': ['reader', 0], B: ['writeB', 0], R: ['writeR', 0] };
  const board = emptyBoard(level);
  for (const [x, y, glyphs] of plan) {
    for (const [offset, glyph] of [...glyphs].entries()) {
      const [kind, direction] = tiles[glyph];
      board[cellIndex(level, x + offset, y)] = { kind, direction };
    }
  }
  return board;
}

test('each workshop puzzle has a working circuit', () => {
  const plans = [
    [[2, 3, '>>>>>']],
    [[2, 2, '>?'], [3, 3, 'v'], [3, 4, '>>>>']],
    [[2, 3, '>BR>>']],
    [[2, 4, '>?'], [3, 3, '^'], [3, 2, '>B>>']],
  ];
  for (const [index, level] of workshop.entries()) {
    const result = verify(level, build(level, plans[index]));
    assert.equal(result.passed, true, level.title);
    assert.equal(verify(level, emptyBoard(level)).passed, false, level.title);
  }
});

test('legacy daily-v1 contracts remain solvable for leaderboard backwards compatibility', () => {
  const contracts = new Set();
  for (let day = 0; day < 48; day++) {
    const date = utcDate(new Date(Date.UTC(2026, 0, 1 + day)));
    const level = legacyDailyFor(date);
    const north = level.solve('BB') === null ? 3 : 1;
    const south = level.solve('RB') === null ? 7 : 5;
    const northStamp = level.solve(north === 1 ? 'BB' : 'BR');
    const southStamp = level.solve(south === 5 ? 'RB' : 'RR');
    const board = build(level, [
      [1, 4, '>?'], [2, 3, '^'], [2, 5, 'v'], [2, 2, '>>?'], [2, 6, '>>?'],
      [4, north, '>' + northStamp + '>v'], [4, south, '>' + southStamp + '>^'],
      [8, 4, '>>'],
    ]);
    for (let y = north + 1; y < 4; y++) board[cellIndex(level, 8, y)] = { kind: 'belt', direction: 1 };
    for (let y = south - 1; y > 4; y--) board[cellIndex(level, 8, y)] = { kind: 'belt', direction: 3 };
    assert.equal(verify(level, board).passed, true, date);
    assert.equal(legacyDailyFor(date).description, level.description);
    contracts.add(level.description);
  }
  assert.equal(contracts.size, 48);
  assert.equal(dailyFor('2026-02-31'), null);
  assert.equal(dailyFor('2025-12-31'), null);
  assert.equal(
    legacyDailyFor(utcDate(new Date(Date.UTC(2026, 0, 49)))).description,
    legacyDailyFor('2026-01-01').description,
  );
});

test('loops, runaway writers and bad saved cells are handled', () => {
  const level = workshop[0];
  const loop = build(level, [[2, 3, 'v'], [2, 4, '>^'], [3, 3, '<']]);
  assert.equal(startRun(level, loop, 'B').finish().status, 'loop');

  const runaway = build(level, [[2, 3, 'B'], [3, 3, 'v'], [2, 4, '^<']]);
  assert.equal(startRun(level, runaway, 'B').finish().status, 'limit');

  const port = cellIndex(level, level.start.x, level.start.y);
  const neighbor = cellIndex(level, level.start.x + 1, level.start.y);
  loop[port] = { kind: 'belt', direction: 0 };
  loop[neighbor] = { kind: 'belt', direction: 9 };
  assert.equal(readBoard(level, loop)[port], null);
  assert.equal(readBoard(level, loop)[neighbor], null);
});

test('reader playback reports the same branch and tape as the simulator', () => {
  const level = workshop[0];
  const reader = cellIndex(level, 2, 3);
  const cases = [
    { facing: 0, input: 'BR', direction: 3, symbol: 'B', tape: 'R', x: 2, y: 2 },
    { facing: 0, input: 'RB', direction: 1, symbol: 'R', tape: 'B', x: 2, y: 4 },
    { facing: 0, input: '', direction: 0, symbol: '', tape: '', x: 3, y: 3 },
    { facing: 1, input: 'BR', direction: 0, symbol: 'B', tape: 'R', x: 3, y: 3 },
    { facing: 1, input: 'RB', direction: 2, symbol: 'R', tape: 'B', x: 1, y: 3 },
    { facing: 1, input: '', direction: 1, symbol: '', tape: '', x: 2, y: 4 },
  ];
  for (const { facing, input, direction, symbol, tape, x, y } of cases) {
    const board = emptyBoard(level);
    board[reader] = { kind: 'reader', direction: facing };
    const run = startRun(level, board, input);
    run.step();
    assert.deepEqual(run.step(), { kind: 'reader', direction, symbol });
    assert.deepEqual(run.state, { x, y, tape, steps: 2, status: 'reject' });
  }
});

test('board text preserves gaps, fixed ports, walls and part directions', () => {
  const level = { ...workshop[0], walls: [{ x: 0, y: 3 }] };
  const board = build(level, [[2, 3, 'vBR>^']]);
  board[cellIndex(level, 5, 3)] = { kind: 'reader', direction: 2 };
  board[cellIndex(level, 0, 3)] = { kind: 'belt', direction: 0 };
  const clean = readBoard(level, board);
  assert.equal(wallAt(level, 0, 3), true);
  assert.equal(clean[cellIndex(level, 0, 3)], null, 'readBoard strips tiles on wall cells');
  const rows = formatBoard(level, clean).split('\n');
  assert.equal(rows[0], '     1  2  3  4  5  6  7  8  9');
  assert.equal(rows[4], ' 4   # I>  v B> R> Q<  ^  O  .');
});
