// Screenshot staging: puts the real game into honest mid-run states
// (same totals a player would have at that point) so the cover shot
// shows live gameplay — fox by the teal exit, door open, map filled,
// HUD counting — instead of a static title card.

import { ORB_POINTS } from './config.js';
import { cellKey, pathCells } from './maze.js';
import { burstParticles, revealAround } from './game.js';

function revealAlongRoute(state, cells, radius) {
  for (const cell of cells) revealAround(state, cell.x, cell.y, radius);
}

function placeFox(state, cell, facing) {
  state.fox.cellX = cell.x;
  state.fox.cellY = cell.y;
  state.fox.renderX = cell.x;
  state.fox.renderY = cell.y;
  state.fox.facing = facing;
  state.fox.isMoving = false;
  state.activeMove = null;
  state.inputQueue = [];
}

function facingToward(from, to) {
  return to.x < from.x ? 'left' : 'right';
}

// Cover: floor 2, key fetched, blue door open, two ember orbs banked on
// this floor, fox one step from the glowing teal EXIT.
function stageCoverShot(game, nowMs) {
  const state = game.state;
  game.startRun();
  state.runEmbers = 3;
  state.runSteps = 118;
  state.runSeconds = 64;
  state.score = 3 * ORB_POINTS + 260;
  game.loadFloor(1);
  const route = pathCells(state.maze, state.items.start, state.items.exit) || [];
  revealAlongRoute(state, route, 2);
  state.keyTaken = true;
  state.hasKey = true;
  state.doorOpen = true;
  state.items.orbs.slice(0, 2).forEach((orb) => { orb.taken = true; });
  state.floorEmbers = 2;
  state.runEmbers = 5;
  state.score += 2 * ORB_POINTS;
  state.floorSteps = Math.max(0, route.length - 2);
  state.runSteps += state.floorSteps;
  state.floorSeconds = 38;
  state.runSeconds += state.floorSeconds;
  state.foxfireRemainingSeconds = state.floor.foxfireSeconds - state.floorSeconds;
  const foxCell = route[Math.max(0, route.length - 2)] || state.items.start;
  placeFox(state, foxCell, facingToward(foxCell, state.items.exit));
  revealAround(state, foxCell.x, foxCell.y, 3);
  state.dashReadyAtMs = nowMs + 1300;
  state.bannerText = '';
  state.message = 'Blue door open — the teal EXIT is in sight!';
  state.messageUntilMs = nowMs + 60000;
  burstParticles(state, foxCell.x, foxCell.y, '#ffb02e', 22, nowMs);
  burstParticles(state, state.items.exit.x, state.items.exit.y, '#19d3c5', 18, nowMs);
  route.slice(-6, -1).forEach((cell, index) => {
    state.trail.push({ x: cell.x, y: cell.y, atMs: nowMs - (5 - index) * 90 });
  });
}

// Second shot: floor 1 mid-hunt, one orb banked, fog light enough that
// the whole maze still reads, minimap filling in behind the fox.
function stagePlayShot(game, nowMs) {
  const state = game.state;
  game.startRun();
  const route = pathCells(state.maze, state.items.start, state.items.key) || [];
  const foxIndex = Math.floor(route.length * 0.55);
  revealAlongRoute(state, route.slice(0, foxIndex + 1), 2);
  state.items.orbs[0].taken = true;
  state.floorEmbers = 1;
  state.runEmbers = 1;
  state.score = ORB_POINTS;
  state.floorSteps = foxIndex;
  state.runSteps = foxIndex;
  state.floorSeconds = 19;
  state.runSeconds = 19;
  state.foxfireRemainingSeconds = state.floor.foxfireSeconds - state.floorSeconds;
  const foxCell = route[foxIndex] || state.items.start;
  placeFox(state, foxCell, 'right');
  revealAround(state, foxCell.x, foxCell.y, 3);
  state.bannerText = '';
  state.message = 'Ember orb +150 — now fetch the blue key';
  state.messageUntilMs = nowMs + 60000;
  burstParticles(state, foxCell.x, foxCell.y, '#ffb02e', 20, nowMs);
}

// Win shot: the exact totals of a finished run — every orb from all
// three floors, so the panel and the HUD behind it tell the same story.
function stageWinShot(game, nowMs) {
  const state = game.state;
  game.startRun();
  game.loadFloor(2);
  for (let y = 0; y < state.maze.rows; y += 1) {
    for (let x = 0; x < state.maze.cols; x += 1) {
      state.explored.add(cellKey(x, y));
    }
  }
  state.items.orbs.forEach((orb) => { orb.taken = true; });
  state.keyTaken = true;
  state.hasKey = true;
  state.doorOpen = true;
  state.floorEmbers = 7;
  state.runEmbers = 15;
  state.floorSteps = 132;
  state.runSteps = 342;
  state.floorSeconds = 58;
  state.runSeconds = 154;
  state.score = 3490;
  state.foxfireRemainingSeconds = state.floor.foxfireSeconds - state.floorSeconds;
  placeFox(state, state.items.exit, 'right');
  state.bannerText = '';
  state.message = '';
  state.mode = 'win';
  burstParticles(state, state.items.exit.x, state.items.exit.y, '#19d3c5', 36, nowMs);
  burstParticles(state, state.items.exit.x, state.items.exit.y, '#ffb02e', 24, nowMs);
}

export function applyShotSetup(game, shotName, nowMs) {
  if (shotName === 'cover') stageCoverShot(game, nowMs);
  else if (shotName === 'play') stagePlayShot(game, nowMs);
  else if (shotName === 'win') stageWinShot(game, nowMs);
  // 'title' needs no staging: the fox wanders the live first floor.
}
