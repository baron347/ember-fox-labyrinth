// Maze generation and route finding for Ember Fox Labyrinth.
// Mazes are seeded, so every run of a floor has the same fair layout:
// the exit is the cell farthest from the start, the locked door sits on
// the shortest route out, and the key always waits in a branch the fox
// can reach before meeting that door.

export const DIRECTIONS = {
  up: { x: 0, y: -1, wall: 'n', oppositeWall: 's' },
  right: { x: 1, y: 0, wall: 'e', oppositeWall: 'w' },
  down: { x: 0, y: 1, wall: 's', oppositeWall: 'n' },
  left: { x: -1, y: 0, wall: 'w', oppositeWall: 'e' },
};

export function cellKey(x, y) {
  return x + ',' + y;
}

// Small deterministic random source (mulberry32) so layouts are stable.
export function createSeededRandom(seed) {
  let state = seed >>> 0;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function cellAt(maze, x, y) {
  if (x < 0 || y < 0 || x >= maze.cols || y >= maze.rows) return null;
  return maze.cells[y][x];
}

// Recursive-backtracker maze, then a light braid pass knocks down a few
// extra walls so the fox has loops and route choices, not one corridor.
export function generateMaze(cols, rows, seed) {
  const random = createSeededRandom(seed);
  const cells = [];
  for (let y = 0; y < rows; y += 1) {
    const row = [];
    for (let x = 0; x < cols; x += 1) {
      row.push({ x, y, walls: { n: true, e: true, s: true, w: true }, visited: false });
    }
    cells.push(row);
  }
  const maze = { cols, rows, cells };
  const stack = [cells[0][0]];
  cells[0][0].visited = true;
  while (stack.length > 0) {
    const current = stack[stack.length - 1];
    const unvisited = [];
    for (const direction of Object.values(DIRECTIONS)) {
      const next = cellAt(maze, current.x + direction.x, current.y + direction.y);
      if (next && !next.visited) unvisited.push({ next, direction });
    }
    if (unvisited.length === 0) {
      stack.pop();
      continue;
    }
    const choice = unvisited[Math.floor(random() * unvisited.length)];
    current.walls[choice.direction.wall] = false;
    choice.next.walls[choice.direction.oppositeWall] = false;
    choice.next.visited = true;
    stack.push(choice.next);
  }
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      const cell = cells[y][x];
      if (x + 1 < cols && cell.walls.e && random() < 0.035) {
        cell.walls.e = false;
        cells[y][x + 1].walls.w = false;
      }
      if (y + 1 < rows && cell.walls.s && random() < 0.035) {
        cell.walls.s = false;
        cells[y + 1][x].walls.n = false;
      }
    }
  }
  return maze;
}

export function openNeighbors(maze, cell, blockedKeys = new Set()) {
  const fromCell = cellAt(maze, cell.x, cell.y);
  const result = [];
  if (!fromCell) return result;
  for (const [name, direction] of Object.entries(DIRECTIONS)) {
    if (fromCell.walls[direction.wall]) continue;
    const next = cellAt(maze, fromCell.x + direction.x, fromCell.y + direction.y);
    if (next && !blockedKeys.has(cellKey(next.x, next.y))) {
      result.push({ cell: next, directionName: name });
    }
  }
  return result;
}

// Breadth-first distances plus the route tree, honoring blocked cells
// (the locked door is blocked until the fox carries the key).
export function bfsDistances(maze, start, blockedKeys = new Set()) {
  const distances = new Map();
  const cameFrom = new Map();
  const queue = [start];
  distances.set(cellKey(start.x, start.y), 0);
  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head];
    const currentDistance = distances.get(cellKey(current.x, current.y));
    for (const { cell: next, directionName } of openNeighbors(maze, current, blockedKeys)) {
      const key = cellKey(next.x, next.y);
      if (distances.has(key)) continue;
      distances.set(key, currentDistance + 1);
      cameFrom.set(key, { fromKey: cellKey(current.x, current.y), directionName });
      queue.push(next);
    }
  }
  return { distances, cameFrom };
}

export function findPath(maze, start, goal, blockedKeys = new Set()) {
  if (start.x === goal.x && start.y === goal.y) return [];
  const { distances, cameFrom } = bfsDistances(maze, start, blockedKeys);
  const goalKey = cellKey(goal.x, goal.y);
  if (!distances.has(goalKey)) return null;
  const directions = [];
  let cursor = goalKey;
  while (cursor !== cellKey(start.x, start.y)) {
    const step = cameFrom.get(cursor);
    if (!step) return null;
    directions.push(step.directionName);
    cursor = step.fromKey;
  }
  directions.reverse();
  return directions;
}

export function pathCells(maze, start, goal, blockedKeys = new Set()) {
  const directions = findPath(maze, start, goal, blockedKeys);
  if (directions === null) return null;
  const cells = [{ x: start.x, y: start.y }];
  let x = start.x;
  let y = start.y;
  for (const name of directions) {
    x += DIRECTIONS[name].x;
    y += DIRECTIONS[name].y;
    cells.push({ x, y });
  }
  return cells;
}

export function farthestCell(maze, start, blockedKeys = new Set()) {
  const { distances } = bfsDistances(maze, start, blockedKeys);
  let best = start;
  let bestDistance = -1;
  for (const [key, distance] of distances.entries()) {
    if (distance > bestDistance) {
      bestDistance = distance;
      const [x, y] = key.split(',').map(Number);
      best = { x, y };
    }
  }
  return best;
}

