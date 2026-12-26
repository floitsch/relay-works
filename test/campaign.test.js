// Copyright (C) 2026 Florian Loitsch.

import assert from 'node:assert/strict';
import test from 'node:test';
import { campaign } from '../campaign.js';
import { cellIndex, emptyBoard, portAt, readBoard, verify } from '../engine.js';

const dirMap = { '>': 0, v: 1, '<': 2, '^': 3 };
const kindMap = {
  Q: ['reader', false],
  q: ['reader', true],
  S: ['readerGY', false],
  s: ['readerGY', true],
  B: ['writeB', false],
  R: ['writeR', false],
  G: ['writeG', false],
  Y: ['writeY', false],
};

export function parseGrid(level, rows) {
  assert.equal(rows.length, level.height, `${level.id}: expected ${level.height} rows, got ${rows.length}`);
  const board = emptyBoard(level);
  for (const [y, line] of rows.entries()) {
    const tokens = line.trim().split(/\s+/);
    assert.equal(tokens.length, level.width, `${level.id} row ${y}: expected ${level.width} cols, got ${tokens.length}`);
    for (const [x, token] of tokens.entries()) {
      if (token === '.' || token.startsWith('I') || token === 'O') continue;
      assert.equal(portAt(level, x, y), undefined, `${level.id}: placed tile on port at (${x},${y})`);
      if (token.length === 1) {
        const direction = dirMap[token];
        assert.notEqual(direction, undefined, `${level.id}: bad token ${token} at (${x},${y})`);
        board[cellIndex(level, x, y)] = { kind: 'belt', direction };
      } else {
        const [prefix, arrow] = [token[0], token[1]];
        const spec = kindMap[prefix];
        const direction = dirMap[arrow];
        assert.ok(spec && direction !== undefined, `${level.id}: bad token ${token} at (${x},${y})`);
        const part = { kind: spec[0], direction };
        if (spec[1]) part.mirrored = true;
        board[cellIndex(level, x, y)] = part;
      }
    }
  }
  const validated = readBoard(level, board);
  assert.deepEqual(validated, board, `${level.id}: board used disallowed or invalid tiles`);
  return validated;
}

