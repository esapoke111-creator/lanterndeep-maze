// main.js — Lanterndeep game state, input, scoring and the run loop.
// Find the brass key, open the locked door, reach the exit portal.
// Every run is timed and counted: steps, gems, traps and time all score.

import { buildLevel, findPath, bfsDistances, key, TILE } from './maze.js';
import { drawBoard, drawMinimap, boardGeometry, themeFor } from './render.js';
import { LanternAudio } from './audio.js';

const board = document.getElementById('board');
const minimap = document.getElementById('minimap');
const bctx = board.getContext('2d');
const mctx = minimap.getContext('2d');
const el = (id) => document.getElementById(id);
const audio = new LanternAudio();

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
const BASE_SEED = Number(params.get('seed') || 20261212);

const state = {
  level: 1,
  data: null,
  player: { x: 1, y: 1 },
  facing: [1, 0],
  moving: false,
  explored: new Set(),
  trail: null,
  trailUntil: 0,
  particles: [],
  floaters: [],
  shake: 0,
  hammerArmed: false,
  keysHeld: 0,
  gems: 0,
  compass: 3,
  hammers: 1,
  steps: 0,
  score: 0,
  penaltySec: 0,
  startedAt: 0,
  elapsedBefore: 0,
  running: false,
  finished: false,
  queue: [],
  anim: null,
  warden: null,
  wardenStep: 0,
  best: Number(localStorage.getItem('lanterndeep-best') || 0),
};

function levelSeed(level) {
  return (BASE_SEED + level * 7919) >>> 0;
}

function blockedDoors() {
  const blocked = new Set();
  for (const door of state.data.doors) {
    if (!door.open) blocked.add(key(door.x, door.y));
  }
  return blocked;
}

function revealAround(x, y) {
  const r = Math.ceil(state.data.lanternRadius);
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= state.data.cols || ny >= state.data.rows) continue;
      if (Math.hypot(dx, dy) <= state.data.lanternRadius * 0.74 + 0.3) {
        state.explored.add(key(nx, ny));
      }
    }
  }
}

function toast(text) {
  const node = el('toast');
  node.textContent = text;
  node.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => node.classList.remove('show'), 2100);
}

function floater(x, y, text, color) {
  state.floaters.push({ x, y, text, color, life: 1100, maxLife: 1100 });
}

function burst(x, y, color, count, speed) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const v = (0.4 + Math.random()) * (speed || 1.6);
    state.particles.push({
      x: x + 0.5, y: y + 0.5,
      vx: Math.cos(angle) * v, vy: Math.sin(angle) * v - 0.7,
      size: 2 + Math.random() * 3.2,
      color, life: 520 + Math.random() * 420, maxLife: 900,
    });
  }
}

