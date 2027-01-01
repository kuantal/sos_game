import { describe, expect, it } from 'vitest';
import { createGame, findSosCreatedAt, getWinner, isValidGameState, playMove, undoMove, type Cell } from './game.js';

function lineCells(row: number, col: number, rowStep: number, colStep: number): (Cell | null)[] {
  const cells: (Cell | null)[] = Array.from({ length: 25 }, () => null);
  cells[(row - rowStep) * 5 + col - colStep] = { letter: 'S', playerId: 'player-1' };
  cells[row * 5 + col] = { letter: 'O', playerId: 'player-1' };
  return cells;
}

describe('SOS oyun motoru', () => {
  it('3–20 boyut ve 2–4 oyuncu sınırlarını uygular', () => {
    expect(() => createGame(2, 6, ['A', 'B'])).toThrow(RangeError);
    expect(() => createGame(6, 6, ['A'])).toThrow(RangeError);
    expect(createGame(20, 20, ['A', 'B']).cells).toHaveLength(400);
  });

  it('oyuncu kalem renklerini saklar ve eski renksiz kayıtları kabul eder', () => {
    const game = createGame(3, 3, ['Ada', 'Deniz'], [], 'medium', 'classic', ['#7650a4', '#26806a']);
    expect(game.players.map((player) => player.inkColor)).toEqual(['#7650a4', '#26806a']);
    expect(isValidGameState(game)).toBe(true);
    expect(isValidGameState({ ...game, players: game.players.map(({ inkColor: _color, ...player }) => player) })).toBe(true);
    expect(isValidGameState({ ...game, players: [{ ...game.players[0], inkColor: '#ffffff' }, game.players[1]] })).toBe(false);
  });

  it('her harfin sahibini sonraki oyuncu hamlelerinden bağımsız korur', () => {
    const firstMove = playMove(createGame(3, 3, ['Ada', 'Deniz'], [], 'medium', 'classic', ['#7650a4', '#26806a']), 0, 0, 'S');
    const secondMove = playMove(firstMove, 0, 1, 'O');

    expect(secondMove.cells[0]?.playerId).toBe('player-1');
    expect(secondMove.cells[1]?.playerId).toBe('player-2');
    expect(secondMove.players.map((player) => player.inkColor)).toEqual(['#7650a4', '#26806a']);
  });

  it.each([
    ['yatay', 2, 2, 0, 1],
    ['dikey', 2, 2, 1, 0],
    ['çapraz', 2, 2, 1, 1],
    ['ters çapraz', 2, 2, 1, -1],
  ])('%s SOS dizisini bulur', (_name, row, col, rowStep, colStep) => {
    const cells = lineCells(row as number, col as number, rowStep as number, colStep as number);
    cells[(row as number + rowStep as number) * 5 + (col as number + colStep as number)] = {
      letter: 'S', playerId: 'player-2',
    };
    expect(findSosCreatedAt(cells, 5, 5, row as number + rowStep as number, col as number + colStep as number)).toHaveLength(1);
  });

  it('tek hamleyle oluşan dört SOS dizisinin hepsini puanlar ve aynı oyuncuda bırakır', () => {
    let game = createGame(5, 5, ['Ada', 'Deniz']);
    const cells: (Cell | null)[] = Array.from({ length: 25 }, () => null);
    for (const [row, col] of [[2, 1], [2, 3], [1, 2], [3, 2], [1, 1], [3, 3], [1, 3], [3, 1]]) {
      cells[row * 5 + col] = { letter: 'S', playerId: 'player-2' };
    }
    game = { ...game, cells };
    game = playMove(game, 2, 2, 'O');
    expect(game.players[0].score).toBe(4);
    expect(game.currentPlayerIndex).toBe(0);
    expect(game.moves.at(-1)?.scoredLines).toHaveLength(4);
  });

  it('SOS olmayan hamlede sırayı geçirir ve geçersiz hamleyi reddeder', () => {
    const game = createGame(3, 3, ['Ada', 'Deniz']);
    const next = playMove(game, 0, 0, 'O');
    expect(next.currentPlayerIndex).toBe(1);
    expect(() => playMove(next, 0, 0, 'S')).toThrow('zaten dolu');
  });

  it('son hamleyi skor ve sıra dahil geri alır', () => {
    const initial = createGame(3, 3, ['Ada', 'Deniz']);
    const afterFirst = playMove(initial, 0, 0, 'S');
    const afterSecond = playMove(afterFirst, 0, 1, 'O');
    const afterSos = playMove(afterSecond, 0, 2, 'S');
    const undone = undoMove(afterSos);
    expect(undone.cells[2]).toBeNull();
    expect(undone.players[0].score).toBe(0);
    expect(undone.currentPlayerIndex).toBe(0);
    expect(undone.phase).toBe('playing');
  });

  it('her geri alma çağrısında yalnızca bir son hamleyi kaldırır', () => {
    const first = playMove(createGame(3, 3, ['Ada', 'Deniz']), 0, 0, 'S');
    const second = playMove(first, 0, 1, 'O');
    const third = playMove(second, 1, 0, 'S');
    const undoOnce = undoMove(third);
    const undoTwice = undoMove(undoOnce);

    expect(undoOnce.moves).toHaveLength(2);
    expect(undoOnce.cells[3]).toBeNull();
    expect(undoTwice.moves).toHaveLength(1);
    expect(undoTwice.cells[1]).toBeNull();
    expect(undoTwice.cells[0]?.letter).toBe('S');
  });

  it('fareyle çizilen harf izini kaydeder ve güvenli olmayan koordinatları reddeder', () => {
    const stroke = Array.from({ length: 6 }, (_, index) => ({ x: index / 5, y: index / 5 }));
    const withStroke = playMove(createGame(3, 3, ['Ada', 'Deniz']), 1, 1, 'S', stroke);
    expect(withStroke.moves[0].stroke).toEqual(stroke);
    expect(isValidGameState(withStroke)).toBe(true);
    expect(isValidGameState({
      ...withStroke,
      moves: [{ ...withStroke.moves[0], stroke: [{ x: 2, y: 0 }] }],
    })).toBe(false);
  });

  it('eşit skor bitişini beraberlik olarak bildirir', () => {
    const finished = { ...createGame(3, 3, ['Ada', 'Deniz']), phase: 'finished' as const };
    expect(getWinner(finished)).toBeNull();
  });
});
