// Copyright (C) 2026 Florian Loitsch.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import worker from '../worker/index.js';

function createTestD1() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(fs.readFileSync(new URL('../migrations/0001_scores.sql', import.meta.url), 'utf8'));
  sqlite.exec(fs.readFileSync(new URL('../migrations/0002_daily_puzzles.sql', import.meta.url), 'utf8'));
  return {
    prepare(sql) {
      const stmt = sqlite.prepare(sql);
      let args = [];
      return {
        bind(...values) { args = values; return this; },
        async all() { return { results: stmt.all(...args) }; },
        async first() { return stmt.get(...args) ?? null; },
        async run() { return { meta: { changes: stmt.run(...args).changes } }; },
      };
    },
  };
}

class ClassList {
  constructor(owner) {
    this.owner = owner;
    this.set = new Set();
  }
  syncFromString(value) {
    this.set = new Set(String(value || '').split(/\s+/).filter(Boolean));
  }
  toString() {
    return [...this.set].join(' ');
  }
  add(...names) {
    for (const name of names) if (name) this.set.add(name);
  }
  remove(...names) {
    for (const name of names) this.set.delete(name);
  }
  toggle(name, force) {
    const shouldHave = force === undefined ? !this.set.has(name) : Boolean(force);
    if (shouldHave) this.set.add(name);
    else this.set.delete(name);
    return shouldHave;
  }
  contains(name) {
    return this.set.has(name);
  }
}

class StyleMap {
  constructor() {
    this.props = new Map();
  }
  setProperty(name, value) {
    this.props.set(name, String(value));
  }
  getPropertyValue(name) {
    return this.props.get(name) ?? '';
  }
}

class MiniEvent {
  constructor(type, init = {}) {
    this.type = type;
    this.bubbles = Boolean(init.bubbles ?? true);
    Object.assign(this, init);
    this.defaultPrevented = false;
  }
  preventDefault() {
    this.defaultPrevented = true;
  }
}

class MiniElement {
  constructor(tagName, ownerDocument) {
    this.tagName = tagName.toUpperCase();
    this.ownerDocument = ownerDocument;
    this.children = [];
    this.parentElement = null;
    this.attributes = new Map();
    this.dataset = {};
    this.classList = new ClassList(this);
    this.style = new StyleMap();
    this.listeners = new Map();
    this.hidden = false;
    this.disabled = false;
    this.tabIndex = 0;
    this.value = '';
    this._text = '';
    this._rect = { left: 20, top: 20, right: 60, bottom: 60, width: 40, height: 40 };
  }
  get id() {
    return this.attributes.get('id') ?? '';
  }
  set id(value) {
    this.setAttribute('id', value);
  }
  get className() {
    return this.classList.toString();
  }
  set className(value) {
    this.classList.syncFromString(value);
  }
  get textContent() {
    if (this.children.length === 0) return this._text;
    return this._text + this.children.map(child => child.textContent).join('');
  }
  set textContent(value) {
    this.children = [];
    this._text = String(value ?? '');
  }
  get isConnected() {
    let cur = this;
    while (cur) {
      if (cur === this.ownerDocument.body) return true;
      cur = cur.parentElement;
    }
    return false;
  }
  setAttribute(name, value) {
    const str = String(value);
    this.attributes.set(name, str);
    if (name === 'class') this.classList.syncFromString(str);
    else if (name === 'hidden') this.hidden = true;
    else if (name.startsWith('data-')) {
      const key = name.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
      this.dataset[key] = str;
    }
  }
  getAttribute(name) {
    if (name === 'class') return this.className;
    return this.attributes.get(name) ?? null;
  }
  removeAttribute(name) {
    this.attributes.delete(name);
    if (name === 'hidden') this.hidden = false;
  }
  append(...nodes) {
    for (const node of nodes) {
      const child = typeof node === 'string' ? this.ownerDocument.createTextNode(node) : node;
      if (child.parentElement) {
        const idx = child.parentElement.children.indexOf(child);
        if (idx >= 0) child.parentElement.children.splice(idx, 1);
      }
      child.parentElement = this;
      this.children.push(child);
    }
  }
  replaceChildren(...nodes) {
    for (const child of this.children) child.parentElement = null;
    this.children = [];
    this._text = '';
    this.append(...nodes);
  }
  contains(other) {
    let cur = other;
    while (cur) {
      if (cur === this) return true;
      cur = cur.parentElement;
    }
    return false;
  }
  matches(selector) {
    if (selector.includes(',')) return selector.split(',').some(part => this.matches(part.trim()));
    if (selector.startsWith('.')) {
      return selector.slice(1).split('.').every(cls => this.classList.contains(cls));
    }
    if (selector === '[id]') return Boolean(this.id);
    if (selector === '[data-tip]') return Boolean(this.dataset.tip);
    const dataTool = /^\[data-tool="([^"]+)"\]$/.exec(selector);
    if (dataTool) return this.dataset.tool === dataTool[1];
    const dataCase = /^\[data-case="([^"]+)"\]$/.exec(selector);
    if (dataCase) return this.dataset.case === dataCase[1];
    return this.tagName === selector.toUpperCase();
  }
  closest(selector) {
    let cur = this;
    while (cur && cur instanceof MiniElement) {
      if (cur.matches(selector)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }
  querySelectorAll(selector) {
    const out = [];
    const visit = node => {
      for (const child of node.children) {
        if (child instanceof MiniElement) {
          if (child.matches(selector)) out.push(child);
          visit(child);
        }
      }
    };
    visit(this);
    return out;
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null;
  }
  addEventListener(type, fn) {
    const list = this.listeners.get(type) ?? [];
    list.push(fn);
    this.listeners.set(type, list);
  }
  dispatchEvent(event) {
    event.target ??= this;
    let cur = this;
    while (cur) {
      for (const fn of cur.listeners.get(event.type) ?? []) fn(event);
      if (!event.bubbles) break;
      cur = cur.parentElement ?? (cur === this.ownerDocument.body ? this.ownerDocument : null);
    }
    return !event.defaultPrevented;
  }
  click() {
    if (this.disabled) return;
    this.dispatchEvent(new MiniEvent('click', { button: 0, detail: 0 }));
  }
  focus() {
    this.ownerDocument.activeElement = this;
  }
  select() {}
  getBoundingClientRect() {
    return this._rect;
  }
}

function installDom() {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const storage = new Map();
  let hitElement = null;

  const doc = {
    activeElement: null,
    listeners: new Map(),
    body: null,
    createElement(tag) {
      return new MiniElement(tag, doc);
    },
    createTextNode(text) {
      const span = new MiniElement('#text', doc);
      span._text = String(text);
      return span;
    },
    querySelectorAll(selector) {
      return doc.body.querySelectorAll(selector);
    },
    querySelector(selector) {
      return doc.body.querySelector(selector);
    },
    getElementById(id) {
      return doc.querySelectorAll('[id]').find(el => el.id === id) ?? null;
    },
    elementFromPoint() {
      return hitElement;
    },
    addEventListener(type, fn) {
      const list = doc.listeners.get(type) ?? [];
      list.push(fn);
      doc.listeners.set(type, list);
    },
    dispatchEvent(event) {
      event.target ??= doc;
      for (const fn of doc.listeners.get(event.type) ?? []) fn(event);
      return !event.defaultPrevented;
    },
  };
  doc.body = new MiniElement('body', doc);

  // Parse all elements carrying id / class / data-tip / hidden from index.html so IDs match 1:1.
  const tagRegex = /<([a-z0-9]+)\b([^>]*)>/gi;
  for (const match of html.matchAll(tagRegex)) {
    const [, tag, attrs] = match;
    const idMatch = /\bid="([^"]+)"/.exec(attrs);
    const tipMatch = /\bdata-tip="([^"]+)"/.exec(attrs);
    if (!idMatch && !tipMatch) continue;
    const el = doc.createElement(tag);
    if (idMatch) el.id = idMatch[1];
    const classMatch = /\bclass="([^"]+)"/.exec(attrs);
    if (classMatch) el.className = classMatch[1];
    if (tipMatch) el.setAttribute('data-tip', tipMatch[1]);
    if (/\bhidden\b/.test(attrs)) el.hidden = true;
    doc.body.append(el);
  }

  const winListeners = new Map();
  const win = {
    innerWidth: 1200,
    innerHeight: 900,
    location: { href: 'https://relay-works.floitsch.workers.dev/' },
    history: {
      pushState(_state, _title, href) {
        win.location.href = new URL(href, win.location.href).href;
      },
    },
    addEventListener(type, fn) {
      const list = winListeners.get(type) ?? [];
      list.push(fn);
      winListeners.set(type, list);
    },
    dispatchEvent(event) {
      for (const fn of winListeners.get(event.type) ?? []) fn(event);
    },
  };

  globalThis.document = doc;
  globalThis.window = win;
  globalThis.location = win.location;
  globalThis.localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, val) => storage.set(key, String(val)),
  };
  let lastCopied = '';
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      clipboard: {
        writeText: async text => { lastCopied = text; },
      },
    },
  });

  const db = createTestD1();
  globalThis.fetch = (url, init) => worker.fetch(
    new Request(new URL(url, win.location.href).href, init),
    { DB: db },
  );

  return {
    doc,
    win,
    setPointElement(el) { hitElement = el; },
    getLastCopied() { return lastCopied; },
  };
}

