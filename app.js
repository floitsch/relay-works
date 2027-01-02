// Copyright (C) 2026 Florian Loitsch.

import {
  allowsTile, cellIndex, deltas, directions, emptyBoard, formatBoard, portAt, readBoard, readerDirection,
  readerSymbols, startRun, verify, wallAt,
} from './engine.js';
import { campaign } from './campaign.js';
import { challengeFor } from './challenges.js';
import { contracts } from './contracts.js';
import { hydrateDailyPuzzle, utcDate, validDailyDate, workshop } from './levels.js';

const els = Object.fromEntries([...document.querySelectorAll('[id]')].map(element => [element.id, element]));
const boardElement = els.board;
const robot = document.createElement('div');
robot.className = 'robot-marker';
robot.setAttribute('aria-hidden', 'true');
const arrows = ['→', '↓', '←', '↑'];
const tools = [
  { kind: 'belt', label: 'Belt', detail: 'Move forward', mark: '➜' },
  { kind: 'reader', label: 'B/R reader', detail: 'Read blue or red and route', mark: '↥' },
  { kind: 'writeB', label: 'Blue writer', detail: 'Append B (blue)', mark: 'B' },
  { kind: 'writeR', label: 'Red writer', detail: 'Append R (red)', mark: 'R' },
  { kind: 'readerGY', label: 'G/Y reader', detail: 'Read green or yellow and route', mark: '↥' },
  { kind: 'writeG', label: 'Green writer', detail: 'Append G (green)', mark: 'G' },
  { kind: 'writeY', label: 'Yellow writer', detail: 'Append Y (yellow)', mark: 'Y' },
  { kind: 'erase', label: 'Eraser', detail: 'Remove a part', mark: '×' },
  { kind: 'select', label: 'Select', detail: 'Choose a tile', mark: '□' },
];
const toolByKind = Object.fromEntries(tools.map(tool => [tool.kind, tool]));
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });

const autoGuideLevels = new Set(['robotoast', 'robocoffee', 'robolamp', 'rc-cars', 'robocars', 'officers']);
const speeds = [
  { label: '1×', ms: 170, maxAnim: 60 },
  { label: '4×', ms: 45, maxAnim: 150 },
];
const wasdDirections = { w: 3, d: 0, s: 1, a: 2 };

let progress = loadProgress();
let speedIndex = Number.isInteger(progress._speed) && speeds[progress._speed] ? progress._speed : 0;
let level;
let board;
let history = [];
let redoHistory = [];
let tool = 'belt';
let direction = 0;
let mirrored = false;
let buttons = [];
let focused = 0;
let selection = null;
let clipboard = null;
let stampActive = false;
let hoveredCell = null;
let previewCells = [];
let previousRobot = null;
let drawing = null;
let aiming = null;
let erasing = null;
let marquee = null;
let blockDrag = null;
let paletteDrag = null;
let tileDrag = null;
let dropTarget = null;
let lastPointerPos = null;
let shiftHeld = false;
let overwriteHeld = false;
let handledPointerClick = false;
let handledContextErase = false;
let hoverTarget = null;
let hoverTimer = null;
let input;
let run;
let playback = null;
let verification = null;
let failure = null;
let copyRequest = 0;
let routeRequest = 0;
let leaderboardRequest = 0;
let latestLeaderboard = null;
let boardZoom = 1;
let boardPanX = 0;
let boardPanY = 0;
const activeTouches = new Map();
let multiTouch = null;
let lastTouchEdit = null;
let holdTimer = null;
let holdPointerId = null;
let morphIndex = null;

function ensurePlayerId() {
  if (typeof progress._playerId === 'string' && /^[0-9a-f]{32}$/.test(progress._playerId)) {
    return progress._playerId;
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  progress._playerId = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  saveProgress();
  return progress._playerId;
}

function loadProgress() {
  try {
    const saved = JSON.parse(localStorage.getItem('relay-works-v2'));
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) return saved;
  } catch {
    // The circuit is still playable if storage is unavailable.
  }
  return {};
}

function saveProgress() {
  try {
    localStorage.setItem('relay-works-v2', JSON.stringify(progress));
  } catch {
    // Keep progress in memory for the current page.
  }
}

const DAILY_CACHE_KEY = 'relay-works-daily-cache-v1';

function readDailyCache() {
  try {
    const saved = JSON.parse(localStorage.getItem(DAILY_CACHE_KEY));
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) return saved;
  } catch {
    // Ignore storage errors.
  }
  return {};
}

function getCachedDaily(date, tier) {
  const cache = readDailyCache();
  return hydrateDailyPuzzle(cache[`${tier}:${date}`]);
}

function saveCachedDaily(spec) {
  if (!spec?.date || !spec?.tier) return;
  try {
    const cache = readDailyCache();
    const key = `${spec.tier}:${spec.date}`;
    delete cache[key];
    cache[key] = spec;
    const keys = Object.keys(cache);
    while (keys.length > 24) {
      delete cache[keys.shift()];
    }
    localStorage.setItem(DAILY_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Ignore quota errors; the puzzle is already hydrated in memory.
  }
}

function availableTools() {
  return tools.filter(definition =>
    definition.kind === 'erase' || definition.kind === 'select' || allowsTile(level, definition.kind));
}

function button(label, className) {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = className;
  element.textContent = label;
  return element;
}

function dailyHref(date, tier = 'normal') {
  return tier === 'difficult' ? `?daily=${date}&tier=difficult` : '?daily=' + date;
}

function isBlocked(x, y) {
  return Boolean(portAt(level, x, y) || wallAt(level, x, y));
}

function challengeHref(difficulty, seed = '00000000') {
  return '?challenge=' + difficulty + '&seed=' + seed;
}

function contractHref(puzzle) {
  return '?puzzle=' + puzzle.id;
}

function campaignHref(puzzle) {
  return puzzle === campaign[0] ? './' : '?level=' + puzzle.id;
}

function workshopHref(puzzle) {
  return '?workshop=' + puzzle.id;
}

function puzzleHref(puzzle) {
  if (campaign.includes(puzzle)) return campaignHref(puzzle);
  if (workshop.includes(puzzle)) return workshopHref(puzzle);
  return contractHref(puzzle);
}

function nextPuzzle() {
  const sequence = campaign.includes(level) ? campaign : workshop.includes(level) ? workshop : contracts;
  const index = sequence.indexOf(level);
  return index < 0 ? null : sequence[index + 1];
}

function route() {
  const url = new URL(location.href);
  if (url.searchParams.has('daily')) {
    const rawDaily = url.searchParams.get('daily');
    const tier = (url.searchParams.get('tier') === 'difficult' || rawDaily === 'difficult') ? 'difficult' : 'normal';
    const valid = validDailyDate(rawDaily) !== null;
    const date = valid ? rawDaily : utcDate();
    if (rawDaily && rawDaily !== 'difficult' && !valid) {
      window.history?.replaceState?.(null, '', dailyHref(date, tier));
    }
    return { kind: 'daily', date, tier };
  }
  const contract = contracts.find(puzzle => puzzle.id === url.searchParams.get('puzzle'));
  if (contract) return contract;
  if (url.searchParams.has('challenge')) {
    const difficulty = url.searchParams.get('challenge');
    return challengeFor(difficulty, url.searchParams.get('seed')) ??
      challengeFor(difficulty, '00000000') ?? challengeFor('standard', '00000000');
  }
  if (url.searchParams.has('workshop')) {
    return workshop.find(puzzle => puzzle.id === url.searchParams.get('workshop')) ?? workshop[0];
  }
  const param = url.searchParams.get('level');
  if (param) {
    return campaign.find(puzzle => puzzle.id === param || String(puzzle.number) === param) ??
      workshop.find(puzzle => puzzle.id === param) ?? campaign[0];
  }
  return campaign[0];
}

async function openRoute(target) {
  const reqId = ++routeRequest;
  if (target?.kind !== 'daily') {
    openLevel(target);
    return;
  }

  const cached = getCachedDaily(target.date, target.tier);
  if (cached) {
    openLevel(cached);
    return;
  }

  for (const id of ['campaign-tab', 'workshop-tab', 'challenges-tab', 'daily-tab']) {
    els[id].classList.toggle('active', id === 'daily-tab');
    els[id].setAttribute('aria-current', id === 'daily-tab' ? 'page' : 'false');
  }
  const tierLabel = target.tier === 'difficult' ? 'Difficult' : 'Normal';
  els['mission-context'].textContent = `Daily challenge (${tierLabel}) · Loading…`;
  els['mission-title'].textContent = 'Loading daily challenge…';
  els['mission-description'].textContent = 'Fetching today’s frozen puzzle from the server…';

  if (typeof fetch !== 'function') {
    els['mission-title'].textContent = 'Daily challenge unavailable offline';
    els['mission-description'].textContent = 'Connect to the internet to load this daily puzzle.';
    return;
  }

  try {
    let response = await fetch(
      '/api/daily?date=' + encodeURIComponent(target.date) + '&tier=' + encodeURIComponent(target.tier),
    );
    let data = await response.json();
    if (!response.ok && data?.today && data.today !== target.date) {
      response = await fetch('/api/daily?tier=' + encodeURIComponent(target.tier));
      data = await response.json();
    }
    if (reqId !== routeRequest) return;
    if (!response.ok || !data?.puzzle) {
      throw new Error(data?.error || 'Could not load daily puzzle.');
    }
    const hydrated = hydrateDailyPuzzle(data.puzzle);
    if (!hydrated) throw new Error('Invalid daily puzzle payload.');
    saveCachedDaily(data.puzzle);
    if (hydrated.date !== target.date) {
      window.history?.replaceState?.(null, '', dailyHref(hydrated.date, hydrated.tier));
    }
    openLevel(hydrated);
  } catch (error) {
    if (reqId !== routeRequest) return;
    els['mission-title'].textContent = 'Could not load daily challenge';
    els['mission-description'].textContent = error?.message || 'Check your connection and try again.';
  }
}

function navigate(href) {
  window.history.pushState(null, '', href);
  openRoute(route());
}

async function copyPuzzleLink(targetButton, href) {
  const puzzle = level;
  const url = new URL(href, location.href).href;
  try {
    await navigator.clipboard.writeText(url);
    if (puzzle === level) targetButton.textContent = 'Link copied';
  } catch {
    if (puzzle === level) setResult(url);
  }
}

function followLink(event, href) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  navigate(href);
}

function openLevel(puzzle) {
  stopPlayback();
  copyRequest++;
  hideTip();
  hideCursorBadge();
  closeMorphMenu();
  cancelHold();
  activeTouches.clear();
  multiTouch = null;
  lastTouchEdit = null;
  resetBoardZoom();
  hoveredCell = null;
  previewCells = [];
  selection = null;
  stampActive = false;
  cancelDrag(false);
  verification = null;
  failure = null;
  previousRobot = null;
  latestLeaderboard = null;

  level = puzzle;
  progress[level.id] ??= {};
  if (level.date && !Number.isFinite(progress[level.id].startedAt)) {
    progress[level.id].startedAt = Date.now();
    saveProgress();
  }

  board = readBoard(level, progress[level.id].board);
  history = [];
  redoHistory = [];
  tool = 'belt';
  direction = level.start.direction;
  mirrored = false;
  input = level.samples[0];
  const [dx, dy] = deltas[level.start.direction];
  const focusX = Math.min(level.width - 1, Math.max(0, level.start.x + dx));
  const focusY = Math.min(level.height - 1, Math.max(0, level.start.y + dy));
  focused = cellIndex(level, focusX, focusY);
  const isCampaign = campaign.includes(level);
  const isWorkshop = workshop.includes(level);
  const isContract = contracts.includes(level);
  document.title = level.title + ' · Relay Works';
  els['mission-context'].textContent = level.date
    ? `Daily challenge (${level.tier === 'difficult' ? 'Difficult' : 'Normal'}) · ` +
      dateFormat.format(new Date(level.date + 'T00:00:00Z'))
    : isCampaign ? 'Campaign · Level ' + (campaign.indexOf(level) + 1) + ' of ' + campaign.length
      : isWorkshop ? 'Workshop · Puzzle ' + (workshop.indexOf(level) + 1) + ' of ' + workshop.length
        : isContract ? 'Challenge · Puzzle ' + (contracts.indexOf(level) + 1) + ' of ' + contracts.length
          : 'Challenge · ' + level.difficulty;
  els['mission-title'].textContent = level.title;
  els['mission-description'].textContent = level.description;
  els.dimensions.textContent = level.width + ' × ' + level.height;
  els['daily-meta'].hidden = !level.date;
  els['wall-legend'].hidden = !(level.walls?.length > 0);
  renderDailyTiers();
  els['level-nav'].hidden = !(isCampaign || isWorkshop);
  els['challenge-controls'].hidden = !(level.difficulty || isContract);
  els['challenge-puzzle'].value = isContract ? level.id : '';
  for (const id of ['difficulty-label', 'difficulty', 'new-challenge']) {
    els[id].hidden = !level.difficulty;
  }
  if (level.difficulty) els.difficulty.value = level.difficulty;
  els['copy-challenge'].textContent = 'Copy puzzle link';
  els['hint-text'].textContent = level.hint;
  els['hint-text'].hidden = true;
  els.hint.setAttribute('aria-expanded', 'false');
  els['board-export'].hidden = true;
  els['copy-board'].textContent = 'Copy board';
  els['copy-status'].textContent = '';
  els.share.textContent = progress[level.id]?.completedAt ? 'Share result' : 'Share daily';
  els['share-result'].textContent = 'Share result';
  const activeTab = isCampaign ? 'campaign-tab'
    : isWorkshop ? 'workshop-tab'
      : level.date ? 'daily-tab' : 'challenges-tab';
  for (const id of ['campaign-tab', 'workshop-tab', 'challenges-tab', 'daily-tab']) {
    els[id].classList.toggle('active', id === activeTab);
    els[id].setAttribute('aria-current', id === activeTab ? 'page' : 'false');
  }
  renderLevelNav();
  renderGuide(autoGuideLevels.has(level.id) && !progress[level.id]?.completedAt && !progress._guideDismissed);
  buildBoard();
  renderTools();
  resetRun();
  renderCases();
  renderTimer();
  loadLeaderboard();
}

function guideParagraph(...parts) {
  const p = document.createElement('p');
  for (const entry of parts) {
    if (Array.isArray(entry)) {
      const el = document.createElement(entry[0]);
      el.textContent = entry[1];
      p.append(el);
    } else {
      p.append(entry);
    }
  }
  return p;
}

function setGuideOpen(open) {
  els['guide-panel'].hidden = !open;
  els['guide-toggle'].setAttribute('aria-expanded', String(open));
}