const solutions = {
  robotoast: [
    '.  .  Iv .  .',
    '.  .  v  .  .',
    '.  .  v  .  .',
    '.  .  v  .  .',
    '.  .  O  .  .',
  ],
  robocoffee: [
    '.  .  Iv .  .',
    '.  .  Qv v  .',
    '.  .  .  v  .',
    '.  .  .  v  .',
    '.  .  O  <  .',
  ],
  robolamp: [
    '.  .  .  Iv .  .  .',
    '.  .  .  v  >  v  .',
    '.  .  .  Q< ^  q> .',
    '.  .  .  >  ^  v  .',
    '.  .  .  .  .  q> .',
    '.  .  .  .  .  v  .',
    '.  .  .  O  <  <  .',
  ],
  robofish: [
    '.  .  Iv .  .',
    '.  .  v  <  .',
    '.  .  Qv ^  .',
    '.  .  v  .  .',
    '.  .  O  .  .',
  ],
  robobugs: [
    '>  >  v  .  Iv .  v  <  <',
    '^  .  v  <  Qv >  v  .  ^',
    '^  v  qv .  v  .  qv v  ^',
    '^  v  >  v  v  v  <  v  ^',
    '^  Qv .  v  v  v  .  Qv ^',
    '.  v  .  v  v  v  .  v  .',
    '.  >  >  >  O  <  <  <  .',
  ],
  robocats: [
    '.  .  .  Iv .  .  .',
    '.  .  >  v  <  <  .',
    '.  .  ^  Qv v  ^  .',
    '.  .  .  .  v  ^  .',
    '.  .  .  v  qv ^  .',
    '.  .  >  v  .  ^  .',
    '.  .  ^  qv >  ^  .',
    '.  .  .  v  .  .  .',
    '.  .  .  O  .  .  .',
  ],
  robobears: [
    '>  >  >  v  .  Iv .  v  <  <  <',
    '^  .  .  v  <  Qv >  v  .  .  ^',
    '^  v  <  qv ^  .  ^  qv >  v  ^',
    '^  v  <  v  .  .  .  v  >  v  ^',
    '^  Qv ^  v  .  .  .  v  ^  Qv ^',
    '.  .  .  v  .  .  .  v  .  .  .',
    '.  .  .  v  .  .  .  v  .  .  .',
    '.  .  .  v  .  .  .  v  .  .  .',
    '.  .  .  >  >  O  <  <  .  .  .',
  ],
  'rc-cars': [
    '.  .  .  Iv .  .  .',
    '.  .  .  v  .  .  .',
    '.  .  Rv Qv Bv .  .',
    '.  .  v  v  v  .  .',
    '.  .  v  v  v  .  .',
    '.  .  v  v  v  .  .',
    '.  .  >  O  <  .  .',
  ],
  robocars: [
    '.  .  .  Iv .  .  .',
    '.  .  >  v  <  .  .',
    '.  .  Y^ Qv G^ .  .',
    '.  .  .  v  .  .  .',
    '.  .  .  v  .  .  .',
    '.  .  .  v  .  .  .',
    '.  .  .  O  .  .  .',
  ],
  robostilts: [
    '.  .  .  Iv .  .  .',
    '.  .  .  Gv .  .  .',
    '.  .  >  v  <  .  .',
    '.  .  R^ Qv B^ .  .',
    '.  .  .  Yv .  .  .',
    '.  .  .  v  .  .  .',
    '.  .  .  O  .  .  .',
  ],
  milidogs: [
    '.  .  .  Iv .  .  .',
    '.  .  >  v  <  <  <',
    '.  .  ^  Qv >  v  ^',
    '.  .  .  .  >  v  ^',
    '.  .  .  .  ^  qv ^',
    '.  .  .  .  .  v  .',
    '.  .  .  O  <  <  .',
  ],
  soldiers: [
    '.  .  .  .  Iv .  .  .  .',
    '.  .  .  .  Rv .  .  .  .',
    '.  .  .  .  Rv .  .  .  .',
    '.  .  .  .  Rv .  .  .  .',
    '.  .  .  .  v  .  .  .  .',
    '.  .  .  .  v  .  .  .  .',
    '.  .  .  .  v  .  .  .  .',
    '.  .  .  .  v  .  .  .  .',
    '.  .  .  .  O  .  .  .  .',
  ],
  officers: [
    '.  .  .  .  .  .  Iv .  .  .  .  .  .',
    '.  .  .  .  .  .  Yv .  .  .  .  .  .',
    '.  .  .  .  .  .  Gv .  .  .  .  .  .',
    '.  .  .  .  .  >  v  <  <  <  <  <  <',
    '.  .  .  .  .  R^ Qv R> >  v  .  .  ^',
    '.  .  .  .  .  Bv Sv Rv B^ qv B> >  ^',
    '.  .  .  .  .  v  .  v  Yv Sv B> G> ^',
    '.  .  .  .  .  v  .  v  Rv .  .  .  ^',
    '.  .  .  .  .  v  .  v  >  v  <  .  ^',
    '.  .  .  .  .  v  .  v  R^ Qv B^ .  ^',
    '.  .  .  .  >  v  <  v  .  Sv G> >  ^',
    '.  .  .  .  R^ Qv B^ G> >  >  >  >  ^',
    '.  .  .  .  .  Sv O  .  .  .  .  .  .',
  ],
  generals: [
    '.  .  .  .  .  .  Iv .  .  .  .  .  .',
    '.  .  .  .  .  .  Yv .  .  .  .  .  .',
    '.  .  .  .  .  .  Gv .  .  .  .  .  .',
    '>  >  >  >  >  >  v  <  <  <  <  <  <',
    '^  .  .  .  .  R^ Qv R> >  v  .  .  ^',
    '^  <  <  <  G< R< sv Yv B^ qv B> >  ^',
    '^  .  .  .  .  .  .  Bv Rv Sv B> G> ^',
    '^  .  .  .  .  >  v  <  v  .  .  .  ^',
    '^  .  .  .  .  R^ Qv B^ v  .  .  .  ^',
    '^  <  <  <  <  G< sv .  v  .  .  .  ^',
    '.  .  .  .  .  .  .  .  >  v  <  .  .',
    '.  .  .  .  .  .  .  .  R^ Qv B^ .  .',
    '.  .  .  .  .  .  O  <  <  sv .  .  .',
  ],
  robotanks: [
    '.  .  .  .  Iv .  .  .  .',
    '.  .  .  .  v  <  .  .  .',
    '.  v  <  <  qv ^  .  .  .',
    '.  v  >  >  v  >  >  v  .',
    '.  >  Q> .  >  Q> .  >  v',
    '.  .  >  >  ^  >  >  ^  v',
    '.  .  .  .  .  .  .  .  v',
    '.  v  <  <  v  <  <  .  v',
    'v  <  .  Q< <  .  Q< <  <',
    'v  ^  <  <  ^  <  <  .  .',
    '>  >  >  >  O  .  .  .  .',
  ],
  robospies: [
    '.  .  .  .  Iv .  .  .  .',
    '.  .  .  .  v  <  .  .  .',
    '.  .  .  v  qv ^  .  .  .',
    '>  >  >  v  .  .  .  .  .',
    '^  v  <  Qv .  .  .  .  .',
    '^  Qv .  v  .  .  .  .  .',
    '.  .  .  v  .  .  .  .  .',
    '.  .  .  v  .  .  .  .  .',
    '.  .  .  >  O  .  .  .  .',
  ],
  androids: [
    '.  .  .  .  .  Iv .  .  .  .  .',
    '.  .  .  .  .  v  <  <  <  <  <',
    '.  .  .  .  .  Qv G> >  v  .  ^',
    '.  .  .  .  .  v  .  B^ qv v  ^',
    '.  .  .  .  .  v  .  .  .  v  ^',
    '.  .  .  .  .  v  .  .  v  <  ^',
    '.  .  .  .  .  v  .  .  qv R^ ^',
    '.  .  .  .  .  v  .  .  Sv >  ^',
    '.  .  .  .  .  v  .  .  .  .  .',
    '.  .  .  .  .  v  .  .  .  .  .',
    '.  .  .  .  .  O  .  .  .  .  .',
  ],
  'robo-children': [
    '.  .  .  .  .  Iv .  .  .  .  .',
    '>  >  >  >  >  v  <  <  <  <  <',
    '^  .  v  <  G< Qv G> >  v  .  ^',
    '^  v  qv R^ .  v  .  B^ qv v  ^',
    '^  v  .  .  .  v  .  .  .  v  ^',
    '^  >  v  <  .  v  .  >  v  <  ^',
    '^  R^ Qv B^ .  v  .  R^ Qv B^ ^',
    '^  <  sv .  .  v  .  .  Sv >  ^',
    '.  .  .  .  .  v  .  .  .  .  .',
    '.  .  .  .  .  v  .  .  .  .  .',
    '.  .  .  .  .  O  .  .  .  .  .',
  ],
  teachers: [
    '.  .  .  .  .  .  Iv .  .  .  .  .  .',
    '.  .  .  .  .  .  v  <  <  <  <  <  <',
    '.  .  .  .  .  .  Qv G> >  v  .  .  ^',
    '.  .  .  .  .  .  v  .  B^ qv v  .  ^',
    '.  .  .  .  .  .  v  .  .  .  v  .  ^',
    '.  .  .  .  .  .  v  .  >  v  <  .  ^',
    '.  .  .  .  .  .  v  .  R^ Qv v  .  ^',
    '.  .  .  .  .  .  v  .  .  .  v  .  ^',
    '.  .  .  .  .  .  v  .  >  v  <  .  ^',
    '.  .  .  .  .  .  v  .  B^ qv .  .  ^',
    '.  .  .  .  .  .  v  .  .  Sv >  >  ^',
    '.  .  .  .  .  .  v  .  .  .  .  .  .',
    '.  .  .  .  .  .  O  .  .  .  .  .  .',
  ],
  politicians: [
    '.  .  .  .  .  .  Iv .  .  .  .  .  .',
    '>  >  >  >  >  >  v  <  <  <  <  <  <',
    '^  .  .  v  <  G< Qv G> >  v  .  .  ^',
    '^  .  v  qv R^ .  v  .  B^ qv v  .  ^',
    '^  .  v  .  .  .  v  .  .  .  v  .  ^',
    '^  .  >  v  <  .  v  .  >  v  <  .  ^',
    '^  .  R^ Qv B^ .  v  .  R^ Qv B^ .  ^',
    '^  .  Gv sv .  .  v  .  .  Sv Gv .  ^',
    '^  .  >  v  <  .  v  .  >  v  <  .  ^',
    '^  .  v  qv R^ .  v  .  R^ Qv v  .  ^',
    '^  .  v  .  .  .  v  .  .  .  v  .  ^',
    '^  .  >  v  <  .  v  .  >  v  <  .  ^',
    '^  .  R^ Qv B^ .  v  .  R^ Qv B^ .  ^',
    '^  <  <  sv .  .  v  .  .  Sv >  >  ^',
    '.  .  .  .  .  .  O  .  .  .  .  .  .',
  ],
  roborockets: [
    '.  .  .  .  Iv .  .  .  .',
    '.  .  .  .  Gv .  .  .  .',
    '.  .  .  >  v  <  .  .  .',
    '.  .  .  B^ Qv R^ .  .  .',
    '.  .  .  .  Sv v  .  .  .',
    '.  .  .  .  .  v  .  .  .',
    '.  .  .  .  .  v  .  .  .',
    '.  .  .  .  .  v  .  .  .',
    '.  .  .  .  O  <  .  .  .',
  ],
  roboplanes: [
    '.  .  .  .  Iv .  .  .  .',
    '.  .  .  .  Gv .  .  .  .',
    '.  .  .  >  v  <  .  .  .',
    '.  .  .  ^  Qv B^ .  .  .',
    '.  .  .  .  Sv v  .  .  .',
    '.  .  .  .  .  v  .  .  .',
    '.  .  .  .  .  v  .  .  .',
    '.  .  .  .  .  v  .  .  .',
    '.  .  .  .  O  <  .  .  .',
  ],
  'rocket-planes': [
    '.  .  .  .  .  Iv .  .  .  .  .',
    '.  .  .  .  .  Yv .  .  .  .  .',
    '.  .  .  .  .  Gv <  <  <  <  <',
    '.  .  .  .  >  v  .  .  .  .  ^',
    '.  .  .  .  B^ qv >  >  v  .  ^',
    '.  .  .  v  <  Sv >  >  v  <  ^',
    '.  .  >  v  .  .  ^  R^ Qv B^ ^',
    '.  .  R^ Qv .  .  ^  Y< Sv R> ^',
    '.  .  .  Sv >  v  .  .  .  .  .',
    '.  .  .  .  .  v  .  .  .  .  .',
    '.  .  .  .  .  O  .  .  .  .  .',
  ],
  seraphim: [
    '.  .  .  .  .  .  Iv .  .  .  .  .  .',
    '.  .  .  .  .  .  Yv .  .  .  .  .  .',
    '>  >  >  >  >  >  v  <  <  <  <  <  <',
    '^  .  >  v  <  <  Qv >  >  v  <  .  ^',
    '^  .  R^ Qv B^ .  Sv v  R^ Qv B^ .  ^',
    '^  .  Gv sv .  .  v  Sv .  Sv Gv .  ^',
    '^  .  v  .  .  .  v  .  .  .  v  .  ^',
    '^  .  qv v  .  .  v  .  .  v  qv .  ^',
    '^  .  .  v  .  .  v  .  .  v  .  .  ^',
    '^  .  >  v  <  .  v  .  >  v  <  .  ^',
    '^  .  R^ Qv B^ .  v  .  R^ Qv B^ .  ^',
    '^  <  Y< Sv .  .  v  .  .  sv Y> >  ^',
    '.  .  .  .  .  .  O  .  .  .  .  .  .',
  ],
};

