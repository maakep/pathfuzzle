import { Cell } from "./types";
import { GameState } from "./GameState";
import { Grid, cellKey, wallKey } from "./Grid";
import { theme } from "./theme";

/**
 * Renders the puzzle grid and game state to an HTML5 Canvas.
 * Draws cells, walls between cells, teleport indicators, pushable blocks,
 * the player's path, and animations.
 */
export class CanvasRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private cellSize = 0;
  private gridOffsetX = 0;
  private gridOffsetY = 0;
  private displayWidth = 0;
  private displayHeight = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d")!;
  }

  setup(grid: Grid): void {
    const container = this.canvas.parentElement!;
    const containerW = container.clientWidth;
    const containerH = container.clientHeight;

    const maxCellW = (containerW - 40) / grid.width;
    const maxCellH = (containerH - 40) / grid.height;
    this.cellSize = Math.min(Math.floor(Math.min(maxCellW, maxCellH)), 90);

    const gridW = this.cellSize * grid.width;
    const gridH = this.cellSize * grid.height;

    this.gridOffsetX = Math.floor((containerW - gridW) / 2);
    this.gridOffsetY = Math.floor((containerH - gridH) / 2);

    this.displayWidth = containerW;
    this.displayHeight = containerH;

    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = containerW * dpr;
    this.canvas.height = containerH * dpr;
    this.canvas.style.width = containerW + "px";
    this.canvas.style.height = containerH + "px";
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  getCellFromPixel(px: number, py: number, grid: Grid): Cell | null {
    const x = Math.floor((px - this.gridOffsetX) / this.cellSize);
    const y = Math.floor((py - this.gridOffsetY) / this.cellSize);
    if (x >= 0 && x < grid.width && y >= 0 && y < grid.height) {
      return { x, y };
    }
    return null;
  }

  private cellRect(cell: Cell) {
    const gap = Math.max(2, this.cellSize * theme.cellGap);
    const half = gap / 2;
    const x = this.gridOffsetX + cell.x * this.cellSize + half;
    const y = this.gridOffsetY + cell.y * this.cellSize + half;
    const w = this.cellSize - gap;
    const h = this.cellSize - gap;
    return { x, y, w, h, cx: x + w / 2, cy: y + h / 2 };
  }

  render(state: GameState, hoveredCell: Cell | null, time: number): void {
    const ctx = this.ctx;
    const grid = state.grid;
    const level = state.level;

    // Clear
    ctx.fillStyle = theme.background;
    ctx.fillRect(0, 0, this.displayWidth, this.displayHeight);

    const validMoves = new Set(state.getValidMoves().map(cellKey));
    const radius = Math.max(2, this.cellSize * theme.cellRadius);

    // Build teleport lookup for rendering
    const teleportCells = new Map<string, number>();
    level.teleports.forEach((tp, i) => {
      teleportCells.set(cellKey(tp.a), i);
      teleportCells.set(cellKey(tp.b), i);
    });

    // ---- Draw cells ----
    for (let y = 0; y < grid.height; y++) {
      for (let x = 0; x < grid.width; x++) {
        const cell: Cell = { x, y };
        const r = this.cellRect(cell);

        // Obstacle
        if (grid.isObstacle(cell)) {
          ctx.fillStyle = theme.cellObstacle;
          this.roundRect(r.x, r.y, r.w, r.h, radius);
          ctx.fill();
          continue;
        }

        const isStart = cell.x === level.start.x && cell.y === level.start.y;
        const isGoal = cell.x === level.goal.x && cell.y === level.goal.y;
        const isVisited = state.isVisited(cell);
        const isCurrent =
          state.currentCell !== null &&
          cell.x === state.currentCell.x &&
          cell.y === state.currentCell.y;
        const isValid = validMoves.has(cellKey(cell));
        const isHovered =
          hoveredCell !== null &&
          cell.x === hoveredCell.x &&
          cell.y === hoveredCell.y;
        const isTeleport = teleportCells.has(cellKey(cell));
        const isBlock = state.isBlock(cell);

        // Determine fill color
        let fillColor = theme.cellEmpty;
        if (isCurrent) {
          fillColor = theme.cellCurrent;
        } else if (isVisited) {
          fillColor = theme.cellVisited;
        } else if (isStart && !state.started) {
          fillColor = theme.cellStart;
        } else if (isGoal) {
          const canReach = state.path.length === grid.totalCells - 1;
          fillColor = canReach ? theme.cellGoal : theme.cellGoalLocked;
        }

        // Background
        ctx.fillStyle = fillColor;
        this.roundRect(r.x, r.y, r.w, r.h, radius);
        ctx.fill();

        // Teleport glow (behind everything else on the cell)
        if (isTeleport && !isVisited && !isCurrent) {
          const pulse = Math.sin((time / 1000) * Math.PI * 1.8) * 0.12 + 0.88;
          ctx.fillStyle = theme.teleportGlow;
          ctx.globalAlpha = pulse;
          this.roundRect(r.x, r.y, r.w, r.h, radius);
          ctx.fill();
          ctx.globalAlpha = 1;
        }

        // Valid move highlight
        if (isValid && !isVisited && !isBlock) {
          ctx.fillStyle = isHovered
            ? theme.cellValidMoveHover
            : theme.cellValidMove;
          this.roundRect(r.x, r.y, r.w, r.h, radius);
          ctx.fill();
        }

        // Pushable block
        if (isBlock) {
          const blockInset = r.w * 0.12;
          ctx.fillStyle = theme.blockFill;
          this.roundRect(
            r.x + blockInset,
            r.y + blockInset,
            r.w - blockInset * 2,
            r.h - blockInset * 2,
            radius * 0.7,
          );
          ctx.fill();
          ctx.strokeStyle = theme.blockStroke;
          ctx.lineWidth = 2;
          this.roundRect(
            r.x + blockInset,
            r.y + blockInset,
            r.w - blockInset * 2,
            r.h - blockInset * 2,
            radius * 0.7,
          );
          ctx.stroke();

          // Directional push arrows — only show for directions the block can actually be pushed
          const pushDirs = state.getPushDirections(cell);
          if (pushDirs.length > 0) {
            const arrowLen = r.w * 0.18;
            const arrowHead = arrowLen * 0.55;
            for (const d of pushDirs) {
              const ox = d.x * r.w * 0.28;
              const oy = d.y * r.h * 0.28;
              const ax = r.cx + ox;
              const ay = r.cy + oy;
              const tipX = ax + d.x * arrowLen;
              const tipY = ay + d.y * arrowLen;
              ctx.strokeStyle = theme.blockArrow;
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.moveTo(ax, ay);
              ctx.lineTo(tipX, tipY);
              ctx.stroke();
              // Arrow head
              ctx.beginPath();
              ctx.moveTo(tipX, tipY);
              if (d.x !== 0) {
                ctx.lineTo(tipX - d.x * arrowHead, tipY - arrowHead * 0.5);
                ctx.lineTo(tipX - d.x * arrowHead, tipY + arrowHead * 0.5);
              } else {
                ctx.lineTo(tipX - arrowHead * 0.5, tipY - d.y * arrowHead);
                ctx.lineTo(tipX + arrowHead * 0.5, tipY - d.y * arrowHead);
              }
              ctx.closePath();
              ctx.fillStyle = theme.blockArrow;
              ctx.fill();
            }
          }
        }

        // Teleport symbol
        if (isTeleport && !isVisited && !isCurrent && !isBlock) {
          const tpIdx = teleportCells.get(cellKey(cell))!;
          const symbols = ["◆", "◆", "◆"];
          const sym = symbols[tpIdx % symbols.length];
          const fontSize = Math.floor(r.w * 0.4);
          ctx.fillStyle = theme.teleportA;
          ctx.font = `${fontSize}px system-ui, sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(sym, r.cx, r.cy + 1);
        }

        // Start indicator
        if (isStart && !state.started) {
          const pulse =
            Math.sin((time / 1000) * Math.PI * theme.pulseSpeed) * 0.12 + 0.88;
          const fontSize = Math.floor(r.w * 0.42 * pulse);
          ctx.fillStyle = theme.textPrimary;
          ctx.font = `800 ${fontSize}px system-ui, sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText("S", r.cx, r.cy + 1);
        }

        // Goal indicator
        if (isGoal && !isVisited) {
          const canReach = state.path.length === grid.totalCells - 1;
          const pulse = canReach
            ? Math.sin((time / 1000) * Math.PI * theme.pulseSpeed) * 0.15 + 0.85
            : 1;
          const fontSize = Math.floor(r.w * 0.45 * pulse);
          ctx.fillStyle = canReach ? theme.textPrimary : theme.textSecondary;
          ctx.font = `${fontSize}px system-ui, sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText("★", r.cx, r.cy + 1);
        }
      }
    }

    // ---- Draw walls ----
    this.drawWalls(level.walls, grid);

    // ---- Draw teleport connection lines ----
    for (const tp of level.teleports) {
      if (state.isVisited(tp.a) && state.isVisited(tp.b)) continue;
      const rA = this.cellRect(tp.a);
      const rB = this.cellRect(tp.b);
      ctx.beginPath();
      ctx.setLineDash([4, 6]);
      ctx.strokeStyle = theme.teleportA;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.3 + Math.sin((time / 1000) * Math.PI * 1.5) * 0.15;
      ctx.moveTo(rA.cx, rA.cy);
      ctx.lineTo(rB.cx, rB.cy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }

    // ---- Draw path line ----
    if (state.path.length > 1) {
      ctx.beginPath();
      ctx.strokeStyle = theme.pathLine;
      ctx.lineWidth = Math.max(3, this.cellSize * theme.pathLineWidth);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      for (let i = 0; i < state.path.length; i++) {
        const r = this.cellRect(state.path[i]);
        if (i === 0) ctx.moveTo(r.cx, r.cy);
        else ctx.lineTo(r.cx, r.cy);
      }
      ctx.stroke();
    }

    // ---- Current cell pulse dot ----
    if (state.currentCell && !state.completed) {
      const r = this.cellRect(state.currentCell);
      const pulse = Math.sin((time / 1000) * Math.PI * 3) * 0.15 + 0.85;
      const dotR = r.w * 0.13 * pulse;
      ctx.beginPath();
      ctx.arc(r.cx, r.cy, dotR, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
      ctx.fill();
    }

    // ---- Win flash ----
    if (state.completed) {
      const flash = Math.sin((time / 1000) * Math.PI * 1.5) * 0.04 + 0.06;
      ctx.fillStyle = `rgba(6, 214, 160, ${flash})`;
      ctx.fillRect(0, 0, this.displayWidth, this.displayHeight);
    }
  }

  /** Draw walls as thick red lines between cells. */
  private drawWalls(walls: { a: Cell; b: Cell }[], grid: Grid): void {
    const ctx = this.ctx;
    const wallW = Math.max(3, this.cellSize * theme.wallWidth);
    const gap = Math.max(2, this.cellSize * theme.cellGap);

    ctx.strokeStyle = theme.wallColor;
    ctx.lineWidth = wallW;
    ctx.lineCap = "round";

    for (const w of walls) {
      const rA = this.cellRect(w.a);
      const rB = this.cellRect(w.b);

      // Determine if wall is horizontal or vertical
      if (w.a.y === w.b.y) {
        // Vertical wall (between left/right neighbors)
        const wallX = Math.min(rA.x + rA.w, rB.x + rB.w);
        const midX = wallX + gap / 2;
        const topY = Math.min(rA.y, rB.y) + 2;
        const botY = Math.max(rA.y + rA.h, rB.y + rB.h) - 2;
        ctx.beginPath();
        ctx.moveTo(midX, topY);
        ctx.lineTo(midX, botY);
        ctx.stroke();
      } else {
        // Horizontal wall (between top/bottom neighbors)
        const wallY = Math.min(rA.y + rA.h, rB.y + rB.h);
        const midY = wallY + gap / 2;
        const leftX = Math.min(rA.x, rB.x) + 2;
        const rightX = Math.max(rA.x + rA.w, rB.x + rB.w) - 2;
        ctx.beginPath();
        ctx.moveTo(leftX, midY);
        ctx.lineTo(rightX, midY);
        ctx.stroke();
      }
    }
  }

  private roundRect(
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ): void {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
}