function renderGuide(open = false) {
  const lines = [];
  if (level.id === 'robotoast') {
    lines.push(
      guideParagraph('Each test spawns a ', ['strong', 'robot'], ' at the top ', ['strong', 'Inlet'], ' carrying a color ', ['strong', 'tape'], ' (like B R).'),
      guideParagraph('Drag ', ['strong', 'Belt'], ' from Parts onto the board — or click & drag straight down from below the inlet to the ', ['strong', 'Outlet'], ' — then press ', ['strong', '✓ Run tests'], ' (', ['kbd', 'T'], ') to check all cases or ', ['strong', '▶ Watch'], ' (', ['kbd', 'Space'], ') to animate a tape.'),
    );
  } else if (level.id === 'robocoffee') {
    lines.push(
      guideParagraph('A ', ['strong', 'B/R reader'], ' inspects and removes the ', ['strong', 'first (leftmost)'], ' symbol of the robot’s tape to choose one of three exits (empty tapes go straight).'),
      guideParagraph('In ', ['strong', 'ACCEPT'], ' puzzles, route valid robots to the ', ['strong', 'Outlet'], ' and leave invalid exits open so rejected robots step onto an empty cell.'),
    );
  } else if (level.id === 'robolamp') {
    lines.push(
      guideParagraph('To ignore a color (like Red), route that exit onto a ', ['strong', 'Belt'], ' that pushes the robot back into the same reader.'),
      guideParagraph('Watch out: the ', ['strong', 'Inlet'], ' is a one-way spawn hatch, not a belt — sending a robot back into the inlet rejects it!'),
    );
  } else if (level.id === 'rc-cars') {
    lines.push(
      guideParagraph('In ', ['strong', 'OUTPUT'], ' puzzles, every robot must reach the ', ['strong', 'Outlet'], ' carrying the required output tape.'),
      guideParagraph('A ', ['strong', 'Writer'], ' appends its symbol to the ', ['strong', 'right end'], ' of the tape, while readers always consume from the ', ['strong', 'left front'], '.'),
    );
  } else if (level.id === 'robocars') {
    lines.push(
      guideParagraph('A ', ['strong', 'B/R reader'], ' only consumes Blue and Red — if the front symbol is ', ['strong', 'Green (G)'], ' or ', ['strong', 'Yellow (Y)'], ', it passes straight through untouched!'),
      guideParagraph('That makes Green and Yellow handy end-of-tape markers for multi-pass loops.'),
    );
  } else if (level.id === 'officers') {
    lines.push(
      guideParagraph('You now have the ', ['strong', 'G/Y reader'], ': it removes Green or Yellow from the front while passing Blue and Red straight through.'),
    );
  } else {
    const isAccept = typeof level.solve(level.samples[0]) === 'boolean';
    lines.push(
      guideParagraph('Each test spawns a ', ['strong', 'robot'], ' carrying a color ', ['strong', 'tape'], ' at the ', ['strong', 'Inlet'], ' (one-way spawn hatch). ',
        isAccept
          ? 'Route matching robots to the Outlet and send non-matching ones into an empty cell to reject.'
          : 'Rewrite the tape and deliver the expected output to the Outlet.'),
      guideParagraph(['strong', 'Readers'], ' remove from the left front; ', ['strong', 'Writers'], ' append to the right end. Drag parts from Parts, drag across empty cells to draw belt paths, or drag placed tiles to move them. Shortcuts: ',
        ['kbd', 'R'], ' rotate, ', ['kbd', 'F'], ' mirror, ', ['kbd', 'Z'], ' undo, ', ['kbd', 'Y'], ' redo.'),
    );
  }
  els['guide-content'].replaceChildren(...lines);
  setGuideOpen(open);
}

function renderDailyTiers() {
  if (!level?.date) return;
  for (const [tier, id, label] of [
    ['normal', 'daily-normal', 'Normal'],
    ['difficult', 'daily-difficult', 'Difficult'],
  ]) {
    const link = els[id];
    const tierId = level.id.replace(/-(normal|difficult)-/, `-${tier}-`);
    const solved = Boolean(progress[tierId]?.completedAt);
    const active = (level.tier ?? 'normal') === tier;
    link.href = dailyHref(level.date, tier);
    link.textContent = solved ? '✓ ' + label : label;
    link.classList.toggle('active', active);
    link.classList.toggle('solved', solved);
    link.setAttribute('aria-current', active ? 'page' : 'false');
  }
}

function renderLevelNav() {
  const sequence = campaign.includes(level) ? campaign : workshop.includes(level) ? workshop : null;
  if (!sequence) return;
  const isCampaign = sequence === campaign;
  els['level-nav'].setAttribute('aria-label', isCampaign ? 'Campaign levels' : 'Workshop levels');
  els['level-nav'].replaceChildren(...sequence.map((puzzle, index) => {
    const link = document.createElement('a');
    const solved = Boolean(progress[puzzle.id]?.completedAt);
    link.href = puzzleHref(puzzle);
    link.textContent = isCampaign ? String(index + 1) : (solved ? '✓' : String(index + 1));
    link.classList.toggle('solved', solved);
    const label = (index + 1) + '. ' + puzzle.title + (solved ? ', solved' : '');
    link.setAttribute('aria-label', label);
    link.title = label;
    if (level === puzzle) link.setAttribute('aria-current', 'page');
    link.addEventListener('click', event => followLink(event, link.href));
    return link;
  }));
  els['level-nav'].querySelector('[aria-current="page"]')?.scrollIntoView?.({ inline: 'center', block: 'nearest' });
}

function mark(kind, angle = 0, flipped = false) {
  const element = document.createElement('span');
  element.className = 'part ' + kind;
  element.setAttribute('aria-hidden', 'true');
  const symbols = readerSymbols[kind];
  if (symbols) {
    element.classList.add('reader');
    const upper = symbols[flipped ? 1 : 0];
    const lower = symbols[flipped ? 0 : 1];
    for (const [label, className] of [
      [upper, 'reader-label upper symbol-' + upper], ['↑', 'reader-exit upper symbol-' + upper],
      ['→', 'straight'], ['↓', 'reader-exit lower symbol-' + lower],
      [lower, 'reader-label lower symbol-' + lower],
    ]) {
      const port = document.createElement('span');
      port.className = className;
      port.textContent = label;
      element.append(port);
    }
  } else {
    element.textContent = toolByKind[kind].mark;
    if (kind.startsWith('write')) {
      element.classList.add('writer');
      const arrow = document.createElement('span');
      arrow.textContent = '›';
      element.append(arrow);
    }
  }
  element.style.setProperty('--rotation', angle * 90 + 'deg');
  return element;
}

function readerExits(kind, facing, flipped) {
  const symbols = readerSymbols[kind];
  return [...symbols, ''].map(symbol => ({
    symbol,
    label: symbol || (level.extended ? 'Other or empty' : 'Empty'),
    exit: readerDirection(facing, symbol, flipped, symbols),
  }));
}

function buildBoard() {
  boardElement.style.setProperty('--cols', level.width);
  buttons = board.map((_, index) => {
    const cell = button('', 'cell');
    cell.dataset.index = index;
    cell.tabIndex = index === focused ? 0 : -1;
    return cell;
  });
  boardElement.replaceChildren(...buttons, robot);
  for (const index of board.keys()) renderCell(index, false);
  for (const index of board.keys()) renderConnectionsFor(index);
}

function cellExits(x, y) {
  if (x < 0 || y < 0 || x >= level.width || y >= level.height) return [];
  const port = portAt(level, x, y);
  if (port === level.start) return [{ dir: level.start.direction, sym: '', kind: 'inlet' }];
  if (port === level.exit || wallAt(level, x, y)) return [];
  const tile = board[cellIndex(level, x, y)];
  if (!tile) return [];
  if (readerSymbols[tile.kind]) {
    return readerExits(tile.kind, tile.direction, tile.mirrored).map(({ symbol, exit }) => ({
      dir: exit,
      sym: symbol,
      kind: 'reader',
    }));
  }
  return [{ dir: tile.direction, sym: '', kind: tile.kind }];
}

function exitRelation(x, y, exit) {
  const nx = x + deltas[exit.dir][0];
  const ny = y + deltas[exit.dir][1];
  if (nx < 0 || ny < 0 || nx >= level.width || ny >= level.height) return null;
  if (wallAt(level, nx, ny)) return null;
  const nPort = portAt(level, nx, ny);
  if (nPort === level.exit) return 'connected';
  if (nPort === level.start) {
    return exit.kind === 'belt' || exit.kind.startsWith('write') ? 'clash' : null;
  }
  const nTile = board[cellIndex(level, nx, ny)];
  if (!nTile) return null;
  if (exit.kind === 'belt' && nTile.kind === 'belt' && nTile.direction === ((exit.dir + 2) & 3)) {
    return 'clash';
  }
  return 'connected';
}

function removeChildNode(parent, node) {
  if (node.remove) {
    node.remove();
  } else if (parent?.children) {
    const i = parent.children.indexOf(node);
    if (i >= 0) parent.children.splice(i, 1);
  }
}

function renderConnectionsFor(index) {
  const cell = buttons[index];
  if (!cell) return;
  for (const old of [...cell.querySelectorAll('.edge-stub')]) removeChildNode(cell, old);
  cell.classList.remove('has-clash');

  const x = index % level.width;
  const y = Math.floor(index / level.width);
  const port = portAt(level, x, y);
  const tile = board[index];
  // Empty cells & walls stay cleanly empty (no stubs).
  if (!port && !tile) return;

  let hasClash = false;
  const outSides = new Set();
  for (const exit of cellExits(x, y)) {
    const rel = exitRelation(x, y, exit);
    if (!rel) continue;
    outSides.add(exit.dir);
    const stub = document.createElement('span');
    stub.className = 'edge-stub ' + (rel === 'clash' ? 'clash' : 'out') + ' dir-' + exit.dir +
      (rel === 'connected' && exit.sym ? ' sym-' + exit.sym : '');
    stub.setAttribute('aria-hidden', 'true');
    cell.append(stub);
    if (rel === 'clash') hasClash = true;
  }

  // Incoming connectors on placed tiles & outlet (never on the one-way inlet).
  if (port !== level.start) {
    for (let side = 0; side < 4; side++) {
      if (outSides.has(side)) continue;
      const nx = x + deltas[side][0];
      const ny = y + deltas[side][1];
      const incomingDir = (side + 2) & 3;
      const incoming = cellExits(nx, ny).find(e => e.dir === incomingDir);
      if (!incoming) continue;
      if (exitRelation(nx, ny, incoming) === 'connected') {
        const stub = document.createElement('span');
        stub.className = 'edge-stub in dir-' + side + (incoming.sym ? ' sym-' + incoming.sym : '');
        stub.setAttribute('aria-hidden', 'true');
        cell.append(stub);
      }
    }
  }
  cell.classList.toggle('has-clash', hasClash);
}

function updateConnectionsAround(index) {
  renderConnectionsFor(index);
  const x = index % level.width;
  const y = Math.floor(index / level.width);
  for (const [dx, dy] of deltas) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx >= 0 && ny >= 0 && nx < level.width && ny < level.height) {
      renderConnectionsFor(cellIndex(level, nx, ny));
    }
  }
}

function renderCell(index, updateNeighbors = true) {
  const cell = buttons[index];
  const x = index % level.width;
  const y = Math.floor(index / level.width);
  const port = portAt(level, x, y);
  const isWall = wallAt(level, x, y);
  const tile = board[index];
  cell.replaceChildren();
  cell.className = 'cell';
  cell.classList.toggle('selected', index === focused);
  cell.classList.toggle('in-selection', isCellSelected(index));
  if (port) {
    const isInlet = port === level.start;
    const icon = document.createElement('span');
    if (isInlet) {
      icon.className = 'inlet-hatch';
      icon.style.setProperty('--rotation', level.start.direction * 90 + 'deg');
    } else {
      icon.className = 'port-symbol';
      icon.textContent = '✓';
    }
    icon.setAttribute('aria-hidden', 'true');
    cell.classList.add(isInlet ? 'inlet' : 'outlet');
    const portName = isInlet ? 'Inlet (entrance)' : 'Outlet (exit)';
    cell.setAttribute('aria-label', portName + ', row ' + (y + 1) + ', column ' + (x + 1));
    cell.append(icon);
  } else if (isWall) {
    cell.classList.add('wall');
    cell.setAttribute('aria-label', 'Wall (blocked), row ' + (y + 1) + ', column ' + (x + 1));
  } else {
    cell.classList.toggle('has-part', Boolean(tile));
    let label = tile ? toolByKind[tile.kind].label + ', ' + directions[tile.direction] : 'Empty';
    if (readerSymbols[tile?.kind]) {
      label = toolByKind[tile.kind].label + '. ' + readerExits(tile.kind, tile.direction, tile.mirrored)
        .map(({ label: sym, exit }) => sym + ' goes ' + directions[exit]).join(', ');
    }
    cell.setAttribute('aria-label', label + ', row ' + (y + 1) + ', column ' + (x + 1));
    if (tile) cell.append(mark(tile.kind, tile.direction, tile.mirrored));
  }
  if (updateNeighbors) updateConnectionsAround(index);
}

function renderTools() {
  const active = document.activeElement?.dataset.tool;
  const available = availableTools();
  if (!available.some(definition => definition.kind === tool)) tool = available[0].kind;
  els.tools.replaceChildren(...available.map((definition, index) => {
    const item = button('', 'tool');
    item.dataset.tool = definition.kind;
    item.setAttribute('aria-pressed', String(tool === definition.kind));
    const label = document.createElement('span');
    const name = document.createElement('strong');
    const detail = document.createElement('small');
    name.textContent = !level.extended && definition.kind === 'reader' ? 'Reader' : definition.label;
    detail.textContent = definition.detail;
    label.append(name, detail);
    const key = document.createElement('kbd');
    key.textContent = index + 1;
    const partAngle = definition.kind === 'erase' || definition.kind === 'select' ? 0 : direction;
    item.dataset.tip = toolTipText(definition, index + 1);
    item.append(mark(definition.kind, partAngle,
      readerSymbols[definition.kind] && mirrored), label, key);
    item.addEventListener('click', () => selectTool(definition.kind));
    if (definition.kind !== 'select') {
      item.addEventListener('pointerdown', event => startPaletteDrag(event, definition.kind));
    }
    return item;
  }));
  if (active) els.tools.querySelector('[data-tool="' + active + '"]')?.focus();
  updateToolDetails();
}

function updateToolDetails() {
  for (const item of els.tools.children) {
    item.setAttribute('aria-pressed', String(item.dataset.tool === tool));
  }
  els.rotate.disabled = tool === 'erase' || tool === 'select';
  els['placement-direction'].textContent = els.rotate.disabled ? '' : 'Next part faces ' + directions[direction] + '.';
  els['mirror-next'].setAttribute('aria-pressed', String(mirrored));
  const symbols = readerSymbols[tool];
  els['reader-help'].hidden = !symbols;
  if (symbols) {
    els['reader-rule'].textContent = level.extended
      ? 'Removes ' + symbols[0] + ' or ' + symbols[1] + ' from the front. Other symbols pass through unchanged.'
      : 'Reads and removes the leftmost symbol. Only the remaining tape continues.';
    const outputs = readerExits(tool, direction, mirrored).map(({ symbol, label, exit }) => {
      const output = document.createElement('span');
      if (symbol) output.className = 'symbol-' + symbol;
      output.textContent = label + ' ' + arrows[exit] + ' ' + directions[exit];
      return output;
    });
    els['reader-ports'].replaceChildren(...outputs);
  }
  updateTouchIntent();
}