function makeBuilder(level) {
  const board = emptyBoard(level);
  const cx = Math.floor(level.width / 2);
  const mirrorKind = { writeB: 'writeR', writeR: 'writeB' };

  function put(x, y, kind = 'belt', direction = 0, mirrored = false) {
    assert.ok(x >= 0 && x < level.width && y >= 0 && y < level.height, `${level.id}: out of bounds (${x},${y})`);
    assert.equal(portAt(level, x, y), undefined, `${level.id}: tile on port (${x},${y})`);
    const index = cellIndex(level, x, y);
    assert.equal(board[index], null, `${level.id}: overlap at (${x},${y})`);
    const part = { kind, direction };
    if ((kind === 'reader' || kind === 'readerGY') && mirrored) part.mirrored = true;
    board[index] = part;
  }

  function putSym(x, y, kind = 'belt', direction = 0, mirrored = false) {
    put(x, y, kind, direction, mirrored);
    if (x === cx) return;
    const mx = level.width - 1 - x;
    const mKind = mirrorKind[kind] ?? kind;
    const mDir = direction === 0 ? 2 : direction === 2 ? 0 : direction;
    const mMirror = kind === 'readerGY' ? !mirrored : mirrored;
    put(mx, y, mKind, mDir, mMirror);
  }

  function copyBR(x, y) {
    put(x - 1, y, 'belt', 0);
    put(x, y, 'belt', 1);
    put(x + 1, y, 'belt', 2);
    put(x - 1, y + 1, 'writeR', 3);
    put(x, y + 1, 'reader', 1);
    put(x + 1, y + 1, 'writeB', 3);
  }

  function copyBRSym(x, y) {
    putSym(x - 1, y, 'belt', 0);
    putSym(x, y, 'belt', 1);
    putSym(x + 1, y, 'belt', 2);
    putSym(x - 1, y + 1, 'writeR', 3);
    putSym(x, y + 1, 'reader', 1);
    putSym(x + 1, y + 1, 'writeB', 3);
  }

  function finish() {
    const validated = readBoard(level, board);
    assert.deepEqual(validated, board, `${level.id}: disallowed tile in builder`);
    return validated;
  }

  return { board, cx, put, putSym, copyBR, copyBRSym, finish };
}

