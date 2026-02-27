import { Cell, Level } from "./types";
import { Grid, cellKey } from "./Grid";

/**
 * Manages the state of an active puzzle: current path, visited cells,
 * move validation, pushable block positions, teleport handling, and win detection.
 */
export class GameState {
  readonly level: Level;
  readonly grid: Grid;
  path: Cell[];
  private visitedSet: Set<string>;
  completed: boolean;

  /** Current positions of pushable blocks (mutable — blocks move when pushed). */
  blockPositions: Set<string>;
  /** History of block states for undo support. */
  private blockHistory: Set<string>[];

  constructor(level: Level) {
    this.level = level;
    this.grid = new Grid(
      level.width,
      level.height,
      level.obstacles,
      level.walls,
      level.teleports,
    );
    this.path = [];
    this.visitedSet = new Set();
    this.completed = false;
    this.blockPositions = new Set(level.pushableBlocks.map(cellKey));
    this.blockHistory = [];
  }

  get started(): boolean {
    return this.path.length > 0;
  }

  get currentCell(): Cell | null {
    return this.path.length > 0 ? this.path[this.path.length - 1] : null;
  }

  get progress(): { visited: number; total: number } {
    return { visited: this.path.length, total: this.grid.totalCells };
  }

  get isStuck(): boolean {
    if (this.completed || !this.started) return false;
    return this.getValidMoves().length === 0;
  }

  isVisited(cell: Cell): boolean {
    return this.visitedSet.has(cellKey(cell));
  }

  isBlock(cell: Cell): boolean {
    return this.blockPositions.has(cellKey(cell));
  }

  getPathIndex(cell: Cell): number {
    const key = cellKey(cell);
    return this.path.findIndex((c) => cellKey(c) === key);
  }

  /**
   * Check if a cell is a valid next move.
   * Handles: adjacency, walls, teleports, pushable blocks, goal locking.
   */
  canMoveTo(cell: Cell): boolean {
    if (this.completed) return false;

    // First move must be onto the start cell
    if (!this.started) {
      return cell.x === this.level.start.x && cell.y === this.level.start.y;
    }

    const current = this.currentCell!;

    // Check if it's a teleport jump
    const tpDest = this.grid.getTeleportDest(current);
    const isTeleportJump =
      tpDest !== null && cell.x === tpDest.x && cell.y === tpDest.y;

    // Must be either orthogonally adjacent or a teleport jump
    const dx = Math.abs(cell.x - current.x);
    const dy = Math.abs(cell.y - current.y);
    const isAdjacent = dx + dy === 1;

    if (!isAdjacent && !isTeleportJump) return false;

    // Check for walls (only for adjacent moves, not teleports)
    if (isAdjacent && this.grid.hasWall(current, cell)) return false;

    // Cell must be in-bounds and not an obstacle
    if (!this.grid.isValid(cell)) return false;

    // Check for pushable block
    if (this.isBlock(cell)) {
      // Can only push via orthogonal move, not teleport
      if (!isAdjacent) return false;
      return this.canPush(current, cell);
    }

    if (this.isVisited(cell)) return false;

    // Goal cell is only reachable as the very last step
    const isGoal = cell.x === this.level.goal.x && cell.y === this.level.goal.y;
    if (isGoal && this.path.length !== this.grid.totalCells - 1) {
      return false;
    }

    // MANDATORY TELEPORT: if stepping onto a teleport cell (not arriving via
    // teleport jump), the auto-teleport destination must be available
    if (this.grid.isTeleport(cell) && !isTeleportJump) {
      const partner = this.grid.getTeleportDest(cell)!;
      if (this.isVisited(partner)) return false;
      if (this.isBlock(partner)) return false;
      // If partner is the goal, only allow when this + auto-teleport fill the last 2 slots
      const isPartnerGoal =
        partner.x === this.level.goal.x && partner.y === this.level.goal.y;
      if (isPartnerGoal && this.path.length !== this.grid.totalCells - 2)
        return false;
    }

    return true;
  }

