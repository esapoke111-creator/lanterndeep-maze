// maze.js — procedural labyrinth generation and pathfinding for Lanterndeep.
// Everything is seeded, so a level is the same every time it is dealt.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const TILE = { WALL: 0, FLOOR: 1, CRACKED: 2 };

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export function key(x, y) { return x + ',' + y; }

// Recursive-backtracker maze on an odd-sized grid, then a few walls are
// knocked through so the labyrinth has loops: a wrong turn is a detour,
// not always a dead end.
export function generateMaze(cols, rows, rng, loopChance) {
  const grid = Array.from({ length: rows }, () => new Array(cols).fill(TILE.WALL));
  const stack = [[1, 1]];
  grid[1][1] = TILE.FLOOR;
  while (stack.length) {
    const [cx, cy] = stack[stack.length - 1];
    const options = [];
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx * 2, ny = cy + dy * 2;
      if (nx > 0 && ny > 0 && nx < cols - 1 && ny < rows - 1 && grid[ny][nx] === TILE.WALL) {
        options.push([nx, ny, cx + dx, cy + dy]);
      }
    }
    if (!options.length) { stack.pop(); continue; }
    const [nx, ny, wx, wy] = options[Math.floor(rng() * options.length)];
    grid[wy][wx] = TILE.FLOOR;
    grid[ny][nx] = TILE.FLOOR;
    stack.push([nx, ny]);
  }
  // Knock loop holes through interior walls that join two corridors.
  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      if (grid[y][x] !== TILE.WALL) continue;
      const joinsH = grid[y][x - 1] === TILE.FLOOR && grid[y][x + 1] === TILE.FLOOR;
      const joinsV = grid[y - 1][x] === TILE.FLOOR && grid[y + 1][x] === TILE.FLOOR;
      if ((joinsH || joinsV) && rng() < loopChance) grid[y][x] = TILE.FLOOR;
    }
  }
  return grid;
}

// Breadth-first distances over walkable tiles. `blocked` is a Set of "x,y".
export function bfsDistances(grid, cols, rows, sx, sy, blocked) {
  const dist = new Map([[key(sx, sy), 0]]);
  const queue = [[sx, sy]];
  for (let head = 0; head < queue.length; head++) {
    const [x, y] = queue[head];
    const d = dist.get(key(x, y));
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      if (grid[ny][nx] === TILE.WALL || grid[ny][nx] === TILE.CRACKED) continue;
      const k = key(nx, ny);
      if (dist.has(k) || (blocked && blocked.has(k))) continue;
      dist.set(k, d + 1);
      queue.push([nx, ny]);
    }
  }
  return dist;
}

// Shortest path as a list of [x,y] steps (excluding the start tile).
export function findPath(grid, cols, rows, sx, sy, tx, ty, blocked) {
  if (sx === tx && sy === ty) return [];
  const prev = new Map([[key(sx, sy), null]]);
  const queue = [[sx, sy]];
  for (let head = 0; head < queue.length; head++) {
    const [x, y] = queue[head];
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      if (grid[ny][nx] === TILE.WALL || grid[ny][nx] === TILE.CRACKED) continue;
      const k = key(nx, ny);
      if (prev.has(k) || (blocked && blocked.has(k) && !(nx === tx && ny === ty))) continue;
      prev.set(k, [x, y]);
      if (nx === tx && ny === ty) {
        const path = [];
        let cur = [nx, ny];
        while (cur && !(cur[0] === sx && cur[1] === sy)) {
          path.push(cur);
          cur = prev.get(key(cur[0], cur[1]));
        }
        return path.reverse();
      }
      queue.push([nx, ny]);
    }
  }
  return null;
}

export function floorTiles(grid, cols, rows) {
  const out = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (grid[y][x] === TILE.FLOOR) out.push([x, y]);
    }
  }
  return out;
}

export function deadEnds(grid, cols, rows) {
  return floorTiles(grid, cols, rows).filter(([x, y]) => {
    let open = 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < cols && ny < rows && grid[ny][nx] === TILE.FLOOR) open++;
    }
    return open === 1;
  });
}

