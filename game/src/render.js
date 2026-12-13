// render.js — canvas drawing for Lanterndeep: the lantern-lit board and
// the fog-of-war minimap that fills in as the player explores.

import { TILE, key } from './maze.js';

export const THEMES = [
  { name: 'Ember Halls', wall: '#7a58b8', wallTop: '#a889e0', floor: '#241845', floorAlt: '#2c1f52', accent: '#ffc44d' },
  { name: 'Mossdeep', wall: '#4c9169', wallTop: '#71bd8f', floor: '#14301f', floorAlt: '#1a3d28', accent: '#a7f3a1' },
  { name: 'Frostvault', wall: '#5783b3', wallTop: '#84b2dd', floor: '#162c47', floorAlt: '#1d3859', accent: '#9be7ff' },
  { name: 'Violet Warren', wall: '#8f52b3', wallTop: '#b87fdd', floor: '#2c1847', floorAlt: '#371f59', accent: '#f0a6ff' },
  { name: 'Ashen Deep', wall: '#9c6a52', wallTop: '#c48f70', floor: '#33231c', floorAlt: '#402c23', accent: '#ffb03a' },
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
  ctx.font = `900 ${Math.max(13, tile * 0.46)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(4,40,34,.9)';
  ctx.strokeText('EXIT', cx, cy - tile * 0.56);
  ctx.fillStyle = '#baffef';
  ctx.fillText('EXIT', cx, cy - tile * 0.56);
  ctx.restore();
}

// Bold outlined label so goals read at a glance, even shrunk small.
function drawLabel(ctx, cx, cy, tile, text, color) {
  ctx.save();
  ctx.font = `900 ${Math.max(11, tile * 0.4)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(8,4,20,.92)';
  ctx.strokeText(text, cx, cy);
  ctx.fillStyle = color;
  ctx.fillText(text, cx, cy);
  ctx.restore();
}

// CC0 sprites (Kenney Tiny Dungeon, kenney.nl) with procedural fallback.
const SPRITES = {};
for (const name of ['hero', 'warden', 'warden-flee']) {
  const img = new Image();
  img.src = `assets/${name}.png`;
  SPRITES[name] = img;
}
function spriteReady(name) {
  const img = SPRITES[name];
  return img && img.complete && img.naturalWidth > 0;
}

// The Warden: a rose-red spectre that hunts the lantern-bearer.
function drawWarden(ctx, cx, cy, tile, t) {
  if (spriteReady('warden')) {
    const hover = Math.sin(t / 240) * tile * 0.07;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, tile * 1.5);
    glow.addColorStop(0, 'rgba(255,77,109,.8)');
    glow.addColorStop(1, 'rgba(255,77,109,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(cx, cy, tile * 1.5, 0, Math.PI * 2); ctx.fill();
    const s = tile * 2.6;
    ctx.drawImage(SPRITES.warden, cx - s / 2, cy - s / 2 + hover, s, s);
    ctx.restore();
    drawLabel(ctx, cx, cy - tile * 0.95, tile, 'WARDEN!', '#ffb3c2');
    return;
  }
  const hover = Math.sin(t / 240) * tile * 0.07;
  ctx.save();
  ctx.translate(cx, cy + hover);
  ctx.scale(1.55, 1.55);
  const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, tile * 0.95);
  glow.addColorStop(0, 'rgba(255,77,109,.75)');
  glow.addColorStop(1, 'rgba(255,77,109,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(0, 0, tile * 0.95, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ff4d6d';
  ctx.beginPath();
  ctx.arc(0, -tile * 0.08, tile * 0.36, Math.PI, 0);
  ctx.lineTo(tile * 0.36, tile * 0.42);
  for (let i = 0; i < 4; i++) {
    const x = tile * (0.36 - (i + 0.5) * 0.18);
    ctx.lineTo(x, tile * 0.26);
    ctx.lineTo(x - tile * 0.09, tile * 0.42);
  }
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(-tile * 0.14, -tile * 0.14, tile * 0.09, 0, Math.PI * 2);
  ctx.arc(tile * 0.14, -tile * 0.14, tile * 0.09, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3d0a18';
  ctx.beginPath();
  ctx.arc(-tile * 0.14, -tile * 0.12, tile * 0.045, 0, Math.PI * 2);
  ctx.arc(tile * 0.14, -tile * 0.12, tile * 0.045, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#3d0a18';
  ctx.lineWidth = Math.max(1.6, tile * 0.05);
  ctx.beginPath();
  ctx.arc(0, tile * 0.16, tile * 0.11, Math.PI * 1.15, Math.PI * 1.85);
  ctx.stroke();
  ctx.restore();
  drawLabel(ctx, cx, cy - tile * 0.62, tile, 'WARDEN!', '#ffb3c2');
}

function drawPlayer(ctx, cx, cy, tile, facing, t, moving) {
  const bob = moving ? Math.sin(t / 70) * tile * 0.045 : Math.sin(t / 520) * tile * 0.02;
  if (spriteReady('hero')) {
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, tile * 1.4);
    glow.addColorStop(0, 'rgba(255,196,77,.75)');
    glow.addColorStop(1, 'rgba(255,196,77,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(cx, cy, tile * 1.4, 0, Math.PI * 2); ctx.fill();
    const s = tile * 2.5;
    ctx.drawImage(SPRITES.hero, cx - s / 2, cy - s / 2 + bob, s, s);
    ctx.restore();
    return;
  }
  ctx.save();
  ctx.translate(cx, cy + bob);
  ctx.scale(1.78, 1.78);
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
        // Fog of war, inverted for legibility: the unexplored labyrinth
        // shows as a dim silhouette (walls vs floor still readable), so the
        // frame stays a bright maze with darkness only as mood, not void.
        const fogCell = data.grid[y][x];
        ctx.fillStyle = (fogCell === TILE.WALL || fogCell === TILE.CRACKED)
          ? theme.wall : theme.floor;
        ctx.fillRect(sx, sy, tile, tile);
        ctx.fillStyle = 'rgba(16,10,40,.58)';
        ctx.fillRect(sx, sy, tile, tile);
        continue;
      }
      const cell = data.grid[y][x];
      if (cell === TILE.WALL || cell === TILE.CRACKED) {
        // Extruded south face + contact shadow: walls stand up off the floor.
        ctx.fillStyle = 'rgba(0,0,0,.38)';
        ctx.fillRect(sx, sy + tile * 0.86, tile, tile * 0.2);
        ctx.fillStyle = theme.wall;
        ctx.fillRect(sx, sy, tile, tile);
        ctx.fillStyle = 'rgba(0,0,0,.30)';
        ctx.fillRect(sx, sy + tile * 0.62, tile, tile * 0.38);
        ctx.fillStyle = 'rgba(255,255,255,.14)';
        ctx.fillRect(sx, sy, tile, Math.max(1.5, tile * 0.06));
        ctx.fillStyle = theme.wallTop;
        roundRect(ctx, sx + 1.5, sy + 1.5, tile - 3, tile * 0.62, Math.min(5, tile * 0.16));
        ctx.fill();
        // Procedural brick courses + creeping ivy: texture, not flat colour.
        if (tile >= 15) {
          ctx.strokeStyle = 'rgba(0,0,0,.20)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(sx + 2, sy + tile * 0.34);
          ctx.lineTo(sx + tile - 2, sy + tile * 0.34);
          const seam = (x + y) % 2 ? 0.32 : 0.66;
          ctx.moveTo(sx + tile * seam, sy + 2);
          ctx.lineTo(sx + tile * seam, sy + tile * 0.34);
          ctx.moveTo(sx + tile * (1 - seam), sy + tile * 0.34);
          ctx.lineTo(sx + tile * (1 - seam), sy + tile * 0.62);
          ctx.stroke();
          if ((x * 13 + y * 29) % 11 === 0) {
            ctx.fillStyle = 'rgba(94,199,120,.75)';
            for (let leaf = 0; leaf < 4; leaf++) {
              const lx = sx + tile * (0.18 + ((x * 7 + leaf * 23) % 60) / 100);
              const ly = sy + tile * (0.1 + ((y * 5 + leaf * 31) % 42) / 100);
              ctx.beginPath();
              ctx.ellipse(lx, ly, tile * 0.075, tile * 0.05, leaf, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
        // Wall torches on a deterministic sprinkle of walls.
        if ((x * 31 + y * 17) % 23 === 0 && tile >= 17) {
          const fx = sx + tile / 2, fy = sy + tile * 0.34;
          const flicker = 0.85 + 0.15 * Math.sin(t / 130 + x * 3 + y);
          const glow = ctx.createRadialGradient(fx, fy, 1, fx, fy, tile * 0.85);
          glow.addColorStop(0, `rgba(255,180,70,${0.55 * flicker})`);
          glow.addColorStop(1, 'rgba(255,140,40,0)');
          ctx.fillStyle = glow;
          ctx.beginPath(); ctx.arc(fx, fy, tile * 0.85, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#ffd23e';
          ctx.beginPath();
          ctx.ellipse(fx, fy, tile * 0.09, tile * 0.16 * flicker, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#5c3a16';
          ctx.fillRect(fx - tile * 0.035, fy + tile * 0.1, tile * 0.07, tile * 0.24);
        }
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
        // Worn stone: deterministic speckles and the odd hairline crack.
        if (tile >= 15) {
          ctx.fillStyle = 'rgba(255,255,255,.07)';
          for (let s = 0; s < 3; s++) {
            const px = sx + tile * (((x * 37 + y * 11 + s * 41) % 80) + 10) / 100;
            const py = sy + tile * (((x * 17 + y * 43 + s * 29) % 80) + 10) / 100;
            ctx.fillRect(px, py, Math.max(1.4, tile * 0.045), Math.max(1.4, tile * 0.045));
          }
          if ((x * 19 + y * 7) % 13 === 0) {
            ctx.strokeStyle = 'rgba(0,0,0,.28)';
            ctx.beginPath();
            ctx.moveTo(sx + tile * 0.2, sy + tile * 0.8);
            ctx.lineTo(sx + tile * 0.45, sy + tile * 0.55);
            ctx.lineTo(sx + tile * 0.72, sy + tile * 0.62);
            ctx.stroke();
          }
        }
        const trap = trapAt.get(key(x, y));
        if (trap) drawTrap(ctx, sx, sy, tile, trap.sprung);
        const door = doorAt.get(key(x, y));
        if (door) drawDoor(ctx, sx, sy, tile, door.open);
      }
      // Darkness: explored tiles stay dim, the lantern pool stays bright.
      if (!lit) {
        ctx.fillStyle = 'rgba(10,6,26,.16)';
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
  for (const flask of data.flasks || []) {
    if (flask.taken || !state.explored.has(key(flask.x, flask.y))) continue;
    const cx = ox + (flask.x + 0.5) * tile, cy = oy + (flask.y + 0.5) * tile;
    ctx.save();
    ctx.fillStyle = '#ff9f1c';
    ctx.strokeStyle = '#ffe9a8';
    ctx.lineWidth = 2;
    roundRect(ctx, cx - tile * 0.16, cy - tile * 0.3, tile * 0.32, tile * 0.62, tile * 0.1);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff3c4';
    ctx.fillRect(cx - tile * 0.07, cy - tile * 0.42, tile * 0.14, tile * 0.14);
    ctx.restore();
    drawLabel(ctx, cx, cy - tile * 0.52, tile, 'OIL', '#ffd9a0');
  }
  for (const k of data.keys) {
    if (k.taken || !state.explored.has(key(k.x, k.y))) continue;
    const cx = ox + (k.x + 0.5) * tile, cy = oy + (k.y + 0.5) * tile;
    const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, tile * 0.8);
    glow.addColorStop(0, 'rgba(255,196,77,.75)');
    glow.addColorStop(1, 'rgba(255,196,77,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(cx, cy, tile * 0.8, 0, Math.PI * 2); ctx.fill();
    drawKeyIcon(ctx, cx, cy, tile * 1.05, '#ffd23e');
    drawLabel(ctx, cx, cy - tile * 0.58, tile, 'KEY', '#ffe9a8');
  }
  for (const door of data.doors) {
    if (door.open || !state.explored.has(key(door.x, door.y))) continue;
    drawLabel(ctx, ox + (door.x + 0.5) * tile, oy + (door.y + 0.08) * tile,
      tile, 'LOCKED', '#ffc9a3');
  }
  for (const trap of data.traps) {
    if (trap.sprung || !state.explored.has(key(trap.x, trap.y))) continue;
    drawLabel(ctx, ox + (trap.x + 0.5) * tile, oy + (trap.y + 0.06) * tile,
      tile, 'TRAP', '#ff9aa2');
  }
  // Twin teleport portals, violet twins of the teal exit.
  for (const portal of data.portals || []) {
    if (!state.explored.has(key(portal.x, portal.y))) continue;
    const cx = ox + (portal.x + 0.5) * tile, cy = oy + (portal.y + 0.5) * tile;
    ctx.save();
    const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, tile * 0.95);
    glow.addColorStop(0, 'rgba(196,124,255,.85)');
    glow.addColorStop(1, 'rgba(196,124,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(cx, cy, tile * 0.95, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#d9a7ff';
    ctx.lineWidth = Math.max(2.5, tile * 0.1);
    ctx.beginPath();
    ctx.ellipse(cx, cy, tile * 0.28, tile * 0.4, Math.sin(t / 500) * 0.18, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    drawLabel(ctx, cx, cy - tile * 0.56, tile, 'PORTAL', '#e9ccff');
  }
  // Map scroll pickup.
  if (data.scroll && !data.scroll.taken && state.explored.has(key(data.scroll.x, data.scroll.y))) {
    const cx = ox + (data.scroll.x + 0.5) * tile, cy = oy + (data.scroll.y + 0.5) * tile;
    ctx.save();
    ctx.fillStyle = '#f7e7bd';
    ctx.strokeStyle = '#b98a3e';
    ctx.lineWidth = 2;
    roundRect(ctx, cx - tile * 0.34, cy - tile * 0.22, tile * 0.68, tile * 0.44, tile * 0.12);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#8a5a16';
    ctx.beginPath();
    ctx.moveTo(cx - tile * 0.2, cy - tile * 0.07);
    ctx.lineTo(cx + tile * 0.2, cy - tile * 0.07);
    ctx.moveTo(cx - tile * 0.2, cy + tile * 0.08);
    ctx.lineTo(cx + tile * 0.12, cy + tile * 0.08);
    ctx.stroke();
    ctx.restore();
    drawLabel(ctx, cx, cy - tile * 0.42, tile, 'SCROLL', '#ffe9b0');
  }
  // Sunfruit: eat it and the hunt flips — the Warden flees for 8 seconds.
  if (data.sunfruit && !data.sunfruit.taken && state.explored.has(key(data.sunfruit.x, data.sunfruit.y))) {
    const cx = ox + (data.sunfruit.x + 0.5) * tile;
    const cy = oy + (data.sunfruit.y + 0.5) * tile + Math.sin(t / 320) * tile * 0.05;
    const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, tile * 0.95);
    glow.addColorStop(0, 'rgba(255,210,62,.9)');
    glow.addColorStop(1, 'rgba(255,160,40,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(cx, cy, tile * 0.95, 0, Math.PI * 2); ctx.fill();
    const orb = ctx.createRadialGradient(cx - tile * 0.1, cy - tile * 0.12, 1, cx, cy, tile * 0.3);
    orb.addColorStop(0, '#fff6c9');
    orb.addColorStop(0.55, '#ffd23e');
    orb.addColorStop(1, '#ff8c1a');
    ctx.fillStyle = orb;
    ctx.beginPath(); ctx.arc(cx, cy, tile * 0.27, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#5e9c3f';
    ctx.lineWidth = Math.max(2, tile * 0.06);
    ctx.beginPath();
    ctx.moveTo(cx, cy - tile * 0.26);
    ctx.quadraticCurveTo(cx + tile * 0.16, cy - tile * 0.44, cx + tile * 0.3, cy - tile * 0.38);
    ctx.stroke();
    drawLabel(ctx, cx, cy - tile * 0.55, tile, 'SUNFRUIT', '#ffe9a8');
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
      // Dots only on explored ground: floating over fog reads as off-path.
      if (!state.explored.has(key(x, y))) return;
      const r = tile * (0.13 + 0.04 * Math.sin(t / 160 - i * 0.7));
      ctx.fillStyle = '#fff3c4';
      ctx.beginPath();
      ctx.arc(ox + (x + 0.5) * tile, oy + (y + 0.5) * tile, Math.max(3.4, r * 1.35), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffb703';
      ctx.beginPath();
      ctx.arc(ox + (x + 0.5) * tile, oy + (y + 0.5) * tile, Math.max(2.6, r), 0, Math.PI * 2);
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
  if (state.warden && state.explored.has(key(Math.round(state.warden.x), Math.round(state.warden.y)))) {
    drawWarden(ctx, ox + (state.warden.x + 0.5) * tile, oy + (state.warden.y + 0.5) * tile, tile, t);
  }
  // Best-run ghost: your fastest clear, racing beside you.
  if (state.ghost && state.ghost.length > 4) {
    const idx = Math.min(state.ghost.length - 1, state.steps);
    const [gx, gy] = state.ghost[idx];
    ctx.save();
    ctx.globalAlpha = 0.45;
    drawPlayer(ctx, ox + (gx + 0.5) * tile, oy + (gy + 0.5) * tile, tile,
      state.facing, t, false);
    ctx.restore();
    drawLabel(ctx, ox + (gx + 0.5) * tile, oy + (gy - 0.08) * tile, tile, 'BEST', '#a5f3fc');
  }
  drawPlayer(ctx, ox + (px + 0.5) * tile, oy + (py + 0.5) * tile, tile,
    state.facing, t, state.moving);
  drawLabel(ctx, ox + (px + 0.5) * tile, oy + (py - 0.08) * tile, tile, 'YOU', '#ffffff');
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
  // Ambient fireflies drifting over the explored dark, then a soft vignette:
  // light and depth are what separate a scene from a diagram.
  ctx.save();
  for (let i = 0; i < 26; i++) {
    const fx = ox + (((i * 137.5 + t * 0.008 * (1 + (i % 5))) % (data.cols * tile)) + data.cols * tile) % (data.cols * tile);
    const fy = oy + ((i * 89.3) % (data.rows * tile)) + Math.sin(t / 700 + i * 1.7) * 7;
    const twinkle = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t / 420 + i * 2.3));
    ctx.globalAlpha = twinkle;
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath();
    ctx.arc(fx, fy, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  const vignette = ctx.createRadialGradient(
    canvas.width / 2, canvas.height / 2, canvas.height * 0.34,
    canvas.width / 2, canvas.height / 2, canvas.height * 0.82);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  // Danger vignette: the edges bleed red when the Warden is close.
  const wardenNear = state.warden &&
    Math.hypot(state.warden.x - px, state.warden.y - py) <= 3.2;
  vignette.addColorStop(1, wardenNear
    ? `rgba(190,18,48,${0.34 + 0.14 * Math.sin(t / 180)})`
    : 'rgba(5,3,14,.42)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // Center banner for climax moments — readable even as a thumbnail.
  if (state.banner && state.banner.until > t) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '900 44px system-ui, sans-serif';
    ctx.lineWidth = 9;
    ctx.strokeStyle = 'rgba(8,4,20,.92)';
    const by = canvas.height * 0.42;
    ctx.strokeText(state.banner.text, canvas.width / 2, by);
    ctx.fillStyle = state.banner.color || '#ffe9a8';
    ctx.fillText(state.banner.text, canvas.width / 2, by);
    if (state.banner.sub) {
      ctx.font = '900 30px system-ui, sans-serif';
      ctx.strokeText(state.banner.sub, canvas.width / 2, by + 42);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(state.banner.sub, canvas.width / 2, by + 42);
    }
    ctx.restore();
  }
  // Level banner in the corner of the board.
  ctx.save();
  ctx.font = '900 19px system-ui, sans-serif';
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(8,4,20,.9)';
  const bannerY = oy + data.rows * tile - 10;
  ctx.strokeText(`Level ${data.level} · ${theme.name} · ${data.cols}×${data.rows}`, ox + 8, bannerY);
  ctx.fillStyle = '#ffe9b0';
  ctx.textAlign = 'left';
  ctx.fillText(`Level ${data.level} · ${theme.name} · ${data.cols}×${data.rows}`, ox + 8, bannerY);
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
      if (cell === TILE.WALL) ctx.fillStyle = '#7a63b8';
      else if (cell === TILE.CRACKED) ctx.fillStyle = '#c98f4e';
      else ctx.fillStyle = '#2e2456';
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
  // Warden dot on the map once its tile has been explored.
  if (state.warden && state.explored.has(key(Math.round(state.warden.x), Math.round(state.warden.y)))) {
    ctx.fillStyle = '#ff4d6d';
    ctx.beginPath();
    ctx.arc(ox + (state.warden.x + 0.5) * tile, oy + (state.warden.y + 0.5) * tile,
      tile * 0.48, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.font = '800 16px system-ui, sans-serif';
  ctx.fillStyle = '#e6d9ba';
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
