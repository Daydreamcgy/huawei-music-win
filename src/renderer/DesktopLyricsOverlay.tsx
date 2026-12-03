import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import { Lock, LockOpen, Pause, Play, Settings, SkipBack, SkipForward, X } from 'lucide-react';
import { lyricsOverlayLayout } from '../shared/desktop-lyrics-layout.mjs';
import type { DesktopLyricsCommand, DesktopLyricsOverlayState } from '../shared/types';
import { LyricsCaption } from './LyricsCaption';
import './desktop-lyrics.css';

function DesktopLyricsOverlay() {
  const [{ content, locked, showUnlock, showControls, toolbarReversed }, setOverlay] = useState<DesktopLyricsOverlayState>({
    content: null, locked: false, showUnlock: false, showControls: true, toolbarReversed: false,
  });
  const captionRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const unlockRef = useRef<HTMLButtonElement>(null);
  const bridge = window.desktopLyricsOverlay;
  const style = content?.style;
  const horizontal = style?.direction === 'horizontal';
  const toolbarSize = horizontal ? lyricsOverlayLayout.horizontalToolbar : lyricsOverlayLayout.verticalToolbar;

  useEffect(() => bridge.onUpdate(setOverlay), [bridge]);

  useLayoutEffect(() => {
    const caption = captionRef.current;
    const toolbar = toolbarRef.current;
    const unlockButton = unlockRef.current;
    if (!caption || !toolbar || !unlockButton) return;
    const rectOf = (element: HTMLElement) => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return { x, y, width, height };
    };
    const report = () => bridge.reportHitAreas({ lyrics: rectOf(caption), toolbar: rectOf(toolbar), unlock: rectOf(unlockButton) });
    report();
    const observer = new ResizeObserver(report);
    observer.observe(document.body);
    observer.observe(caption);
    return () => observer.disconnect();
  }, [bridge, horizontal, toolbarReversed]);

  const controls: { command: DesktopLyricsCommand; label: string; icon: typeof Play; playback?: boolean }[] = [
    { command: 'previous', label: '上一首', icon: SkipBack, playback: true },
    { command: 'play-pause', label: content?.playing ? '暂停' : '播放', icon: content?.playing ? Pause : Play, playback: true },
    { command: 'next', label: '下一首', icon: SkipForward, playback: true },
    { command: 'settings', label: '桌面歌词设置', icon: Settings },
    { command: 'lock', label: '锁定桌面歌词', icon: Lock },
    { command: 'hide', label: '隐藏桌面歌词', icon: X },
  ];

  return (
    <main className={`lyrics-window ${horizontal ? 'is-horizontal' : 'is-vertical'}${locked ? ' is-locked' : ''}${toolbarReversed ? ' is-toolbar-reversed' : ''}`}
      style={{
        '--lyrics-toolbar-size': `${toolbarSize}px`,
        '--lyrics-gap': `${lyricsOverlayLayout.gap}px`,
      } as CSSProperties} aria-label="桌面歌词">
      <div className="lyrics-toolbar" ref={toolbarRef} style={{ visibility: locked || !showControls ? 'hidden' : undefined }}>
        <div className="lyrics-buttons" role="group" aria-label="桌面歌词控制">
          {controls.map(({ command, label, icon: Icon, playback }) => (
            <button key={command} type="button" title={label} aria-label={label}
              disabled={playback && !content?.hasTrack} onClick={() => bridge.command(command)}>
              <Icon size={19} aria-hidden="true" />
            </button>
          ))}
        </div>
      </div>
      <button ref={unlockRef} type="button" className="lyrics-unlock" title="解锁桌面歌词" aria-label="解锁桌面歌词"
        style={{ visibility: locked && showUnlock ? 'visible' : 'hidden' }} onClick={() => bridge.command('unlock')}>
        <LockOpen size={19} aria-hidden="true" />
      </button>
      <div className="lyrics-caption" ref={captionRef}>
        {!locked && showControls && <div className="lyrics-frame" />}
        {content && <LyricsCaption {...content} text={content.text || '暂无播放'} />}
      </div>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<DesktopLyricsOverlay />);