  /** Check if a block at `blockCell` can be pushed from `fromCell`. */
  canPush(fromCell: Cell, blockCell: Cell): boolean {
    const dx = blockCell.x - fromCell.x;
    const dy = blockCell.y - fromCell.y;
    const landing: Cell = { x: blockCell.x + dx, y: blockCell.y + dy };

    // Block must land on a valid, in-bounds, non-obstacle, non-block, non-visited cell
    if (!this.grid.isInBounds(landing)) return false;
    if (this.grid.isObstacle(landing)) return false;
    if (this.blockPositions.has(cellKey(landing))) return false;
    if (this.visitedSet.has(cellKey(landing))) return false;
    // Don't allow pushing onto the goal (would block completion)
    if (landing.x === this.level.goal.x && landing.y === this.level.goal.y)
      return false;
    return true;
  }

  /** Get the directions from which a block at `blockCell` can be pushed. Returns {dx,dy} pairs. */
  getPushDirections(blockCell: Cell): Cell[] {
    const dirs: Cell[] = [];
    const orthogonal = [
      { x: 0, y: -1 },
      { x: 1, y: 0 },
      { x: 0, y: 1 },
      { x: -1, y: 0 },
    ];
    for (const d of orthogonal) {
      // The player would be at blockCell - d, pushing toward blockCell + d
      const from: Cell = { x: blockCell.x - d.x, y: blockCell.y - d.y };
      if (!this.grid.isInBounds(from)) continue;
      if (this.grid.isObstacle(from)) continue;
      if (this.canPush(from, blockCell)) {
        dirs.push(d); // direction the block would move
      }
    }
    return dirs;
  }

  /** Attempt to move to a cell. Returns true if successful. */
  moveTo(cell: Cell): boolean {
    if (!this.canMoveTo(cell)) return false;

    // Save block state for undo
    this.blockHistory.push(new Set(this.blockPositions));

    // Handle pushable block
    if (this.isBlock(cell)) {
      const current = this.currentCell!;
      const dx = cell.x - current.x;
      const dy = cell.y - current.y;
      const landing: Cell = { x: cell.x + dx, y: cell.y + dy };

      // Move block from current position to landing
      this.blockPositions.delete(cellKey(cell));
      this.blockPositions.add(cellKey(landing));
    }

    this.path.push({ x: cell.x, y: cell.y });
    this.visitedSet.add(cellKey(cell));

    // Check win condition
    const isGoal = cell.x === this.level.goal.x && cell.y === this.level.goal.y;
    if (isGoal && this.path.length === this.grid.totalCells) {
      this.completed = true;
    }

    return true;
  }

  /** Undo the last move (including block state). */
  undo(): boolean {
    if (this.path.length === 0) return false;
    const removed = this.path.pop()!;
    this.visitedSet.delete(cellKey(removed));
    this.completed = false;

    // Restore block positions
    if (this.blockHistory.length > 0) {
      this.blockPositions = this.blockHistory.pop()!;
    }

    return true;
  }

  undoTo(index: number): void {
    while (this.path.length > index + 1) {
      this.undo();
    }
  }

  /** Check if a path step at the given index is the source of an auto-teleport pair. */
  isTeleportSource(index: number): boolean {
    if (index < 0 || index >= this.path.length - 1) return false;
    const a = this.path[index];
    const b = this.path[index + 1];
    const dx = Math.abs(a.x - b.x);
    const dy = Math.abs(a.y - b.y);
    return dx + dy !== 1; // non-adjacent = teleport jump
  }

  reset(): void {
    this.path = [];
    this.visitedSet.clear();
    this.completed = false;
    this.blockPositions = new Set(this.level.pushableBlocks.map(cellKey));
    this.blockHistory = [];
  }

  /** Get all cells the player can currently move to. */
  getValidMoves(): Cell[] {
    if (!this.started || this.completed) return [];
    const current = this.currentCell!;

    // Get grid neighbors (with blocks as blockers for pathfinding,
    // but we allow pushing, so check each candidate)
    const candidates = this.grid.getNeighbors(current);

    return candidates.filter((c) => this.canMoveTo(c));
  }
}
