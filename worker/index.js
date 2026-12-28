// Copyright (C) 2026 Florian Loitsch.

import { campaign } from '../campaign.js';
import { challengeFor } from '../challenges.js';
import { contracts } from '../contracts.js';
import { dailyFor } from '../daily_generator.js';
import { readBoard, verify } from '../engine.js';
import {
  dailyTiers, hydrateDailyPuzzle, legacyDailyFor, serializeDailyPuzzle, utcDate, validDailyDate, workshop,
} from '../levels.js';

const MAX_BODY_BYTES = 32_768;
const MAX_ELAPSED_MS = 7 * 86_400_000;
const LEADERBOARD_LIMIT = 50;

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Cache-Control': 'no-store',
};

const guestAnimals = [
  'Badger', 'Beaver', 'Bison', 'Crane', 'Finch', 'Fox', 'Gecko', 'Hare',
  'Heron', 'Lynx', 'Mole', 'Otter', 'Owl', 'Panda', 'Robin', 'Wren',
];

const staticPuzzles = new Map(
  [...campaign, ...workshop, ...contracts].map(level => [level.id, level]),
);

function json(body, status = 200) {
  return Response.json(body, { status, headers });
}

export function validPlayerId(playerId) {
  return typeof playerId === 'string' && /^[0-9a-f]{32}$/.test(playerId);
}

export function cleanName(raw) {
  if (raw === undefined || raw === null) return '';
  if (typeof raw !== 'string') return null;
  const trimmed = raw.replace(/\s+/g, ' ').trim();
  if (trimmed.length > 24) return null;
  if (/[\x00-\x1f\x7f]/.test(trimmed)) return null;
  return trimmed;
}

export function resolvePuzzle(puzzleId) {
  if (typeof puzzleId !== 'string' || !puzzleId || puzzleId.length > 80) return null;
  const fixed = staticPuzzles.get(puzzleId);
  if (fixed) return fixed;
  const dailyV3Match = /^daily-v3-(normal|difficult)-(\d{4}-\d{2}-\d{2})$/.exec(puzzleId);
  if (dailyV3Match) {
    return dailyFor(dailyV3Match[2], dailyV3Match[1]);
  }
  if (puzzleId.startsWith('daily-v1-')) {
    return legacyDailyFor(puzzleId.slice('daily-v1-'.length));
  }
  const challengeMatch = /^challenge-v1-(easy|standard|expert)-([0-9a-f]{8})$/.exec(puzzleId);
  if (challengeMatch) {
    return challengeFor(challengeMatch[1], challengeMatch[2]);
  }
  return null;
}

export async function getOrCreateDaily(db, date, tier = 'normal') {
  if (!dailyTiers.includes(tier) || validDailyDate(date) === null) return null;
  const existing = await db.prepare(
    'SELECT spec_json FROM daily_puzzles WHERE date = ? AND tier = ? LIMIT 1',
  ).bind(date, tier).first();
  if (existing?.spec_json) {
    return JSON.parse(existing.spec_json);
  }

  const generated = dailyFor(date, tier);
  if (!generated) return null;
  const spec = serializeDailyPuzzle(generated);
  const specJson = JSON.stringify(spec);
  await db.prepare(
    `INSERT OR IGNORE INTO daily_puzzles (puzzle_id, date, tier, spec_json, created_at)
     VALUES (?, ?, ?, ?, ?)`,
  ).bind(spec.id, date, tier, specJson, Date.now()).run();

  const stored = await db.prepare(
    'SELECT spec_json FROM daily_puzzles WHERE date = ? AND tier = ? LIMIT 1',
  ).bind(date, tier).first();
  return stored?.spec_json ? JSON.parse(stored.spec_json) : spec;
}

export async function resolvePuzzleAsync(db, puzzleId) {
  if (typeof puzzleId !== 'string' || !puzzleId || puzzleId.length > 80) return null;
  const fixed = staticPuzzles.get(puzzleId);
  if (fixed) return fixed;
  if (puzzleId.startsWith('daily-v1-')) {
    return legacyDailyFor(puzzleId.slice('daily-v1-'.length));
  }
  const challengeMatch = /^challenge-v1-(easy|standard|expert)-([0-9a-f]{8})$/.exec(puzzleId);
  if (challengeMatch) {
    return challengeFor(challengeMatch[1], challengeMatch[2]);
  }

  // Always check frozen D1 snapshots first so already-deployed dailies never change!
  const stored = await db.prepare(
    'SELECT spec_json FROM daily_puzzles WHERE puzzle_id = ? LIMIT 1',
  ).bind(puzzleId).first();
  if (stored?.spec_json) {
    return hydrateDailyPuzzle(JSON.parse(stored.spec_json));
  }

  // On-demand freeze if the puzzle ID matches today or a past valid daily.
  const dailyV3Match = /^daily-v3-(normal|difficult)-(\d{4}-\d{2}-\d{2})$/.exec(puzzleId);
  if (dailyV3Match) {
    const spec = await getOrCreateDaily(db, dailyV3Match[2], dailyV3Match[1]);
    return spec && spec.id === puzzleId ? hydrateDailyPuzzle(spec) : null;
  }
  return null;
}

