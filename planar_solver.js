// Copyright (C) 2026 Florian Loitsch.

import { cellIndex, deltas, emptyBoard, portAt, readerDirection, readerSymbols, wallAt } from './engine.js';

function inBounds(level, x, y) {
  return x >= 0 && y >= 0 && x < level.width && y < level.height;
}

function manhattan(ax, ay, bx, by) {
  return Math.abs(ax - bx) + Math.abs(ay - by);
}

function shuffleList(list, rng) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function computeGridDistances(level, wallGrid, seedX, seedY) {
  const total = level.width * level.height;
  const dist = new Int16Array(total).fill(-1);
  if (!inBounds(level, seedX, seedY)) return dist;
  const startIdx = cellIndex(level, seedX, seedY);
  dist[startIdx] = 0;
  const queue = [startIdx];
  for (let head = 0; head < queue.length; head++) {
    const idx = queue[head];
    const x = idx % level.width;
    const y = Math.floor(idx / level.width);
    const nextDist = dist[idx] + 1;
    for (let d = 0; d < 4; d++) {
      const nx = x + deltas[d][0];
      const ny = y + deltas[d][1];
      if (!inBounds(level, nx, ny)) continue;
      const nIdx = ny * level.width + nx;
      if (dist[nIdx] !== -1 || wallGrid[nIdx]) continue;
      dist[nIdx] = nextDist;
      queue.push(nIdx);
    }
  }
  return dist;
}

function nodeTargets(node) {
  if (readerSymbols[node.kind]) {
    return [node.straight ?? null, node.a ?? null, node.b ?? null].filter(Boolean);
  }
  return node.out ? [node.out] : [];
}

function contractWriters(graph) {
  const byId = new Map(graph.nodes.map(node => [node.id, node]));
  const inCount = new Map();
  for (const node of graph.nodes) inCount.set(node.id, 0);
  if (graph.entry && inCount.has(graph.entry)) inCount.set(graph.entry, inCount.get(graph.entry) + 1);
  for (const node of graph.nodes) {
    for (const target of nodeTargets(node)) {
      if (inCount.has(target)) inCount.set(target, inCount.get(target) + 1);
    }
  }

  const isContractible = id => {
    const node = byId.get(id);
    if (!node || readerSymbols[node.kind]) return false;
    return Boolean(node.out) && inCount.get(id) === 1;
  };

  function follow(targetId) {
    const writers = [];
    let cur = targetId;
    const seen = new Set();
    while (cur && isContractible(cur) && !seen.has(cur)) {
      seen.add(cur);
      const node = byId.get(cur);
      writers.push(node.kind);
      cur = node.out;
    }
    return { target: cur ?? null, writers };
  }

  const entryLink = follow(graph.entry);
  const nodes = [];
  for (const node of graph.nodes) {
    if (isContractible(node.id)) continue;
    if (readerSymbols[node.kind]) {
      const s = follow(node.straight);
      const a = follow(node.a);
      const b = follow(node.b);
      nodes.push({
        id: node.id,
        kind: node.kind,
        straight: s.target,
        straightWriters: s.writers,
        a: a.target,
        aWriters: a.writers,
        b: b.target,
        bWriters: b.writers,
      });
    } else {
      const o = follow(node.out);
      nodes.push({
        id: node.id,
        kind: node.kind,
        out: o.target,
        outWriters: o.writers,
      });
    }
  }
  return { entry: entryLink.target, entryWriters: entryLink.writers, nodes };
}

function nodeExits(node, direction, mirrored) {
  if (readerSymbols[node.kind]) {
    const symbols = readerSymbols[node.kind];
    return [
      { dir: direction, target: node.straight ?? null, writers: node.straightWriters ?? [] },
      { dir: readerDirection(direction, symbols[0], mirrored, symbols), target: node.a ?? null, writers: node.aWriters ?? [] },
      { dir: readerDirection(direction, symbols[1], mirrored, symbols), target: node.b ?? null, writers: node.bWriters ?? [] },
    ];
  }
  return [{ dir: direction, target: node.out ?? null, writers: node.outWriters ?? [] }];
}

