// Copyright (C) 2026 Florian Loitsch.

export const dailyTiers = ['normal', 'difficult'];

const dayMilliseconds = 86_400_000;
const epoch = Date.UTC(2026, 0, 1);
const pairs = ['BB', 'BR', 'RB', 'RR'];

export function allTapes(maxLength) {
  const tapes = [''];
  let row = [''];
  for (let length = 1; length <= maxLength; length++) {
    row = row.flatMap(tape => [tape + 'B', tape + 'R']);
    tapes.push(...row);
  }
  return tapes;
}

const workshopCases = allTapes(5);
const dailyCases = [...allTapes(6), 'BRBRBRRBRBRRB', 'RBBRBBRRRRRBRB',
  'BBBBBBRBBBBBR', 'RRRRRRBBBBBBR', 'BBRRBBRBBRRB', 'RRBBRRBRRBBR'];

export const workshop = [
  {
    id: 'delivery',
    title: 'First delivery',
    description: 'Route every robot from the inlet to the outlet. Deliver its tape exactly as it arrived.',
    hint: 'Select Belt, then drag across the empty cells between the inlet and the outlet. New belts point east.',
    width: 9, height: 7,
    start: { x: 1, y: 3, direction: 0 }, exit: { x: 7, y: 3 },
    samples: ['BR', 'RRB', '', 'B'], solve: tape => tape,
  },
  {
    id: 'sorting',
    title: 'R-line',
    description: 'Deliver tapes that begin with R (red). Remove that first R and leave the rest of the tape as it arrived. Reject all other tapes.',
    hint: 'Send RBB into an east-facing reader. It removes R, then the robot takes the lower exit carrying BB. Route that exit to the outlet and leave the other two exits open.',
    width: 9, height: 7,
    start: { x: 1, y: 2, direction: 0 }, exit: { x: 7, y: 4 },
    samples: ['RBB', 'BRR', '', 'R'], solve: tape => tape.startsWith('R') ? tape.slice(1) : null,
  },
  {
    id: 'stamp',
    title: 'Dispatch stamp',
    description: 'Append B (blue), then R (red), to every incoming tape and deliver the result.',
    hint: 'Writer tiles append to the right end of the tape. They also move the robot in the direction of their arrow.',
    width: 9, height: 7,
    start: { x: 1, y: 3, direction: 0 }, exit: { x: 7, y: 3 },
    samples: ['RB', '', 'RRR', 'B'], solve: tape => tape + 'BR',
  },
  {
    id: 'return',
    title: 'Return label',
    description: 'Deliver tapes that begin with B (blue). Move the first B to the end of the tape. Reject tapes that begin with R or arrive empty.',
    hint: 'Read the first symbol at the junction, run the B route through a blue writer, then turn toward the outlet.',
    width: 9, height: 7,
    start: { x: 1, y: 4, direction: 0 }, exit: { x: 7, y: 2 },
    samples: ['BRR', 'RB', '', 'B'], solve: tape => tape.startsWith('B') ? tape.slice(1) + 'B' : null,
  },
].map(level => ({ ...level, cases: workshopCases }));

export function utcDate(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export function validDailyDate(date, allowFuture = false) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const midnight = new Date(date + 'T00:00:00Z');
  const day = (midnight.getTime() - epoch) / dayMilliseconds;
  if (!Number.isInteger(day) || day < 0 || utcDate(midnight) !== date) return null;
  if (!allowFuture && date > utcDate()) return null;
  return day;
}

export function serializeDailyPuzzle(puzzle) {
  const uniqueTapes = [...new Set([...puzzle.samples, ...puzzle.cases])];
  const expected = Object.fromEntries(uniqueTapes.map(tape => [tape, puzzle.solve(tape)]));
  return {
    id: puzzle.id,
    date: puzzle.date,
    tier: puzzle.tier ?? 'normal',
    title: puzzle.title,
    description: puzzle.description,
    hint: puzzle.hint,
    width: puzzle.width,
    height: puzzle.height,
    start: puzzle.start,
    exit: puzzle.exit,
    walls: Array.isArray(puzzle.walls) ? puzzle.walls : [],
    tools: puzzle.tools,
    extended: Boolean(puzzle.extended),
    binaryOutput: Boolean(puzzle.binaryOutput),
    samples: puzzle.samples,
    cases: puzzle.cases,
    expected,
  };
}

export function hydrateDailyPuzzle(spec) {
  if (!spec || typeof spec !== 'object' || !spec.expected || typeof spec.expected !== 'object') return null;
  if (typeof spec.id !== 'string' || typeof spec.date !== 'string') return null;
  const expected = spec.expected;
  const { tools: _ignoredTools, ...rest } = spec;
  return {
    ...rest,
    extended: true,
    walls: Array.isArray(spec.walls) ? spec.walls : [],
    solve(tape) {
      return Object.hasOwn(expected, tape) ? expected[tape] : null;
    },
  };
}

export function legacyDailyFor(date, options = {}) {
  const day = validDailyDate(date, Boolean(options.allowFuture));
  if (day === null) return null;

  // Walk all 48 contracts before repeating. The date stays part of the save key.
  const variant = (day * 17) % 48;
  const prefixPair = Math.floor(variant / 12);
  const firstPrefix = pairs[Math.floor(prefixPair / 2)];
  const secondPrefix = pairs[2 + (prefixPair % 2)];
  const stampPair = variant % 12;
  const firstStampIndex = Math.floor(stampPair / 3);
  const secondStampIndex = stampPair % 3;
  const firstStamp = pairs[firstStampIndex];
  const secondStamp = pairs[secondStampIndex < firstStampIndex ? secondStampIndex : secondStampIndex + 1];

  return {
    id: 'daily-v1-' + date,
    date,
    title: 'Transfer station',
    description: `Deliver tapes starting with ${firstPrefix} or ${secondPrefix}. Remove that prefix, keep the rest of the tape, and append ${firstStamp} for ${firstPrefix} or ${secondStamp} for ${secondPrefix}. Reject all other tapes.`,
    hint: 'Build a route for each first symbol. A second reader on each route can check the next symbol before the surviving routes add their own stamps.',
    width: 11, height: 9,
    start: { x: 0, y: 4, direction: 0 }, exit: { x: 10, y: 4 },
    samples: [firstPrefix + 'R', secondPrefix + 'BB', pairs.find(pair => pair.startsWith('B') && pair !== firstPrefix) + 'B', '', secondPrefix],
    cases: dailyCases,
    solve(tape) {
      if (tape.startsWith(firstPrefix)) return tape.slice(2) + firstStamp;
      if (tape.startsWith(secondPrefix)) return tape.slice(2) + secondStamp;
      return null;
    },
  };
}
