export interface StrokePoint {
  x: number;
  y: number;
}

export function recognizeLetter(points: StrokePoint[]): 'S' | 'O' | null {
  if (points.length < 4) return null;

  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  const width = Math.max(...xs) - Math.min(...xs);
  const height = Math.max(...ys) - Math.min(...ys);
  const diagonal = Math.hypot(width, height);
  if (diagonal < 0.14) return null;

  let pathLength = 0;
  for (let index = 1; index < points.length; index += 1) {
    pathLength += Math.hypot(points[index].x - points[index - 1].x, points[index].y - points[index - 1].y);
  }

  const closure = Math.hypot(points[0].x - points.at(-1)!.x, points[0].y - points.at(-1)!.y);
  const aspectRatio = Math.min(width, height) / Math.max(width, height);
  const isLoop = closure <= Math.max(0.12, diagonal * 0.42);
  if (isLoop && aspectRatio >= 0.42 && pathLength >= diagonal * 1.35) {
    return 'O';
  }

  if (aspectRatio < 0.08 || pathLength < diagonal * 1.02) return null;
  const horizontalChanges = countDirectionChanges(points, 'x');
  const verticalChanges = countDirectionChanges(points, 'y');
  return Math.max(horizontalChanges, verticalChanges) >= 2 ? 'S' : null;
}

function countDirectionChanges(points: StrokePoint[], axis: 'x' | 'y'): number {
  let previousDirection = 0;
  let changes = 0;
  for (let index = 1; index < points.length; index += 1) {
    const delta = points[index][axis] - points[index - 1][axis];
    if (Math.abs(delta) < 0.012) continue;
    const direction = Math.sign(delta);
    if (previousDirection !== 0 && direction !== previousDirection) changes += 1;
    previousDirection = direction;
  }
  return changes;
}