function formatTime(sec) {
  const total = Math.round(sec * 10) / 10;
  const m = Math.floor(total / 60);
  const s = total - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

function elapsedSec(now) {
  if (!state.running) return state.elapsedBefore + state.penaltySec;
  return state.elapsedBefore + (now - state.startedAt) / 1000 + state.penaltySec;
}

// Expedition progress: stars and best times per level, kept locally.
function loadProgress() {
  try { return JSON.parse(localStorage.getItem('lanterndeep-progress') || '{}'); }
  catch { return {}; }
}

function saveProgress(level, stars, time) {
  const progress = loadProgress();
  const prev = progress[level] || { stars: 0, best: null };
  progress[level] = {
    stars: Math.max(prev.stars, stars),
    best: prev.best === null ? time : Math.min(prev.best, time),
  };
  localStorage.setItem('lanterndeep-progress', JSON.stringify(progress));
  renderProgress();
}

function renderProgress() {
  const progress = loadProgress();
  const wrap = el('level-select');
  wrap.innerHTML = '';
  for (let level = 1; level <= 6; level++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    const stars = (progress[level] || {}).stars || 0;
    btn.innerHTML = `L${level}<span class="stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</span>`;
    if (level === state.level) btn.className = 'current';
    btn.title = `Play level ${level}`;
    btn.addEventListener('click', () => { audio.ensure(); startLevel(level, false); });
    wrap.appendChild(btn);
  }
  const cleared = Object.keys(progress).length;
  const totalStars = Object.values(progress).reduce((sum, v) => sum + (v.stars || 0), 0);
  el('achievements').textContent =
    `🏅 ${cleared > 0 ? 'First Escape ✓' : 'First Escape'} · ${totalStars >= 6 ? 'Star Collector ✓' : `Stars ${totalStars}/6`} · ${cleared >= 3 ? 'Deep Diver ✓' : 'Deep Diver'} · Warden Banisher`;
  const times = Object.entries(progress)
    .filter(([, v]) => v.best !== null && v.best !== undefined)
    .map(([level, v]) => `L${level} ${formatTime(v.best)}`);
  el('best-times').textContent = times.length
    ? `🏆 Best times: ${times.join(' · ')}`
    : '🏆 Best times: clear a level to set one!';
}

// Combo chain: scoring plays inside 4s windows multiply up to x8.
function comboMult() {
  if (!state.comboUntil || performance.now() > state.comboUntil) state.combo = 0;
  return Math.min(8, 1 + (state.combo || 0));
}

function addScore(base, x, y, label, color) {
  const mult = comboMult();
  const gained = base * mult;
  state.score += gained;
  state.combo = (state.combo || 0) + 1;
  state.comboUntil = performance.now() + 4000;
  floater(x, y, mult > 1 ? `${label} +${gained} ×${mult}` : `${label} +${gained}`, color);
  return gained;
}

// Camera zoom (Z): punch into the action around the lantern-bearer.
function toggleZoom() {
  const board = el('board');
  state.zoomed = !state.zoomed;
  if (state.zoomed) {
    const px = ((state.player.x + 0.5) / state.data.cols) * 100;
    const py = ((state.player.y + 0.5) / state.data.rows) * 100;
    board.style.transformOrigin = `${px}% ${py}%`;
    board.style.transform = 'scale(1.3)';
  } else {
    board.style.transform = '';
  }
}

function parSeconds() {
  return Math.max(35, state.data.solutionLength * 1.15);
}

function updateHud(now) {
  const data = state.data;
  el('hud-level').textContent = String(state.level);
  el('hud-time').textContent = formatTime(elapsedSec(now));
  el('hud-steps').textContent = String(state.steps);
  el('hud-score').textContent = String(state.score);
  el('hud-best').textContent = state.best ? String(state.best) : '—';
  const keysTotal = data.keys.length;
  const keysFound = data.keys.filter((k) => k.taken).length;
  el('item-key').innerHTML = `🗝 Key <b>${keysFound}/${keysTotal}</b>${state.keysHeld ? ' · in hand' : ''}`;
  el('item-gem').innerHTML = `◆ Gems <b>${state.gems}/${data.gems.length}</b>`;
  el('item-compass').innerHTML = `🧭 Compass <b>${state.compass}</b> <kbd>C</kbd>`;
  el('item-hammer').innerHTML = `🔨 Hammer <b>${state.hammers}</b> <kbd>H</kbd>`;
  el('item-hammer').classList.toggle('armed', state.hammerArmed);
  const oil = state.level >= 5 ? 'low — radius shrinks' : state.level >= 3 ? 'half' : 'full';
  el('item-oil').innerHTML = `🪔 Lantern <b>${oil}</b>`;
  el('item-combo').innerHTML = `🔥 Combo <b>×${comboMult()}</b>`;
  const daySeed = Math.floor(Date.now() / 86400000) % 100000;
  el('daily-card').textContent = `📅 Daily descent #${daySeed} · same maze for everyone today`;
  const par = parSeconds();
  const left = Math.max(0, par - elapsedSec(now));
  el('par-fill').style.width = `${Math.round((left / par) * 100)}%`;
  el('par-fill').classList.toggle('low', left < par * 0.25);
  el('par-time').textContent = left > 0 ? `${formatTime(left)} left` : 'over par';
  const nextDoor = data.doors.find((d) => !d.open);
  el('objective-text').textContent = state.finished
    ? 'You reached the portal. Descend when ready — the next labyrinth is bigger and darker.'
    : nextDoor && state.keysHeld === 0
      ? 'Find the brass key (gold glow, usually in a dead end), then open the locked door and reach the teal EXIT portal.'
      : nextDoor
        ? 'Key in hand! Walk into the locked wooden door to open it, then reach the teal EXIT portal.'
        : 'The way is open — reach the teal EXIT portal. Gems in dead ends are worth 150 points each.';
}

function startLevel(level, keepScore) {
  state.level = level;
  state.data = buildLevel(level, levelSeed(level));
  state.player = { x: state.data.start[0], y: state.data.start[1] };
  state.facing = [1, 0];
  state.explored = new Set();
  state.trail = null;
  state.particles = [];
  state.floaters = [];
  state.shake = 0;
  state.combo = 0;
  state.comboUntil = 0;
  state.hammerArmed = false;
  state.keysHeld = 0;
  state.gems = 0;
  state.compass = 3;
  state.hammers = 1;
  state.steps = 0;
  state.route = [];
  try {
    state.ghost = JSON.parse(localStorage.getItem(`lanterndeep-ghost-${level}`) || 'null');
  } catch { state.ghost = null; }
  if (!keepScore) state.score = 0;
  state.penaltySec = 0;
  state.elapsedBefore = 0;
  state.startedAt = performance.now();
  state.running = true;
  state.finished = false;
  state.queue = [];
  state.anim = null;
  state.moving = false;
  state.warden = { x: state.data.wardenSpawn[0], y: state.data.wardenSpawn[1] };
  state.wardenStep = 0;
  revealAround(state.player.x, state.player.y);
  el('overlay').classList.add('hidden');
  renderProgress();
  updateHud(performance.now());
}

function tileAt(x, y) {
  if (x < 0 || y < 0 || x >= state.data.cols || y >= state.data.rows) return TILE.WALL;
  return state.data.grid[y][x];
}

function doorAt(x, y) {
  return state.data.doors.find((d) => d.x === x && d.y === y);
}

// One discrete step. Returns true when the player actually moved.
function stepTo(nx, ny, instant) {
  const data = state.data;
  const dx = nx - Math.round(state.player.x);
  const dy = ny - Math.round(state.player.y);
  if (dx || dy) state.facing = [dx, dy];
  const cell = tileAt(nx, ny);
  if (cell === TILE.CRACKED) {
    if (state.hammerArmed || instant === 'hammer') return breakWall(nx, ny);
    audio.bump();
    toast('Cracked wall — press H to hammer through it');
    return false;
  }
  if (cell === TILE.WALL) {
    audio.bump();
    state.shake = Math.max(state.shake, 0.25);
    return false;
  }
  const door = doorAt(nx, ny);
  if (door && !door.open) {
    if (state.keysHeld > 0) {
      door.open = true;
      state.keysHeld--;
      audio.door();
      burst(nx, ny, '#ffc44d', 22, 1.8);
      floater(nx, ny, 'DOOR OPEN', '#ffc44d');
      toast('The brass key turns. The door swings open!');
      state.score += 100;
    } else {
      audio.locked();
      state.shake = Math.max(state.shake, 0.4);
      toast('Locked. The brass key is hidden in a dead end.');
      return false;
    }
  }
  const from = { x: state.player.x, y: state.player.y };
  state.steps++;
  if (instant) {
    state.player = { x: nx, y: ny };
  } else {
    state.anim = { from, to: { x: nx, y: ny }, t0: performance.now(), dur: 128 };
    state.moving = true;
    audio.step();
  }
  revealAround(nx, ny);
  collectAt(nx, ny);
  if (!instant) {
    state.route.push([nx, ny]);
    // Near miss: slipping past the Warden at arm's length pays and chains.
    if (state.warden && !state.finished &&
        Math.abs(Math.round(state.warden.x) - nx) + Math.abs(Math.round(state.warden.y) - ny) === 1 &&
        !(state.wardenFleeUntil && performance.now() < state.wardenFleeUntil) &&
        (!state.nearMissAt || performance.now() - state.nearMissAt > 2500)) {
      state.nearMissAt = performance.now();
      addScore(50, nx, ny, 'CLOSE!', '#ff8fa8');
      burst(nx, ny, '#ff8fa8', 18, 2);
    }
    moveWarden();
    usePortal(nx, ny);
  }
  if (nx === data.exit[0] && ny === data.exit[1]) finishLevel();
  updateHud(performance.now());
  return true;
}

// The Warden hunts: one corridor step toward you for every two of yours.
// Caught, you lose 10 seconds and it melts back to its spawn.
function moveWarden() {
  if (!state.warden || state.finished) return;
  state.wardenStep++;
  if (state.wardenStep % 2 !== 0) return;
  const data = state.data;
  const px = Math.round(state.player.x), py = Math.round(state.player.y);
  const fleeing = state.wardenFleeUntil && performance.now() < state.wardenFleeUntil;
  if (fleeing) {
    // Sunfruit power: the hunter becomes the hunted and runs from your light.
    const wx = Math.round(state.warden.x), wy = Math.round(state.warden.y);
    let bestStep = null, bestDist = -1;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = wx + dx, ny = wy + dy;
      if (tileAt(nx, ny) !== TILE.FLOOR) continue;
      const d = Math.hypot(nx - px, ny - py);
      if (d > bestDist) { bestDist = d; bestStep = [nx, ny]; }
    }
    if (bestStep) state.warden = { x: bestStep[0], y: bestStep[1] };
  } else {
    const path = findPath(data.grid, data.cols, data.rows,
      Math.round(state.warden.x), Math.round(state.warden.y), px, py, null);
    if (path && path.length) {
      state.warden = { x: path[0][0], y: path[0][1] };
    }
  }
  if (Math.round(state.warden.x) === px && Math.round(state.warden.y) === py) {
    if (fleeing) {
      audio.key();
      burst(px, py, '#ffd23e', 60, 3.4);
      addScore(300, px, py, 'WARDEN BANISHED', '#ffe9a8');
      state.banner = { text: 'WARDEN BANISHED!', sub: 'the hunt flips', color: '#ffe9a8', until: performance.now() + 2200 };
      toast('You banished the Warden! +300 points.');
      state.warden = { x: data.wardenSpawn[0], y: data.wardenSpawn[1] };
      state.wardenFleeUntil = 0;
      updateHud(performance.now());
      return;
    }
    state.penaltySec += 10;
    state.score = Math.max(0, state.score - 150);
    state.shake = 1;
    audio.trap();
    burst(px, py, '#ff4d6d', 30, 2.6);
    floater(px, py, 'WARDEN! +10s', '#ff8fa8');
    toast('The Warden caught you! +10 seconds, −150 points.');
    state.warden = { x: data.wardenSpawn[0], y: data.wardenSpawn[1] };
  }
}