function graphMetrics(graph) {
  const byId = new Map(graph.nodes.map(node => [node.id, node]));
  const distFromStart = new Map();
  if (graph.entry && byId.has(graph.entry)) {
    distFromStart.set(graph.entry, 0);
    const queue = [graph.entry];
    for (let head = 0; head < queue.length; head++) {
      const id = queue[head];
      const nextDist = distFromStart.get(id) + 1;
      for (const target of nodeTargets(byId.get(id))) {
        if (target === 'exit' || !byId.has(target) || distFromStart.has(target)) continue;
        distFromStart.set(target, nextDist);
        queue.push(target);
      }
    }
  }

  const rev = new Map();
  for (const node of graph.nodes) {
    for (const target of nodeTargets(node)) {
      const list = rev.get(target) ?? [];
      list.push(node.id);
      rev.set(target, list);
    }
  }
  const distToExit = new Map([['exit', 0]]);
  const queue = ['exit'];
  for (let head = 0; head < queue.length; head++) {
    const target = queue[head];
    const nextDist = distToExit.get(target) + 1;
    for (const prev of rev.get(target) ?? []) {
      if (distToExit.has(prev)) continue;
      distToExit.set(prev, nextDist);
      queue.push(prev);
    }
  }

  const degree = new Map();
  const inDegree = new Map();
  for (const node of graph.nodes) {
    degree.set(node.id, 0);
    inDegree.set(node.id, 0);
  }
  if (graph.entry && inDegree.has(graph.entry)) {
    inDegree.set(graph.entry, inDegree.get(graph.entry) + 1);
  }
  for (const node of graph.nodes) {
    for (const target of nodeTargets(node)) {
      degree.set(node.id, (degree.get(node.id) ?? 0) + 1);
      if (degree.has(target)) degree.set(target, degree.get(target) + 1);
      if (inDegree.has(target)) inDegree.set(target, inDegree.get(target) + 1);
    }
  }

  const ordered = [...graph.nodes].sort((a, b) => {
    const da = distFromStart.get(a.id) ?? 99;
    const db = distFromStart.get(b.id) ?? 99;
    if (da !== db) return da - db;
    return (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0);
  });

  return { byId, distFromStart, distToExit, degree, inDegree, ordered };
}

function routeEdge(level, blockedGrid, board, ownerTarget, rejectGuard, portReservedFor, startX, startY, targetId, targetX, targetY, writers = []) {
  const width = level.width;
  const height = level.height;
  const total = width * height;
  const minLen = writers.length;
  if (startX < 0 || startY < 0 || startX >= width || startY >= height) return null;
  if (minLen === 0 && startX === targetX && startY === targetY) return [];
  const startIdx = startY * width + startX;
  if (minLen === 0 && ownerTarget[startIdx] === targetId) return [];
  if (board[startIdx] || blockedGrid[startIdx] || rejectGuard[startIdx]) return null;
  if (portReservedFor[startIdx] && portReservedFor[startIdx] !== targetId) return null;

  const parent = new Int32Array(total).fill(-1);
  const depth = new Int16Array(total).fill(-1);
  depth[startIdx] = 0;
  const queue = [startIdx];
  let hitIdx = -1;
  let hitDir = -1;
  let head = 0;

  while (head < queue.length && hitIdx === -1) {
    const idx = queue[head++];
    const x = idx % width;
    const y = (idx - x) / width;
    const canFinish = depth[idx] + 1 >= minLen;
    for (let dir = 0; dir < 4; dir++) {
      const nx = x + deltas[dir][0];
      const ny = y + deltas[dir][1];
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      if (canFinish && nx === targetX && ny === targetY) {
        hitIdx = idx;
        hitDir = dir;
        break;
      }
      const nIdx = ny * width + nx;
      if (canFinish && ownerTarget[nIdx] === targetId) {
        hitIdx = idx;
        hitDir = dir;
        break;
      }
      if (depth[nIdx] !== -1 || board[nIdx] || blockedGrid[nIdx] || rejectGuard[nIdx]) continue;
      if (portReservedFor[nIdx] && portReservedFor[nIdx] !== targetId) continue;
      depth[nIdx] = depth[idx] + 1;
      parent[nIdx] = idx;
      queue.push(nIdx);
    }
  }

  if (hitIdx === -1) return null;

  const cells = [];
  for (let cur = hitIdx; cur !== -1; cur = parent[cur]) cells.push(cur);
  cells.reverse();

  const placements = [];
  for (let i = 0; i < cells.length; i++) {
    const idx = cells[i];
    let dir;
    if (i < cells.length - 1) {
      const next = cells[i + 1];
      const dx = (next % width) - (idx % width);
      const dy = Math.floor(next / width) - Math.floor(idx / width);
      dir = dx === 1 ? 0 : dy === 1 ? 1 : dx === -1 ? 2 : 3;
    } else {
      dir = hitDir;
    }
    const kind = i < minLen ? writers[i] : 'belt';
    placements.push({ idx, isWriter: i < minLen, tile: { kind, direction: dir } });
  }
  return placements;
}

