# Lanterndeep — a maze of keys, traps and fog

[![make.fun bounty](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/esapoke111-creator/lanterndeep-maze/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/esapoke111-creator/lanterndeep-maze/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)

Entered in the [make.fun "Make the best maze game" bounty](https://make.fun/bounty/best-maze-game-20261212-1200) — see [make.fun](https://make.fun) for the competition.

You are a lantern-bearer lost in a procedural labyrinth. Find the brass key
hidden in a dead end, open the locked wooden door, and reach the glowing
EXIT portal — while the fog-of-war map fills in as you explore and every run
is timed and counted, step by step.

## How to play

Open `game/index.html` in a desktop browser. No build step, no network:
every file the game loads lives under `game/`.

- **WASD / arrow keys** — move one tile per step
- **Mouse click** — walk to any corridor tile you have a route to
- **C** — compass ping: a golden trail to the key or the exit (3 per level)
- **H** — hammer: smash a cracked wall into a shortcut (1 per level)
- **R** — restart the level · **M** — mute

## What makes it deep

- **Seeded procedural mazes** that grow from 15×15 to 39×39, with loops so a
  wrong turn is a detour, not always a dead end.
- **Keys and locked doors** standing on the solution route; from level 4,
  two doors guard the way out.
- **Spike traps** that steal 5 seconds and 75 points — a wrong turn costs.
- **The Warden**, a rose-red spectre that hunts you through the corridors
  (one step for every two of yours); caught, you lose 10 seconds.
- **Lantern oil flasks** that widen your light when the deep levels dim.
- **Twin teleport portals** and a **map scroll** that charts the whole
  labyrinth — tools that rewrite your route.
- A **sunfruit** in every level: eat it and the hunt flips — the Warden
  flees your light for 8 seconds, and banishing it pays +300.
- **Combo chain** up to ×8 and **near-miss** bonuses for slipping past the
  Warden at arm's length, plus a **daily descent** seed shared by everyone.
- **Dash** (Space) to lunge three tiles, a **time-trial par bar**, and an
  **expedition progress** panel: level select, star ratings and best times
  kept between runs.
- **Gems in dead ends** (+150) for players who explore instead of rushing.
- **Tools that change the route**: the compass reveals a golden path, the
  hammer breaks cracked walls into shortcuts.
- **A lantern that burns lower** every level, shrinking your lit radius
  while the explored map stays dimly visible.
- **Timed, counted runs**: big HUD timer and step counter, par-based step
  and time bonuses, and a persistent best score.
- **Procedural WebAudio** — footsteps, key chimes, door creaks, trap snaps,
  a win arpeggio and a low cave drone. No audio files.
- **Five themed depths**: Ember Halls, Mossdeep, Frostvault, Violet Warren,
  Ashen Deep.

## Source layout

- `game/index.html` — page, HUD, minimap panel and controls
- `game/style.css` — layout and theme
- `game/src/maze.js` — seeded maze generation, BFS pathfinding, level builder
- `game/src/render.js` — lantern-lit board and fog-of-war minimap drawing
- `game/src/audio.js` — synthesised WebAudio sound effects and ambience
- `game/src/main.js` — game state, input, scoring and the run loop
- `main.ts` — hand-in program: copies `game/` + `screenshots/` to `/output`
  and writes `dossier.json` via `vendor/makefun-game.ts`

## License

MIT — see `LICENSE`.