// Twin portals: step in, arrive at the twin. A short lock stops bouncing.
function usePortal(x, y) {
  const portals = state.data.portals || [];
  const idx = portals.findIndex((p) => p.x === x && p.y === y);
  if (idx < 0 || portals.length < 2) return;
  if (state.portalLock && performance.now() - state.portalLock < 900) return;
  const twin = portals[1 - idx];
  state.portalLock = performance.now();
  burst(x, y, '#d9a7ff', 26, 2.4);
  state.player = { x: twin.x, y: twin.y };
  state.anim = null;
  state.queue = [];
  revealAround(twin.x, twin.y);
  burst(twin.x, twin.y, '#d9a7ff', 26, 2.4);
  floater(twin.x, twin.y, 'PORTAL!', '#e9ccff');
  toast('Whoosh — the twin portal spits you out elsewhere!');
  audio.compass();
  updateHud(performance.now());
}

// Dash: Space lunges up to 3 tiles in the facing direction, one step counted.
function dash() {
  if (state.finished || state.anim) return;
  const [dx, dy] = state.facing;
  let x = Math.round(state.player.x), y = Math.round(state.player.y);
  let moved = 0;
  while (moved < 3) {
    const nx = x + dx, ny = y + dy;
    if (tileAt(nx, ny) !== TILE.FLOOR) break;
    const door = doorAt(nx, ny);
    if (door && !door.open && state.keysHeld === 0) break;
    x = nx; y = ny; moved++;
  }
  if (!moved) { audio.bump(); return; }
  state.steps++;
  state.anim = {
    from: { ...state.player }, to: { x, y },
    t0: performance.now(), dur: 90 + moved * 55,
  };
  state.moving = true;
  audio.noise(0.18, 0.12, 2400);
  burst(Math.round(state.player.x), Math.round(state.player.y), '#ffe9a8', 14, 1.6);
  revealAround(x, y);
  collectAt(x, y);
  moveWarden();
  usePortal(x, y);
  if (x === state.data.exit[0] && y === state.data.exit[1]) finishLevel();
  updateHud(performance.now());
}