test('UI supports tutorial guide, hovers, inlet hatch, drag-and-drop, belt pathing, and undo/redo', async () => {
  const { doc, win, setPointElement, getLastCopied } = installDom();
  const appSource = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');

  // Audit every static els.xxx / els['xxx'] lookup in app.js against index.html IDs.
  for (const match of appSource.matchAll(/\bels(?:\.([a-zA-Z0-9_]+)|\[['"]([a-zA-Z0-9_-]+)['"]\])/g)) {
    const id = match[1] ?? match[2];
    assert.ok(doc.getElementById(id), `Missing #${id} in index.html`);
  }

  await import('../app.js');

  const board = doc.getElementById('board');
  const cells = () => board.querySelectorAll('.cell');

  // 1. Level 1 (Robotoast!) auto-opens tutorial guide, renders 3-walled inlet hatch & robot icon.
  assert.equal(doc.getElementById('mission-title').textContent, 'Robotoast!');
  assert.equal(doc.getElementById('guide-panel').hidden, false, 'Guide auto-opens on Level 1');
  assert.match(doc.getElementById('guide-content').textContent, /spawns a robot/i);

  const inletCell = cells()[2]; // (x=2, y=0) on 5x5 Robotoast
  assert.ok(inletCell.classList.contains('inlet'));
  assert.ok(inletCell.querySelector('.inlet-hatch'), 'Inlet uses .inlet-hatch instead of belt arrow');
  assert.ok(!inletCell.textContent.includes('➜'), 'Inlet no longer displays belt arrow glyph');
  assert.equal(inletCell.dataset.tip, undefined, 'Board cells do not spawn floating popups');

  // Hovering Inlet updates the fixed inspector bar without spawning a floating popup.
  inletCell.dispatchEvent(new MiniEvent('pointerover', { pointerType: 'mouse' }));
  assert.match(doc.getElementById('selected-cell').textContent, /Inlet \(one-way hatch/);
  assert.equal(doc.getElementById('hover-tip').hidden, true, 'No floating tooltip over board');

  // Hovering an empty cell shows translucent placement ghost + live cursor badge, and R/WASD orient both!
  const emptyCell = cells()[7]; // (2, 1)
  emptyCell.dispatchEvent(new MiniEvent('pointerover', { pointerType: 'mouse', clientX: 80, clientY: 80 }));
  assert.ok(emptyCell.querySelector('.part.ghost-preview'), 'Hovering empty cell shows placement ghost');
  assert.equal(doc.getElementById('cursor-badge').hidden, false, 'Cursor badge visible over board');
  assert.match(doc.getElementById('cursor-badge').textContent, /\+ Belt ↓/);
  doc.dispatchEvent(new MiniEvent('keydown', { key: 'd' })); // D = East (0deg)
  assert.equal(emptyCell.querySelector('.part.ghost-preview').style.getPropertyValue('--rotation'), '0deg');
  assert.match(doc.getElementById('cursor-badge').textContent, /\+ Belt →/);
  doc.dispatchEvent(new MiniEvent('keydown', { key: 'r' })); // R = clockwise -> South (90deg)
  assert.equal(emptyCell.querySelector('.part.ghost-preview').style.getPropertyValue('--rotation'), '90deg');
  board.dispatchEvent(new MiniEvent('pointerleave', { bubbles: false }));
  assert.equal(emptyCell.querySelector('.part.ghost-preview'), null, 'Ghost cleared on pointerleave');
  assert.equal(doc.getElementById('cursor-badge').hidden, true, 'Cursor badge hidden on pointerleave');

  const robotFace = board.querySelector('.robot-face');
  assert.ok(robotFace, 'Robot marker includes visual .robot-face icon');

  // Guide toggle & close buttons work.
  doc.getElementById('close-guide').click();
  assert.equal(doc.getElementById('guide-panel').hidden, true);
  doc.getElementById('guide-toggle').click();
  assert.equal(doc.getElementById('guide-panel').hidden, false);

  // 2. Smart belt path dragging: drag East from (1,1) -> (2,1) then South -> (2,2) -> (2,3) -> (2,4 Outlet).
  const idx = (x, y, w = 5) => y * w + x;
  setPointElement(cells()[idx(1, 1)]);
  cells()[idx(1, 1)].dispatchEvent(new MiniEvent('pointerdown', { pointerId: 1, button: 0, clientX: 50, clientY: 50 }));
  for (const [x, y] of [[2, 1], [2, 2], [2, 3], [2, 4]]) {
    setPointElement(cells()[idx(x, y)]);
    win.dispatchEvent(new MiniEvent('pointermove', { pointerId: 1, clientX: 50 + x * 20, clientY: 50 + y * 20 }));
  }
  win.dispatchEvent(new MiniEvent('pointerup', { pointerId: 1, clientX: 90, clientY: 130 }));

  // (1,1) should face East (0deg), while (2,1), (2,2), (2,3) face South (90deg)!
  assert.equal(cells()[idx(1, 1)].querySelector('.part').style.getPropertyValue('--rotation'), '0deg');
  assert.equal(cells()[idx(2, 1)].querySelector('.part').style.getPropertyValue('--rotation'), '90deg');
  assert.equal(cells()[idx(2, 2)].querySelector('.part').style.getPropertyValue('--rotation'), '90deg');
  assert.equal(cells()[idx(2, 3)].querySelector('.part').style.getPropertyValue('--rotation'), '90deg');

  // Pressing R/WASD while hovering a placed belt must NOT mutate that placed belt!
  cells()[idx(2, 2)].dispatchEvent(new MiniEvent('pointerover', { pointerType: 'mouse' }));
  doc.dispatchEvent(new MiniEvent('keydown', { key: 'r' }));
  doc.dispatchEvent(new MiniEvent('keydown', { key: 'w' }));
  assert.equal(cells()[idx(2, 2)].querySelector('.part').style.getPropertyValue('--rotation'), '90deg',
    'R/WASD in placement mode never accidentally rotates a hovered placed tile');
  // Restore next-part direction to South for clarity.
  doc.dispatchEvent(new MiniEvent('keydown', { key: 's' }));

  // Clicking an existing belt 4 times cycles through ALL 4 directions (90 -> 180 -> 270 -> 0 -> 90)!
  const seenAngles = [];
  for (let i = 0; i < 4; i++) {
    cells()[idx(2, 2)].dispatchEvent(new MiniEvent('pointerdown', { pointerId: 20 + i, button: 0, clientX: 90, clientY: 90 }));
    win.dispatchEvent(new MiniEvent('pointerup', { pointerId: 20 + i, clientX: 90, clientY: 90 }));
    seenAngles.push(cells()[idx(2, 2)].querySelector('.part').style.getPropertyValue('--rotation'));
  }
  assert.deepEqual(seenAngles, ['180deg', '270deg', '0deg', '90deg'], 'Clicking a belt cycles all 4 orientations');
  // Undo those 4 test rotations so history returns cleanly to right after the belt drag stroke.
  for (let i = 0; i < 4; i++) doc.dispatchEvent(new MiniEvent('keydown', { key: 'z' }));
  board.dispatchEvent(new MiniEvent('pointerleave', { bubbles: false }));

  // Right-click drag erases multiple belts in one undoable stroke!
  setPointElement(cells()[idx(2, 2)]);
  cells()[idx(2, 2)].dispatchEvent(new MiniEvent('pointerdown', { pointerId: 8, button: 2, clientX: 90, clientY: 90 }));
  setPointElement(cells()[idx(2, 3)]);
  win.dispatchEvent(new MiniEvent('pointermove', { pointerId: 8, clientX: 90, clientY: 110 }));
  win.dispatchEvent(new MiniEvent('pointerup', { pointerId: 8, clientX: 90, clientY: 110 }));
  assert.equal(cells()[idx(2, 2)].querySelector('.part'), null, 'Right-click drag erased (2,2)');
  assert.equal(cells()[idx(2, 3)].querySelector('.part'), null, 'Right-click drag erased (2,3)');
  // Undo restores both erased belts in a single Z press!
  doc.dispatchEvent(new MiniEvent('keydown', { key: 'z' }));
  assert.ok(cells()[idx(2, 2)].querySelector('.part'));
  assert.ok(cells()[idx(2, 3)].querySelector('.part'));

  // Undo the initial belt drag stroke with 'Z' shortcut, then Redo with 'Y' shortcut!
  assert.equal(doc.getElementById('undo').disabled, false);
  doc.dispatchEvent(new MiniEvent('keydown', { key: 'z' }));
  assert.equal(cells()[idx(2, 1)].querySelector('.part'), null, 'Whole drag stroke undone in one Z press');
  assert.equal(doc.getElementById('redo').disabled, false);
  doc.dispatchEvent(new MiniEvent('keydown', { key: 'y' }));
  assert.ok(cells()[idx(2, 1)].querySelector('.part'), 'Stroke restored via Y redo');

  // Solve Level 1 (Robotoast!) and verify auto-submission to the Worker/D1 leaderboard + nickname rename!
  doc.dispatchEvent(new MiniEvent('keydown', { key: 't' }));
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.match(doc.getElementById('result').textContent, /Passed all/);
  assert.equal(doc.getElementById('leaderboard-count').textContent, '1 solver');
  assert.equal(doc.getElementById('leaderboard-list').children.length, 1);
  assert.match(doc.getElementById('leaderboard-status').textContent, /New personal best! Rank #1 of 1/);

  doc.getElementById('player-name').value = 'Ada';
  doc.getElementById('player-form').dispatchEvent(new MiniEvent('submit'));
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.match(doc.getElementById('leaderboard-list').textContent, /Ada/);

  // Solving reveals Share result button and copies a compact spoiler-free scorecard (no board layout)!
  assert.equal(doc.getElementById('share-result').hidden, false, 'Share result shown after solving');
  doc.getElementById('share-result').click();
  await new Promise(resolve => setTimeout(resolve, 10));
  const campaignShare = getLastCopied();
  assert.match(campaignShare, /Relay Works · Level 1 Robotoast!/);
  assert.match(campaignShare, /🧩 4 parts/);
  assert.match(campaignShare, /🏆 #1/);
  assert.ok(!/[🟦🟩⬜⬛]/u.test(campaignShare), 'Scorecard omits board silhouette so layout is not spoiled');
  assert.match(campaignShare, /https:\/\/relay-works\.floitsch\.workers\.dev\//);

  // 3. Navigate to Level 3 (Robolamp!) to test palette drag, board tile move, instant speed, and inlet collision message!
  const level3Link = doc.getElementById('level-nav').children[2];
  level3Link.dispatchEvent(new MiniEvent('click', { button: 0 }));
  assert.equal(doc.getElementById('mission-title').textContent, 'Robolamp!');

  // Rotate next part to face West (start direction on Robolamp is South=1, click rotate once -> West=2).
  doc.getElementById('rotate').click();

  // Drag B/R reader from Parts palette onto (3, 2) on 7x7 board!
  const readerTool = doc.getElementById('tools').querySelector('[data-tool="reader"]');
  assert.ok(readerTool);
  // Touch pointerdown on a palette tool must NOT start palette drag (so horizontal mobile dock scrolls cleanly).
  readerTool.dispatchEvent(new MiniEvent('pointerdown', { pointerId: 99, pointerType: 'touch', button: 0, clientX: 300, clientY: 100 }));
  win.dispatchEvent(new MiniEvent('pointermove', { pointerId: 99, pointerType: 'touch', clientX: 240, clientY: 100 }));
  assert.equal(doc.getElementById('drag-ghost').hidden, true, 'Touch swipe on tool dock does not hijack scroll with drag ghost');
  win.dispatchEvent(new MiniEvent('pointerup', { pointerId: 99, pointerType: 'touch', clientX: 240, clientY: 100 }));

  readerTool.dispatchEvent(new MiniEvent('pointerdown', { pointerId: 2, pointerType: 'mouse', button: 0, clientX: 300, clientY: 100 }));
  setPointElement(cells()[idx(3, 2, 7)]);
  win.dispatchEvent(new MiniEvent('pointermove', { pointerId: 2, clientX: 120, clientY: 120 }));
  assert.equal(doc.getElementById('drag-ghost').hidden, false, 'Drag ghost appears during palette drag');
  assert.ok(cells()[idx(3, 2, 7)].classList.contains('drop-target'), 'Target cell highlighted');
  win.dispatchEvent(new MiniEvent('pointerup', { pointerId: 2, clientX: 120, clientY: 120 }));
  assert.equal(doc.getElementById('drag-ghost').hidden, true);
  assert.ok(cells()[idx(3, 2, 7)].querySelector('.part.reader'), 'Reader placed via palette drag-and-drop');

  // Drag that placed reader on the board from (3, 2) up to (3, 1) (right below Inlet Iv at (3, 0))!
  cells()[idx(3, 2, 7)].dispatchEvent(new MiniEvent('pointerdown', { pointerId: 3, button: 0, clientX: 120, clientY: 120 }));
  setPointElement(cells()[idx(3, 1, 7)]);
  win.dispatchEvent(new MiniEvent('pointermove', { pointerId: 3, clientX: 120, clientY: 90 }));
  assert.ok(cells()[idx(3, 2, 7)].classList.contains('dragging-source'));
  win.dispatchEvent(new MiniEvent('pointerup', { pointerId: 3, clientX: 120, clientY: 90 }));
  assert.equal(cells()[idx(3, 2, 7)].querySelector('.part'), null, 'Old cell emptied after board drag-move');
  assert.ok(cells()[idx(3, 1, 7)].querySelector('.part.reader'), 'Reader moved to new cell (3, 1)');

  // Place rest of user's Robolamp vertical column: v at (3,2), Q< at (3,3), v at (3,4), Q< at (3,5).
  for (const r of [3, 5]) {
    readerTool.dispatchEvent(new MiniEvent('pointerdown', { pointerId: 4, button: 0, clientX: 300, clientY: 100 }));
    setPointElement(cells()[idx(3, r, 7)]);
    win.dispatchEvent(new MiniEvent('pointermove', { pointerId: 4, clientX: 120, clientY: 150 }));
    win.dispatchEvent(new MiniEvent('pointerup', { pointerId: 4, clientX: 120, clientY: 150 }));
  }
  const beltTool = doc.getElementById('tools').querySelector('[data-tool="belt"]');
  beltTool.click();
  // Press S to face South directly!
  doc.dispatchEvent(new MiniEvent('keydown', { key: 's' }));
  for (const r of [2, 4]) {
    cells()[idx(3, r, 7)].dispatchEvent(new MiniEvent('pointerdown', { pointerId: 5, button: 0, clientX: 120, clientY: 100 }));
    win.dispatchEvent(new MiniEvent('pointerup', { pointerId: 5, clientX: 120, clientY: 100 }));
  }

  // Press T to run ALL tests instantaneously (without stepping through animation)!
  doc.dispatchEvent(new MiniEvent('keydown', { key: 't' }));

  // Hidden failing case (starts with R) is immediately caught, appended with .hidden-failure badge, AND auto-loaded!
  assert.equal(doc.getElementById('failure').hidden, false, 'Hidden failing case caught instantly by T');
  assert.match(doc.getElementById('result').textContent, /Hidden test ".*R.*".*ran back into inlet at row 1, col 4/);
  const hiddenRow = doc.getElementById('cases').querySelector('.hidden-failure');
  assert.ok(hiddenRow, 'Hidden failing case appended and highlighted in #cases');
  assert.match(hiddenRow.textContent, /Hidden/);
  assert.equal(hiddenRow.getAttribute('aria-pressed'), 'true', 'Hidden failing tape auto-loaded for debugging');

  // Toggle Watch speed (1× -> 4×) and press Space to watch ONLY the selected failing tape step by step!
  assert.equal(doc.getElementById('speed').textContent, '1×');
  doc.getElementById('speed').click();
  assert.equal(doc.getElementById('speed').textContent, '4×');
  doc.dispatchEvent(new MiniEvent('keydown', { key: ' ' }));
  assert.match(doc.getElementById('watch').textContent, /Pause/);
  await new Promise(resolve => setTimeout(resolve, 140));
  assert.match(
    doc.getElementById('move-detail').textContent,
    /ran back into the inlet \(the inlet is a one-way entrance, not a belt\)/,
  );
  assert.match(doc.getElementById('watch').textContent, /Watch/, 'Watch stops cleanly when tape finishes');

  // 4. Daily challenge loads frozen puzzle from /api/daily, unlocks all 7 tools, caches in localStorage, supports Normal & Difficult tiers, and isolates state from Campaign.
  doc.getElementById('daily-tab').dispatchEvent(new MiniEvent('click', { button: 0 }));
  await new Promise(resolve => setTimeout(resolve, 40));
  assert.equal(doc.getElementById('daily-meta').hidden, false);
  assert.equal(doc.getElementById('tools').children.length, 9, 'Daily unlocks all 7 parts + Eraser + Select');
  assert.equal(doc.getElementById('daily-best').hidden, true, 'Daily best hidden before first solve');
  const normalDailyCells = cells().length;
  assert.ok(normalDailyCells >= 35 && normalDailyCells <= 99, `Normal daily board is compact (${normalDailyCells} cells)`);
  assert.equal(doc.getElementById('daily-normal').classList.contains('active'), true);

  // Sharing an unsolved Normal Daily copies an invite with Normal label and ?daily=YYYY-MM-DD link!
  doc.getElementById('share').click();
  await new Promise(resolve => setTimeout(resolve, 10));
  const dailyInvite = getLastCopied();
  assert.match(dailyInvite, /Relay Works Daily \(Normal\) · \d{4}-\d{2}-\d{2}/);
  assert.match(dailyInvite, /\?daily=\d{4}-\d{2}-\d{2}/);

  // Switch to Difficult Daily tier: loads frozen Difficult daily via /api/daily, Difficult share URL, independent board state!
  doc.getElementById('daily-difficult').dispatchEvent(new MiniEvent('click', { button: 0 }));
  await new Promise(resolve => setTimeout(resolve, 40));
  const difficultDailyCells = cells().length;
  assert.ok(difficultDailyCells >= 49 && difficultDailyCells <= 99, `Difficult daily board is compact (${difficultDailyCells} cells)`);
  assert.equal(doc.getElementById('daily-difficult').classList.contains('active'), true);
  doc.getElementById('share').click();
  await new Promise(resolve => setTimeout(resolve, 10));
  const difficultInvite = getLastCopied();
  assert.match(difficultInvite, /Relay Works Daily \(Difficult\) · \d{4}-\d{2}-\d{2}/);
  assert.match(difficultInvite, /\?daily=\d{4}-\d{2}-\d{2}&tier=difficult/);

  // Switch back to Normal Daily: opens instantaneously from localStorage daily cache (no wait needed)!
  doc.getElementById('daily-normal').dispatchEvent(new MiniEvent('click', { button: 0 }));
  assert.equal(cells().length, normalDailyCells);
  const freeDailyCell = cells().find(c => !c.classList.contains('inlet') && !c.classList.contains('outlet') && !c.classList.contains('wall'));
  const freeDailyIdx = Number(freeDailyCell.dataset.index);
  freeDailyCell.dispatchEvent(new MiniEvent('pointerover', { pointerType: 'mouse' }));
  freeDailyCell.dispatchEvent(new MiniEvent('pointerdown', { pointerId: 30, button: 0, clientX: 60, clientY: 60 }));
  win.dispatchEvent(new MiniEvent('pointerup', { pointerId: 30, clientX: 60, clientY: 60 }));
  assert.ok(cells()[freeDailyIdx].querySelector('.part'), 'Tile placed on free daily cell');
  doc.dispatchEvent(new MiniEvent('keydown', { key: 't' }));
  assert.equal(doc.getElementById('failure').hidden, false, 'Daily failure active before tab switch');

  // Switch from Daily -> Campaign: title, description, 5x5 board, top-center inlet, and Campaign samples must all match!
  doc.getElementById('campaign-tab').dispatchEvent(new MiniEvent('click', { button: 0 }));
  assert.equal(doc.getElementById('mission-title').textContent, 'Robotoast!');
  assert.match(doc.getElementById('mission-description').textContent, /inlet \(top entrance\)/);
  assert.equal(cells().length, 25, 'Campaign Level 1 board is 5x5');
  assert.ok(cells()[2].classList.contains('inlet'), 'Inlet is at top-center (2, 0)');
  assert.equal(doc.getElementById('cases').children.length, 4, 'Only the 4 Campaign samples are shown');
  assert.match(doc.getElementById('cases').children[0].textContent, /Accept/);
  assert.equal(doc.getElementById('failure').hidden, true, 'Daily failure cleared on switch');

  // Switch back to Daily: the earlier tile placed at freeDailyIdx is still preserved in Daily!
  doc.getElementById('daily-tab').dispatchEvent(new MiniEvent('click', { button: 0 }));
  assert.equal(cells().length, normalDailyCells);
  assert.ok(cells()[freeDailyIdx].querySelector('.part'), 'Daily board state preserved independently');

  // 5. Safe click-to-select (no overwrite), gap-free fast belt swipe, pipette (Q), and box-select copy + mirror stamp!
  doc.getElementById('campaign-tab').dispatchEvent(new MiniEvent('click', { button: 0 }));
  doc.getElementById('level-nav').children[6].dispatchEvent(new MiniEvent('click', { button: 0 })); // Level 7 Robobears (11x9)
  assert.equal(doc.getElementById('mission-title').textContent, 'Robobears!');

  // Fast belt swipe jumping 3 cells in a single move: (1, 2) -> (4, 2) fills (2, 2) and (3, 2) gap-free!
  setPointElement(cells()[idx(1, 2, 11)]);
  cells()[idx(1, 2, 11)].dispatchEvent(new MiniEvent('pointerdown', { pointerId: 40, button: 0, clientX: 40, clientY: 80 }));
  setPointElement(cells()[idx(4, 2, 11)]);
  win.dispatchEvent(new MiniEvent('pointermove', { pointerId: 40, clientX: 160, clientY: 80 }));
  win.dispatchEvent(new MiniEvent('pointerup', { pointerId: 40, clientX: 160, clientY: 80 }));
  for (const x of [1, 2, 3, 4]) {
    assert.ok(cells()[idx(x, 2, 11)].querySelector('.part.belt'), `Gap-free swipe filled (${x}, 2)`);
    assert.equal(cells()[idx(x, 2, 11)].querySelector('.part.belt').style.getPropertyValue('--rotation'), '0deg');
  }

  // Place a South-facing reader at (2, 3), switch back to Belt, and click that reader -> MUST SELECT (NOT overwrite)!
  doc.dispatchEvent(new MiniEvent('keydown', { key: '2' })); // B/R reader
  doc.dispatchEvent(new MiniEvent('keydown', { key: 's' })); // South
  cells()[idx(2, 3, 11)].dispatchEvent(new MiniEvent('pointerdown', { pointerId: 41, button: 0, clientX: 80, clientY: 120 }));
  win.dispatchEvent(new MiniEvent('pointerup', { pointerId: 41, clientX: 80, clientY: 120 }));
  assert.ok(cells()[idx(2, 3, 11)].querySelector('.part.reader'));

  doc.dispatchEvent(new MiniEvent('keydown', { key: '1' })); // Belt
  cells()[idx(2, 3, 11)].dispatchEvent(new MiniEvent('pointerover', { pointerType: 'mouse', clientX: 80, clientY: 120 }));
  assert.match(doc.getElementById('cursor-badge').textContent, /Select/, 'Cursor badge warns clicking a different tile selects it');
  cells()[idx(2, 3, 11)].dispatchEvent(new MiniEvent('pointerdown', { pointerId: 42, button: 0, clientX: 80, clientY: 120 }));
  win.dispatchEvent(new MiniEvent('pointerup', { pointerId: 42, clientX: 80, clientY: 120 }));
  assert.ok(cells()[idx(2, 3, 11)].querySelector('.part.reader'), 'Clicking reader with Belt selected did NOT overwrite it');
  // Because it switched to Select mode with that reader focused, pressing F immediately flips/mirrors it!
  doc.dispatchEvent(new MiniEvent('keydown', { key: 'f' }));
  assert.equal(doc.getElementById('mirror-tile').getAttribute('aria-pressed'), 'true', 'F flipped selected reader');

  // Pipette (Q) over that mirrored reader picks up reader + South + mirrored!
  cells()[idx(2, 3, 11)].dispatchEvent(new MiniEvent('pointerover', { pointerType: 'mouse', clientX: 80, clientY: 120 }));
  doc.dispatchEvent(new MiniEvent('keydown', { key: 'q' }));
  assert.equal(doc.getElementById('mirror-next').getAttribute('aria-pressed'), 'true', 'Q pipette copied mirrored state');

  // Box-select (Shift+Drag) the 2x2 area (1,2)..(2,3) containing East belts & mirrored South reader, copy, flip horizontally, and stamp!
  setPointElement(cells()[idx(1, 2, 11)]);
  cells()[idx(1, 2, 11)].dispatchEvent(new MiniEvent('pointerdown', { pointerId: 43, button: 0, shiftKey: true, clientX: 40, clientY: 80 }));
  setPointElement(cells()[idx(2, 3, 11)]);
  win.dispatchEvent(new MiniEvent('pointermove', { pointerId: 43, clientX: 80, clientY: 120 }));
  win.dispatchEvent(new MiniEvent('pointerup', { pointerId: 43, clientX: 80, clientY: 120 }));
  assert.ok(cells()[idx(1, 2, 11)].classList.contains('in-selection'));
  assert.ok(cells()[idx(2, 3, 11)].classList.contains('in-selection'));

  // Ctrl+C enters Stamp mode, F mirrors the entire 2x2 blueprint horizontally, click at (8, 3) stamps the mirror image!
  doc.dispatchEvent(new MiniEvent('keydown', { key: 'c', ctrlKey: true }));
  doc.dispatchEvent(new MiniEvent('keydown', { key: 'f' }));
  // Stamp centered at (8, 3) -> originX = 8 - floor(2/2) = 7, originY = 3 - floor(2/2) = 2 -> covers (7..8, 2..3).
  // Original (2,3) was dx=1, dy=1 (mirrored South reader) -> flipped dx=0, dy=1 => (7, 3) unmirrored South reader!
  // Original (1,2) & (2,2) were East belts -> flipped West belts (180deg) at (7, 2) & (8, 2)!
  cells()[idx(8, 3, 11)].dispatchEvent(new MiniEvent('pointerdown', { pointerId: 44, button: 0, clientX: 320, clientY: 120 }));
  win.dispatchEvent(new MiniEvent('pointerup', { pointerId: 44, clientX: 320, clientY: 120 }));
  assert.ok(cells()[idx(7, 3, 11)].querySelector('.part.reader'), 'Mirrored reader stamped at (7, 3)');
  assert.equal(cells()[idx(7, 2, 11)].querySelector('.part.belt').style.getPropertyValue('--rotation'), '180deg',
    'East belts horizontally mirrored to West belts (180deg)');
  // Esc exits Stamp mode cleanly.
  doc.dispatchEvent(new MiniEvent('keydown', { key: 'Escape' }));

  // 5b. Re-clicking an already-selected Reader in Select mode rotates it without switching tools!
  // Select the reader at (7, 3) (we are in Select mode after Esc -> 1st click selects, 2nd click rotates!)
  cells()[idx(7, 3, 11)].dispatchEvent(new MiniEvent('pointerdown', { pointerId: 45, button: 0, clientX: 280, clientY: 120 }));
  win.dispatchEvent(new MiniEvent('pointerup', { pointerId: 45, clientX: 280, clientY: 120 }));
  assert.equal(cells()[idx(7, 3, 11)].querySelector('.part.reader').style.getPropertyValue('--rotation'), '90deg');
  // Hovering the already-selected reader shows Rotate cue, and clicking again rotates it to 180deg!
  cells()[idx(7, 3, 11)].dispatchEvent(new MiniEvent('pointerover', { pointerType: 'mouse', clientX: 280, clientY: 120 }));
  assert.match(doc.getElementById('cursor-badge').textContent, /Rotate/);
  cells()[idx(7, 3, 11)].dispatchEvent(new MiniEvent('pointerdown', { pointerId: 46, button: 0, clientX: 280, clientY: 120 }));
  win.dispatchEvent(new MiniEvent('pointerup', { pointerId: 46, clientX: 280, clientY: 120 }));
  assert.equal(cells()[idx(7, 3, 11)].querySelector('.part.reader').style.getPropertyValue('--rotation'), '180deg',
    'Re-clicking an already-selected reader rotates it in place');

  // 5c. Ctrl+Click overwrites an underlying tile cleanly (while holding Ctrl updates cursor badge, and Shift stays box-select)!
  doc.dispatchEvent(new MiniEvent('keydown', { key: '1' })); // Belt
  doc.dispatchEvent(new MiniEvent('keydown', { key: 'Control' }));
  assert.match(doc.getElementById('cursor-badge').textContent, /Overwrite/);
  cells()[idx(7, 3, 11)].dispatchEvent(new MiniEvent('pointerdown', { pointerId: 47, button: 0, ctrlKey: true, clientX: 280, clientY: 120 }));
  win.dispatchEvent(new MiniEvent('pointerup', { pointerId: 47, clientX: 280, clientY: 120 }));
  doc.dispatchEvent(new MiniEvent('keyup', { key: 'Control' }));
  assert.ok(cells()[idx(7, 3, 11)].querySelector('.part.belt'), 'Ctrl+Click overwrote reader with belt');

  // 5d. Click-and-aim for Writers & Readers: drag left aims West without creating duplicates, and dragging an existing Writer turns it in place!
  doc.getElementById('level-nav').children[7].dispatchEvent(new MiniEvent('click', { button: 0 })); // Level 8 RC Cars (7x7, has writers)
  assert.equal(doc.getElementById('mission-title').textContent, 'RC Cars!');
  doc.dispatchEvent(new MiniEvent('keydown', { key: '3' })); // Blue writer
  cells()[idx(3, 3, 7)].dispatchEvent(new MiniEvent('pointerdown', { pointerId: 48, button: 0, clientX: 120, clientY: 120 }));
  win.dispatchEvent(new MiniEvent('pointermove', { pointerId: 48, clientX: 90, clientY: 120 })); // drag 30px West
  win.dispatchEvent(new MiniEvent('pointerup', { pointerId: 48, clientX: 90, clientY: 120 }));
  assert.equal(cells()[idx(3, 3, 7)].querySelector('.part.writeB').style.getPropertyValue('--rotation'), '180deg',
    'Click-and-drag aimed Blue writer West');
  assert.equal(cells()[idx(2, 3, 7)].querySelector('.part'), null, 'Aiming writer did NOT create duplicate writers');
  // Click-drag on that EXISTING Blue writer aims it North (270deg) without moving it!
  cells()[idx(3, 3, 7)].dispatchEvent(new MiniEvent('pointerdown', { pointerId: 481, button: 0, clientX: 120, clientY: 120 }));
  win.dispatchEvent(new MiniEvent('pointermove', { pointerId: 481, clientX: 120, clientY: 95 })); // drag 25px North
  win.dispatchEvent(new MiniEvent('pointerup', { pointerId: 481, clientX: 120, clientY: 95 }));
  assert.equal(cells()[idx(3, 3, 7)].querySelector('.part.writeB').style.getPropertyValue('--rotation'), '270deg',
    'Click-and-drag aimed existing Blue writer North');
  // Plain click on that existing Blue writer still rotates 90deg clockwise (270 -> 0 -> back to 180 for later tests)!
  cells()[idx(3, 3, 7)].dispatchEvent(new MiniEvent('pointerdown', { pointerId: 482, button: 0, clientX: 120, clientY: 120 }));
  win.dispatchEvent(new MiniEvent('pointerup', { pointerId: 482, clientX: 120, clientY: 120 }));
  assert.equal(cells()[idx(3, 3, 7)].querySelector('.part.writeB').style.getPropertyValue('--rotation'), '0deg',
    'Plain tap on existing Blue writer rotates clockwise');
  // Visual connection bridges & head-on belt clash indicators!
  doc.dispatchEvent(new MiniEvent('keydown', { key: '1' })); // Belt
  doc.dispatchEvent(new MiniEvent('keydown', { key: 'd' })); // East
  cells()[idx(1, 5, 7)].dispatchEvent(new MiniEvent('pointerdown', { pointerId: 483, button: 0, clientX: 40, clientY: 200 }));
  win.dispatchEvent(new MiniEvent('pointerup', { pointerId: 483, clientX: 40, clientY: 200 }));
  cells()[idx(2, 5, 7)].dispatchEvent(new MiniEvent('pointerdown', { pointerId: 484, button: 0, clientX: 80, clientY: 200 }));
  win.dispatchEvent(new MiniEvent('pointerup', { pointerId: 484, clientX: 80, clientY: 200 }));
  assert.ok(cells()[idx(1, 5, 7)].querySelector('.edge-stub.out.dir-0'), 'Connected East belt draws outgoing bridge');
  assert.ok(cells()[idx(2, 5, 7)].querySelector('.edge-stub.in.dir-2'), 'Receiving belt draws matching incoming bridge');
  assert.equal(cells()[idx(1, 5, 7)].classList.contains('has-clash'), false);
  // Turn (2, 5) West (head-on into East-facing (1, 5)) -> both show red clash indicator!
  for (let r = 0; r < 2; r++) {
    cells()[idx(2, 5, 7)].dispatchEvent(new MiniEvent('pointerdown', { pointerId: 485 + r, button: 0, clientX: 80, clientY: 200 }));
    win.dispatchEvent(new MiniEvent('pointerup', { pointerId: 485 + r, clientX: 80, clientY: 200 }));
  }
  assert.equal(cells()[idx(1, 5, 7)].classList.contains('has-clash'), true, 'Head-on belts flagged with has-clash');
  assert.ok(cells()[idx(1, 5, 7)].querySelector('.edge-stub.clash.dir-0'), 'Head-on belt draws red clash indicator');
  // Clean up test belts at (1, 5) and (2, 5) via undo.
  for (let u = 0; u < 4; u++) doc.dispatchEvent(new MiniEvent('keydown', { key: 'z' }));

  // 5e. Dragging a boxed selection over existing tiles cleanly moves/overwrites without losing tiles!
  doc.dispatchEvent(new MiniEvent('keydown', { key: '1' })); // Belt
  cells()[idx(4, 3, 7)].dispatchEvent(new MiniEvent('pointerdown', { pointerId: 49, button: 0, clientX: 160, clientY: 120 }));
  win.dispatchEvent(new MiniEvent('pointerup', { pointerId: 49, clientX: 160, clientY: 120 }));
  // Existing tile at (5, 3) that will be overlapped when moving (3,3)..(4,3) -> (4,3)..(5,3)
  cells()[idx(5, 3, 7)].dispatchEvent(new MiniEvent('pointerdown', { pointerId: 50, button: 0, clientX: 200, clientY: 120 }));
  win.dispatchEvent(new MiniEvent('pointerup', { pointerId: 50, clientX: 200, clientY: 120 }));
  // Box-select (3,3)..(4,3)
  setPointElement(cells()[idx(3, 3, 7)]);
  cells()[idx(3, 3, 7)].dispatchEvent(new MiniEvent('pointerdown', { pointerId: 51, button: 0, shiftKey: true, clientX: 120, clientY: 120 }));
  setPointElement(cells()[idx(4, 3, 7)]);
  win.dispatchEvent(new MiniEvent('pointermove', { pointerId: 51, clientX: 160, clientY: 120 }));
  win.dispatchEvent(new MiniEvent('pointerup', { pointerId: 51, clientX: 160, clientY: 120 }));
  // Drag the boxed selection 1 cell right so (3,3) moves to (4,3) and (4,3) moves onto existing (5,3)
  cells()[idx(3, 3, 7)].dispatchEvent(new MiniEvent('pointerdown', { pointerId: 52, button: 0, clientX: 120, clientY: 120 }));
  setPointElement(cells()[idx(4, 3, 7)]);
  win.dispatchEvent(new MiniEvent('pointermove', { pointerId: 52, clientX: 160, clientY: 120 }));
  assert.ok(cells()[idx(5, 3, 7)].classList.contains('action-replace'), 'Non-source overlapped tile highlighted cleanly');
  win.dispatchEvent(new MiniEvent('pointerup', { pointerId: 52, clientX: 160, clientY: 120 }));
  assert.equal(cells()[idx(3, 3, 7)].querySelector('.part'), null, 'Source (3,3) vacated');
  assert.ok(cells()[idx(4, 3, 7)].querySelector('.part.writeB'), 'Blue writer moved cleanly to (4,3)');
  assert.ok(cells()[idx(5, 3, 7)].querySelector('.part.belt'), 'Belt moved cleanly over existing tile at (5,3)');

  // 6. Mobile gestures: touch-intent bar, tap-and-hold tile morph (preserves direction), pinch-zoom + reset, and 2-finger tap undo!
  assert.match(doc.getElementById('touch-intent').textContent, /Select/);
  // Place an East-facing belt at (2, 2) on RC Cars (7x7), then tap-and-hold to morph it into a B/R Reader keeping 0deg!
  doc.dispatchEvent(new MiniEvent('keydown', { key: '1' })); // Belt
  assert.match(doc.getElementById('touch-intent').textContent, /Belt/);
  doc.dispatchEvent(new MiniEvent('keydown', { key: 'd' })); // East (0deg)
  cells()[idx(2, 2, 7)].dispatchEvent(new MiniEvent('pointerdown', { pointerId: 70, pointerType: 'touch', button: 0, clientX: 120, clientY: 160 }));
  win.dispatchEvent(new MiniEvent('pointerup', { pointerId: 70, pointerType: 'touch', clientX: 120, clientY: 160 }));
  assert.equal(cells()[idx(2, 2, 7)].querySelector('.part.belt').style.getPropertyValue('--rotation'), '0deg');

  // Tap-and-hold (340ms+) opens #morph-menu; picking reader converts belt -> reader while preserving 0deg direction!
  const heldCell = cells()[idx(2, 2, 7)];
  const touchStart = new MiniEvent('touchstart');
  heldCell.dispatchEvent(new MiniEvent('pointerdown', { pointerId: 71, pointerType: 'touch', button: 0, clientX: 120, clientY: 160 }));
  heldCell.dispatchEvent(touchStart);
  assert.equal(touchStart.defaultPrevented, true, 'Board touch cancels native long-press selection');
  await new Promise(resolve => setTimeout(resolve, 380));
  assert.equal(doc.getElementById('morph-menu').hidden, false, 'Tap-and-hold opens tile morph menu');
  win.dispatchEvent(new MiniEvent('pointerup', { pointerId: 71, pointerType: 'touch', clientX: 120, clientY: 160 }));
  for (const init of [{ pointerType: 'touch' }, { sourceCapabilities: { firesTouchEvents: true } }]) {
    const touchMenu = new MiniEvent('contextmenu', init);
    heldCell.dispatchEvent(touchMenu);
    assert.equal(touchMenu.defaultPrevented, true, 'Touch context menu cancels the browser menu');
    assert.ok(heldCell.querySelector('.part.belt'), 'Touch context menu leaves the held tile in place');
  }
  const morphReader = doc.getElementById('morph-menu').children.find(el => el.dataset.morphKind === 'reader');
  assert.ok(morphReader, 'Morph menu includes B/R Reader option');
  morphReader.click();
  assert.equal(doc.getElementById('morph-menu').hidden, true, 'Morph menu closes after selection');
  assert.ok(cells()[idx(2, 2, 7)].querySelector('.part.reader'), 'Belt morphed into Reader in place');
  assert.equal(cells()[idx(2, 2, 7)].querySelector('.part.reader').style.getPropertyValue('--rotation'), '0deg',
    'Morph preserved the belt arrow direction');

  // Two-finger tap on the board undoes the morph (restoring the belt)!
  cells()[idx(1, 1, 7)].dispatchEvent(new MiniEvent('pointerdown', { pointerId: 80, pointerType: 'touch', button: 0, clientX: 80, clientY: 80 }));
  cells()[idx(2, 1, 7)].dispatchEvent(new MiniEvent('pointerdown', { pointerId: 81, pointerType: 'touch', button: 0, clientX: 140, clientY: 80 }));
  win.dispatchEvent(new MiniEvent('pointerup', { pointerId: 80, pointerType: 'touch', clientX: 80, clientY: 80 }));
  win.dispatchEvent(new MiniEvent('pointerup', { pointerId: 81, pointerType: 'touch', clientX: 140, clientY: 80 }));
  assert.ok(cells()[idx(2, 2, 7)].querySelector('.part.belt'), 'Two-finger tap triggered Undo cleanly');
  assert.equal(cells()[idx(1, 1, 7)].querySelector('.part'), null, 'Accidental finger-1 tap rolled back when finger-2 landed');

  // Pinch-to-zoom scales the board and reveals #reset-zoom; clicking #reset-zoom returns to 1x!
  cells()[idx(1, 1, 7)].dispatchEvent(new MiniEvent('pointerdown', { pointerId: 82, pointerType: 'touch', button: 0, clientX: 100, clientY: 100 }));
  cells()[idx(2, 1, 7)].dispatchEvent(new MiniEvent('pointerdown', { pointerId: 83, pointerType: 'touch', button: 0, clientX: 160, clientY: 100 }));
  win.dispatchEvent(new MiniEvent('pointermove', { pointerId: 83, pointerType: 'touch', clientX: 220, clientY: 100 }));
  assert.equal(doc.getElementById('reset-zoom').hidden, false, 'Pinch-zoom reveals Reset zoom button');
  assert.match(board.style.transform, /scale\(/);
  win.dispatchEvent(new MiniEvent('pointerup', { pointerId: 82, pointerType: 'touch', clientX: 100, clientY: 100 }));
  win.dispatchEvent(new MiniEvent('pointerup', { pointerId: 83, pointerType: 'touch', clientX: 220, clientY: 100 }));
  doc.getElementById('reset-zoom').click();
  assert.equal(doc.getElementById('reset-zoom').hidden, true, 'Reset zoom restores 1x');
  assert.equal(board.style.transform, '');

  // Mobile dock Step, Watch/Pause, and Run buttons work directly from the sticky dock!
  doc.getElementById('mobile-step').click();
  assert.match(doc.getElementById('steps').textContent, /1 move/);
  doc.getElementById('mobile-watch').click();
  assert.equal(doc.getElementById('mobile-watch').textContent, 'Ⅱ');
  doc.getElementById('mobile-watch').click();
  assert.equal(doc.getElementById('mobile-watch').textContent, '▶');
  doc.getElementById('mobile-run').click();
  assert.match(doc.getElementById('result').textContent, /passed|failed/);

  // 7. Non-board controls still get calm floating hover tooltips, while board cells use fixed inspector.
  const firstCell = cells()[0];
  firstCell.dispatchEvent(new MiniEvent('pointerover', { pointerType: 'mouse' }));
  assert.equal(doc.getElementById('hover-tip').hidden, true, 'Board hover never opens floating tooltip');

  doc.dispatchEvent(new MiniEvent('pointerover', { target: doc.getElementById('undo'), pointerType: 'mouse' }));
  await new Promise(resolve => setTimeout(resolve, 460));
  assert.equal(doc.getElementById('hover-tip').hidden, false, 'Non-board toolbar pill shows floating tooltip');
  assert.match(doc.getElementById('hover-tip').textContent, /Undo last board change/);
});