export async function guestName(playerId) {
  const bytes = new TextEncoder().encode('relay-works guest:' + playerId);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const value = new DataView(digest).getUint32(0);
  const animal = guestAnimals[value % guestAnimals.length];
  const suffix = Math.floor(value / guestAnimals.length) % 10000;
  return `Guest ${animal} ${String(suffix).padStart(4, '0')}`;
}

async function readJson(request, maximum = MAX_BODY_BYTES) {
  const reader = request.body?.getReader();
  if (!reader) throw new Error('Missing body');
  let size = 0;
  const chunks = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > maximum) {
      await reader.cancel();
      throw new Error('Request too large');
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}

function orderClause(isDaily) {
  return isDaily
    ? 'parts ASC, COALESCE(elapsed_ms, 999999999) ASC, submitted_at ASC, player_id ASC'
    : 'parts ASC, steps ASC, submitted_at ASC, player_id ASC';
}

function isStrictlyBetter(candidate, existing, isDaily) {
  if (!existing) return true;
  if (candidate.parts !== existing.parts) return candidate.parts < existing.parts;
  if (isDaily) {
    const oldElapsed = existing.elapsed_ms ?? Number.MAX_SAFE_INTEGER;
    return candidate.elapsedMs < oldElapsed;
  }
  return candidate.steps < existing.steps;
}

async function formatRow(row, rank, requesterId) {
  return {
    rank,
    name: row.name || await guestName(row.player_id),
    parts: row.parts,
    steps: row.steps,
    elapsedMs: row.elapsed_ms,
    isSelf: Boolean(requesterId && row.player_id === requesterId),
  };
}

