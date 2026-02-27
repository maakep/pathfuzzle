/** Visual theme constants for the Pathfuzzle renderer. */
export const theme = {
  // Background
  background: "#1B1B3A",

  // Grid cells
  cellEmpty: "#2E2E5E",
  cellHover: "#3D3D7E",
  cellGap: 0.08,
  cellRadius: 0.14,

  // Special cells
  cellStart: "#00B4D8",
  cellGoal: "#06D6A0",
  cellGoalLocked: "#1A5040",
  cellObstacle: "#131328",

  // Path
  cellVisited: "#FF6B6B",
  cellCurrent: "#FFD166",
  pathLine: "rgba(255, 107, 107, 0.5)",
  pathLineWidth: 0.22,

  // Valid-move overlay
  cellValidMove: "rgba(255, 255, 255, 0.12)",
  cellValidMoveHover: "rgba(255, 255, 255, 0.22)",

  // Teleport
  teleportA: "#C084FC", // purple
  teleportB: "#C084FC",
  teleportGlow: "rgba(192, 132, 252, 0.35)",

  // Pushable block
  blockFill: "#FF9F1C",
  blockStroke: "#CC7A00",
  blockArrow: "rgba(255, 255, 255, 0.6)",

  // Walls
  wallColor: "#FF6B6B",
  wallWidth: 0.08, // as fraction of cellSize

  // Text
  textPrimary: "#FFFFFF",
  textSecondary: "#666677",

  // Animation
  pulseSpeed: 2.4,
};
