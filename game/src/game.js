// Game state and rules for Ember Fox Labyrinth: smooth grid movement
// fed by an input queue (rapid taps are never dropped), click-to-move
// pathfinding, a dash with a visible cooldown, thorns that cost points
// and time, a key that opens the locked door both ways, a foxfire
// countdown per floor, and run totals that accumulate across floors so
// the win screen and the HUD always agree.

import {
  DASH_COOLDOWN_MILLISECONDS,
  DASH_DURATION_MILLISECONDS,
  DASH_STEP_MILLISECONDS,
  FLOORS,
  INPUT_QUEUE_LIMIT,
  ORB_POINTS,
  STEP_MILLISECONDS,
  THORN_SLOW_FACTOR,
  parBonusForSeconds,
  scoreAfterThorn,
  totalEmbersInRun,
} from './config.js';
import {
  DIRECTIONS,
  cellAt,
  cellKey,
  findPath,
  generateMaze,
  placeFloorItems,
} from './maze.js';
import { soundEffects } from './audio.js';
import { TITLE_START_BUTTON, cellFromPoint, drawScene, layoutForFloor } from './render.js';

const KEY_TO_DIRECTION = {
  ArrowUp: 'up',
  ArrowRight: 'right',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  w: 'up',
  d: 'right',
  s: 'down',
  a: 'left',
  W: 'up',
  D: 'right',
  S: 'down',
  A: 'left',
};

export function burstParticles(state, cellX, cellY, color, count, nowMs) {
  for (let index = 0; index < count; index += 1) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 0.6 + Math.random() * 1.5;
    state.particles.push({
      x: cellX + 0.5,
      y: cellY + 0.5,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 0.7,
      atMs: nowMs,
      lifeMs: 480 + Math.random() * 380,
      color,
      size: 3 + Math.random() * 4,
    });
  }
}

export function revealAround(state, centerX, centerY, radius = 3) {
  for (let y = centerY - radius; y <= centerY + radius; y += 1) {
    for (let x = centerX - radius; x <= centerX + radius; x += 1) {
      if (cellAt(state.maze, x, y)) state.explored.add(cellKey(x, y));
    }
  }
}

export function isDoorCell(state, x, y) {
  return state.items.door.x === x && state.items.door.y === y;
}

// The locked door blocks routing only until the fox carries the key;
// with the key in paw, routes may pass through and unlock it on arrival.
export function blockedKeysForRouting(state) {
  if (state.doorOpen || state.hasKey) return new Set();
  return new Set([cellKey(state.items.door.x, state.items.door.y)]);
}