function updateTouchIntent(temporaryNote = '') {
  if (temporaryNote) {
    els['touch-intent'].textContent = temporaryNote;
    return;
  }
  if (stampActive && clipboard) {
    els['touch-intent'].textContent = `Stamp (${clipboard.items.length} parts) · Tap board to place · Pinch zoom · 2-finger tap undo`;
    return;
  }
  if (tool === 'belt') {
    els['touch-intent'].textContent = `Belt ${arrows[direction]} · Drag draws · Tap belt rotates · Tap other selects · Hold morphs`;
  } else if (readerSymbols[tool]) {
    els['touch-intent'].textContent = `${shortPartName(tool)} ${arrows[direction]}${mirrored ? ' ⇄' : ''} · Tap/drag aims · Tap same rotates · Hold morphs`;
  } else if (tool.startsWith('write')) {
    els['touch-intent'].textContent = `${shortPartName(tool)} ${arrows[direction]} · Tap/drag aims · Tap same rotates · Hold morphs`;
  } else if (tool === 'erase') {
    els['touch-intent'].textContent = 'Eraser · Tap or drag tiles to remove · 2-finger tap undo';
  } else {
    const selCount = selectedTileIndices().length;
    els['touch-intent'].textContent = selCount > 1
      ? `Selected ${selCount} parts · Drag to move · Or tap Rotate / Flip / Copy below`
      : 'Select · Tap tile to select/rotate · Drag tile to move · Hold morphs · 2-finger tap undo';
  }
}

function applyBoardTransform() {
  const wrap = boardElement.parentElement;
  if (boardZoom <= 1.01) {
    boardZoom = 1;
    boardPanX = 0;
    boardPanY = 0;
    boardElement.style.transform = '';
    wrap?.classList?.remove?.('is-zoomed');
    els['reset-zoom'].hidden = true;
    return;
  }
  const w = boardElement.offsetWidth || 360;
  const h = boardElement.offsetHeight || 300;
  const minX = -Math.max(0, w * (boardZoom - 1));
  const minY = -Math.max(0, h * (boardZoom - 1));
  boardPanX = Math.max(minX, Math.min(0, boardPanX));
  boardPanY = Math.max(minY, Math.min(0, boardPanY));
  boardElement.style.transform = `translate(${Math.round(boardPanX)}px, ${Math.round(boardPanY)}px) scale(${boardZoom.toFixed(3)})`;
  wrap?.classList?.add?.('is-zoomed');
  els['reset-zoom'].textContent = boardZoom.toFixed(1) + '× ↺';
  els['reset-zoom'].hidden = false;
}

function resetBoardZoom() {
  boardZoom = 1;
  boardPanX = 0;
  boardPanY = 0;
  applyBoardTransform();
}

function cancelHold() {
  if (holdTimer !== null) {
    clearTimeout(holdTimer);
    holdTimer = null;
  }
  holdPointerId = null;
}

function closeMorphMenu() {
  if (morphIndex !== null && buttons[morphIndex]) {
    buttons[morphIndex].classList.remove('morph-target');
  }
  morphIndex = null;
  els['morph-menu'].hidden = true;
}

function openMorphMenu(index, clientX, clientY) {
  cancelHold();
  if (multiTouch) return;
  const x = index % level.width;
  const y = Math.floor(index / level.width);
  if (isBlocked(x, y)) return;

  // Stop any in-progress single-finger drag/aim so lifting finger does not alter the tile.
  drawing = null;
  aiming = null;
  tileDrag = null;
  marquee = null;
  clearDragVisuals();

  closeMorphMenu();
  morphIndex = index;
  setFocus(index);
  buttons[index]?.classList.add('morph-target');

  const current = board[index];
  const keepDir = current?.direction ?? direction;
  const keepMirrored = Boolean(current?.mirrored ?? mirrored);
  const items = [];

  for (const def of availableTools()) {
    if (def.kind === 'erase' || def.kind === 'select') continue;
    const item = button('', 'morph-item' + (current?.kind === def.kind ? ' active' : ''));
    item.dataset.morphKind = def.kind;
    item.append(mark(def.kind, keepDir, readerSymbols[def.kind] ? keepMirrored : false));
    const label = document.createElement('span');
    label.textContent = shortPartName(def.kind);
    item.append(label);
    item.addEventListener('click', () => {
      const next = { kind: def.kind, direction: keepDir };
      if (readerSymbols[def.kind] && keepMirrored) next.mirrored = true;
      applyPart(index, next);
      closeMorphMenu();
    });
    items.push(item);
  }

  if (current && readerSymbols[current.kind]) {
    const flipBtn = button('⇄ Flip', 'morph-item');
    flipBtn.dataset.morphAction = 'flip';
    flipBtn.addEventListener('click', () => {
      applyPart(index, { ...current, mirrored: !current.mirrored });
      closeMorphMenu();
    });
    items.push(flipBtn);
  }

  if (current) {
    const eraseBtn = button('× Erase', 'morph-item danger');
    eraseBtn.dataset.morphAction = 'erase';
    eraseBtn.addEventListener('click', () => {
      applyPart(index, null);
      closeMorphMenu();
    });
    items.push(eraseBtn);
  }

  const menu = els['morph-menu'];
  menu.replaceChildren(...items);
  menu.hidden = false;
  const left = Math.max(8, Math.min((window.innerWidth || 390) - 310, Math.round((clientX ?? 160) - 140)));
  const top = Math.max(12, Math.round((clientY ?? 220) - 115));
  menu.style.left = left + 'px';
  menu.style.top = top + 'px';
}

function toolTipText(definition, shortcut) {
  const kind = definition.kind;
  if (kind === 'belt') {
    return `Belt (Shortcut: ${shortcut})\nMoves the robot 1 cell ${directions[direction]} without changing its tape.\nClick to select, drag onto a cell, or drag across empty cells to auto-draw a belt path.`;
  }
  if (readerSymbols[kind]) {
    const exits = readerExits(kind, direction, mirrored)
      .map(({ label, exit }) => `• ${label} ${arrows[exit]} ${directions[exit]}`).join('\n');
    return `${definition.label} (Shortcut: ${shortcut})\nInspects & removes the leftmost matching symbol:\n${exits}\nClick to select or drag onto the board · Shift+R rotates · Shift+F mirrors.`;
  }
  if (kind.startsWith('write')) {
    return `${definition.label} (Shortcut: ${shortcut})\nAppends ${kind.slice(-1)} to the RIGHT end of the tape, then moves ${directions[direction]}.\nClick to select or drag onto the board · Shift+R rotates.`;
  }
  if (kind === 'erase') {
    return `Eraser (Shortcut: ${shortcut})\nClick or drag across cells to remove parts (or right-click any cell).`;
  }
  return `Select (Shortcut: ${shortcut})\nClick a cell to inspect, rotate (R), or mirror (F) it without placing a new part.\nTip: you can drag any placed tile on the board to move it anytime!`;
}

function selectTool(kind) {
  stampActive = false;
  if (kind !== 'select') clearSelection();
  if (tool !== kind) {
    tool = kind;
    updateToolDetails();
  }
  updatePreview();
  updateCursorBadge();
}

function isCellSelected(index) {
  if (!selection) return false;
  const x = index % level.width;
  const y = Math.floor(index / level.width);
  return x >= selection.x1 && x <= selection.x2 && y >= selection.y1 && y <= selection.y2;
}

function selectionRect() {
  if (selection) return selection;
  const x = focused % level.width;
  const y = Math.floor(focused / level.width);
  return { x1: x, y1: y, x2: x, y2: y };
}

function selectedTileIndices() {
  const { x1, y1, x2, y2 } = selectionRect();
  const list = [];
  for (let y = y1; y <= y2; y++) {
    for (let x = x1; x <= x2; x++) {
      const idx = cellIndex(level, x, y);
      if (board[idx]) list.push(idx);
    }
  }
  return list;
}

function setSelection(rect) {
  selection = rect
    ? {
      x1: Math.max(0, Math.min(rect.x1, rect.x2)),
      y1: Math.max(0, Math.min(rect.y1, rect.y2)),
      x2: Math.min(level.width - 1, Math.max(rect.x1, rect.x2)),
      y2: Math.min(level.height - 1, Math.max(rect.y1, rect.y2)),
    }
    : null;
  for (const [index, cell] of buttons.entries()) {
    cell.classList.toggle('in-selection', isCellSelected(index));
  }
  renderControls();
}

function clearSelection() {
  if (!selection) return;
  setSelection(null);
}

function cellSummary(index) {
  if (selection && (selection.x2 > selection.x1 || selection.y2 > selection.y1) && hoveredCell === null) {
    const w = selection.x2 - selection.x1 + 1;
    const h = selection.y2 - selection.y1 + 1;
    const count = selectedTileIndices().length;
    return `Selected ${w}×${h} area · ${count} ${count === 1 ? 'part' : 'parts'} (drag to move · C copy · R rotate · F flip · Del erase)`;
  }
  const x = index % level.width;
  const y = Math.floor(index / level.width);
  const port = portAt(level, x, y);
  const tile = board[index];
  let summary;
  if (port) {
    summary = port === level.start
      ? `Inlet (one-way hatch, launches ${directions[level.start.direction]})`
      : 'Outlet (accepts robot)';
  } else if (wallAt(level, x, y)) {
    summary = 'Wall (blocked — rejects robot)';
  } else if (!tile) {
    summary = 'Empty (rejects robot)';
  } else if (readerSymbols[tile.kind]) {
    const exits = readerExits(tile.kind, tile.direction, tile.mirrored)
      .map(({ label, exit }) => `${label} ${arrows[exit]}`).join(' · ');
    summary = `${toolByKind[tile.kind].label} (${exits})`;
  } else if (tile.kind.startsWith('write')) {
    summary = `${toolByKind[tile.kind].label} ${arrows[tile.direction]} (appends ${tile.kind.slice(-1)})`;
  } else {
    summary = `Belt ${arrows[tile.direction]} ${directions[tile.direction]}`;
  }
  const robotNote = index === previousRobot && run
    ? ` · 🤖 ${run.state.tape || '∅'}`
    : '';
  return `Row ${y + 1}, col ${x + 1} · ${summary}${robotNote}`;
}

function updateInspector() {
  const inspectIndex = hoveredCell ?? focused;
  els['selected-cell'].textContent = cellSummary(inspectIndex);
}

function countPlacedParts() {
  let parts = 0;
  for (const item of board) if (item) parts++;
  return parts;
}

