# FIRELINE — Volcano Water Run

[![make.fun · best-flight-game-20261126-0057](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/LecialiArthelais/makefun-flight-game-20261126/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/LecialiArthelais/makefun-flight-game-20261126/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)

Fly the **Tirta-7** twin-prop water bomber over a volcanic archipelago at golden hour. Scoop water from the crater lake, douse the fire fronts spreading toward the village, and land on the grass strip to refuel — before the village burns.

![FIRELINE](screenshots/1-title.jpg)

## Play

Open `game/index.html` in desktop Chrome (or `node serve.ts` → http://localhost:8080). No network, no build step — static files only.

| Control | Action |
|---|---|
| `W` / `S` or `↑` / `↓` | Pitch up / down |
| `A` / `D` or `←` / `→` | Bank left / right (banking turns the plane) |
| `Shift` / `Ctrl` | Throttle up / down |
| `Space` or quick click | Drop water |
| Mouse (hold) | Steer toward the cursor |
| `C` | Chase / cockpit camera |
| `P` / `Esc` | Pause · `R` restart · `M` mute |

## The sortie

1. **SCOOP** — fly low and slow over the lake or the sea to fill the tank.
2. **DOUSE** — drop water on the fire fronts. Low, centred drops score **DIRECT HIT +250**.
3. **LAND** — touch down gently on the strip to refuel. Rough landings damage the hull.

Five waves. Fires spread toward the village and the crosswind grows every wave. After wave 5, land on the strip to seal the victory — **ISLAND SAVED**.

## Tech

Vanilla JavaScript + Canvas 2D (2.5D pseudo-3D, no engine, no library). Seeded RNG and a fixed 1/60 s timestep: the same seed always flies the same sortie. Synthesised WebAudio (engine, wind, splash, crackle, chimes, music) — no audio files. Deterministic screenshots via `?shot=title|flight|drop|landing&seed=N`.

- `game/src/main.js` — boot, fixed-step loop, state machine, `?shot=` staging
- `game/src/config.js` — tuning, palette, constants
- `game/src/terrain.js` — volcanic archipelago heightfield + low-poly mesh
- `game/src/flight.js` — arcade flight model, stall, scoop, landing, crash
- `game/src/fire.js` — fire-front FSM: spread, drift, douse
- `game/src/missions.js` — objectives, waves, scoring, victory / defeat
- `game/src/render.js` — sky, terrain, plane, fires, rings, strip
- `game/src/hud.js` — HUD, lit instruments, compass tape, minimap, screens
- `game/src/particles.js` — splash, spray, smoke, embers, trauma shake
- `game/src/audio.js` — WebAudio buses, SFX, adaptive music
- `game/src/input.js` — keyboard + mouse-steer + clickable buttons
- `game/src/shots.js` — staging + autopilot for screenshots
- `game/src/random.js` — seeded RNG

## Entry

Built for the make.fun bounty **best-flight-game-20261126-0057** ("Make the best flight game", $500 pool). `main.ts` (Node 22, stdlib only) hands the game in: it copies `game/` + `screenshots/` to `/output` and writes `dossier.json` via `vendor/makefun-game.ts`.

## License

MIT — see [LICENSE](LICENSE).
