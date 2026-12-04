import { BrowserWindow, screen } from 'electron';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { channels } from '../shared/channels';
import { overlayChannels } from '../shared/desktop-lyrics-channels';
import { lyricsCrossSize, lyricsFrameBounds, lyricsOverlayPlacement } from '../shared/desktop-lyrics-layout.mjs';
import type { DesktopLyricsContent, DesktopLyricsHitAreas, DesktopLyricsOverlayState, DesktopLyricsRect, PlayerCommand } from '../shared/types';
import { isTrustedRendererUrl } from './renderer-origin.mjs';
import { sanitizeDesktopLyrics } from './settings.mjs';

const overlayFile = join(__dirname, '../renderer/desktop-lyrics.html');
const overlayUrl = pathToFileURL(overlayFile).href;
const UNLOCK_HOVER_MS = 650;
const HIDE_CONTROLS_MS = 650;
const NEAR_POINTER_SAMPLE_MS = 25;
const AWAY_POINTER_SAMPLE_MS = 150;
const NEAR_OVERLAY_PADDING = 24;
const RELEASE_OVERLAY_MS = 10_000;
const MOVE_SETTLE_MS = 150;

function isRect(rect: DesktopLyricsRect | undefined) {
  return !!rect && [rect.x, rect.y, rect.width, rect.height].every(Number.isFinite) && rect.width > 0 && rect.height > 0;
}

function contains(point: Electron.Point, rect: DesktopLyricsRect, padding = 0) {
  return point.x >= rect.x - padding && point.x < rect.x + rect.width + padding
    && point.y >= rect.y - padding && point.y < rect.y + rect.height + padding;
}

function isTopFrame(event: Electron.IpcMainEvent, window: BrowserWindow, url: string) {
  const frame = event.senderFrame;
  return event.sender === window.webContents && frame && !frame.parent && isTrustedRendererUrl(frame.url, url);
}

