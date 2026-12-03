import type { BotDifficulty } from "./botPersonality";
import type { EngineCandidateMove } from "../engine/candidateMoves";
export function selectCandidateByDifficulty(
    difficulty: BotDifficulty,
    candidateMoves: EngineCandidateMove[],
    randomSource:()=>number=Math.random
  ) {
    if (candidateMoves.length === 0) {
      return null;
    }

    if (difficulty === "Impossible" || difficulty === "Nightmare Mode") {
      return candidateMoves[0];
    }

    const windowSize =
      difficulty === "Boss Mode" ? 2 : difficulty === "Hard" ? 2 : difficulty === "Normal" ? 3 : 4;
    const pool = candidateMoves.slice(0, Math.min(windowSize, candidateMoves.length));
    const random = randomSource();

    if (difficulty === "Boss Mode") {
      return random < 0.82 || pool.length === 1 ? pool[0] : pool[1];
    }

    if (difficulty === "Hard") {
      return random < 0.78 || pool.length === 1 ? pool[0] : pool[Math.min(1, pool.length - 1)];
    }

    if (difficulty === "Normal") {
      if (random < 0.58 || pool.length === 1) {
        return pool[0];
      }
      if (random < 0.84 || pool.length === 2) {
        return pool[Math.min(1, pool.length - 1)];
      }
      return pool[Math.min(2, pool.length - 1)];
    }

    if (random < 0.36 || pool.length === 1) {
      return pool[0];
    }
    if (random < 0.63 || pool.length === 2) {
      return pool[Math.min(1, pool.length - 1)];
    }
    if (random < 0.84 || pool.length === 3) {
      return pool[Math.min(2, pool.length - 1)];
    }
    return pool[Math.min(3, pool.length - 1)];
  }