function formatClock(milliseconds) {
  const seconds = Math.floor(Math.max(0, milliseconds) / 1000);
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

function renderWatchButton() {
  const kbd = document.createElement('kbd');
  kbd.textContent = 'Space';
  els.watch.replaceChildren(playback !== null ? 'Ⅱ Pause ' : '▶ Watch ', kbd);
  els['mobile-watch'].textContent = playback !== null ? 'Ⅱ' : '▶';
  els['mobile-watch'].classList.toggle('is-playing', playback !== null);
  els['mobile-watch'].setAttribute('aria-label', playback !== null ? 'Pause playback' : 'Watch selected tape');
}

function renderControls() {
  const parts = countPlacedParts();
  els['part-count'].textContent = parts + (parts === 1 ? ' part' : ' parts');
  els.undo.disabled = history.length === 0;
  els.redo.disabled = redoHistory.length === 0;
  els.clear.disabled = parts === 0;
  renderWatchButton();
  els.speed.textContent = speeds[speedIndex].label;
  updateInspector();
  const selected = selectedTileIndices();
  const multiBox = Boolean(selection && (selection.x2 > selection.x1 || selection.y2 > selection.y1));
  const singleTile = !multiBox && selected.length === 1 ? board[selected[0]] : null;
  els['rotate-tile'].disabled = selected.length === 0;
  const canFlip = multiBox ? selected.length > 0 : Boolean(readerSymbols[singleTile?.kind]);
  els['mirror-tile'].hidden = !canFlip;
  els['mirror-tile'].setAttribute('aria-pressed', String(Boolean(singleTile?.mirrored)));
  els['copy-selection'].disabled = selected.length === 0;
  els['delete-selection'].disabled = selected.length === 0;
}

function formatExpected(expected) {
  if (expected === true) return 'accept';
  if (expected === false || expected === null) return 'reject';
  return expected || 'empty tape';
}

function renderTape(container, tape) {
  if (tape === true) {
    const accept = document.createElement('span');
    accept.className = 'accepted';
    accept.textContent = 'Accept';
    container.replaceChildren(accept);
    return;
  }
  if (tape === false || tape === null) {
    const reject = document.createElement('span');
    reject.className = 'rejected';
    reject.textContent = 'Reject';
    container.replaceChildren(reject);
    return;
  }
  if (tape === '') {
    const empty = document.createElement('span');
    empty.className = 'empty-tape';
    empty.textContent = 'Empty';
    container.replaceChildren(empty);
    return;
  }
  const symbols = [...tape].map(letter => {
    const symbol = document.createElement('span');
    symbol.className = 'symbol symbol-' + letter;
    symbol.textContent = letter;
    return symbol;
  });
  container.replaceChildren(...symbols);
}

function renderRun(move = null, animate = false, skipped = false) {
  const state = run.state;
  const lastCell = previousRobot;
  if (previousRobot !== null) buttons[previousRobot].classList.remove('robot');
  const inside = state.x >= 0 && state.y >= 0 && state.x < level.width && state.y < level.height;
  previousRobot = inside ? cellIndex(level, state.x, state.y) : lastCell;
  if (previousRobot !== null) {
    buttons[previousRobot].classList.add('robot');
    robot.style.setProperty('--robot-x', previousRobot % level.width);
    robot.style.setProperty('--robot-y', Math.floor(previousRobot / level.width));
  }
  robot.classList.toggle('moving', animate);
  robot.classList.toggle('idle', state.steps === 0 && state.status === 'running');
  robot.classList.toggle('stopped', state.status !== 'running' && state.status !== 'accept');
  robot.hidden = previousRobot === null;
  if (!robot.hidden) {
    const chip = document.createElement('span');
    chip.className = 'robot-tape tape';
    const face = document.createElement('span');
    face.className = 'robot-face';
    face.setAttribute('aria-hidden', 'true');
    chip.append(face);
    if (state.tape) {
      for (const letter of state.tape.slice(0, 4)) {
        const sym = document.createElement('span');
        sym.className = 'symbol symbol-' + letter;
        sym.textContent = letter;
        chip.append(sym);
      }
      if (state.tape.length > 4) {
        const more = document.createElement('span');
        more.className = 'robot-more';
        more.textContent = '+' + (state.tape.length - 4);
        chip.append(more);
      }
    } else {
      const empty = document.createElement('span');
      empty.className = 'robot-more';
      empty.textContent = '∅';
      chip.append(empty);
    }
    robot.replaceChildren(chip);
  }
  renderTape(els.tape, state.tape);
  els.steps.textContent = state.steps + (state.steps === 1 ? ' move' : ' moves');

  const heading = move ? directions[move.direction] : '';
  let detail = '';
  if (skipped) {
    detail = 'Playback skipped ahead after 50 moves.';
  } else if (readerSymbols[move?.kind]) {
    detail = move.symbol
      ? 'Reader removed ' + move.symbol + ' and sent the robot ' + heading + '.'
      : state.tape ? 'Reader passed ' + state.tape[0] + ' through ' + heading + '.'
        : 'Reader sent the empty tape ' + heading + '.';
  } else if (move?.symbol) {
    detail = 'Writer appended ' + move.symbol + ' and sent the robot ' + heading + '.';
  }
  if (state.status === 'reject') {
    const hitInlet = state.x === level.start.x && state.y === level.start.y;
    const hitWall = inside && wallAt(level, state.x, state.y);
    detail += (detail ? ' ' : '') + (hitInlet
      ? 'The robot ran back into the inlet (the inlet is a one-way entrance, not a belt).'
      : hitWall ? 'The robot hit a wall (rejected).'
        : inside ? 'The robot hit an empty cell (rejected).' : 'The robot left the board (rejected).');
  } else if (state.status !== 'running') {
    detail += (detail ? ' ' : '') + describeOutcome(state) + '.';
  }
  els['move-detail'].textContent = detail;
}

function renderCases() {
  const active = document.activeElement?.dataset.case;
  const inputs = failure && !level.samples.includes(failure.input)
    ? [...level.samples, failure.input] : level.samples;
  els.cases.replaceChildren(...inputs.map((sample, index) => {
    const item = button('', 'case');
    const isHiddenFailure = failure && sample === failure.input && !level.samples.includes(sample);
    if (isHiddenFailure) item.classList.add('hidden-failure');
    item.dataset.case = String(index);
    const expected = level.solve(sample);
    const result = verification?.results.find(test => test.input === sample);
    item.setAttribute('aria-pressed', String(input === sample));
    const inTape = document.createElement('span');
    const arrow = document.createElement('span');
    const outTape = document.createElement('span');
    const indicator = document.createElement('span');
    inTape.className = 'tape';
    outTape.className = 'tape';
    arrow.className = 'case-arrow';
    arrow.textContent = '→';
    indicator.className = 'case-indicator';
    if (result) {
      indicator.textContent = result.passed ? '✓' : '×';
      indicator.classList.add(result.passed ? 'passed' : 'failed');
    }
    renderTape(inTape, sample);
    if (isHiddenFailure) {
      const badge = document.createElement('span');
      badge.className = 'case-badge';
      badge.textContent = 'Hidden';
      inTape.prepend ? inTape.prepend(badge) : inTape.children.unshift(badge);
    }
    renderTape(outTape, expected);
    item.append(inTape, arrow, outTape, indicator);
    const label = (isHiddenFailure ? 'Hidden failing test. ' : '') +
      'Input ' + (sample || 'empty') + ', expected ' + formatExpected(expected) +
      (result ? (result.passed ? ', passed' : ', failed') : '');
    item.setAttribute('aria-label', label);
    item.dataset.tip = `${isHiddenFailure ? 'Hidden failing test' : 'Sample test #' + (index + 1)}\nInput tape: ${sample || 'empty (∅)'}\nExpected: ${formatExpected(expected)}` +
      (result ? `\nLast run: ${result.passed ? 'Passed ✓' : 'Failed ×'}` : '') +
      '\nClick to load this robot at the inlet for Watch/Step.';
    item.addEventListener('click', () => selectCase(sample));
    return item;
  }));
  if (active !== undefined) els.cases.querySelector('[data-case="' + active + '"]')?.focus();
}

function selectCase(sample) {
  stopPlayback();
  input = sample;
  run = startRun(level, board, input);
  renderCases();
  renderRun();
  renderControls();
}

function stopPlayback() {
  if (playback !== null) {
    clearInterval(playback);
    playback = null;
  }
}

function resetRun() {
  stopPlayback();
  verification = null;
  failure = null;
  if (!level.samples.includes(input)) input = level.samples[0];
  run = startRun(level, board, input);
  setResult(progress[level.id].completedAt ? 'Solved previously on this device.' : '');
  els.failure.hidden = true;
  els.next.hidden = true;
  els['share-result'].hidden = !progress[level.id].completedAt;
  els.share.textContent = progress[level.id].completedAt ? 'Share result' : 'Share daily';
  renderRun();
  renderControls();
}

function setResult(message, tone = '') {
  els.result.textContent = message;
  els.result.className = 'result ' + tone;
}

function describeOutcome(state) {
  if (state.status === 'accept') {
    if (typeof level.solve(input) === 'boolean') return 'Accepted';
    return state.tape ? 'Delivered ' + state.tape : 'Delivered an empty tape';
  }
  if (state.status === 'reject') return 'Rejected';
  if (state.status === 'loop') return 'Robot is stuck in a loop';
  return 'Run exceeded the simulation limit';
}

function describeFailureReason(actual, sampleInput) {
  if (actual.status === 'reject') {
    if (actual.x === level.start.x && actual.y === level.start.y) return 'ran back into inlet';
    const inside = actual.x >= 0 && actual.y >= 0 && actual.x < level.width && actual.y < level.height;
    if (inside && wallAt(level, actual.x, actual.y)) return 'hit a wall';
    return inside ? 'hit empty cell' : 'left the board';
  }
  if (actual.status === 'accept') {
    return typeof level.solve(sampleInput) === 'boolean' ? 'accepted' : 'delivered ' + (actual.tape || 'empty');
  }
  if (actual.status === 'loop') return 'stuck in a loop';
  return 'hit step limit';
}

function runTests() {
  stopPlayback();
  verification = verify(level, board);
  failure = verification.results.find(result => !result.passed);
  const parts = countPlacedParts();
  if (verification.passed) {
    const record = progress[level.id];
    const now = Date.now();
    record.completedAt ??= now;
    const elapsed = level.date ? Math.max(0, now - record.startedAt) : null;
    if (level.date) record.elapsed ??= elapsed;
    const betterParts = record.bestParts === undefined || parts < record.bestParts;
    const samePartsFaster = parts === record.bestParts &&
      elapsed !== null && (record.bestElapsed === undefined || elapsed < record.bestElapsed);
    if (betterParts || samePartsFaster) {
      record.bestParts = parts;
      if (elapsed !== null) record.bestElapsed = elapsed;
    }
    saveProgress();
    const score = parts + (parts === 1 ? ' part' : ' parts') +
      (elapsed !== null ? ' · ' + formatClock(elapsed) : '');
    setResult('Passed all ' + verification.results.length + ' test cases (' + score + ').', 'passed');
    els['share-result'].hidden = false;
    els.share.textContent = 'Share result';
    els.next.hidden = !nextPuzzle();
    renderLevelNav();
    renderDailyTiers();
    renderTimer();
    submitScore(level, board.slice(), elapsed);
  } else {
    const passedCount = verification.results.filter(result => result.passed).length;
    const failedCount = verification.results.length - passedCount;
    const isHidden = !level.samples.includes(failure.input);
    const sampleName = failure.input ? JSON.stringify(failure.input) : 'empty tape';
    const reason = describeFailureReason(failure.actual, failure.input);
    const inside = failure.actual.x >= 0 && failure.actual.y >= 0 &&
      failure.actual.x < level.width && failure.actual.y < level.height;
    const where = inside ? ` at row ${failure.actual.y + 1}, col ${failure.actual.x + 1}` : '';
    input = failure.input;
    run = startRun(level, board, input);
    renderRun();
    setResult(
      `${passedCount} of ${verification.results.length} passed (${failedCount} failed) · ` +
      `${isHidden ? 'Hidden test' : 'Test'} ${sampleName} ${reason}${where} ` +
      `(expected ${formatExpected(failure.expected)}). Press Watch or Step to debug.`,
      'failed',
    );
    els.next.hidden = true;
  }
  els.failure.hidden = !failure;
  renderCases();
  renderControls();
}

function ensureBoardVisibleOnMobile() {
  if ((window.innerWidth || 1200) <= 720) {
    boardElement.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  }
}

function toggleWatch(scrollBoard = false) {
  if (playback !== null) {
    stopPlayback();
    renderControls();
    return;
  }
  if (scrollBoard) ensureBoardVisibleOnMobile();
  if (run.state.status !== 'running') {
    run = startRun(level, board, input);
    renderRun();
  }
  const speed = speeds[speedIndex];
  playback = setInterval(() => {
    if (run.state.steps >= speed.maxAnim) {
      run.finish();
      renderRun(null, false, true);
    } else {
      renderRun(run.step(), true);
    }
    if (run.state.status !== 'running') {
      stopPlayback();
      renderControls();
    }
  }, speed.ms);
  playback?.unref?.();
  renderControls();
}

function stepRun(scrollBoard = false) {
  stopPlayback();
  if (scrollBoard) ensureBoardVisibleOnMobile();
  if (run.state.status !== 'running') {
    run = startRun(level, board, input);
    renderRun();
  }
  setResult('');
  renderRun(run.step(), true);
  renderControls();
}

function remember() {
  history.push(board.slice());
  if (history.length > 100) history.shift();
  redoHistory = [];
}

function saveBoard() {
  progress[level.id].board = board;
  saveProgress();
  resetRun();
  renderCases();
  updatePreview();
  updateCursorBadge();
  refreshActiveTip();
}

function applyPart(index, part, group = null) {
  const x = index % level.width;
  const y = Math.floor(index / level.width);
  if (isBlocked(x, y)) return;
  if (part && !allowsTile(level, part.kind)) return;
  const current = board[index];
  if (current?.kind === part?.kind && current?.direction === part?.direction &&
      Boolean(current?.mirrored) === Boolean(part?.mirrored)) return;
  if (!group || !group.changed) remember();
  if (group) group.changed = true;
  board[index] = part;
  renderCell(index);
  saveBoard();
}

function movePart(fromIndex, toIndex, moving = board[fromIndex]) {
  if (fromIndex === toIndex || !board[fromIndex] || !moving) return;
  const tx = toIndex % level.width;
  const ty = Math.floor(toIndex / level.width);
  if (isBlocked(tx, ty)) return;
  const existing = board[toIndex];
  if (existing?.kind === moving.kind && existing?.direction === moving.direction &&
      Boolean(existing?.mirrored) === Boolean(moving.mirrored)) {
    remember();
    board[fromIndex] = null;
    renderCell(fromIndex);
    setFocus(toIndex);
    saveBoard();
    return;
  }
  remember();
  board[toIndex] = moving;
  board[fromIndex] = null;
  renderCell(fromIndex);
  renderCell(toIndex);
  setFocus(toIndex);
  saveBoard();
}

function paint(index, group = null) {
  if (tool === 'select') return;
  const part = tool === 'erase' ? null : { kind: tool, direction };
  if (readerSymbols[tool] && mirrored) part.mirrored = true;
  applyPart(index, part, group);
}

function clearBoard() {
  if (board.every(tile => tile === null)) return;
  remember();
  board = emptyBoard(level);
  for (const index of board.keys()) renderCell(index);
  saveBoard();
}

function undo() {
  if (history.length === 0) return;
  redoHistory.push(board.slice());
  board = history.pop();
  for (const index of board.keys()) renderCell(index);
  saveBoard();
}

function redo() {
  if (redoHistory.length === 0) return;
  history.push(board.slice());
  board = redoHistory.pop();
  for (const index of board.keys()) renderCell(index);
  saveBoard();
}

function setFocus(index) {
  buttons[focused].classList.remove('selected');
  buttons[focused].tabIndex = -1;
  buttons[index].tabIndex = 0;
  buttons[index].classList.add('selected');
  focused = index;
  buttons[index].focus({ preventScroll: true });
  renderControls();
}

function eventCell(event) {
  const element = event.target.closest('.cell');
  return element ? Number(element.dataset.index) : null;
}

function renderTimer() {
  if (!level?.date) return;
  const record = progress[level.id];
  const elapsed = record.bestElapsed ?? record.elapsed ?? Math.max(0, Date.now() - record.startedAt);
  els.elapsed.textContent = formatClock(elapsed);
  if (Number.isInteger(record.bestParts)) {
    const partsLabel = record.bestParts + (record.bestParts === 1 ? ' part' : ' parts');
    const timeLabel = Number.isFinite(record.bestElapsed) ? ' · ' + formatClock(record.bestElapsed) : '';
    els['daily-best'].textContent = 'Best: ' + partsLabel + timeLabel;
    els['daily-best'].hidden = false;
  } else {
    els['daily-best'].hidden = true;
  }
}

function cellAtPoint(clientX, clientY) {
  const element = document.elementFromPoint(clientX, clientY)?.closest?.('.cell');
  if (!element || !boardElement.contains(element)) return null;
  return Number(element.dataset.index);
}

function cloneTile(tile) {
  const copy = { kind: tile.kind, direction: tile.direction };
  if (tile.mirrored) copy.mirrored = true;
  return copy;
}

function rotateBlueprintCW(bp) {
  return {
    width: bp.height,
    height: bp.width,
    items: bp.items.map(({ dx, dy, tile }) => ({
      dx: bp.height - 1 - dy,
      dy: dx,
      tile: { ...cloneTile(tile), direction: (tile.direction + 1) % 4 },
    })),
  };
}

function flipBlueprintH(bp) {
  if (bp.width === 1 && bp.height === 1 && bp.items.length === 1 && readerSymbols[bp.items[0].tile.kind]) {
    const single = cloneTile(bp.items[0].tile);
    if (single.mirrored) delete single.mirrored;
    else single.mirrored = true;
    return { width: 1, height: 1, items: [{ dx: 0, dy: 0, tile: single }] };
  }
  return {
    width: bp.width,
    height: bp.height,
    items: bp.items.map(({ dx, dy, tile }) => {
      const flippedDir = tile.direction === 0 ? 2 : tile.direction === 2 ? 0 : tile.direction;
      const next = { kind: tile.kind, direction: flippedDir };
      if (readerSymbols[tile.kind] && !tile.mirrored) next.mirrored = true;
      return { dx: bp.width - 1 - dx, dy, tile: next };
    }),
  };
}

function orthogonalSteps(x0, y0, x1, y1) {
  const steps = [];
  let x = x0;
  let y = y0;
  while (x !== x1 || y !== y1) {
    if (Math.abs(x1 - x) >= Math.abs(y1 - y)) x += Math.sign(x1 - x);
    else y += Math.sign(y1 - y);
    steps.push([x, y]);
  }
  return steps;
}

function blueprintFromSelection() {
  const indices = selectedTileIndices();
  if (indices.length === 0) return null;
  let minX = level.width;
  let minY = level.height;
  let maxX = -1;
  let maxY = -1;
  for (const idx of indices) {
    const x = idx % level.width;
    const y = Math.floor(idx / level.width);
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return {
    minX,
    minY,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
    items: indices.map(idx => ({
      dx: (idx % level.width) - minX,
      dy: Math.floor(idx / level.width) - minY,
      tile: cloneTile(board[idx]),
    })),
  };
}

function enterStampMode(bp) {
  clipboard = { width: bp.width, height: bp.height, items: bp.items.map(item => ({ ...item, tile: cloneTile(item.tile) })) };
  stampActive = true;
  clearSelection();
  updatePreview();
  updateCursorBadge();
}

function copySelectionToStamp(cut = false) {
  const bp = blueprintFromSelection();
  if (!bp) return false;
  if (cut) {
    remember();
    for (const item of bp.items) {
      const idx = cellIndex(level, bp.minX + item.dx, bp.minY + item.dy);
      board[idx] = null;
      renderCell(idx);
    }
    saveBoard();
  }
  enterStampMode(bp);
  return true;
}

function stampOriginFor(anchorIndex, bp) {
  const hx = anchorIndex % level.width;
  const hy = Math.floor(anchorIndex / level.width);
  return [hx - Math.floor(bp.width / 2), hy - Math.floor(bp.height / 2)];
}

function stampBlueprintAt(originX, originY, bp) {
  const placements = [];
  for (const { dx, dy, tile } of bp.items) {
    const tx = originX + dx;
    const ty = originY + dy;
    if (tx < 0 || ty < 0 || tx >= level.width || ty >= level.height) continue;
    if (isBlocked(tx, ty) || !allowsTile(level, tile.kind)) continue;
    placements.push([cellIndex(level, tx, ty), cloneTile(tile)]);
  }
  if (placements.length === 0) return;
  remember();
  for (const [idx, tile] of placements) {
    board[idx] = tile;
    renderCell(idx);
  }
  setFocus(placements[0][0]);
  saveBoard();
}

function deleteSelection() {
  const indices = selectedTileIndices();
  if (indices.length === 0) return;
  remember();
  for (const idx of indices) {
    board[idx] = null;
    renderCell(idx);
  }
  saveBoard();
}

function transformSelectionInPlace(mode) {
  const indices = selectedTileIndices();
  if (indices.length === 0) return;
  const multiBox = Boolean(selection && (selection.x2 > selection.x1 || selection.y2 > selection.y1));
  if (!multiBox && indices.length === 1) {
    const idx = indices[0];
    const tile = board[idx];
    if (mode === 'rotate') {
      applyPart(idx, { ...tile, direction: (tile.direction + 1) % directions.length });
    } else if (readerSymbols[tile.kind]) {
      applyPart(idx, { ...tile, mirrored: !tile.mirrored });
    }
    return;
  }
  const bp = blueprintFromSelection();
  if (!bp) return;
  const next = mode === 'rotate' ? rotateBlueprintCW(bp) : flipBlueprintH(bp);
  const cx = bp.minX + Math.floor(bp.width / 2);
  const cy = bp.minY + Math.floor(bp.height / 2);
  let originX = mode === 'flip' ? bp.minX : cx - Math.floor(next.width / 2);
  let originY = mode === 'flip' ? bp.minY : cy - Math.floor(next.height / 2);
  originX = Math.max(0, Math.min(level.width - next.width, originX));
  originY = Math.max(0, Math.min(level.height - next.height, originY));

  remember();
  for (const idx of indices) {
    board[idx] = null;
    renderCell(idx);
  }
  for (const { dx, dy, tile } of next.items) {
    const tx = originX + dx;
    const ty = originY + dy;
    if (tx < 0 || ty < 0 || tx >= level.width || ty >= level.height) continue;
    if (isBlocked(tx, ty) || !allowsTile(level, tile.kind)) continue;
    const tIdx = cellIndex(level, tx, ty);
    board[tIdx] = cloneTile(tile);
    renderCell(tIdx);
  }
  setSelection({
    x1: originX,
    y1: originY,
    x2: Math.min(level.width - 1, originX + next.width - 1),
    y2: Math.min(level.height - 1, originY + next.height - 1),
  });
  saveBoard();
}

function pipetteCell(index) {
  const tile = board[index];
  if (!tile || !allowsTile(level, tile.kind)) return;
  stampActive = false;
  clearSelection();
  tool = tile.kind;
  direction = tile.direction;
  if (readerSymbols[tile.kind]) mirrored = Boolean(tile.mirrored);
  renderTools();
  updatePreview();
  updateCursorBadge();
}

function setDropTarget(index, isReplace = false) {
  if (dropTarget !== null && buttons[dropTarget]) {
    buttons[dropTarget].classList.remove('drop-target', 'action-replace');
  }
  dropTarget = index;
  if (dropTarget !== null && buttons[dropTarget]) {
    buttons[dropTarget].classList.add(isReplace ? 'action-replace' : 'drop-target');
  }
}

function clearPreview() {
  for (const entry of previewCells) {
    const cell = buttons[entry.index];
    if (!cell) continue;
    if (entry.className) cell.classList.remove(entry.className);
    if (entry.ghost) {
      if (entry.ghost.remove) entry.ghost.remove();
      else if (cell.children) {
        const idx = cell.children.indexOf(entry.ghost);
        if (idx >= 0) cell.children.splice(idx, 1);
      }
    }
  }
  previewCells = [];
}

function canPlaceBlueprint(originX, originY, bp) {
  for (const { dx, dy, tile } of bp.items) {
    const tx = originX + dx;
    const ty = originY + dy;
    if (tx < 0 || ty < 0 || tx >= level.width || ty >= level.height) return false;
    if (isBlocked(tx, ty) || !allowsTile(level, tile.kind)) return false;
  }
  return bp.items.length > 0;
}

function renderBlueprintPreview(originX, originY, bp, sourceSet = null) {
  for (const { dx, dy, tile } of bp.items) {
    const tx = originX + dx;
    const ty = originY + dy;
    if (tx < 0 || ty < 0 || tx >= level.width || ty >= level.height) continue;
    const tIdx = cellIndex(level, tx, ty);
    const cell = buttons[tIdx];
    if (!cell) continue;
    if (isBlocked(tx, ty) || !allowsTile(level, tile.kind)) {
      cell.classList.add('stamp-blocked');
      previewCells.push({ index: tIdx, className: 'stamp-blocked' });
    } else {
      if (board[tIdx] && (!sourceSet || !sourceSet.has(tIdx))) {
        cell.classList.add('action-replace');
        previewCells.push({ index: tIdx, className: 'action-replace' });
      }
      const ghost = mark(tile.kind, tile.direction, tile.mirrored);
      ghost.classList.add('ghost-preview');
      cell.append(ghost);
      previewCells.push({ index: tIdx, ghost });
    }
  }
}

function updatePreview() {
  clearPreview();
  if (hoveredCell === null || marquee?.active || drawing || aiming || erasing || paletteDrag?.active || tileDrag?.active) return;
  if (blockDrag?.active) {
    const hx = hoveredCell % level.width;
    const hy = Math.floor(hoveredCell / level.width);
    renderBlueprintPreview(hx - blockDrag.anchorDx, hy - blockDrag.anchorDy, blockDrag.bp, blockDrag.sourceSet);
    return;
  }
  if (stampActive && clipboard) {
    const [ox, oy] = stampOriginFor(hoveredCell, clipboard);
    renderBlueprintPreview(ox, oy, clipboard);
    return;
  }
  const x = hoveredCell % level.width;
  const y = Math.floor(hoveredCell / level.width);
  if (isBlocked(x, y)) return;
  const existing = board[hoveredCell];
  if (tool === 'erase') {
    if (existing) {
      buttons[hoveredCell].classList.add('action-erase');
      previewCells.push({ index: hoveredCell, className: 'action-erase' });
    }
    return;
  }
  if (tool === 'select') {
    if (existing) {
      const alreadySingle = !selection && hoveredCell === focused;
      const cls = alreadySingle ? 'action-rotate' : (!isCellSelected(hoveredCell) ? 'action-select' : '');
      if (cls) {
        buttons[hoveredCell].classList.add(cls);
        previewCells.push({ index: hoveredCell, className: cls });
      }
    }
    return;
  }
  if (shiftHeld) return;
  if (!existing) {
    const ghost = mark(tool, direction, Boolean(readerSymbols[tool] && mirrored));
    ghost.classList.add('ghost-preview');
    buttons[hoveredCell].append(ghost);
    previewCells.push({ index: hoveredCell, ghost });
  } else if (overwriteHeld) {
    buttons[hoveredCell].classList.add('action-replace');
    previewCells.push({ index: hoveredCell, className: 'action-replace' });
    const ghost = mark(tool, direction, Boolean(readerSymbols[tool] && mirrored));
    ghost.classList.add('ghost-preview');
    buttons[hoveredCell].append(ghost);
    previewCells.push({ index: hoveredCell, ghost });
  } else if (existing.kind === tool) {
    buttons[hoveredCell].classList.add('action-rotate');
    previewCells.push({ index: hoveredCell, className: 'action-rotate' });
  } else {
    buttons[hoveredCell].classList.add('action-select');
    previewCells.push({ index: hoveredCell, className: 'action-select' });
  }
}

function shortPartName(kind) {
  if (kind === 'belt') return 'Belt';
  if (kind === 'reader') return 'B/R';
  if (kind === 'readerGY') return 'G/Y';
  if (kind.startsWith('write')) return 'Write ' + kind.slice(-1);
  return toolByKind[kind]?.label ?? kind;
}

function hideCursorBadge() {
  els['cursor-badge'].hidden = true;
}

function updateCursorBadge() {
  const badge = els['cursor-badge'];
  if (!lastPointerPos) {
    badge.hidden = true;
    return;
  }
  let text = '';
  let tone = '';
  if (erasing) {
    text = '× Erasing';
    tone = 'is-erase';
  } else if (aiming) {
    text = `Aim ${arrows[direction]} ${directions[direction]}`;
    tone = 'is-rotate';
  } else if (paletteDrag?.active) {
    if (dropTarget !== null && board[dropTarget]) {
      text = '⇄ Replace';
      tone = 'is-replace';
    } else {
      text = '+ Place';
      tone = 'is-stamp';
    }
  } else if (tileDrag?.active) {
    text = '✥ Move · R↻' + (readerSymbols[tileDrag.tile.kind] ? ' F⇄' : '');
    tone = 'is-select';
  } else if (blockDrag?.active) {
    const blocked = hoveredCell !== null && !canPlaceBlueprint(
      (hoveredCell % level.width) - blockDrag.anchorDx,
      Math.floor(hoveredCell / level.width) - blockDrag.anchorDy,
      blockDrag.bp,
    );
    text = blocked ? '× Blocked (wall/port/edge)' : `✥ Move (${blockDrag.bp.items.length}) · R↻ F⇄`;
    tone = blocked ? 'is-erase' : 'is-select';
  } else if (marquee?.active) {
    const w = Math.abs(marquee.curX - marquee.anchorX) + 1;
    const h = Math.abs(marquee.curY - marquee.anchorY) + 1;
    text = `□ Select ${w}×${h}`;
    tone = 'is-select';
  } else if (hoveredCell !== null) {
    const x = hoveredCell % level.width;
    const y = Math.floor(hoveredCell / level.width);
    const blockedCell = isBlocked(x, y);
    if (stampActive && clipboard) {
      text = `⧉ Stamp (${clipboard.items.length}) · R↻ F⇄`;
      tone = 'is-stamp';
    } else if (wallAt(level, x, y)) {
      text = '× Blocked (wall)';
      tone = 'is-erase';
    } else if (!blockedCell) {
      const existing = board[hoveredCell];
      if (tool === 'erase') {
        text = existing ? '× Erase' : '× Eraser';
        tone = 'is-erase';
      } else if (tool === 'select') {
        if (isCellSelected(hoveredCell) && selectedTileIndices().length > 0 &&
            selection && (selection.x2 > selection.x1 || selection.y2 > selection.y1)) {
          text = '✥ Drag to move';
          tone = 'is-select';
        } else if (existing && !selection && hoveredCell === focused) {
          text = '↻ Rotate · drag move';
          tone = 'is-rotate';
        } else {
          text = existing ? '□ Select · drag move' : '□ Drag to box-select';
          tone = 'is-select';
        }
      } else if (shiftHeld) {
        text = '□ Drag to box-select';
        tone = 'is-select';
      } else if (!existing) {
        const flip = readerSymbols[tool] && mirrored ? ' ⇄' : '';
        text = `+ ${shortPartName(tool)} ${arrows[direction]}${flip}`;
      } else if (overwriteHeld) {
        text = `⇄ Overwrite (${shortPartName(tool)})`;
        tone = 'is-replace';
      } else if (existing.kind === tool) {
        text = '↻ Rotate';
        tone = 'is-rotate';
      } else {
        text = '□ Select (Ctrl+click overwrites)';
        tone = 'is-select';
      }
    }
  }

  if (!text) {
    badge.hidden = true;
    return;
  }
  badge.className = 'cursor-badge' + (tone ? ' ' + tone : '');
  badge.textContent = text;
  badge.style.left = Math.round(lastPointerPos.x) + 'px';
  badge.style.top = Math.round(lastPointerPos.y) + 'px';
  badge.hidden = false;
}

function showGhost(kind, angle, flipped, clientX, clientY, rebuild = false) {
  const ghost = els['drag-ghost'];
  if (ghost.hidden || rebuild) {
    ghost.replaceChildren(mark(kind, kind === 'erase' ? 0 : angle, flipped));
    ghost.hidden = false;
  }
  if (clientX !== undefined && clientY !== undefined) {
    ghost.style.left = clientX + 'px';
    ghost.style.top = clientY + 'px';
  }
}

function clearDragVisuals() {
  if (tileDrag && buttons[tileDrag.startIndex]) {
    buttons[tileDrag.startIndex].classList.remove('dragging-source');
  }
  if (blockDrag) {
    for (const idx of blockDrag.sourceIndices) {
      buttons[idx]?.classList.remove('dragging-source');
    }
  }
  setDropTarget(null);
  els['drag-ghost'].hidden = true;
  els['drag-ghost'].replaceChildren();
  document.body.classList.remove('is-dragging');
}

function cancelDrag(refreshPreview = true) {
  const wasActive = Boolean(drawing || aiming || erasing || marquee?.active || blockDrag?.active || paletteDrag?.active || tileDrag?.active);
  clearDragVisuals();
  drawing = null;
  aiming = null;
  erasing = null;
  marquee = null;
  blockDrag = null;
  paletteDrag = null;
  tileDrag = null;
  if (refreshPreview) {
    updatePreview();
    updateCursorBadge();
  }
  return wasActive;
}

function rotateAction(forceNext = false) {
  if (paletteDrag?.active) {
    paletteDrag.direction = (paletteDrag.direction + 1) % directions.length;
    direction = paletteDrag.direction;
    showGhost(paletteDrag.kind, paletteDrag.direction, paletteDrag.mirrored, undefined, undefined, true);
    renderTools();
    return;
  }
  if (tileDrag?.active) {
    tileDrag.tile.direction = (tileDrag.tile.direction + 1) % directions.length;
    showGhost(tileDrag.tile.kind, tileDrag.tile.direction, tileDrag.tile.mirrored, undefined, undefined, true);
    return;
  }
  if (blockDrag?.active) {
    blockDrag.bp = rotateBlueprintCW(blockDrag.bp);
    updatePreview();
    return;
  }
  if (stampActive && clipboard && !forceNext) {
    clipboard = rotateBlueprintCW(clipboard);
    updatePreview();
    updateCursorBadge();
    return;
  }
  if (!forceNext && tool === 'select') {
    transformSelectionInPlace('rotate');
    return;
  }
  if (tool === 'erase' || tool === 'select') return;
  direction = (direction + 1) % directions.length;
  renderTools();
  updatePreview();
  updateCursorBadge();
  refreshActiveTip();
}

function mirrorAction(forceNext = false) {
  if (paletteDrag?.active) {
    if (!readerSymbols[paletteDrag.kind]) return;
    paletteDrag.mirrored = !paletteDrag.mirrored;
    mirrored = paletteDrag.mirrored;
    showGhost(paletteDrag.kind, paletteDrag.direction, paletteDrag.mirrored, undefined, undefined, true);
    renderTools();
    return;
  }
  if (tileDrag?.active) {
    if (!readerSymbols[tileDrag.tile.kind]) return;
    tileDrag.tile.mirrored = !tileDrag.tile.mirrored;
    showGhost(tileDrag.tile.kind, tileDrag.tile.direction, tileDrag.tile.mirrored, undefined, undefined, true);
    return;
  }
  if (blockDrag?.active) {
    blockDrag.bp = flipBlueprintH(blockDrag.bp);
    updatePreview();
    return;
  }
  if (stampActive && clipboard && !forceNext) {
    clipboard = flipBlueprintH(clipboard);
    updatePreview();
    updateCursorBadge();
    return;
  }
  if (!forceNext && tool === 'select') {
    transformSelectionInPlace('flip');
    return;
  }
  if (!readerSymbols[tool]) return;
  mirrored = !mirrored;
  renderTools();
  updatePreview();
  updateCursorBadge();
  refreshActiveTip();
}

function orientAction(newDirection) {
  if (paletteDrag?.active) {
    paletteDrag.direction = newDirection;
    direction = newDirection;
    showGhost(paletteDrag.kind, paletteDrag.direction, paletteDrag.mirrored, undefined, undefined, true);
    renderTools();
    return;
  }
  if (tileDrag?.active) {
    tileDrag.tile.direction = newDirection;
    showGhost(tileDrag.tile.kind, tileDrag.tile.direction, tileDrag.tile.mirrored, undefined, undefined, true);
    return;
  }
  if (tool === 'select') {
    const selected = selectedTileIndices();
    if (selected.length === 1) {
      applyPart(selected[0], { ...board[selected[0]], direction: newDirection });
      updateInspector();
      return;
    }
  }
  direction = newDirection;
  renderTools();
  updatePreview();
  updateCursorBadge();
}

function startPaletteDrag(event, kind) {
  if (event.button !== 0 || event.pointerType === 'touch' || kind === 'select') return;
  hideTip();
  selectTool(kind);
  paletteDrag = {
    id: event.pointerId,
    kind,
    direction,
    mirrored: Boolean(readerSymbols[kind] && mirrored),
    startX: event.clientX,
    startY: event.clientY,
    active: false,
  };
}

function tipInfo(target) {
  const host = target?.closest?.('[data-tip]');
  if (!host || host.hidden || boardElement.contains(host)) return null;
  const text = host.dataset.tip;
  return text ? { host, text } : null;
}

function positionTip(host) {
  const tip = els['hover-tip'];
  const rect = host.getBoundingClientRect();
  const tipRect = tip.getBoundingClientRect();
  const margin = 8;
  let left = rect.left + rect.width / 2 - tipRect.width / 2;
  left = Math.max(margin, Math.min(window.innerWidth - tipRect.width - margin, left));
  let top = rect.bottom + 8;
  if (top + tipRect.height + margin > window.innerHeight && rect.top - tipRect.height - 8 >= margin) {
    top = rect.top - tipRect.height - 8;
  }
  tip.style.left = Math.round(left) + 'px';
  tip.style.top = Math.round(top) + 'px';
}

function showTip(host) {
  if (!host?.isConnected || drawing || erasing || marquee?.active || blockDrag?.active || paletteDrag?.active || tileDrag?.active) {
    hideTip();
    return;
  }
  const info = tipInfo(host);
  if (!info) {
    hideTip();
    return;
  }
  const tip = els['hover-tip'];
  tip.textContent = info.text;
  tip.hidden = false;
  positionTip(info.host);
}

function refreshActiveTip() {
  if (hoverTarget && !els['hover-tip'].hidden) showTip(hoverTarget);
}

function hideTip() {
  if (hoverTimer !== null) {
    clearTimeout(hoverTimer);
    hoverTimer = null;
  }
  hoverTarget = null;
  els['hover-tip'].hidden = true;
}

document.addEventListener('pointerover', event => {
  if (event.pointerType === 'touch' || drawing || erasing || marquee?.active || blockDrag?.active || paletteDrag?.active || tileDrag?.active) return;
  const info = tipInfo(event.target);
  if (!info) {
    hideTip();
    return;
  }
  if (info.host === hoverTarget) return;
  if (hoverTimer !== null) clearTimeout(hoverTimer);
  hoverTarget = info.host;
  if (!els['hover-tip'].hidden) showTip(hoverTarget);
  else hoverTimer = setTimeout(() => showTip(hoverTarget), 420);
});
document.addEventListener('pointerleave', () => {
  hideTip();
  hideCursorBadge();
});
window.addEventListener('scroll', () => {
  hideTip();
  hideCursorBadge();
}, { passive: true });

boardElement.addEventListener('pointerover', event => {
  if (event.pointerType === 'touch') return;
  lastPointerPos = { x: event.clientX, y: event.clientY };
  const index = eventCell(event);
  if (index === null || index === hoveredCell) return;
  hoveredCell = index;
  updateInspector();
  updatePreview();
  updateCursorBadge();
});
boardElement.addEventListener('pointerleave', () => {
  if (hoveredCell === null) return;
  hoveredCell = null;
  clearPreview();
  hideCursorBadge();
  updateInspector();
});

function advanceBeltStroke(nx, ny) {
  const nextIndex = cellIndex(level, nx, ny);
  if (nextIndex === drawing.lastIndex) return;
  const lx = drawing.lastIndex % level.width;
  const ly = Math.floor(drawing.lastIndex / level.width);
  const stepDir = deltas.findIndex(([dx, dy]) => dx === nx - lx && dy === ny - ly);
  const nextPort = portAt(level, nx, ny);
  const nextWall = wallAt(level, nx, ny);

  if (tool === 'belt' && stepDir >= 0) {
    if (drawing.beltCells.has(drawing.lastIndex) && board[drawing.lastIndex]?.kind === 'belt' &&
        !nextWall && (!nextPort || nextPort === level.exit)) {
      applyPart(drawing.lastIndex, { kind: 'belt', direction: stepDir }, drawing);
    }
    if (!nextPort && !nextWall) {
      direction = stepDir;
      renderTools();
      if (drawing.overwrite || !board[nextIndex] || board[nextIndex].kind === 'belt') {
        applyPart(nextIndex, { kind: 'belt', direction: stepDir }, drawing);
        if (board[nextIndex]?.kind === 'belt') drawing.beltCells.add(nextIndex);
      }
      drawing.lastIndex = nextIndex;
    }
    return;
  }

  if (!nextPort && !nextWall) {
    if (tool === 'erase' || !board[nextIndex] || board[nextIndex].kind === tool) {
      paint(nextIndex, drawing);
      if (tool === 'belt' && board[nextIndex]?.kind === 'belt') drawing.beltCells.add(nextIndex);
    }
    drawing.lastIndex = nextIndex;
  }
}

boardElement.addEventListener('touchstart', event => {
  // Cancel native long-press selection before it can interrupt the board gesture.
  event.preventDefault();
}, { passive: false });

boardElement.addEventListener('pointerdown', event => {
  const index = eventCell(event);
  if (index === null) return;
  closeMorphMenu();

  if (event.pointerType === 'touch') {
    activeTouches.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
      startX: event.clientX,
      startY: event.clientY,
    });
    if (activeTouches.size >= 2) {
      event.preventDefault();
      cancelHold();
      cancelDrag(false);
      // Roll back an accidental stray single-finger placement if finger 2 landed right after finger 1.
      if (lastTouchEdit && Date.now() - lastTouchEdit.at < 260 && history.length > lastTouchEdit.historyLen) {
        while (history.length > lastTouchEdit.historyLen) {
          board = history.pop();
        }
        for (const idx of board.keys()) renderCell(idx);
        saveBoard();
        lastTouchEdit = null;
      }
      const [p1, p2] = [...activeTouches.values()];
      multiTouch = {
        startDist: Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y)),
        startZoom: boardZoom,
        startMidX: (p1.x + p2.x) / 2,
        startMidY: (p1.y + p2.y) / 2,
        startPanX: boardPanX,
        startPanY: boardPanY,
        startedAt: Date.now(),
        maxMove: 0,
      };
      return;
    }
  } else {
    lastPointerPos = { x: event.clientX, y: event.clientY };
  }

  if (event.button === 1) {
    event.preventDefault();
    pipetteCell(index);
    return;
  }
  if (event.button === 2) {
    event.preventDefault();
    hideTip();
    clearPreview();
    handledContextErase = true;
    if (stampActive) {
      stampActive = false;
      updatePreview();
      updateCursorBadge();
      return;
    }
    setFocus(index);
    erasing = { id: event.pointerId, changed: false, lastIndex: index };
    applyPart(index, null, erasing);
    updateCursorBadge();
    return;
  }
  if (event.button !== 0) return;
  event.preventDefault();
  hideTip();
  clearPreview();
  handledPointerClick = true;

  if (stampActive && clipboard) {
    const [ox, oy] = stampOriginFor(index, clipboard);
    stampBlueprintAt(ox, oy, clipboard);
    updatePreview();
    updateCursorBadge();
    return;
  }

  const x = index % level.width;
  const y = Math.floor(index / level.width);

  if (event.pointerType === 'touch' && !isBlocked(x, y)) {
    lastTouchEdit = { pointerId: event.pointerId, at: Date.now(), historyLen: history.length };
    cancelHold();
    holdPointerId = event.pointerId;
    const hx = event.clientX;
    const hy = event.clientY;
    holdTimer = setTimeout(() => openMorphMenu(index, hx, hy), 340);
    holdTimer?.unref?.();
  }

  if (event.shiftKey) {
    setFocus(index);
    marquee = {
      id: event.pointerId,
      anchorX: x,
      anchorY: y,
      curX: x,
      curY: y,
      active: false,
    };
    return;
  }

  if (tool === 'select') {
    if (isCellSelected(index) && selectedTileIndices().length > 0 &&
        selection && (selection.x2 > selection.x1 || selection.y2 > selection.y1)) {
      const bp = blueprintFromSelection();
      const sourceIndices = selectedTileIndices();
      blockDrag = {
        id: event.pointerId,
        bp,
        anchorDx: x - bp.minX,
        anchorDy: y - bp.minY,
        sourceIndices,
        sourceSet: new Set(sourceIndices),
        clickIndex: index,
        startX: event.clientX,
        startY: event.clientY,
        active: false,
      };
      return;
    }
    const wasAlreadySelected = !selection && index === focused && Boolean(board[index]);
    clearSelection();
    setFocus(index);
    if (board[index] && !isBlocked(x, y)) {
      tileDrag = {
        id: event.pointerId,
        startIndex: index,
        tile: cloneTile(board[index]),
        startX: event.clientX,
        startY: event.clientY,
        shiftKey: false,
        selectOnClick: false,
        wasAlreadySelected,
        active: false,
      };
      return;
    }
    marquee = { id: event.pointerId, anchorX: x, anchorY: y, curX: x, curY: y, active: false, overwriteIndex: null };
    return;
  }

  clearSelection();
  setFocus(index);
  if (isBlocked(x, y)) return;

  const existing = board[index];
  const forceOverwrite = Boolean(event.ctrlKey || event.metaKey);
  if (tool === 'erase') {
    drawing = {
      id: event.pointerId,
      changed: false,
      startIndex: index,
      lastIndex: index,
      moved: false,
      deferredStart: false,
      overwrite: false,
      beltCells: new Set(),
    };
    paint(index, drawing);
    return;
  }

  if (existing && !forceOverwrite && tool === 'belt' && existing.kind === 'belt') {
    drawing = {
      id: event.pointerId,
      changed: false,
      startIndex: index,
      lastIndex: index,
      moved: false,
      deferredStart: true,
      overwrite: false,
      beltCells: new Set([index]),
    };
    return;
  }

  if (existing && !forceOverwrite && tool.startsWith('write') && existing.kind === tool) {
    aiming = {
      id: event.pointerId,
      index,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
      deferredRotate: true,
      group: { changed: false },
    };
    updateCursorBadge();
    return;
  }

  if (existing && !forceOverwrite) {
    tileDrag = {
      id: event.pointerId,
      startIndex: index,
      tile: cloneTile(existing),
      startX: event.clientX,
      startY: event.clientY,
      shiftKey: false,
      selectOnClick: existing.kind !== tool,
      wasAlreadySelected: false,
      active: false,
    };
    return;
  }

  if (tool !== 'belt') {
    aiming = {
      id: event.pointerId,
      index,
      startX: event.clientX,
      startY: event.clientY,
      group: { changed: false },
    };
    paint(index, aiming.group);
    updateCursorBadge();
    return;
  }

  drawing = {
    id: event.pointerId,
    changed: false,
    startIndex: index,
    lastIndex: index,
    moved: false,
    deferredStart: false,
    overwrite: forceOverwrite,
    beltCells: new Set(),
  };
  paint(index, drawing);
  if (tool === 'belt' && board[index]?.kind === 'belt') drawing.beltCells.add(index);
});