function trySingleLayout(level, wallGrid, blockedGrid, graph, metrics, freeCells, freeNeighbors, startDist, exitDist, rng, attempt) {
  const width = level.width;
  const height = level.height;
  const total = width * height;
  const startStepX = level.start.x + deltas[level.start.direction][0];
  const startStepY = level.start.y + deltas[level.start.direction][1];
  if (startStepX < 0 || startStepY < 0 || startStepX >= width || startStepY >= height) return null;
  const startStepIdx = startStepY * width + startStepX;
  if (wallGrid[startStepIdx]) return null;
  const startIdx = level.start.y * width + level.start.x;
  const exitIdx = level.exit.y * width + level.exit.x;

  const board = emptyBoard(level);
  const rejectGuard = new Uint8Array(total);
  const portReservedFor = Array(total).fill(null);
  const placed = new Map();
  const occupied = new Uint8Array(total);

  if (graph.entry && (graph.entryWriters?.length ?? 0) === 0) {
    portReservedFor[startStepIdx] = graph.entry;
  }

  const order = attempt % 4 === 3
    ? shuffleList(metrics.ordered, rng)
    : metrics.ordered;

  const exitDirs = [0, 0, 0];
  const exitTargets = [null, null, null];

  for (const node of order) {
    const dStart = metrics.distFromStart.get(node.id) ?? 1;
    const dExit = metrics.distToExit.get(node.id) ?? 1;
    const progress = dStart / Math.max(1, dStart + dExit);
    const spread = attempt === 0 ? 0 : Math.min(4.5, 1.2 + attempt * 0.35);
    const idealX = startStepX + (level.exit.x - startStepX) * progress + (rng() - 0.5) * spread * 2;
    const idealY = startStepY + (level.exit.y - startStepY) * progress + (rng() - 0.5) * spread * 2;
    const isReader = Boolean(readerSymbols[node.kind]);
    const activeCount = nodeTargets(node).length;
    const needMergePort = isReader && (metrics.inDegree.get(node.id) ?? 0) >= 2;
    const targets = new Set(nodeTargets(node));
    const isEntry = graph.entry === node.id;

    let bestChoice = null;
    let bestScore = Infinity;

    for (let ci = 0; ci < freeCells.length; ci++) {
      const idx = freeCells[ci];
      if (occupied[idx] || rejectGuard[idx]) continue;
      if (portReservedFor[idx] && portReservedFor[idx] !== node.id) continue;
      if (startDist[idx] < 0) continue;

      const degFree = freeNeighbors[idx];
      if (degFree < (needMergePort ? 4 : Math.min(2, activeCount))) continue;

      const x = idx % width;
      const y = (idx - x) / width;
      // If this 3-exit reader needs a mergeable incoming belt, its 4th (back) side must stay unoccupied.
      let posScore = (Math.abs(x - idealX) + Math.abs(y - idealY)) * 1.1;
      if (isEntry && idx === startStepIdx && !needMergePort && (graph.entryWriters?.length ?? 0) === 0 && attempt % 3 === 0) posScore -= 2.5;
      if (degFree < activeCount + 1) posScore += 3.5;

      let crowded = false;
      for (const [otherId, pos] of placed) {
        const dist = Math.abs(x - pos.x) + Math.abs(y - pos.y);
        const connected = targets.has(otherId) || nodeTargets(metrics.byId.get(otherId)).includes(node.id);
        if (dist === 1) {
          if (needMergePort || pos.needMergePort) {
            crowded = true;
            posScore += 20;
          } else if (!connected) {
            posScore += 9;
            crowded = true;
          } else {
            posScore += 1.5;
          }
        } else if (dist === 2) {
          posScore += connected ? -0.6 : 1.8;
        } else if (connected) {
          posScore += Math.min(6, (dist - 2) * 0.9);
        }
      }
      if (crowded && (needMergePort || attempt < 14)) continue;
      if (posScore > bestScore + 8) continue;

      const mirrorMax = isReader ? 2 : 1;
      const exitCount = isReader ? 3 : 1;
      for (let dir = 0; dir < 4; dir++) {
        for (let m = 0; m < mirrorMax; m++) {
          const mirrored = m === 1;
          if (isReader) {
            exitDirs[0] = dir;
            exitTargets[0] = node.straight ?? null;
            exitDirs[1] = (dir + (mirrored ? 1 : 3)) & 3;
            exitTargets[1] = node.a ?? null;
            exitDirs[2] = (dir + (mirrored ? 3 : 1)) & 3;
            exitTargets[2] = node.b ?? null;
          } else {
            exitDirs[0] = dir;
            exitTargets[0] = node.out ?? null;
          }

          let ok = true;
          let orientScore = posScore;

          for (let ei = 0; ei < exitCount; ei++) {
            const ed = exitDirs[ei];
            const target = exitTargets[ei];
            const nx = x + deltas[ed][0];
            const ny = y + deltas[ed][1];
            const inside = nx >= 0 && ny >= 0 && nx < width && ny < height;
            const nIdx = inside ? ny * width + nx : -1;

            if (target === null) {
              if (inside) {
                if (nIdx === exitIdx || portReservedFor[nIdx] || occupied[nIdx]) {
                  ok = false;
                  break;
                }
                if (wallGrid[nIdx] || nIdx === startIdx) orientScore -= 0.7;
                else orientScore += 0.4;
              } else {
                orientScore -= 0.8;
              }
            } else {
              if (!inside || wallGrid[nIdx] || nIdx === startIdx || rejectGuard[nIdx]) {
                ok = false;
                break;
              }
              if (portReservedFor[nIdx] && portReservedFor[nIdx] !== target) {
                ok = false;
                break;
              }
              if (target === 'exit') {
                if (nIdx !== exitIdx && occupied[nIdx]) {
                  ok = false;
                  break;
                }
                orientScore += (Math.abs(nx - level.exit.x) + Math.abs(ny - level.exit.y)) * 0.65;
              } else {
                if (nIdx === exitIdx) {
                  ok = false;
                  break;
                }
                const placedTarget = placed.get(target);
                if (placedTarget) {
                  if (nIdx !== placedTarget.idx && occupied[nIdx]) {
                    ok = false;
                    break;
                  }
                  orientScore += (Math.abs(nx - placedTarget.x) + Math.abs(ny - placedTarget.y)) * 0.7;
                } else {
                  if (occupied[nIdx]) {
                    ok = false;
                    break;
                  }
                  const targetDepth = metrics.distFromStart.get(target) ?? (dStart + 1);
                  if (targetDepth > dStart) {
                    orientScore += (exitDist[nIdx] >= 0 ? exitDist[nIdx] : 10) * 0.12;
                  }
                }
              }
            }
          }

          if (!ok) continue;
          if (needMergePort) {
            const backDir = (dir + 2) & 3;
            const bx = x + deltas[backDir][0];
            const by = y + deltas[backDir][1];
            const bInside = bx >= 0 && by >= 0 && bx < width && by < height;
            const bIdx = bInside ? by * width + bx : -1;
            if (!bInside || blockedGrid[bIdx] || occupied[bIdx] || rejectGuard[bIdx] ||
                (portReservedFor[bIdx] && portReservedFor[bIdx] !== node.id)) {
              continue;
            }
          }
          orientScore += (rng() - 0.5) * (attempt === 0 ? 0.6 : 4.5 + (attempt % 5) * 1.4);
          if (orientScore < bestScore) {
            bestScore = orientScore;
            bestChoice = { idx, x, y, dir, mirrored, needMergePort };
          }
        }
      }
    }

    if (!bestChoice) return null;

    bestChoice.exits = nodeExits(node, bestChoice.dir, bestChoice.mirrored);
    occupied[bestChoice.idx] = 1;
    const tile = { kind: node.kind, direction: bestChoice.dir };
    if (isReader && bestChoice.mirrored) tile.mirrored = true;
    board[bestChoice.idx] = tile;
    placed.set(node.id, bestChoice);

    for (const ex of bestChoice.exits) {
      const nx = bestChoice.x + deltas[ex.dir][0];
      const ny = bestChoice.y + deltas[ex.dir][1];
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const nIdx = ny * width + nx;
      if (wallGrid[nIdx] || nIdx === startIdx) continue;
      if (ex.target === null) rejectGuard[nIdx] = 1;
      else if (nIdx !== exitIdx && (ex.writers?.length ?? 0) === 0) portReservedFor[nIdx] = ex.target;
    }
    if (needMergePort) {
      const backDir = (bestChoice.dir + 2) & 3;
      const bx = bestChoice.x + deltas[backDir][0];
      const by = bestChoice.y + deltas[backDir][1];
      portReservedFor[by * width + bx] = node.id;
    }
  }

  const edges = [];
  if (graph.entry) {
    const targetPos = graph.entry === 'exit' ? level.exit : placed.get(graph.entry);
    if (!targetPos) return null;
    edges.push({
      startX: startStepX,
      startY: startStepY,
      targetId: graph.entry,
      targetX: targetPos.x,
      targetY: targetPos.y,
      writers: graph.entryWriters ?? [],
      dist: manhattan(startStepX, startStepY, targetPos.x, targetPos.y),
    });
  }

  for (const [, pos] of placed) {
    for (const ex of pos.exits) {
      if (!ex.target) continue;
      const targetPos = ex.target === 'exit' ? level.exit : placed.get(ex.target);
      if (!targetPos) return null;
      const sx = pos.x + deltas[ex.dir][0];
      const sy = pos.y + deltas[ex.dir][1];
      edges.push({
        startX: sx,
        startY: sy,
        targetId: ex.target,
        targetX: targetPos.x,
        targetY: targetPos.y,
        writers: ex.writers ?? [],
        dist: manhattan(sx, sy, targetPos.x, targetPos.y),
      });
    }
  }

  for (let pass = 0; pass < 3; pass++) {
    const routedBoard = board.slice();
    const ownerTarget = Array(total).fill(null);
    const orderedEdges = pass === 0
      ? [...edges].sort((a, b) => a.dist - b.dist)
      : pass === 1
        ? [...edges].sort((a, b) => b.dist - a.dist)
        : shuffleList(edges, rng);

    let allRouted = true;
    for (const edge of orderedEdges) {
      const path = routeEdge(
        level, blockedGrid, routedBoard, ownerTarget, rejectGuard, portReservedFor,
        edge.startX, edge.startY, edge.targetId, edge.targetX, edge.targetY, edge.writers,
      );
      if (!path) {
        allRouted = false;
        break;
      }
      for (const step of path) {
        routedBoard[step.idx] = step.tile;
        if (!step.isWriter) ownerTarget[step.idx] = edge.targetId;
      }
    }
    if (allRouted) return routedBoard;
  }

  return null;
}

