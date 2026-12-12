// render.js — canvas drawing for Lanterndeep: the lantern-lit board and
// the fog-of-war minimap that fills in as the player explores.

import { TILE, key } from './maze.js';

export const THEMES = [
  { name: 'Ember Halls', wall: '#4a3566', wallTop: '#64498c', floor: '#241a38', floorAlt: '#2b2044', accent: '#ffc44d' },
  { name: 'Mossdeep', wall: '#2e5240', wallTop: '#40755c', floor: '#152a20', floorAlt: '#1a3327', accent: '#a7f3a1' },
  { name: 'Frostvault', wall: '#33506e', wallTop: '#4a729e', floor: '#16263a', floorAlt: '#1c3049', accent: '#9be7ff' },
  { name: 'Violet Warren', wall: '#55306e', wallTop: '#74459a', floor: '#2a183d', floorAlt: '#331f4b', accent: '#f0a6ff' },
  { name: 'Ashen Deep', wall: '#5c4038', wallTop: '#7d584c', floor: '#2e201c', floorAlt: '#382722', accent: '#ffb03a' },
];

export function themeFor(level) {
  return THEMES[(level - 1) % THEMES.length];
}

export function boardGeometry(canvas, cols, rows) {
  const tile = Math.floor(Math.min(canvas.width / cols, canvas.height / rows));
  return {
    tile,
    ox: Math.floor((canvas.width - tile * cols) / 2),
    oy: Math.floor((canvas.height - tile * rows) / 2),
  };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawKeyIcon(ctx, cx, cy, s, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(2, s * 0.14);
  ctx.beginPath();
  ctx.arc(cx - s * 0.22, cy - s * 0.18, s * 0.26, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.04, cy);
  ctx.lineTo(cx + s * 0.42, cy + s * 0.42);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx + s * 0.22, cy + s * 0.22);
  ctx.lineTo(cx + s * 0.4, cy + s * 0.1);
  ctx.moveTo(cx + s * 0.34, cy + s * 0.34);
  ctx.lineTo(cx + s * 0.52, cy + s * 0.22);
  ctx.stroke();
  ctx.restore();
}

