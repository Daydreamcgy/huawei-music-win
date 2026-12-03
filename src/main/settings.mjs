// Pure settings/queue sanitation so persisted JSON can never widen the IPC contract.
/** @type {import('../shared/types').AppSettings} */
export const DEFAULT_SETTINGS = Object.freeze({
  closeBehavior: 'quit',
  quality: 'standard',
  volume: 0.85,
  repeatMode: 'off',
  shuffle: false,
  syncHistory: true,
  thirdPartyLyrics: true,
  desktopLyrics: Object.freeze({
    color: '#ff676f', gradientEnd: '#ff676f', outlineColor: '#181419', outlineWidth: 1, pendingColor: '#f3f1f5',
    fontSize: 30, fontFamily: '', fontWeight: 700,
    outline: true, lineCount: 1, direction: 'vertical', alignment: 'center', alwaysOnTop: true, showTranslation: true,
  }),
  appearance: Object.freeze({
    accent: 'red',
    panelOpacity: 1,
    cornerRadius: 11,
    fontScale: 1,
    fontFamily: 'sans',
    customAccent: '#c8202e',
    customFont: '',
  }),
});

import { isSafeResourceUrl } from '../safe-media-url.mjs';
const CLOSE_BEHAVIORS = new Set(['quit', 'tray']);
const QUALITIES = new Set(['standard', 'lossless']);
const REPEAT_MODES = new Set(['off', 'all', 'one']);
const ACCENTS = new Set(['red', 'blue', 'green', 'amber', 'violet', 'custom']);
const FONT_CHOICES = new Set(['sans', 'serif', 'mono', 'custom']);
const HEX_COLOR = /^#[0-9a-f]{6}$/i;

function clampNumber(value, min, max, fallback) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

/**
 * @param {unknown} input
 * @param {import('../shared/types').DesktopLyricsStyle} [fallback]
 * @returns {import('../shared/types').DesktopLyricsStyle}
 */
export function sanitizeDesktopLyrics(input, fallback) {
  const base = fallback ?? DEFAULT_SETTINGS.desktopLyrics;
  if (!input || typeof input !== 'object') return base;
  let fontFamily = base.fontFamily;
  if (typeof input.fontFamily === 'string') {
    fontFamily = input.fontFamily.includes('\ufffd') ? '' : input.fontFamily.replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, 120);
  }
  const color = typeof input.color === 'string' && HEX_COLOR.test(input.color) ? input.color.toLowerCase() : base.color;
  // Old profiles used one played color. Keep it solid until a gradient is chosen.
  const gradientEnd = typeof input.gradientEnd === 'string' && HEX_COLOR.test(input.gradientEnd)
    ? input.gradientEnd.toLowerCase()
    : (fallback?.gradientEnd ?? color);
  const fontWeight = input.fontWeight === 500 ? 400 : input.fontWeight;
  return {
    color,
    gradientEnd,
    outlineColor: typeof input.outlineColor === 'string' && HEX_COLOR.test(input.outlineColor) ? input.outlineColor.toLowerCase() : base.outlineColor,
    outlineWidth: clampNumber(input.outlineWidth, 0.5, 3, base.outlineWidth),
    pendingColor: typeof input.pendingColor === 'string' && HEX_COLOR.test(input.pendingColor) ? input.pendingColor.toLowerCase() : base.pendingColor,
    fontSize: clampNumber(input.fontSize, 16, 48, base.fontSize),
    fontFamily,
    fontWeight: fontWeight === 400 || fontWeight === 700 ? fontWeight : base.fontWeight,
    outline: typeof input.outline === 'boolean' ? input.outline : base.outline,
    lineCount: input.lineCount === 1 || input.lineCount === 2 ? input.lineCount : base.lineCount,
    direction: input.direction === 'horizontal' || input.direction === 'vertical' ? input.direction : base.direction,
    alignment: input.alignment === 'start' || input.alignment === 'center' || input.alignment === 'end' ? input.alignment : base.alignment,
    alwaysOnTop: typeof input.alwaysOnTop === 'boolean' ? input.alwaysOnTop : base.alwaysOnTop,
    showTranslation: typeof input.showTranslation === 'boolean' ? input.showTranslation : base.showTranslation,
  };
}