/**
 * Automatically places and routes an abstract robot graph onto a planar 2D board
 * (respecting arbitrary inlet/outlet coordinates and obstacle walls).
 */
export function solveLayout(level, graph, rng = Math.random, options = {}) {
  const maxAttempts = options.maxAttempts ?? 40;
  const maxSolutions = options.maxSolutions ?? 2;
  const width = level.width;
  const height = level.height;
  const total = width * height;

  const wallGrid = new Uint8Array(total);
  if (Array.isArray(level.walls)) {
    for (const wall of level.walls) {
      if (inBounds(level, wall.x, wall.y)) wallGrid[wall.y * width + wall.x] = 1;
    }
  }
  const blockedGrid = wallGrid.slice();
  blockedGrid[level.start.y * width + level.start.x] = 1;
  blockedGrid[level.exit.y * width + level.exit.x] = 1;

  const startStepX = level.start.x + deltas[level.start.direction][0];
  const startStepY = level.start.y + deltas[level.start.direction][1];
  const startDist = computeGridDistances(level, wallGrid, startStepX, startStepY);
  const exitDist = computeGridDistances(level, wallGrid, level.exit.x, level.exit.y);

  const freeCells = [];
  const freeNeighbors = new Uint8Array(total);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (blockedGrid[idx]) continue;
      freeCells.push(idx);
      let count = 0;
      for (let d = 0; d < 4; d++) {
        const nx = x + deltas[d][0];
        const ny = y + deltas[d][1];
        if (nx >= 0 && ny >= 0 && nx < width && ny < height) {
          const nIdx = ny * width + nx;
          if (!wallGrid[nIdx] && !(nx === level.start.x && ny === level.start.y)) count++;
        }
      }
      freeNeighbors[idx] = count;
    }
  }

  const contracted = contractWriters(graph);
  const metrics = graphMetrics(contracted);
  let bestBoard = null;
  let bestParts = Infinity;
  let found = 0;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const candidate = trySingleLayout(
      level, wallGrid, blockedGrid, contracted, metrics, freeCells, freeNeighbors, startDist, exitDist, rng, attempt,
    );
    if (!candidate) continue;
    const parts = candidate.filter(Boolean).length;
    if (parts < bestParts) {
      bestParts = parts;
      bestBoard = candidate;
    }
    found++;
    if (found >= maxSolutions) break;
  }

  return bestBoard;
}