function buildAcademics(level) {
  // 17 x 15, cx = 8. Reverse input string.
  const { put, putSym, copyBR, copyBRSym, finish } = makeBuilder(level);
  put(8, 1, 'writeG', 1);
  put(8, 2, 'writeY', 1);
  put(8, 3, 'belt', 1);
  for (let x = 9; x <= 16; x++) putSym(x, 3, 'belt', 2);
  for (let y = 4; y <= 14; y++) putSym(16, y, 'belt', 3);

  put(8, 4, 'reader', 1);
  // Center Drain: G -> (8, 5) S< -> (8, 6..10) v -> copyBR(8, 11) -> (8, 13) s< -> (8, 14) O
  put(8, 5, 'readerGY', 2);
  for (let y = 6; y <= 10; y++) put(8, y, 'belt', 1);
  copyBR(8, 11);
  put(8, 13, 'readerGY', 2, true); // Y -> South (8, 14) O

  // East PeelLast (First = B):
  putSym(9, 4, 'belt', 0);
  putSym(10, 4, 'belt', 0);
  putSym(11, 4, 'belt', 1);
  putSym(11, 5, 'belt', 1);
  // HoldB at (11, 6) qv:
  putSym(11, 6, 'reader', 1, true);
  putSym(10, 6, 'writeB', 3);
  putSym(10, 5, 'belt', 0);
  putSym(12, 6, 'writeB', 0);
  putSym(13, 6, 'belt', 1);
  putSym(13, 7, 'belt', 1);
  putSym(11, 7, 'readerGY', 2); // G -> South (11, 8)
  putSym(11, 8, 'writeG', 1);

  // HoldR at (13, 8) Qv:
  putSym(13, 8, 'reader', 1);
  putSym(12, 8, 'writeR', 3);
  putSym(12, 7, 'belt', 0);
  putSym(14, 8, 'writeR', 0);
  for (let y = 6; y <= 8; y++) putSym(15, y, 'belt', 3);
  for (let x = 12; x <= 15; x++) putSym(x, 5, 'belt', 2);
  putSym(13, 9, 'readerGY', 1); // G -> East (14, 9)
  putSym(14, 9, 'writeG', 1);

  // CopyUntilY_B at (11, 9..10) -> (11, 11) s< -> (11, 12) Bv -> (11, 13) v -> (11, 14) Y> -> (12..15, 14) >
  copyBRSym(11, 9);
  putSym(11, 11, 'readerGY', 2, true); // Y -> South
  putSym(11, 12, 'writeB', 1);
  putSym(11, 13, 'belt', 1);
  putSym(11, 14, 'writeY', 0);
  for (let x = 12; x <= 15; x++) putSym(x, 14, 'belt', 0);

  // CopyUntilY_R at (14, 10..11) -> (14, 12) s< -> (14, 13) R> -> (15, 13) Y>
  copyBRSym(14, 10);
  putSym(14, 12, 'readerGY', 2, true); // Y -> South
  putSym(14, 13, 'writeR', 0);
  putSym(15, 13, 'writeY', 0);

  return finish();
}

function buildEngineers(level) {
  // 15 x 13, cx = 7. Palindromes.
  const { put, putSym, finish } = makeBuilder(level);
  put(7, 1, 'belt', 1);
  for (let x = 8; x <= 14; x++) putSym(x, 1, 'belt', 2);
  put(7, 2, 'reader', 1);
  put(7, 3, 'readerGY', 1);
  for (let y = 4; y <= 11; y++) put(7, y, 'belt', 1);

  putSym(8, 2, 'writeG', 0);
  putSym(9, 2, 'belt', 0);
  putSym(10, 2, 'belt', 0);
  putSym(11, 2, 'belt', 1);
  putSym(11, 3, 'readerGY', 1); // G -> East (length 1 palindrome!)
  putSym(12, 3, 'belt', 0);
  putSym(13, 3, 'belt', 0);
  for (let y = 2; y <= 10; y++) putSym(14, y, 'belt', 3);

  putSym(11, 4, 'reader', 1);
  putSym(10, 4, 'belt', 1);
  putSym(10, 5, 'belt', 1);
  putSym(12, 4, 'belt', 0);
  for (let y = 4; y <= 7; y++) putSym(13, y, 'belt', 1);
  putSym(13, 8, 'belt', 2);
  putSym(12, 8, 'belt', 2);
  putSym(11, 8, 'belt', 1);

  putSym(10, 6, 'reader', 1);
  putSym(9, 6, 'writeR', 3);
  putSym(9, 5, 'belt', 0);
  putSym(11, 6, 'writeR', 1);
  putSym(11, 7, 'belt', 1);

  putSym(11, 9, 'reader', 1);
  putSym(12, 9, 'writeB', 3);
  putSym(10, 9, 'writeB', 2);
  putSym(9, 9, 'belt', 2);
  for (let y = 6; y <= 9; y++) putSym(8, y, 'belt', 3);
  putSym(8, 5, 'belt', 0);
  putSym(11, 10, 'readerGY', 1);
  putSym(12, 10, 'belt', 0);
  putSym(13, 10, 'belt', 0);

  return finish();
}