async function fetchLeaderboard(db, level, requesterId) {
  const isDaily = Boolean(level.date);
  const order = orderClause(isDaily);
  const { results } = await db.prepare(
    `SELECT player_id, name, parts, steps, elapsed_ms, submitted_at
     FROM scores WHERE puzzle_id = ?
     ORDER BY ${order}
     LIMIT ?`,
  ).bind(level.id, LEADERBOARD_LIMIT).all();

  const totalRow = await db.prepare(
    'SELECT COUNT(*) AS count FROM scores WHERE puzzle_id = ?',
  ).bind(level.id).first();
  const totalPlayers = Number(totalRow?.count ?? 0);

  const scores = await Promise.all(
    results.map((row, index) => formatRow(row, index + 1, requesterId)),
  );

  let self = scores.find(entry => entry.isSelf) ?? null;
  if (!self && validPlayerId(requesterId)) {
    const own = await db.prepare(
      `SELECT player_id, name, parts, steps, elapsed_ms, submitted_at
       FROM scores WHERE puzzle_id = ? AND player_id = ?`,
    ).bind(level.id, requesterId).first();
    if (own) {
      const aheadRow = isDaily
        ? await db.prepare(
          `SELECT COUNT(*) AS count FROM scores
           WHERE puzzle_id = ? AND (
             parts < ?
             OR (parts = ? AND COALESCE(elapsed_ms, 999999999) < ?)
             OR (parts = ? AND COALESCE(elapsed_ms, 999999999) = ? AND submitted_at < ?)
             OR (parts = ? AND COALESCE(elapsed_ms, 999999999) = ? AND submitted_at = ? AND player_id < ?)
           )`,
        ).bind(
          level.id,
          own.parts,
          own.parts, own.elapsed_ms ?? 999999999,
          own.parts, own.elapsed_ms ?? 999999999, own.submitted_at,
          own.parts, own.elapsed_ms ?? 999999999, own.submitted_at, own.player_id,
        ).first()
        : await db.prepare(
          `SELECT COUNT(*) AS count FROM scores
           WHERE puzzle_id = ? AND (
             parts < ?
             OR (parts = ? AND steps < ?)
             OR (parts = ? AND steps = ? AND submitted_at < ?)
             OR (parts = ? AND steps = ? AND submitted_at = ? AND player_id < ?)
           )`,
        ).bind(
          level.id,
          own.parts,
          own.parts, own.steps,
          own.parts, own.steps, own.submitted_at,
          own.parts, own.steps, own.submitted_at, own.player_id,
        ).first();
      self = await formatRow(own, Number(aheadRow?.count ?? 0) + 1, requesterId);
    }
  }

  return {
    puzzleId: level.id,
    mode: isDaily ? 'daily' : 'puzzle',
    totalPlayers,
    self,
    scores,
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) {
      return env.ASSETS ? env.ASSETS.fetch(request) : json({ error: 'Not found' }, 404);
    }
    if (request.method === 'OPTIONS') return new Response(null, { headers });
    if (!env.DB) return json({ error: 'Leaderboard database is not configured.' }, 503);

    try {
      if (url.pathname === '/api/daily' && request.method === 'GET') {
        const tierParam = url.searchParams.get('tier') || 'normal';
        if (!dailyTiers.includes(tierParam)) return json({ error: 'Unknown daily tier' }, 400);
        const today = utcDate();
        const dateParam = url.searchParams.get('date') || today;
        if (validDailyDate(dateParam) === null) {
          return json({ error: 'Daily puzzle is not available for that date.', today }, 400);
        }
        const puzzle = await getOrCreateDaily(env.DB, dateParam, tierParam);
        if (!puzzle) return json({ error: 'Could not load daily puzzle.', today }, 500);
        return json({ today, puzzle });
      }

      if (url.pathname === '/api/scores' && request.method === 'GET') {
        const level = await resolvePuzzleAsync(env.DB, url.searchParams.get('puzzle'));
        if (!level) return json({ error: 'Unknown puzzle' }, 400);
        const requester = url.searchParams.get('player');
        const playerId = validPlayerId(requester) ? requester : null;
        return json(await fetchLeaderboard(env.DB, level, playerId));
      }

      if (url.pathname === '/api/scores' && request.method === 'POST') {
        const body = await readJson(request);
        const level = await resolvePuzzleAsync(env.DB, body?.puzzleId);
        if (!level) return json({ error: 'Unknown puzzle' }, 400);
        if (!validPlayerId(body?.playerId)) return json({ error: 'Invalid player ID' }, 400);
        const name = cleanName(body?.name);
        if (name === null) return json({ error: 'Nickname must be 24 printable characters or fewer.' }, 400);
        if (!Array.isArray(body?.board)) return json({ error: 'Missing board' }, 400);

        const isDaily = Boolean(level.date);
        let elapsedMs = null;
        if (isDaily) {
          if (typeof body.elapsedMs !== 'number' || !Number.isFinite(body.elapsedMs) || body.elapsedMs < 0) {
            return json({ error: 'Invalid elapsed time' }, 400);
          }
          elapsedMs = Math.min(MAX_ELAPSED_MS, Math.round(body.elapsedMs));
        }

        const sanitized = readBoard(level, body.board);
        const result = verify(level, sanitized);
        if (!result.passed) {
          return json({ error: 'Circuit did not pass all test cases.' }, 400);
        }

        const parts = sanitized.reduce((count, tile) => count + (tile ? 1 : 0), 0);
        const steps = result.results.reduce((sum, entry) => sum + entry.actual.steps, 0);
        const now = Date.now();

        const existing = await env.DB.prepare(
          'SELECT parts, steps, elapsed_ms, name FROM scores WHERE puzzle_id = ? AND player_id = ?',
        ).bind(level.id, body.playerId).first();

        const improved = isStrictlyBetter({ parts, steps, elapsedMs }, existing, isDaily);
        if (!existing) {
          await env.DB.prepare(
            `INSERT INTO scores (puzzle_id, player_id, name, parts, steps, elapsed_ms, submitted_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
          ).bind(level.id, body.playerId, name, parts, steps, elapsedMs, now).run();
        } else if (improved) {
          await env.DB.prepare(
            `UPDATE scores
             SET name = ?, parts = ?, steps = ?, elapsed_ms = ?, submitted_at = ?
             WHERE puzzle_id = ? AND player_id = ?`,
          ).bind(name || existing.name, parts, steps, elapsedMs, now, level.id, body.playerId).run();
        } else if (name && name !== existing.name) {
          await env.DB.prepare(
            'UPDATE scores SET name = ? WHERE puzzle_id = ? AND player_id = ?',
          ).bind(name, level.id, body.playerId).run();
        }

        const leaderboard = await fetchLeaderboard(env.DB, level, body.playerId);
        return json({
          ok: true,
          improved,
          parts,
          steps,
          elapsedMs,
          ...leaderboard,
        });
      }

      if (url.pathname === '/api/player' && request.method === 'POST') {
        const body = await readJson(request);
        if (!validPlayerId(body?.playerId)) return json({ error: 'Invalid player ID' }, 400);
        const name = cleanName(body?.name);
        if (name === null) return json({ error: 'Nickname must be 24 printable characters or fewer.' }, 400);
        await env.DB.prepare('UPDATE scores SET name = ? WHERE player_id = ?')
          .bind(name, body.playerId).run();
        return json({
          ok: true,
          name: name || await guestName(body.playerId),
        });
      }

      return json({ error: 'Not found' }, 404);
    } catch (error) {
      if (error instanceof SyntaxError || ['Missing body', 'Request too large'].includes(error.message)) {
        return json({ error: 'Invalid request' }, 400);
      }
      console.error(error);
      return json({ error: 'Service unavailable. Please retry.' }, 503);
    }
  },
};
