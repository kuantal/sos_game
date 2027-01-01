import { describe, expect, it } from 'vitest';
import { chooseAIMove } from './ai.js';
import { createGame, isValidGameState, type Cell } from './game.js';

describe('SOS AI rakibi', () => {
  it('bulabildiği SOS hamlesini diğer hamlelere tercih eder', () => {
    const game = createGame(3, 3, ['Ada', 'Defter Ustası'], [1]);
    const cells: (Cell | null)[] = Array.from({ length: 9 }, () => null);
    cells[0] = { letter: 'S', playerId: 'player-1' };
    cells[1] = { letter: 'O', playerId: 'player-1' };
    const aiTurn = { ...game, cells, currentPlayerIndex: 1 };

    expect(chooseAIMove(aiTurn, 'hard')).toEqual({ row: 0, col: 2, letter: 'S' });
  });

  it('açık tahtada merkeze sabitlenmeden farklı boş kareler seçebilir', () => {
    const game = createGame(6, 6, ['Ada', 'Defter Ustası'], [1]);
    const aiTurn = { ...game, currentPlayerIndex: 1 };

    expect(chooseAIMove(aiTurn, 'easy', () => 0)).toEqual({ row: 0, col: 0, letter: 'S' });
    expect(chooseAIMove(aiTurn, 'easy', () => 0.99)).toEqual({ row: 5, col: 5, letter: 'O' });
  });

  it('orta zorlukta bazen fırsatı kaçırır, zor seviye SOS’u kaçırmaz', () => {
    const game = createGame(3, 3, ['Ada', 'Defter Ustası'], [1]);
    const cells: (Cell | null)[] = Array.from({ length: 9 }, () => null);
    cells[0] = { letter: 'S', playerId: 'player-1' };
    cells[1] = { letter: 'O', playerId: 'player-1' };
    const aiTurn = { ...game, cells, currentPlayerIndex: 1 };
    const mediumChoices = [0, 0.99, 0.99];

    expect(chooseAIMove(aiTurn, 'medium', () => mediumChoices.shift() ?? 0.99)).toEqual({ row: 2, col: 2, letter: 'O' });
    expect(chooseAIMove(aiTurn, 'hard', () => 0)).toEqual({ row: 0, col: 2, letter: 'S' });
  });

  it('sıra AI’da değilse veya oyun bittiyse hamle üretmez', () => {
    const game = createGame(3, 3, ['Ada', 'Defter Ustası'], [1]);
    expect(chooseAIMove(game)).toBeNull();
    expect(chooseAIMove({ ...game, phase: 'finished' })).toBeNull();
  });

  it('AI oyuncu durumunu yerel kayıt için geçerli kabul eder', () => {
    const game = createGame(10, 10, ['Ada', 'Defter Ustası'], [1], 'hard', 'red-margin');
    expect(game.paperStyle).toBe('red-margin');
    expect(isValidGameState(game)).toBe(true);
    expect(() => createGame(3, 3, ['Ada', 'Defter Ustası'], [2])).toThrow('AI oyuncu sırası geçersiz');
  });
});
