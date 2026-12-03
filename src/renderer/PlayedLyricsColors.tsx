import { useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { DesktopLyricsStyle } from '../shared/types';

type PlayedColors = Pick<DesktopLyricsStyle, 'color' | 'gradientEnd' | 'outlineColor'>;

export function LyricsColorSwatch({ color, gradientEnd, outlineColor }: { color: string; gradientEnd?: string; outlineColor?: string }) {
  return <span className="desktop-lyrics-color-swatch" aria-hidden="true"
    style={{
      backgroundColor: color,
      backgroundImage: gradientEnd ? `linear-gradient(to bottom, ${color}, ${gradientEnd})` : undefined,
      borderColor: outlineColor,
    }} />;
}

export function PlayedLyricsColors({ colors, onClose, onConfirm }: {
  colors: PlayedColors;
  onClose: () => void;
  onConfirm: (colors: PlayedColors) => void;
}) {
  const [draft, setDraft] = useState<PlayedColors>(() => ({
    color: colors.color, gradientEnd: colors.gradientEnd, outlineColor: colors.outlineColor,
  }));
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  const fields = [['color', '渐变上'], ['gradientEnd', '渐变下'], ['outlineColor', '描边色']] as const;
  return (
    <dialog ref={dialog} className="played-lyrics-dialog" aria-labelledby={titleId} onCancel={onClose}>
      <form onSubmit={event => { event.preventDefault(); onConfirm(draft); }}>
        <button type="button" className="icon-button played-lyrics-close" aria-label="关闭配色窗口" onClick={onClose}>
          <X size={20} aria-hidden="true" />
        </button>
        <h3 id={titleId}>更改「已播放」配色</h3>
        <div className="played-lyrics-controls">
          <LyricsColorSwatch {...draft} />
          {fields.map(([key, label]) => (
            <label key={key} className="played-lyrics-color-field">
              <input type="color" value={draft[key]} onChange={event => {
                const value = event.currentTarget.value;
                setDraft(previous => ({ ...previous, [key]: value }));
              }} />
              {label}
            </label>
          ))}
        </div>
        <button type="submit" className="played-lyrics-confirm">确认</button>
      </form>
    </dialog>
  );
}