window.addEventListener('pointermove', event => {
  if (event.pointerType === 'touch' && activeTouches.has(event.pointerId)) {
    const entry = activeTouches.get(event.pointerId);
    entry.x = event.clientX;
    entry.y = event.clientY;
    if (holdPointerId === event.pointerId && Math.hypot(entry.x - entry.startX, entry.y - entry.startY) > 10) {
      cancelHold();
    }
    if (multiTouch && activeTouches.size >= 2) {
      const [p1, p2] = [...activeTouches.values()];
      const dist = Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      const midX = (p1.x + p2.x) / 2;
      const midY = (p1.y + p2.y) / 2;
      const move = Math.max(
        Math.abs(dist - multiTouch.startDist),
        Math.hypot(midX - multiTouch.startMidX, midY - multiTouch.startMidY),
      );
      if (move > multiTouch.maxMove) multiTouch.maxMove = move;
      if (multiTouch.maxMove > 10) {
        const nextZoom = Math.max(1, Math.min(2.6, multiTouch.startZoom * (dist / multiTouch.startDist)));
        const rect = boardElement.parentElement?.getBoundingClientRect?.() ?? { left: 0, top: 0 };
        const localMidX = multiTouch.startMidX - rect.left;
        const localMidY = multiTouch.startMidY - rect.top;
        const ratio = nextZoom / multiTouch.startZoom;
        boardZoom = nextZoom;
        boardPanX = (midX - multiTouch.startMidX) + localMidX - (localMidX - multiTouch.startPanX) * ratio;
        boardPanY = (midY - multiTouch.startMidY) + localMidY - (localMidY - multiTouch.startPanY) * ratio;
        applyBoardTransform();
      }
      return;
    }
  } else if (event.pointerType !== 'touch') {
    lastPointerPos = { x: event.clientX, y: event.clientY };
    if (!els['cursor-badge'].hidden) {
      els['cursor-badge'].style.left = Math.round(event.clientX) + 'px';
      els['cursor-badge'].style.top = Math.round(event.clientY) + 'px';
    }
  }

  if (aiming?.id === event.pointerId) {
    const dx = event.clientX - aiming.startX;
    const dy = event.clientY - aiming.startY;
    if (Math.hypot(dx, dy) >= 10) {
      aiming.moved = true;
      const aimDir = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 0 : 2) : (dy > 0 ? 1 : 3);
      const current = board[aiming.index];
      if (current && current.direction !== aimDir) {
        direction = aimDir;
        renderTools();
        applyPart(aiming.index, { ...current, direction: aimDir }, aiming.group);
      }
      updateCursorBadge();
    }
    return;
  }

  if (erasing?.id === event.pointerId) {
    const nextIndex = cellAtPoint(event.clientX, event.clientY);
    if (nextIndex === null || nextIndex === erasing.lastIndex) return;
    const lx = erasing.lastIndex % level.width;
    const ly = Math.floor(erasing.lastIndex / level.width);
    const nx = nextIndex % level.width;
    const ny = Math.floor(nextIndex / level.width);
    for (const [sx, sy] of orthogonalSteps(lx, ly, nx, ny)) {
      const sIdx = cellIndex(level, sx, sy);
      erasing.lastIndex = sIdx;
      applyPart(sIdx, null, erasing);
    }
    updateCursorBadge();
    return;
  }

  if (marquee?.id === event.pointerId) {
    const nextIndex = cellAtPoint(event.clientX, event.clientY);
    if (nextIndex === null) return;
    const nx = nextIndex % level.width;
    const ny = Math.floor(nextIndex / level.width);
    if (nx !== marquee.anchorX || ny !== marquee.anchorY) marquee.active = true;
    marquee.curX = nx;
    marquee.curY = ny;
    if (marquee.active) {
      if (tool !== 'select') {
        tool = 'select';
        updateToolDetails();
      }
      setSelection({ x1: marquee.anchorX, y1: marquee.anchorY, x2: nx, y2: ny });
      updateCursorBadge();
    }
    return;
  }

  if (blockDrag?.id === event.pointerId) {
    const dist = Math.hypot(event.clientX - blockDrag.startX, event.clientY - blockDrag.startY);
    if (!blockDrag.active && dist > 6) {
      blockDrag.active = true;
      hideTip();
      document.body.classList.add('is-dragging');
      for (const idx of blockDrag.sourceIndices) buttons[idx]?.classList.add('dragging-source');
    }
    if (blockDrag.active) {
      const idx = cellAtPoint(event.clientX, event.clientY);
      hoveredCell = idx;
      updatePreview();
      updateCursorBadge();
    }
    return;
  }

  if (paletteDrag?.id === event.pointerId) {
    const dist = Math.hypot(event.clientX - paletteDrag.startX, event.clientY - paletteDrag.startY);
    if (!paletteDrag.active && dist > 6) {
      paletteDrag.active = true;
      hideTip();
      clearPreview();
      document.body.classList.add('is-dragging');
    }
    if (paletteDrag.active) {
      showGhost(paletteDrag.kind, paletteDrag.direction, paletteDrag.mirrored, event.clientX, event.clientY);
      const idx = cellAtPoint(event.clientX, event.clientY);
      const valid = idx !== null && !isBlocked(idx % level.width, Math.floor(idx / level.width));
      setDropTarget(valid ? idx : null, valid && Boolean(board[idx]) && paletteDrag.kind !== 'erase');
      updateCursorBadge();
    }
    return;
  }

  if (tileDrag?.id === event.pointerId) {
    const dist = Math.hypot(event.clientX - tileDrag.startX, event.clientY - tileDrag.startY);
    if (!tileDrag.active && dist > 6) {
      tileDrag.active = true;
      hideTip();
      clearPreview();
      document.body.classList.add('is-dragging');
      buttons[tileDrag.startIndex].classList.add('dragging-source');
    }
    if (tileDrag.active) {
      showGhost(tileDrag.tile.kind, tileDrag.tile.direction, tileDrag.tile.mirrored, event.clientX, event.clientY);
      const idx = cellAtPoint(event.clientX, event.clientY);
      const valid = idx !== null && !isBlocked(idx % level.width, Math.floor(idx / level.width));
      setDropTarget(valid ? idx : null);
      updateCursorBadge();
    }
    return;
  }

  if (drawing?.id === event.pointerId) {
    const nextIndex = cellAtPoint(event.clientX, event.clientY);
    if (nextIndex === null || nextIndex === drawing.lastIndex) return;
    drawing.moved = true;
    const lx = drawing.lastIndex % level.width;
    const ly = Math.floor(drawing.lastIndex / level.width);
    const nx = nextIndex % level.width;
    const ny = Math.floor(nextIndex / level.width);
    for (const [sx, sy] of orthogonalSteps(lx, ly, nx, ny)) {
      advanceBeltStroke(sx, sy);
    }
  }
});

