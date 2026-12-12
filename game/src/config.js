// Ember Fox Labyrinth — floor tuning, palette, and pure scoring rules.
// The rule helpers live at module scope so the scoring math is readable
// without digging through the game loop.

export const FLOORS = [
  { name: 'Ember Hollow', cols: 15, rows: 11, orbs: 3, thorns: 4, parSeconds: 35, foxfireSeconds: 85, seed: 1201 },
  { name: 'Thorn Gallery', cols: 19, rows: 13, orbs: 5, thorns: 8, parSeconds: 50, foxfireSeconds: 105, seed: 2407 },
  { name: 'Foxfire Deep', cols: 23, rows: 15, orbs: 7, thorns: 12, parSeconds: 70, foxfireSeconds: 130, seed: 3607 },
];

export const ORB_POINTS = 150;
export const THORN_PENALTY_POINTS = 15;
export const THORN_SLOW_FACTOR = 1.8;
export const STEP_MILLISECONDS = 145;
export const DASH_STEP_MILLISECONDS = 62;
export const DASH_COOLDOWN_MILLISECONDS = 2500;
export const DASH_DURATION_MILLISECONDS = 420;
export const INPUT_QUEUE_LIMIT = 32;
export const FOG_ALPHA = 0.55;

export const COLORS = {
  ink: '#2b1608',
  parchment: '#f7e3bd',
  parchmentDim: '#d9b98a',
  backdrop: '#241207',
  panel: 'rgba(46, 24, 9, 0.92)',
  panelEdge: '#8a5322',
  floorA: '#3d2312',
  floorB: '#472a16',
  floorExploredA: '#54331a',
  floorExploredB: '#5f3a1e',
  wall: '#b45a28',
  wallDark: '#7c3a17',
  wallLight: '#e89a52',
  wallMortar: 'rgba(90, 42, 14, 0.55)',
  ember: '#ffb02e',
  emberCore: '#ffe9a8',
  thorn: '#ff5d8f',
  thornDark: '#b92c5c',
  keyBlue: '#7cc7ff',
  doorBlue: '#3f74ad',
  doorDark: '#274e78',
  exitTeal: '#19d3c5',
  exitTealDark: '#0b7f78',
  foxOrange: '#f2762e',
  foxDark: '#c6531a',
  foxCream: '#fff1d6',
  danger: '#ff4d4d',
};

// Bonus for finishing a floor under par: 20 points per second saved.
export function parBonusForSeconds(parSeconds, elapsedSeconds) {
  return Math.max(0, Math.round((parSeconds - elapsedSeconds) * 20));
}

// Stepping on thorns always costs points — even early, the price shows.
export function scoreAfterThorn(score) {
  return score - THORN_PENALTY_POINTS;
}

// The win screen crowns the run with a title earned by the final score.
export function titleForScore(score) {
  if (score >= 4200) return 'Grand Emberfox';
  if (score >= 3400) return 'Labyrinth Legend';
  if (score >= 2600) return 'Thorn Dancer';
  if (score >= 1800) return 'Ember Runner';
  return 'Wandering Kit';
}

export function formatClock(totalSeconds) {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return String(minutes).padStart(2, '0') + ':' + String(rest).padStart(2, '0');
}

// Fraction of foxfire left on this floor, clamped for the HUD bar.
export function foxfireFraction(remainingSeconds, totalSeconds) {
  if (totalSeconds <= 0) return 0;
  return Math.min(1, Math.max(0, remainingSeconds / totalSeconds));
}

// Fraction of the dash cooldown already recharged, for the HUD bar.
export function dashRechargeFraction(readyInMilliseconds) {
  return Math.min(1, Math.max(0, 1 - readyInMilliseconds / DASH_COOLDOWN_MILLISECONDS));
}

export function totalEmbersInRun() {
  return FLOORS.reduce((sum, floor) => sum + floor.orbs, 0);
}