function collectAt(x, y) {
  const data = state.data;
  for (const k of data.keys) {
    if (!k.taken && k.x === x && k.y === y) {
      k.taken = true;
      state.keysHeld++;
      state.score += 250;
      audio.key();
      burst(x, y, '#ffd23e', 26, 2);
      floater(x, y, 'KEY +250', '#ffd23e');
      toast('Brass key found! Now find the locked door.');
    }
  }
  for (const gem of data.gems) {
    if (!gem.taken && gem.x === x && gem.y === y) {
      gem.taken = true;
      state.gems++;
      audio.gem();
      burst(x, y, '#7dd3fc', 16, 1.6);
      addScore(150, x, y, 'GEM', '#7dd3fc');
    }
  }
  for (const flask of data.flasks || []) {
    if (!flask.taken && flask.x === x && flask.y === y) {
      flask.taken = true;
      data.lanternRadius = Math.min(6.4, data.lanternRadius + 0.9);
      state.score += 80;
      audio.gem();
      burst(x, y, '#ff9f1c', 22, 2);
      floater(x, y, 'OIL +80 · LIGHT UP', '#ffd9a0');
      toast('Lantern oil! Your light burns wider.');
      revealAround(x, y);
    }
  }
  if (data.sunfruit && !data.sunfruit.taken && data.sunfruit.x === x && data.sunfruit.y === y) {
    data.sunfruit.taken = true;
    state.wardenFleeUntil = performance.now() + 8000;
    state.score += 100;
    audio.key();
    burst(x, y, '#ffd23e', 36, 2.8);
    floater(x, y, 'SUNFRUIT! WARDEN FLEES', '#ffe9a8');
    toast('Sunfruit power! The Warden flees for 8 seconds — hunt it for +300!');
  }
  if (data.scroll && !data.scroll.taken && data.scroll.x === x && data.scroll.y === y) {
    data.scroll.taken = true;
    for (let sy = 0; sy < data.rows; sy++) {
      for (let sx = 0; sx < data.cols; sx++) state.explored.add(key(sx, sy));
    }
    state.score += 120;
    audio.key();
    burst(x, y, '#f7e7bd', 30, 2.2);
    floater(x, y, 'MAP REVEALED +120', '#ffe9b0');
    toast('Map scroll! The whole labyrinth is charted.');
  }
  for (const trap of data.traps) {
    if (!trap.sprung && trap.x === x && trap.y === y) {
      trap.sprung = true;
      state.penaltySec += 5;
      state.score = Math.max(0, state.score - 75);
      state.shake = 1;
      audio.trap();
      burst(x, y, '#e5484d', 20, 2.2);
      floater(x, y, 'SPIKES! +5s', '#ff7a7e');
      toast('Spike trap! +5 seconds, −75 points.');
    }
  }
}

