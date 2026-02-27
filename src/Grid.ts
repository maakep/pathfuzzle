import { Cell, Wall, TeleportPair } from "./types";

const DIRS: Cell[] = [
  { x: 0, y: -1 }, // up
  { x: 1, y: 0 }, // right
  { x: 0, y: 1 }, // down
  { x: -1, y: 0 }, // left
];

/** Create a string key for a cell position. */
export function cellKey(cell: Cell): string {
  return `${cell.x},${cell.y}`;
}

/** Create a canonical wall key (sorted so order doesn't matter). */
export function wallKey(a: Cell, b: Cell): string {
  if (a.y < b.y || (a.y === b.y && a.x < b.x)) {
    return `${a.x},${a.y}|${b.x},${b.y}`;
  }
  return `${b.x},${b.y}|${a.x},${a.y}`;
}

/**
 * Represents a 2D grid with obstacles, walls between cells, and teleports.
 */
export class Grid {
  readonly width: number;
  readonly height: number;
  private readonly obstacleSet: Set<string>;
  private readonly wallSet: Set<string>;
  private readonly teleportMap: Map<string, Cell>;

  constructor(
    width: number,
    height: number,
    obstacles: Cell[] = [],
    walls: Wall[] = [],
    teleports: TeleportPair[] = [],
  ) {
    this.width = width;
    this.height = height;
    this.obstacleSet = new Set(obstacles.map(cellKey));
    this.wallSet = new Set(walls.map((w) => wallKey(w.a, w.b)));
    this.teleportMap = new Map();
    for (const tp of teleports) {
      this.teleportMap.set(cellKey(tp.a), tp.b);
      this.teleportMap.set(cellKey(tp.b), tp.a);
    }
  }

  isInBounds(cell: Cell): boolean {
    return (
      cell.x >= 0 && cell.x < this.width && cell.y >= 0 && cell.y < this.height
    );
  }

  isObstacle(cell: Cell): boolean {
    return this.obstacleSet.has(cellKey(cell));
  }

  isValid(cell: Cell): boolean {
    return this.isInBounds(cell) && !this.isObstacle(cell);
  }

  /** Check if there's a wall between two adjacent cells. */
  hasWall(a: Cell, b: Cell): boolean {
    return this.wallSet.has(wallKey(a, b));
  }

  /** Get the teleport destination for a cell, or null. */
  getTeleportDest(cell: Cell): Cell | null {
    return this.teleportMap.get(cellKey(cell)) ?? null;
  }

  /** Is this cell one end of a teleport? */
  isTeleport(cell: Cell): boolean {
    return this.teleportMap.has(cellKey(cell));
  }

  /**
   * Get all valid neighbors of a cell.
   * Includes orthogonal (non-walled, non-obstacle) neighbors + teleport destination.
   * Optionally exclude a set of blocked cells (e.g. pushable block positions).
   */
  getNeighbors(cell: Cell, blockedCells?: Set<string>): Cell[] {
    const neighbors: Cell[] = [];

    // Orthogonal neighbors
    for (const d of DIRS) {
      const n: Cell = { x: cell.x + d.x, y: cell.y + d.y };
      if (!this.isValid(n)) continue;
      if (this.hasWall(cell, n)) continue;
      if (blockedCells && blockedCells.has(cellKey(n))) continue;
      neighbors.push(n);
    }

    // Teleport neighbor
    const tpDest = this.getTeleportDest(cell);
    if (tpDest && this.isValid(tpDest)) {
      if (!blockedCells || !blockedCells.has(cellKey(tpDest))) {
        neighbors.push(tpDest);
      }
    }

    return neighbors;
  }

  /** Get only orthogonal non-walled neighbors (ignoring teleports). */
  getOrthogonalNeighbors(cell: Cell): Cell[] {
    const neighbors: Cell[] = [];
    for (const d of DIRS) {
      const n: Cell = { x: cell.x + d.x, y: cell.y + d.y };
      if (!this.isValid(n)) continue;
      if (this.hasWall(cell, n)) continue;
      neighbors.push(n);
    }
    return neighbors;
  }

  /** Total number of non-obstacle cells. */
  get totalCells(): number {
    return this.width * this.height - this.obstacleSet.size;
  }

  /** Returns all non-obstacle cells in row-major order. */
  getAllCells(): Cell[] {
    const cells: Cell[] = [];
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (!this.isObstacle({ x, y })) {
          cells.push({ x, y });
        }
      }
    }
    return cells;
  }

  /** Check whether all non-obstacle cells are connected (using walls + teleports). */
  isConnected(): boolean {
    const cells = this.getAllCells();
    if (cells.length <= 1) return true;

    const visited = new Set<string>();
    const queue: Cell[] = [cells[0]];
    visited.add(cellKey(cells[0]));

    while (queue.length > 0) {
      const current = queue.shift()!;
      for (const neighbor of this.getNeighbors(current)) {
        const key = cellKey(neighbor);
        if (!visited.has(key)) {
          visited.add(key);
          queue.push(neighbor);
        }
      }
    }

    return visited.size === cells.length;
  }
}
