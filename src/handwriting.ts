export interface StrokePoint {
  x: number;
  y: number;
}

export const STROKE_SAMPLE_DISTANCE_PX = 1.25;
export const MAX_STROKE_POINTS = 1200;

export function shouldAppendStrokePoint(previous: StrokePoint, next: StrokePoint, width: number, height: number): boolean {
  return Math.hypot((next.x - previous.x) * width, (next.y - previous.y) * height) >= STROKE_SAMPLE_DISTANCE_PX;
}

export function isStylusPointer(pointerType: string): boolean {
  return pointerType.toLowerCase() === 'pen';
}

export function canStartStroke(pointerType: string, isPrimary: boolean): boolean {
  return isStylusPointer(pointerType) || isPrimary;
}

export function recognizeLetter(points: StrokePoint[]): 'S' | 'O' | null {
  if (points.length < 3) return null;

  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  const width = Math.max(...xs) - Math.min(...xs);
  const height = Math.max(...ys) - Math.min(...ys);
  const diagonal = Math.hypot(width, height);
  if (diagonal < 0.1) return null;

  let pathLength = 0;
  for (let index = 1; index < points.length; index += 1) {
    pathLength += Math.hypot(points[index].x - points[index - 1].x, points[index].y - points[index - 1].y);
  }

  const closure = Math.hypot(points[0].x - points.at(-1)!.x, points[0].y - points.at(-1)!.y);
  const aspectRatio = Math.min(width, height) / Math.max(width, height);
  const isLoop = closure <= Math.max(0.14, diagonal * 0.44);
  if (isLoop && aspectRatio >= 0.34 && pathLength >= diagonal * 1.15) {
    return 'O';
  }

  if (aspectRatio < 0.04 || pathLength < diagonal * 0.85) return null;
  const directionThreshold = Math.max(0.003, diagonal * 0.012);
  const horizontalChanges = countDirectionChanges(points, 'x', directionThreshold);
  const verticalChanges = countDirectionChanges(points, 'y', directionThreshold);
  const hasSShapeTurns = Math.max(horizontalChanges, verticalChanges) >= 2
    || (horizontalChanges >= 1 && verticalChanges >= 1 && pathLength >= diagonal * 1.2);
  return hasSShapeTurns ? 'S' : null;
}

function countDirectionChanges(points: StrokePoint[], axis: 'x' | 'y', threshold: number): number {
  let previousDirection = 0;
  let changes = 0;
  for (let index = 1; index < points.length; index += 1) {
    const delta = points[index][axis] - points[index - 1][axis];
    if (Math.abs(delta) < threshold) continue;
    const direction = Math.sign(delta);
    if (previousDirection !== 0 && direction !== previousDirection) changes += 1;
    previousDirection = direction;
  }
  return changes;
}