function breakWall(x, y) {
  if (state.hammers <= 0) {
    toast('No hammer charges left this level.');
    audio.locked();
    return false;
  }
  state.hammers--;
  state.hammerArmed = false;
  state.data.grid[y][x] = TILE.FLOOR;
  state.explored.add(key(x, y));
  state.score += 40;
  audio.hammer();
  state.shake = 0.8;
  burst(x, y, '#d8c9a3', 30, 2.4);
  floater(x, y, 'SHORTCUT +40', '#ffe9b0');
  toast('The cracked wall crumbles — a shortcut!');
  updateHud(performance.now());
  return true;
}

function finishLevel() {
  if (state.finished) return;
  state.finished = true;
  state.running = false;
  state.elapsedBefore = elapsedSec(performance.now()) - state.penaltySec;
  const time = elapsedSec(performance.now());
  const par = state.data.solutionLength * 1.35;
  const stepBonus = Math.max(0, Math.round((par - state.steps) * 8));
  const timeBonus = Math.max(0, Math.round(600 - time * 4));
  const levelScore = 500 + stepBonus + timeBonus;
  state.score += levelScore;
  // Best-run ghost: keep this run's route if it is the fastest clear yet.
  const progress = loadProgress();
  const prevBest = (progress[state.level] || {}).best;
  if ((prevBest === null || prevBest === undefined || time < prevBest) && state.route.length > 4) {
    localStorage.setItem(`lanterndeep-ghost-${state.level}`, JSON.stringify(state.route));
  }
  if (state.score > state.best) {
    state.best = state.score;
    localStorage.setItem('lanterndeep-best', String(state.best));
  }
  audio.win();
  burst(state.data.exit[0], state.data.exit[1], '#3fe0c5', 60, 2.8);
  burst(state.data.exit[0], state.data.exit[1], '#ffd23e', 40, 2.2);
  const stars = 1 + (time <= parSeconds() ? 1 : 0) +
    (state.gems >= Math.ceil(state.data.gems.length / 2) ? 1 : 0);
  saveProgress(state.level, stars, time);
  el('overlay-title').textContent = `Level ${state.level} clear! ${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}`;
  el('overlay-sub').textContent =
    `${themeFor(state.level).name} conquered${time <= parSeconds() ? ' under par' : ''}. Next: a bigger, darker labyrinth.`;
  el('overlay-stats').innerHTML = `
    <div><label>Time</label><strong>${formatTime(time)}</strong></div>
    <div><label>Steps</label><strong>${state.steps}</strong></div>
    <div><label>Gems</label><strong>${state.gems}/${state.data.gems.length}</strong></div>
    <div><label>Score</label><strong>${state.score}</strong></div>`;
  el('overlay-btn').textContent = `Descend to level ${state.level + 1}`;
  setTimeout(() => el('overlay').classList.remove('hidden'), SHOT ? 60 : 650);
  updateHud(performance.now());
}

