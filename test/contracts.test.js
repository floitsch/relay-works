// Copyright (C) 2026 Florian Loitsch.

import assert from 'node:assert/strict';
import test from 'node:test';
import { contracts } from '../contracts.js';
import { cellIndex, emptyBoard, formatBoard, readBoard, startRun, verify } from '../engine.js';

const codes = {
  '>': ['belt', 0], v: ['belt', 1], '<': ['belt', 2], '^': ['belt', 3],
  Q: ['reader', 0], q: ['reader', 0, true], S: ['readerGY', 0],
  B: ['writeB', 0], R: ['writeR', 0], G: ['writeG', 0], Y: ['writeY', 0],
};

function makeBoard(level, rows, overrides = []) {
  assert.equal(rows.length, level.height);
  const board = emptyBoard(level);
  for (const [y, row] of rows.entries()) {
    assert.equal(row.length, level.width, 'Row ' + (y + 1));
    for (const [x, code] of [...row].entries()) {
      if (code === '.') continue;
      const [kind, direction, mirrored] = codes[code];
      board[cellIndex(level, x, y)] = { kind, direction, mirrored };
    }
  }
  for (const [x, y, direction] of overrides) board[cellIndex(level, x, y)].direction = direction;
  return board;
}

test('the authored challenges all have working circuits', () => {
  const layouts = [
    [
      [
        '.........',
        '.........',
        '..GG.....',
        '.Y>Q>>>>.',
        '..GY.....',
        '.........',
        '.........',
      ],
      [[2, 2, 1], [3, 2, 2], [2, 4, 3], [3, 4, 2]],
    ],
    [[
      '...........',
      '...v.......',
      '.>>qRR>>v..',
      '...QRB>>>>.',
      '...qBR>>^..',
      '...^.......',
      '...........',
    ]],
    [
      [
        '..v<<<<<...',
        '..v<<G.^...',
        '..v>>Q.^...',
        '..v^.Y>^...',
        '.>>Q>>>>>>.',
        '..^v.Y>v...',
        '..^>>Q.v...',
        '..^<<G.v...',
        '..^<<<<<...',
      ],
      [[5, 1, 2], [5, 7, 2]],
    ],
    [[
      '............',
      '...v.>>>v...',
      '.>>q>S..v...',
      '...Q....>QS.',
      '...q>S..^...',
      '...^.>>>^...',
      '............',
    ]],
  ];

  for (const [index, level] of contracts.entries()) {
    const result = verify(level, makeBoard(level, ...layouts[index]));
    assert.equal(result.passed, true, level.title + ' ' + JSON.stringify(result.results.find(entry => !entry.passed)));
  }
});

test('readers handle just their own alphabet and pass unmatched symbols intact', () => {
  const level = contracts[0];
  const board = emptyBoard(level);
  const reader = cellIndex(level, 1, 3);
  board[reader] = { kind: 'readerGY', direction: 0, mirrored: true };
  for (const [input, tape, direction, symbol] of [
    ['GB', 'B', 1, 'G'], ['YR', 'R', 3, 'Y'], ['BRG', 'BRG', 0, ''], ['', '', 0, ''],
  ]) {
    const run = startRun(level, board, input);
    run.step();
    assert.deepEqual(run.step(), { kind: 'readerGY', direction, symbol });
    assert.equal(run.state.tape, tape);
  }
  assert.equal(readBoard(level, board)[reader].mirrored, true);
  assert.match(formatBoard(level, board), /s>/);
});