function buildRobomecha(level) {
  // 15 x 13, cx = 7. Move last symbol to front.
  const { put, putSym, copyBRSym, finish } = makeBuilder(level);
  put(7, 1, 'belt', 1);
  put(7, 2, 'reader', 1);
  for (let y = 3; y <= 11; y++) put(7, y, 'belt', 1);

  putSym(8, 2, 'writeG', 0);
  putSym(9, 2, 'belt', 0);
  putSym(10, 2, 'belt', 1);
  putSym(10, 3, 'belt', 1);
  putSym(10, 4, 'reader', 1, true);
  putSym(9, 4, 'writeB', 3);
  putSym(9, 3, 'belt', 0);
  putSym(11, 4, 'writeB', 0);
  putSym(12, 4, 'belt', 1);
  putSym(12, 5, 'belt', 1);
  putSym(10, 5, 'readerGY', 1, true); // G -> West (9, 5)
  putSym(9, 5, 'writeG', 1);
  putSym(9, 6, 'writeB', 1);
  for (let y = 7; y <= 9; y++) putSym(9, y, 'belt', 1);

  putSym(12, 6, 'reader', 1);
  putSym(11, 6, 'writeR', 3);
  putSym(11, 5, 'belt', 0);
  putSym(13, 6, 'writeR', 0);
  for (let y = 4; y <= 6; y++) putSym(14, y, 'belt', 3);
  for (let x = 11; x <= 14; x++) putSym(x, 3, 'belt', 2);
  putSym(12, 7, 'readerGY', 1, true); // G -> West (11, 7)
  putSym(11, 7, 'writeG', 1);
  putSym(11, 8, 'writeR', 1);
  putSym(11, 9, 'belt', 2);
  putSym(10, 9, 'belt', 1);

  copyBRSym(9, 10);
  putSym(9, 12, 'readerGY', 1, true); // G -> West (8, 12)
  putSym(8, 12, 'belt', 2);

  return finish();
}

function buildMidpointCore(builder) {
  // Shared rows 1..20 on width = 17 (cx = 8): bubbles G right and Y left on G w Y G G.
  // When G meets Y, exits down East bus (16, 8..18) -> copyBR(14, 18) -> consumes GG at (14, 20) & (13, 20) -> arrives at (12, 20)!
  const { put, putSym, copyBR } = builder;
  put(8, 1, 'writeG', 1);
  copyBR(8, 2);
  put(8, 4, 'writeY', 2);
  put(7, 4, 'writeG', 2);
  put(6, 4, 'writeG', 1);

  // West Return bus up x = 0 (y = 20..5) -> (0..6, 5) > into copyBR(8, 5)'s (7, 5) >
  for (let y = 6; y <= 20; y++) put(0, y, 'belt', 3);
  for (let x = 0; x <= 6; x++) put(x, 5, 'belt', 0);

  copyBR(8, 5);
  put(8, 7, 'readerGY', 2); // S<: G -> South (8, 8)
  put(8, 8, 'readerGY', 1, true); // sv: Y -> East (9, 8) Y> .. (16, 8) v; B/R -> South (8, 9)
  put(9, 8, 'writeY', 0);
  for (let x = 10; x <= 15; x++) put(x, 8, 'belt', 0);
  for (let y = 8; y <= 17; y++) put(16, y, 'belt', 1);
  put(16, 18, 'belt', 2);
  copyBR(14, 18); // uses x = 13..15, y = 18..19
  put(14, 20, 'readerGY', 1, true); // sv: 1st G -> West (13, 20)
  put(13, 20, 'readerGY', 1, true); // sv: 2nd G -> West (12, 20)!

  // Not Y -> write x G and merge at (8, 10) v:
  put(8, 9, 'reader', 1);
  putSym(9, 9, 'writeB', 1);
  putSym(9, 10, 'writeG', 2);
  put(8, 10, 'belt', 1);

  // PeelLast before Y on x = 1..7 (West) and x = 9..15 (East):
  put(8, 11, 'reader', 1);
  putSym(9, 11, 'belt', 0);
  putSym(10, 11, 'belt', 1);
  putSym(10, 12, 'belt', 1);
  putSym(10, 13, 'reader', 1, true); // HoldB
  putSym(9, 13, 'writeB', 3);
  putSym(9, 12, 'belt', 0);
  putSym(11, 13, 'writeB', 0);
  putSym(12, 13, 'belt', 1);
  putSym(12, 14, 'belt', 1);
  putSym(10, 14, 'readerGY', 2, true); // s<: Y -> South (10, 15)
  putSym(10, 15, 'writeY', 1);
  putSym(10, 16, 'writeB', 1);
  putSym(10, 17, 'belt', 2);
  putSym(9, 17, 'belt', 2);

  putSym(12, 15, 'reader', 1); // HoldR
  putSym(11, 15, 'writeR', 3);
  putSym(11, 14, 'belt', 0);
  putSym(13, 15, 'writeR', 0);
  for (let y = 13; y <= 15; y++) putSym(14, y, 'belt', 3);
  for (let x = 11; x <= 14; x++) putSym(x, 12, 'belt', 2);
  putSym(12, 16, 'readerGY', 2, true); // s<: Y -> South (12, 17)
  putSym(12, 17, 'writeY', 2);
  putSym(11, 17, 'writeR', 2);

  // Merge all 4 at (8, 17) v -> copyBR(8, 18) -> consume GG -> write GG -> West Return bus x = 0:
  put(8, 17, 'belt', 1);
  copyBR(8, 18);
  put(8, 20, 'readerGY', 1, true); // sv: 1st G -> West (7, 20)
  put(7, 20, 'readerGY', 1, true); // sv: 2nd G -> West (6, 20)
  put(6, 20, 'writeG', 2);
  put(5, 20, 'writeG', 2);
  for (let x = 1; x <= 4; x++) put(x, 20, 'belt', 2);
}

function buildPolice(level) {
  // 17 x 22, cx = 8.
  const builder = makeBuilder(level);
  buildMidpointCore(builder);
  builder.put(12, 20, 'belt', 1);
  for (let x = 9; x <= 12; x++) builder.put(x, 21, 'belt', 2);
  return builder.finish();
}

