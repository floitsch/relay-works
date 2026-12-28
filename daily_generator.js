// Copyright (C) 2026 Florian Loitsch.

import { dailyTiers, validDailyDate } from './levels.js';
import { solveLayout } from './planar_solver.js';

export { dailyTiers };

const colorNames = { B: 'B (blue)', R: 'R (red)', G: 'G (green)', Y: 'Y (yellow)' };
const shortPairs = ['BB', 'BR', 'RB', 'RR'];
const triplePatterns = ['BBB', 'BBR', 'BRB', 'RBB', 'BRR', 'RBR', 'RRB', 'RRR'];
const writeTileFor = { B: 'writeB', R: 'writeR', G: 'writeG', Y: 'writeY' };

function allTapesLocal(maxLength) {
  const tapes = [''];
  let row = [''];
  for (let length = 1; length <= maxLength; length++) {
    row = row.flatMap(tape => [tape + 'B', tape + 'R']);
    tapes.push(...row);
  }
  return tapes;
}

const quickCheckTapes = allTapesLocal(5);

const baseDailyCases = [
  ...allTapesLocal(6),
  'BBBBBBB', 'RRRRRRR', 'BRBRBRB', 'RBRBRBR',
  'BBBRRRR', 'RRRBBBB', 'BBRRBBRR', 'RRBBRRBB',
  'BRBRBRRBRBRRB', 'RBBRBBRRRRRBRB', 'BBBBBBRBBBBBR', 'RRRRRRBBBBBBR',
  'BBRRBBRBBRRB', 'RRBBRRBRRBBR', 'BRRBRRBRR', 'BBRBBRBBR',
];