export function createGame(canvas) {
  const context = canvas.getContext('2d');
  const state = {
    mode: 'title',
    paused: false,
    floorIndex: 0,
    floor: FLOORS[0],
    maze: null,
    items: null,
    fox: { cellX: 0, cellY: 0, renderX: 0, renderY: 0, facing: 'right', isMoving: false },
    explored: new Set(),
    hasKey: false,
    keyTaken: false,
    doorOpen: false,
    score: 0,
    runSteps: 0,
    runEmbers: 0,
    runSeconds: 0,
    floorSteps: 0,
    floorEmbers: 0,
    floorSeconds: 0,
    foxfireRemainingSeconds: FLOORS[0].foxfireSeconds,
    dashReadyInMs: 0,
    dashReadyAtMs: 0,
    dashUntilMs: 0,
    inputQueue: [],
    activeMove: null,
    clickTarget: null,
    particles: [],
    trail: [],
    message: '',
    messageUntilMs: 0,
    bannerText: '',
    bannerUntilMs: 0,
    flashUntilMs: 0,
    shakeUntilMs: 0,
    lastFrameMs: 0,
    lastTrailMs: 0,
    layout: null,
  };

  function showMessage(text, nowMs, durationMs = 2200) {
    state.message = text;
    state.messageUntilMs = nowMs + durationMs;
  }

  function showBanner(text, nowMs, durationMs = 1600) {
    state.bannerText = text;
    state.bannerUntilMs = nowMs + durationMs;
  }

  function loadFloor(floorIndex, nowMs) {
    state.floorIndex = floorIndex;
    state.floor = FLOORS[floorIndex];
    state.maze = generateMaze(state.floor.cols, state.floor.rows, state.floor.seed);
    state.items = placeFloorItems(state.maze, state.floor);
    state.fox.cellX = state.items.start.x;
    state.fox.cellY = state.items.start.y;
    state.fox.renderX = state.items.start.x;
    state.fox.renderY = state.items.start.y;
    state.fox.facing = 'right';
    state.fox.isMoving = false;
    state.explored = new Set();
    revealAround(state, state.fox.cellX, state.fox.cellY, 3);
    state.hasKey = false;
    state.keyTaken = false;
    state.doorOpen = false;
    state.floorSteps = 0;
    state.floorEmbers = 0;
    state.floorSeconds = 0;
    state.foxfireRemainingSeconds = state.floor.foxfireSeconds;
    state.inputQueue = [];
    state.activeMove = null;
    state.clickTarget = null;
    state.particles = [];
    state.trail = [];
    state.dashReadyAtMs = 0;
    state.dashUntilMs = 0;
    state.dashReadyInMs = 0;
    state.layout = layoutForFloor(state.maze.cols, state.maze.rows);
    if (state.mode === 'playing') {
      showBanner(`Floor ${floorIndex + 1} · ${state.floor.name}`, nowMs, 1500);
    }
  }

  function startRun(nowMs) {
    state.score = 0;
    state.runSteps = 0;
    state.runEmbers = 0;
    state.runSeconds = 0;
    state.paused = false;
    state.mode = 'playing';
    loadFloor(0, nowMs);
    showMessage('Find the blue key, then reach the teal EXIT!', nowMs, 3200);
  }

  function restartFloor(nowMs, reason) {
    state.runEmbers -= state.floorEmbers;
    state.score = Math.max(0, state.score - state.floorEmbers * ORB_POINTS);
    loadFloor(state.floorIndex, nowMs);
    if (reason) showMessage(reason, nowMs, 3200);
  }

  function queueDirection(directionName) {
    if (state.mode !== 'playing' || state.paused) return;
    if (state.inputQueue.length >= INPUT_QUEUE_LIMIT) return;
    state.inputQueue.push(directionName);
  }

  function planRouteTo(targetX, targetY) {
    return findPath(
      state.maze,
      { x: state.fox.cellX, y: state.fox.cellY },
      { x: targetX, y: targetY },
      blockedKeysForRouting(state),
    );
  }

  function triggerDash(nowMs) {
    if (state.mode !== 'playing' || state.paused) return false;
    if (nowMs < state.dashReadyAtMs) return false;
    state.dashUntilMs = nowMs + DASH_DURATION_MILLISECONDS;
    state.dashReadyAtMs = nowMs + DASH_COOLDOWN_MILLISECONDS;
    state.dashReadyInMs = DASH_COOLDOWN_MILLISECONDS;
    soundEffects.dash();
    burstParticles(state, state.fox.cellX, state.fox.cellY, '#ffb02e', 10, nowMs);
    return true;
  }

  function finishFloor(nowMs) {
    const bonus = parBonusForSeconds(state.floor.parSeconds, state.floorSeconds);
    state.score += bonus;
    burstParticles(state, state.items.exit.x, state.items.exit.y, '#19d3c5', 42, nowMs);
    if (state.floorIndex >= FLOORS.length - 1) {
      state.mode = 'win';
      state.inputQueue = [];
      state.activeMove = null;
      state.fox.isMoving = false;
      soundEffects.win();
      return;
    }
    soundEffects.floorClear();
    const clearedName = state.floor.name;
    loadFloor(state.floorIndex + 1, nowMs);
    showBanner(`${clearedName} clear! Par bonus +${bonus}`, nowMs, 1900);
    showMessage(`Floor ${state.floorIndex + 1} · ${state.floor.name} — foxfire relit`, nowMs, 2800);
  }

  function arriveAtCell(nowMs) {
    const { cellX, cellY } = state.fox;
    revealAround(state, cellX, cellY, 3);
    if (state.mode !== 'playing') return;
    state.floorSteps += 1;
    state.runSteps += 1;

    const orb = state.items.orbs.find(
      (candidate) => !candidate.taken && candidate.x === cellX && candidate.y === cellY,
    );
    if (orb) {
      orb.taken = true;
      state.floorEmbers += 1;
      state.runEmbers += 1;
      state.score += ORB_POINTS;
      burstParticles(state, cellX, cellY, '#ffb02e', 26, nowMs);
      soundEffects.orb();
      showMessage(`Ember orb +${ORB_POINTS}  (${state.runEmbers}/${totalEmbersInRun()} in the run)`, nowMs);
    }

    if (!state.keyTaken && state.items.key.x === cellX && state.items.key.y === cellY) {
      state.keyTaken = true;
      state.hasKey = true;
      burstParticles(state, cellX, cellY, '#7cc7ff', 24, nowMs);
      soundEffects.key();
      showMessage('Blue key in paw — the locked door will open!', nowMs, 3000);
    }

    if (state.items.thornKeys.has(cellKey(cellX, cellY))) {
      state.score = scoreAfterThorn(state.score);
      state.flashUntilMs = nowMs + 300;
      state.shakeUntilMs = nowMs + 260;
      burstParticles(state, cellX, cellY, '#ff5d8f', 16, nowMs);
      soundEffects.thorn();
      showMessage('Thorns! -15 pts and a slow, sore step', nowMs);
    }

    if (state.items.exit.x === cellX && state.items.exit.y === cellY) {
      finishFloor(nowMs);
      return;
    }
    if (!orb) soundEffects.step();
  }

  function tryStartNextStep(nowMs) {
    if (state.activeMove || state.inputQueue.length === 0) return;
    const directionName = state.inputQueue.shift();
    const direction = DIRECTIONS[directionName];
    if (!direction) return;
    if (directionName === 'left' || directionName === 'right') {
      state.fox.facing = directionName;
    }
    const currentCell = cellAt(state.maze, state.fox.cellX, state.fox.cellY);
    const targetX = state.fox.cellX + direction.x;
    const targetY = state.fox.cellY + direction.y;
    if (!currentCell || currentCell.walls[direction.wall] || !cellAt(state.maze, targetX, targetY)) {
      if (state.mode === 'playing') soundEffects.bump();
      return;
    }
    if (isDoorCell(state, targetX, targetY) && !state.doorOpen) {
      if (state.hasKey) {
        state.doorOpen = true;
        burstParticles(state, targetX, targetY, '#7cc7ff', 30, nowMs);
        soundEffects.door();
        showMessage('The blue door swings open — both ways now', nowMs, 3000);
      } else {
        soundEffects.bump();
        showMessage('Locked tight — fetch the blue key first', nowMs, 2600);
        return;
      }
    }
    const dashing = nowMs < state.dashUntilMs;
    let durationMs = dashing ? DASH_STEP_MILLISECONDS : STEP_MILLISECONDS;
    if (state.mode === 'title') durationMs = 185;
    if (state.items.thornKeys.has(cellKey(targetX, targetY))) {
      durationMs *= THORN_SLOW_FACTOR;
    }
    state.activeMove = {
      fromX: state.fox.cellX,
      fromY: state.fox.cellY,
      toX: targetX,
      toY: targetY,
      startedAtMs: nowMs,
      durationMs,
    };
    state.fox.isMoving = true;
  }

  // On the title screen the fox wanders the real first floor by itself,
  // so the labyrinth is alive within the first seconds.
  function updateTitleWander(nowMs) {
    if (state.activeMove || state.inputQueue.length > 0) return;
    const targets = [
      ...state.items.orbs.filter((orb) => !orb.taken),
      state.items.key,
      { x: state.maze.cols - 2, y: 1 },
      { x: 1, y: 1 },
      state.items.start,
    ];
    const target = targets[Math.floor(Math.random() * targets.length)];
    const route = findPath(
      state.maze,
      { x: state.fox.cellX, y: state.fox.cellY },
      target,
      new Set([cellKey(state.items.door.x, state.items.door.y)]),
    );
    if (route && route.length > 0) {
      state.inputQueue.push(...route.slice(0, 14));
    } else {
      state.inputQueue.push('right');
    }
    void nowMs;
  }

  function update(nowMs) {
    const dtMs = state.lastFrameMs === 0 ? 16 : Math.min(100, nowMs - state.lastFrameMs);
    state.lastFrameMs = nowMs;
    state.dashReadyInMs = Math.max(0, state.dashReadyAtMs - nowMs);
    state.particles = state.particles.filter(
      (particle) => nowMs - particle.atMs <= particle.lifeMs,
    );
    state.trail = state.trail.filter((dot) => nowMs - dot.atMs <= 700);
    if (state.paused) return;

    if (state.mode === 'title') {
      updateTitleWander(nowMs);
    } else if (state.mode === 'playing') {
      state.floorSeconds += dtMs / 1000;
      state.runSeconds += dtMs / 1000;
      state.foxfireRemainingSeconds -= dtMs / 1000;
      if (state.foxfireRemainingSeconds <= 0) {
        soundEffects.foxfireOut();
        restartFloor(nowMs, 'Your foxfire faded — the floor relights. Run totals kept.');
        showBanner('Foxfire faded!', nowMs, 1600);
        return;
      }
      if (!state.activeMove && state.inputQueue.length === 0 && state.clickTarget) {
        const route = planRouteTo(state.clickTarget.x, state.clickTarget.y);
        state.clickTarget = null;
        if (route) state.inputQueue.push(...route.slice(0, INPUT_QUEUE_LIMIT));
      }
    }

    tryStartNextStep(nowMs);
    if (state.activeMove) {
      const move = state.activeMove;
      const progress = Math.min(1, (nowMs - move.startedAtMs) / move.durationMs);
      state.fox.renderX = move.fromX + (move.toX - move.fromX) * progress;
      state.fox.renderY = move.fromY + (move.toY - move.fromY) * progress;
      if (nowMs - state.lastTrailMs > 55) {
        state.lastTrailMs = nowMs;
        state.trail.push({ x: state.fox.renderX, y: state.fox.renderY, atMs: nowMs });
      }
      if (progress >= 1) {
        state.fox.cellX = move.toX;
        state.fox.cellY = move.toY;
        state.fox.renderX = move.toX;
        state.fox.renderY = move.toY;
        state.activeMove = null;
        state.fox.isMoving = false;
        arriveAtCell(nowMs);
      }
    }
  }

  function frame(nowMs) {
    update(nowMs);
    state.layout = drawScene(context, state, nowMs);
  }

  function handleKeyDown(event) {
    const nowMs = performance.now();
    if (event.key === 'Enter') {
      if (state.mode === 'title' || state.mode === 'win') startRun(nowMs);
      return;
    }
    if (event.key === 'p' || event.key === 'P' || event.key === 'Escape') {
      if (state.mode === 'playing') state.paused = !state.paused;
      return;
    }
    if ((event.key === 'r' || event.key === 'R') && state.mode === 'playing') {
      restartFloor(nowMs, 'Floor restarted — ember orbs on this floor reset.');
      return;
    }
    if (event.key === 'Shift' || event.key === ' ') {
      event.preventDefault();
      triggerDash(nowMs);
      return;
    }
    const directionName = KEY_TO_DIRECTION[event.key];
    if (directionName) {
      event.preventDefault();
      queueDirection(directionName);
    }
  }

  function handleClick(event) {
    const nowMs = performance.now();
    const rect = canvas.getBoundingClientRect();
    const pointX = ((event.clientX - rect.left) / rect.width) * canvas.width;
    const pointY = ((event.clientY - rect.top) / rect.height) * canvas.height;
    if (state.mode === 'title') {
      const button = TITLE_START_BUTTON;
      const insideButton =
        pointX >= button.x && pointX <= button.x + button.width &&
        pointY >= button.y && pointY <= button.y + button.height;
      if (insideButton) startRun(nowMs);
      return;
    }
    if (state.mode === 'win') {
      startRun(nowMs);
      return;
    }
    if (state.mode !== 'playing' || state.paused) return;
    const layout = state.layout || layoutForFloor(state.maze.cols, state.maze.rows);
    const cell = cellFromPoint(layout, pointX, pointY, state.maze.cols, state.maze.rows);
    if (cell) {
      state.inputQueue = [];
      state.clickTarget = cell;
    }
  }

  function snapshot() {
    return {
      mode: state.mode,
      paused: state.paused,
      floorIndex: state.floorIndex,
      floorName: state.floor.name,
      fox: { x: state.fox.cellX, y: state.fox.cellY, isMoving: state.fox.isMoving },
      score: state.score,
      runSteps: state.runSteps,
      floorSteps: state.floorSteps,
      runEmbers: state.runEmbers,
      floorEmbers: state.floorEmbers,
      totalEmbers: totalEmbersInRun(),
      runSeconds: state.runSeconds,
      floorSeconds: state.floorSeconds,
      foxfireRemainingSeconds: state.foxfireRemainingSeconds,
      hasKey: state.hasKey,
      keyTaken: state.keyTaken,
      doorOpen: state.doorOpen,
      dashReadyInMs: state.dashReadyInMs,
      queueLength: state.inputQueue.length,
      exploredCount: state.explored.size,
      start: state.items.start,
      exit: state.items.exit,
      door: state.items.door,
      key: state.items.key,
      orbs: state.items.orbs.map((orb) => ({ x: orb.x, y: orb.y, taken: orb.taken })),
      thorns: [...state.items.thornKeys].map((key) => {
        const [x, y] = key.split(',').map(Number);
        return { x, y };
      }),
    };
  }

  window.addEventListener('keydown', handleKeyDown);
  canvas.addEventListener('click', handleClick);

  loadFloor(0, performance.now());
  state.mode = 'title';

  return {
    state,
    frame,
    startRun: () => startRun(performance.now()),
    queueDirection,
    triggerDash: () => triggerDash(performance.now()),
    planRouteTo,
    loadFloor: (floorIndex) => loadFloor(floorIndex, performance.now()),
    snapshot,
  };
}
