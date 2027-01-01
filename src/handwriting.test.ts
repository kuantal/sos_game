import { describe, expect, it } from 'vitest';
import { canStartStroke, isStylusPointer, recognizeLetter, shouldAppendStrokePoint } from './handwriting.js';

const handDrawnS = [
  { x: 0.78, y: 0.12 }, { x: 0.56, y: 0.1 }, { x: 0.33, y: 0.14 },
  { x: 0.22, y: 0.25 }, { x: 0.25, y: 0.36 }, { x: 0.48, y: 0.43 },
  { x: 0.7, y: 0.5 }, { x: 0.75, y: 0.62 }, { x: 0.66, y: 0.75 },
  { x: 0.43, y: 0.85 }, { x: 0.2, y: 0.82 },
];

const handDrawnO = Array.from({ length: 17 }, (_, index) => {
  const angle = (index / 16) * Math.PI * 2;
  return { x: 0.5 + Math.cos(angle) * 0.36, y: 0.5 + Math.sin(angle) * 0.36 };
});

const openO = Array.from({ length: 13 }, (_, index) => {
  const angle = (index / 12) * Math.PI * 1.65;
  return { x: 0.5 + Math.cos(angle) * 0.36, y: 0.5 + Math.sin(angle) * 0.36 };
});

const verticalS = [
  { x: 0.78, y: 0.1 }, { x: 0.56, y: 0.15 }, { x: 0.34, y: 0.24 },
  { x: 0.3, y: 0.35 }, { x: 0.5, y: 0.46 }, { x: 0.72, y: 0.56 },
  { x: 0.7, y: 0.68 }, { x: 0.52, y: 0.79 }, { x: 0.28, y: 0.9 },
];

const quickMouseS = [
  { x: 0.2, y: 0.1 }, { x: 0.78, y: 0.28 }, { x: 0.52, y: 0.48 },
  { x: 0.22, y: 0.67 }, { x: 0.8, y: 0.9 },
];

const narrowS = [
  { x: 0.48, y: 0.08 }, { x: 0.56, y: 0.22 }, { x: 0.51, y: 0.35 },
  { x: 0.44, y: 0.47 }, { x: 0.45, y: 0.58 }, { x: 0.55, y: 0.7 },
  { x: 0.53, y: 0.82 }, { x: 0.42, y: 0.94 },
];

const wideS = [
  { x: 0.12, y: 0.22 }, { x: 0.3, y: 0.12 }, { x: 0.5, y: 0.2 },
  { x: 0.7, y: 0.38 }, { x: 0.8, y: 0.5 }, { x: 0.7, y: 0.64 },
  { x: 0.5, y: 0.8 }, { x: 0.3, y: 0.88 }, { x: 0.12, y: 0.78 },
];

const tabletSparseS = [
  { x: 0.82, y: 0.12 }, { x: 0.45, y: 0.18 }, { x: 0.22, y: 0.32 },
  { x: 0.32, y: 0.43 }, { x: 0.72, y: 0.58 }, { x: 0.78, y: 0.7 },
  { x: 0.55, y: 0.84 }, { x: 0.18, y: 0.9 },
];

const tabletSparseO = Array.from({ length: 8 }, (_, index) => {
  const angle = (index / 8) * Math.PI * 2;
  return { x: 0.5 + Math.cos(angle) * 0.19, y: 0.5 + Math.sin(angle) * 0.19 };
});
describe('handwriting recognition', () => {
  it('filters subpixel pointer noise using the cell size', () => {
    const previous = { x: 0.2, y: 0.2 };
    expect(shouldAppendStrokePoint(previous, { x: 0.21, y: 0.2 }, 100, 100)).toBe(false);
    expect(shouldAppendStrokePoint(previous, { x: 0.22, y: 0.2 }, 100, 100)).toBe(true);
  });

  it('detects a stylus and accepts it even when it is not the primary pointer', () => {
    expect(isStylusPointer('pen')).toBe(true);
    expect(isStylusPointer('mouse')).toBe(false);
    expect(canStartStroke('pen', false)).toBe(true);
    expect(canStartStroke('mouse', true)).toBe(true);
    expect(canStartStroke('mouse', false)).toBe(false);
    expect(canStartStroke('touch', true)).toBe(true);
    expect(canStartStroke('touch', false)).toBe(false);
  });

  it('recognizes a loop as O', () => {
    expect(recognizeLetter(handDrawnO)).toBe('O');
    expect(recognizeLetter(openO)).toBe('O');
  });

  it('recognizes a curved back-and-forth stroke as S', () => {
    expect(recognizeLetter(handDrawnS)).toBe('S');
    expect(recognizeLetter(verticalS)).toBe('S');
    expect(recognizeLetter(quickMouseS)).toBe('S');
    expect(recognizeLetter(narrowS)).toBe('S');
    expect(recognizeLetter(wideS)).toBe('S');
  });

  it('recognizes smaller, sparse stylus strokes', () => {
    expect(recognizeLetter(tabletSparseS)).toBe('S');
    expect(recognizeLetter(tabletSparseO)).toBe('O');
    expect(recognizeLetter(tabletSparseS.map(({ x, y }) => ({ x: 0.5 + (x - 0.5) * 0.4, y: 0.5 + (y - 0.5) * 0.4 })))).toBe('S');
  });

  it('ignores a simple line or a stroke that is too short', () => {
    expect(recognizeLetter([{ x: 0.1, y: 0.5 }, { x: 0.3, y: 0.5 }, { x: 0.5, y: 0.5 }, { x: 0.7, y: 0.5 }, { x: 0.9, y: 0.5 }, { x: 1, y: 0.5 }])).toBeNull();
    expect(recognizeLetter([{ x: 0.45, y: 0.5 }, { x: 0.5, y: 0.48 }, { x: 0.53, y: 0.5 }])).toBeNull();
  });
});
