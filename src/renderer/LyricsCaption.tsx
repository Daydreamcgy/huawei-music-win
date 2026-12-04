import { useLayoutEffect, useMemo, useRef, type CSSProperties, type ReactNode } from 'react';
import type { DesktopLyricsContent } from '../shared/types';
import './lyrics-caption.css';

const DEFAULT_FONT_STACK = '"Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif';
const graphemeSegmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

function ScrollingLine({ text, vertical, playing, children }: {
  text: string; vertical: boolean; playing: boolean; children: ReactNode;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const animation = useRef<Animation | null>(null);
  const running = useRef(playing);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const track = trackRef.current;
    if (!viewport || !track) return;

    let previousDistance = 0;
    const update = () => {
      const distance = vertical ? track.offsetHeight - viewport.clientHeight : track.offsetWidth - viewport.clientWidth;
      const overflow = Math.max(0, distance);
      if (overflow === previousDistance) return;
      previousDistance = overflow;
      animation.current?.cancel();
      animation.current = null;
      if (!overflow) return;

      const direction = vertical ? 'Y' : 'X';
      animation.current = track.animate([
        { transform: `translate${direction}(0)` },
        { transform: `translate${direction}(-${overflow}px)` },
      ], { delay: 650, duration: Math.min(5200, Math.max(1500, overflow * 11)), fill: 'both', easing: 'linear' });
      if (!running.current) animation.current.pause();
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(viewport);
    observer.observe(track);
    return () => {
      observer.disconnect();
      animation.current?.cancel();
      animation.current = null;
    };
  }, [text, vertical]);

  useLayoutEffect(() => {
    running.current = playing;
    const current = animation.current;
    if (playing && current?.playState === 'paused') current.play();
    if (!playing && current?.playState === 'running') current.pause();
  }, [playing]);

  return <div className="desktop-caption-lane" ref={viewportRef}>
    <div className="desktop-caption-scroll-track" ref={trackRef}>{children}</div>
  </div>;
}

export function LyricsCaption({ text, playedLength, translation, nextText, style, playing }:
  Omit<DesktopLyricsContent, 'hasTrack'>) {
  const { direction, alignment, fontSize, fontWeight, fontFamily } = style;
  const family = fontFamily ? `"${fontFamily.replace(/["\\]/g, '\\$&')}", ${DEFAULT_FONT_STACK}` : DEFAULT_FONT_STACK;
  const singleLine = (value?: string) => value?.replace(/[\r\n]/g, ' ');
  const renderedText = singleLine(text) ?? '';
  const translated = style.showTranslation ? singleLine(translation) : undefined;
  const upcoming = style.lineCount === 2 ? singleLine(nextText) : undefined;
  const graphemes = useMemo(() => Array.from(graphemeSegmenter.segment(renderedText)), [renderedText]);

  const typography = {
    fontFamily: family,
    fontSize,
    fontWeight,
    textAlign: alignment,
    '--caption-active': style.color,
    '--caption-end': style.gradientEnd,
    '--caption-outline': style.outlineColor,
    '--caption-stroke-width': `${style.outlineWidth}px`,
    '--caption-pending': style.pendingColor,
  } as CSSProperties;
  const primaryLine = graphemes.map(({ index, segment }) => (
    <span key={index} className={playedLength === undefined || index < playedLength
      ? 'desktop-caption-played' : 'desktop-caption-pending'}>{segment}</span>
  ));
  const line = (value: string, children: ReactNode) => (
    <ScrollingLine text={value} vertical={direction === 'vertical'} playing={playing}>{children}</ScrollingLine>
  );

  return (
    <div className="desktop-caption">
      <div className={`desktop-caption-layout is-${direction}${style.outline ? ' has-outline' : ''}`}
        lang="zh-CN" style={typography}>
        {line(renderedText, <div className="desktop-caption-main">
          {style.outline && <p className="desktop-caption-stroke" aria-hidden="true">{primaryLine}</p>}
          <p className="lyrics-text">{primaryLine}</p>
        </div>)}
        {translated && line(translated, <p className="desktop-caption-translation">{translated}</p>)}
        {upcoming && line(upcoming, <p className="desktop-caption-next">{upcoming}</p>)}
      </div>
    </div>
  );
}
