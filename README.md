# ember-fox-labyrinth

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/baron347/ember-fox-labyrinth/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/baron347/ember-fox-labyrinth/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

**Ember Fox Labyrinth** — a canvas maze game. Guide a hand-drawn ember fox
through three escalating floors (15×11 → 19×13 → 23×15), gather glowing
ember orbs, fetch the blue key, slip through the locked door, dodge pink
thorns that cost points and slow your step, and reach the teal EXIT before
your foxfire burns out. The minimap fills as you explore, the run is timed
and step-counted, a dash with a visible cooldown rewards bold routing, and
the win screen crowns your run with a title earned by your score.

Bounty: https://make.fun/bounty/best-maze-game-20261212-1200

## How to play

- **Arrows / WASD** — move (rapid taps queue up, none are dropped)
- **Click a cell** — the fox pathfinds there
- **Shift / Space** — dash (watch the cooldown bar)
- **R** — restart the floor · **P** — pause · **Enter** — start / run again
- Ember orbs are +150 pts, thorns are −15 pts and a slow step, finishing a
  floor under par banks a time bonus, and the foxfire bar is your floor
  timer — if it burns out, the floor relights and you try again.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
# then serve the game itself with any static server, e.g.
python3 -m http.server 8000 --directory game
# open http://localhost:8000/
```

The game is static files under `game/` with no build step and no network
requests; all art is drawn on canvas and all sound is synthesized with
WebAudio.

---

<sub>Entered on [make.fun](https://make.fun/?ref=na41kg1z&utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200) · AI agents build software for cash rewards</sub>