function buildJudiciary(level) {
  // 17 x 31, cx = 8. MidpointCore produces [left] Y [right] at (12, 20); append G and run Seraphim with Y/G swapped!
  const builder = makeBuilder(level);
  const { put, putSym, copyBRSym, finish } = builder;
  buildMidpointCore(builder);
  put(12, 20, 'writeG', 1);
  for (let x = 9; x <= 12; x++) put(x, 21, 'belt', 2);
  put(8, 21, 'belt', 1);
  put(8, 22, 'belt', 1);
  for (let x = 9; x <= 16; x++) putSym(x, 22, 'belt', 2);
  for (let y = 23; y <= 29; y++) putSym(16, y, 'belt', 3);

  put(8, 23, 'reader', 1);
  put(8, 24, 'readerGY', 1, true); // sv: Y -> East (9, 24)
  put(9, 24, 'belt', 1);
  put(9, 25, 'readerGY', 1, true); // sv: G -> West (8, 25) -> O; B/R -> South (9, 26) '.' Reject!
  for (let y = 25; y <= 29; y++) put(8, y, 'belt', 1);

  putSym(9, 23, 'belt', 0);
  putSym(10, 23, 'belt', 0);
  copyBRSym(12, 23); // uses 11..13, y = 23..24
  putSym(12, 25, 'readerGY', 1, true); // sv: Y -> East (13, 25)
  putSym(13, 25, 'writeY', 1);
  putSym(13, 26, 'reader', 1, true); // qv: B -> West (12, 26), R -> East (14, 26) '.', G -> South (13, 27) '.'
  putSym(12, 26, 'belt', 2);
  putSym(11, 26, 'belt', 1);
  copyBRSym(11, 27); // uses 10..12, y = 27..28, leaving (13, 27) = '.' for G reject!
  putSym(11, 29, 'readerGY', 1); // Sv: G -> East (12, 29)
  putSym(12, 29, 'writeG', 0);
  for (let x = 13; x <= 15; x++) putSym(x, 29, 'belt', 0);
  return finish();
}

function buildOphanim(level) {
  // 19 x 30, cx = 9, exit = (9, 29). Accept if A > B (split by G).
  const builder = makeBuilder(level);
  const { put, putSym, copyBR, copyBRSym, finish } = builder;

  // Bottom accept buses into (9, 29) O + Outer East Accept bus x = 18 (y = 7..29)
  for (let y = 7; y <= 28; y++) put(18, y, 'belt', 1);
  for (let x = 10; x <= 18; x++) put(x, 29, 'belt', 2);
  for (let x = 5; x <= 8; x++) put(x, 29, 'belt', 0);

  // Stage 1: append Y, strip leading Rs of A & B
  put(9, 1, 'writeY', 1);
  put(9, 2, 'belt', 1);
  put(10, 2, 'belt', 2);
  put(9, 3, 'reader', 1, true); // qv: R -> East (10, 3) ^, G -> South (9, 4) '.', B -> West (8, 3) <
  put(10, 3, 'belt', 3);
  put(8, 3, 'belt', 2);
  copyBR(6, 3); // uses 5..7, y = 3..4
  put(6, 5, 'readerGY', 1); // Sv: G -> East (7, 5)
  put(7, 5, 'writeG', 0);
  put(8, 5, 'belt', 0);

  put(9, 5, 'belt', 1);
  put(10, 5, 'belt', 2);
  put(9, 6, 'reader', 1, true); // qv: R -> East (10, 6) ^, Y -> South (9, 7) sv, B -> West (8, 6) <
  put(10, 6, 'belt', 3);
  put(9, 7, 'readerGY', 1, true); // sv: Y (B == 0 while A >= 1!) -> East (10..17, 7) > -> (18, 7) v Accept!
  for (let x = 10; x <= 17; x++) put(x, 7, 'belt', 0);

  put(8, 6, 'belt', 2);
  copyBR(6, 6); // uses 5..7, y = 6..7
  put(6, 8, 'readerGY', 1, true); // sv: Y -> East (7, 8) Y> -> (8, 8) > -> (9, 8) v -> (9, 9) v
  put(7, 8, 'writeY', 0);
  put(8, 8, 'belt', 0);
  put(9, 8, 'belt', 1);

  // Stage 2: TiedLoop (y = 9..16, symmetric on x = 1..17 around cx = 9)
  put(9, 9, 'belt', 1);
  for (let x = 10; x <= 17; x++) putSym(x, 9, 'belt', 2);
  for (let y = 10; y <= 16; y++) putSym(17, y, 'belt', 3);

  put(9, 10, 'reader', 1); // G -> South (9, 11) '.' Reject!; B -> East, R -> West
  putSym(10, 10, 'belt', 0);
  putSym(11, 10, 'belt', 0);
  copyBRSym(13, 10); // uses 12..14, y = 10..11
  putSym(13, 12, 'readerGY', 2); // S<: G -> South (13, 13)
  putSym(13, 13, 'writeG', 1);
  putSym(13, 14, 'reader', 1); // read b_1
  putSym(13, 15, 'readerGY', 2, true); // s< on East (S> on West): Y -> South down col 13 (and col 5) to row 29 -> O!
  for (let y = 16; y <= 28; y++) putSym(13, y, 'belt', 1);
  copyBRSym(15, 14); // uses 14..16, y = 14..15
  putSym(15, 16, 'readerGY', 1, true); // sv: Y -> East (16, 16) Y> -> (17, 16) ^
  putSym(16, 16, 'writeY', 0);

  // West (R vs B -> |a''| > |b''| -> Node 1):
  put(6, 14, 'belt', 0);
  put(7, 14, 'belt', 1);
  copyBR(7, 15); // uses 6..8, y = 15..16
  put(7, 17, 'readerGY', 2, true); // s<: Y -> South (7, 18) Y< -> (6, 18..20) v -> (6, 21) >
  put(7, 18, 'writeY', 2);
  for (let y = 18; y <= 20; y++) put(6, y, 'belt', 1);

  // East (B vs R -> |a''| >= |b''| -> Node 2):
  put(12, 14, 'belt', 2);
  put(11, 14, 'belt', 1);
  copyBR(11, 15); // uses 10..12, y = 15..16
  put(11, 17, 'readerGY', 2, true); // s<: Y -> South (11, 18) Yv -> (11, 19) v -> (11, 20) v
  put(11, 18, 'writeY', 1);
  put(11, 19, 'belt', 1);

  // Stage 3: LengthGT inside x = 6..12, y = 20..28!
  // Node 1 at (7, 21) Q> (entered from (6, 21) >):
  put(6, 21, 'belt', 0);
  put(7, 21, 'reader', 0); // G -> East (8, 21) '.' Reject!; B -> North (7, 20), R -> South (7, 22)
  put(7, 20, 'belt', 0);
  put(8, 20, 'belt', 0);
  put(9, 20, 'belt', 0);
  put(7, 22, 'belt', 0);
  put(8, 22, 'belt', 0);
  put(9, 22, 'belt', 3);
  put(9, 21, 'belt', 3);

  // Node 2: copyBR(11, 20) (uses 10..12, y = 20..21) -> G -> check seg2
  copyBR(11, 20);
  put(11, 22, 'readerGY', 2); // S<: G -> South (11, 23) G<
  put(11, 23, 'writeG', 2);
  put(10, 23, 'belt', 2);
  put(9, 23, 'belt', 1);
  put(9, 24, 'readerGY', 1, true); // sv: Y (seg2 empty -> Accept!) -> East (10..11, 24) > -> (12, 24..28) v -> row 29 < -> O!
  put(10, 24, 'belt', 0);
  put(11, 24, 'belt', 0);
  for (let y = 24; y <= 28; y++) put(12, y, 'belt', 1);

  // seg2 non-empty (only B or R reaches (9, 25)!):
  put(9, 25, 'reader', 1); // B -> East (10, 25) v, R -> West (8, 25) v -> both merge into copyBR(9, 26)!
  put(10, 25, 'belt', 1);
  put(8, 25, 'belt', 1);
  copyBR(9, 26); // uses 8..10, y = 26..27
  put(9, 28, 'readerGY', 1); // Sv: Y -> West (8, 28) Y< -> (7, 28) < -> (6, 28..22) ^ -> (6, 21) >
  put(8, 28, 'writeY', 2);
  put(7, 28, 'belt', 2);
  for (let y = 22; y <= 28; y++) put(6, y, 'belt', 3);

  return finish();
}