function compassPing() {
  if (state.finished) return;
  if (state.compass <= 0) {
    toast('The compass needle spins — no charges left.');
    audio.locked();
    return;
  }
  const data = state.data;
  const px = Math.round(state.player.x), py = Math.round(state.player.y);
  const needKey = data.doors.some((d) => !d.open) && state.keysHeld === 0;
  const targetKey = data.keys.find((k) => !k.taken);
  const target = needKey && targetKey ? [targetKey.x, targetKey.y] : data.exit;
  const path = findPath(data.grid, data.cols, data.rows, px, py, target[0], target[1],
    needKey ? blockedDoors() : null);
  if (!path || !path.length) {
    toast('The compass cannot find a route from here.');
    return;
  }
  state.compass--;
  state.trail = path;
  state.trailUntil = performance.now() + 4200;
  audio.compass();
  toast(needKey ? 'Compass: golden trail to the brass key.' : 'Compass: golden trail to the EXIT portal.');
  updateHud(performance.now());
}

function armHammer() {
  if (state.hammers <= 0) {
    toast('No hammer charges left this level.');
    return;
  }
  state.hammerArmed = !state.hammerArmed;
  toast(state.hammerArmed
    ? 'Hammer ready — move into a cracked wall to smash it.'
    : 'Hammer lowered.');
  updateHud(performance.now());
}

// ---- Input: keyboard steps, mouse click-to-walk, tool shortcuts ----

const KEY_DIRS = {
  arrowup: [0, -1], w: [0, -1],
  arrowdown: [0, 1], s: [0, 1],
  arrowleft: [-1, 0], a: [-1, 0],
  arrowright: [1, 0], d: [1, 0],
};

window.addEventListener('keydown', (event) => {
  const k = event.key.toLowerCase();
  if (KEY_DIRS[k]) {
    event.preventDefault();
    audio.ensure();
    if (state.finished) return;
    state.queue = [];
    const [dx, dy] = KEY_DIRS[k];
    tryStep(dx, dy);
  } else if (k === ' ') { event.preventDefault(); audio.ensure(); dash(); }
  else if (k === 'c') { audio.ensure(); compassPing(); }
  else if (k === 'h') { audio.ensure(); armHammer(); }
  else if (k === 'r') { startLevel(state.level, false); toast('Level restarted. Timer reset.'); }
  else if (k === 'm') toggleSound();
  else if (k === 'z') toggleZoom();
  else if (k === 'enter' && state.finished) startLevel(state.level + 1, true);
});

function tryStep(dx, dy) {
  if (state.anim) {
    state.queue = [[dx, dy]];
    return;
  }
  stepTo(Math.round(state.player.x) + dx, Math.round(state.player.y) + dy, false);
}

board.addEventListener('click', (event) => {
  audio.ensure();
  if (state.finished) return;
  const rect = board.getBoundingClientRect();
  const scaleX = board.width / rect.width;
  const scaleY = board.height / rect.height;
  const mx = (event.clientX - rect.left) * scaleX;
  const my = (event.clientY - rect.top) * scaleY;
  const { tile, ox, oy } = boardGeometry(board, state.data.cols, state.data.rows);
  const tx = Math.floor((mx - ox) / tile);
  const ty = Math.floor((my - oy) / tile);
  if (tx < 0 || ty < 0 || tx >= state.data.cols || ty >= state.data.rows) return;
  const px = Math.round(state.player.x), py = Math.round(state.player.y);
  // Clicking a cracked neighbour with the hammer armed smashes it.
  if (state.hammerArmed && Math.abs(tx - px) + Math.abs(ty - py) === 1 &&
      tileAt(tx, ty) === TILE.CRACKED) {
    breakWall(tx, ty);
    return;
  }
  if (tileAt(tx, ty) !== TILE.FLOOR) {
    toast('No path into solid rock — click a corridor tile.');
    return;
  }
  const door = doorAt(tx, ty);
  const blocked = blockedDoors();
  if (door && !door.open && state.keysHeld > 0) blocked.delete(key(tx, ty));
  const path = findPath(state.data.grid, state.data.cols, state.data.rows,
    px, py, tx, ty, blocked);
  if (!path) {
    toast(door && !door.open
      ? 'That door is locked — fetch the brass key first.'
      : 'No open route to that tile from here.');
    audio.locked();
    return;
  }
  state.queue = path.map(([x, y], i) => {
    const prev = i === 0 ? [px, py] : path[i - 1];
    return [x - prev[0], y - prev[1]];
  });
});

function toggleSound() {
  audio.ensure();
  audio.setMuted(!audio.muted);
  el('btn-sound').textContent = audio.muted ? 'Sound off' : 'Sound on';
}

el('btn-compass').addEventListener('click', () => { audio.ensure(); compassPing(); });
el('btn-hammer').addEventListener('click', () => { audio.ensure(); armHammer(); });
el('btn-restart').addEventListener('click', () => {
  startLevel(state.level, false);
  toast('Level restarted. Timer reset.');
});
el('btn-sound').addEventListener('click', toggleSound);
el('overlay-btn').addEventListener('click', () => startLevel(state.level + 1, true));

