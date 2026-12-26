// Copyright (C) 2026 Florian Loitsch.

const BELT_ONLY = ['belt'];
const BR_READ = ['belt', 'reader'];
const BR_WRITE = ['belt', 'reader', 'writeB', 'writeR'];
const GY_WRITE = ['belt', 'reader', 'writeB', 'writeR', 'writeG', 'writeY'];
const FULL_KIT = ['belt', 'reader', 'writeB', 'writeR', 'readerGY', 'writeG', 'writeY'];

export function allBRTapes(maxLength) {
  const tapes = [''];
  let row = [''];
  for (let length = 1; length <= maxLength; length++) {
    row = row.flatMap(tape => [tape + 'B', tape + 'R']);
    tapes.push(...row);
  }
  return tapes;
}

export function countSymbol(tape, symbol) {
  let total = 0;
  for (const ch of tape) if (ch === symbol) total++;
  return total;
}

export function parseBinary(tape) {
  let value = 0n;
  for (const bit of tape) value = (value << 1n) | (bit === 'B' ? 1n : 0n);
  return value;
}

export function formatBinary(value) {
  if (value <= 0n) return 'R';
  return [...value.toString(2)].map(bit => bit === '1' ? 'B' : 'R').join('');
}

const standardCases = [
  ...allBRTapes(6),
  'BRBRBRB', 'RBRBRBR', 'BBBBBBB', 'RRRRRRR',
  'BBRRBBRR', 'BRRBBRRB', 'BBBRRRBBB', 'RRRBBBRRR',
];

const positiveBinaryCases = standardCases.filter(tape => tape.includes('B'));
const evenCases = [
  ...allBRTapes(6).filter(tape => tape.length % 2 === 0),
  'BRRBBRRB', 'BBRRBBRR', 'BRBRBRBR', 'BBBBRRRR', 'BRBBRBRB', 'RBRBBRBR',
];

const greenSplitOperands = allBRTapes(4);
const greenSplitCases = [
  ...greenSplitOperands.flatMap(a =>
    ['', 'R', 'B', 'BR', 'BB', 'RB', 'BRR', 'BRB', 'BBB', 'BRRB'].map(b => a + 'G' + b)),
  'BRBBRGBRBBR', 'BRBBRGBRBBB', 'BBBBBG', 'GBBBBB',
  'BBBBBBGB', 'BGBBBBBB', 'BBBBBBGBBBBBB', 'RRBRGBR', 'BRGRRBR',
];