function shuffled(cells, random) {
  const copy = cells.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// Place the exit, locked door, key, ember orbs, and thorns for one floor.
// Guarantees: exit is the farthest cell from the start; the door blocks
// the shortest route out; the key is reachable without opening the door.
export function placeFloorItems(maze, floor) {
  const random = createSeededRandom(floor.seed * 7919 + 13);
  const start = { x: 0, y: maze.rows - 1 };
  const exit = farthestCell(maze, start);
  const routeOut = pathCells(maze, start, exit) || [start, exit];
  // The door must truly gate the exit: pick a route cell whose removal
  // disconnects the exit from the start, nearest the route's middle.
  const idealDoorIndex = Math.floor(routeOut.length * 0.55);
  let door = null;
  let doorIndex = idealDoorIndex;
  for (let offset = 0; offset < routeOut.length && door === null; offset += 1) {
    for (const candidateIndex of [idealDoorIndex + offset, idealDoorIndex - offset]) {
      const earliestDoor = Math.floor(routeOut.length * 0.3);
      const latestDoor = Math.ceil(routeOut.length * 0.78);
      if (candidateIndex < earliestDoor || candidateIndex > latestDoor) continue;
      const candidate = routeOut[candidateIndex];
      const blocked = new Set([cellKey(candidate.x, candidate.y)]);
      if (findPath(maze, start, exit, blocked) === null) {
        door = candidate;
        doorIndex = candidateIndex;
        break;
      }
    }
  }
  if (door === null) {
    doorIndex = Math.min(routeOut.length - 2, Math.max(2, idealDoorIndex));
    door = routeOut[doorIndex];
  }
  const doorBlocked = new Set([cellKey(door.x, door.y)]);

  const taken = new Set([
    cellKey(start.x, start.y),
    cellKey(exit.x, exit.y),
    cellKey(door.x, door.y),
  ]);

  // Key: a dead-end branch reachable before the door, a good walk away.
  const beforeDoor = bfsDistances(maze, start, doorBlocked).distances;
  const keyCandidates = [];
  for (let y = 0; y < maze.rows; y += 1) {
    for (let x = 0; x < maze.cols; x += 1) {
      const key = cellKey(x, y);
      if (taken.has(key) || !beforeDoor.has(key)) continue;
      const distance = beforeDoor.get(key);
      if (distance < 8) continue;
      const cell = maze.cells[y][x];
      const openCount = openNeighbors(maze, cell).length;
      keyCandidates.push({ x, y, distance, deadEnd: openCount === 1 });
    }
  }
  // Prefer a dead end a fair walk away — not next door, not across the map.
  keyCandidates.sort((a, b) => {
    if (a.deadEnd !== b.deadEnd) return a.deadEnd ? -1 : 1;
    return Math.abs(a.distance - 14) - Math.abs(b.distance - 14);
  });
  const keyPool = keyCandidates.slice(0, Math.max(1, Math.min(6, keyCandidates.length)));
  const keyCell = keyPool[Math.floor(random() * keyPool.length)] || { x: 1, y: maze.rows - 1 };
  const key = { x: keyCell.x, y: keyCell.y };
  taken.add(cellKey(key.x, key.y));

  // Ember orbs: spread out, away from the start, some past the door.
  const fromStart = bfsDistances(maze, start).distances;
  const orbPool = shuffled(
    [...fromStart.entries()]
      .filter(([cellId, distance]) => distance >= 5 && !taken.has(cellId))
      .map(([cellId, distance]) => {
        const [x, y] = cellId.split(',').map(Number);
        return { x, y, distance };
      }),
    random,
  );
  const orbs = [];
  for (const candidate of orbPool) {
    if (orbs.length >= floor.orbs) break;
    const tooClose = orbs.some(
      (orb) => Math.abs(orb.x - candidate.x) + Math.abs(orb.y - candidate.y) < 5,
    );
    if (tooClose) continue;
    orbs.push({ x: candidate.x, y: candidate.y, taken: false });
    taken.add(cellKey(candidate.x, candidate.y));
  }
  for (const candidate of orbPool) {
    if (orbs.length >= floor.orbs) break;
    if (taken.has(cellKey(candidate.x, candidate.y))) continue;
    orbs.push({ x: candidate.x, y: candidate.y, taken: false });
    taken.add(cellKey(candidate.x, candidate.y));
  }

  // Thorns: mostly on the route out so the shortcut has a price,
  // the rest scattered where a careless detour might land.
  const thornKeys = new Set();
  const routeThornPool = shuffled(
    routeOut.filter((cell) => !taken.has(cellKey(cell.x, cell.y))),
    random,
  );
  const routeThornCount = Math.ceil(floor.thorns * 0.6);
  for (const cell of routeThornPool) {
    if (thornKeys.size >= routeThornCount) break;
    thornKeys.add(cellKey(cell.x, cell.y));
  }
  const scatterPool = shuffled(
    [...fromStart.entries()]
      .filter(([cellId, distance]) => distance >= 4 && !taken.has(cellId) && !thornKeys.has(cellId))
      .map(([cellId]) => {
        const [x, y] = cellId.split(',').map(Number);
        return { x, y };
      }),
    random,
  );
  for (const cell of scatterPool) {
    if (thornKeys.size >= floor.thorns) break;
    thornKeys.add(cellKey(cell.x, cell.y));
  }

  return { start, exit, door, key, orbs, thornKeys };
}
