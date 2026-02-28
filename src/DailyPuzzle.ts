import { LevelConfig, Level } from "./types";
import { LevelGenerator } from "./LevelGenerator";
import { SeededRandom } from "./SeededRandom";

// ─── Daily puzzle configs (5 levels, progressively harder) ───────────────

export const DAILY_CONFIGS: LevelConfig[] = [
  {
    width: 4,
    height: 4,
    obstacles: 2,
    walls: 0,
    teleports: 0,
    pushableBlocks: 0,
  },
  {
    width: 5,
    height: 5,
    obstacles: 4,
    walls: 2,
    teleports: 0,
    pushableBlocks: 0,
  },
  {
    width: 6,
    height: 5,
    obstacles: 5,
    walls: 3,
    teleports: 1,
    pushableBlocks: 0,
  },
  {
    width: 6,
    height: 6,
    obstacles: 7,
    walls: 4,
    teleports: 1,
    pushableBlocks: 1,
  },
  {
    width: 7,
    height: 6,
    obstacles: 9,
    walls: 5,
    teleports: 1,
    pushableBlocks: 1,
  },
];

// ─── Random difficulty tiers ─────────────────────────────────────────────

export type RandomDifficulty = "easy" | "tricky" | "expert";

export const RANDOM_CONFIGS: Record<RandomDifficulty, LevelConfig> = {
  easy: {
    width: 5,
    height: 5,
    obstacles: 4,
    walls: 2,
    teleports: 0,
    pushableBlocks: 0,
  },
  tricky: {
    width: 6,
    height: 6,
    obstacles: 7,
    walls: 4,
    teleports: 1,
    pushableBlocks: 0,
  },
  expert: {
    width: 7,
    height: 7,
    obstacles: 10,
    walls: 5,
    teleports: 1,
    pushableBlocks: 1,
  },
};

export const RANDOM_LABELS: Record<RandomDifficulty, string> = {
  easy: "Easy",
  tricky: "Tricky",
  expert: "Expert",
};

// ─── Survival mode configs (progressively harder) ───────────────────────

export const SURVIVAL_CONFIGS: LevelConfig[] = [
  {
    width: 4,
    height: 4,
    obstacles: 2,
    walls: 0,
    teleports: 0,
    pushableBlocks: 0,
  },
  {
    width: 4,
    height: 5,
    obstacles: 3,
    walls: 1,
    teleports: 0,
    pushableBlocks: 0,
  },
  {
    width: 5,
    height: 5,
    obstacles: 4,
    walls: 2,
    teleports: 0,
    pushableBlocks: 0,
  },
  {
    width: 5,
    height: 5,
    obstacles: 5,
    walls: 3,
    teleports: 1,
    pushableBlocks: 0,
  },
  {
    width: 5,
    height: 6,
    obstacles: 5,
    walls: 3,
    teleports: 1,
    pushableBlocks: 0,
  },
  {
    width: 6,
    height: 6,
    obstacles: 7,
    walls: 4,
    teleports: 1,
    pushableBlocks: 1,
  },
  {
    width: 6,
    height: 6,
    obstacles: 8,
    walls: 5,
    teleports: 1,
    pushableBlocks: 1,
  },
  {
    width: 7,
    height: 6,
    obstacles: 9,
    walls: 5,
    teleports: 1,
    pushableBlocks: 1,
  },
];

// ─── Generation helpers ─────────────────────────────────────────────────

function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function generateDaily(levelIndex: number): Level {
  const config = DAILY_CONFIGS[Math.min(levelIndex, DAILY_CONFIGS.length - 1)];
  const seed = `daily-${todayKey()}-${levelIndex}`;
  const rng = SeededRandom.fromString(seed);
  return LevelGenerator.generate(config, rng);
}

export function makeRandomSeed(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function generateRandom(
  difficulty: RandomDifficulty,
  seed?: string,
): Level {
  const config = RANDOM_CONFIGS[difficulty];
  const s = seed ?? makeRandomSeed();
  const rng = SeededRandom.fromString(`rand-${difficulty}-${s}`);
  return LevelGenerator.generate(config, rng);
}

export function generateSurvival(score: number): Level {
  const idx = Math.min(score, SURVIVAL_CONFIGS.length - 1);
  const config = SURVIVAL_CONFIGS[idx];
  const rng = SeededRandom.fromString(
    `survival-${Date.now()}-${score}-${Math.random()}`,
  );
  return LevelGenerator.generate(config, rng);
}
