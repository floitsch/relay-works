// Copyright (C) 2026 Florian Loitsch.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { campaign } from '../campaign.js';
import { cellIndex, emptyBoard, portAt, verify, wallAt } from '../engine.js';
import { dailyFor } from '../daily_generator.js';
import worker, { cleanName, guestName, resolvePuzzle, validPlayerId } from '../worker/index.js';

export function createTestD1() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(fs.readFileSync(new URL('../migrations/0001_scores.sql', import.meta.url), 'utf8'));
  sqlite.exec(fs.readFileSync(new URL('../migrations/0002_daily_puzzles.sql', import.meta.url), 'utf8'));

  return {
    prepare(sql) {
      const stmt = sqlite.prepare(sql);
      let args = [];
      return {
        bind(...values) {
          args = values;
          return this;
        },
        async all() {
          return { results: stmt.all(...args) };
        },
        async first() {
          return stmt.get(...args) ?? null;
        },
        async run() {
          const info = stmt.run(...args);
          return { meta: { changes: info.changes } };
        },
      };
    },
  };
}

async function api(db, path, options = {}) {
  const init = { method: options.method ?? 'GET', headers: {} };
  if (options.body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(options.body);
  }
  const response = await worker.fetch(new Request('https://relay-works.floitsch.workers.dev' + path, init), { DB: db });
  return { status: response.status, body: await response.json() };
}

function solveRobotoast(extraLoop = false) {
  const level = campaign[0];
  const board = emptyBoard(level);
  if (!extraLoop) {
    board[cellIndex(level, 2, 1)] = { kind: 'belt', direction: 1 };
    board[cellIndex(level, 2, 2)] = { kind: 'belt', direction: 1 };
    board[cellIndex(level, 2, 3)] = { kind: 'belt', direction: 1 };
  } else {
    // Valid 5-part detour with more parts & more steps.
    board[cellIndex(level, 2, 1)] = { kind: 'belt', direction: 0 };
    board[cellIndex(level, 3, 1)] = { kind: 'belt', direction: 1 };
    board[cellIndex(level, 3, 2)] = { kind: 'belt', direction: 1 };
    board[cellIndex(level, 3, 3)] = { kind: 'belt', direction: 2 };
    board[cellIndex(level, 2, 3)] = { kind: 'belt', direction: 1 };
  }
  return board;
}

function solveDaily(date, tier = 'normal', extraDetour = false) {
  const level = dailyFor(date, tier, { includeWitness: true });
  const board = level.witness.slice();
  if (extraDetour) {
    // Place one harmless extra belt that keeps the circuit passing while adding +1 part.
    for (let y = 0; y < level.height; y++) {
      let placed = false;
      for (let x = 0; x < level.width; x++) {
        const idx = cellIndex(level, x, y);
        if (board[idx] || portAt(level, x, y) || wallAt(level, x, y)) continue;
        board[idx] = { kind: 'belt', direction: 0 };
        if (verify(level, board).passed) {
          placed = true;
          break;
        }
        board[idx] = null;
      }
      if (placed) break;
    }
  }
  return { level, board };
}

test('worker helpers validate puzzle IDs, player IDs, nicknames, and guest names', async () => {
  assert.equal(resolvePuzzle('robotoast')?.id, 'robotoast');
  assert.equal(resolvePuzzle('daily-v1-2026-06-15')?.date, '2026-06-15');
  assert.equal(resolvePuzzle('daily-v3-normal-2026-06-15')?.tier, 'normal');
  assert.equal(resolvePuzzle('daily-v3-difficult-2026-06-15')?.tier, 'difficult');
  assert.equal(resolvePuzzle('daily-v3-normal-2099-01-01'), null, 'Future normal daily rejected');
  assert.equal(resolvePuzzle('daily-v3-difficult-2099-01-01'), null, 'Future difficult daily rejected');
  assert.equal(resolvePuzzle('challenge-v1-standard-00000000')?.difficulty, 'standard');
  assert.equal(resolvePuzzle('nonexistent-puzzle'), null);
  assert.equal(validPlayerId('a'.repeat(32)), true);
  assert.equal(validPlayerId('short'), false);
  assert.equal(cleanName('  Ada   Lovelace  '), 'Ada Lovelace');
  assert.equal(cleanName('x'.repeat(25)), null);
  assert.match(await guestName('a'.repeat(32)), /^Guest [A-Z][a-z]+ \d{4}$/);
});