function drawGem(ctx, cx, cy, s, t) {
  const bob = Math.sin(t / 320 + cx) * s * 0.06;
  ctx.save();
  ctx.translate(cx, cy + bob);
  ctx.fillStyle = '#7dd3fc';
  ctx.strokeStyle = '#e0f2fe';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.42);
  ctx.lineTo(s * 0.32, -s * 0.08);
  ctx.lineTo(0, s * 0.46);
  ctx.lineTo(-s * 0.32, -s * 0.08);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.75)';
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.42);
  ctx.lineTo(s * 0.16, -s * 0.1);
  ctx.lineTo(-s * 0.16, -s * 0.1);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawTrap(ctx, x, y, tile, sprung) {
  ctx.save();
  ctx.fillStyle = sprung ? '#5a2b30' : '#3d2438';
  ctx.fillRect(x + 2, y + 2, tile - 4, tile - 4);
  ctx.fillStyle = sprung ? '#c9ced6' : '#e5484d';
  const n = 3;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const cx = x + tile * (0.24 + i * 0.26);
      const base = y + tile * (0.36 + j * 0.26);
      const h = tile * (sprung ? 0.2 : 0.13);
      ctx.beginPath();
      ctx.moveTo(cx - tile * 0.07, base);
      ctx.lineTo(cx, base - h);
      ctx.lineTo(cx + tile * 0.07, base);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawDoor(ctx, x, y, tile, open) {
  ctx.save();
  if (open) {
    ctx.fillStyle = 'rgba(176,106,59,.35)';
    ctx.fillRect(x + 2, y + tile * 0.78, tile - 4, tile * 0.18);
    ctx.restore();
    return;
  }
  ctx.fillStyle = '#8a5327';
  ctx.fillRect(x + 1, y + 1, tile - 2, tile - 2);
  ctx.fillStyle = '#a86a35';
  for (let i = 0; i < 3; i++) {
    ctx.fillRect(x + 2 + i * (tile / 3), y + 2, tile / 3 - 3, tile - 4);
  }
  ctx.fillStyle = '#3a3f4a';
  ctx.fillRect(x + 1, y + tile * 0.2, tile - 2, tile * 0.1);
  ctx.fillRect(x + 1, y + tile * 0.7, tile - 2, tile * 0.1);
  ctx.fillStyle = '#ffc44d';
  ctx.beginPath();
  ctx.arc(x + tile / 2, y + tile / 2, tile * 0.17, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#5c3a00';
  ctx.beginPath();
  ctx.arc(x + tile / 2, y + tile * 0.47, tile * 0.055, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(x + tile / 2 - tile * 0.03, y + tile * 0.47, tile * 0.06, tile * 0.13);
  ctx.restore();
}

function drawExit(ctx, cx, cy, tile, t, dim) {
  const pulse = 0.5 + 0.5 * Math.sin(t / 380);
  ctx.save();
  ctx.globalAlpha = dim ? 0.55 : 1;
  const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, tile * 1.15);
  glow.addColorStop(0, 'rgba(63,224,197,.85)');
  glow.addColorStop(0.55, 'rgba(63,224,197,.28)');
  glow.addColorStop(1, 'rgba(63,224,197,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, tile * 1.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#3fe0c5';
  ctx.lineWidth = Math.max(2.5, tile * 0.11);
  ctx.beginPath();
  ctx.ellipse(cx, cy, tile * (0.3 + pulse * 0.035), tile * 0.42, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#d9fff6';
  ctx.lineWidth = Math.max(1.5, tile * 0.05);
  ctx.beginPath();
  ctx.ellipse(cx, cy, tile * 0.19, tile * 0.3, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#eafffa';
  ctx.font = `800 ${Math.max(10, tile * 0.34)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('EXIT', cx, cy - tile * 0.52);
  ctx.restore();
}

function drawPlayer(ctx, cx, cy, tile, facing, t, moving) {
  const bob = moving ? Math.sin(t / 70) * tile * 0.045 : Math.sin(t / 520) * tile * 0.02;
  ctx.save();
  ctx.translate(cx, cy + bob);
  // Lantern glow in the facing hand.
  const lx = facing[0] * tile * 0.34 + tile * 0.3;
  const ly = facing[1] * tile * 0.2 + tile * 0.16;
  const glow = ctx.createRadialGradient(lx, ly, 1, lx, ly, tile * 0.85);
  glow.addColorStop(0, 'rgba(255,196,77,.9)');
  glow.addColorStop(1, 'rgba(255,150,40,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(lx, ly, tile * 0.85, 0, Math.PI * 2);
  ctx.fill();
  // Cloak.
  ctx.fillStyle = '#e8b13c';
  ctx.beginPath();
  ctx.moveTo(0, -tile * 0.42);
  ctx.quadraticCurveTo(tile * 0.4, -tile * 0.1, tile * 0.34, tile * 0.42);
  ctx.quadraticCurveTo(0, tile * 0.52, -tile * 0.34, tile * 0.42);
  ctx.quadraticCurveTo(-tile * 0.4, -tile * 0.1, 0, -tile * 0.42);
  ctx.fill();
  ctx.fillStyle = '#c98f22';
  ctx.beginPath();
  ctx.moveTo(0, -tile * 0.42);
  ctx.quadraticCurveTo(tile * 0.4, -tile * 0.1, tile * 0.34, tile * 0.42);
  ctx.quadraticCurveTo(tile * 0.12, tile * 0.48, tile * 0.05, tile * 0.1);
  ctx.quadraticCurveTo(tile * 0.02, -tile * 0.2, 0, -tile * 0.42);
  ctx.fill();
  // Hood and face.
  ctx.fillStyle = '#8a5a16';
  ctx.beginPath();
  ctx.arc(0, -tile * 0.22, tile * 0.27, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd9b3';
  ctx.beginPath();
  ctx.arc(facing[0] * tile * 0.05, -tile * 0.19, tile * 0.19, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#26202e';
  const ex = facing[0] * tile * 0.07, ey = facing[1] * tile * 0.04;
  ctx.beginPath();
  ctx.arc(ex - tile * 0.07, -tile * 0.2 + ey, tile * 0.032, 0, Math.PI * 2);
  ctx.arc(ex + tile * 0.07, -tile * 0.2 + ey, tile * 0.032, 0, Math.PI * 2);
  ctx.fill();
  // Lantern.
  ctx.fillStyle = '#3a2c14';
  ctx.fillRect(lx - tile * 0.09, ly - tile * 0.13, tile * 0.18, tile * 0.26);
  ctx.fillStyle = '#ffe9a8';
  ctx.fillRect(lx - tile * 0.055, ly - tile * 0.085, tile * 0.11, tile * 0.17);
  ctx.restore();
}

// state: { level data, player px/py (float tiles), explored Set, trail,
//          particles, floaters, shake, hammerArmed }
export function drawBoard(ctx, canvas, state, t) {
  const { data } = state;
  const theme = themeFor(data.level);
  const { tile, ox, oy } = boardGeometry(canvas, data.cols, data.rows);
  ctx.save();
  ctx.fillStyle = '#0a0714';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (state.shake > 0) {
    const m = state.shake * 7;
    ctx.translate((Math.random() - 0.5) * m, (Math.random() - 0.5) * m);
  }
  const px = state.player.x, py = state.player.y;
  const radius = data.lanternRadius;
  const doorAt = new Map(data.doors.map((d) => [key(d.x, d.y), d]));
  const trapAt = new Map(data.traps.map((tr) => [key(tr.x, tr.y), tr]));
  for (let y = 0; y < data.rows; y++) {
    for (let x = 0; x < data.cols; x++) {
      const sx = ox + x * tile, sy = oy + y * tile;
      const dist = Math.hypot(x - px, y - py);
      const explored = state.explored.has(key(x, y));
      const lit = dist <= radius;
      if (!explored && !lit) {
        ctx.fillStyle = '#0d0a18';
        ctx.fillRect(sx, sy, tile, tile);
        continue;
      }
      const cell = data.grid[y][x];
      if (cell === TILE.WALL || cell === TILE.CRACKED) {
        ctx.fillStyle = theme.wall;
        ctx.fillRect(sx, sy, tile, tile);
        ctx.fillStyle = theme.wallTop;
        roundRect(ctx, sx + 1.5, sy + 1.5, tile - 3, tile * 0.62, Math.min(5, tile * 0.16));
        ctx.fill();
        if (cell === TILE.CRACKED) {
          ctx.strokeStyle = 'rgba(255,233,176,.85)';
          ctx.lineWidth = Math.max(1.4, tile * 0.055);
          ctx.beginPath();
          ctx.moveTo(sx + tile * 0.25, sy + tile * 0.12);
          ctx.lineTo(sx + tile * 0.48, sy + tile * 0.4);
          ctx.lineTo(sx + tile * 0.36, sy + tile * 0.62);
          ctx.lineTo(sx + tile * 0.66, sy + tile * 0.88);
          ctx.moveTo(sx + tile * 0.48, sy + tile * 0.4);
          ctx.lineTo(sx + tile * 0.78, sy + tile * 0.3);
          ctx.stroke();
        }
      } else {
        ctx.fillStyle = (x + y) % 2 ? theme.floor : theme.floorAlt;
        ctx.fillRect(sx, sy, tile, tile);
        ctx.strokeStyle = 'rgba(255,255,255,.045)';
        ctx.lineWidth = 1;
        ctx.strokeRect(sx + 0.5, sy + 0.5, tile - 1, tile - 1);
        const trap = trapAt.get(key(x, y));
        if (trap) drawTrap(ctx, sx, sy, tile, trap.sprung);
        const door = doorAt.get(key(x, y));
        if (door) drawDoor(ctx, sx, sy, tile, door.open);
      }
      // Darkness: explored tiles stay dim, the lantern pool stays bright.
      if (!lit) {
        ctx.fillStyle = 'rgba(6,4,14,.36)';
        ctx.fillRect(sx, sy, tile, tile);
      } else if (dist > radius * 0.62) {
        const a = ((dist - radius * 0.62) / (radius * 0.38)) * 0.45;
        ctx.fillStyle = `rgba(6,4,14,${a.toFixed(3)})`;
        ctx.fillRect(sx, sy, tile, tile);
      }
    }
  }
  // Items, drawn over the dimming so goals stay findable.
  for (const gem of data.gems) {
    if (gem.taken || !state.explored.has(key(gem.x, gem.y))) continue;
    drawGem(ctx, ox + (gem.x + 0.5) * tile, oy + (gem.y + 0.5) * tile, tile, t);
  }
  for (const k of data.keys) {
    if (k.taken || !state.explored.has(key(k.x, k.y))) continue;
    const cx = ox + (k.x + 0.5) * tile, cy = oy + (k.y + 0.5) * tile;
    const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, tile * 0.8);
    glow.addColorStop(0, 'rgba(255,196,77,.75)');
    glow.addColorStop(1, 'rgba(255,196,77,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(cx, cy, tile * 0.8, 0, Math.PI * 2); ctx.fill();
    drawKeyIcon(ctx, cx, cy, tile * 0.95, '#ffd23e');
  }
  // The exit portal's light leaks through the fog: always worth finding.
  const exitSeen = state.explored.has(key(data.exit[0], data.exit[1]));
  drawExit(ctx, ox + (data.exit[0] + 0.5) * tile, oy + (data.exit[1] + 0.5) * tile,
    tile, t, !exitSeen);
  // Compass trail: a dotted golden route.
  if (state.trail && state.trailUntil > t) {
    const fade = Math.min(1, (state.trailUntil - t) / 700);
    ctx.save();
    ctx.globalAlpha = 0.9 * fade;
    state.trail.forEach(([x, y], i) => {
      const r = tile * (0.1 + 0.05 * Math.sin(t / 160 - i * 0.7));
      ctx.fillStyle = '#ffd23e';
      ctx.beginPath();
      ctx.arc(ox + (x + 0.5) * tile, oy + (y + 0.5) * tile, Math.max(2.2, r), 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();
  }
  // Hammer targeting hint: cracked neighbours pulse.
  if (state.hammerArmed) {
    ctx.save();
    ctx.strokeStyle = '#ffc44d';
    ctx.lineWidth = 2.5;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = Math.round(px) + dx, y = Math.round(py) + dy;
      if (data.grid[y] && data.grid[y][x] === TILE.CRACKED) {
        roundRect(ctx, ox + x * tile + 2, oy + y * tile + 2, tile - 4, tile - 4, 5);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  // Particles.
  for (const p of state.particles) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(ox + p.x * tile, oy + p.y * tile, p.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  drawPlayer(ctx, ox + (px + 0.5) * tile, oy + (py + 0.5) * tile, tile,
    state.facing, t, state.moving);
  // Floating score text.
  ctx.save();
  ctx.textAlign = 'center';
  for (const f of state.floaters) {
    ctx.globalAlpha = Math.max(0, f.life / f.maxLife);
    ctx.font = `800 ${Math.max(13, tile * 0.52)}px system-ui, sans-serif`;
    ctx.fillStyle = f.color;
    ctx.strokeStyle = 'rgba(10,6,20,.85)';
    ctx.lineWidth = 3;
    const fx = ox + (f.x + 0.5) * tile;
    const fy = oy + (f.y + 0.2) * tile - (1 - f.life / f.maxLife) * tile * 0.9;
    ctx.strokeText(f.text, fx, fy);
    ctx.fillText(f.text, fx, fy);
  }
  ctx.restore();
  // Level banner in the corner of the board.
  ctx.save();
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(244,233,212,.92)';
  ctx.textAlign = 'left';
  ctx.fillText(`Level ${data.level} · ${theme.name} · ${data.cols}×${data.rows}`, ox + 6, oy + 20);
  ctx.restore();
  ctx.restore();
}

// The minimap: fog of war that fills as tiles are explored. The exit beacon
// always shows; keys, doors, traps and gems appear once seen.
export function drawMinimap(ctx, canvas, state, t) {
  const { data } = state;
  const tile = Math.floor(Math.min(canvas.width / data.cols, canvas.height / data.rows));
  const ox = Math.floor((canvas.width - tile * data.cols) / 2);
  const oy = Math.floor((canvas.height - tile * data.rows) / 2);
  ctx.save();
  ctx.fillStyle = '#0d0a18';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const doorAt = new Map(data.doors.map((d) => [key(d.x, d.y), d]));
  const trapAt = new Map(data.traps.map((tr) => [key(tr.x, tr.y), tr]));
  for (let y = 0; y < data.rows; y++) {
    for (let x = 0; x < data.cols; x++) {
      if (!state.explored.has(key(x, y))) continue;
      const sx = ox + x * tile, sy = oy + y * tile;
      const cell = data.grid[y][x];
      if (cell === TILE.WALL) ctx.fillStyle = '#4c3f6e';
      else if (cell === TILE.CRACKED) ctx.fillStyle = '#8a6a3b';
      else ctx.fillStyle = '#241b3d';
      ctx.fillRect(sx, sy, tile, tile);
      const trap = trapAt.get(key(x, y));
      if (trap && cell === TILE.FLOOR) {
        ctx.fillStyle = '#e5484d';
        ctx.fillRect(sx + tile * 0.3, sy + tile * 0.3, tile * 0.4, tile * 0.4);
      }
      const door = doorAt.get(key(x, y));
      if (door && !door.open) {
        ctx.fillStyle = '#b06a3b';
        ctx.fillRect(sx, sy, tile, tile);
      }
    }
  }
  for (const gem of data.gems) {
    if (gem.taken || !state.explored.has(key(gem.x, gem.y))) continue;
    ctx.fillStyle = '#7dd3fc';
    ctx.save();
    ctx.translate(ox + (gem.x + 0.5) * tile, oy + (gem.y + 0.5) * tile);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-tile * 0.22, -tile * 0.22, tile * 0.44, tile * 0.44);
    ctx.restore();
  }
  for (const k of data.keys) {
    if (k.taken || !state.explored.has(key(k.x, k.y))) continue;
    ctx.fillStyle = '#ffd23e';
    ctx.beginPath();
    ctx.arc(ox + (k.x + 0.5) * tile, oy + (k.y + 0.5) * tile, tile * 0.36, 0, Math.PI * 2);
    ctx.fill();
  }
  // Exit beacon, pulsing through the fog.
  const ex = ox + (data.exit[0] + 0.5) * tile;
  const ey = oy + (data.exit[1] + 0.5) * tile;
  const pulse = 0.5 + 0.5 * Math.sin(t / 380);
  ctx.strokeStyle = `rgba(63,224,197,${0.45 + pulse * 0.5})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(ex, ey, tile * (0.7 + pulse * 0.55), 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#3fe0c5';
  ctx.fillRect(ox + data.exit[0] * tile, oy + data.exit[1] * tile, tile, tile);
  // Explored percentage.
  const total = data.cols * data.rows;
  const pct = Math.round((state.explored.size / total) * 100);
  ctx.font = '700 14px system-ui, sans-serif';
  ctx.fillStyle = '#b8a888';
  ctx.textAlign = 'left';
  ctx.fillText(`Explored ${pct}%`, 8, canvas.height - 9);
  // Player dot with a white rim.
  const px = ox + (state.player.x + 0.5) * tile;
  const py = oy + (state.player.y + 0.5) * tile;
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(px, py, tile * 0.52, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffd23e';
  ctx.beginPath(); ctx.arc(px, py, tile * 0.4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