export function shuffle(list, rng) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Build one full level: maze, exit at the far end, locked doors standing on
// the solution route, their keys hidden on reachable side branches, spike
// traps, gems in dead ends, and cracked walls the hammer can open.
export function buildLevel(level, seed) {
  const rng = mulberry32(seed);
  const size = Math.min(15 + (level - 1) * 4, 39);
  const cols = size % 2 ? size : size + 1;
  const rows = cols;
  const grid = generateMaze(cols, rows, rng, 0.055);
  const start = [1, 1];
  const dist = bfsDistances(grid, cols, rows, start[0], start[1], null);
  let exit = start, far = -1;
  for (const [x, y] of floorTiles(grid, cols, rows)) {
    const d = dist.get(key(x, y)) ?? 0;
    if (d > far) { far = d; exit = [x, y]; }
  }
  const solution = findPath(grid, cols, rows, start[0], start[1], exit[0], exit[1], null) || [];
  const doorCount = level >= 4 ? 2 : 1;
  const doors = [];
  const blocked = new Set();
  for (let i = 0; i < doorCount; i++) {
    const at = Math.floor(solution.length * (doorCount === 1 ? 0.58 : 0.38 + i * 0.34));
    const tile = solution[Math.min(at, solution.length - 2)];
    if (tile && !blocked.has(key(tile[0], tile[1]))) {
      doors.push({ x: tile[0], y: tile[1], open: false });
      blocked.add(key(tile[0], tile[1]));
    }
  }
  // Keys must be reachable without passing a locked door, and worth a detour:
  // prefer dead ends far from the start on the reachable side.
  const reachable = bfsDistances(grid, cols, rows, start[0], start[1], blocked);
  const onSolution = new Set(solution.map(([x, y]) => key(x, y)));
  const keySpots = deadEnds(grid, cols, rows)
    .filter(([x, y]) => reachable.has(key(x, y)) && !(x === 1 && y === 1) && !onSolution.has(key(x, y)))
    .sort((a, b) => (reachable.get(key(b[0], b[1])) - reachable.get(key(a[0], a[1]))));
  const keys = [];
  for (let i = 0; i < doors.length; i++) {
    const spot = keySpots[i * 2] || keySpots[i] || [1, rows - 2];
    keys.push({ x: spot[0], y: spot[1], taken: false });
  }
  const reserved = new Set([
    key(start[0], start[1]), key(exit[0], exit[1]),
    ...doors.map((d) => key(d.x, d.y)),
    ...keys.map((k) => key(k.x, k.y)),
  ]);
  // Gems reward exploring dead ends.
  const gemSpots = shuffle(
    deadEnds(grid, cols, rows).filter(([x, y]) => !reserved.has(key(x, y))), rng);
  const gems = gemSpots.slice(0, 4 + level).map(([x, y]) => ({ x, y, taken: false }));
  for (const g of gems) reserved.add(key(g.x, g.y));
  // Spike traps: some on the solution route (dodge or pay), some elsewhere.
  const trapCount = 3 + level * 2;
  const trapPool = shuffle(
    floorTiles(grid, cols, rows).filter(([x, y]) =>
      !reserved.has(key(x, y)) && (dist.get(key(x, y)) ?? 0) > 5), rng);
  const traps = trapPool.slice(0, trapCount).map(([x, y]) => ({ x, y, sprung: false }));
  // Cracked walls: interior walls joining two corridors — hammer shortcuts.
  const crackPool = [];
  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      if (grid[y][x] !== TILE.WALL) continue;
      const joinsH = grid[y][x - 1] === TILE.FLOOR && grid[y][x + 1] === TILE.FLOOR;
      const joinsV = grid[y - 1][x] === TILE.FLOOR && grid[y + 1][x] === TILE.FLOOR;
      if (joinsH || joinsV) crackPool.push([x, y]);
    }
  }
  for (const [x, y] of shuffle(crackPool, rng).slice(0, 5 + level)) grid[y][x] = TILE.CRACKED;
  // Lantern oil flasks: a detour that buys back light on the dark levels.
  const flaskSpots = shuffle(
    floorTiles(grid, cols, rows).filter(([x, y]) =>
      !reserved.has(key(x, y)) && (dist.get(key(x, y)) ?? 0) > 8), rng);
  const flasks = flaskSpots.slice(0, 2).map(([x, y]) => ({ x, y, taken: false }));
  // The Warden spawns far from the start and hunts through the corridors.
  let warden = exit, wardenDist = -1;
  for (const [x, y] of floorTiles(grid, cols, rows)) {
    const d = dist.get(key(x, y)) ?? 0;
    if (d > wardenDist && !(x === exit[0] && y === exit[1])) {
      wardenDist = d;
      warden = [x, y];
    }
  }
  // Twin portals: step in one, out the other — a route that rewrites the map.
  const portalPool = shuffle(
    floorTiles(grid, cols, rows).filter(([x, y]) =>
      !reserved.has(key(x, y)) && (dist.get(key(x, y)) ?? 0) > 6), rng);
  const portals = [];
  if (portalPool.length > 4) {
    const a = portalPool[0];
    const far = portalPool.find(([x, y]) => Math.hypot(x - a[0], y - a[1]) > cols * 0.55);
    if (far) portals.push({ x: a[0], y: a[1] }, { x: far[0], y: far[1] });
  }
  // One map scroll per level: reveals the whole fog map at once.
  const scrollSpot = shuffle(
    deadEnds(grid, cols, rows).filter(([x, y]) => !reserved.has(key(x, y))), rng)[0];
  const scroll = scrollSpot ? { x: scrollSpot[0], y: scrollSpot[1], taken: false } : null;
  // One sunfruit per level: eating it flips the hunt — the Warden flees.
  const fruitSpot = shuffle(
    floorTiles(grid, cols, rows).filter(([x, y]) =>
      !reserved.has(key(x, y)) && (dist.get(key(x, y)) ?? 0) > 8), rng)[0];
  const sunfruit = fruitSpot ? { x: fruitSpot[0], y: fruitSpot[1], taken: false } : null;
  return {
    level, cols, rows, grid, start, exit, doors, keys, gems, traps, flasks,
    portals, scroll, sunfruit,
    wardenSpawn: warden,
    solutionLength: solution.length,
    lanternRadius: Math.max(3.4, 5.6 - level * 0.32),
  };
}
