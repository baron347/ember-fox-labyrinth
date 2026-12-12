// Canvas rendering for Ember Fox Labyrinth. Everything is drawn by hand:
// brick-textured walls, a big haloed fox with a wagging tail, glowing
// ember orbs, a teal exit portal, light fog over unexplored cells, a
// filling minimap, and a HUD that always shows run totals.

import {
  COLORS,
  FOG_ALPHA,
  dashRechargeFraction,
  formatClock,
  foxfireFraction,
  parBonusForSeconds,
  titleForScore,
  totalEmbersInRun,
} from './config.js';
import { cellKey } from './maze.js';

export const CANVAS_WIDTH = 1280;
export const CANVAS_HEIGHT = 720;
export const TITLE_START_BUTTON = { x: 104, y: 492, width: 300, height: 58 };

const MAZE_AREA = { x: 28, y: 88, width: 848, height: 604 };
const SIDE_PANEL = { x: 896, y: 88, width: 368, height: 604 };

export function layoutForFloor(cols, rows) {
  const tile = Math.min(MAZE_AREA.width / cols, MAZE_AREA.height / rows, 54);
  const width = tile * cols;
  const height = tile * rows;
  return {
    tile,
    width,
    height,
    originX: MAZE_AREA.x + (MAZE_AREA.width - width) / 2,
    originY: MAZE_AREA.y + (MAZE_AREA.height - height) / 2,
  };
}

export function cellCenter(layout, cellX, cellY) {
  return {
    x: layout.originX + (cellX + 0.5) * layout.tile,
    y: layout.originY + (cellY + 0.5) * layout.tile,
  };
}

export function cellFromPoint(layout, pointX, pointY, cols, rows) {
  const cellX = Math.floor((pointX - layout.originX) / layout.tile);
  const cellY = Math.floor((pointY - layout.originY) / layout.tile);
  if (cellX < 0 || cellY < 0 || cellX >= cols || cellY >= rows) return null;
  return { x: cellX, y: cellY };
}

function roundedRectPath(context, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.lineTo(x + width - r, y);
  context.arcTo(x + width, y, x + width, y + r, r);
  context.lineTo(x + width, y + height - r);
  context.arcTo(x + width, y + height, x + width - r, y + height, r);
  context.lineTo(x + r, y + height);
  context.arcTo(x, y + height, x, y + height - r, r);
  context.lineTo(x, y + r);
  context.arcTo(x, y, x + r, y, r);
  context.closePath();
}

function drawPanel(context, x, y, width, height, fill) {
  roundedRectPath(context, x, y, width, height, 14);
  context.fillStyle = fill;
  context.fill();
  context.strokeStyle = COLORS.panelEdge;
  context.lineWidth = 2;
  context.stroke();
}

function drawBackdrop(context) {
  const gradient = context.createRadialGradient(520, 330, 120, 640, 360, 900);
  gradient.addColorStop(0, '#3a1e0c');
  gradient.addColorStop(0.55, '#2a1508');
  gradient.addColorStop(1, COLORS.backdrop);
  context.fillStyle = gradient;
  context.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
}

function drawFloorTiles(context, state, layout) {
  const { maze, explored } = state;
  for (let y = 0; y < maze.rows; y += 1) {
    for (let x = 0; x < maze.cols; x += 1) {
      const isExplored = explored.has(cellKey(x, y));
      const checker = (x + y) % 2 === 0;
      context.fillStyle = isExplored
        ? (checker ? COLORS.floorExploredA : COLORS.floorExploredB)
        : (checker ? COLORS.floorA : COLORS.floorB);
      context.fillRect(
        layout.originX + x * layout.tile,
        layout.originY + y * layout.tile,
        layout.tile + 1,
        layout.tile + 1,
      );
    }
  }
}

// One brick wall segment: body, lit top bevel, shadowed base, mortar ticks.
function drawWallSegment(context, x, y, width, height, horizontal) {
  context.fillStyle = COLORS.wallDark;
  context.fillRect(x, y + height * 0.55, width, height * 0.45);
  context.fillStyle = COLORS.wall;
  context.fillRect(x, y, width, height * 0.72);
  context.fillStyle = COLORS.wallLight;
  if (horizontal) {
    context.fillRect(x, y, width, Math.max(2, height * 0.22));
  } else {
    context.fillRect(x, y, Math.max(2, width * 0.22), height);
  }
  context.fillStyle = COLORS.wallMortar;
  const length = horizontal ? width : height;
  const tickEvery = Math.max(10, length / 3);
  for (let offset = tickEvery; offset < length - 2; offset += tickEvery) {
    if (horizontal) {
      context.fillRect(x + offset, y + 1, 2, height - 2);
    } else {
      context.fillRect(x + 1, y + offset, width - 2, 2);
    }
  }
}

