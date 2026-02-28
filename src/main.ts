import {
  generateDaily,
  generateRandom,
  generateSurvival,
  makeRandomSeed,
  DAILY_CONFIGS,
  RANDOM_LABELS,
  RandomDifficulty,
} from "./DailyPuzzle";
import { GameState } from "./GameState";
import { CanvasRenderer } from "./CanvasRenderer";
import { cellKey } from "./Grid";
import { Cell } from "./types";

// ─── Screens & DOM refs ──────────────────────────────────────────────────

const $ = (id: string) => document.getElementById(id)!;
const menuScreen = $("menu-screen");
const levelScreen = $("level-screen");
const gameScreen = $("game-screen");
const winOverlay = $("win-overlay");
const survivalOverlay = $("survival-over");

const gameLabel = $("game-label") as HTMLElement;
const timerEl = $("timer") as HTMLElement;
const progressEl = $("progress") as HTMLElement;
const winTimeEl = $("win-time") as HTMLElement;
const survivalScoreText = $("survival-score-text") as HTMLElement;
const canvas = $("game-canvas") as HTMLCanvasElement;

// ─── State ──────────────────────────────────────────────────────────────

type Mode = "daily" | "random" | "survival";
let mode: Mode = "daily";
let currentDailyIndex = 0;
let currentDifficulty: RandomDifficulty = "easy";
let currentRandomSeed = "";
let gameState: GameState | null = null;
let renderer: CanvasRenderer | null = null;
let hoveredCell: Cell | null = null;
let isDragging = false;
let teleportedThisDrag = false;

// Timer state
let timerStart = 0;
let timerInterval = 0;
let elapsedMs = 0;

// Survival state
let survivalScore = 0;
let survivalTimeLeft = 60; // seconds
let survivalInterval = 0;
let survivalActive = false;

// Daily completion tracking (per day)
const completedDaily = new Set<number>(
  JSON.parse(
    localStorage.getItem(`pathfuzzle-completed-${todayKey()}`) || "[]",
  ) as number[],
);

// Daily times tracking (index → ms)
const dailyTimes: Map<number, number> = new Map(
  Object.entries(
    JSON.parse(
      localStorage.getItem(`pathfuzzle-times-${todayKey()}`) || "{}",
    ) as Record<string, number>,
  ).map(([k, v]) => [Number(k), v]),
);

// Best time trial score for today
let bestTimeTrialScore: number = Number(
  localStorage.getItem(`pathfuzzle-timetrial-${todayKey()}`) || "0",
);

function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function saveDailyCompletion(index: number, ms: number): void {
  completedDaily.add(index);
  localStorage.setItem(
    `pathfuzzle-completed-${todayKey()}`,
    JSON.stringify([...completedDaily]),
  );
  // Only store the best (fastest) time
  const prev = dailyTimes.get(index);
  if (prev === undefined || ms < prev) {
    dailyTimes.set(index, ms);
  }
  localStorage.setItem(
    `pathfuzzle-times-${todayKey()}`,
    JSON.stringify(Object.fromEntries(dailyTimes)),
  );
}

// ─── Screen management + History ────────────────────────────────────────

let suppressPopState = false;

function showScreen(screen: HTMLElement, pushHistory = true): void {
  for (const s of [menuScreen, levelScreen, gameScreen]) {
    s.classList.remove("active");
  }
  screen.classList.add("active");
  winOverlay.classList.add("hidden");
  survivalOverlay.classList.add("hidden");

  if (screen === menuScreen) updateMenuCopyButton();

  if (pushHistory) {
    let hash = "#menu";
    if (screen === levelScreen) hash = "#daily";
    else if (screen === gameScreen) hash = currentHash();
    pushHash(hash);
  }
}

function currentHash(): string {
  if (mode === "daily") return `#daily/${currentDailyIndex}`;
  if (mode === "random")
    return `#random/${currentDifficulty}/${currentRandomSeed}`;
  if (mode === "survival") return "#timetrial";
  return "#menu";
}

function pushHash(hash: string): void {
  if (location.hash === hash) return;
  suppressPopState = true;
  history.pushState(null, "", hash);
  suppressPopState = false;
}

