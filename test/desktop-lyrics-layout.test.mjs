import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_SETTINGS } from '../src/main/settings.mjs';
import { lyricsFrameBounds, lyricsOverlayPlacement } from '../src/shared/desktop-lyrics-layout.mjs';

// Electron passes work areas in logical coordinates. A secondary display may be left of and
// above the primary, with a smaller logical size even if its physical resolution is larger.
const primary = { x: 0, y: 0, width: 1920, height: 1040 };
const secondary = { x: -1280, y: -96, width: 1280, height: 984 };
const style = DEFAULT_SETTINGS.desktopLyrics;

function assertContained(bounds, area) {
  assert.ok(bounds.x >= area.x && bounds.y >= area.y);
  assert.ok(bounds.x + bounds.width <= area.x + area.width);
  assert.ok(bounds.y + bounds.height <= area.y + area.height);
}

test('horizontal lyrics reach the top and bottom of an offset display, with controls inside', () => {
  const horizontal = { ...style, direction: 'horizontal' };
  for (const atBottom of [false, true]) {
    for (const atRight of [false, true]) {
      const anchor = { x: atRight ? 100 : -1400, y: atBottom ? 1200 : -180, width: 700, height: 90 };
      const { bounds, toolbarReversed } = lyricsOverlayPlacement(secondary, horizontal, anchor);
      const frame = lyricsFrameBounds(bounds, true, toolbarReversed);
      assertContained(bounds, secondary);
      assert.equal(toolbarReversed, atBottom);
      assert.equal(atRight ? frame.x + frame.width : frame.x, atRight ? 0 : secondary.x);
      assert.equal(atBottom ? frame.y + frame.height : frame.y, atBottom ? secondary.y + secondary.height : secondary.y);
    }
  }
});

test('vertical lyrics reach the left and right edges of an offset display', () => {
  for (const atRight of [false, true]) {
    const anchor = { x: atRight ? 100 : -1400, y: -180, width: 90, height: 560 };
    const { bounds, toolbarReversed } = lyricsOverlayPlacement(secondary, style, anchor);
    const frame = lyricsFrameBounds(bounds, false, toolbarReversed);
    assertContained(bounds, secondary);
    assert.equal(toolbarReversed, !atRight);
    assert.equal(atRight ? frame.x + frame.width : frame.x, atRight ? 0 : secondary.x);
    assert.equal(frame.y, secondary.y);
  }
});

test('a saved frame from a disconnected display moves into the remaining work area', () => {
  const previous = { x: -1100, y: -70, width: 150, height: 560 };
  const { bounds, toolbarReversed } = lyricsOverlayPlacement(primary, { ...style, fontSize: 48, lineCount: 2 }, previous);
  const frame = lyricsFrameBounds(bounds, false, toolbarReversed);
  assertContained(bounds, primary);
  assert.equal(frame.x, primary.x);
  assert.equal(frame.y, primary.y);
});