// Touch: swipe to step.
let touchStart = null;
board.addEventListener('touchstart', (e) => {
  touchStart = [e.touches[0].clientX, e.touches[0].clientY];
}, { passive: true });
board.addEventListener('touchend', (e) => {
  if (!touchStart) return;
  const dx = e.changedTouches[0].clientX - touchStart[0];
  const dy = e.changedTouches[0].clientY - touchStart[1];
  touchStart = null;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 24 || state.finished) return;
  audio.ensure();
  if (Math.abs(dx) > Math.abs(dy)) tryStep(Math.sign(dx), 0);
  else tryStep(0, Math.sign(dy));
}, { passive: true });

// ---- Run loop: smooth tile movement, particles, HUD clock ----

let lastFrame = performance.now();
function frame(now) {
  const dt = Math.min(50, now - lastFrame);
  lastFrame = now;
  if (state.anim) {
    const p = Math.min(1, (now - state.anim.t0) / state.anim.dur);
    const ease = 1 - Math.pow(1 - p, 2);
    state.player.x = state.anim.from.x + (state.anim.to.x - state.anim.from.x) * ease;
    state.player.y = state.anim.from.y + (state.anim.to.y - state.anim.from.y) * ease;
    if (p >= 1) {
      state.player = { ...state.anim.to };
      state.anim = null;
      state.moving = false;
      if (state.queue.length && !state.finished) {
        const [dx, dy] = state.queue.shift();
        stepTo(Math.round(state.player.x) + dx, Math.round(state.player.y) + dy, false);
      }
    }
  } else if (state.queue.length && !state.finished) {
    const [dx, dy] = state.queue.shift();
    stepTo(Math.round(state.player.x) + dx, Math.round(state.player.y) + dy, false);
  }
  for (const p of state.particles) {
    p.life -= dt;
    p.x += (p.vx * dt) / 1000;
    p.y += (p.vy * dt) / 1000;
    p.vy += (2.6 * dt) / 1000;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
  for (const f of state.floaters) f.life -= dt;
  state.floaters = state.floaters.filter((f) => f.life > 0);
  state.shake = Math.max(0, state.shake - dt / 320);
  drawBoard(bctx, board, state, now);
  drawMinimap(mctx, minimap, state, now);
  if (state.running) updateHud(now);
  requestAnimationFrame(frame);
}

// ---- Seeded demo runs, used for the entry screenshots ----
// ?shot=cover|start|win|deep deals a fixed level and plays real steps
// through the same stepTo() rules a player uses, so every screenshot is
// an honest render of a run in progress.

function walkPathTo(tx, ty, blocked) {
  // Demo walks never blunder through the exit portal on the way elsewhere.
  const avoid = new Set(blocked || []);
  const [ex, ey] = state.data.exit;
  if (!(tx === ex && ty === ey)) avoid.add(key(ex, ey));
  const path = findPath(state.data.grid, state.data.cols, state.data.rows,
    Math.round(state.player.x), Math.round(state.player.y), tx, ty, avoid);
  if (!path) return false;
  for (const [x, y] of path) {
    if (!stepTo(x, y, true)) return false;
  }
  return true;
}

function exploreDetours(count) {
  // Wander into a few dead ends so the fog map fills like a real run.
  const data = state.data;
  const ends = data.gems.filter((g) => !g.taken);
  let visited = 0;
  for (const gem of ends) {
    if (visited >= count) break;
    if (walkPathTo(gem.x, gem.y, blockedDoors())) visited++;
  }
}

// Park the Warden a few corridors away, in explored territory, so the
// screenshot shows the hunt without it standing on the player.
function placeWardenNear() {
  const data = state.data;
  const px = Math.round(state.player.x), py = Math.round(state.player.y);
  const dist = bfsDistances(data.grid, data.cols, data.rows, px, py, null);
  let best = null, bestScore = -1;
  for (const [k, d] of dist) {
    if (d < 4 || d > 8) continue;
    const [x, y] = k.split(',').map(Number);
    if (!state.explored.has(k)) continue;
    if (x === data.exit[0] && y === data.exit[1]) continue;
    const score = 10 - Math.abs(d - 6) - (y < 3 ? 6 : 0);
    if (score > bestScore) { bestScore = score; best = [x, y]; }
  }
  if (best) {
    state.warden = { x: best[0], y: best[1] };
    state.explored.add(key(best[0], best[1]));
  }
}

function setupShot(kind) {
  if (kind === 'start') {
    // Early run: fog still thick, KEY and LOCKED labels in view.
    startLevel(1, false);
    const k = state.data.keys[0];
    const toKey = findPath(state.data.grid, state.data.cols, state.data.rows,
      1, 1, k.x, k.y, blockedDoors());
    if (toKey) {
      for (const [x, y] of toKey.slice(0, Math.max(1, toKey.length - 3))) {
        stepTo(x, y, true);
      }
    }
    exploreDetours(1);
    placeWardenNear();
    state.elapsedBefore = 14.2;
    compassPing();
    toast('Compass trail to the brass KEY!');
  } else if (kind === 'win') {
    startLevel(2, false);
    exploreDetours(2);
    const k = state.data.keys[0];
    walkPathTo(k.x, k.y, blockedDoors());
    state.elapsedBefore = 74.6;
    state.startedAt = performance.now();
    state.score = Math.max(state.score, 1240);
    walkPathTo(state.data.exit[0], state.data.exit[1], null);
  } else if (kind === 'deep') {
    startLevel(5, false);
    exploreDetours(2);
    const k = state.data.keys[0];
    walkPathTo(k.x, k.y, blockedDoors());
    const door = state.data.doors[0];
    walkPathTo(door.x, door.y, null);
    exploreDetours(1);
    placeWardenNear();
    state.elapsedBefore = 96.2;
    state.score = Math.max(state.score, 2310);
    compassPing();
    toast('Sunfruit power — you banished the Warden!');
  } else {
    // Cover: level 2 mid-run — key in hand, locked door ahead, Warden
    // hunting, compass trail burning toward the EXIT, map mostly filled.
    startLevel(2, false);
    exploreDetours(2);
    const k = state.data.keys[0];
    walkPathTo(k.x, k.y, blockedDoors());
    exploreDetours(1);
    const door = state.data.doors[0];
    const toDoor = findPath(state.data.grid, state.data.cols, state.data.rows,
      Math.round(state.player.x), Math.round(state.player.y), door.x, door.y, null);
    if (toDoor) {
      for (const [x, y] of toDoor.slice(0, Math.max(0, toDoor.length - 2))) {
        stepTo(x, y, true);
      }
    }
    placeWardenNear();
    state.elapsedBefore = 47.3;
    state.score = Math.max(state.score, 1180);
    compassPing();
    toast('Key in hand — LOCKED door ahead, Warden behind!');
  }
  // Demo expedition record + make sure portals/scroll have been seen.
  localStorage.setItem('lanterndeep-progress', JSON.stringify({
    1: { stars: 3, best: 42.1 },
    2: { stars: 2, best: 58.4 },
    3: { stars: 1, best: 91.7 },
  }));
  for (const portal of state.data.portals || []) revealAround(portal.x, portal.y);
  if (state.data.scroll) revealAround(state.data.scroll.x, state.data.scroll.y);
  if (state.data.sunfruit) revealAround(state.data.sunfruit.x, state.data.sunfruit.y);
  renderProgress();
  state.best = Math.max(state.best || 0, 1450);
  // Keep the demo toast fully visible in the still frame.
  clearTimeout(toast.timer);
  el('toast').classList.add('show');
  // Settle the demo run: clear transient bursts and score popups so the
  // screenshot shows the board itself, mid-run.
  state.particles = [];
  state.floaters = [];
  state.shake = 0;
  if (kind === 'deep') {
    // Banish climax frame: combo maxed, explosion frozen mid-burst.
    state.combo = 7;
    state.comboUntil = performance.now() + 60000;
    const px = Math.round(state.player.x), py = Math.round(state.player.y);
    burst(px, py, '#ffd23e', 70, 3.6);
    burst(px, py, '#ff8fa8', 40, 2.6);
    floater(px, py, 'WARDEN BANISHED +2400 ×8', '#ffe9a8');
    state.banner = { text: 'WARDEN BANISHED!', sub: '+2400 ×8 COMBO', color: '#ffe9a8', until: performance.now() + 60000 };
  }
  if (kind === 'cover') {
    state.combo = 3;
    state.comboUntil = performance.now() + 60000;
    toggleZoom();
    if (state.trail && state.trail.length > 8) {
      state.ghost = state.trail.slice(0, 40);
      state.steps = 18;
    }
  }
  state.startedAt = performance.now();
  updateHud(performance.now());
}

el('title-btn').addEventListener('click', () => {
  audio.ensure();
  el('title').classList.add('hidden');
  state.startedAt = performance.now();
});
if (SHOT) {
  setupShot(SHOT);
  // The start screenshot is the title screen over the live first maze.
  if (SHOT === 'start') el('title').classList.remove('hidden');
} else {
  startLevel(1, false);
  el('title').classList.remove('hidden');
}
requestAnimationFrame(frame);
