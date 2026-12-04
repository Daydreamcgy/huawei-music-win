import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import electron from 'electron';
import { _electron as playwright } from 'playwright-core';

const profile = await mkdtemp(join(tmpdir(), 'huawei-desktop-lyrics-'));
let app;

try {
  app = await playwright.launch({
    executablePath: electron,
    args: [...(process.getuid?.() === 0 ? ['--no-sandbox'] : []), `--user-data-dir=${profile}`, 'out/main/index.js'],
  });
  const page = await app.firstWindow();
  const toggle = page.locator('.desktop-lyrics-toggle');
  await toggle.waitFor();

  await page.addInitScript(() => {
    // A minute of PCM silence keeps the real Audio clock running without a server or ffmpeg.
    const sampleRate = 8000;
    const samples = 60 * sampleRate;
    const wave = new Uint8Array(44 + samples);
    const header = new DataView(wave.buffer);
    for (const [offset, text] of [[0, 'RIFF'], [8, 'WAVEfmt '], [36, 'data']]) {
      wave.set(new TextEncoder().encode(text), offset);
    }
    for (const [offset, value] of [[4, 36 + samples], [16, 16], [24, sampleRate], [28, sampleRate], [40, samples]]) {
      header.setUint32(offset, value, true);
    }
    for (const [offset, value] of [[20, 1], [22, 1], [32, 1], [34, 8]]) header.setUint16(offset, value, true);
    wave.fill(128, 44);
    const url = URL.createObjectURL(new Blob([wave], { type: 'audio/wav' }));
    const source = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src');
    Object.defineProperty(HTMLMediaElement.prototype, 'src', {
      ...source, set(value) { source.set.call(this, value === 'fixture:audio' ? url : value); },
    });
  });

  await app.evaluate(({ ipcMain, BrowserWindow, screen }) => {
    const main = BrowserWindow.getAllWindows()[0];
    const tracks = ['Fixture A', 'Fixture B'].map((title, index) => ({
      id: `fixture-${index}`, title, artists: [{ name: 'Fixture' }], available: true,
    }));
    const segments = Array.from({ length: 240 }, (_, index) => ({ timeMs: index * 250, text: '字' }));
    const lyric = { timeMs: 0, text: '字'.repeat(segments.length), segments, translation: 'Fixture translation' };
    for (const [channel, data] of Object.entries({
      'auth:status': { authenticated: true, persistence: 'memory-only' },
      'queue:load': { tracks, index: 0, positionSeconds: 0 },
      'music:favorites': { tracks, nextStart: tracks.length, hasMore: false },
      'music:history': { tracks: [] },
      'music:playlists': { playlists: [] },
      'music:lyrics': { synced: true, lines: [lyric] },
      'music:resolve-playback': { url: 'fixture:audio', actualQuality: 'standard' },
      'music:favorite-state': { favorite: false },
      'music:report-playback': {},
    })) {
      ipcMain.removeHandler(channel);
      ipcMain.handle(channel, () => ({ ok: true, data }));
    }
    globalThis.lyricsTest = { samples: 0, publishes: 0, cursor: { x: -100000, y: -100000 } };
    screen.getCursorScreenPoint = () => {
      globalThis.lyricsTest.samples++;
      return globalThis.lyricsTest.cursor;
    };
    main.webContents.ipc.on('desktop-lyrics:publish', () => globalThis.lyricsTest.publishes++);
  });

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.bar-track').waitFor({ timeout: 8000 });
  assert.equal(await page.locator('.bar-title').textContent(), 'Fixture A');
  // Tray and media keys both dispatch this command through the main window.
  const sendPlayerCommand = command => app.evaluate(({ BrowserWindow }, action) => {
    BrowserWindow.getAllWindows()[0].webContents.send('player:command', action);
  }, command);
  await sendPlayerCommand('play-pause');
  await page.getByRole('button', { name: '暂停', exact: true }).waitFor();
  await sendPlayerCommand('play-pause');
  await page.locator('.bar-play[aria-label="播放"]').waitFor();
  await sendPlayerCommand('next');
  await page.locator('.bar-title').getByText('Fixture B', { exact: true }).waitFor();
  await sendPlayerCommand('previous');
  await page.locator('.bar-title').getByText('Fixture A', { exact: true }).waitFor();
  await page.getByRole('button', { name: '暂停', exact: true }).waitFor();

  const command = () => page.evaluate(() => window.desktop.desktopLyrics.command('toggle'));
  const status = visible => page.waitForFunction(expected => document.querySelector('.desktop-lyrics-toggle')
    ?.getAttribute('aria-pressed') === String(expected), visible, { polling: 100, timeout: 5000 });
  const stats = () => app.evaluate(() => {
    const { samples, publishes } = globalThis.lyricsTest;
    return { samples, publishes };
  });
  assert.deepEqual(await stats(), { samples: 0, publishes: 0 });
  const opening = app.waitForEvent('window', { timeout: 5000 });
  await command();
  const overlay = await opening;
  await overlay.getByText('Fixture translation').waitFor();
  assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
    .find(window => window.webContents.getURL().endsWith('/index.html')).webContents.getBackgroundThrottling()), true);

  async function assertLyricsAdvance() {
    const played = await overlay.locator('.lyrics-text .desktop-caption-played').count();
    await overlay.waitForFunction(previous => document.querySelectorAll('.lyrics-text .desktop-caption-played').length > previous,
      played, { timeout: 5000 });
  }

  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
    .find(window => window.webContents.getURL().endsWith('/index.html')).minimize());
  await assertLyricsAdvance();
  if (process.platform === 'win32') {
    assert.equal(await page.evaluate(async () => (await window.desktop.window.setCloseBehavior('tray')).ok), true);
    await app.evaluate(async ({ BrowserWindow }) => {
      const main = BrowserWindow.getAllWindows().find(window => window.webContents.getURL().endsWith('/index.html'));
      main.restore();
      const hidden = new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('The main window did not hide to the tray.')), 4000);
        main.once('hide', () => { clearTimeout(timer); resolve(); });
        main.once('closed', () => { clearTimeout(timer); reject(new Error('The main window closed instead of hiding to the tray.')); });
      });
      main.close();
      await hidden;
    });
    await assertLyricsAdvance();
  }

  const far = await stats();
  await delay(1500);
  const farSamples = (await stats()).samples - far.samples;
  const caption = await overlay.locator('.lyrics-caption').boundingBox();
  await app.evaluate(({ BrowserWindow }, box) => {
    const { x, y } = BrowserWindow.getAllWindows().find(window => window.webContents.getURL().endsWith('desktop-lyrics.html')).getContentBounds();
    globalThis.lyricsTest.cursor = { x: x + Math.round(box.x + box.width / 2), y: y + Math.round(box.y + box.height / 2) };
  }, caption);
  await overlay.evaluate(() => window.desktopLyricsOverlay.command('lock'));
  await overlay.getByRole('button', { name: '解锁桌面歌词' }).waitFor({ timeout: 2000 });
  const near = await stats();
  await delay(1500);
  assert.ok((await stats()).samples - near.samples > farSamples * 2, 'polling should slow down away from the overlay');
  await overlay.evaluate(() => window.desktopLyricsOverlay.command('unlock'));

  const geometry = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
    .find(window => window.webContents.getURL().endsWith('desktop-lyrics.html'))?.getBounds());
  const position = await app.evaluate(({ BrowserWindow, screen }) => {
    const window = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith('desktop-lyrics.html'));
    const displays = screen.getAllDisplays();
    const target = displays.find(display => display.id !== screen.getPrimaryDisplay().id) ?? displays[0];
    window.setPosition(target.workArea.x + 100, target.workArea.y + 70);
    return { target: target.id, displays: displays.length, scales: displays.map(display => display.scaleFactor) };
  });
  await delay(250); // allow the move handler to settle native window bounds
  const saved = await geometry();
  assert.ok(saved);
  assert.equal(await app.evaluate(({ screen }, bounds) => screen.getDisplayMatching(bounds).id, saved), position.target);

  await command();
  await status(false);
  const off = await stats();
  await delay(300);
  assert.deepEqual(await stats(), off, 'a hidden overlay should not poll or receive lyrics');
  await command();
  await status(true);
  await overlay.getByText('Fixture translation').waitFor();
  assert.deepEqual(await geometry(), saved, 'a quick reopen should reuse the original window');

  const closed = overlay.waitForEvent('close', { timeout: 15_000 });
  const hiddenAt = performance.now();
  await command();
  await status(false);
  await closed;
  assert.ok(performance.now() - hiddenAt >= 9500, 'the hidden window was released before the grace period');
  assert.equal(await geometry(), undefined);
  const reopening = app.waitForEvent('window', { timeout: 5000 });
  await command();
  const reopened = await reopening;
  await reopened.getByText('Fixture translation').waitFor();
  assert.deepEqual(await geometry(), saved, 'a recreated window should restore the saved position');
  console.log('Desktop lyrics regression passed:', { displays: position.displays, scales: position.scales });
} finally {
  await app?.close().catch(() => undefined);
  await rm(profile, { recursive: true, force: true, maxRetries: 3 });
}
