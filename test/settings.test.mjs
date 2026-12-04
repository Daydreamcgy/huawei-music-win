import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS, sanitizeAppearance, sanitizeQueue, sanitizeSettings } from '../src/main/settings.mjs';

test('settings keep only known enum values and clamp volume', () => {
  assert.deepEqual(sanitizeSettings({ closeBehavior: 'tray', quality: 'lossless', volume: 5, repeatMode: 'one', shuffle: true, syncHistory: false }), {
    closeBehavior: 'tray', quality: 'lossless', volume: 1, repeatMode: 'one', shuffle: true, syncHistory: false,
    thirdPartyLyrics: true,
    appearance: DEFAULT_SETTINGS.appearance,
    desktopLyrics: DEFAULT_SETTINGS.desktopLyrics,
  });
  assert.deepEqual(sanitizeSettings({ closeBehavior: 'evil', quality: 'hires', volume: -3, repeatMode: 'loop', shuffle: 'yes', syncHistory: 'yes' }), {
    ...DEFAULT_SETTINGS, volume: 0,
  });
  assert.equal(DEFAULT_SETTINGS.syncHistory, true, 'history sync is on by default');
  assert.equal(sanitizeSettings({ syncHistory: false }).syncHistory, false);
  assert.deepEqual(sanitizeSettings(null), { ...DEFAULT_SETTINGS });
  assert.deepEqual(sanitizeSettings({ volume: Number.NaN }).volume, DEFAULT_SETTINGS.volume);
});

test('desktop lyrics use defaults for old settings and keep the other fields on partial updates', () => {
  const original = sanitizeSettings({ desktopLyrics: { color: '#abcdef', fontFamily: 'Microsoft YaHei' } });
  const resized = sanitizeSettings({ desktopLyrics: { fontSize: 100, color: 'invalid' } }, original);
  assert.deepEqual(resized.desktopLyrics, { ...DEFAULT_SETTINGS.desktopLyrics, color: '#abcdef', gradientEnd: '#abcdef', fontSize: 48, fontFamily: 'Microsoft YaHei' });
  assert.deepEqual(sanitizeSettings({ quality: 'lossless' }).desktopLyrics, DEFAULT_SETTINGS.desktopLyrics);
});

test('played gradient and outline colors are sanitized and survive partial settings changes', () => {
  const previous = sanitizeSettings({ desktopLyrics: { color: '#123456' } });
  assert.equal(previous.desktopLyrics.gradientEnd, '#123456');
  const next = sanitizeSettings({ desktopLyrics: { gradientEnd: '#F03A58', outlineColor: '#998877' } }, previous);
  assert.equal(next.desktopLyrics.color, '#123456');
  assert.equal(next.desktopLyrics.gradientEnd, '#f03a58');
  assert.equal(next.desktopLyrics.outlineColor, '#998877');
  assert.deepEqual(sanitizeSettings({ desktopLyrics: { gradientEnd: 'red', outlineColor: 'transparent' } }, next), next);
});

test('desktop lyrics retain the selected outline width and clamp out-of-range values', () => {
  const adjusted = sanitizeSettings({ desktopLyrics: { outlineWidth: 2.5 } });
  assert.equal(adjusted.desktopLyrics.outlineWidth, 2.5);
  assert.equal(sanitizeSettings({ desktopLyrics: { outlineWidth: 7 } }, adjusted).desktopLyrics.outlineWidth, 3);
  assert.equal(sanitizeSettings({ desktopLyrics: { outlineWidth: 0 } }, adjusted).desktopLyrics.outlineWidth, 0.5);
  assert.equal(sanitizeSettings({ desktopLyrics: { outlineWidth: NaN } }, adjusted).desktopLyrics.outlineWidth, 2.5);
});

test('desktop lyrics retain Unicode font names and normalize saved presentation choices', () => {
  const settings = sanitizeSettings({ desktopLyrics: {
    fontFamily: "Aa橘子味的字·O'Neil", direction: 'horizontal', alignment: 'end', lineCount: 2,
    fontWeight: 500, pendingColor: '#AABBCC', outline: false, alwaysOnTop: false, showTranslation: false,
  } });
  assert.deepEqual(settings.desktopLyrics, { ...DEFAULT_SETTINGS.desktopLyrics,
    fontFamily: "Aa橘子味的字·O'Neil", direction: 'horizontal', alignment: 'end', lineCount: 2,
    fontWeight: 400, pendingColor: '#aabbcc', outline: false, alwaysOnTop: false, showTranslation: false,
  });
  assert.deepEqual(sanitizeSettings({ desktopLyrics: { direction: 'bad', lineCount: 9, fontWeight: 800 } }, settings), settings);
  assert.equal(sanitizeSettings({ desktopLyrics: { fontFamily: '\ufffd\ufffd Light' } }).desktopLyrics.fontFamily, '');
});

