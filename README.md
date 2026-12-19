# Solmere Skies — Air Rally

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/gboy60134-ai/amber-coast-flight-v2/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/gboy60134-ai/amber-coast-flight-v2/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

An original browser flight game built for the make.fun
[best flight game bounty](https://make.fun/bounty/best-flight-game-20261219-1200).
You fly the little **Kestrel K-9** through three rally sorties — a dawn
coast run, a red-rock canyon thread, and a neon night delivery over a lit
harbour city. Thread every ring in order, watch fuel and hull, beat the
medal times, then land on the Solmere strip.

## Play

Serve `game/` with any static file server and open `index.html`, or simply
open `game/index.html` in a desktop browser. No network, no build step.

- **Arrow keys** bank, climb and dive (mouse drag steers too)
- **W / S** throttle, **Space** boost
- **C** camera (chase / far / cockpit), **P** pause, **R** restart, **M** mute
- Touch pads appear on touch screens

## What's inside

- A hand-rolled 3D projector: shaded terrain mesh, water, canyon walls,
  a night city of lit towers, clouds, contrails and a banking aircraft
  with nav lights, canopy glint and boost glow
- A lit instrument HUD: compass ribbon with heading, speed and altitude
  tapes, vertical-speed readout, artificial horizon, throttle / fuel /
  hull bars, course minimap and a next-ring pointer
- Flight that bites: stall below 55 kt with nose-drop and warble,
  crosswind gusts, fuel burn, hard-landing damage, combo scoring for
  centred rings, gold / silver / bronze medal times
- Generated WebAudio sound: engine hum, wind rush, ring chimes, fanfare

Source is split by job under `game/src/` (`config`, `world`, `render`,
`input`, `audio`, `main`). `main.ts` hands the game in: it copies `game/`
and `screenshots/` to the output directory and writes `dossier.json` with
the kit's `buildDossier`.

## License

MIT — see `LICENSE`.