window.addEventListener('pointerup', event => {
  setTimeout(() => {
    handledPointerClick = false;
    handledContextErase = false;
  }, 0)?.unref?.();

  if (holdPointerId === event.pointerId) cancelHold();
  if (activeTouches.has(event.pointerId)) {
    activeTouches.delete(event.pointerId);
    if (multiTouch) {
      if (activeTouches.size === 0) {
        const gesture = multiTouch;
        multiTouch = null;
        if (Date.now() - gesture.startedAt < 320 && gesture.maxMove < 14) {
          undo();
          updateTouchIntent('Undid last change (2-finger tap)');
          setTimeout(() => updateTouchIntent(), 1400)?.unref?.();
        }
      }
      return;
    }
  }

  if (aiming?.id === event.pointerId) {
    const finished = aiming;
    aiming = null;
    if (finished.deferredRotate && !finished.moved) {
      const current = board[finished.index];
      if (current && current.kind === tool) {
        applyPart(finished.index, { ...current, direction: (current.direction + 1) % directions.length });
      }
    }
    updatePreview();
    updateCursorBadge();
    return;
  }

  if (erasing?.id === event.pointerId) {
    erasing = null;
    updatePreview();
    updateCursorBadge();
    return;
  }

  if (marquee?.id === event.pointerId) {
    const finished = marquee;
    marquee = null;
    if (!finished.active) {
      clearSelection();
      setFocus(cellIndex(level, finished.anchorX, finished.anchorY));
    }
    updatePreview();
    updateCursorBadge();
    return;
  }

  if (blockDrag?.id === event.pointerId) {
    const drag = blockDrag;
    const dropCell = cellAtPoint(event.clientX, event.clientY) ?? hoveredCell;
    clearDragVisuals();
    blockDrag = null;
    if (drag.active && dropCell !== null) {
      const hx = dropCell % level.width;
      const hy = Math.floor(dropCell / level.width);
      const originX = hx - drag.anchorDx;
      const originY = hy - drag.anchorDy;
      if (canPlaceBlueprint(originX, originY, drag.bp)) {
        remember();
        for (const idx of drag.sourceIndices) {
          board[idx] = null;
          renderCell(idx);
        }
        for (const { dx, dy, tile } of drag.bp.items) {
          const tIdx = cellIndex(level, originX + dx, originY + dy);
          board[tIdx] = cloneTile(tile);
          renderCell(tIdx);
        }
        setSelection({
          x1: originX,
          y1: originY,
          x2: originX + drag.bp.width - 1,
          y2: originY + drag.bp.height - 1,
        });
        saveBoard();
      }
    } else if (!drag.active) {
      clearSelection();
      setFocus(drag.clickIndex);
    }
    updatePreview();
    updateCursorBadge();
    return;
  }

  if (paletteDrag?.id === event.pointerId) {
    const drag = paletteDrag;
    const target = dropTarget;
    clearDragVisuals();
    paletteDrag = null;
    if (drag.active && target !== null) {
      setFocus(target);
      const part = drag.kind === 'erase' ? null : { kind: drag.kind, direction: drag.direction };
      if (part && readerSymbols[drag.kind] && drag.mirrored) part.mirrored = true;
      applyPart(target, part);
    }
    updatePreview();
    updateCursorBadge();
    return;
  }

  if (tileDrag?.id === event.pointerId) {
    const drag = tileDrag;
    const target = dropTarget;
    clearDragVisuals();
    tileDrag = null;
    if (drag.active) {
      if (target !== null) {
        if (target !== drag.startIndex) {
          movePart(drag.startIndex, target, drag.tile);
        } else {
          applyPart(drag.startIndex, drag.tile);
        }
      }
    } else if (drag.selectOnClick) {
      tool = 'select';
      updateToolDetails();
      setFocus(drag.startIndex);
    } else if (tool === 'select' && drag.wasAlreadySelected) {
      const current = board[drag.startIndex];
      if (current) applyPart(drag.startIndex, { ...current, direction: (current.direction + 1) % directions.length });
    } else if (!drag.shiftKey && tool !== 'select') {
      const current = board[drag.startIndex];
      if (current && current.kind === tool) {
        applyPart(drag.startIndex, { ...current, direction: (current.direction + 1) % directions.length });
      }
    }
    updatePreview();
    updateCursorBadge();
    return;
  }

  if (drawing?.id === event.pointerId) {
    const finished = drawing;
    drawing = null;
    if (finished.deferredStart && !finished.moved) {
      const current = board[finished.startIndex];
      if (current && current.kind === 'belt') {
        const nextDir = (current.direction + 1) % directions.length;
        applyPart(finished.startIndex, { kind: 'belt', direction: nextDir });
      }
    }
    updatePreview();
    updateCursorBadge();
  }
});