test('campaign leaderboard verifies circuits server-side and ranks by fewest parts then steps', async () => {
  const db = createTestD1();
  const alice = 'a'.repeat(32);
  const bob = 'b'.repeat(32);

  // Reject failing circuit!
  const invalid = await api(db, '/api/scores', {
    method: 'POST',
    body: { puzzleId: 'robotoast', playerId: alice, name: 'Alice', board: emptyBoard(campaign[0]) },
  });
  assert.equal(invalid.status, 400);
  assert.match(invalid.body.error, /did not pass/);

  // Alice submits 5-part solution; Bob submits 3-part solution (anonymous -> Guest name).
  const aliceFirst = await api(db, '/api/scores', {
    method: 'POST',
    body: { puzzleId: 'robotoast', playerId: alice, name: 'Alice', board: solveRobotoast(true) },
  });
  assert.equal(aliceFirst.status, 200);
  assert.equal(aliceFirst.body.improved, true);
  assert.equal(aliceFirst.body.parts, 5);

  const bobFirst = await api(db, '/api/scores', {
    method: 'POST',
    body: { puzzleId: 'robotoast', playerId: bob, name: '', board: solveRobotoast(false) },
  });
  assert.equal(bobFirst.status, 200);
  assert.equal(bobFirst.body.parts, 3);
  assert.equal(bobFirst.body.self.rank, 1, '3 parts ranks ahead of 5 parts');
  assert.match(bobFirst.body.self.name, /^Guest /);

  // Alice improves from 5 parts to 3 parts -> updates her row!
  const aliceImproved = await api(db, '/api/scores', {
    method: 'POST',
    body: { puzzleId: 'robotoast', playerId: alice, name: 'Alice', board: solveRobotoast(false) },
  });
  assert.equal(aliceImproved.status, 200);
  assert.equal(aliceImproved.body.improved, true);
  assert.equal(aliceImproved.body.totalPlayers, 2);

  // Submitting a worse 5-part solution does NOT overwrite Alice's 3-part best!
  const aliceWorse = await api(db, '/api/scores', {
    method: 'POST',
    body: { puzzleId: 'robotoast', playerId: alice, name: 'Alice', board: solveRobotoast(true) },
  });
  assert.equal(aliceWorse.status, 200);
  assert.equal(aliceWorse.body.improved, false);
  assert.equal(aliceWorse.body.self.parts, 3);

  // Renaming Bob via /api/player updates his name on the leaderboard.
  const renamed = await api(db, '/api/player', {
    method: 'POST',
    body: { playerId: bob, name: 'Bob' },
  });
  assert.equal(renamed.status, 200);
  const fetched = await api(db, '/api/scores?puzzle=robotoast&player=' + bob);
  assert.equal(fetched.status, 200);
  assert.equal(fetched.body.self.name, 'Bob');
  assert.equal(fetched.body.scores.some(entry => entry.player_id !== undefined), false, 'Never leaks player_id');
});

