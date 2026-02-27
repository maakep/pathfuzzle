import { Cell, Level, LevelConfig, Wall, TeleportPair } from "./types";
import { Grid, cellKey, wallKey } from "./Grid";
import { SeededRandom } from "./SeededRandom";

const DIRS: Cell[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
];

/**
 * Generates valid puzzle levels by finding Hamiltonian paths on grids,
 * then decorating with walls, teleports, and pushable blocks.
 *
 * Generation strategy:
 *  1. Place random obstacles
 *  2. Place teleport pairs (as extra edges in the graph)
 *  3. Verify connectivity
 *  4. Find Hamiltonian path via Warnsdorff's heuristic
 *  5. Add walls between non-solution-edge adjacencies (guaranteed solvable)
 *  6. Retroactively place pushable blocks along the solution path
 */
export class LevelGenerator {
  static generate(
    config: LevelConfig,
    rng: SeededRandom,
    maxAttempts = 500,
  ): Level {
    const {
      width,
      height,
      obstacles: maxObstacles,
      teleports: maxTeleports,
    } = config;

    // Phase 1: try with full feature set
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const result = this.tryGenerate(
        width,
        height,
        maxObstacles,
        maxTeleports,
        config,
        rng,
      );
      if (result) return result;
    }

    // Phase 2: try with half obstacles, no teleports
    const halfObs = Math.max(1, Math.ceil(maxObstacles / 2));
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const result = this.tryGenerate(
        width,
        height,
        halfObs,
        0,
        { ...config, teleports: 0 },
        rng,
      );
      if (result) return result;
    }

    // Phase 3: bare grid
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const result = this.tryGenerate(
        width,
        height,
        0,
        0,
        { ...config, teleports: 0, walls: 0, pushableBlocks: 0 },
        rng,
      );
      if (result) return result;
    }

    throw new Error(
      `Failed to generate ${width}×${height} level after extensive attempts`,
    );
  }

  private static tryGenerate(
    width: number,
    height: number,
    maxObstacles: number,
    maxTeleports: number,
    config: LevelConfig,
    rng: SeededRandom,
  ): Level | null {
    // 1. Place obstacles
    const obstacles = this.placeObstacles(width, height, maxObstacles, rng);

    // 2. Place teleport pairs on non-obstacle cells
    const teleports = this.placeTeleports(
      width,
      height,
      obstacles,
      maxTeleports,
      rng,
    );

    // 3. Build grid (no walls yet — we add walls after finding the path)
    const grid = new Grid(width, height, obstacles, [], teleports);
    if (grid.totalCells < 6) return null;
    if (!grid.isConnected()) return null;

    // 4. Find Hamiltonian path (avoid starting on teleport cells)
    const validCells = grid.getAllCells();
    const startCandidates = validCells.filter((c) => !grid.isTeleport(c));
    if (startCandidates.length === 0) return null;
    const start = rng.pick(startCandidates);
    const path = this.warnsdorff(grid, start, rng);
    if (!path || path.length !== grid.totalCells) return null;

    // 5. Add walls along non-solution edges
    const walls = this.placeWalls(
      width,
      height,
      obstacles,
      path,
      config.walls,
      rng,
    );

    // Verify the grid is still connected with walls in place
    const gridWithWalls = new Grid(width, height, obstacles, walls, teleports);
    if (!gridWithWalls.isConnected()) return null;

    // 6. Place pushable blocks
    const pushableBlocks = this.placePushableBlocks(
      width,
      height,
      obstacles,
      teleports,
      path,
      config.pushableBlocks,
      rng,
    );

    return {
      width,
      height,
      start: path[0],
      goal: path[path.length - 1],
      obstacles,
      walls,
      teleports,
      pushableBlocks,
      solution: path,
    };
  }

  private static placeObstacles(
    width: number,
    height: number,
    maxCount: number,
    rng: SeededRandom,
  ): Cell[] {
    if (maxCount <= 0) return [];

    const allCells: Cell[] = [];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        allCells.push({ x, y });
      }
    }

    const shuffled = rng.shuffle(allCells);
    const count = rng.nextInt(
      Math.max(1, Math.ceil(maxCount * 0.7)),
      maxCount + 1,
    );
    const safeMax = Math.floor(allCells.length * 0.4);
    return shuffled.slice(0, Math.min(count, safeMax));
  }

  private static placeTeleports(
    width: number,
    height: number,
    obstacles: Cell[],
    maxPairs: number,
    rng: SeededRandom,
  ): TeleportPair[] {
    if (maxPairs <= 0) return [];

    const obsSet = new Set(obstacles.map(cellKey));
    const freeCells: Cell[] = [];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (!obsSet.has(cellKey({ x, y }))) {
          freeCells.push({ x, y });
        }
      }
    }

    // Need at least 2 cells per pair, and don't use too many cells as teleports
    const pairCount = Math.min(
      rng.nextInt(1, maxPairs + 1),
      Math.floor(freeCells.length / 6),
    );
    if (pairCount <= 0) return [];

    // Pick pairs of cells that are far apart (Manhattan distance > 2)
    const shuffled = rng.shuffle(freeCells);
    const pairs: TeleportPair[] = [];
    const used = new Set<string>();

    for (let i = 0; i < shuffled.length && pairs.length < pairCount; i++) {
      const a = shuffled[i];
      if (used.has(cellKey(a))) continue;
      for (let j = i + 1; j < shuffled.length; j++) {
        const b = shuffled[j];
        if (used.has(cellKey(b))) continue;
        const dist = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
        if (dist > 2) {
          pairs.push({ a, b });
          used.add(cellKey(a));
          used.add(cellKey(b));
          break;
        }
      }
    }

    return pairs;
  }

  /**
   * Place walls between adjacent cells that are NOT consecutive in the solution path.
   * This guarantees the solution is still valid but blocks alternative routes.
   */
  private static placeWalls(
    width: number,
    height: number,
    obstacles: Cell[],
    path: Cell[],
    maxWalls: number,
    rng: SeededRandom,
  ): Wall[] {
    if (maxWalls <= 0) return [];

    // Build set of solution edges (consecutive path cells)
    const solutionEdges = new Set<string>();
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i];
      const b = path[i + 1];
      // Only add orthogonal edges (teleport jumps aren't wall-eligible)
      const dist = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
      if (dist === 1) {
        solutionEdges.add(wallKey(a, b));
      }
    }

    // Find all non-solution orthogonal adjacencies
    const obsSet = new Set(obstacles.map(cellKey));
    const candidates: Wall[] = [];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const cell: Cell = { x, y };
        if (obsSet.has(cellKey(cell))) continue;
        // Check right and down neighbors
        for (const [dx, dy] of [
          [1, 0],
          [0, 1],
        ] as const) {
          const neighbor: Cell = { x: x + dx, y: y + dy };
          if (neighbor.x >= width || neighbor.y >= height) continue;
          if (obsSet.has(cellKey(neighbor))) continue;
          const wk = wallKey(cell, neighbor);
          if (!solutionEdges.has(wk)) {
            candidates.push({ a: cell, b: neighbor });
          }
        }
      }
    }

    if (candidates.length === 0) return [];

    const count = Math.min(
      rng.nextInt(Math.max(1, Math.ceil(maxWalls * 0.5)), maxWalls + 1),
      candidates.length,
    );
    return rng.shuffle(candidates).slice(0, count);
  }

  /**
   * Place pushable blocks along the solution path.
   * A block at path[i] can be pushed from P[i-1] in direction D.
   * The block lands at P[i]+D, which must be off-grid or an obstacle.
   */
  private static placePushableBlocks(
    width: number,
    height: number,
    obstacles: Cell[],
    teleports: TeleportPair[],
    path: Cell[],
    maxBlocks: number,
    rng: SeededRandom,
  ): Cell[] {
    if (maxBlocks <= 0) return [];

    const obsSet = new Set(obstacles.map(cellKey));
    const pathSet = new Set(path.map(cellKey));
    const tpSet = new Set<string>();
    for (const tp of teleports) {
      tpSet.add(cellKey(tp.a));
      tpSet.add(cellKey(tp.b));
    }

    // Find candidate positions
    const candidates: Cell[] = [];
    for (let i = 1; i < path.length - 1; i++) {
      const prev = path[i - 1];
      const cur = path[i];
      // Can't put block on a teleport cell
      if (tpSet.has(cellKey(cur))) continue;
      // Direction of approach
      const dx = cur.x - prev.x;
      const dy = cur.y - prev.y;
      // Only works for orthogonal moves (not teleport jumps)
      if (Math.abs(dx) + Math.abs(dy) !== 1) continue;
      // Landing cell for the pushed block
      const landing: Cell = { x: cur.x + dx, y: cur.y + dy };
      // Block must land on a free in-bounds non-obstacle cell
      const inBounds =
        landing.x >= 0 &&
        landing.x < width &&
        landing.y >= 0 &&
        landing.y < height;
      if (!inBounds) continue;
      if (obsSet.has(cellKey(landing))) continue;
      // Landing must not be on the solution path or a teleport cell
      if (pathSet.has(cellKey(landing))) continue;
      if (tpSet.has(cellKey(landing))) continue;
      candidates.push(cur);
    }

    if (candidates.length === 0) return [];

    const count = Math.min(
      rng.nextInt(1, maxBlocks + 1),
      candidates.length,
      2, // max 2 pushable blocks per puzzle to keep it manageable
    );
    return rng.shuffle(candidates).slice(0, count);
  }

  /**
   * Warnsdorff's greedy heuristic for Hamiltonian paths.
   * Mandatory-teleport-aware: stepping onto a teleport cell automatically
   * visits the partner too. Uses only orthogonal neighbors for candidate
   * selection (walls are added after path generation).
   */
  private static warnsdorff(
    grid: Grid,
    start: Cell,
    rng: SeededRandom,
  ): Cell[] | null {
    const total = grid.totalCells;
    const path: Cell[] = [start];
    const visited = new Set<string>([cellKey(start)]);

    // If start happens to be a teleport cell, auto-visit partner
    if (grid.isTeleport(start)) {
      const partner = grid.getTeleportDest(start)!;
      if (visited.has(cellKey(partner))) return null;
      path.push(partner);
      visited.add(cellKey(partner));
    }

    while (path.length < total) {
      const current = path[path.length - 1];
      const remaining = total - path.length;

      // Only orthogonal unvisited neighbors (no teleport edges)
      let candidates = grid
        .getOrthogonalNeighbors(current)
        .filter((n) => !visited.has(cellKey(n)));

      // Mandatory teleport constraints:
      // - teleport cells need their partner unvisited + room for 2 cells
      candidates = candidates.filter((c) => {
        if (grid.isTeleport(c)) {
          const partner = grid.getTeleportDest(c)!;
          if (visited.has(cellKey(partner))) return false;
          if (remaining < 2) return false;
        }
        return true;
      });

      if (candidates.length === 0) return null;

      // Score: for teleport candidates, evaluate from the partner's perspective
      // (since we continue from the teleport destination)
      const scored = candidates.map((c) => {
        const tempVisited = new Set(visited);
        tempVisited.add(cellKey(c));
        let effectiveCell = c;

        if (grid.isTeleport(c)) {
          const partner = grid.getTeleportDest(c)!;
          tempVisited.add(cellKey(partner));
          effectiveCell = partner;
        }

        const degree = grid
          .getOrthogonalNeighbors(effectiveCell)
          .filter((n) => {
            if (tempVisited.has(cellKey(n))) return false;
            if (grid.isTeleport(n)) {
              const np = grid.getTeleportDest(n)!;
              if (tempVisited.has(cellKey(np))) return false;
            }
            return true;
          }).length;

        return { cell: c, degree, tiebreak: rng.next() };
      });

      scored.sort((a, b) => a.degree - b.degree || a.tiebreak - b.tiebreak);

      const next = scored[0].cell;
      path.push(next);
      visited.add(cellKey(next));

      // Auto-add teleport partner
      if (grid.isTeleport(next)) {
        const partner = grid.getTeleportDest(next)!;
        path.push(partner);
        visited.add(cellKey(partner));
      }
    }

    return path;
  }
}
