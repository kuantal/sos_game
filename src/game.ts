import type { StrokePoint } from './handwriting.js';

export type Letter = 'S' | 'O';
export type GamePhase = 'playing' | 'finished';
export type AIDifficulty = 'easy' | 'medium' | 'hard';
export type PaperStyle = 'classic' | 'red-margin' | 'soft-green' | 'warm-paper';
export const PEN_COLOR_HEX = ['#245ba8', '#c33f38', '#26806a', '#7650a4'] as const;
export type PenColor = typeof PEN_COLOR_HEX[number];
export const PEN_COLORS: ReadonlyArray<{ value: PenColor; label: string }> = [
  { value: '#245ba8', label: 'Mavi' },
  { value: '#c33f38', label: 'Kırmızı' },
  { value: '#26806a', label: 'Yeşil' },
  { value: '#7650a4', label: 'Mor' },
];

export function isPenColor(value: unknown): value is PenColor {
  return typeof value === 'string' && (PEN_COLOR_HEX as readonly string[]).includes(value);
}

export function defaultPenColor(playerIndex: number): PenColor {
  return PEN_COLOR_HEX[playerIndex % PEN_COLOR_HEX.length]!;
}

export interface Player {
  id: string;
  name: string;
  score: number;
  inkColor?: PenColor;
  isAI?: boolean;
  aiDifficulty?: AIDifficulty;
}

export interface Cell {
  letter: Letter;
  playerId: string;
}

export interface Coordinate {
  row: number;
  col: number;
}

export interface Move extends Coordinate {
  letter: Letter;
  playerId: string;
  scoredLines: Coordinate[][];
  stroke?: StrokePoint[];
}

export interface GameState {
  version: 1;
  rows: number;
  cols: number;
  cells: (Cell | null)[];
  players: Player[];
  currentPlayerIndex: number;
  phase: GamePhase;
  moves: Move[];
  paperStyle?: PaperStyle;
}

const DIRECTIONS: Coordinate[] = [
  { row: 0, col: 1 },
  { row: 1, col: 0 },
  { row: 1, col: 1 },
  { row: 1, col: -1 },
];

export function createGame(
  rows: number,
  cols: number,
  playerNames: string[],
  aiPlayerIndexes: number[] = [],
  aiDifficulty: AIDifficulty = 'medium',
  paperStyle: PaperStyle = 'classic',
  playerInkColors: PenColor[] = [],
): GameState {
  if (!Number.isInteger(rows) || !Number.isInteger(cols) || rows < 3 || rows > 20 || cols < 3 || cols > 20) {
    throw new RangeError('Tahta ölçüleri 3 ile 20 arasında tam sayı olmalı.');
  }
  if (playerNames.length < 2 || playerNames.length > 4) {
    throw new RangeError('Oyun 2 ile 4 oyuncu arasında oynanabilir.');
  }
  if (aiPlayerIndexes.some((index) => !Number.isInteger(index) || index < 0 || index >= playerNames.length)) {
    throw new RangeError('AI oyuncu sırası geçersiz.');
  }

  const players = playerNames.map((name, index) => ({
    id: `player-${index + 1}`,
    name: name.trim() || `Oyuncu ${index + 1}`,
    score: 0,
    inkColor: playerInkColors[index] ?? defaultPenColor(index),
    ...(aiPlayerIndexes.includes(index) ? { isAI: true, aiDifficulty } : {}),
  }));

  return {
    version: 1,
    rows,
    cols,
    cells: Array.from({ length: rows * cols }, () => null),
    players,
    currentPlayerIndex: 0,
    phase: 'playing',
    moves: [],
    paperStyle,
  };
}

function indexOf(state: Pick<GameState, 'cols'>, row: number, col: number): number {
  return row * state.cols + col;
}

function isInside(rows: number, cols: number, row: number, col: number): boolean {
  return row >= 0 && row < rows && col >= 0 && col < cols;
}

export function findSosCreatedAt(
  cells: (Cell | null)[],
  rows: number,
  cols: number,
  row: number,
  col: number,
): Coordinate[][] {
  const lines: Coordinate[][] = [];
  for (const direction of DIRECTIONS) {
    for (let offset = -2; offset <= 0; offset += 1) {
      const startRow = row + direction.row * offset;
      const startCol = col + direction.col * offset;
      const line = [0, 1, 2].map((step) => ({
        row: startRow + direction.row * step,
        col: startCol + direction.col * step,
      }));
      if (!line.every(({ row: lineRow, col: lineCol }) => isInside(rows, cols, lineRow, lineCol))) continue;
      const letters = line.map(({ row: lineRow, col: lineCol }) => cells[lineRow * cols + lineCol]?.letter);
      if (letters[0] === 'S' && letters[1] === 'O' && letters[2] === 'S') lines.push(line);
    }
  }
  return lines;
}

