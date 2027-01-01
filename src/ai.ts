import { type AIDifficulty, type GameState, type Letter } from './game.js';

export interface AIMove {
  row: number;
  col: number;
  letter: Letter;
}

const DIRECTIONS: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
];

function countSosAt(cells: GameState['cells'], rows: number, cols: number, row: number, col: number): number {
  let count = 0;
  for (const [rowStep, colStep] of DIRECTIONS) {
    for (let offset = -2; offset <= 0; offset += 1) {
      const startRow = row + rowStep * offset;
      const startCol = col + colStep * offset;
      const endRow = startRow + rowStep * 2;
      const endCol = startCol + colStep * 2;
      if (startRow < 0 || startRow >= rows || endRow < 0 || endRow >= rows
        || startCol < 0 || startCol >= cols || endCol < 0 || endCol >= cols) continue;
      if (cells[startRow * cols + startCol]?.letter === 'S'
        && cells[(startRow + rowStep) * cols + startCol + colStep]?.letter === 'O'
        && cells[endRow * cols + endCol]?.letter === 'S') count += 1;
    }
  }
  return count;
}

function pickRandom<T>(items: T[], random: () => number): T {
  const index = Math.min(items.length - 1, Math.floor(random() * items.length));
  return items[index];
}

function randomLegalMove(state: GameState, emptyIndices: number[], random: () => number): AIMove {
  const index = pickRandom(emptyIndices, random);
  return {
    row: Math.floor(index / state.cols),
    col: index % state.cols,
    letter: random() < 0.5 ? 'S' : 'O',
  };
}

export function chooseAIMove(
  state: GameState,
  difficulty: AIDifficulty = 'medium',
  random: () => number = Math.random,
): AIMove | null {
  if (state.phase !== 'playing') return null;

  const player = state.players[state.currentPlayerIndex];
  if (!player?.isAI) return null;

  const emptyIndices = state.cells.flatMap((cell, index) => cell === null ? [index] : []);
  if (emptyIndices.length === 0) return null;
  if (difficulty === 'easy') return randomLegalMove(state, emptyIndices, random);
  if (difficulty === 'medium' && random() < 0.35) return randomLegalMove(state, emptyIndices, random);

  const workingCells = [...state.cells];
  const scoringMoves: Array<AIMove & { score: number }> = [];
  let highestScore = 0;

  for (const index of emptyIndices) {
    const row = Math.floor(index / state.cols);
    const col = index % state.cols;
    for (const letter of ['S', 'O'] as const) {
      workingCells[index] = { letter, playerId: player.id };
      const score = countSosAt(workingCells, state.rows, state.cols, row, col);
      workingCells[index] = null;
      if (score > highestScore) {
        highestScore = score;
        scoringMoves.length = 0;
      }
      if (score === highestScore && score > 0) {
        scoringMoves.push({ row, col, letter, score });
      }
    }
  }

  if (highestScore > 0) {
    const { row, col, letter } = pickRandom(scoringMoves, random);
    return { row, col, letter };
  }

  if (difficulty === 'medium') return randomLegalMove(state, emptyIndices, random);

  if (emptyIndices.length >= state.cells.length - 1) {
    return randomLegalMove(state, emptyIndices, random);
  }

  let bestThreatCount = Number.POSITIVE_INFINITY;
  const safestMoves: AIMove[] = [];
  for (const index of emptyIndices) {
    const row = Math.floor(index / state.cols);
    const col = index % state.cols;
    for (const letter of ['S', 'O'] as const) {
      workingCells[index] = { letter, playerId: player.id };
      let threats = 0;

      for (const threatIndex of emptyIndices) {
        if (threatIndex === index) continue;
        const threatRow = Math.floor(threatIndex / state.cols);
        const threatCol = threatIndex % state.cols;
        for (const threatLetter of ['S', 'O'] as const) {
          workingCells[threatIndex] = { letter: threatLetter, playerId: player.id };
          threats += countSosAt(workingCells, state.rows, state.cols, threatRow, threatCol);
          workingCells[threatIndex] = null;
          if (threats > bestThreatCount) break;
        }
        if (threats > bestThreatCount) break;
      }
      workingCells[index] = null;

      if (threats < bestThreatCount) {
        bestThreatCount = threats;
        safestMoves.length = 0;
      }
      if (threats === bestThreatCount) safestMoves.push({ row, col, letter });
    }
  }

  return safestMoves.length > 0 ? pickRandom(safestMoves, random) : null;
}