export function createSeededRng(seedString) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedString.length; i++) {
    h ^= seedString.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  let state = h >>> 0;
  return function rng() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick(rng, list) {
  return list[Math.floor(rng() * list.length)];
}

function shuffle(rng, list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function otherBR(sym) {
  return sym === 'B' ? 'R' : 'B';
}

// ---------- DFA Construction, Composition & Minimization ----------

export function runDfa(dfa, tape) {
  let state = dfa.start;
  for (const ch of tape) {
    if (state === null || state === undefined) return false;
    state = dfa.states[state][ch];
  }
  return state !== null && state !== undefined && Boolean(dfa.states[state].accept);
}

export function combineDfa(dfa1, dfa2, op = 'and') {
  // Complete both DFAs with a virtual sink state (-1) so product works with partial transitions.
  const n1 = dfa1.states.length;
  const n2 = dfa2.states.length;
  const step1 = (s, ch) => (s < 0 ? -1 : (dfa1.states[s][ch] ?? -1));
  const step2 = (s, ch) => (s < 0 ? -1 : (dfa2.states[s][ch] ?? -1));
  const acc1 = s => s >= 0 && Boolean(dfa1.states[s].accept);
  const acc2 = s => s >= 0 && Boolean(dfa2.states[s].accept);

  const keyOf = (a, b) => `${a},${b}`;
  const indexByKey = new Map();
  const pairsList = [];
  const startPair = [dfa1.start, dfa2.start];
  indexByKey.set(keyOf(startPair[0], startPair[1]), 0);
  pairsList.push(startPair);

  const states = [];
  for (let head = 0; head < pairsList.length; head++) {
    const [a, b] = pairsList[head];
    const accept = op === 'and' ? (acc1(a) && acc2(b)) : (acc1(a) || acc2(b));
    const entry = { B: null, R: null, accept };
    for (const ch of ['B', 'R']) {
      const na = step1(a, ch);
      const nb = step2(b, ch);
      const k = keyOf(na, nb);
      let idx = indexByKey.get(k);
      if (idx === undefined) {
        idx = pairsList.length;
        indexByKey.set(k, idx);
        pairsList.push([na, nb]);
      }
      entry[ch] = idx;
    }
    states.push(entry);
  }
  return { start: 0, states };
}

export function minimizeDfa(dfa) {
  // 1. Reachable states from start.
  const reachable = new Set();
  const queue = [dfa.start];
  reachable.add(dfa.start);
  for (let head = 0; head < queue.length; head++) {
    const s = queue[head];
    for (const ch of ['B', 'R']) {
      const next = dfa.states[s][ch];
      if (next !== null && next !== undefined && !reachable.has(next)) {
        reachable.add(next);
        queue.push(next);
      }
    }
  }

  // 2. Co-reachable (live) states that can reach an accepting state.
  const rev = new Map();
  const live = new Set();
  const liveQueue = [];
  for (const s of reachable) {
    if (dfa.states[s].accept) {
      live.add(s);
      liveQueue.push(s);
    }
    for (const ch of ['B', 'R']) {
      const next = dfa.states[s][ch];
      if (next !== null && next !== undefined && reachable.has(next)) {
        const list = rev.get(next) ?? [];
        list.push(s);
        rev.set(next, list);
      }
    }
  }
  for (let head = 0; head < liveQueue.length; head++) {
    const s = liveQueue[head];
    for (const prev of rev.get(s) ?? []) {
      if (!live.has(prev)) {
        live.add(prev);
        liveQueue.push(prev);
      }
    }
  }

  if (!live.has(dfa.start)) return { start: 0, states: [] };

  // Re-index live states with start at 0, dead transitions mapped to -1.
  const oldList = [dfa.start, ...[...live].filter(s => s !== dfa.start)];
  const oldToNew = new Map(oldList.map((old, i) => [old, i]));
  const compact = oldList.map(old => ({
    B: oldToNew.get(dfa.states[old].B) ?? -1,
    R: oldToNew.get(dfa.states[old].R) ?? -1,
    accept: Boolean(dfa.states[old].accept),
  }));

  // 3. Partition refinement minimization.
  let groupOf = compact.map(s => (s.accept ? 1 : 0));
  while (true) {
    const sigToGroup = new Map();
    const nextGroup = [];
    for (let i = 0; i < compact.length; i++) {
      const s = compact[i];
      const gB = s.B >= 0 ? groupOf[s.B] : -1;
      const gR = s.R >= 0 ? groupOf[s.R] : -1;
      const sig = `${groupOf[i]}|${gB}|${gR}`;
      let g = sigToGroup.get(sig);
      if (g === undefined) {
        g = sigToGroup.size;
        sigToGroup.set(sig, g);
      }
      nextGroup.push(g);
    }
    const prevCount = new Set(groupOf).size;
    if (sigToGroup.size === prevCount) break;
    groupOf = nextGroup;
  }

  // Remap groups so start's group is index 0.
  const startGroup = groupOf[0];
  const groupOrder = [startGroup];
  for (const g of groupOf) {
    if (!groupOrder.includes(g)) groupOrder.push(g);
  }
  const remap = new Map(groupOrder.map((g, i) => [g, i]));
  const repByGroup = new Map();
  for (let i = 0; i < compact.length; i++) {
    const newId = remap.get(groupOf[i]);
    if (!repByGroup.has(newId)) repByGroup.set(newId, compact[i]);
  }

  const states = groupOrder.map((_, newId) => {
    const rep = repByGroup.get(newId);
    return {
      B: rep.B >= 0 ? remap.get(groupOf[rep.B]) : null,
      R: rep.R >= 0 ? remap.get(groupOf[rep.R]) : null,
      accept: rep.accept,
    };
  });

  return { start: 0, states };
}

export function dfaToGraph(dfa) {
  if (!dfa.states.length) return null;
  const nodes = dfa.states.map((state, index) => ({
    id: 's' + index,
    kind: 'reader',
    a: state.B === null ? null : 's' + state.B,
    b: state.R === null ? null : 's' + state.R,
    straight: state.accept ? 'exit' : null,
  }));
  return { entry: 's' + dfa.start, nodes };
}

// ---------- Atomic DFA Builders ----------

function dfaStartsWith(prefix) {
  const states = [];
  for (let i = 0; i < prefix.length; i++) {
    const needed = prefix[i];
    states.push({
      B: needed === 'B' ? i + 1 : null,
      R: needed === 'R' ? i + 1 : null,
      accept: false,
    });
  }
  const done = prefix.length;
  states.push({ B: done, R: done, accept: true });
  return minimizeDfa({ start: 0, states });
}

function kmpOverlap(prefix, nextChar) {
  const str = prefix + nextChar;
  for (let len = Math.min(prefix.length, str.length); len >= 0; len--) {
    if (str.endsWith(prefix.slice(0, len))) return len;
  }
  return 0;
}

function dfaEndsWith(suffix) {
  const states = [];
  for (let len = 0; len <= suffix.length; len++) {
    const matched = suffix.slice(0, len);
    const nextFor = ch => {
      const str = matched + ch;
      for (let k = Math.min(suffix.length, str.length); k >= 0; k--) {
        if (str.endsWith(suffix.slice(0, k))) return k;
      }
      return 0;
    };
    states.push({
      B: nextFor('B'),
      R: nextFor('R'),
      accept: len === suffix.length,
    });
  }
  return minimizeDfa({ start: 0, states });
}

function dfaContains(pattern, forbid = false) {
  const n = pattern.length;
  const states = [];
  for (let len = 0; len < n; len++) {
    const matched = pattern.slice(0, len);
    const nextFor = ch => {
      const str = matched + ch;
      if (str.endsWith(pattern)) return n;
      for (let k = Math.min(n - 1, str.length); k >= 0; k--) {
        if (str.endsWith(pattern.slice(0, k))) return k;
      }
      return 0;
    };
    states.push({
      B: nextFor('B'),
      R: nextFor('R'),
      accept: forbid,
    });
  }
  states.push({ B: n, R: n, accept: !forbid });
  return minimizeDfa({ start: 0, states });
}

function dfaCount(symbol, mode, k) {
  const other = otherBR(symbol);
  if (mode === 'parity') {
    // k = 0 (even) or 1 (odd)
    return minimizeDfa({
      start: 0,
      states: [
        { [symbol]: 1, [other]: 0, accept: k === 0 },
        { [symbol]: 0, [other]: 1, accept: k === 1 },
      ],
    });
  }
  if (mode === 'mod') {
    const states = Array.from({ length: k }, (_, i) => ({
      [symbol]: (i + 1) % k,
      [other]: i,
      accept: i === 0,
    }));
    return minimizeDfa({ start: 0, states });
  }
  if (mode === 'atLeast') {
    const states = Array.from({ length: k + 1 }, (_, i) => ({
      [symbol]: Math.min(k, i + 1),
      [other]: i,
      accept: i === k,
    }));
    return minimizeDfa({ start: 0, states });
  }
  if (mode === 'atMost') {
    const states = Array.from({ length: k + 1 }, (_, i) => ({
      [symbol]: i < k ? i + 1 : null,
      [other]: i,
      accept: true,
    }));
    return minimizeDfa({ start: 0, states });
  }
  // exact
  const states = Array.from({ length: k + 1 }, (_, i) => ({
    [symbol]: i < k ? i + 1 : null,
    [other]: i,
    accept: i === k,
  }));
  return minimizeDfa({ start: 0, states });
}

function dfaLengthMod(mod, remainder = 0) {
  const states = Array.from({ length: mod }, (_, i) => ({
    B: (i + 1) % mod,
    R: (i + 1) % mod,
    accept: i === remainder,
  }));
  return minimizeDfa({ start: 0, states });
}

function dfaAlternating() {
  return minimizeDfa({
    start: 0,
    states: [
      { B: 1, R: 2, accept: true },
      { B: null, R: 2, accept: true },
      { B: 1, R: null, accept: true },
    ],
  });
}

function dfaSameEnd(same) {
  // 0: empty, 1: started B, ends B; 2: started B, ends R; 3: started R, ends R; 4: started R, ends B
  return minimizeDfa({
    start: 0,
    states: [
      { B: 1, R: 3, accept: same },
      { B: 1, R: 2, accept: same },
      { B: 1, R: 2, accept: !same },
      { B: 4, R: 3, accept: same },
      { B: 4, R: 3, accept: !same },
    ],
  });
}

function dfaBinaryMod(divisor, remainder) {
  // State 0 = empty (rejected); states 1..divisor represent residue (s - 1).
  const states = [{ B: 1 + (1 % divisor), R: 1 + 0, accept: false }];
  for (let r = 0; r < divisor; r++) {
    states.push({
      B: 1 + ((r * 2 + 1) % divisor),
      R: 1 + ((r * 2) % divisor),
      accept: r === remainder,
    });
  }
  return minimizeDfa({ start: 0, states });
}

function dfaBinaryAtLeast(threshold) {
  // State 0 = empty; states 1..threshold+1 track clamped value min(threshold, val).
  const states = [{ B: 1 + Math.min(threshold, 1), R: 1 + 0, accept: false }];
  for (let v = 0; v <= threshold; v++) {
    states.push({
      B: 1 + Math.min(threshold, v * 2 + 1),
      R: 1 + Math.min(threshold, v * 2),
      accept: v >= threshold,
    });
  }
  return minimizeDfa({ start: 0, states });
}

const atomicPredicatePool = [
  ...['B', 'R', 'BB', 'BR', 'RB', 'RR'].map(p => ({
    key: 'starts-' + p,
    group: 'start',
    phrase: `start with ${p}`,
    dfa: dfaStartsWith(p),
  })),
  ...['B', 'R', 'BB', 'BR', 'RB', 'RR'].map(p => ({
    key: 'ends-' + p,
    group: 'end',
    phrase: `end with ${p}`,
    dfa: dfaEndsWith(p),
  })),
  ...shortPairs.map(p => ({
    key: 'has-' + p,
    group: 'sub-' + p,
    phrase: `contain ${p}`,
    dfa: dfaContains(p, false),
  })),
  ...shortPairs.map(p => ({
    key: 'no-' + p,
    group: 'sub-' + p,
    phrase: `contain no ${p}`,
    dfa: dfaContains(p, true),
  })),
  { key: 'even-B', group: 'parity-B', phrase: 'have an even number of Bs (including zero)', dfa: dfaCount('B', 'parity', 0) },
  { key: 'odd-B', group: 'parity-B', phrase: 'have an odd number of Bs', dfa: dfaCount('B', 'parity', 1) },
  { key: 'even-R', group: 'parity-R', phrase: 'have an even number of Rs (including zero)', dfa: dfaCount('R', 'parity', 0) },
  { key: 'odd-R', group: 'parity-R', phrase: 'have an odd number of Rs', dfa: dfaCount('R', 'parity', 1) },
  { key: 'even-len', group: 'len', phrase: 'have even length (including empty)', dfa: dfaLengthMod(2, 0) },
  { key: 'odd-len', group: 'len', phrase: 'have odd length', dfa: dfaLengthMod(2, 1) },
  { key: 'atleast-2-B', group: 'count-B', phrase: 'contain at least 2 Bs', dfa: dfaCount('B', 'atLeast', 2) },
  { key: 'atleast-2-R', group: 'count-R', phrase: 'contain at least 2 Rs', dfa: dfaCount('R', 'atLeast', 2) },
  { key: 'atmost-1-B', group: 'count-B', phrase: 'contain at most 1 B', dfa: dfaCount('B', 'atMost', 1) },
  { key: 'atmost-1-R', group: 'count-R', phrase: 'contain at most 1 R', dfa: dfaCount('R', 'atMost', 1) },
  { key: 'mod3-B', group: 'mod-B', phrase: 'have a number of Bs divisible by 3 (including zero)', dfa: dfaCount('B', 'mod', 3) },
  { key: 'mod3-R', group: 'mod-R', phrase: 'have a number of Rs divisible by 3 (including zero)', dfa: dfaCount('R', 'mod', 3) },
];

// ---------- Sample Curation ----------

function pickSamples(solve, candidates, preferred = []) {
  const seen = new Set();
  const accepts = [];
  const rejects = [];
  const all = [...preferred, ...candidates];
  for (const tape of all) {
    if (seen.has(tape)) continue;
    seen.add(tape);
    const expected = solve(tape);
    if (expected === false || expected === null) rejects.push(tape);
    else accepts.push(tape);
  }

  const chosen = [];
  const pushUnique = tape => {
    if (tape !== undefined && !chosen.includes(tape)) chosen.push(tape);
  };
  // Always include empty tape if it's in preferred/candidates so empty behavior is crystal clear.
  pushUnique('');
  for (const tape of accepts.slice(0, 3)) pushUnique(tape);
  for (const tape of rejects.slice(0, 2)) pushUnique(tape);
  for (const tape of accepts) {
    if (chosen.length >= 5) break;
    pushUnique(tape);
  }
  for (const tape of rejects) {
    if (chosen.length >= 5) break;
    pushUnique(tape);
  }
  return chosen.slice(0, 5);
}

// ---------- Normal Puzzle Factories ----------

function makeNormalDfaPattern(rng) {
  const useTriple = rng() < 0.65;
  const pattern = useTriple ? pick(rng, triplePatterns) : pick(rng, shortPairs);
  const forbid = rng() < 0.5;
  const dfa = dfaContains(pattern, forbid);
  const solve = tape => runDfa(dfa, tape);
  return {
    family: 'pattern',
    title: forbid ? 'Pattern filter' : 'Pattern scanner',
    description: forbid
      ? `ACCEPT: Tapes that contain NO "${pattern}" anywhere (B = blue, R = red). Empty tapes are accepted.`
      : `ACCEPT: Tapes that contain "${pattern}" anywhere (B = blue, R = red).`,
    hint: `Track how many characters of "${pattern}" you have matched so far. Each match progress level is one B/R reader.`,
    tools: ['belt', 'reader'],
    solve,
    graph: dfaToGraph(dfa),
    samples: pickSamples(solve, baseDailyCases, [pattern, 'B' + pattern + 'R', pattern.slice(0, -1), 'BRBR', '']),
  };
}

function makeNormalDfaCount(rng) {
  const symbol = rng() < 0.5 ? 'B' : 'R';
  const other = otherBR(symbol);
  const mode = pick(rng, ['atLeast', 'exact', 'atMost', 'mod3', 'parity']);
  let dfa;
  let description;
  let title;
  let hint;
  if (mode === 'atLeast') {
    const k = pick(rng, [2, 3, 4]);
    dfa = dfaCount(symbol, 'atLeast', k);
    title = 'Quota gate';
    description = `ACCEPT: Tapes containing at least ${k} ${colorNames[symbol]} symbols.`;
    hint = `Chain ${k} readers that advance on ${symbol} and loop back on ${other}. Once you reach ${k}, accept everything remaining.`;
  } else if (mode === 'exact') {
    const k = pick(rng, [1, 2, 3]);
    dfa = dfaCount(symbol, 'exact', k);
    title = 'Exact tally';
    description = `ACCEPT: Tapes containing exactly ${k} ${colorNames[symbol]} ${k === 1 ? 'symbol' : 'symbols'}.`;
    hint = `Count up to ${k} ${symbol}s across readers; on the final reader, route empty to the outlet and reject any extra ${symbol}.`;
  } else if (mode === 'atMost') {
    const k = pick(rng, [1, 2]);
    dfa = dfaCount(symbol, 'atMost', k);
    title = 'Cap inspector';
    description = `ACCEPT: Tapes containing at most ${k} ${colorNames[symbol]} ${k === 1 ? 'symbol' : 'symbols'} (including empty).`;
    hint = `Every reader up to ${k} sends empty tapes to the outlet; any ${symbol} past ${k} drops off the track.`;
  } else if (mode === 'mod3') {
    dfa = dfaCount(symbol, 'mod', 3);
    title = 'Modulo-3 counter';
    description = `ACCEPT: Tapes whose number of ${colorNames[symbol]} symbols is divisible by 3 (including zero).`;
    hint = `Arrange 3 readers in a cycle that steps forward on ${symbol} and stays put on ${other}. Only state 0 exits to the outlet.`;
  } else {
    const odd = rng() < 0.5 ? 1 : 0;
    dfa = dfaCount(symbol, 'parity', odd);
    title = 'Parity gate';
    description = odd
      ? `ACCEPT: Tapes with an odd number of ${colorNames[symbol]} symbols.`
      : `ACCEPT: Tapes with an even number of ${colorNames[symbol]} symbols (including zero).`;
    hint = `Use two readers for even and odd counts of ${symbol}; ${other} loops back to the same reader.`;
  }
  const solve = tape => runDfa(dfa, tape);
  return {
    family: 'count',
    title,
    description,
    hint,
    tools: ['belt', 'reader'],
    solve,
    graph: dfaToGraph(dfa),
    samples: pickSamples(solve, baseDailyCases, ['', symbol, symbol.repeat(2), symbol.repeat(3), other + symbol + other]),
  };
}

function makeNormalDfaEdges(rng) {
  const variant = pick(rng, ['startEnd', 'sameDiff', 'lenMod3', 'alternating']);
  let dfa;
  let title;
  let description;
  let hint;
  if (variant === 'startEnd') {
    const first = pick(rng, ['B', 'R']);
    const end = pick(rng, ['B', 'R', 'BB', 'RR', 'BR', 'RB']);
    dfa = minimizeDfa(combineDfa(dfaStartsWith(first), dfaEndsWith(end), 'and'));
    title = 'Bookend check';
    description = `ACCEPT: Tapes that start with ${colorNames[first]} and end with "${end}".`;
    hint = `First verify the tape begins with ${first}, then track the trailing "${end}" suffix until the tape empties.`;
  } else if (variant === 'sameDiff') {
    const same = rng() < 0.5;
    dfa = dfaSameEnd(same);
    title = same ? 'Matching ends' : 'Mismatched ends';
    description = same
      ? 'ACCEPT: Tapes that begin and end with the same color (empty tapes are accepted).'
      : 'ACCEPT: Non-empty tapes that begin and end with different colors.';
    hint = 'Branch on the first symbol into two halves—one remembers started-with-B, the other started-with-R—and track the most recent symbol.';
  } else if (variant === 'lenMod3') {
    const rem = pick(rng, [0, 1, 2]);
    dfa = dfaLengthMod(3, rem);
    title = 'Triplet cadence';
    description = rem === 0
      ? 'ACCEPT: Tapes whose total length is a multiple of 3 (including empty).'
      : `ACCEPT: Tapes whose total length leaves remainder ${rem} when divided by 3.`;
    hint = 'Cycle through 3 readers on every B or R. Connect only the matching remainder state’s empty exit to the outlet.';
  } else {
    dfa = dfaAlternating();
    title = 'Alternating line';
    description = 'ACCEPT: Tapes with strictly alternating B and R colors (no two identical colors in a row; empty accepted).';
    hint = 'After reading B, only R (or empty) is allowed next; after reading R, only B (or empty) is allowed next.';
  }
  const solve = tape => runDfa(dfa, tape);
  return {
    family: 'edges',
    title,
    description,
    hint,
    tools: ['belt', 'reader'],
    solve,
    graph: dfaToGraph(dfa),
    samples: pickSamples(solve, baseDailyCases, ['', 'B', 'R', 'BR', 'RB', 'BRB', 'BBR']),
  };
}

function makeNormalPrefixDispatch(rng) {
  const firstPrefix = pick(rng, ['BB', 'BR']);
  const secondPrefix = pick(rng, ['RB', 'RR']);
  const stampPool = ['BB', 'BR', 'RB', 'RR', 'BG', 'RY', 'GY', 'YG'];
  const s1 = pick(rng, stampPool);
  let s2 = pick(rng, stampPool);
  while (s2 === s1) s2 = pick(rng, stampPool);

  const tools = ['belt', 'reader'];
  for (const ch of s1 + s2) {
    const w = writeTileFor[ch];
    if (!tools.includes(w)) tools.push(w);
  }

  // Graph: q0 splits B -> qB, R -> qR. qB checks firstPrefix[1] -> w1a -> w1b -> exit.
  const nodes = [
    { id: 'q0', kind: 'reader', a: 'qB', b: 'qR', straight: null },
    {
      id: 'qB', kind: 'reader',
      a: firstPrefix[1] === 'B' ? 'w1a' : null,
      b: firstPrefix[1] === 'R' ? 'w1a' : null,
      straight: null,
    },
    {
      id: 'qR', kind: 'reader',
      a: secondPrefix[1] === 'B' ? 'w2a' : null,
      b: secondPrefix[1] === 'R' ? 'w2a' : null,
      straight: null,
    },
    { id: 'w1a', kind: writeTileFor[s1[0]], out: 'w1b' },
    { id: 'w1b', kind: writeTileFor[s1[1]], out: 'exit' },
    { id: 'w2a', kind: writeTileFor[s2[0]], out: 'w2b' },
    { id: 'w2b', kind: writeTileFor[s2[1]], out: 'exit' },
  ];

  const solve = tape => {
    if (tape.startsWith(firstPrefix)) return tape.slice(2) + s1;
    if (tape.startsWith(secondPrefix)) return tape.slice(2) + s2;
    return null;
  };
  return {
    family: 'prefix-dispatch',
    title: 'Transfer station',
    description: `OUTPUT: Deliver tapes starting with "${firstPrefix}" or "${secondPrefix}". Remove that 2-symbol prefix and append "${s1}" (for ${firstPrefix}) or "${s2}" (for ${secondPrefix}). Reject all other tapes.`,
    hint: 'Split on the first symbol, check the second symbol on each branch, then write the matching 2-symbol stamp.',
    tools,
    extended: tools.some(t => t === 'writeG' || t === 'writeY'),
    solve,
    graph: { entry: 'q0', nodes },
    samples: pickSamples(solve, baseDailyCases, [firstPrefix + 'R', secondPrefix + 'BB', otherBR(firstPrefix[1]) ? 'B' + otherBR(firstPrefix[1]) : 'BR', '', secondPrefix]),
  };
}

function makeNormalColorTransform(rng) {
  const variant = pick(rng, ['relabelGY', 'swapBR', 'keepOnly', 'duplicateColor', 'wrapGY']);
  if (variant === 'relabelGY') {
    const swap = rng() < 0.5;
    const outB = swap ? 'Y' : 'G';
    const outR = swap ? 'G' : 'Y';
    const solve = tape => [...tape].map(c => (c === 'B' ? outB : outR)).join('');
    return {
      family: 'transform',
      title: 'Color recoder',
      description: `OUTPUT: Replace every ${colorNames.B} with ${colorNames[outB]} and every ${colorNames.R} with ${colorNames[outR]}.`,
      hint: 'Read B/R in a loop and append G or Y. Once every B and R is gone, the B/R reader passes G/Y straight to the outlet.',
      tools: ['belt', 'reader', 'writeG', 'writeY'],
      extended: true,
      solve,
      graph: {
        entry: 'q',
        nodes: [
          { id: 'q', kind: 'reader', a: 'w1', b: 'w2', straight: 'exit' },
          { id: 'w1', kind: writeTileFor[outB], out: 'q' },
          { id: 'w2', kind: writeTileFor[outR], out: 'q' },
        ],
      },
      samples: pickSamples(solve, baseDailyCases, ['BRB', 'RR', 'B', '', 'RBBR']),
    };
  }

  if (variant === 'swapBR') {
    const solve = tape => [...tape].map(c => (c === 'B' ? 'R' : 'B')).join('');
    return {
      family: 'transform',
      title: 'Polarity inverter',
      description: 'OUTPUT: Swap every B (blue) for R (red), and every R (red) for B (blue).',
      hint: 'Append a G (green) end-marker first, loop through B/R writing the opposite color, then strip the G marker when it returns.',
      tools: ['belt', 'reader', 'readerGY', 'writeB', 'writeR', 'writeG'],
      extended: true,
      solve,
      graph: {
        entry: 'wG',
        nodes: [
          { id: 'wG', kind: 'writeG', out: 'q' },
          { id: 'q', kind: 'reader', a: 'wR', b: 'wB', straight: 's' },
          { id: 'wR', kind: 'writeR', out: 'q' },
          { id: 'wB', kind: 'writeB', out: 'q' },
          { id: 's', kind: 'readerGY', a: 'exit', b: null, straight: null },
        ],
      },
      samples: pickSamples(solve, baseDailyCases, ['BRB', 'RRR', 'BB', '', 'RBBR']),
    };
  }

  if (variant === 'keepOnly') {
    const keep = rng() < 0.5 ? 'B' : 'R';
    const drop = otherBR(keep);
    const solve = tape => [...tape].filter(c => c === keep).join('');
    return {
      family: 'transform',
      title: 'Color sieve',
      description: `OUTPUT: Keep all ${colorNames[keep]} symbols and remove every ${colorNames[drop]}.`,
      hint: `Append a G end-marker, then cycle the tape: rewrite ${keep}, skip ${drop}, and remove G when it reaches the front.`,
      tools: ['belt', 'reader', 'readerGY', writeTileFor[keep], 'writeG'],
      extended: true,
      solve,
      graph: {
        entry: 'wG',
        nodes: [
          { id: 'wG', kind: 'writeG', out: 'q' },
          { id: 'q', kind: 'reader', a: keep === 'B' ? 'wKeep' : 'q', b: keep === 'R' ? 'wKeep' : 'q', straight: 's' },
          { id: 'wKeep', kind: writeTileFor[keep], out: 'q' },
          { id: 's', kind: 'readerGY', a: 'exit', b: null, straight: null },
        ],
      },
      samples: pickSamples(solve, baseDailyCases, ['BRBR', 'BBB', 'RRR', '', 'RBB']),
    };
  }

  if (variant === 'duplicateColor') {
    const target = rng() < 0.5 ? 'B' : 'R';
    const other = otherBR(target);
    const solve = tape => [...tape].map(c => (c === target ? target + target : c)).join('');
    return {
      family: 'transform',
      title: 'Signal doubler',
      description: `OUTPUT: Double every ${colorNames[target]} symbol in the tape (leave ${colorNames[other]} unchanged).`,
      hint: `Append a G marker, cycle the tape writing two ${target}s for each ${target} and one ${other} for each ${other}, then strip G.`,
      tools: ['belt', 'reader', 'readerGY', 'writeB', 'writeR', 'writeG'],
      extended: true,
      solve,
      graph: {
        entry: 'wG',
        nodes: [
          { id: 'wG', kind: 'writeG', out: 'q' },
          {
            id: 'q', kind: 'reader',
            a: target === 'B' ? 'wDup1' : 'wOther',
            b: target === 'R' ? 'wDup1' : 'wOther',
            straight: 's',
          },
          { id: 'wDup1', kind: writeTileFor[target], out: 'wDup2' },
          { id: 'wDup2', kind: writeTileFor[target], out: 'q' },
          { id: 'wOther', kind: writeTileFor[other], out: 'q' },
          { id: 's', kind: 'readerGY', a: 'exit', b: null, straight: null },
        ],
      },
      samples: pickSamples(solve, baseDailyCases, ['BR', 'RB', target.repeat(2), other.repeat(2), '']),
    };
  }

  // wrapGY: prepend frontCol and append backCol!
  const frontCol = pick(rng, ['G', 'Y']);
  const backCol = pick(rng, ['G', 'Y', 'B', 'R']);
  const sentinel = frontCol === 'G' ? 'Y' : 'G';
  // Wait: if backCol is B or R, we can write sentinel + frontCol, cycle B/R, then when sentinel arrives strip it and append backCol!
  // Let's trace: input "BR" -> write sentinel('Y') -> "BRY" -> write frontCol('G') -> "BRYG" -> cycle B/R:
  // read B -> write B -> "RYGB", read R -> write R -> "YGBR" -> q sees Y (straight) -> s strips Y -> "GBR" -> write backCol -> "GBR" + backCol!
  const solve = tape => frontCol + tape + backCol;
  const tools = ['belt', 'reader', 'readerGY', 'writeB', 'writeR', 'writeG', 'writeY'];
  return {
    family: 'transform',
    title: 'Parcel wrapper',
    description: `OUTPUT: Put ${colorNames[frontCol]} at the beginning and ${colorNames[backCol]} at the end of the tape.`,
    hint: `Write a ${sentinel} marker then ${frontCol}, cycle all B/R symbols behind ${frontCol}, strip ${sentinel} when it reaches the front, then append ${backCol}.`,
    tools,
    extended: true,
    solve,
    graph: {
      entry: 'wSent',
      nodes: [
        { id: 'wSent', kind: writeTileFor[sentinel], out: 'wFront' },
        { id: 'wFront', kind: writeTileFor[frontCol], out: 'q' },
        { id: 'q', kind: 'reader', a: 'wB', b: 'wR', straight: 's' },
        { id: 'wB', kind: 'writeB', out: 'q' },
        { id: 'wR', kind: 'writeR', out: 'q' },
        {
          id: 's', kind: 'readerGY',
          a: sentinel === 'G' ? 'wBack' : null,
          b: sentinel === 'Y' ? 'wBack' : null,
          straight: null,
        },
        { id: 'wBack', kind: writeTileFor[backCol], out: 'exit' },
      ],
    },
    samples: pickSamples(solve, baseDailyCases, ['BR', 'B', 'RR', '', 'BRB']),
  };
}

function makeNormalWrapRotate(rng) {
  const variant = pick(rng, ['rotateFirst', 'threeWayDispatch']);
  if (variant === 'rotateFirst') {
    const rejectEmpty = rng() < 0.5;
    const solve = tape => (tape ? tape.slice(1) + tape[0] : (rejectEmpty ? null : ''));
    return {
      family: 'rotate',
      title: 'Carousel shift',
      description: rejectEmpty
        ? 'OUTPUT: Move the first symbol to the end of the tape. Reject empty tapes.'
        : 'OUTPUT: Move the first symbol to the end of the tape (empty tapes pass through unchanged).',
      hint: 'One B/R reader removes the first symbol; write that same symbol back on the B and R branches and merge to the outlet.',
      tools: ['belt', 'reader', 'writeB', 'writeR'],
      solve,
      graph: {
        entry: 'q',
        nodes: [
          { id: 'q', kind: 'reader', a: 'wB', b: 'wR', straight: rejectEmpty ? null : 'exit' },
          { id: 'wB', kind: 'writeB', out: 'exit' },
          { id: 'wR', kind: 'writeR', out: 'exit' },
        ],
      },
      samples: pickSamples(solve, baseDailyCases, ['BRB', 'RBB', 'B', 'R', '']),
    };
  }

  const stampPool = ['B', 'R', 'G', 'Y', 'BB', 'BR', 'RB', 'RR'];
  const sB = pick(rng, stampPool);
  let sR = pick(rng, stampPool);
  while (sR === sB) sR = pick(rng, stampPool);
  const sE = pick(rng, ['G', 'Y', 'B', 'R']);
  const tools = ['belt', 'reader'];
  for (const ch of sB + sR + sE) {
    const w = writeTileFor[ch];
    if (!tools.includes(w)) tools.push(w);
  }
  const nodes = [{ id: 'q', kind: 'reader', a: 'wB0', b: 'wR0', straight: 'wE0' }];
  const addChain = (prefix, str) => {
    for (let i = 0; i < str.length; i++) {
      nodes.push({
        id: prefix + i,
        kind: writeTileFor[str[i]],
        out: i + 1 < str.length ? prefix + (i + 1) : 'exit',
      });
    }
  };
  addChain('wB', sB);
  addChain('wR', sR);
  addChain('wE', sE);
  const solve = tape => (tape ? tape.slice(1) + (tape[0] === 'B' ? sB : sR) : sE);
  return {
    family: 'dispatch3',
    title: 'Three-way dispatch',
    description: `OUTPUT: Remove the first symbol and append "${sB}" if it was B or "${sR}" if it was R. If the tape arrives empty, deliver "${sE}".`,
    hint: 'Use all three exits of one B/R reader—each branch writes its own stamp before merging into the outlet.',
    tools,
    extended: tools.some(t => t === 'writeG' || t === 'writeY'),
    solve,
    graph: { entry: 'q', nodes },
    samples: pickSamples(solve, baseDailyCases, ['BRB', 'RBB', '', 'B', 'R']),
  };
}

// ---------- Difficult Puzzle Factories ----------

function makeDifficultComposedDfa(rng) {
  const op = rng() < 0.78 ? 'and' : 'or';
  const shuffled = shuffle(rng, atomicPredicatePool);
  for (let attempt = 0; attempt < 40; attempt++) {
    const p1 = shuffled[attempt % shuffled.length];
    const p2 = shuffled[(attempt * 7 + 3 + Math.floor(rng() * 5)) % shuffled.length];
    if (p1.key === p2.key || p1.group === p2.group) continue;

    const combined = minimizeDfa(combineDfa(p1.dfa, p2.dfa, op));
    if (combined.states.length < 3 || combined.states.length > 6) continue;

    // Verify non-triviality: strictly different from p1 and p2 alone, and accepts 10%..88% of quick cases.
    let acceptCount = 0;
    let diff1 = false;
    let diff2 = false;
    for (const tape of quickCheckTapes) {
      const c = runDfa(combined, tape);
      if (c) acceptCount++;
      if (c !== runDfa(p1.dfa, tape)) diff1 = true;
      if (c !== runDfa(p2.dfa, tape)) diff2 = true;
    }
    const ratio = acceptCount / quickCheckTapes.length;
    if (!diff1 || !diff2 || ratio < 0.10 || ratio > 0.88) continue;

    const solve = tape => runDfa(combined, tape);
    return {
      family: 'composed-dfa',
      title: op === 'and' ? 'Dual specification' : 'Either-or gate',
      description: `ACCEPT: Tapes that ${p1.phrase} ${op === 'and' ? 'AND' : 'OR'} ${p2.phrase}.`,
      hint: `Combine both rules into a compact state machine (${combined.states.length} reader states suffice at minimum).`,
      tools: ['belt', 'reader'],
      solve,
      graph: dfaToGraph(combined),
      samples: pickSamples(solve, baseDailyCases, ['', 'B', 'R', 'BR', 'RB', 'BB', 'RR', 'BRB', 'RBR']),
    };
  }
  return null;
}

function makeDifficultBinary(rng) {
  const variant = rng() < 0.65 ? 'mod' : 'threshold';
  if (variant === 'mod') {
    const divisor = pick(rng, [3, 4, 8]);
    const remainder = Math.floor(rng() * divisor);
    const dfa = dfaBinaryMod(divisor, remainder);
    const solve = tape => runDfa(dfa, tape);
    return {
      family: 'binary-mod',
      title: `Binary mod ${divisor}`,
      description: remainder === 0
        ? `ACCEPT: Reading B (blue) as 1 and R (red) as 0, accept non-empty binary numbers divisible by ${divisor}.`
        : `ACCEPT: Reading B (blue) as 1 and R (red) as 0, accept non-empty binary numbers leaving remainder ${remainder} when divided by ${divisor}.`,
      hint: `Track the running remainder mod ${divisor}: reading 0 (R) maps r → 2r mod ${divisor}, and reading 1 (B) maps r → (2r + 1) mod ${divisor}.`,
      tools: ['belt', 'reader'],
      solve,
      graph: dfaToGraph(dfa),
      samples: pickSamples(solve, baseDailyCases, ['R', 'B', 'BR', 'BB', 'BRR', 'BBR', 'BBB', '']),
    };
  }

  const threshold = pick(rng, [4, 5, 6, 7, 8, 12, 16, 32]);
  const dfa = dfaBinaryAtLeast(threshold);
  const solve = tape => runDfa(dfa, tape);
  return {
    family: 'binary-threshold',
    title: 'Binary threshold',
    description: `ACCEPT: Reading B (blue) as 1 and R (red) as 0, accept non-empty binary numbers ≥ ${threshold}.`,
    hint: `Skip leading zeros (R), then track how large the binary prefix is until it reaches or exceeds ${threshold}.`,
    tools: ['belt', 'reader'],
    solve,
    graph: dfaToGraph(dfa),
    samples: pickSamples(solve, baseDailyCases, ['', 'R', 'BBR', 'BBB', 'BRRR', 'BBBB', 'BRRRR']),
  };
}

function makeDifficultGuardRewrite(rng) {
  const guard = pick(rng, ['oddB', 'evenB', 'oddR', 'evenR', 'evenLen', 'oddLen']);
  const rewrite = pick(rng, ['relabelGY', 'relabelYG', 'swapBR', 'keepB', 'keepR']);

  const guardMeta = {
    oddB: { text: 'an odd number of Bs', check: t => ([...t].filter(c => c === 'B').length % 2) === 1, flipOn: 'B', acceptStart: false },
    evenB: { text: 'an even number of Bs (including zero)', check: t => ([...t].filter(c => c === 'B').length % 2) === 0, flipOn: 'B', acceptStart: true },
    oddR: { text: 'an odd number of Rs', check: t => ([...t].filter(c => c === 'R').length % 2) === 1, flipOn: 'R', acceptStart: false },
    evenR: { text: 'an even number of Rs (including zero)', check: t => ([...t].filter(c => c === 'R').length % 2) === 0, flipOn: 'R', acceptStart: true },
    evenLen: { text: 'even length (including empty)', check: t => (t.length % 2) === 0, flipOn: 'BR', acceptStart: true },
    oddLen: { text: 'odd length', check: t => (t.length % 2) === 1, flipOn: 'BR', acceptStart: false },
  }[guard];

  const nextState = (state, ch) => (guardMeta.flipOn.includes(ch) ? (state === 'q0' ? 'q1' : 'q0') : state);
  const acceptState = guardMeta.acceptStart ? 'q0' : 'q1';

  if (rewrite === 'relabelGY' || rewrite === 'relabelYG') {
    const outB = rewrite === 'relabelGY' ? 'G' : 'Y';
    const outR = rewrite === 'relabelGY' ? 'Y' : 'G';
    const solve = tape => (guardMeta.check(tape) ? [...tape].map(c => (c === 'B' ? outB : outR)).join('') : null);
    const nodes = [
      { id: 'q0', kind: 'reader', a: 'w0B', b: 'w0R', straight: acceptState === 'q0' ? 'exit' : null },
      { id: 'q1', kind: 'reader', a: 'w1B', b: 'w1R', straight: acceptState === 'q1' ? 'exit' : null },
      { id: 'w0B', kind: writeTileFor[outB], out: nextState('q0', 'B') },
      { id: 'w0R', kind: writeTileFor[outR], out: nextState('q0', 'R') },
      { id: 'w1B', kind: writeTileFor[outB], out: nextState('q1', 'B') },
      { id: 'w1R', kind: writeTileFor[outR], out: nextState('q1', 'R') },
    ];
    return {
      family: 'guard-rewrite',
      title: 'Conditional recoder',
      description: `OUTPUT: Accept ONLY tapes with ${guardMeta.text}, replacing every B with ${colorNames[outB]} and every R with ${colorNames[outR]}. Reject all other tapes.`,
      hint: 'Use two B/R readers to track the parity while rewriting B/R into G/Y. Only the valid parity reader routes G/Y (unmatched) to the outlet.',
      tools: ['belt', 'reader', 'writeG', 'writeY'],
      extended: true,
      solve,
      graph: { entry: 'q0', nodes },
      samples: pickSamples(solve, baseDailyCases, ['', 'B', 'R', 'BR', 'BB', 'BRB']),
    };
  }

  if (rewrite === 'keepB' || rewrite === 'keepR') {
    const keep = rewrite === 'keepB' ? 'B' : 'R';
    const drop = otherBR(keep);
    const solve = tape => (guardMeta.check(tape) ? [...tape].filter(c => c === keep).join('') : null);
    const nodes = [
      { id: 'wG', kind: 'writeG', out: 'q0' },
      {
        id: 'q0', kind: 'reader',
        a: keep === 'B' ? 'w0K' : nextState('q0', 'B'),
        b: keep === 'R' ? 'w0K' : nextState('q0', 'R'),
        straight: acceptState === 'q0' ? 's' : null,
      },
      {
        id: 'q1', kind: 'reader',
        a: keep === 'B' ? 'w1K' : nextState('q1', 'B'),
        b: keep === 'R' ? 'w1K' : nextState('q1', 'R'),
        straight: acceptState === 'q1' ? 's' : null,
      },
      { id: 'w0K', kind: writeTileFor[keep], out: nextState('q0', keep) },
      { id: 'w1K', kind: writeTileFor[keep], out: nextState('q1', keep) },
      { id: 's', kind: 'readerGY', a: 'exit', b: null, straight: null },
    ];
    return {
      family: 'guard-rewrite',
      title: 'Filtered audit',
      description: `OUTPUT: Accept ONLY tapes with ${guardMeta.text}, keeping every ${colorNames[keep]} and removing every ${colorNames[drop]}. Reject all other tapes.`,
      hint: `Append a G end-marker, then cycle between two parity readers that rewrite ${keep} and drop ${drop}. Only the valid state strips G to the outlet.`,
      tools: ['belt', 'reader', 'readerGY', writeTileFor[keep], 'writeG'],
      extended: true,
      solve,
      graph: { entry: 'wG', nodes },
      samples: pickSamples(solve, baseDailyCases, ['', 'B', 'R', 'BR', 'BB', 'RBR']),
    };
  }

  // swapBR with parity guard
  const solve = tape => (guardMeta.check(tape) ? [...tape].map(c => (c === 'B' ? 'R' : 'B')).join('') : null);
  const nodes = [
    { id: 'wG', kind: 'writeG', out: 'q0' },
    { id: 'q0', kind: 'reader', a: 'w0R', b: 'w0B', straight: acceptState === 'q0' ? 's' : null },
    { id: 'q1', kind: 'reader', a: 'w1R', b: 'w1B', straight: acceptState === 'q1' ? 's' : null },
    { id: 'w0R', kind: 'writeR', out: nextState('q0', 'B') },
    { id: 'w0B', kind: 'writeB', out: nextState('q0', 'R') },
    { id: 'w1R', kind: 'writeR', out: nextState('q1', 'B') },
    { id: 'w1B', kind: 'writeB', out: nextState('q1', 'R') },
    { id: 's', kind: 'readerGY', a: 'exit', b: null, straight: null },
  ];
  return {
    family: 'guard-rewrite',
    title: 'Guarded inverter',
    description: `OUTPUT: Accept ONLY tapes with ${guardMeta.text}, swapping every B and R. Reject all other tapes.`,
    hint: 'Append a G marker first, then cycle between two parity readers that write the opposite color. Only the valid state strips G to the outlet.',
    tools: ['belt', 'reader', 'readerGY', 'writeB', 'writeR', 'writeG'],
    extended: true,
    solve,
    graph: { entry: 'wG', nodes },
    samples: pickSamples(solve, baseDailyCases, ['', 'B', 'R', 'BR', 'BB', 'BRB']),
  };
}

function makeDifficultBranchingDispatch(rng) {
  // Header B vs Header R runs two distinct rules (parity stamp vs end/count stamp) or dual parity audit.
  const countedB = rng() < 0.5 ? 'B' : 'R';
  const countedR = otherBR(countedB);
  const stamps = shuffle(rng, ['B', 'R', 'G', 'Y']);
  const [evenB, oddB, evenR, oddR] = stamps;
  const tools = ['belt', 'reader', 'writeB', 'writeR', 'writeG', 'writeY'];
  const solve = tape => {
    if (!tape) return null;
    const rest = tape.slice(1);
    if (tape[0] === 'B') {
      const odd = [...rest].filter(c => c === countedB).length % 2;
      return odd ? oddB : evenB;
    }
    const odd = [...rest].filter(c => c === countedR).length % 2;
    return odd ? oddR : evenR;
  };
  const nodes = [
    { id: 'qHead', kind: 'reader', a: 'b0', b: 'r0', straight: null },
    { id: 'b0', kind: 'reader', a: countedB === 'B' ? 'b1' : 'b0', b: countedB === 'R' ? 'b1' : 'b0', straight: 'wBE' },
    { id: 'b1', kind: 'reader', a: countedB === 'B' ? 'b0' : 'b1', b: countedB === 'R' ? 'b0' : 'b1', straight: 'wBO' },
    { id: 'r0', kind: 'reader', a: countedR === 'B' ? 'r1' : 'r0', b: countedR === 'R' ? 'r1' : 'r0', straight: 'wRE' },
    { id: 'r1', kind: 'reader', a: countedR === 'B' ? 'r0' : 'r1', b: countedR === 'R' ? 'r0' : 'r1', straight: 'wRO' },
    { id: 'wBE', kind: writeTileFor[evenB], out: 'exit' },
    { id: 'wBO', kind: writeTileFor[oddB], out: 'exit' },
    { id: 'wRE', kind: writeTileFor[evenR], out: 'exit' },
    { id: 'wRO', kind: writeTileFor[oddR], out: 'exit' },
  ];
  return {
    family: 'dual-audit',
    title: 'Dual header audit',
    description: `OUTPUT: Reject empty tapes. Read the first symbol as a header, then consume the rest of the tape and deliver a single stamp: with header B, count ${countedB}s (${evenB} for even, ${oddB} for odd); with header R, count ${countedR}s (${evenR} for even, ${oddR} for odd).`,
    hint: 'Split on the header first, then build two independent 2-reader parity counters—one on each side—feeding their single-symbol stamps to the outlet.',
    tools,
    extended: true,
    solve,
    graph: { entry: 'qHead', nodes },
    samples: pickSamples(solve, baseDailyCases, ['B', 'B' + countedB, 'R', 'R' + countedR, '']),
  };
}

function makeNormalBinaryOutput(rng) {
  const variant = pick(rng, ['mul2', 'mul4', 'mul8', 'mul2plus1', 'mul4plus1', 'mul4plus3']);
  const specs = {
    mul2: { suffix: 'R', desc: 'multiply the binary number by 2', title: 'Binary ×2' },
    mul4: { suffix: 'RR', desc: 'multiply the binary number by 4', title: 'Binary ×4' },
    mul8: { suffix: 'RRR', desc: 'multiply the binary number by 8', title: 'Binary ×8' },
    mul2plus1: { suffix: 'B', desc: 'multiply the binary number by 2 and add 1 (2x + 1)', title: 'Binary 2x + 1' },
    mul4plus1: { suffix: 'RB', desc: 'multiply the binary number by 4 and add 1 (4x + 1)', title: 'Binary 4x + 1' },
    mul4plus3: { suffix: 'BB', desc: 'multiply the binary number by 4 and add 3 (4x + 3)', title: 'Binary 4x + 3' },
  }[variant];

  const tools = ['belt'];
  for (const ch of specs.suffix) {
    const w = writeTileFor[ch];
    if (!tools.includes(w)) tools.push(w);
  }
  const nodes = [...specs.suffix].map((ch, i) => ({
    id: 'w' + i,
    kind: writeTileFor[ch],
    out: i + 1 < specs.suffix.length ? 'w' + (i + 1) : 'exit',
  }));
  const solve = tape => tape + specs.suffix;
  return {
    family: 'binary-output',
    title: specs.title,
    description: `OUTPUT: Reading B (blue) as 1 and R (red) as 0 (empty = 0), ${specs.desc}!`,
    hint: `In binary, shifting left by appending R (0) multiplies by 2; appending B (1) computes 2x + 1.`,
    tools,
    binaryOutput: true,
    solve,
    graph: { entry: 'w0', nodes },
    samples: pickSamples(solve, baseDailyCases, ['B', 'BR', 'BB', 'R', 'BRB']),
  };
}

function makeDifficultBinaryOutput(rng) {
  const variant = pick(rng, ['guardedShift', 'guardedShift', 'stripZeros', 'guardedNot']);

  if (variant === 'guardedShift') {
    const guard = pick(rng, ['oddB', 'evenB', 'evenLen', 'oddLen']);
    const op = pick(rng, ['mul2', 'mul4', 'mul2plus1']);
    const guardMeta = {
      oddB: { text: 'an odd number of 1s (B)', check: t => ([...t].filter(c => c === 'B').length % 2) === 1, flipOn: 'B', acceptStart: false },
      evenB: { text: 'an even number of 1s (B)', check: t => ([...t].filter(c => c === 'B').length % 2) === 0, flipOn: 'B', acceptStart: true },
      evenLen: { text: 'an even number of bits', check: t => (t.length % 2) === 0, flipOn: 'BR', acceptStart: true },
      oddLen: { text: 'an odd number of bits', check: t => (t.length % 2) === 1, flipOn: 'BR', acceptStart: false },
    }[guard];
    const opMeta = {
      mul2: { suffix: 'R', desc: 'multiply by 2', title: 'Guarded binary ×2' },
      mul4: { suffix: 'RR', desc: 'multiply by 4', title: 'Guarded binary ×4' },
      mul2plus1: { suffix: 'B', desc: 'compute 2x + 1', title: 'Guarded 2x + 1' },
    }[op];
    const nextState = (state, ch) => (guardMeta.flipOn.includes(ch) ? (state === 'q0' ? 'q1' : 'q0') : state);
    const acceptState = guardMeta.acceptStart ? 'q0' : 'q1';
    const solve = tape => (guardMeta.check(tape) ? tape + opMeta.suffix : null);
    const nodes = [
      { id: 'wG', kind: 'writeG', out: 'q0' },
      { id: 'q0', kind: 'reader', a: 'w0B', b: 'w0R', straight: acceptState === 'q0' ? 's' : null },
      { id: 'q1', kind: 'reader', a: 'w1B', b: 'w1R', straight: acceptState === 'q1' ? 's' : null },
      { id: 'w0B', kind: 'writeB', out: nextState('q0', 'B') },
      { id: 'w0R', kind: 'writeR', out: nextState('q0', 'R') },
      { id: 'w1B', kind: 'writeB', out: nextState('q1', 'B') },
      { id: 'w1R', kind: 'writeR', out: nextState('q1', 'R') },
      { id: 's', kind: 'readerGY', a: 'wOut0', b: null, straight: null },
      ...[...opMeta.suffix].map((ch, i) => ({
        id: 'wOut' + i,
        kind: writeTileFor[ch],
        out: i + 1 < opMeta.suffix.length ? 'wOut' + (i + 1) : 'exit',
      })),
    ];
    return {
      family: 'binary-guarded-shift',
      title: opMeta.title,
      description: `OUTPUT: Reading B (blue) as 1 and R (red) as 0, accept ONLY binary numbers with ${guardMeta.text}, and ${opMeta.desc}! Reject all other tapes.`,
      hint: 'Append a G marker and cycle the tape between two parity readers rewriting every bit. Only the matching parity reader strips G and appends the result bits.',
      tools: ['belt', 'reader', 'readerGY', 'writeB', 'writeR', 'writeG'],
      extended: true,
      binaryOutput: true,
      solve,
      graph: { entry: 'wG', nodes },
      samples: pickSamples(solve, baseDailyCases, ['B', 'BR', 'BB', 'R', 'BRB', '']),
    };
  }

  if (variant === 'stripZeros') {
    const mul2 = rng() < 0.5;
    const solve = tape => {
      const stripped = tape.replace(/^R+/, '');
      return stripped ? (mul2 ? stripped + 'R' : stripped) : null;
    };
    return {
      family: 'binary-canonical',
      title: mul2 ? 'Binary trim & ×2' : 'Binary trim',
      description: mul2
        ? 'OUTPUT: Reading B (blue) as 1 and R (red) as 0, accept ONLY positive (> 0) binary numbers, strip all leading zeros (R), and multiply by 2! Reject zero and empty tapes.'
        : 'OUTPUT: Reading B (blue) as 1 and R (red) as 0, accept ONLY positive (> 0) binary numbers and strip all leading zeros (R) from the front! Reject zero and empty tapes.',
      hint: 'Append a G end-marker, drop leading Rs in a loop until the first B arrives, rewrite that B and copy the rest until G returns, then strip G.',
      tools: ['belt', 'reader', 'readerGY', 'writeB', 'writeR', 'writeG'],
      extended: true,
      solve,
      graph: {
        entry: 'wG',
        nodes: [
          { id: 'wG', kind: 'writeG', out: 'qLead' },
          { id: 'qLead', kind: 'reader', a: 'wFirstB', b: 'qLead', straight: null },
          { id: 'wFirstB', kind: 'writeB', out: 'qCopy' },
          { id: 'qCopy', kind: 'reader', a: 'wB', b: 'wR', straight: 'sDone' },
          { id: 'wB', kind: 'writeB', out: 'qCopy' },
          { id: 'wR', kind: 'writeR', out: 'qCopy' },
          { id: 'sDone', kind: 'readerGY', a: mul2 ? 'wMul' : 'exit', b: null, straight: null },
          ...(mul2 ? [{ id: 'wMul', kind: 'writeR', out: 'exit' }] : []),
        ],
      },
      samples: pickSamples(solve, baseDailyCases, ['RRBR', 'RBB', 'B', 'RRR', '']),
    };
  }

  // guardedNot: bitwise NOT (1s complement) on binary numbers matching a parity/length guard.
  const guard = pick(rng, ['oddB', 'evenB', 'evenLen', 'oddLen']);
  const guardMeta = {
    oddB: { text: 'an odd number of 1s (B)', check: t => ([...t].filter(c => c === 'B').length % 2) === 1, flipOn: 'B', acceptStart: false },
    evenB: { text: 'an even number of 1s (B)', check: t => ([...t].filter(c => c === 'B').length % 2) === 0, flipOn: 'B', acceptStart: true },
    evenLen: { text: 'an even number of bits', check: t => (t.length % 2) === 0, flipOn: 'BR', acceptStart: true },
    oddLen: { text: 'an odd number of bits', check: t => (t.length % 2) === 1, flipOn: 'BR', acceptStart: false },
  }[guard];
  const nextState = (state, ch) => (guardMeta.flipOn.includes(ch) ? (state === 'q0' ? 'q1' : 'q0') : state);
  const acceptState = guardMeta.acceptStart ? 'q0' : 'q1';
  const solve = tape => (guardMeta.check(tape) ? [...tape].map(c => (c === 'B' ? 'R' : 'B')).join('') : null);
  return {
    family: 'binary-not',
    title: 'Bitwise NOT',
    description: `OUTPUT: Reading B (blue) as 1 and R (red) as 0, accept ONLY binary numbers with ${guardMeta.text}, and output their bitwise NOT (flip every 1↔0)! Reject all other tapes.`,
    hint: 'Append a G marker and cycle the tape between two parity readers writing the opposite bit. Only the matching parity reader strips G to the outlet.',
    tools: ['belt', 'reader', 'readerGY', 'writeB', 'writeR', 'writeG'],
    extended: true,
    solve,
    graph: {
      entry: 'wG',
      nodes: [
        { id: 'wG', kind: 'writeG', out: 'q0' },
        { id: 'q0', kind: 'reader', a: 'w0R', b: 'w0B', straight: acceptState === 'q0' ? 's' : null },
        { id: 'q1', kind: 'reader', a: 'w1R', b: 'w1B', straight: acceptState === 'q1' ? 's' : null },
        { id: 'w0R', kind: 'writeR', out: nextState('q0', 'B') },
        { id: 'w0B', kind: 'writeB', out: nextState('q0', 'R') },
        { id: 'w1R', kind: 'writeR', out: nextState('q1', 'B') },
        { id: 'w1B', kind: 'writeB', out: nextState('q1', 'R') },
        { id: 's', kind: 'readerGY', a: 'exit', b: null, straight: null },
      ],
    },
    samples: pickSamples(solve, baseDailyCases, ['B', 'BR', 'BB', 'R', 'BRB', '']),
  };
}

// ---------- Board Geometry ----------

function pickPortLayout(rng, width, height) {
  const midX = Math.floor(width / 2);
  const midY = Math.floor(height / 2);
  const offY = Math.min(2, Math.max(1, Math.floor((height - 2) / 3)));
  const offX = Math.min(2, Math.max(1, Math.floor((width - 2) / 3)));
  const layouts = [
    { start: { x: 0, y: midY, direction: 0 }, exit: { x: width - 1, y: midY } }, // Left -> Right
    { start: { x: midX, y: 0, direction: 1 }, exit: { x: midX, y: height - 1 } }, // Top -> Bottom
    { start: { x: 0, y: offY, direction: 0 }, exit: { x: width - 1, y: height - 1 - offY } }, // Upper-left -> Lower-right
    { start: { x: 0, y: height - 1 - offY, direction: 0 }, exit: { x: width - 1, y: offY } }, // Lower-left -> Upper-right
    { start: { x: offX, y: 0, direction: 1 }, exit: { x: width - 1 - offX, y: height - 1 } }, // Top-left -> Bottom-right
    { start: { x: 0, y: midY, direction: 0 }, exit: { x: midX, y: height - 1 } }, // Left -> Bottom
    { start: { x: midX, y: 0, direction: 1 }, exit: { x: width - 1, y: midY } }, // Top -> Right
  ];
  return pick(rng, layouts);
}

// ---------- Public Daily Generator ----------

const normalFactories = [
  makeNormalDfaPattern,
  makeNormalDfaCount,
  makeNormalDfaEdges,
  makeNormalPrefixDispatch,
  makeNormalColorTransform,
  makeNormalWrapRotate,
  makeNormalBinaryOutput,
];

const difficultFactories = [
  makeDifficultComposedDfa,
  makeDifficultGuardRewrite,
  makeDifficultBinary,
  makeDifficultBinaryOutput,
  makeDifficultComposedDfa,
  makeDifficultBranchingDispatch,
];

const sizeLadders = {
  normal: [[7, 5], [7, 7], [9, 7], [11, 9]],
  difficult: [[7, 7], [9, 7], [9, 9], [11, 9]],
};

export function generateDailyPuzzle(date, tier = 'normal', options = {}) {
  if (!dailyTiers.includes(tier)) return null;
  const seedBase = `relay-works-daily-v3:${tier}:${date}`;
  const casesRng = createSeededRng(`${seedBase}:cases`);
  const factories = tier === 'difficult' ? difficultFactories : normalFactories;
  const ladder = sizeLadders[tier];

  // Deterministic anti-repetition: rotate starting family by day index so consecutive days vary cleanly.
  const dayNum = Math.floor(new Date(date + 'T00:00:00Z').getTime() / 86_400_000);
  const startOffset = ((dayNum * (tier === 'difficult' ? 5 : 4)) % factories.length + factories.length) % factories.length;

  const extraTapes = Array.from({ length: 10 }, (_, i) =>
    Array.from({ length: 7 + (i % 6) }, () => (casesRng() < 0.5 ? 'B' : 'R')).join(''));
  const cases = [...baseDailyCases, ...extraTapes];

  for (let attempt = 0; attempt < 16; attempt++) {
    const attemptRng = createSeededRng(`${seedBase}:attempt:${attempt}`);
    const factory = factories[(startOffset + attempt) % factories.length];
    const spec = factory(attemptRng);
    if (!spec || !spec.graph) continue;

    // Pick a single port-layout index for this candidate, then find the smallest grid where it routes cleanly.
    const portSeed = `${seedBase}:port:${attempt}`;
    let matched = null;
    for (let si = 0; si < ladder.length; si++) {
      const [width, height] = ladder[si];
      const ports = pickPortLayout(createSeededRng(portSeed), width, height);
      const openLevel = { width, height, start: ports.start, exit: ports.exit, walls: [] };
      const solverRng = createSeededRng(`${seedBase}:solve:${attempt}:${width}x${height}`);
      const maxAttempts = si === ladder.length - 1 ? 26 : 10;
      const witness = solveLayout(openLevel, spec.graph, solverRng, { maxAttempts, maxSolutions: 1 });
      if (witness) {
        matched = { width, height, ports, witness };
        break;
      }
    }
    if (!matched) continue;

    const puzzle = {
      id: `daily-v3-${tier}-${date}`,
      date,
      tier,
      title: spec.title,
      description: spec.description,
      hint: spec.hint,
      width: matched.width,
      height: matched.height,
      start: matched.ports.start,
      exit: matched.ports.exit,
      walls: [],
      tools: spec.tools,
      extended: Boolean(spec.extended),
      binaryOutput: Boolean(spec.binaryOutput),
      samples: spec.samples,
      cases,
      solve: spec.solve,
    };
    if (options.includeWitness) puzzle.witness = matched.witness;
    return puzzle;
  }

  // Unreachable fallback (guaranteed simple open circuit if every attempt somehow missed).
  const fallback = makeNormalDfaCount(createSeededRng(`${seedBase}:fallback`));
  const [width, height] = ladder[1];
  return {
    id: `daily-v3-${tier}-${date}`,
    date,
    tier,
    title: fallback.title,
    description: fallback.description,
    hint: fallback.hint,
    width,
    height,
    start: { x: 0, y: Math.floor(height / 2), direction: 0 },
    exit: { x: width - 1, y: Math.floor(height / 2) },
    walls: [],
    tools: fallback.tools,
    extended: false,
    binaryOutput: false,
    samples: fallback.samples,
    cases,
    solve: fallback.solve,
  };
}

const dailyCache = new Map();

export function dailyFor(date, tier = 'normal', options = {}) {
  if (validDailyDate(date, Boolean(options.allowFuture)) === null) return null;
  if (!options.includeWitness) {
    const key = tier + ':' + date;
    if (dailyCache.has(key)) return dailyCache.get(key);
    const puzzle = generateDailyPuzzle(date, tier, options);
    if (puzzle) {
      if (dailyCache.size >= 64) dailyCache.delete(dailyCache.keys().next().value);
      dailyCache.set(key, puzzle);
    }
    return puzzle;
  }
  return generateDailyPuzzle(date, tier, options);
}
