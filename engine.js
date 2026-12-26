// Copyright (C) 2026 Florian Loitsch.

export const readerSymbols = { reader: 'BR', readerGY: 'GY' };
const writerSymbols = { writeB: 'B', writeR: 'R', writeG: 'G', writeY: 'Y' };
export const tiles = ['belt', ...Object.keys(readerSymbols), ...Object.keys(writerSymbols)];
export const directions = ['east', 'south', 'west', 'north'];
export const deltas = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const asciiArrows = ['>', 'v', '<', '^'];
const tileCodes = { belt: '', reader: 'Q', readerGY: 'S', ...writerSymbols };
const mirroredReaderCodes = { reader: 'q', readerGY: 's' };

export function cellIndex(level, x, y) {
  return y * level.width + x;
}

export function portAt(level, x, y) {
  return [level.start, level.exit].find(port => port.x === x && port.y === y);
}

export function wallAt(level, x, y) {
  return Array.isArray(level.walls) && level.walls.some(wall => wall.x === x && wall.y === y);
}

export function allowsTile(level, kind) {
  if (!tiles.includes(kind)) return false;
  if (Array.isArray(level.tools)) return level.tools.includes(kind);
  if (!level.extended && (kind === 'readerGY' || kind === 'writeG' || kind === 'writeY')) return false;
  return true;
}

export function emptyBoard(level) {
  return Array(level.width * level.height).fill(null);
}

export function readBoard(level, saved) {
  const board = emptyBoard(level);
  if (!Array.isArray(saved) || saved.length !== board.length) return board;
  return board.map((_, index) => {
    const tile = saved[index];
    const x = index % level.width;
    const y = Math.floor(index / level.width);
    if (!tile || portAt(level, x, y) || wallAt(level, x, y) || !allowsTile(level, tile.kind) ||
        !Number.isInteger(tile.direction) || !directions[tile.direction]) return null;
    const part = { kind: tile.kind, direction: tile.direction };
    if (readerSymbols[tile.kind] && tile.mirrored === true) part.mirrored = true;
    return part;
  });
}

export function readerDirection(facing, symbol, mirrored = false, symbols = 'BR') {
  const turn = symbol === symbols[0] ? -1 : symbol === symbols[1] ? 1 : 0;
  return (facing + (mirrored ? -turn : turn) + 4) % 4;
}

export function formatBoard(level, board) {
  const columns = Array.from({ length: level.width }, (_, x) => String(x + 1).padStart(3));
  const rows = Array.from({ length: level.height }, (_, y) => {
    const cells = columns.map((_, x) => {
      const port = portAt(level, x, y);
      if (port === level.start) return 'I' + asciiArrows[port.direction];
      if (port === level.exit) return 'O';
      if (wallAt(level, x, y)) return '#';
      const tile = board[cellIndex(level, x, y)];
      if (!tile) return '.';
      const code = (tile.mirrored && mirroredReaderCodes[tile.kind]) || tileCodes[tile.kind];
      return code + asciiArrows[tile.direction];
    });
    return String(y + 1).padStart(2) + ' ' + cells.map(cell => cell.padStart(3)).join('');
  });
  return [
    '   ' + columns.join(''),
    ...rows,
    '',
    'I = inlet, O = outlet, . = gap, bare arrow = belt' + (level.walls?.length ? ', # = wall' : ''),
    'Q/q = B/R reader (normal/mirrored), S/s = G/Y reader (normal/mirrored)',
    'B/R/G/Y = writer, readers pass unmatched or empty tapes straight',
  ].join('\n');
}

export function startRun(level, board, input) {
  let { x, y } = level.start;
  let tape = input;
  let steps = 0;
  let status = 'running';
  const visited = new Set();

  function step() {
    if (status !== 'running') return;
    if (steps >= 50_000 || tape.length > 256) {
      status = 'limit';
      return;
    }
    const key = `${x},${y}:${tape}`;
    if (visited.has(key)) {
      status = 'loop';
      return;
    }
    visited.add(key);
    const isStart = x === level.start.x && y === level.start.y;
    const tile = isStart && steps === 0
      ? { kind: 'belt', direction: level.start.direction }
      : board[cellIndex(level, x, y)];
    if (!tile) {
      status = 'reject';
      return;
    }

    let direction = tile.direction;
    let symbol = '';
    const symbols = readerSymbols[tile.kind];
    if (symbols && tape && symbols.includes(tape[0])) {
      symbol = tape[0];
      direction = readerDirection(direction, symbol, tile.mirrored, symbols);
      tape = tape.slice(1);
    } else if (writerSymbols[tile.kind]) {
      symbol = writerSymbols[tile.kind];
      tape += symbol;
    }

    const [dx, dy] = deltas[direction];
    x += dx;
    y += dy;
    steps++;
    if (x === level.exit.x && y === level.exit.y) {
      status = 'accept';
    } else if (x < 0 || y < 0 || x >= level.width || y >= level.height ||
               !board[cellIndex(level, x, y)]) {
      status = 'reject';
    }
    return { kind: tile.kind, direction, symbol };
  }

  return {
    get state() { return { x, y, tape, steps, status }; },
    step,
    finish() {
      while (status === 'running') step();
      return this.state;
    },
  };
}

export function canonicalBinary(tape) {
  if (typeof tape !== 'string' || !/^[BR]*$/.test(tape)) return null;
  return tape.replace(/^R+/, '') || 'R';
}

export function checkCase(level, board, input) {
  const expected = level.solve(input);
  const actual = startRun(level, board, input).finish();
  let passed;
  if (typeof expected === 'boolean') {
    passed = expected ? actual.status === 'accept' : actual.status === 'reject';
  } else if (expected === null) {
    passed = actual.status === 'reject';
  } else if (level.binaryOutput) {
    passed = actual.status === 'accept' && canonicalBinary(actual.tape) === canonicalBinary(expected);
  } else {
    passed = actual.status === 'accept' && actual.tape === expected;
  }
  return { input, expected, actual, passed };
}

export function verify(level, board) {
  const results = [...new Set([...level.samples, ...level.cases])].map(input =>
    checkCase(level, board, input));
  return { results, passed: results.every(result => result.passed) };
}