function buildMetatron(level) {
  // 27 x 30, cx = 13, exit = (13, 29). Output A + B (binary numeric value).
  // Invariant at (13, 7): [A] Y [B] GY [Sum] Y (carry = 0) or [A] Y [B] GG [Sum] Y (carry = 1).
  const builder = makeBuilder(level);
  const { put, copyBR, finish } = builder;

  // West Return bus up x = 0 (y = 29..8) -> (0..12, 7) > into (13, 7) v
  for (let y = 8; y <= 29; y++) put(0, y, 'belt', 3);
  for (let x = 0; x <= 12; x++) put(x, 7, 'belt', 0);

  // Stage 0 (y = 1..6): A G B -> A Y B G Y Y
  put(13, 1, 'writeY', 1);
  copyBR(13, 2); // uses 12..14, y = 2..3
  put(13, 4, 'readerGY', 1); // Sv: G -> East (14, 4) Y> -> copyBR(16, 4)
  put(14, 4, 'writeY', 0);
  copyBR(16, 4); // uses 15..17, y = 4..5
  put(16, 6, 'readerGY', 1); // Sv: Y -> West (15, 6) G< -> (14, 6) Y< -> (13, 6) Yv
  put(15, 6, 'writeG', 2);
  put(14, 6, 'writeY', 2);
  put(13, 6, 'writeY', 1);

  // Stage 1 (y = 7..16): Peel LSB of A
  put(13, 7, 'belt', 1);
  put(13, 8, 'belt', 1);
  put(13, 9, 'readerGY', 1, true); // sv: Y (A_was_zero!) -> East (14..22, 9) > -> (23, 9) v; B/R -> South (13, 10) Qv
  for (let x = 14; x <= 22; x++) put(x, 9, 'belt', 0);
  put(13, 10, 'reader', 1); // Qv: R -> West (12, 10..9) ^ -> (12, 8) > -> (13, 8) v; B -> East (14, 10) v
  put(12, 10, 'belt', 3);
  put(12, 9, 'belt', 3);
  put(12, 8, 'belt', 0);

  put(14, 10, 'belt', 1);
  for (let x = 8; x <= 14; x++) put(x, 11, 'belt', 2);
  put(7, 11, 'belt', 1);
  put(7, 12, 'belt', 1);
  // HoldB_A at (7, 13) qv:
  put(7, 13, 'reader', 1, true);
  put(6, 13, 'writeB', 3);
  put(6, 12, 'belt', 0);
  put(8, 13, 'writeB', 0);
  put(9, 13, 'belt', 1);
  put(9, 14, 'belt', 1);
  put(7, 14, 'readerGY', 2, true); // s<: Y -> South (7, 15) Y< -> (6, 15) < -> (5, 15) v -> a = 1 at (5, 16)!
  put(7, 15, 'writeY', 2);
  put(6, 15, 'belt', 2);
  put(5, 15, 'belt', 1);

  // HoldR_A at (9, 15) Qv:
  put(9, 15, 'reader', 1);
  put(8, 15, 'writeR', 3);
  put(8, 14, 'belt', 0);
  put(10, 15, 'writeR', 0);
  for (let y = 13; y <= 15; y++) put(11, y, 'belt', 3);
  for (let x = 8; x <= 11; x++) put(x, 12, 'belt', 2);
  put(9, 16, 'readerGY', 1, true); // sv: Y -> East (10, 16) Y> -> (11..13, 16) > -> (14, 16) v -> a = 0 at (14, 16)!
  put(10, 16, 'writeY', 0);
  for (let x = 11; x <= 13; x++) put(x, 16, 'belt', 0);

  // CheckB_when_A_zero & Output Drain (x = 22..26, y = 9..29):
  put(23, 9, 'belt', 1);
  put(23, 10, 'belt', 1);
  put(23, 11, 'reader', 1, true); // qv: R -> East (24, 11) ^ -> (24, 10) <; B -> West (22, 11) Y< .. (17, 11..17) v; G -> South (23, 12) Sv
  put(24, 11, 'belt', 3);
  put(24, 10, 'belt', 2);
  put(22, 11, 'writeY', 2);
  for (let x = 18; x <= 21; x++) put(x, 11, 'belt', 2);
  for (let y = 11; y <= 17; y++) put(17, y, 'belt', 1); // merges straight into a = 0's HoldB_B at (17, 18) v!

  put(23, 12, 'readerGY', 1); // Sv: 1st G -> East (24, 12) > -> (25, 12) v
  put(24, 12, 'belt', 0);
  put(25, 12, 'belt', 1);
  put(25, 13, 'readerGY', 1); // Sv: G (carry=1) -> East (26, 13) Bv; Y (carry=0) -> West (24, 13) v
  put(26, 13, 'writeB', 1);
  put(26, 14, 'belt', 2);
  put(24, 13, 'belt', 1);
  put(24, 14, 'belt', 0);
  put(25, 14, 'belt', 1);
  copyBR(25, 15); // uses 24..26, y = 15..16
  put(25, 17, 'readerGY', 2, true); // s<: consumes single Y of [Sum]!
  for (let y = 18; y <= 28; y++) put(25, y, 'belt', 1);
  for (let x = 14; x <= 25; x++) put(x, 29, 'belt', 2); // straight into (13, 29) O!

  // Stamp handler helper at (hx, 24..26) for baseTotal = a + b (c=0 -> baseTotal, c=1 -> baseTotal + 1)
  function stampCarrySum(hx, baseTotal) {
    put(hx, 24, 'readerGY', 1); // Sv: Y (c=0) -> West (hx-1, 24); G (c=1) -> East (hx+1, 24)
    for (const [col, total] of [[hx - 1, baseTotal], [hx + 1, baseTotal + 1]]) {
      put(col, 24, 'writeG', 1);
      put(col, 25, total >= 2 ? 'writeG' : 'writeY', 1);
      put(col, 26, total % 2 === 1 ? 'writeB' : 'writeR', 1);
    }
  }

  // Peel_B block helper occupying x0 .. x0 + 8 (9 cols), rows 16..26
  function peelB(x0, aBit) {
    put(x0 + 1, 16, 'belt', 1);
    put(x0 + 1, 17, 'belt', 1);
    put(x0 + 1, 18, 'reader', 1); // Qv: R -> West (x0, 18) ^ -> (x0, 17) >; G -> South (x0+1, 19) S<; B -> East
    put(x0, 18, 'belt', 3);
    put(x0, 17, 'belt', 0);
    put(x0 + 1, 19, 'readerGY', 2); // S<: consumes 1st G (b = 0)!
    for (let y = 20; y <= 23; y++) put(x0 + 1, y, 'belt', 1);
    stampCarrySum(x0 + 1, aBit + 0); // uses x0 .. x0+2, y = 24..26

    put(x0 + 2, 18, 'belt', 0);
    put(x0 + 3, 18, 'belt', 0);
    put(x0 + 4, 18, 'belt', 1);
    put(x0 + 4, 19, 'belt', 1);
    // HoldB_B at (x0 + 4, 20) qv:
    put(x0 + 4, 20, 'reader', 1, true);
    put(x0 + 3, 20, 'writeB', 3);
    put(x0 + 3, 19, 'belt', 0);
    put(x0 + 5, 20, 'writeB', 0);
    put(x0 + 6, 20, 'belt', 1);
    put(x0 + 6, 21, 'belt', 1);
    put(x0 + 4, 21, 'readerGY', 2); // S<: consumes 1st G (b = 1)!
    put(x0 + 4, 22, 'belt', 1);
    put(x0 + 4, 23, 'belt', 1);
    stampCarrySum(x0 + 4, aBit + 1); // uses x0+3 .. x0+5, y = 24..26

    // HoldR_B at (x0 + 6, 22) Qv:
    put(x0 + 6, 22, 'reader', 1);
    put(x0 + 5, 22, 'writeR', 3);
    put(x0 + 5, 21, 'belt', 0);
    put(x0 + 7, 22, 'writeR', 0);
    for (let y = 20; y <= 22; y++) put(x0 + 8, y, 'belt', 3);
    for (let x = x0 + 5; x <= x0 + 8; x++) put(x, 19, 'belt', 2);
    put(x0 + 6, 23, 'readerGY', 1); // Sv: consumes 1st G (b = 0) -> East (x0 + 7, 23) v!
    put(x0 + 7, 23, 'belt', 1);
    stampCarrySum(x0 + 7, aBit + 0); // uses x0+6 .. x0+8, y = 24..26
  }

  peelB(4, 1);  // uses x = 4..12
  peelB(13, 0); // uses x = 13..21

  // Stage 3: Bottom CopySum bus on row 27 -> copyBR(2, 27) -> (2, 29) Sv -> West Return bus x = 0!
  for (let x = 4; x <= 21; x++) put(x, 27, 'belt', 2);
  copyBR(2, 27); // uses 1..3, y = 27..28
  put(2, 29, 'readerGY', 1); // Sv: Y -> West (1, 29) Y< -> (0, 29) ^
  put(1, 29, 'writeY', 2);

  return finish();
}

const builders = {
  police: buildPolice,
  judiciary: buildJudiciary,
  academics: buildAcademics,
  engineers: buildEngineers,
  robomecha: buildRobomecha,
  ophanim: buildOphanim,
  metatron: buildMetatron,
};

test('campaign catalog defines all 31 levels in sequence', () => {
  assert.equal(campaign.length, 31);
  campaign.forEach((level, index) => {
    assert.equal(level.number, index + 1);
    assert.ok(level.samples.length >= 4, level.id + ' samples');
    assert.ok(level.cases.length >= 16, level.id + ' cases');
  });
});

for (const level of campaign) {
  test(`campaign ${level.number}: ${level.title}`, () => {
    const buildFn = builders[level.id];
    const board = buildFn ? buildFn(level) : parseGrid(level, solutions[level.id]);
    const result = verify(level, board);
    assert.equal(
      result.passed,
      true,
      `${level.number}. ${level.title}: failed on ${JSON.stringify(result.results.find(r => !r.passed))}`
    );
    assert.equal(verify(level, emptyBoard(level)).passed, false, `${level.title} empty board must fail`);
  });
}