export function playMove(state: GameState, row: number, col: number, letter: Letter, stroke?: StrokePoint[]): GameState {
  if (state.phase !== 'playing') throw new Error('Oyun sona erdi.');
  if (!isInside(state.rows, state.cols, row, col)) throw new RangeError('Seçilen hücre tahta dışında.');
  if (letter !== 'S' && letter !== 'O') throw new Error('Harf S veya O olmalı.');

  const cellIndex = indexOf(state, row, col);
  if (state.cells[cellIndex] !== null) throw new Error('Bu hücre zaten dolu.');

  const player = state.players[state.currentPlayerIndex];
  const cells = [...state.cells];
  cells[cellIndex] = { letter, playerId: player.id };
  const scoredLines = findSosCreatedAt(cells, state.rows, state.cols, row, col);
  const players = state.players.map((item, index) =>
    index === state.currentPlayerIndex ? { ...item, score: item.score + scoredLines.length } : { ...item },
  );
  const move: Move = { row, col, letter, playerId: player.id, scoredLines, ...(stroke ? { stroke } : {}) };
  const isFull = cells.every((cell) => cell !== null);

  return {
    ...state,
    cells,
    players,
    currentPlayerIndex: scoredLines.length > 0
      ? state.currentPlayerIndex
      : (state.currentPlayerIndex + 1) % state.players.length,
    phase: isFull ? 'finished' : 'playing',
    moves: [...state.moves, move],
  };
}

export function undoMove(state: GameState): GameState {
  const move = state.moves.at(-1);
  if (!move) return state;

  const cells = [...state.cells];
  cells[indexOf(state, move.row, move.col)] = null;
  const players = state.players.map((player) => ({
    ...player,
    score: player.score - (player.id === move.playerId ? move.scoredLines.length : 0),
  }));
  const previousPlayerIndex = state.players.findIndex((player) => player.id === move.playerId);

  return {
    ...state,
    cells,
    players,
    currentPlayerIndex: previousPlayerIndex < 0 ? 0 : previousPlayerIndex,
    phase: 'playing',
    moves: state.moves.slice(0, -1),
  };
}

export function getWinner(state: GameState): Player | null {
  if (state.phase !== 'finished') return null;
  const highScore = Math.max(...state.players.map((player) => player.score));
  const leaders = state.players.filter((player) => player.score === highScore);
  return leaders.length === 1 ? leaders[0] : null;
}

export function isValidGameState(value: unknown): value is GameState {
  if (!value || typeof value !== 'object') return false;
  const state = value as Partial<GameState>;
  if (state.version !== 1
    || !Number.isInteger(state.rows) || !Number.isInteger(state.cols)
    || (state.rows ?? 0) < 3 || (state.rows ?? 0) > 20
    || (state.cols ?? 0) < 3 || (state.cols ?? 0) > 20
    || !Array.isArray(state.players) || state.players.length < 2 || state.players.length > 4
    || !Number.isInteger(state.currentPlayerIndex)
    || (state.currentPlayerIndex ?? -1) < 0 || (state.currentPlayerIndex ?? 99) >= state.players.length
    || (state.phase !== 'playing' && state.phase !== 'finished')
    || (state.paperStyle !== undefined && !['classic', 'red-margin', 'soft-green', 'warm-paper'].includes(state.paperStyle))
    || !Array.isArray(state.cells) || state.cells.length !== (state.rows ?? 0) * (state.cols ?? 0)
    || !Array.isArray(state.moves)) return false;

  const playerIds = new Set<string>();
  for (const player of state.players) {
    if (!player || typeof player.id !== 'string' || typeof player.name !== 'string'
      || !Number.isInteger(player.score) || player.score < 0
      || (player.inkColor !== undefined && !isPenColor(player.inkColor))
      || (player.isAI !== undefined && typeof player.isAI !== 'boolean')
      || (player.aiDifficulty !== undefined && !['easy', 'medium', 'hard'].includes(player.aiDifficulty))
      || playerIds.has(player.id)) return false;
    playerIds.add(player.id);
  }
  if (state.cells.some((cell) => cell !== null && (!cell || (cell.letter !== 'S' && cell.letter !== 'O') || !playerIds.has(cell.playerId)))) return false;
  return state.moves.every((move) => move && Number.isInteger(move.row) && Number.isInteger(move.col)
    && move.row >= 0 && move.row < (state.rows ?? 0) && move.col >= 0 && move.col < (state.cols ?? 0)
    && (move.letter === 'S' || move.letter === 'O') && playerIds.has(move.playerId)
    && Array.isArray(move.scoredLines)
    && move.scoredLines.every((line) => Array.isArray(line) && line.length === 3
      && line.every((point) => Number.isInteger(point.row) && Number.isInteger(point.col)
        && point.row >= 0 && point.row < (state.rows ?? 0) && point.col >= 0 && point.col < (state.cols ?? 0)))
    && (move.stroke === undefined || (Array.isArray(move.stroke) && move.stroke.length >= 6 && move.stroke.length <= 300
      && move.stroke.every((point) => point && Number.isFinite(point.x) && Number.isFinite(point.y)
        && point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1))));
}
