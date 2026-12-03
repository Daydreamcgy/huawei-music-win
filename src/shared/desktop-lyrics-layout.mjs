/** @typedef {import('./types').DesktopLyricsRect} DesktopLyricsRect */
/** @typedef {import('./types').DesktopLyricsStyle} DesktopLyricsStyle */

export const lyricsOverlayLayout = { gap: 3, horizontalToolbar: 38, verticalToolbar: 40 };

/** @param {DesktopLyricsStyle} style */
export function lyricsCrossSize(style) {
  const extraLanes = (style.showTranslation ? 0.9 : 0) + (style.lineCount === 2 ? 1.1 : 0);
  return Math.ceil(18 + style.fontSize * (1.24 + extraLanes));
}

/** @param {boolean} horizontal */
function toolbarSpan(horizontal) {
  const { horizontalToolbar, verticalToolbar, gap } = lyricsOverlayLayout;
  return (horizontal ? horizontalToolbar : verticalToolbar) + gap;
}

/**
 * @param {DesktopLyricsRect} bounds
 * @param {boolean} horizontal
 * @param {boolean} toolbarReversed
 * @returns {DesktopLyricsRect}
 */
export function lyricsFrameBounds(bounds, horizontal, toolbarReversed) {
  const span = toolbarSpan(horizontal);
  return horizontal
    ? { ...bounds, y: bounds.y + (toolbarReversed ? span : 0), height: Math.max(1, bounds.height - span) }
    : { ...bounds, x: bounds.x + (toolbarReversed ? 0 : span), width: Math.max(1, bounds.width - span) };
}

/**
 * @param {DesktopLyricsRect} area
 * @param {DesktopLyricsStyle} style
 * @param {DesktopLyricsRect} [previousFrame]
 */
export function lyricsOverlayPlacement(area, style, previousFrame) {
  const horizontal = style.direction === 'horizontal';
  const span = toolbarSpan(horizontal);
  const crossSize = lyricsCrossSize(style);
  const width = Math.min(horizontal ? 700 : crossSize, Math.max(1, area.width - (horizontal ? 0 : span)));
  const height = Math.min(horizontal ? crossSize : 560, Math.max(1, area.height - (horizontal ? span : 0)));
  const right = area.x + area.width;
  const bottom = area.y + area.height;
  const preferredX = previousFrame?.x ?? (horizontal ? area.x + (area.width - width) / 2 : right - width - 24);
  const preferredY = previousFrame?.y ?? (horizontal ? bottom - height - span - 28 : area.y + (area.height - height) / 2);
  const x = Math.round(Math.max(area.x, Math.min(preferredX, right - width)));
  const y = Math.round(Math.max(area.y, Math.min(preferredY, bottom - height)));
  const before = horizontal ? y - area.y : x - area.x;
  const after = horizontal ? bottom - (y + height) : right - (x + width);
  const normalRoom = horizontal ? after : before;
  const reverseRoom = horizontal ? before : after;
  const toolbarReversed = normalRoom < span && reverseRoom > normalRoom;
  const toolbarBefore = horizontal === toolbarReversed;
  const offset = toolbarBefore ? -span : 0;

  // Keep the lyric frame at the requested edge and put the controls on its inner side.
  const bounds = horizontal ? { x, y: Math.max(area.y, Math.min(y + offset, bottom - height - span)), width, height: height + span }
    : { x: Math.max(area.x, Math.min(x + offset, right - width - span)), y, width: width + span, height };
  return { bounds, toolbarReversed };
}