export function connectDesktopLyrics(
  main: BrowserWindow, mainUrl: string, showMain: () => void, sendPlayerCommand: (command: PlayerCommand) => void,
) {
  let overlay: BrowserWindow | null = null;
  let content: DesktopLyricsContent | null = null;
  let visible = false;
  let locked = false;
  let ready = false;
  let showUnlock = false;
  let showControls = true;
  let toolbarReversed = false;
  let overlayHorizontal = false;
  let hitAreas: DesktopLyricsHitAreas | null = null;
  let hoverSince: number | null = null;
  let awaySince: number | null = null;
  let hoverTimer: ReturnType<typeof setTimeout> | undefined;
  let releaseTimer: ReturnType<typeof setTimeout> | undefined;
  let lastFrame: DesktopLyricsRect | undefined;
  let ignoringMouse = false;

  function sendState() {
    if (!main.isDestroyed()) main.webContents.send(channels.desktopLyricsState, { visible, locked });
  }

  function sendContent() {
    if (!ready || !visible || !overlay) return;
    const state: DesktopLyricsOverlayState = { content, locked, showUnlock, showControls, toolbarReversed };
    overlay.webContents.send(overlayChannels.update, state);
  }

  function setIgnoringMouse(value: boolean) {
    if (!overlay || overlay.isDestroyed() || value === ignoringMouse) return;
    overlay.setIgnoreMouseEvents(value);
    ignoringMouse = value;
  }

  function resetHover() {
    hoverSince = null;
    awaySince = null;
    showUnlock = false;
    showControls = true;
    setIgnoringMouse(false);
  }

  function stopTrackingPointer() {
    clearTimeout(hoverTimer);
    hoverTimer = undefined;
    resetHover();
  }

  function trackPointer() {
    hoverTimer = undefined;
    if (!visible || !overlay) return;
    const bounds = overlay.getContentBounds();
    const cursor = screen.getCursorScreenPoint();
    const nearOverlay = contains(cursor, bounds, NEAR_OVERLAY_PADDING);
    hoverTimer = setTimeout(trackPointer, nearOverlay ? NEAR_POINTER_SAMPLE_MS : AWAY_POINTER_SAMPLE_MS);
    if (!hitAreas) return;
    const point = { x: cursor.x - bounds.x, y: cursor.y - bounds.y };
    const { lyrics, toolbar, unlock } = hitAreas;
    const overLyrics = contains(point, lyrics, 5);
    const now = performance.now();
    if (!locked) {
      if (overLyrics || contains(point, toolbar, 5)) awaySince = null;
      else awaySince ??= now;
      const reveal = awaySince === null || now - awaySince < HIDE_CONTROLS_MS;
      if (reveal !== showControls) {
        showControls = reveal;
        setIgnoringMouse(!showControls);
        sendContent();
      }
      return;
    }

    const overUnlock = contains(point, unlock);
    const left = Math.min(lyrics.x, unlock.x);
    const top = Math.min(lyrics.y, unlock.y);
    const right = Math.max(lyrics.x + lyrics.width, unlock.x + unlock.width);
    const bottom = Math.max(lyrics.y + lyrics.height, unlock.y + unlock.height);
    const nearUnlock = contains(point, { x: left, y: top, width: right - left, height: bottom - top }, 9);
    if (overLyrics) hoverSince ??= now;
    else hoverSince = null;

    const reveal = showUnlock ? nearUnlock : hoverSince !== null && now - hoverSince >= UNLOCK_HOVER_MS;
    if (reveal !== showUnlock) {
      showUnlock = reveal;
      sendContent();
    }
    // The desktop gets every click except a click aimed at the visible unlock button.
    setIgnoringMouse(!(showUnlock && overUnlock));
  }

  function setLocked(value: boolean) {
    if (!overlay || !visible) return;
    resetHover();
    locked = value;
    if (locked) setIgnoringMouse(true);
    sendState();
    sendContent();
  }

  function keepOverlayOnScreen(window: BrowserWindow) {
    if (window.isDestroyed() || !content) return false;
    const bounds = window.getBounds();
    const frame = lyricsFrameBounds(bounds, overlayHorizontal, toolbarReversed);
    const area = screen.getDisplayMatching(frame).workArea;
    const nextPlacement = lyricsOverlayPlacement(area, content.style, frame);
    const next = nextPlacement.bounds;
    const toolbarChanged = toolbarReversed !== nextPlacement.toolbarReversed;
    toolbarReversed = nextPlacement.toolbarReversed;
    overlayHorizontal = content.style.direction === 'horizontal';
    if (next.x !== bounds.x || next.y !== bounds.y || next.width !== bounds.width || next.height !== bounds.height) {
      window.setBounds(next);
    }
    return toolbarChanged;
  }

  function showOverlay(window: BrowserWindow) {
    if (!ready || !visible || !content) return;
    keepOverlayOnScreen(window);
    sendContent();
    window.showInactive();
    hoverTimer ??= setTimeout(trackPointer, 0);
  }

  function toggle() {
    clearTimeout(releaseTimer);
    visible = !visible;
    if (!visible) {
      content = null;
      stopTrackingPointer();
      locked = false;
      if (overlay) {
        lastFrame = lyricsFrameBounds(overlay.getBounds(), overlayHorizontal, toolbarReversed);
        overlay.hide();
        releaseTimer = setTimeout(() => overlay?.destroy(), RELEASE_OVERLAY_MS);
      }
    }
    sendState();
  }

  function createOverlay(style: DesktopLyricsContent['style']) {
    const area = screen.getDisplayMatching(lastFrame ?? main.getBounds()).workArea;
    const placement = lyricsOverlayPlacement(area, style, lastFrame);
    toolbarReversed = placement.toolbarReversed;
    overlayHorizontal = style.direction === 'horizontal';
    const window = new BrowserWindow({
      ...placement.bounds,
      title: '桌面歌词', show: false, frame: false, transparent: true,
      alwaysOnTop: style.alwaysOnTop, skipTaskbar: true, resizable: false, minimizable: false,
      webPreferences: {
        preload: join(__dirname, '../preload/desktop-lyrics.cjs'),
        contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true,
      },
    });
    let moveTimer: ReturnType<typeof setTimeout> | undefined;
    const settlePosition = () => {
      clearTimeout(moveTimer);
      if (visible) {
        moveTimer = setTimeout(() => {
          if (keepOverlayOnScreen(window)) sendContent();
        }, MOVE_SETTLE_MS);
      }
    };
    window.on('move', settlePosition);
    screen.on('display-added', settlePosition);
    screen.on('display-removed', settlePosition);
    screen.on('display-metrics-changed', settlePosition);
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    const blockNavigation = (event: Electron.Event, url: string) => {
      if (url !== overlayUrl) event.preventDefault();
    };
    window.webContents.on('will-navigate', blockNavigation);
    window.webContents.on('will-redirect', blockNavigation);
    window.webContents.ipc.on(overlayChannels.ready, event => {
      if (!isTopFrame(event, window, overlayUrl)) return;
      ready = true;
      showOverlay(window);
    });
    window.webContents.ipc.on(overlayChannels.hitAreas, (event, areas: DesktopLyricsHitAreas | null) => {
      if (!isTopFrame(event, window, overlayUrl) || !isRect(areas?.lyrics) || !isRect(areas?.toolbar) || !isRect(areas?.unlock)) return;
      hitAreas = areas;
    });
    window.webContents.ipc.on(overlayChannels.command, (event, command: unknown) => {
      if (!isTopFrame(event, window, overlayUrl) || !visible) return;
      if (locked) {
        if (command === 'unlock' && showUnlock) setLocked(false);
        return;
      }
      switch (command) {
        case 'previous': case 'play-pause': case 'next': sendPlayerCommand(command); break;
        case 'settings': main.webContents.send(channels.desktopLyricsSettings); showMain(); break;
        case 'lock': setLocked(true); break;
        case 'hide': toggle(); break;
      }
    });
    window.once('closed', () => {
      clearTimeout(moveTimer);
      clearTimeout(releaseTimer);
      screen.off('display-added', settlePosition);
      screen.off('display-removed', settlePosition);
      screen.off('display-metrics-changed', settlePosition);
      overlay = null;
      content = null;
      stopTrackingPointer();
      hitAreas = null;
      ignoringMouse = false;
      visible = locked = ready = false;
      sendState();
    });
    void window.loadFile(overlayFile).catch(() => {
      if (!window.isDestroyed()) window.destroy();
    });
    return window;
  }

  main.webContents.ipc.on(channels.desktopLyricsPublish, (event, input: DesktopLyricsContent | null) => {
    if (!visible || !isTopFrame(event, main, mainUrl) || !input || typeof input.text !== 'string') return;
    const previousStyle = content?.style;
    const style = sanitizeDesktopLyrics(input.style);
    content = {
      text: input.text.slice(0, 400),
      playedLength: typeof input.playedLength === 'number' && Number.isInteger(input.playedLength)
        ? Math.max(0, Math.min(400, input.playedLength)) : undefined,
      translation: typeof input.translation === 'string' ? input.translation.slice(0, 400) : undefined,
      nextText: typeof input.nextText === 'string' ? input.nextText.slice(0, 400) : undefined,
      playing: input.playing === true,
      hasTrack: input.hasTrack === true,
      style,
    };
    if (!overlay) {
      overlay = createOverlay(style);
      return;
    }
    if (style.alwaysOnTop !== previousStyle?.alwaysOnTop) overlay.setAlwaysOnTop(style.alwaysOnTop);
    if (!previousStyle) {
      showOverlay(overlay);
      return;
    }
    if (style.direction !== previousStyle.direction || lyricsCrossSize(style) !== lyricsCrossSize(previousStyle)) {
      keepOverlayOnScreen(overlay);
    }
    sendContent();
  });
  main.webContents.ipc.on(channels.desktopLyricsControl, (event, command: unknown) => {
    if (!isTopFrame(event, main, mainUrl)) return;
    if (command === 'toggle') toggle();
    if (command === 'unlock') setLocked(false);
    if (command === 'query') sendState();
  });
  main.once('closed', () => overlay?.destroy());

  return { toggle, unlock: () => setLocked(false) };
}