/** @returns {import('../shared/types').AppearanceSettings} */
export function sanitizeAppearance(input, fallback = DEFAULT_SETTINGS.appearance) {
  const base = { ...DEFAULT_SETTINGS.appearance, ...(fallback ?? {}) };
  if (!input || typeof input !== 'object') return base;
  const raw = /** @type {Record<string, unknown>} */ (input);
  return {
    accent: ACCENTS.has(raw.accent) ? /** @type {import('../shared/types').AccentName} */ (raw.accent) : base.accent,
    panelOpacity: clampNumber(raw.panelOpacity, 0.55, 1, base.panelOpacity),
    cornerRadius: clampNumber(raw.cornerRadius, 0, 18, base.cornerRadius),
    fontScale: clampNumber(raw.fontScale, 0.85, 1.2, base.fontScale),
    fontFamily: FONT_CHOICES.has(raw.fontFamily) ? /** @type {import('../shared/types').FontChoice} */ (raw.fontFamily) : base.fontFamily,
    customAccent: typeof raw.customAccent === 'string' && HEX_COLOR.test(raw.customAccent) ? raw.customAccent.toLowerCase() : base.customAccent,
    // A font family name is only ever injected into a CSS font-family list, so strip anything that
    // could break out of the quoted string and cap the length.
    customFont: typeof raw.customFont === 'string'
      ? raw.customFont.replace(/["'\\;{}<>]/g, '').trim().slice(0, 80)
      : base.customFont,
  };
}

/**
 * @template {import('../shared/types').AppSettings} T
 * @param {unknown} input
 * @param {T} [fallback]
 * @returns {T}
 */
export function sanitizeSettings(input, fallback = DEFAULT_SETTINGS) {
  const base = { ...DEFAULT_SETTINGS, ...(fallback ?? {}) };
  if (!input || typeof input !== 'object') return base;
  const raw = /** @type {Record<string, unknown>} */ (input);
  const next = { ...base };
  if (CLOSE_BEHAVIORS.has(raw.closeBehavior)) next.closeBehavior = /** @type {'quit' | 'tray'} */ (raw.closeBehavior);
  if (QUALITIES.has(raw.quality)) next.quality = /** @type {'standard' | 'lossless'} */ (raw.quality);
  if (REPEAT_MODES.has(raw.repeatMode)) next.repeatMode = /** @type {'off' | 'all' | 'one'} */ (raw.repeatMode);
  if (typeof raw.shuffle === 'boolean') next.shuffle = raw.shuffle;
  if (typeof raw.syncHistory === 'boolean') next.syncHistory = raw.syncHistory;
  if (typeof raw.thirdPartyLyrics === 'boolean') next.thirdPartyLyrics = raw.thirdPartyLyrics;
  if (typeof raw.volume === 'number' && Number.isFinite(raw.volume)) {
    next.volume = Math.min(1, Math.max(0, raw.volume));
  }
  if (raw.appearance && typeof raw.appearance === 'object') {
    next.appearance = sanitizeAppearance(raw.appearance, base.appearance);
  }
  // Loading legacy settings copies the old color to a missing gradient end. Edits keep the saved end.
  next.desktopLyrics = fallback === DEFAULT_SETTINGS
    ? sanitizeDesktopLyrics(raw.desktopLyrics)
    : sanitizeDesktopLyrics(raw.desktopLyrics, base.desktopLyrics);
  return next;
}

const MAX_QUEUE_TRACKS = 10000;

function sanitizeTrack(value) {
  if (!value || typeof value !== 'object') return null;
  const id = typeof value.id === 'string' ? value.id : '';
  const title = typeof value.title === 'string' ? value.title : '';
  if (!id || !title || id.length > 200) return null;
  const artists = Array.isArray(value.artists)
    ? value.artists.map(artist => {
      const name = typeof artist?.name === 'string' ? artist.name : '';
      if (!name) return null;
      return typeof artist?.id === 'string' ? { id: artist.id, name } : { name };
    }).filter(artist => !!artist).slice(0, 10)
    : [];
  const album = value.album && typeof value.album.id === 'string' && typeof value.album.title === 'string'
    ? { id: value.album.id, title: value.album.title } : undefined;
  return {
    id, title, artists, album,
    coverUrl: typeof value.coverUrl === 'string' && isSafeResourceUrl(value.coverUrl) ? value.coverUrl : undefined,
    durationSeconds: typeof value.durationSeconds === 'number' && Number.isFinite(value.durationSeconds)
      ? value.durationSeconds : undefined,
    available: value.available !== false,
  };
}

/** @returns {import('../shared/types').SavedQueue | null} */
export function sanitizeQueue(input) {
  if (!input || typeof input !== 'object' || !Array.isArray(input.tracks)) return null;
  const tracks = input.tracks.map(sanitizeTrack).filter(track => !!track).slice(0, MAX_QUEUE_TRACKS);
  if (!tracks.length) return null;
  const index = Number.isInteger(input.index) && input.index >= 0 && input.index < tracks.length ? input.index : 0;
  const positionSeconds = typeof input.positionSeconds === 'number' && Number.isFinite(input.positionSeconds) && input.positionSeconds >= 0
    ? input.positionSeconds : 0;
  return { tracks, index, positionSeconds };
}