for (const type of ['pointercancel', 'blur']) {
  window.addEventListener(type, () => {
    handledPointerClick = false;
    handledContextErase = false;
    shiftHeld = false;
    overwriteHeld = false;
    cancelHold();
    activeTouches.clear();
    multiTouch = null;
    cancelDrag();
    hideTip();
    hideCursorBadge();
  });
}
document.addEventListener('pointerdown', event => {
  if (!els['morph-menu'].hidden && !els['morph-menu'].contains?.(event.target)) {
    closeMorphMenu();
  }
});
document.addEventListener('keyup', event => {
  if (event.key === 'Shift' && shiftHeld) {
    shiftHeld = false;
    updatePreview();
    updateCursorBadge();
  } else if ((event.key === 'Control' || event.key === 'Meta') && overwriteHeld) {
    overwriteHeld = false;
    updatePreview();
    updateCursorBadge();
  }
});
boardElement.addEventListener('click', event => {
  if (handledPointerClick) {
    handledPointerClick = false;
    return;
  }
  const index = eventCell(event);
  if (index === null) return;
  setFocus(index);
  if (!event.shiftKey && tool !== 'select') {
    const current = board[index];
    if (tool === 'erase') {
      paint(index);
    } else if (!current) {
      paint(index);
    } else if (current.kind === tool) {
      applyPart(index, { ...current, direction: (current.direction + 1) % directions.length });
    } else {
      tool = 'select';
      updateToolDetails();
    }
  }
});
boardElement.addEventListener('contextmenu', event => {
  event.preventDefault();
  if (event.pointerType === 'touch' || event.sourceCapabilities?.firesTouchEvents) return;
  const index = eventCell(event);
  if (index === null) return;
  if (handledContextErase) return;
  if (stampActive) {
    stampActive = false;
    updatePreview();
    updateCursorBadge();
    return;
  }
  setFocus(index);
  applyPart(index, null);
});
boardElement.addEventListener('keydown', event => {
  const index = eventCell(event);
  if (index === null) return;
  const key = event.key;
  const x = index % level.width;
  const y = Math.floor(index / level.width);
  const offsets = {
    ArrowLeft: x > 0 ? -1 : 0,
    ArrowRight: x < level.width - 1 ? 1 : 0,
    ArrowUp: y > 0 ? -level.width : 0,
    ArrowDown: y < level.height - 1 ? level.width : 0,
  };
  if (Object.hasOwn(offsets, key)) {
    event.preventDefault();
    clearSelection();
    setFocus(index + offsets[key]);
  }
});
document.addEventListener('keydown', event => {
  if (event.key === 'Shift' && !shiftHeld) {
    shiftHeld = true;
    updatePreview();
    updateCursorBadge();
  } else if ((event.key === 'Control' || event.key === 'Meta') && !overwriteHeld) {
    overwriteHeld = true;
    updatePreview();
    updateCursorBadge();
  }
  if (event.target?.closest?.('input, textarea, select, [contenteditable]')) return;
  if ((event.ctrlKey || event.metaKey) && !event.altKey) {
    const lower = event.key.toLowerCase();
    if (lower === 'z') {
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
      return;
    }
    if (lower === 'y' && !event.shiftKey) {
      event.preventDefault();
      redo();
      return;
    }
    if (lower === 'c' && !event.shiftKey) {
      if (copySelectionToStamp(false)) event.preventDefault();
      return;
    }
    if (lower === 'x' && !event.shiftKey) {
      if (copySelectionToStamp(true)) event.preventDefault();
      return;
    }
    if (lower === 'v' && !event.shiftKey && clipboard) {
      event.preventDefault();
      enterStampMode(clipboard);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      runTests();
      return;
    }
  }
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key === ' ' && !event.target?.closest?.('a, button:not(.cell)')) {
    event.preventDefault();
    toggleWatch();
    return;
  }
  if (event.key === 'Delete' || event.key === 'Backspace') {
    event.preventDefault();
    deleteSelection();
    return;
  }
  if (event.key === 'Escape') {
    hideTip();
    if (!els['morph-menu'].hidden) {
      closeMorphMenu();
      event.preventDefault();
      return;
    }
    if (cancelDrag()) {
      event.preventDefault();
      return;
    }
    if (stampActive) {
      stampActive = false;
      updatePreview();
      updateCursorBadge();
      updateTouchIntent();
      event.preventDefault();
      return;
    }
    if (!els['board-export'].hidden) {
      els['board-export'].hidden = true;
      return;
    }
    if (tool !== 'select') {
      selectTool('select');
      event.preventDefault();
      return;
    }
    if (selection) {
      clearSelection();
      event.preventDefault();
      return;
    }
  }
  const available = availableTools();
  const index = Number(event.key) - 1;
  if (available[index]) selectTool(available[index].kind);
  const key = event.key.toLowerCase();
  if (key === 't' && !event.shiftKey) {
    event.preventDefault();
    runTests();
  } else if (key === 'q' && !event.shiftKey) {
    const src = hoveredCell ?? focused;
    if (src !== null && board[src]) {
      event.preventDefault();
      pipetteCell(src);
    }
  } else if (key === 'c' && !event.shiftKey && tool === 'select') {
    if (copySelectionToStamp(false)) event.preventDefault();
  } else if (key === 'r') {
    event.preventDefault();
    rotateAction(event.shiftKey);
  } else if (key === 'f') {
    event.preventDefault();
    mirrorAction(event.shiftKey);
  } else if (!event.shiftKey && Object.hasOwn(wasdDirections, key)) {
    event.preventDefault();
    orientAction(wasdDirections[key]);
  } else if (key === 'z') {
    event.preventDefault();
    if (event.shiftKey) redo();
    else undo();
  } else if (key === 'u' && !event.shiftKey) {
    event.preventDefault();
    undo();
  } else if (key === 'y' && !event.shiftKey) {
    event.preventDefault();
    redo();
  }
});