test('queue sanitation drops malformed rows and clamps the index', () => {
  const queue = sanitizeQueue({ tracks: [
    { id: 'a', title: 'A', artists: [{ name: '甲' }, { name: '' }, { id: 'x' }], album: { id: 'al', title: 'AL' }, durationSeconds: 12 },
    { title: '无 ID' },
    null,
  ], index: 9, positionSeconds: 12.5 });
  assert.equal(queue.tracks.length, 1);
  assert.deepEqual(queue.tracks[0].artists, [{ name: '甲' }]);
  assert.deepEqual(queue.tracks[0].album, { id: 'al', title: 'AL' });
  assert.equal(queue.index, 0);
  assert.equal(queue.positionSeconds, 12.5);
});

test('queue sanitation rejects empty or non object payloads', () => {
  assert.equal(sanitizeQueue(null), null);
  assert.equal(sanitizeQueue({ tracks: [] }), null);
  assert.equal(sanitizeQueue({ tracks: [{ title: 'no id' }] }), null);
});

test('queue sanitation caps the number of persisted tracks', () => {
  const tracks = Array.from({ length: 10001 }, (_, index) => ({ id: `id-${index}`, title: `t${index}` }));
  assert.equal(sanitizeQueue({ tracks, index: 0, positionSeconds: 0 }).tracks.length, 10000);
  assert.equal(sanitizeQueue({ tracks: tracks.slice(0, 965), index: 964, positionSeconds: 0 }).index, 964);
});

test('saved queue never persists playback urls', () => {
  const queue = sanitizeQueue({ tracks: [{ id: 'a', title: 'A', url: 'https://x.dbankcdn.cn/secret.mp3', fileURL: 'https://x.dbankcdn.cn/secret.mp3' }], index: 0, positionSeconds: 0 });
  assert.equal(JSON.stringify(queue).includes('dbankcdn'), false);
  assert.equal(JSON.stringify(queue).includes('secret.mp3'), false);
});

test('appearance settings clamp ranges and reject unknown values', () => {
  assert.deepEqual(sanitizeAppearance({ accent: 'blue', panelOpacity: 0.7, cornerRadius: 18, fontScale: 1.15, fontFamily: 'serif' }),
    { accent: 'blue', panelOpacity: 0.7, cornerRadius: 18, fontScale: 1.15, fontFamily: 'serif', customAccent: '#c8202e', customFont: '' });
  assert.deepEqual(sanitizeAppearance({ accent: 'pink', panelOpacity: 9, cornerRadius: -4, fontScale: 0.1, fontFamily: 'comic' }),
    { accent: 'red', panelOpacity: 1, cornerRadius: 0, fontScale: 0.85, fontFamily: 'sans', customAccent: '#c8202e', customFont: '' });
  // A partial patch keeps every other stored field.
  assert.deepEqual(sanitizeAppearance({ accent: 'green' }, { accent: 'blue', panelOpacity: 0.8, cornerRadius: 4, fontScale: 1.1, fontFamily: 'mono' }),
    { accent: 'green', panelOpacity: 0.8, cornerRadius: 4, fontScale: 1.1, fontFamily: 'mono', customAccent: '#c8202e', customFont: '' });
  assert.deepEqual(sanitizeAppearance(null), DEFAULT_SETTINGS.appearance);
});

test('a partial appearance patch never resets unrelated settings', () => {
  const next = sanitizeSettings({ appearance: { fontScale: 1.2 } }, sanitizeSettings({ quality: 'lossless' }));
  assert.equal(next.quality, 'lossless');
  assert.equal(next.appearance.fontScale, 1.2);
  assert.equal(next.appearance.accent, 'red');
});

test('a custom accent colour and font family are validated, not trusted', () => {
  assert.equal(sanitizeAppearance({ accent: 'custom', customAccent: '#AbC123' }).customAccent, '#abc123');
  assert.equal(sanitizeAppearance({ accent: 'custom', customAccent: 'javascript:alert(1)' }).customAccent, '#c8202e');
  assert.equal(sanitizeAppearance({ accent: 'custom', customAccent: 'rgb(1,2,3)' }).customAccent, '#c8202e');
  assert.equal(sanitizeAppearance({ fontFamily: 'custom', customFont: 'Source Han Sans SC' }).customFont, 'Source Han Sans SC');
  // Quotes/braces are stripped so the family can only ever be a quoted CSS identifier.
  const cleaned = sanitizeAppearance({ fontFamily: 'custom', customFont: 'Bad"; } body { color: red' }).customFont;
  assert.equal(/["'\\;{}<>]/.test(cleaned), false);
  assert.match(cleaned, /^Bad/);
  assert.equal(sanitizeAppearance({ fontFamily: 'custom', customFont: 'x'.repeat(200) }).customFont.length, 80);
});