test('daily leaderboard ranks strictly by fewest parts first, then spent time second', async () => {
  const db = createTestD1();
  const date = '2026-06-15';
  const fastMoreParts = '1'.repeat(32);
  const slowFewerParts = '2'.repeat(32);
  const fastFewerParts = '3'.repeat(32);

  const fewer = solveDaily(date, 'normal', false);
  const more = solveDaily(date, 'normal', true);

  // Player 1: +1 part, very fast (10s)
  await api(db, '/api/scores', {
    method: 'POST',
    body: { puzzleId: more.level.id, playerId: fastMoreParts, name: 'Speedy', board: more.board, elapsedMs: 10_000 },
  });
  // Player 2: fewer parts, slower (180s) -> MUST beat Player 1!
  await api(db, '/api/scores', {
    method: 'POST',
    body: { puzzleId: fewer.level.id, playerId: slowFewerParts, name: 'Minimalist', board: fewer.board, elapsedMs: 180_000 },
  });
  // Player 3: same fewest parts, faster (60s) -> MUST beat Player 2!
  await api(db, '/api/scores', {
    method: 'POST',
    body: { puzzleId: fewer.level.id, playerId: fastFewerParts, name: 'Champion', board: fewer.board, elapsedMs: 60_000 },
  });

  const board = await api(db, '/api/scores?puzzle=' + fewer.level.id + '&player=' + fastMoreParts);
  assert.equal(board.status, 200);
  assert.equal(board.body.mode, 'daily');
  assert.deepEqual(
    board.body.scores.map(entry => entry.name),
    ['Champion', 'Minimalist', 'Speedy'],
    'Ranked by parts ASC, then elapsedMs ASC',
  );
  assert.equal(board.body.self.rank, 3);

  // Player 1 optimizes to fewer parts even at a longer elapsed time (240s) -> counts as improvement!
  const improved = await api(db, '/api/scores', {
    method: 'POST',
    body: { puzzleId: fewer.level.id, playerId: fastMoreParts, name: 'Speedy', board: fewer.board, elapsedMs: 240_000 },
  });
  assert.equal(improved.body.improved, true);
  assert.equal(improved.body.scores[2].name, 'Speedy');
  assert.equal(improved.body.scores[2].elapsedMs, 240_000);

  // Difficult daily tier has its own independent leaderboard on the same date!
  const difficult = solveDaily(date, 'difficult', false);
  const diffRes = await api(db, '/api/scores', {
    method: 'POST',
    body: { puzzleId: difficult.level.id, playerId: fastFewerParts, name: 'Champion', board: difficult.board, elapsedMs: 95_000 },
  });
  assert.equal(diffRes.status, 200);
  assert.equal(diffRes.body.totalPlayers, 1);
  assert.equal(diffRes.body.puzzleId, `daily-v3-difficult-${date}`);
});

test('/api/daily freezes daily puzzles in D1 and refuses future dates', async () => {
  const db = createTestD1();
  const date = '2026-06-15';

  // Future dates are rejected with 400 and authoritative server today.
  const future = await api(db, '/api/daily?date=2099-01-01&tier=normal');
  assert.equal(future.status, 400);
  assert.match(future.body.today, /^\d{4}-\d{2}-\d{2}$/);

  // First fetch generates and freezes the daily snapshot in D1.
  const first = await api(db, `/api/daily?date=${date}&tier=normal`);
  assert.equal(first.status, 200);
  assert.equal(first.body.puzzle.id, `daily-v3-normal-${date}`);
  assert.equal(typeof first.body.puzzle.expected, 'object');

  // Even if we alter the stored D1 snapshot (simulating a future generator change),
  // both /api/daily and /api/scores MUST serve & verify the frozen D1 record rather than regenerating!
  const customSpec = {
    id: `daily-v3-normal-${date}`,
    date,
    tier: 'normal',
    title: 'Frozen custom puzzle',
    description: 'Accept everything.',
    hint: 'Go straight across.',
    width: 5,
    height: 3,
    start: { x: 0, y: 1, direction: 0 },
    exit: { x: 4, y: 1 },
    walls: [],
    tools: ['belt'],
    extended: false,
    binaryOutput: false,
    samples: ['', 'B', 'R'],
    cases: ['', 'B', 'R'],
    expected: { '': true, B: true, R: true },
  };
  await db.prepare('UPDATE daily_puzzles SET spec_json = ? WHERE date = ? AND tier = ?')
    .bind(JSON.stringify(customSpec), date, 'normal').run();

  const second = await api(db, `/api/daily?date=${date}&tier=normal`);
  assert.equal(second.status, 200);
  assert.equal(second.body.puzzle.title, 'Frozen custom puzzle', 'Reads frozen snapshot from D1');

  // Submitting a 3-belt solution for that frozen 5x3 snapshot passes server verification!
  const board = Array(15).fill(null);
  board[6] = { kind: 'belt', direction: 0 };
  board[7] = { kind: 'belt', direction: 0 };
  board[8] = { kind: 'belt', direction: 0 };
  const submit = await api(db, '/api/scores', {
    method: 'POST',
    body: { puzzleId: customSpec.id, playerId: '9'.repeat(32), name: 'TimeTraveler', board, elapsedMs: 12_000 },
  });
  assert.equal(submit.status, 200);
  assert.equal(submit.body.parts, 3);
});
