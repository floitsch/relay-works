// Copyright (C) 2026 Florian Loitsch.

import { allTapes } from './levels.js';

const binaryTapes = [...allTapes(7),
  'BRRBBRBRBRRBRBRB', 'R'.repeat(23), 'B'.repeat(33), 'BR'.repeat(17), 'RBRBBRBRR'.repeat(5)];
const receipts = ['RR', 'RB', 'BR'];

function remainder(tape) {
  let value = 0;
  for (const bit of tape) value = (2 * value + (bit === 'B' ? 1 : 0)) % 3;
  return value;
}

function pack(tape) {
  return 'Y' + [...tape].map(bit => bit === 'B' ? 'GG' : 'YG').join('');
}

function pairCheck(tape) {
  if (tape.length % 2 !== 0) return null;
  let output = '';
  for (let i = 0; i < tape.length; i += 2) output += tape[i] === tape[i + 1] ? 'G' : 'Y';
  return output;
}

function timesTen(tape) {
  let value = 0n;
  for (const bit of tape) value = value * 2n + (bit === 'B' ? 1n : 0n);
  const product = value * 10n;
  if (product === 0n) return 'R';
  return [...product.toString(2)].map(bit => bit === '1' ? 'B' : 'R').join('');
}

const timesTenTapes = [
  ...allTapes(7),
  'BRRBBRBR', 'BBBBBBBB', 'RRRRB', 'BRBRBRBR', 'R'.repeat(10), 'B'.repeat(10),
];

const taggedTapes = binaryTapes.flatMap(tape => [tape, tape + 'G', tape + 'Y']);
const malformedTags = allTapes(3).flatMap(tape =>
  ['GB', 'GR', 'GG', 'GY', 'YB', 'YR', 'YG', 'YY'].map(suffix => tape + suffix));

export const contracts = [
  {
    id: 'framed-signal',
    title: 'Framed signal',
    description: 'Deliver Y followed by the encoded input. Encode every B (blue) as GG and every R (red) as YG, in order. With an empty input, deliver just Y.',
    hint: 'Write the frame marker first. Loop the robot through the B/R reader and put two writers on each branch. The marker reaches the front once the whole input has been encoded.',
    width: 9, height: 7,
    start: { x: 0, y: 3, direction: 0 }, exit: { x: 8, y: 3 },
    extended: true,
    samples: ['', 'B', 'R', 'BRB', 'RRBB'],
    cases: binaryTapes,
    solve: pack,
  },
  {
    id: 'mod-three-receipt',
    title: 'Mod-three receipt',
    description: 'Read the tape as a binary number with B (blue) as 1 and R (red) as 0, most significant bit first. Deliver only its remainder on division by 3. Use RR for 0, RB for 1, and BR for 2. Treat empty as zero.',
    hint: 'Use one reader per remainder. Reading R doubles the remainder, and reading B doubles it and adds 1. Reduce it modulo 3 after each bit. Each empty exit writes its own receipt.',
    width: 11, height: 7,
    start: { x: 0, y: 2, direction: 0 }, exit: { x: 10, y: 3 },
    samples: ['', 'B', 'BR', 'BB', 'RBBB'],
    cases: binaryTapes,
    solve: tape => receipts[remainder(tape)],
  },
  {
    id: 'pair-checksum',
    title: 'Pair checksum',
    description: 'Read the tape in consecutive pairs. Write G for each matching pair and Y for each mismatched pair, preserving pair order. Reject an input with an unpaired final symbol. Deliver empty for empty.',
    hint: 'Let the first reader choose a second reader based on the first symbol. After comparing both symbols, append one checksum symbol and return to the first reader.',
    width: 11, height: 9,
    start: { x: 0, y: 4, direction: 0 }, exit: { x: 10, y: 4 },
    extended: true,
    samples: ['', 'BB', 'RB', 'BRRRBB', 'BBR'],
    cases: binaryTapes,
    solve: pairCheck,
  },
  {
    id: 'tag-audit',
    title: 'Tag audit',
    description: 'Deliver an empty tape if a binary number is followed by a single correct tag. B (blue) is 1 and R (red) is 0. G claims remainder 0 on division by 3, and Y claims remainder 2. Reject a missing, incorrect, or extra tag. An empty number represents zero.',
    hint: 'Use the B/R readers to compute the remainder and the G/Y readers to check the tag. After reading a correct tag, check that neither reader finds another symbol.',
    width: 12, height: 7,
    start: { x: 0, y: 2, direction: 0 }, exit: { x: 11, y: 3 },
    extended: true,
    samples: ['G', 'BBG', 'BRY', 'BY', 'BBGG'],
    cases: [...taggedTapes, ...malformedTags],
    solve(tape) {
      if (!/^[BR]*[GY]$/.test(tape)) return null;
      const tag = tape.at(-1);
      const value = remainder(tape.slice(0, -1));
      return value === (tag === 'G' ? 0 : 2) ? '' : null;
    },
  },
  {
    id: 'times-ten',
    title: 'Multiply by 10',
    description: 'Read the tape as a binary number with B (blue) as 1 and R (red) as 0 (empty = 0). Multiply it by 10! Leading zeros are ignored.',
    hint: 'Since 10x = 2 × (5x), start with a trailing R (0) and peel input bits from right to left while tracking the base-2 carry (0..4) for multiplying by 5—either as G/Y carry markers on the tape or by computing x + 4x.',
    width: 23, height: 20,
    start: { x: 0, y: 0, direction: 0 }, exit: { x: 22, y: 19 },
    extended: true,
    binaryOutput: true,
    samples: ['', 'B', 'BR', 'BB', 'BRB'],
    cases: timesTenTapes,
    solve: timesTen,
  },
].map(contract => ({ ...contract, extended: true, id: 'contract-' + contract.id }));
