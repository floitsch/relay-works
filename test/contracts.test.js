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

function buildTimesTen(level) {
  const board = emptyBoard(level);
  function put(x, y, kind = 'belt', direction = 0, mirrored = false) {
    assert.ok(x >= 0 && y >= 0 && x < level.width && y < level.height, `OOB (${x},${y})`);
    const idx = cellIndex(level, x, y);
    assert.equal(board[idx], null, `Overlap at (${x},${y})`);
    const part = { kind, direction };
    if ((kind === 'reader' || kind === 'readerGY') && mirrored) part.mirrored = true;
    board[idx] = part;
  }

  function putCopyBR(x, y) {
    put(x - 1, y, 'belt', 0);
    put(x, y, 'belt', 1);
    put(x + 1, y, 'belt', 2);
    put(x - 1, y + 1, 'writeR', 3);
    put(x, y + 1, 'reader', 1);
    put(x + 1, y + 1, 'writeB', 3);
  }

  function putCarryLadder(x0, y0, busY, strings) {
    const writeKind = { B: 'writeB', R: 'writeR', G: 'writeG', Y: 'writeY' };
    for (let c = 0; c < 5; c++) {
      const cx = x0 + c;
      const cy = y0 - c;
      put(cx, cy, 'readerGY', 0);
      if (c < 4) put(cx, cy - 1, 'belt', 0);
      let y = cy + 1;
      for (const ch of strings[c]) {
        put(cx, y, writeKind[ch], 1);
        y++;
      }
      while (y < busY) {
        put(cx, y, 'belt', 1);
        y++;
      }
    }
  }

  // Init tape: x + GY (carry=0) + R (trailing x2 bit) + Y (output sentinel).
  put(1, 0, 'writeG', 0);
  put(2, 0, 'writeY', 0);
  put(3, 0, 'writeR', 0);
  put(4, 0, 'writeY', 0);
  for (let x = 5; x <= 15; x++) put(x, 0, 'belt', 0);
  put(16, 0, 'belt', 1);

  // Return bus along x = 0 -> row 2 -> merges into (5, 0).
  for (let y = 19; y >= 3; y--) put(0, y, 'belt', 3);
  put(0, 2, 'belt', 0);
  for (let x = 1; x <= 4; x++) put(x, 2, 'belt', 0);
  put(5, 2, 'belt', 3);
  put(5, 1, 'belt', 3);

  // Main peel reader drops leading zeros (R), starts 1-bit lookahead on B, flushes carry on G.
  put(16, 1, 'reader', 1, true);
  put(17, 1, 'belt', 3);
  put(17, 0, 'belt', 2);
  for (let x = 9; x <= 15; x++) put(x, 1, 'belt', 2);
  put(8, 1, 'belt', 1);
  put(8, 2, 'belt', 1);
  put(8, 3, 'belt', 1);

  // HoldB (peels lsb = 1 -> sum = 5 + carry)
  put(8, 4, 'reader', 1, true);
  put(7, 4, 'writeB', 3);
  put(7, 3, 'belt', 0);
  put(9, 4, 'writeB', 0);
  put(10, 4, 'belt', 0);
  put(11, 4, 'belt', 1);
  put(8, 5, 'readerGY', 1, true);
  for (let x = 2; x <= 7; x++) put(x, 5, 'belt', 2);
  for (let y = 5; y <= 10; y++) put(1, y, 'belt', 1);
  put(1, 11, 'belt', 0);
  putCarryLadder(2, 11, 17, ['GGGYB', 'GGGGYR', 'GGGGYB', 'GGGGGYR', 'GGGGGYB']);

  // HoldR (peels lsb = 0 -> sum = carry)
  put(11, 5, 'reader', 1, false);
  put(10, 5, 'writeR', 3);
  put(12, 5, 'writeR', 3);
  put(12, 4, 'belt', 3);
  put(12, 3, 'belt', 3);
  put(12, 2, 'belt', 2);
  for (let x = 9; x <= 11; x++) put(x, 2, 'belt', 2);
  put(11, 6, 'readerGY', 1, true);
  for (let x = 8; x <= 10; x++) put(x, 6, 'belt', 2);
  for (let y = 6; y <= 10; y++) put(7, y, 'belt', 1);
  put(7, 11, 'belt', 0);
  putCarryLadder(8, 11, 17, ['GYR', 'GYB', 'GGYR', 'GGYB', 'GGGYR']);

  // Bottom output copier & Y-restorer -> return bus.
  for (let x = 2; x <= 12; x++) put(x, 17, 'belt', 0);
  putCopyBR(14, 17);
  put(14, 19, 'readerGY', 1, false);
  put(13, 19, 'writeY', 2);
  for (let x = 1; x <= 12; x++) put(x, 19, 'belt', 2);

  // Flush remaining carry (0..4) in front of output and exit.
  for (let y = 2; y <= 9; y++) put(16, y, 'belt', 1);
  put(16, 10, 'belt', 0);
  put(17, 10, 'readerGY', 0);
  put(17, 9, 'belt', 0);
  putCarryLadder(18, 9, 13, ['', 'B', 'BR', 'BB', 'BRR']);
  put(18, 13, 'belt', 0);
  put(19, 13, 'belt', 0);
  put(20, 13, 'belt', 1);
  put(21, 13, 'belt', 2);
  put(22, 13, 'belt', 2);
  putCopyBR(20, 14);
  put(20, 16, 'readerGY', 0);
  put(20, 17, 'belt', 1);
  put(20, 18, 'belt', 1);
  put(20, 19, 'belt', 0);
  put(21, 19, 'belt', 0);

  return readBoard(level, board);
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
    const board = level.id === 'contract-times-ten'
      ? buildTimesTen(level)
      : makeBoard(level, ...layouts[index]);
    const result = verify(level, board);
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