const definitions = [
  {
    id: 'robotoast',
    title: 'Robotoast!',
    description: 'ACCEPT: Guide every robot from the inlet (top entrance) to the outlet (bottom exit)!',
    hint: 'Each test spawns a robot carrying a color tape at the top inlet. Drag or click south-facing Belt tiles to connect the inlet straight down to the bottom outlet.',
    tools: BELT_ONLY,
    width: 5, height: 5,
    samples: ['BR', 'B', '', 'RBR'],
    cases: allBRTapes(4),
    solve: () => true,
  },
  {
    id: 'robocoffee',
    title: 'Robocoffee!',
    description: 'ACCEPT: If a robot’s tape starts with blue, guide it to the outlet. Otherwise, reject it!',
    hint: 'Place a south-facing B/R reader below the inlet. Route its blue exit to the outlet and leave red and empty open so rejected robots run into an empty cell.',
    tools: BR_READ,
    width: 5, height: 5,
    samples: ['BR', 'RB', 'B', ''],
    cases: standardCases,
    solve: tape => tape.startsWith('B'),
  },
  {
    id: 'robolamp',
    title: 'Robolamp!',
    description: 'ACCEPT: Accept if the robot’s tape has three or more blues!',
    hint: 'Chain three B/R readers that each count one blue symbol. Loop red branches back into a belt feeding that reader (note: the inlet is a one-way hatch, not a belt).',
    tools: BR_READ,
    width: 7, height: 7,
    samples: ['BBB', 'BRBRB', 'BBR', ''],
    cases: standardCases,
    solve: tape => countSymbol(tape, 'B') >= 3,
  },
  {
    id: 'robofish',
    title: 'Robofish!',
    description: 'ACCEPT: Accept if the robot’s tape contains NO red!',
    hint: 'Loop the blue exit of a reader back into a belt before that reader. Send the empty exit to the outlet and leave red open so any red symbol rejects.',
    tools: BR_READ,
    width: 5, height: 5,
    samples: ['BBB', '', 'BR', 'R'],
    cases: standardCases,
    solve: tape => !tape.includes('R'),
  },
  {
    id: 'robobugs',
    title: 'Robobugs!',
    description: 'ACCEPT: if the tape has only alternating colors!',
    hint: 'After reading the first symbol, use one reader that expects red next and another that expects blue next, bouncing between them.',
    tools: BR_READ,
    width: 9, height: 7,
    samples: ['BRBR', 'RBR', '', 'BBR', 'RR'],
    cases: standardCases,
    solve: tape => !/BB|RR/.test(tape),
  },
  {
    id: 'robocats',
    title: 'Robocats!',
    description: 'ACCEPT: if the tape ends with two blues!',
    hint: 'Track how many consecutive blues you have just seen: 0, 1, or at least 2. Any red resets to 0; only the 2+ reader accepts on empty.',
    tools: BR_READ,
    width: 7, height: 9,
    samples: ['RBB', 'BBB', 'BRB', 'B', ''],
    cases: standardCases,
    solve: tape => tape.endsWith('BB'),
  },
  {
    id: 'robobears',
    title: 'Robobears!',
    description: 'ACCEPT: Strings that begin and end with the same color! (Empty tape accepted.)',
    hint: 'Branch once on the first symbol to remember the starting color (sending empty straight to the outlet), then track the most recently read color on each side.',
    tools: BR_READ,
    width: 11, height: 9,
    samples: ['BRB', 'RBR', 'B', '', 'BR'],
    cases: standardCases,
    solve: tape => tape.length === 0 || tape[0] === tape.at(-1),
  },
  {
    id: 'rc-cars',
    title: 'RC Cars!',
    description: 'OUTPUT: The input, but with the first symbol at the end!',
    hint: 'Read the first symbol once, write that same color onto the end of the tape, and head directly to the outlet.',
    tools: BR_WRITE,
    width: 7, height: 7,
    samples: ['BRR', 'RBB', 'B', ''],
    cases: standardCases,
    solve: tape => tape ? tape.slice(1) + tape[0] : '',
  },
  {
    id: 'robocars',
    title: 'Robocars!',
    description: 'OUTPUT: Replace blue with green, and red with yellow!',
    hint: 'A B/R reader passes green and yellow straight through without removing them. Loop blue through a green writer and red through a yellow writer.',
    tools: GY_WRITE,
    width: 7, height: 7,
    samples: ['BRB', 'RR', 'B', ''],
    cases: standardCases,
    solve: tape => [...tape].map(ch => ch === 'B' ? 'G' : 'Y').join(''),
  },
  {
    id: 'robostilts',
    title: 'Robostilts!',
    description: 'OUTPUT: Put a green at the beginning and a yellow at the end!',
    hint: 'Write green first, then copy every blue and red around a B/R reader until green reaches the front. Append yellow on the way out.',
    tools: GY_WRITE,
    width: 7, height: 7,
    samples: ['BR', 'B', '', 'RBR'],
    cases: standardCases,
    solve: tape => 'G' + tape + 'Y',
  },
  {
    id: 'milidogs',
    title: 'Milidogs!',
    description: 'ACCEPT: With blue as 1 and red as 0, accept odd binary strings!',
    hint: 'Binary strings are read most-significant bit first, so odd numbers are simply the ones whose last symbol is blue.',
    tools: BR_READ,
    width: 7, height: 7,
    samples: ['B', 'BRB', 'BR', 'R', ''],
    cases: standardCases,
    solve: tape => (parseBinary(tape) & 1n) === 1n,
  },
  {
    id: 'soldiers',
    title: 'Soldiers!',
    description: 'OUTPUT: With blue as 1 and red as 0, multiply by 8!',
    hint: 'Multiplying a binary number by 8 shifts it left by three bits — just append three reds (zeros) to the end.',
    tools: BR_WRITE,
    binaryOutput: true,
    width: 9, height: 9,
    samples: ['B', 'BRB', 'BB', 'R', ''],
    cases: standardCases,
    solve: tape => formatBinary(parseBinary(tape) * 8n),
  },
  {
    id: 'officers',
    title: 'Officers!',
    description: 'OUTPUT: With blue as 1 and red as 0, add 1 to the binary string!',
    hint: 'Place a yellow carry marker at the end and a green end marker. Bubble yellow left across blues (BY → YR) until RY → B or yellow reaches the front.',
    tools: FULL_KIT,
    binaryOutput: true,
    width: 13, height: 13,
    samples: ['B', 'BR', 'BB', 'BRBB', 'R'],
    cases: [...standardCases, 'BBBBBBBB', 'BRBBBBBB'],
    solve: tape => formatBinary(parseBinary(tape) + 1n),
  },
  {
    id: 'generals',
    title: 'Generals!',
    description: 'OUTPUT: Subtract 1 from the binary string! (Input >= 1)',
    hint: 'Use a yellow borrow marker before green: bubble yellow left across reds (RY → YB) until BY → R resolves the borrow.',
    tools: FULL_KIT,
    binaryOutput: true,
    width: 13, height: 13,
    samples: ['B', 'BR', 'BB', 'BRRR', 'BBRR'],
    cases: [...positiveBinaryCases, 'BRRRRRRR', 'BBRRRRRR'],
    solve: tape => formatBinary(parseBinary(tape) - 1n),
  },
  {
    id: 'robotanks',
    title: 'Robotanks!',
    description: 'ACCEPT: With blue as 1 and red as 0, accept binary strings > 15!',
    hint: 'Ignore any leading reds (zeros). Once you see the first blue (1), the value is greater than 15 if at least four more bits follow.',
    tools: BR_READ,
    width: 9, height: 11,
    samples: ['BRRRR', 'BBBB', 'RRBRRRR', 'BBBBB', 'R'],
    cases: [...standardCases, 'RRRBBBB', 'RRRBRRRR'],
    solve: tape => parseBinary(tape) > 15n,
  },
  {
    id: 'robospies',
    title: 'Robospies!',
    description: 'ACCEPT: With blue as 1 and red as 0, accept natural powers of four!',
    hint: 'Powers of four (1, 4, 16, 64, …) have a single 1 (blue) followed by an even number of 0s (reds), after ignoring any leading reds.',
    tools: BR_READ,
    width: 9, height: 9,
    samples: ['B', 'BRR', 'BRRRR', 'BR', 'BRB'],
    cases: [...standardCases, 'RRBRR', 'BRRRRRR', 'BRRRRR'],
    solve(tape) {
      const value = parseBinary(tape);
      return value >= 1n && (value & (value - 1n)) === 0n && value.toString(2).length % 2 === 1;
    },
  },
  {
    id: 'androids',
    title: 'Androids!',
    description: 'ACCEPT: Some number of blue, then the same number of red!',
    hint: 'In each pass, remove one leading blue, mark the end with green, copy remaining blues, remove one red, and verify only reds remain before green.',
    tools: FULL_KIT,
    width: 11, height: 11,
    samples: ['BBRR', 'BR', '', 'BRBR', 'BBR'],
    cases: [...standardCases, 'BBBBRRRR', 'BBBBBRRRR', 'BBBBRRRRR'],
    solve: tape => /^B*R*$/.test(tape) && countSymbol(tape, 'B') === countSymbol(tape, 'R'),
  },
  {
    id: 'robo-children',
    title: 'Robo-children!',
    description: 'ACCEPT: An equal number of blue and red, in any order!',
    hint: 'Remove the first symbol, mark the end with green, then scan forward to delete one symbol of the opposite color before copying the rest.',
    tools: FULL_KIT,
    width: 11, height: 11,
    samples: ['BRRB', 'BBRR', '', 'BRB', 'R'],
    cases: [...standardCases, 'BRBRRBRB', 'BBBBRRRR', 'BRBRBRB'],
    solve: tape => countSymbol(tape, 'B') === countSymbol(tape, 'R'),
  },
  {
    id: 'police',
    title: 'Police!',
    description: 'OUTPUT: Put a yellow in the middle of the (even-length) string!',
    hint: 'Separate the tape into [remaining middle], [left half], and [right half] using green/yellow markers, peeling one symbol from each end of the middle per cycle.',
    tools: FULL_KIT,
    width: 17, height: 22,
    samples: ['BRRB', 'BB', '', 'BBRRRR'],
    cases: evenCases,
    solve: tape => tape.slice(0, tape.length / 2) + 'Y' + tape.slice(tape.length / 2),
  },
  {
    id: 'judiciary',
    title: 'Judiciary!',
    description: 'ACCEPT: (Even-length) strings that repeat midway through!',
    hint: 'First split the even-length string in half with a marker (as in Police!), then repeatedly compare and remove the first symbol of each half.',
    tools: FULL_KIT,
    width: 17, height: 31,
    samples: ['BRBR', 'BB', '', 'BBRR', 'BRRBBR'],
    cases: [...evenCases, 'BRRBBRRB', 'BBRBBR', 'BBRBBBRB'],
    solve: tape => tape.length % 2 === 0 && tape.slice(0, tape.length / 2) === tape.slice(tape.length / 2),
  },
  {
    id: 'teachers',
    title: 'Teachers!',
    description: 'ACCEPT: X blue, then X red, then X more blue, for any X!',
    hint: 'Accept empty immediately. Otherwise peel one blue from the front, skip blues to consume one red, skip reds to consume one blue, and verify only blues precede your end marker.',
    tools: FULL_KIT,
    width: 13, height: 13,
    samples: ['BRB', 'BBRRBB', '', 'BBRRB', 'BRBRB'],
    cases: [
      ...standardCases,
      'BBBRRRBBB', 'BBBRRRBB', 'BBBRRBBB', 'BBRRRBBB',
      'BBBBRRRRBBBB', 'BRBBRB',
    ],
    solve(tape) {
      const match = /^(B*)(R*)(B*)$/.exec(tape);
      return Boolean(match && match[1].length === match[2].length && match[2].length === match[3].length);
    },
  },
  {
    id: 'politicians',
    title: 'Politicians!',
    description: 'ACCEPT: If there are exactly twice as many blues as red!',
    hint: 'Until the tape is empty, mark the end and run three scan modules in series: delete one red, delete one blue, and delete a second blue.',
    tools: FULL_KIT,
    width: 13, height: 15,
    samples: ['BBR', 'BRB', '', 'BBBRR', 'BR'],
    cases: [
      ...standardCases,
      'BBBBRR', 'BRBBRB', 'RBBBRB', 'BBBRRB', 'BBBBBRR', 'BBBRRRBBB',
    ],
    solve: tape => countSymbol(tape, 'B') === 2 * countSymbol(tape, 'R'),
  },
  {
    id: 'academics',
    title: 'Academics!',
    description: 'OUTPUT: Reverse the input string!',
    hint: 'Mark the boundary between the remaining input and the reversed output. Repeatedly pluck the last symbol of the input and append it to the output.',
    tools: FULL_KIT,
    width: 17, height: 15,
    samples: ['BRR', 'BBRB', 'B', ''],
    cases: standardCases,
    solve: tape => [...tape].reverse().join(''),
  },
  {
    id: 'engineers',
    title: 'Engineers!',
    description: 'ACCEPT: Perfectly symmetrical strings!',
    hint: 'Read the first symbol, mark the end, and pluck the last symbol to check that it matches. Accept if the tape has zero or one symbol left.',
    tools: FULL_KIT,
    width: 15, height: 13,
    samples: ['BRRB', 'BRB', '', 'B', 'BRBR'],
    cases: [...standardCases, 'BBRRBB', 'BRBBRB', 'BBRBRBB', 'BBRBBRBB'],
    solve: tape => tape === [...tape].reverse().join(''),
  },
  {
    id: 'roborockets',
    title: 'Roborockets!',
    description: 'OUTPUT: Swap blue for red, and red for blue!',
    hint: 'Write a green end marker, loop through a B/R reader writing red for blue and blue for red, then strip the green marker with a G/Y reader.',
    tools: FULL_KIT,
    width: 9, height: 9,
    samples: ['BRB', 'BBR', '', 'R'],
    cases: standardCases,
    solve: tape => [...tape].map(ch => ch === 'B' ? 'R' : 'B').join(''),
  },
  {
    id: 'roboplanes',
    title: 'Roboplanes!',
    description: 'OUTPUT: All of the blue, but none of the red!',
    hint: 'Mark the end with green. Copy every blue back onto the tape, discard every red without writing, then remove the green marker.',
    tools: FULL_KIT,
    width: 9, height: 9,
    samples: ['BRBR', 'RRR', 'BBB', ''],
    cases: standardCases,
    solve: tape => [...tape].filter(ch => ch === 'B').join(''),
  },
  {
    id: 'rocket-planes',
    title: 'Rocket Planes!',
    description: 'OUTPUT: The input, but with all blues moved to the front!',
    hint: 'Mark the end of the unsorted prefix with yellow. Repeatedly scan the prefix to pull one red to the back until only blues remain before yellow.',
    tools: FULL_KIT,
    width: 11, height: 11,
    samples: ['RBRB', 'RRBB', 'BR', ''],
    cases: standardCases,
    solve: tape => 'B'.repeat(countSymbol(tape, 'B')) + 'R'.repeat(countSymbol(tape, 'R')),
  },
  {
    id: 'robomecha',
    title: 'Robomecha!',
    description: 'OUTPUT: The input, but with the last symbol moved to the front!',
    hint: 'Hold one symbol in memory as you copy the rest to pluck the final symbol, then place a green marker before it and rotate the remaining tape behind it.',
    tools: FULL_KIT,
    width: 15, height: 13,
    samples: ['BRR', 'RBB', 'B', ''],
    cases: standardCases,
    solve: tape => tape ? tape.at(-1) + tape.slice(0, -1) : '',
  },
  {
    id: 'seraphim',
    title: 'Seraphim!',
    description: 'ACCEPT: Two identical strings, separated by a green!',
    hint: 'Append yellow to mark the end of the second string. In each cycle, remove the first symbol before green and verify the first symbol after green matches.',
    tools: FULL_KIT,
    width: 13, height: 13,
    samples: ['BRGBR', 'G', 'BGB', 'BRGBB', 'BG'],
    cases: greenSplitCases,
    solve(tape) {
      const parts = tape.split('G');
      return parts.length === 2 && parts[0] === parts[1];
    },
  },
  {
    id: 'ophanim',
    title: 'Ophanim!',
    description: 'ACCEPT: Read the tape as two numbers, A and B, split by a green: accept if A > B!',
    hint: 'Strip leading reds from both numbers first. Compare their leading bits while tied; once one bit wins, compare the remaining lengths of A and B.',
    tools: FULL_KIT,
    width: 19, height: 30,
    samples: ['BRGB', 'BGB', 'BBGBR', 'BG', 'GB'],
    cases: greenSplitCases,
    solve(tape) {
      const [a, b] = tape.split('G');
      return parseBinary(a) > parseBinary(b);
    },
  },
  {
    id: 'metatron',
    title: 'Metatron!',
    description: 'OUTPUT: Read the tape as two numbers, A and B, split by a green: output A + B!',
    hint: 'Keep A, B, and the growing sum separated by markers (using single vs double markers to store the carry), and add the last bits of A and B each cycle.',
    tools: FULL_KIT,
    binaryOutput: true,
    width: 27, height: 30,
    samples: ['BGB', 'BRBGBB', 'BBGB', 'G', 'BRRG'],
    cases: greenSplitCases,
    solve(tape) {
      const [a, b] = tape.split('G');
      return formatBinary(parseBinary(a) + parseBinary(b));
    },
  },
];

export const campaign = definitions.map((level, index) => ({
  ...level,
  number: index + 1,
  extended: level.tools.includes('readerGY') || level.tools.includes('writeG') || level.tools.includes('writeY'),
  start: { x: Math.floor(level.width / 2), y: 0, direction: 1 },
  exit: { x: Math.floor(level.width / 2), y: level.height - 1 },
}));