els.rotate.addEventListener('click', () => rotateAction(true));
els['rotate-tile'].addEventListener('click', () => transformSelectionInPlace('rotate'));
els['mirror-tile'].addEventListener('click', () => transformSelectionInPlace('flip'));
els['copy-selection'].addEventListener('click', () => copySelectionToStamp(false));
els['delete-selection'].addEventListener('click', deleteSelection);
els['mirror-next'].addEventListener('click', () => mirrorAction(true));
els.run.addEventListener('click', runTests);
els['mobile-run'].addEventListener('click', runTests);
els['mobile-watch'].addEventListener('click', () => toggleWatch(false));
els['mobile-step'].addEventListener('click', () => stepRun(false));
els['reset-zoom'].addEventListener('click', resetBoardZoom);
els.watch.addEventListener('click', () => toggleWatch(true));
els.step.addEventListener('click', () => stepRun(true));
els.speed.addEventListener('click', () => {
  speedIndex = (speedIndex + 1) % speeds.length;
  progress._speed = speedIndex;
  saveProgress();
  renderControls();
});
els.clear.addEventListener('click', clearBoard);
els.undo.addEventListener('click', undo);
els.redo.addEventListener('click', redo);
els['guide-toggle'].addEventListener('click', () => {
  setGuideOpen(els['guide-panel'].hidden);
});
els['close-guide'].addEventListener('click', () => {
  progress._guideDismissed = true;
  saveProgress();
  setGuideOpen(false);
});
els['copy-board'].addEventListener('click', async () => {
  const request = ++copyRequest;
  const expected = level.solve(input);
  const state = run.state;
  const expectedText = expected === true ? 'accept'
    : (expected === false || expected === null) ? 'reject'
      : 'deliver ' + JSON.stringify(expected);
  const snapshot = [
    'Relay Works — ' + level.title + ' (' + level.id + ')',
    level.description,
    '',
    formatBoard(level, board),
    '',
    'Selected input ' + JSON.stringify(input) + ' · Expected ' + expectedText,
    'Run ' + state.status + ' after ' + state.steps + ' moves, tape ' + JSON.stringify(state.tape),
    'Position row ' + (state.y + 1) + ', column ' + (state.x + 1),
  ].join('\n');

  try {
    await navigator.clipboard.writeText(snapshot);
    if (request !== copyRequest) return;
    els['board-export'].hidden = true;
    els['copy-board'].textContent = 'Copied';
    els['copy-status'].textContent = 'Board copied. Paste it into your message.';
    setTimeout(() => {
      if (request === copyRequest) els['copy-board'].textContent = 'Copy board';
    }, 1400)?.unref?.();
  } catch {
    if (request !== copyRequest) return;
    els['export-label'].textContent = 'Copy this snapshot and paste it into your message.';
    els['board-text'].value = snapshot;
    els['board-export'].hidden = false;
    els['board-text'].focus();
    els['board-text'].select();
  }
});

function shareUrlFor(puzzle) {
  const href = puzzle.date
    ? dailyHref(puzzle.date, puzzle.tier)
    : puzzle.difficulty
      ? challengeHref(puzzle.difficulty, puzzle.seed)
      : puzzleHref(puzzle);
  return new URL(href, location.href).href;
}

function buildShareScorecard() {
  const puzzle = level;
  const url = shareUrlFor(puzzle);
  const record = progress[puzzle.id] ?? {};
  const solved = Boolean(verification?.passed || record.completedAt);
  const tierLabel = puzzle.tier === 'difficult' ? 'Difficult' : 'Normal';
  if (!solved) {
    if (puzzle.date) {
      return {
        title: `Relay Works Daily (${tierLabel}) · ${puzzle.date}`,
        text: [
          `🤖 Relay Works Daily (${tierLabel}) · ${puzzle.date}`,
          'Can you solve today’s circuit? Ranked by fewest parts, then time.',
          '',
          url,
        ].join('\n'),
      };
    }
    return {
      title: `Relay Works · ${puzzle.title}`,
      text: [`🤖 Relay Works · ${puzzle.title}`, '', url].join('\n'),
    };
  }

  const header = puzzle.date
    ? `🤖 Relay Works Daily (${tierLabel}) · ${puzzle.date}`
    : campaign.includes(puzzle)
      ? `🤖 Relay Works · Level ${puzzle.number} ${puzzle.title}`
      : `🤖 Relay Works · ${puzzle.title}`;

  const currentParts = countPlacedParts();
  const parts = verification?.passed ? currentParts : (record.bestParts ?? currentParts);
  const partsText = `${parts} ${parts === 1 ? 'part' : 'parts'}`;
  const rank = latestLeaderboard?.puzzleId === puzzle.id ? latestLeaderboard.self?.rank : null;

  let stats;
  if (puzzle.date) {
    const elapsed = record.bestElapsed ?? record.elapsed ?? Math.max(0, Date.now() - record.startedAt);
    stats = `🧩 ${partsText} · ⏱️ ${formatClock(elapsed)}`;
  } else {
    const steps = verification?.passed
      ? verification.results.reduce((sum, entry) => sum + entry.actual.steps, 0)
      : (latestLeaderboard?.puzzleId === puzzle.id ? latestLeaderboard.self?.steps : null);
    stats = `🧩 ${partsText}` + (Number.isInteger(steps) ? ` · 👣 ${steps} moves` : '');
  }
  if (rank) stats += ` · 🏆 #${rank}`;

  return { title: header, text: [header, stats, '', url].join('\n') };
}

async function shareScorecard(triggerButton) {
  const request = ++copyRequest;
  const puzzle = level;
  const originalLabel = triggerButton.textContent;
  const { title, text } = buildShareScorecard();
  const preferNative = typeof navigator.share === 'function' &&
    Boolean(window.matchMedia?.('(pointer: coarse)')?.matches);

  if (preferNative) {
    try {
      await navigator.share({ title, text });
      return;
    } catch (error) {
      if (error?.name === 'AbortError') return;
    }
  }

  try {
    await navigator.clipboard.writeText(text);
    if (request !== copyRequest || puzzle !== level) return;
    els['board-export'].hidden = true;
    triggerButton.textContent = 'Copied!';
    els['copy-status'].textContent = 'Result copied. Paste it anywhere to share.';
    setTimeout(() => {
      if (request === copyRequest && puzzle === level) triggerButton.textContent = originalLabel;
    }, 1500)?.unref?.();
  } catch {
    if (request !== copyRequest || puzzle !== level) return;
    els['export-label'].textContent = 'Copy this scorecard and paste it anywhere to share.';
    els['board-text'].value = text;
    els['board-export'].hidden = false;
    els['board-text'].focus();
    els['board-text'].select();
  }
}
els['close-export'].addEventListener('click', () => {
  els['board-export'].hidden = true;
  els['copy-board'].focus();
});
els.hint.addEventListener('click', () => {
  els['hint-text'].hidden = !els['hint-text'].hidden;
  els.hint.setAttribute('aria-expanded', String(!els['hint-text'].hidden));
});
els.failure.addEventListener('click', () => {
  if (!failure) return;
  selectCase(failure.input);
  setResult(describeOutcome(failure.actual) + '. Expected ' + formatExpected(failure.expected) + '.', 'failed');
});
els.next.addEventListener('click', () => {
  const next = nextPuzzle();
  if (next) navigate(puzzleHref(next));
});
els.share.addEventListener('click', () => shareScorecard(els.share));
els['share-result'].addEventListener('click', () => shareScorecard(els['share-result']));
els['campaign-tab'].addEventListener('click', event => followLink(event, './'));
els['workshop-tab'].addEventListener('click', event => followLink(event, workshopHref(workshop[0])));
els['challenges-tab'].addEventListener('click', event => followLink(event, challengeHref('standard')));
els['daily-tab'].addEventListener('click', event => followLink(event, dailyHref(utcDate(), 'normal')));
els['daily-normal'].addEventListener('click', event => followLink(event, dailyHref(level.date ?? utcDate(), 'normal')));
els['daily-difficult'].addEventListener('click', event => followLink(event, dailyHref(level.date ?? utcDate(), 'difficult')));
els['challenge-puzzle'].addEventListener('change', () => {
  const puzzle = contracts.find(entry => entry.id === els['challenge-puzzle'].value);
  navigate(puzzle ? contractHref(puzzle) : challengeHref('standard'));
});
els.difficulty.addEventListener('change', () => navigate(challengeHref(els.difficulty.value, level.seed)));
els['new-challenge'].addEventListener('click', () => {
  const random = new Uint32Array(1);
  let puzzle;
  do {
    crypto.getRandomValues(random);
    const seed = random[0].toString(16).padStart(8, '0');
    puzzle = challengeFor(level.difficulty, seed);
  } while (puzzle.description === level.description);
  navigate(challengeHref(puzzle.difficulty, puzzle.seed));
});
els['copy-challenge'].addEventListener('click', () =>
  copyPuzzleLink(els['copy-challenge'], level.difficulty ? challengeHref(level.difficulty, level.seed) : contractHref(level)));
window.addEventListener('popstate', () => openRoute(route()));

function buildLeaderboardRow(entry, isDaily) {
  const row = document.createElement('li');
  row.className = 'leaderboard-row' + (entry.isSelf ? ' is-self' : '');
  const rank = document.createElement('span');
  rank.className = 'leaderboard-rank';
  rank.textContent = '#' + entry.rank;
  const name = document.createElement('span');
  name.className = 'leaderboard-name';
  name.textContent = entry.name;
  const parts = document.createElement('span');
  parts.className = 'leaderboard-parts';
  parts.textContent = entry.parts + (entry.parts === 1 ? ' pt' : ' pts');
  const secondary = document.createElement('span');
  secondary.className = 'leaderboard-secondary';
  secondary.textContent = isDaily
    ? (Number.isFinite(entry.elapsedMs) ? formatClock(entry.elapsedMs) : '—')
    : entry.steps + ' mv';
  row.append(rank, name, parts, secondary);
  return row;
}

function renderLeaderboard(data, note = '') {
  latestLeaderboard = data;
  const isDaily = data.mode === 'daily';
  if (isDaily && data.puzzleId === level?.id && data.self) {
    const record = progress[level.id] ?? (progress[level.id] = {});
    const changed = record.bestParts !== data.self.parts ||
      (Number.isFinite(data.self.elapsedMs) && record.bestElapsed !== data.self.elapsedMs);
    record.bestParts = data.self.parts;
    if (Number.isFinite(data.self.elapsedMs)) record.bestElapsed = data.self.elapsedMs;
    record.completedAt ??= Date.now();
    if (changed) saveProgress();
    renderTimer();
    renderDailyTiers();
  }
  els['leaderboard-count'].textContent = data.totalPlayers + (data.totalPlayers === 1 ? ' solver' : ' solvers');
  els['leaderboard-list'].replaceChildren(
    ...data.scores.map(entry => buildLeaderboardRow(entry, isDaily)),
  );
  if (data.self && !data.scores.some(entry => entry.isSelf)) {
    const list = document.createElement('ol');
    list.className = 'leaderboard-list';
    list.append(buildLeaderboardRow(data.self, isDaily));
    els['leaderboard-self'].replaceChildren(list);
    els['leaderboard-self'].hidden = false;
  } else {
    els['leaderboard-self'].replaceChildren();
    els['leaderboard-self'].hidden = true;
  }
  els['leaderboard-status'].textContent = note || (data.scores.length === 0 ? 'No verified scores yet — be the first!' : '');
}

async function loadLeaderboard() {
  const puzzle = level;
  const requestId = ++leaderboardRequest;
  els['leaderboard-rule'].textContent = puzzle.date
    ? 'Ranked by fewest parts, then elapsed time.'
    : 'Ranked by fewest parts, then total moves.';
  els['leaderboard-count'].textContent = '';
  els['leaderboard-list'].replaceChildren();
  els['leaderboard-self'].hidden = true;
  if (typeof fetch !== 'function') {
    els['leaderboard-status'].textContent = 'Leaderboard unavailable offline.';
    return;
  }
  els['leaderboard-status'].textContent = 'Loading…';
  try {
    const query = '?puzzle=' + encodeURIComponent(puzzle.id) + '&player=' + encodeURIComponent(ensurePlayerId());
    const response = await fetch('/api/scores' + query);
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const data = await response.json();
    if (puzzle !== level || requestId !== leaderboardRequest) return;
    renderLeaderboard(data);
  } catch {
    if (puzzle !== level || requestId !== leaderboardRequest) return;
    els['leaderboard-status'].textContent = 'Leaderboard unavailable offline.';
  }
}

async function submitScore(puzzle, submittedBoard, elapsedMs) {
  if (typeof fetch !== 'function') return;
  const requestId = ++leaderboardRequest;
  els['leaderboard-status'].textContent = 'Submitting verified score…';
  try {
    const response = await fetch('/api/scores', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        puzzleId: puzzle.id,
        playerId: ensurePlayerId(),
        name: progress._playerName ?? '',
        board: submittedBoard,
        elapsedMs,
      }),
    });
    const data = await response.json();
    if (puzzle !== level || requestId !== leaderboardRequest) return;
    if (!response.ok) {
      els['leaderboard-status'].textContent = data.error || 'Could not save score.';
      return;
    }
    const note = data.self
      ? (data.improved
        ? `New personal best! Rank #${data.self.rank} of ${data.totalPlayers}.`
        : `Verified! Your best stays #${data.self.rank} of ${data.totalPlayers}.`)
      : '';
    renderLeaderboard(data, note);
  } catch {
    if (puzzle !== level || requestId !== leaderboardRequest) return;
    els['leaderboard-status'].textContent = 'Solved locally (leaderboard offline).';
  }
}

async function savePlayerName(event) {
  event.preventDefault();
  const raw = els['player-name'].value.replace(/\s+/g, ' ').trim().slice(0, 24);
  els['player-name'].value = raw;
  progress._playerName = raw;
  saveProgress();
  if (typeof fetch !== 'function') {
    els['leaderboard-status'].textContent = 'Nickname saved locally.';
    return;
  }
  els['leaderboard-status'].textContent = 'Saving nickname…';
  try {
    const response = await fetch('/api/player', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId: ensurePlayerId(), name: raw }),
    });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    await loadLeaderboard();
    els['leaderboard-status'].textContent = raw ? 'Nickname saved as ' + raw + '.' : 'Using anonymous guest name.';
  } catch {
    els['leaderboard-status'].textContent = 'Nickname saved locally.';
  }
}

els['player-name'].value = progress._playerName ?? '';
els['player-form'].addEventListener('submit', savePlayerName);

for (const puzzle of contracts) {
  const option = document.createElement('option');
  option.value = puzzle.id;
  option.textContent = puzzle.title;
  els['challenge-puzzle'].append(option);
}
openRoute(route());
setInterval(renderTimer, 1000)?.unref?.();

if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator &&
    typeof location !== 'undefined' && /^https?:$/.test(location.protocol)) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
