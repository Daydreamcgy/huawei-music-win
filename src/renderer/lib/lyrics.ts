import type { LyricsLine } from '../../shared/types';

export function playedLyricLength(line: LyricsLine | undefined, positionSeconds: number) {
  if (!line?.segments?.length) return undefined;
  const segments = line.segments;
  if (segments.map(segment => segment.text).join('').trim() !== line.text) return undefined;
  const positionMs = positionSeconds * 1000;
  let prefix = '';
  for (const segment of segments) {
    if (segment.timeMs !== null && segment.timeMs > positionMs) break;
    prefix += segment.text;
  }
  return Math.min(line.text.length, prefix.trimStart().length);
}