function navigateByHash(hash: string): void {
  if (!hash || hash === "#" || hash === "#menu") {
    stopTimer();
    stopSurvivalTimer();
    cancelAnimationFrame(animFrame);
    gameState = null;
    showScreen(menuScreen, false);
    return;
  }
  if (hash === "#daily") {
    buildLevelSelect();
    showScreen(levelScreen, false);
    return;
  }
  const dailyMatch = hash.match(/^#daily\/(\d+)$/);
  if (dailyMatch) {
    startDaily(parseInt(dailyMatch[1]), false);
    return;
  }
  const randomMatch = hash.match(/^#random\/(easy|tricky|expert)\/(.+)$/);
  if (randomMatch) {
    startRandom(randomMatch[1] as RandomDifficulty, randomMatch[2], false);
    return;
  }
  if (hash === "#timetrial") {
    startSurvival(false);
    return;
  }
  // fallback
  showScreen(menuScreen, false);
}

window.addEventListener("popstate", () => {
  if (suppressPopState) return;
  navigateByHash(location.hash);
});

// ─── Level select ───────────────────────────────────────────────────────

function buildLevelSelect(): void {
  const list = $("level-list");
  list.innerHTML = "";
  DAILY_CONFIGS.forEach((_, i) => {
    const btn = document.createElement("button");
    btn.className = `level-btn${completedDaily.has(i) ? " completed" : ""}`;
    btn.textContent = String(i + 1);
    btn.addEventListener("click", () => startDaily(i));
    list.appendChild(btn);
  });
}

// ─── Timer helpers ──────────────────────────────────────────────────────

function startTimer(): void {
  stopTimer();
  timerStart = performance.now();
  elapsedMs = 0;
  timerInterval = window.setInterval(updateTimerDisplay, 100);
  timerEl.classList.remove("survival");
  updateTimerDisplay();
}

function stopTimer(): void {
  if (timerInterval) clearInterval(timerInterval);
  timerInterval = 0;
}

function updateTimerDisplay(): void {
  elapsedMs = performance.now() - timerStart;
  timerEl.textContent = formatMs(elapsedMs);
}

function formatMs(ms: number): string {
  const sec = Math.floor(ms / 1000);
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function buildScoresText(): string {
  const sections: string[] = [];
  // Time trial
  const ttScore = Math.max(bestTimeTrialScore, survivalScore);
  if (ttScore > 0) {
    sections.push(
      `Pathfuzzle Daily Time Trial — ${ttScore} puzzle${ttScore !== 1 ? "s" : ""} in 60s
      `,
    );
  }
  // Daily challenges
  if (dailyTimes.size > 0) {
    const sorted = [...dailyTimes.entries()].sort((a, b) => a[0] - b[0]);
    for (const [idx, ms] of sorted) {
      sections.push(`Pathfuzzle Daily #${idx + 1} — ${formatMs(ms)}`);
    }
  }
  return sections.join("\n") + "\n\nhttps://maakep.github.io/pathfuzzle";
}

function updateMenuCopyButton(): void {
  const wrap = $("menu-copy-scores");
  wrap.style.display =
    dailyTimes.size > 0 || bestTimeTrialScore > 0 ? "" : "none";
}

// ─── Survival timer ─────────────────────────────────────────────────────

function startSurvivalTimer(): void {
  stopSurvivalTimer();
  survivalTimeLeft = 60;
  survivalActive = true;
  timerEl.classList.add("survival");
  updateSurvivalTimerDisplay();
  survivalInterval = window.setInterval(() => {
    survivalTimeLeft--;
    updateSurvivalTimerDisplay();
    if (survivalTimeLeft <= 0) {
      endSurvival();
    }
  }, 1000);
}

function stopSurvivalTimer(): void {
  if (survivalInterval) clearInterval(survivalInterval);
  survivalInterval = 0;
  survivalActive = false;
}

function updateSurvivalTimerDisplay(): void {
  timerEl.textContent = `${survivalTimeLeft}s`;
}

function endSurvival(): void {
  stopSurvivalTimer();
  survivalActive = false;
  // Save best time trial score for today
  if (survivalScore > bestTimeTrialScore) {
    bestTimeTrialScore = survivalScore;
    localStorage.setItem(
      `pathfuzzle-timetrial-${todayKey()}`,
      String(bestTimeTrialScore),
    );
  }
  survivalScoreText.textContent = `You solved ${survivalScore} puzzle${survivalScore !== 1 ? "s" : ""} in 60 seconds!`;
  survivalOverlay.classList.remove("hidden");
}

// ─── Start game ─────────────────────────────────────────────────────────

function startDaily(index: number, push = true): void {
  mode = "daily";
  currentDailyIndex = index;
  const level = generateDaily(index);
  gameLabel.textContent = `Daily #${index + 1}`;
  startGame(level, push);
  startTimer();
}

function startRandom(
  difficulty: RandomDifficulty,
  seed?: string,
  push = true,
): void {
  mode = "random";
  currentDifficulty = difficulty;
  currentRandomSeed = seed ?? makeRandomSeed();
  const level = generateRandom(difficulty, currentRandomSeed);
  gameLabel.textContent = `${RANDOM_LABELS[difficulty]}`;
  startGame(level, push);
  startTimer();
}

function startSurvival(push = true): void {
  mode = "survival";
  survivalScore = 0;
  const level = generateSurvival(survivalScore);
  gameLabel.textContent = `Time Trial: 0 solved`;
  startGame(level, push);
  startSurvivalTimer();
}

function startGame(level: import("./types").Level, push = true): void {
  gameState = new GameState(level);
  renderer = new CanvasRenderer(canvas);
  hoveredCell = null;
  showScreen(gameScreen, push);
  requestAnimationFrame(() => {
    renderer!.setup(gameState!.grid);
    renderLoop();
  });
}

// ─── Handle win ─────────────────────────────────────────────────────────

function handleWin(): void {
  if (mode === "survival") {
    survivalScore++;
    gameLabel.textContent = `Time Trial: ${survivalScore} solved`;
    if (survivalActive) {
      // Immediately start next puzzle
      const level = generateSurvival(survivalScore);
      gameState = new GameState(level);
      renderer!.setup(gameState.grid);
      hoveredCell = null;
    }
    return;
  }

  stopTimer();

  if (mode === "daily") {
    saveDailyCompletion(currentDailyIndex, elapsedMs);
  }

  // Configure win overlay buttons based on mode
  const btnNext = $("btn-next") as HTMLElement;
  const btnCopyTime = $("btn-copy-time") as HTMLElement;

  if (mode === "random") {
    // Practice: show Next Puzzle, hide Copy Time
    btnNext.style.display = "";
    btnNext.textContent = "Next Puzzle";
    btnCopyTime.style.display = "none";
  } else if (mode === "daily") {
    const isLast = currentDailyIndex >= DAILY_CONFIGS.length - 1;
    if (isLast) {
      // Last daily: hide Next, show Copy as primary action
      btnNext.style.display = "none";
      btnCopyTime.style.display = "";
    } else {
      // More dailies: show both
      btnNext.style.display = "";
      btnNext.textContent = "Next Puzzle";
      btnCopyTime.style.display = "";
    }
  }

  winTimeEl.textContent = `Time: ${formatMs(elapsedMs)}`;
  winOverlay.classList.remove("hidden");
}

// ─── Render loop ────────────────────────────────────────────────────────

let animFrame = 0;

function renderLoop(): void {
  if (!gameState || !renderer) return;
  cancelAnimationFrame(animFrame);

  const draw = () => {
    if (!gameState || !renderer) return;
    renderer.render(gameState, hoveredCell, performance.now());
    progressEl.textContent = `${gameState.progress.visited}/${gameState.progress.total}`;
    animFrame = requestAnimationFrame(draw);
  };
  draw();
}

// ─── Move helpers (auto-teleport + undo through teleport pairs) ─────────

function performMove(cell: Cell): boolean {
  if (!gameState) return false;
  if (!gameState.canMoveTo(cell)) return false;
  gameState.moveTo(cell);

  // Auto-teleport: if we landed on a teleport cell, jump to destination
  // But only once per drag to prevent teleport spam
  if (!teleportedThisDrag && !gameState.completed && gameState.currentCell) {
    const dest = gameState.grid.getTeleportDest(gameState.currentCell);
    if (dest && gameState.canMoveTo(dest)) {
      gameState.moveTo(dest);
      teleportedThisDrag = true;
    }
  }

  if (gameState.completed) handleWin();
  return true;
}

function performUndo(): void {
  if (!gameState || gameState.path.length === 0) return;

  // If the last step was an auto-teleport (non-adjacent pair), undo both
  const path = gameState.path;
  if (path.length >= 2) {
    const curr = path[path.length - 1];
    const prev = path[path.length - 2];
    const dx = Math.abs(curr.x - prev.x);
    const dy = Math.abs(curr.y - prev.y);
    if (dx + dy !== 1) {
      // Non-adjacent = teleport jump — undo both steps
      gameState.undo();
      gameState.undo();
      teleportedThisDrag = false;
      return;
    }
  }

  gameState.undo();
}

// ─── Input: Mouse & Touch ───────────────────────────────────────────────

function getCanvasCell(e: MouseEvent | Touch): Cell | null {
  if (!renderer || !gameState) return null;
  const rect = canvas.getBoundingClientRect();
  const x = (e as any).clientX - rect.left;
  const y = (e as any).clientY - rect.top;
  return renderer.getCellFromPixel(x, y, gameState.grid);
}

canvas.addEventListener("mousedown", (e) => {
  isDragging = true;
  teleportedThisDrag = false;
  const cell = getCanvasCell(e);
  if (cell) handleCellClick(cell);
});

canvas.addEventListener("mousemove", (e) => {
  hoveredCell = getCanvasCell(e);
  if (isDragging && hoveredCell) handleCellDrag(hoveredCell);
});

window.addEventListener("mouseup", () => {
  isDragging = false;
  teleportedThisDrag = false;
});

canvas.addEventListener("mouseleave", () => {
  hoveredCell = null;
});

canvas.addEventListener(
  "touchstart",
  (e) => {
    e.preventDefault();
    isDragging = true;
    teleportedThisDrag = false;
    const cell = getCanvasCell(e.touches[0]);
    if (cell) {
      hoveredCell = cell;
      handleCellClick(cell);
    }
  },
  { passive: false },
);

canvas.addEventListener(
  "touchmove",
  (e) => {
    e.preventDefault();
    const cell = getCanvasCell(e.touches[0]);
    if (cell) {
      hoveredCell = cell;
      handleCellDrag(cell);
    }
  },
  { passive: false },
);

canvas.addEventListener("touchend", () => {
  isDragging = false;
  teleportedThisDrag = false;
});

/** Click: start cell, multi-step undo, or single forward move. */
function handleCellClick(cell: Cell): void {
  if (!gameState) return;

  // Backwards path-erasing: click on a previous path cell to undo back to it
  if (gameState.isVisited(cell) && gameState.started) {
    let idx = gameState.getPathIndex(cell);
    if (idx >= 0 && idx < gameState.path.length - 1) {
      // Don't land on a teleport source — go one step further back
      if (gameState.isTeleportSource(idx)) {
        idx = Math.max(0, idx - 1);
      }
      gameState.undoTo(idx);
      return;
    }
  }

  performMove(cell);
}

/** Drag: single-step forward or single-step backward (hover previous cell). */
function handleCellDrag(cell: Cell): void {
  if (!gameState) return;

  if (gameState.path.length >= 2) {
    const path = gameState.path;
    const prev = path[path.length - 2];

    // Direct backward: hovering over the previous cell
    if (cell.x === prev.x && cell.y === prev.y) {
      performUndo();
      return;
    }

    // If last move was auto-teleport, also allow backward via the cell before the teleport source
    if (path.length >= 3) {
      const curr = path[path.length - 1];
      const dx = Math.abs(curr.x - prev.x);
      const dy = Math.abs(curr.y - prev.y);
      if (dx + dy !== 1) {
        // On teleport dest; prev is teleport source (non-adjacent)
        const beforeTP = path[path.length - 3];
        if (cell.x === beforeTP.x && cell.y === beforeTP.y) {
          performUndo();
          return;
        }
      }
    }
  }

  // Forward move
  performMove(cell);
}

// ─── Input: Keyboard ────────────────────────────────────────────────────

const keyDirMap: Record<string, Cell> = {
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  w: { x: 0, y: -1 },
  s: { x: 0, y: 1 },
  a: { x: -1, y: 0 },
  d: { x: 1, y: 0 },
};

document.addEventListener("keydown", (e) => {
  // Space key: trigger primary button on visible overlay
  if (e.key === " ") {
    e.preventDefault();
    if (!winOverlay.classList.contains("hidden")) {
      ($("btn-next") as HTMLButtonElement).click();
      return;
    }
    if (!survivalOverlay.classList.contains("hidden")) {
      ($("btn-survival-retry") as HTMLButtonElement).click();
      return;
    }
    return;
  }

  if (!gameState || !gameScreen.classList.contains("active")) return;
  if (winOverlay.classList.contains("hidden") === false) return;
  if (survivalOverlay.classList.contains("hidden") === false) return;

  const key = e.key;

  // Undo
  if (key === "z" || key === "u") {
    performUndo();
    return;
  }

  // Reset
  if (key === "r") {
    gameState.reset();
    if (mode !== "survival") startTimer();
    return;
  }

  // Direction
  const dir = keyDirMap[key];
  if (dir) {
    // Reset teleport flag for keyboard moves
    teleportedThisDrag = false;

    // Auto-start: if not started, place on start cell first
    if (!gameState.started) {
      performMove(gameState.level.start);
      if (!gameState.started) return; // shouldn't happen, but guard
    }

    const target: Cell = {
      x: gameState.currentCell!.x + dir.x,
      y: gameState.currentCell!.y + dir.y,
    };

    // Arrow key backward: if target is the previous cell in path, undo
    if (gameState.path.length >= 2) {
      const prev = gameState.path[gameState.path.length - 2];
      if (target.x === prev.x && target.y === prev.y) {
        performUndo();
        hoveredCell = gameState.currentCell;
        return;
      }
    }

    if (performMove(target)) {
      hoveredCell = gameState.currentCell;
    }
    return;
  }

  // Debug: 'n' to regenerate current puzzle type
  if (key === "n") {
    if (mode === "daily") startDaily(currentDailyIndex);
    else if (mode === "random") startRandom(currentDifficulty);
    else if (mode === "survival" && survivalActive) {
      const level = generateSurvival(survivalScore);
      gameState = new GameState(level);
      renderer!.setup(gameState.grid);
      hoveredCell = null;
    }
    return;
  }
});

// ─── Button handlers ────────────────────────────────────────────────────

$("btn-daily").addEventListener("click", () => {
  buildLevelSelect();
  showScreen(levelScreen);
});

$("btn-easy").addEventListener("click", () => startRandom("easy"));
$("btn-tricky").addEventListener("click", () => startRandom("tricky"));
$("btn-expert").addEventListener("click", () => startRandom("expert"));
$("btn-timetrial").addEventListener("click", () => startSurvival());

$("btn-back-menu").addEventListener("click", () => {
  showScreen(menuScreen);
});
$("btn-back").addEventListener("click", () => {
  stopTimer();
  stopSurvivalTimer();
  cancelAnimationFrame(animFrame);
  gameState = null;
  // Go back in history rather than jumping to menu
  history.back();
});

$("btn-undo").addEventListener("click", () => {
  if (gameState) performUndo();
});
$("btn-reset").addEventListener("click", () => {
  gameState?.reset();
  if (mode !== "survival") startTimer();
});

// Win overlay buttons
$("btn-next").addEventListener("click", () => {
  winOverlay.classList.add("hidden");
  if (mode === "daily") {
    const next = currentDailyIndex + 1;
    if (next < DAILY_CONFIGS.length) {
      startDaily(next);
    } else {
      showScreen(menuScreen);
    }
  } else {
    startRandom(currentDifficulty);
  }
});

$("btn-win-menu").addEventListener("click", () => {
  winOverlay.classList.add("hidden");
  showScreen(menuScreen);
});

$("btn-copy-time").addEventListener("click", () => {
  const text = buildScoresText();
  navigator.clipboard.writeText(text).catch(() => {});
  ($("btn-copy-time") as HTMLButtonElement).textContent = "Copied!";
  setTimeout(() => {
    ($("btn-copy-time") as HTMLButtonElement).textContent = "Copy Scores";
  }, 1500);
});

// Survival overlay buttons
$("btn-survival-retry").addEventListener("click", () => {
  survivalOverlay.classList.add("hidden");
  startSurvival();
});

$("btn-survival-menu").addEventListener("click", () => {
  survivalOverlay.classList.add("hidden");
  cancelAnimationFrame(animFrame);
  gameState = null;
  showScreen(menuScreen);
});

$("btn-copy-score").addEventListener("click", () => {
  const text = buildScoresText();
  navigator.clipboard.writeText(text).catch(() => {});
  ($("btn-copy-score") as HTMLButtonElement).textContent = "Copied!";
  setTimeout(() => {
    ($("btn-copy-score") as HTMLButtonElement).textContent = "Copy Score";
  }, 1500);
});

$("btn-menu-copy").addEventListener("click", () => {
  const text = buildScoresText();
  navigator.clipboard.writeText(text).catch(() => {});
  ($("btn-menu-copy") as HTMLButtonElement).textContent = "📋 Copied!";
  setTimeout(() => {
    ($("btn-menu-copy") as HTMLButtonElement).textContent =
      "📋 Copy Daily Scores";
  }, 1500);
});

// ─── Init: route from URL on load ─────────────────────────────────

updateMenuCopyButton();
navigateByHash(location.hash);