function drawWalls(context, state, layout) {
  const { maze } = state;
  const thickness = layout.tile * 0.26;
  const half = thickness / 2;
  for (let y = 0; y < maze.rows; y += 1) {
    for (let x = 0; x < maze.cols; x += 1) {
      const cell = maze.cells[y][x];
      const left = layout.originX + x * layout.tile;
      const top = layout.originY + y * layout.tile;
      if (cell.walls.n) {
        drawWallSegment(context, left - half, top - half, layout.tile + thickness, thickness, true);
      }
      if (cell.walls.w) {
        drawWallSegment(context, left - half, top - half, thickness, layout.tile + thickness, false);
      }
      if (x === maze.cols - 1 && cell.walls.e) {
        drawWallSegment(context, left + layout.tile - half, top - half, thickness, layout.tile + thickness, false);
      }
      if (y === maze.rows - 1 && cell.walls.s) {
        drawWallSegment(context, left - half, top + layout.tile - half, layout.tile + thickness, thickness, true);
      }
    }
  }
}

function drawThorns(context, state, layout, nowMs) {
  const tile = layout.tile;
  for (const key of state.items.thornKeys) {
    const [x, y] = key.split(',').map(Number);
    const center = cellCenter(layout, x, y);
    context.fillStyle = 'rgba(90, 16, 44, 0.65)';
    context.beginPath();
    context.ellipse(center.x, center.y + tile * 0.18, tile * 0.38, tile * 0.2, 0, 0, Math.PI * 2);
    context.fill();
    const sway = Math.sin(nowMs / 420 + x * 1.7 + y) * tile * 0.02;
    for (let spike = -2; spike <= 2; spike += 1) {
      const baseX = center.x + spike * tile * 0.16;
      const height = tile * (0.42 - Math.abs(spike) * 0.07);
      context.fillStyle = spike % 2 === 0 ? COLORS.thorn : COLORS.thornDark;
      context.beginPath();
      context.moveTo(baseX - tile * 0.075, center.y + tile * 0.3);
      context.lineTo(baseX + sway, center.y + tile * 0.3 - height);
      context.lineTo(baseX + tile * 0.075, center.y + tile * 0.3);
      context.closePath();
      context.fill();
    }
  }
}

