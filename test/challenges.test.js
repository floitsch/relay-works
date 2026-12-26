// Copyright (C) 2026 Florian Loitsch.

import assert from 'node:assert/strict';
import test from 'node:test';
import { challengeFor, difficulties } from '../challenges.js';
import { cellIndex, emptyBoard, formatBoard, readBoard, readerDirection, verify } from '../engine.js';

function referenceCircuit(level) {
  const board = emptyBoard(level);
  function put(x, y, kind = 'belt', direction = 0, mirrored = false) {
    const index = cellIndex(level, x, y);
    assert.equal(board[index], null, 'Reference tiles overlap at ' + x + ',' + y);
    board[index] = { kind, direction, mirrored };
  }

  function lane(x, y, stamp, mergeX) {
    for (const [offset, symbol] of [...stamp].entries()) put(x + offset, y, 'write' + symbol);
    for (let column = x + stamp.length; column < mergeX; column++) put(column, y);
  }

  function merge(x, top, bottom, row) {
    for (let y = top; y <= bottom; y++) put(x, y, 'belt', y < row ? 1 : y > row ? 3 : 0);
    for (let column = x + 1; column < level.exit.x; column++) put(column, row);
  }

  function parityReaders(x, y, counted, even, odd, mergeX) {
    put(x, y - 1, 'belt', 1);
    put(x, y, 'reader', 0, counted === 'B');
    put(x, y + 1, 'reader', 0, counted === 'R');
    put(x, y + 2, 'belt', 3);
    lane(x + 1, y, even, mergeX);
    lane(x + 1, y + 1, odd, mergeX);
  }

  if (level.title === 'Three-way dispatch') {
    put(1, 3);
    put(2, 3, 'reader');
    put(2, 2);
    put(2, 4);
    lane(3, 2, level.solve('B'), 8);
    lane(3, 3, level.solve(''), 8);
    lane(3, 4, level.solve('R'), 8);
    merge(8, 2, 4, 3);
  } else if (level.title === 'Parity stamp') {
    put(1, 2);
    put(2, 2);
    const even = level.solve('');
    const counted = level.solve('B') === even ? 'R' : 'B';
    parityReaders(3, 2, counted, even, level.solve(counted), 8);
    merge(8, 2, 3, 3);
  } else if (level.title === 'Block inspector') {
    put(1, 4);
    put(2, 4, 'belt', 3);
    put(1, 5, 'belt', 3);
    put(1, 6, 'belt', 3);
    const block = level.samples[1];
    const stamp = level.solve('');
    put(2, 2, 'write' + stamp[0], 3);
    put(2, 1, 'write' + stamp[1], 3);
    for (const [index, symbol] of [...block].entries()) {
      const x = 2 + 3 * index;
      put(x, 3, 'reader', 3, symbol === 'B');
      put(x + 1, 3, 'belt', 1);
      put(x + 1, 4, 'belt', 1);
      if (index + 1 < block.length) {
        put(x + 1, 5);
        put(x + 2, 5);
        put(x + 3, 5, 'belt', 3);
        put(x + 3, 4, 'belt', 3);
      } else {
        put(x + 1, 5, 'belt', 1);
        for (let column = x + 1; column > 1; column--) put(column, 6, 'belt', 2);
      }
    }
  } else {
    put(1, 5);
    put(2, 5, 'reader');
    put(2, 4, 'belt', 3);
    put(2, 3, 'belt', 3);
    put(2, 6, 'belt', 1);
    for (const [header, y] of [['B', 2], ['R', 7]]) {
      for (let x = 2; x < 5; x++) put(x, y);
      const even = level.solve(header);
      const counted = level.solve(header + 'B') === even ? 'R' : 'B';
      parityReaders(5, y, counted, even, level.solve(header + counted), 9);
    }
    merge(9, 2, 8, 5);
  }
  return board;
}

test('generated challenges are reproducible and solvable across difficulties and families', () => {
  const titles = new Set();
  for (const difficulty of difficulties) {
    for (let i = 0; i < 32; i++) {
      const seed = (Math.imul(i, 2654435761) >>> 0).toString(16).padStart(8, '0');
      const level = challengeFor(difficulty, seed);
      const repeated = challengeFor(difficulty, seed);
      const result = verify(level, referenceCircuit(level));
      assert.equal(result.passed, true, level.id + ' ' + JSON.stringify(result.results.find(entry => !entry.passed)));
      assert.equal(level.id, repeated.id);
      assert.equal(level.description, repeated.description);
      assert.deepEqual(level.cases, repeated.cases);
      titles.add(level.title);
    }
  }
  assert.equal(titles.size, 4);
  assert.equal(challengeFor('standard', '0'), null);
  assert.equal(challengeFor('hard', '00000000'), null);
});

test('mirroring swaps the B and R exits, survives loading and appears in board text', () => {
  const level = challengeFor('easy', '00000000');
  const board = referenceCircuit(level);
  const position = cellIndex(level, 2, 3);
  board[position].mirrored = true;
  const restored = readBoard(level, board);
  assert.equal(restored[position].mirrored, true);
  assert.match(formatBoard(level, restored), /q>/);
  for (let direction = 0; direction < 4; direction++) {
    assert.equal(readerDirection(direction, 'B', true), readerDirection(direction, 'R'));
    assert.equal(readerDirection(direction, 'R', true), readerDirection(direction, 'B'));
    assert.equal(readerDirection(direction, '', true), direction);
  }
});
