// Boot: size the canvas, create the game, apply any screenshot staging
// requested in the URL, and run the animation loop.

import { createGame } from './game.js';
import { applyShotSetup } from './shots.js';

const canvas = document.getElementById('game');
const game = createGame(canvas);
window.emberFoxGame = game;

const shotName = new URLSearchParams(window.location.search).get('shot');
if (shotName) {
  applyShotSetup(game, shotName, performance.now());
}

function animationLoop(nowMs) {
  game.frame(nowMs);
  window.requestAnimationFrame(animationLoop);
}

window.requestAnimationFrame(animationLoop);