function drawOrb(context, center, tile, nowMs, phase) {
  const pulse = 1 + Math.sin(nowMs / 300 + phase) * 0.12;
  const haloRadius = tile * 0.36 * pulse;
  const halo = context.createRadialGradient(center.x, center.y, 1, center.x, center.y, haloRadius);
  halo.addColorStop(0, 'rgba(255, 190, 70, 0.75)');
  halo.addColorStop(0.55, 'rgba(255, 140, 40, 0.28)');
  halo.addColorStop(1, 'rgba(255, 120, 30, 0)');
  context.fillStyle = halo;
  context.beginPath();
  context.arc(center.x, center.y, haloRadius, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = COLORS.ember;
  context.beginPath();
  context.arc(center.x, center.y, tile * 0.16 * pulse, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = COLORS.emberCore;
  context.beginPath();
  context.arc(center.x - tile * 0.04, center.y - tile * 0.05, tile * 0.075 * pulse, 0, Math.PI * 2);
  context.fill();
}

function drawOrbs(context, state, layout, nowMs) {
  state.items.orbs.forEach((orb, index) => {
    if (orb.taken) return;
    const center = cellCenter(layout, orb.x, orb.y);
    const bob = Math.sin(nowMs / 380 + index * 1.9) * layout.tile * 0.05;
    drawOrb(context, { x: center.x, y: center.y + bob }, layout.tile, nowMs, index * 1.9);
  });
}

function drawKey(context, state, layout, nowMs) {
  if (state.keyTaken) return;
  const tile = layout.tile;
  const center = cellCenter(layout, state.items.key.x, state.items.key.y);
  const bob = Math.sin(nowMs / 340) * tile * 0.05;
  const halo = context.createRadialGradient(center.x, center.y + bob, 1, center.x, center.y + bob, tile * 0.42);
  halo.addColorStop(0, 'rgba(124, 199, 255, 0.55)');
  halo.addColorStop(1, 'rgba(124, 199, 255, 0)');
  context.fillStyle = halo;
  context.beginPath();
  context.arc(center.x, center.y + bob, tile * 0.42, 0, Math.PI * 2);
  context.fill();
  context.strokeStyle = COLORS.keyBlue;
  context.lineWidth = Math.max(3, tile * 0.09);
  context.beginPath();
  context.arc(center.x - tile * 0.14, center.y + bob - tile * 0.1, tile * 0.15, 0, Math.PI * 2);
  context.stroke();
  context.beginPath();
  context.moveTo(center.x - tile * 0.03, center.y + bob);
  context.lineTo(center.x + tile * 0.26, center.y + bob + tile * 0.24);
  context.moveTo(center.x + tile * 0.14, center.y + bob + tile * 0.12);
  context.lineTo(center.x + tile * 0.26, center.y + bob + tile * 0.04);
  context.moveTo(center.x + tile * 0.22, center.y + bob + tile * 0.2);
  context.lineTo(center.x + tile * 0.34, center.y + bob + tile * 0.12);
  context.stroke();
}

function drawDoor(context, state, layout) {
  const tile = layout.tile;
  const center = cellCenter(layout, state.items.door.x, state.items.door.y);
  const x = center.x - tile * 0.42;
  const y = center.y - tile * 0.46;
  const width = tile * 0.84;
  const height = tile * 0.92;
  if (state.doorOpen) {
    context.fillStyle = 'rgba(63, 116, 173, 0.35)';
    context.fillRect(x, y, tile * 0.14, height);
    context.fillRect(x + width - tile * 0.14, y, tile * 0.14, height);
    context.fillStyle = 'rgba(124, 199, 255, 0.8)';
    context.font = `bold ${Math.max(10, tile * 0.26)}px system-ui, sans-serif`;
    context.textAlign = 'center';
    context.fillText('OPEN', center.x, y - tile * 0.08);
    return;
  }
  roundedRectPath(context, x, y, width, height, tile * 0.1);
  context.fillStyle = COLORS.doorDark;
  context.fill();
  context.strokeStyle = COLORS.keyBlue;
  context.lineWidth = Math.max(2, tile * 0.06);
  context.stroke();
  context.fillStyle = COLORS.doorBlue;
  for (let bar = 0; bar < 4; bar += 1) {
    context.fillRect(x + width * (0.14 + bar * 0.24), y + tile * 0.08, tile * 0.09, height - tile * 0.16);
  }
  context.fillStyle = COLORS.keyBlue;
  context.beginPath();
  context.arc(center.x, center.y, tile * 0.17, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = COLORS.doorDark;
  context.beginPath();
  context.arc(center.x, center.y - tile * 0.03, tile * 0.07, 0, Math.PI * 2);
  context.fill();
  context.fillRect(center.x - tile * 0.035, center.y, tile * 0.07, tile * 0.12);
  context.fillStyle = '#dff2ff';
  context.font = `bold ${Math.max(10, tile * 0.26)}px system-ui, sans-serif`;
  context.textAlign = 'center';
  context.fillText('LOCKED', center.x, y - tile * 0.08);
}

// The exit is the only teal glow in the game, drawn over the fog so the
// way out always reads at a glance, with its label under the portal.
function drawExit(context, state, layout, nowMs) {
  const tile = layout.tile;
  const center = cellCenter(layout, state.items.exit.x, state.items.exit.y);
  const pulse = 1 + Math.sin(nowMs / 360) * 0.1;
  const haloRadius = tile * 0.85 * pulse;
  const halo = context.createRadialGradient(center.x, center.y, 2, center.x, center.y, haloRadius);
  halo.addColorStop(0, 'rgba(25, 211, 197, 0.8)');
  halo.addColorStop(0.55, 'rgba(25, 211, 197, 0.3)');
  halo.addColorStop(1, 'rgba(25, 211, 197, 0)');
  context.fillStyle = halo;
  context.beginPath();
  context.arc(center.x, center.y, haloRadius, 0, Math.PI * 2);
  context.fill();
  roundedRectPath(
    context,
    center.x - tile * 0.4,
    center.y - tile * 0.46,
    tile * 0.8,
    tile * 0.92,
    tile * 0.34,
  );
  context.fillStyle = COLORS.exitTealDark;
  context.fill();
  context.strokeStyle = COLORS.exitTeal;
  context.lineWidth = Math.max(3, tile * 0.09);
  context.stroke();
  context.strokeStyle = 'rgba(220, 255, 250, 0.9)';
  context.lineWidth = Math.max(2, tile * 0.06);
  for (let chevron = 0; chevron < 2; chevron += 1) {
    const chevronY = center.y - tile * 0.18 + chevron * tile * 0.26;
    context.beginPath();
    context.moveTo(center.x - tile * 0.18, chevronY);
    context.lineTo(center.x, chevronY - tile * 0.14);
    context.lineTo(center.x + tile * 0.18, chevronY);
    context.stroke();
  }
  context.fillStyle = '#eafffb';
  context.font = `900 ${Math.max(13, tile * 0.34)}px system-ui, sans-serif`;
  context.textAlign = 'center';
  context.shadowColor = 'rgba(0, 60, 55, 0.9)';
  context.shadowBlur = 6;
  context.fillText('EXIT', center.x, center.y + tile * 0.72);
  context.shadowBlur = 0;
}

function drawFog(context, state, layout) {
  const { maze, explored } = state;
  context.fillStyle = `rgba(16, 7, 3, ${FOG_ALPHA})`;
  for (let y = 0; y < maze.rows; y += 1) {
    for (let x = 0; x < maze.cols; x += 1) {
      if (explored.has(cellKey(x, y))) continue;
      context.fillRect(
        layout.originX + x * layout.tile,
        layout.originY + y * layout.tile,
        layout.tile + 1,
        layout.tile + 1,
      );
    }
  }
}

function drawTrailAndParticles(context, state, layout, nowMs) {
  for (const dot of state.trail) {
    const age = (nowMs - dot.atMs) / 700;
    if (age >= 1) continue;
    const center = cellCenter(layout, dot.x, dot.y);
    context.fillStyle = `rgba(255, 150, 50, ${(1 - age) * 0.5})`;
    context.beginPath();
    context.arc(center.x, center.y, layout.tile * 0.12 * (1 - age * 0.6), 0, Math.PI * 2);
    context.fill();
  }
  for (const particle of state.particles) {
    const ageMs = nowMs - particle.atMs;
    if (ageMs > particle.lifeMs) continue;
    const progress = ageMs / particle.lifeMs;
    const px = layout.originX + (particle.x + particle.vx * progress) * layout.tile;
    const py = layout.originY + (particle.y + particle.vy * progress + progress * progress * 0.6) * layout.tile;
    context.globalAlpha = 1 - progress;
    context.fillStyle = particle.color;
    context.beginPath();
    context.arc(px, py, particle.size * (1 - progress * 0.5), 0, Math.PI * 2);
    context.fill();
  }
  context.globalAlpha = 1;
}

// The fox: big body, cream belly and snout, dark-tipped ears, and a
// wagging tail with a cream tip, wrapped in a warm ember halo.
export function drawFox(context, center, tile, facing, nowMs, isMoving) {
  const flip = facing === 'left' ? -1 : 1;
  const bob = isMoving ? Math.abs(Math.sin(nowMs / 90)) * tile * 0.05 : Math.sin(nowMs / 500) * tile * 0.02;
  const wag = Math.sin(nowMs / 170) * tile * 0.09;
  const halo = context.createRadialGradient(center.x, center.y, 2, center.x, center.y, tile * 0.62);
  halo.addColorStop(0, 'rgba(255, 160, 60, 0.45)');
  halo.addColorStop(1, 'rgba(255, 120, 30, 0)');
  context.fillStyle = halo;
  context.beginPath();
  context.arc(center.x, center.y, tile * 0.62, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = 'rgba(0, 0, 0, 0.35)';
  context.beginPath();
  context.ellipse(center.x, center.y + tile * 0.34, tile * 0.34, tile * 0.11, 0, 0, Math.PI * 2);
  context.fill();

  context.save();
  context.translate(center.x, center.y - bob);
  context.scale(flip, 1);
  // Tail sweeping behind, cream tip.
  context.fillStyle = COLORS.foxDark;
  context.beginPath();
  context.moveTo(-tile * 0.18, tile * 0.08);
  context.quadraticCurveTo(-tile * 0.62, -tile * 0.28 + wag, -tile * 0.52, tile * 0.16 + wag);
  context.quadraticCurveTo(-tile * 0.34, tile * 0.3, -tile * 0.12, tile * 0.22);
  context.closePath();
  context.fill();
  context.fillStyle = COLORS.foxCream;
  context.beginPath();
  context.ellipse(-tile * 0.52, tile * 0.1 + wag, tile * 0.13, tile * 0.17, 0.5, 0, Math.PI * 2);
  context.fill();
  // Legs.
  context.fillStyle = COLORS.foxDark;
  const legSwing = isMoving ? Math.sin(nowMs / 90) * tile * 0.07 : 0;
  context.fillRect(-tile * 0.2 + legSwing, tile * 0.2, tile * 0.11, tile * 0.18);
  context.fillRect(tile * 0.1 - legSwing, tile * 0.2, tile * 0.11, tile * 0.18);
  // Body and belly.
  context.fillStyle = COLORS.foxOrange;
  context.beginPath();
  context.ellipse(0, tile * 0.05, tile * 0.34, tile * 0.27, 0, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = COLORS.foxCream;
  context.beginPath();
  context.ellipse(tile * 0.08, tile * 0.16, tile * 0.2, tile * 0.15, 0, 0, Math.PI * 2);
  context.fill();
  // Head, ears, snout, eye.
  const headX = tile * 0.3;
  const headY = -tile * 0.18;
  context.fillStyle = COLORS.foxOrange;
  context.beginPath();
  context.moveTo(headX - tile * 0.16, headY - tile * 0.1);
  context.lineTo(headX - tile * 0.2, headY - tile * 0.42);
  context.lineTo(headX - tile * 0.02, headY - tile * 0.2);
  context.closePath();
  context.fill();
  context.beginPath();
  context.moveTo(headX + tile * 0.04, headY - tile * 0.16);
  context.lineTo(headX + tile * 0.14, headY - tile * 0.44);
  context.lineTo(headX + tile * 0.22, headY - tile * 0.12);
  context.closePath();
  context.fill();
  context.fillStyle = COLORS.ink;
  context.beginPath();
  context.moveTo(headX - tile * 0.2, headY - tile * 0.42);
  context.lineTo(headX - tile * 0.13, headY - tile * 0.26);
  context.lineTo(headX - tile * 0.07, headY - tile * 0.3);
  context.closePath();
  context.fill();
  context.fillStyle = COLORS.foxOrange;
  context.beginPath();
  context.arc(headX, headY, tile * 0.24, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = COLORS.foxCream;
  context.beginPath();
  context.moveTo(headX + tile * 0.08, headY + tile * 0.02);
  context.lineTo(headX + tile * 0.38, headY + tile * 0.14);
  context.lineTo(headX + tile * 0.06, headY + tile * 0.2);
  context.closePath();
  context.fill();
  context.fillStyle = COLORS.ink;
  context.beginPath();
  context.arc(headX + tile * 0.36, headY + tile * 0.13, tile * 0.045, 0, Math.PI * 2);
  context.fill();
  context.beginPath();
  context.arc(headX + tile * 0.1, headY - tile * 0.05, tile * 0.045, 0, Math.PI * 2);
  context.fill();
  context.restore();
}

function drawBar(context, x, y, width, fraction, color, label, valueText) {
  context.fillStyle = COLORS.parchment;
  context.font = 'bold 15px system-ui, sans-serif';
  context.textAlign = 'left';
  context.fillText(label, x, y - 7);
  context.textAlign = 'right';
  context.fillText(valueText, x + width, y - 7);
  roundedRectPath(context, x, y, width, 16, 8);
  context.fillStyle = 'rgba(0, 0, 0, 0.45)';
  context.fill();
  if (fraction > 0) {
    roundedRectPath(context, x, y, Math.max(16, width * fraction), 16, 8);
    context.fillStyle = color;
    context.fill();
  }
  roundedRectPath(context, x, y, width, 16, 8);
  context.strokeStyle = COLORS.panelEdge;
  context.lineWidth = 1.5;
  context.stroke();
}

function drawTopHud(context, state) {
  drawPanel(context, 16, 12, CANVAS_WIDTH - 32, 64, COLORS.panel);
  context.textAlign = 'left';
  context.fillStyle = COLORS.ember;
  context.font = '900 25px Georgia, serif';
  const floorLabel = state.mode === 'win'
    ? 'Run complete'
    : `Floor ${state.floorIndex + 1} · ${state.floor.name}`;
  context.fillText(floorLabel, 36, 52);
  const liveParBonus = parBonusForSeconds(state.floor.parSeconds, state.floorSeconds);
  const stats = [
    ['TIME', formatClock(state.runSeconds)],
    ['STEPS', String(state.runSteps)],
    ['EMBERS', `${state.runEmbers}/${totalEmbersInRun()}`],
    ['SCORE', String(state.score)],
    ['PAR BONUS', state.mode === 'win' ? 'banked' : `+${liveParBonus}`],
  ];
  let statX = 470;
  for (const [label, value] of stats) {
    context.fillStyle = COLORS.parchmentDim;
    context.font = 'bold 13px system-ui, sans-serif';
    context.fillText(label, statX, 34);
    context.fillStyle = COLORS.parchment;
    context.font = '900 26px system-ui, sans-serif';
    context.fillText(value, statX, 63);
    statX += label === 'PAR BONUS' ? 150 : 132;
  }
}

function drawMinimap(context, state) {
  const { maze, explored } = state;
  const boxX = SIDE_PANEL.x + 24;
  const boxY = SIDE_PANEL.y + 52;
  const cell = Math.min(320 / maze.cols, 186 / maze.rows);
  const width = cell * maze.cols;
  const height = cell * maze.rows;
  context.fillStyle = COLORS.parchment;
  context.font = '900 19px Georgia, serif';
  context.textAlign = 'left';
  context.fillText('LABYRINTH MAP', boxX, SIDE_PANEL.y + 34);
  roundedRectPath(context, boxX - 6, boxY - 6, width + 12, height + 12, 10);
  context.fillStyle = 'rgba(0, 0, 0, 0.4)';
  context.fill();
  context.strokeStyle = COLORS.panelEdge;
  context.lineWidth = 1.5;
  context.stroke();
  for (let y = 0; y < maze.rows; y += 1) {
    for (let x = 0; x < maze.cols; x += 1) {
      const isExplored = explored.has(cellKey(x, y));
      context.fillStyle = isExplored ? '#8a5a2b' : '#33200f';
      context.fillRect(boxX + x * cell, boxY + y * cell, cell - 0.5, cell - 0.5);
    }
  }
  const mark = (cellPos, color, radiusScale = 0.34) => {
    context.fillStyle = color;
    context.beginPath();
    context.arc(
      boxX + (cellPos.x + 0.5) * cell,
      boxY + (cellPos.y + 0.5) * cell,
      Math.max(3, cell * radiusScale),
      0,
      Math.PI * 2,
    );
    context.fill();
  };
  mark(state.items.exit, COLORS.exitTeal, 0.42);
  if (!state.doorOpen) mark(state.items.door, COLORS.keyBlue, 0.36);
  if (!state.keyTaken && explored.has(cellKey(state.items.key.x, state.items.key.y))) {
    mark(state.items.key, COLORS.keyBlue, 0.3);
  }
  for (const orb of state.items.orbs) {
    if (!orb.taken && explored.has(cellKey(orb.x, orb.y))) mark(orb, COLORS.ember, 0.28);
  }
  mark({ x: state.fox.cellX, y: state.fox.cellY }, COLORS.foxOrange, 0.44);
  context.strokeStyle = '#ffffff';
  context.lineWidth = 2;
  context.beginPath();
  context.arc(
    boxX + (state.fox.cellX + 0.5) * cell,
    boxY + (state.fox.cellY + 0.5) * cell,
    Math.max(4, cell * 0.44),
    0,
    Math.PI * 2,
  );
  context.stroke();
  return boxY + height + 26;
}

function drawLegend(context, state, layout, startY, nowMs) {
  const x = SIDE_PANEL.x + 24;
  const rows = [
    ['Ember orb', '+150 pts'],
    ['Blue key', state.hasKey ? 'in your paws' : 'opens the door'],
    ['Locked door', state.doorOpen ? 'open' : 'needs the key'],
    ['Pink thorns', '-15 pts, slow step'],
    ['Teal exit', 'next floor'],
  ];
  context.font = '600 16px system-ui, sans-serif';
  rows.forEach(([label, note], index) => {
    const rowY = startY + index * 29;
    const iconCenter = { x: x + 16, y: rowY - 6 };
    if (index === 0) drawOrb(context, iconCenter, 34, nowMs, 0);
    if (index === 1) {
      context.strokeStyle = COLORS.keyBlue;
      context.lineWidth = 4;
      context.beginPath();
      context.arc(iconCenter.x - 6, iconCenter.y - 4, 7, 0, Math.PI * 2);
      context.stroke();
      context.beginPath();
      context.moveTo(iconCenter.x, iconCenter.y + 1);
      context.lineTo(iconCenter.x + 13, iconCenter.y + 11);
      context.stroke();
    }
    if (index === 2) {
      context.fillStyle = COLORS.doorBlue;
      context.fillRect(iconCenter.x - 10, iconCenter.y - 13, 20, 26);
      context.fillStyle = COLORS.keyBlue;
      context.beginPath();
      context.arc(iconCenter.x, iconCenter.y, 5, 0, Math.PI * 2);
      context.fill();
    }
    if (index === 3) {
      context.fillStyle = COLORS.thorn;
      for (let spike = -1; spike <= 1; spike += 1) {
        context.beginPath();
        context.moveTo(iconCenter.x + spike * 10 - 5, iconCenter.y + 11);
        context.lineTo(iconCenter.x + spike * 10, iconCenter.y - 13);
        context.lineTo(iconCenter.x + spike * 10 + 5, iconCenter.y + 11);
        context.closePath();
        context.fill();
      }
    }
    if (index === 4) {
      context.fillStyle = COLORS.exitTealDark;
      roundedRectPath(context, iconCenter.x - 10, iconCenter.y - 14, 20, 28, 9);
      context.fill();
      context.strokeStyle = COLORS.exitTeal;
      context.lineWidth = 2.5;
      context.stroke();
    }
    context.fillStyle = COLORS.parchment;
    context.textAlign = 'left';
    context.fillText(label, x + 46, rowY);
    context.fillStyle = COLORS.parchmentDim;
    context.textAlign = 'right';
    context.fillText(note, SIDE_PANEL.x + SIDE_PANEL.width - 24, rowY);
  });
  return startY + rows.length * 29 + 10;
}

function drawSidePanel(context, state, layout, nowMs) {
  drawPanel(context, SIDE_PANEL.x, SIDE_PANEL.y, SIDE_PANEL.width, SIDE_PANEL.height, COLORS.panel);
  let cursorY = drawMinimap(context, state);
  cursorY = drawLegend(context, state, layout, cursorY + 8, nowMs);
  const barX = SIDE_PANEL.x + 24;
  const barWidth = SIDE_PANEL.width - 48;
  const foxfire = foxfireFraction(state.foxfireRemainingSeconds, state.floor.foxfireSeconds);
  drawBar(
    context,
    barX,
    cursorY + 22,
    barWidth,
    foxfire,
    foxfire < 0.25 ? COLORS.danger : COLORS.ember,
    'FOXFIRE',
    formatClock(state.foxfireRemainingSeconds),
  );
  const dashReady = state.dashReadyInMs <= 0;
  drawBar(
    context,
    barX,
    cursorY + 74,
    barWidth,
    dashRechargeFraction(state.dashReadyInMs),
    dashReady ? COLORS.exitTeal : '#8a6a3a',
    'DASH (SHIFT)',
    dashReady ? 'READY' : `${(state.dashReadyInMs / 1000).toFixed(1)}s`,
  );
  context.fillStyle = COLORS.parchmentDim;
  context.font = '600 15px system-ui, sans-serif';
  context.textAlign = 'left';
  const controlsY = SIDE_PANEL.y + SIDE_PANEL.height - 38;
  context.fillText('Arrows / WASD move · Click a cell to path there', barX, controlsY);
  context.fillText('Shift dash · R restart floor · P pause', barX, controlsY + 22);
}

function drawMessageAndBanner(context, state, nowMs) {
  if (state.mode === 'playing' && state.message && nowMs < state.messageUntilMs) {
    context.font = '800 21px system-ui, sans-serif';
    const width = context.measureText(state.message).width + 44;
    const x = (MAZE_AREA.x + MAZE_AREA.width / 2) - width / 2;
    drawPanel(context, x, MAZE_AREA.y + MAZE_AREA.height - 54, width, 42, 'rgba(46, 24, 9, 0.9)');
    context.fillStyle = COLORS.parchment;
    context.textAlign = 'center';
    context.fillText(state.message, MAZE_AREA.x + MAZE_AREA.width / 2, MAZE_AREA.y + MAZE_AREA.height - 26);
  }
  if (state.bannerText && nowMs < state.bannerUntilMs) {
    const remaining = (state.bannerUntilMs - nowMs) / 1600;
    context.globalAlpha = Math.min(1, remaining * 2);
    context.fillStyle = COLORS.emberCore;
    context.font = '900 46px Georgia, serif';
    context.textAlign = 'center';
    context.shadowColor = 'rgba(0, 0, 0, 0.8)';
    context.shadowBlur = 12;
    context.fillText(state.bannerText, MAZE_AREA.x + MAZE_AREA.width / 2, 190);
    context.shadowBlur = 0;
    context.globalAlpha = 1;
  }
}

function drawTitleOverlay(context, state, nowMs) {
  context.fillStyle = 'rgba(20, 9, 2, 0.38)';
  context.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  drawPanel(context, 64, 118, 560, 470, 'rgba(46, 24, 9, 0.88)');
  context.textAlign = 'left';
  context.fillStyle = COLORS.ember;
  context.font = '900 58px Georgia, serif';
  context.fillText('Ember Fox', 104, 196);
  context.fillText('Labyrinth', 104, 258);
  context.fillStyle = COLORS.parchment;
  context.font = '600 21px system-ui, sans-serif';
  const lines = [
    'Guide the ember fox through 3 thorn-choked floors.',
    'Gather ember orbs, fetch the blue key, slip the',
    'locked door, and reach the teal EXIT before',
    'your foxfire burns out.',
  ];
  lines.forEach((line, index) => {
    context.fillText(line, 104, 306 + index * 30);
  });
  context.fillStyle = COLORS.parchmentDim;
  context.font = '600 18px system-ui, sans-serif';
  context.fillText('Arrows / WASD or click to move · Shift to dash', 104, 452);
  const button = TITLE_START_BUTTON;
  const glow = 0.75 + Math.sin(nowMs / 320) * 0.25;
  roundedRectPath(context, button.x, button.y, button.width, button.height, 14);
  context.fillStyle = `rgba(242, 118, 46, ${glow})`;
  context.fill();
  context.strokeStyle = COLORS.emberCore;
  context.lineWidth = 2.5;
  context.stroke();
  context.fillStyle = '#ffffff';
  context.font = '900 26px system-ui, sans-serif';
  context.textAlign = 'center';
  context.fillText('▶  START THE RUN', button.x + button.width / 2, button.y + 38);
  context.fillStyle = COLORS.parchmentDim;
  context.font = '600 16px system-ui, sans-serif';
  context.fillText('or press Enter', button.x + button.width / 2, button.y + button.height + 26);
}

function drawWinOverlay(context, state) {
  context.fillStyle = 'rgba(18, 8, 2, 0.42)';
  context.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  drawPanel(context, 340, 118, 600, 486, 'rgba(46, 24, 9, 0.74)');
  context.textAlign = 'center';
  context.fillStyle = COLORS.exitTeal;
  context.font = '900 30px system-ui, sans-serif';
  context.fillText('✦ LABYRINTH CLEARED ✦', 640, 182);
  context.fillStyle = COLORS.ember;
  context.font = '900 54px Georgia, serif';
  context.fillText(titleForScore(state.score), 640, 248);
  const rows = [
    ['Run time', formatClock(state.runSeconds)],
    ['Steps taken', String(state.runSteps)],
    ['Ember orbs', `${state.runEmbers} / ${totalEmbersInRun()}`],
    ['Final score', String(state.score)],
  ];
  rows.forEach(([label, value], index) => {
    const rowY = 316 + index * 56;
    context.fillStyle = COLORS.parchmentDim;
    context.font = '700 21px system-ui, sans-serif';
    context.textAlign = 'left';
    context.fillText(label, 440, rowY);
    context.fillStyle = COLORS.parchment;
    context.font = '900 30px system-ui, sans-serif';
    context.textAlign = 'right';
    context.fillText(value, 840, rowY);
  });
  context.textAlign = 'center';
  context.fillStyle = COLORS.parchmentDim;
  context.font = '600 19px system-ui, sans-serif';
  context.fillText('Press Enter to run the labyrinth again', 640, 566);
}

function drawPauseOverlay(context) {
  context.fillStyle = 'rgba(18, 8, 2, 0.55)';
  context.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  context.fillStyle = COLORS.parchment;
  context.font = '900 52px Georgia, serif';
  context.textAlign = 'center';
  context.fillText('Paused', CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 - 10);
  context.font = '600 20px system-ui, sans-serif';
  context.fillText('Press P to keep running', CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 34);
}

export function drawScene(context, state, nowMs) {
  drawBackdrop(context);
  const layout = layoutForFloor(state.maze.cols, state.maze.rows);
  const shaking = nowMs < state.shakeUntilMs;
  context.save();
  if (shaking) {
    const strength = 5 * ((state.shakeUntilMs - nowMs) / 260);
    context.translate(
      Math.sin(nowMs / 18) * strength,
      Math.cos(nowMs / 23) * strength * 0.7,
    );
  }
  // Maze frame.
  roundedRectPath(
    context,
    layout.originX - 14,
    layout.originY - 14,
    layout.width + 28,
    layout.height + 28,
    16,
  );
  context.fillStyle = 'rgba(30, 15, 5, 0.92)';
  context.fill();
  context.strokeStyle = COLORS.panelEdge;
  context.lineWidth = 2;
  context.stroke();

  drawFloorTiles(context, state, layout);
  drawThorns(context, state, layout, nowMs);
  drawOrbs(context, state, layout, nowMs);
  drawWalls(context, state, layout);
  drawDoor(context, state, layout);
  drawKey(context, state, layout, nowMs);
  drawFog(context, state, layout);
  drawExit(context, state, layout, nowMs);
  drawTrailAndParticles(context, state, layout, nowMs);
  const foxCenter = cellCenter(layout, state.fox.renderX, state.fox.renderY);
  drawFox(context, foxCenter, layout.tile, state.fox.facing, nowMs, state.fox.isMoving);
  context.restore();

  drawTopHud(context, state);
  drawSidePanel(context, state, layout, nowMs);
  drawMessageAndBanner(context, state, nowMs);

  if (nowMs < state.flashUntilMs) {
    const alpha = 0.34 * ((state.flashUntilMs - nowMs) / 300);
    context.fillStyle = `rgba(255, 45, 45, ${alpha})`;
    context.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  }
  if (state.mode === 'title') drawTitleOverlay(context, state, nowMs);
  if (state.mode === 'win') drawWinOverlay(context, state);
  if (state.paused && state.mode === 'playing') drawPauseOverlay(context);
  return layout;
}
