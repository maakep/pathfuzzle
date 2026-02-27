export interface Cell {
  x: number;
  y: number;
}

/** A wall between two adjacent cells (blocks traversal). */
export interface Wall {
  a: Cell;
  b: Cell;
}

/** A pair of linked teleport cells. */
export interface TeleportPair {
  a: Cell;
  b: Cell;
}

export interface Level {
  width: number;
  height: number;
  start: Cell;
  goal: Cell;
  obstacles: Cell[];
  walls: Wall[];
  teleports: TeleportPair[];
  pushableBlocks: Cell[];
  solution: Cell[];
}

export interface LevelConfig {
  width: number;
  height: number;
  obstacles: number;
  walls: number;
  teleports: number;
  pushableBlocks: number;
}
