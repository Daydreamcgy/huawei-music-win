import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ChevronLeft, Info, ListMusic, LogIn, LogOut, Play, RefreshCw, Settings, ShieldCheck, Trash2 } from 'lucide-react';
import type { AppSettings, AppSettingsPatch, AuthStatus, DesktopLyricsStyle, LyricsCacheInfo, Playlist, Track } from '../shared/types';
import { api } from './lib/api';
import { LyricsCaption } from './LyricsCaption';
import { LyricsColorSwatch, PlayedLyricsColors } from './PlayedLyricsColors';
import { artistsOf, Cover, EmptyState, SectionHeader, SkeletonRows, TrackRow } from './ui';

type PlayHandler = (tracks: Track[], index: number) => void;

/* ── 通用小控件 ─────────────────────────────────────────── */

function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (next: T) => void;
  label: string;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(option => (
        <button
          key={option.value}
          type="button"
          className={`segmented-item ${option.value === value ? 'is-active' : ''}`}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (next: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`switch ${checked ? 'is-on' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span />
    </button>
  );
}

function SettingRow({ title, hint, control }: { title: string; hint?: string; control: React.ReactNode }) {
  return (
    <div className="setting-row">
      <div className="setting-text">
        <span className="setting-title">{title}</span>
        {hint ? <span className="setting-hint">{hint}</span> : null}
      </div>
      <div className="setting-control">{control}</div>
    </div>
  );
}

/** 结果列表的「加载更多」，排在列表末尾。 */
function LoadMore({ loading, hasMore, onClick }: { loading: boolean; hasMore: boolean; onClick: () => void }) {
  if (!hasMore) return null;
  return (
    <button type="button" className="ghost-button load-more" onClick={onClick} disabled={loading}>
      {loading ? '正在加载…' : '加载更多'}
    </button>
  );
}

/** 稳定洗牌：同一个 seed 出同一批，点「换一批」只换 seed。 */
function pickPicks(tracks: Track[], seed: number, size: number): Track[] {
  if (tracks.length <= size) return tracks;
  const pool = tracks.slice();
  let state = seed * 9301 + 49297;
  for (let i = pool.length - 1; i > 0; i -= 1) {
    state = (state * 9301 + 49297) % 233280;
    const j = Math.floor((state / 233280) * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, size);
}

/* ── 音乐厅 ─────────────────────────────────────────────── */

export function HallScreen({
  favorites,
  history,
  playlists,
  loading,
  currentId,
  playing,
  onPlay,
  onOpenPlaylist,
  onSearchArtist,
}: {
  favorites: Track[];
  history: Track[];
  playlists: Playlist[];
  loading: boolean;
  currentId?: string;
  playing: boolean;
  onPlay: PlayHandler;
  onOpenPlaylist: (playlist: Playlist) => void;
  onSearchArtist: (name: string) => void;
}) {
  const [seed, setSeed] = useState(1);

  // 从播放记录里聚合常听歌手（只按第一艺人算，够用且不会把合唱算重）。
  const artists = useMemo(() => {
    const map = new Map<string, { name: string; coverUrl?: string; plays: number }>();
    for (const track of history) {
      const first = track.artists[0];
      if (!first?.name) continue;
      const key = first.id ?? first.name;
      const hit = map.get(key);
      if (hit) hit.plays += 1;
      else map.set(key, { name: first.name, coverUrl: track.coverUrl, plays: 1 });
    }
    return [...map.values()].sort((a, b) => b.plays - a.plays).slice(0, 8);
  }, [history]);

  const picks = useMemo(() => pickPicks(favorites, seed, 18), [favorites, seed]);

  return (
    <div className="screen">
      <header className="screen-head">
        <div>
          <h1>音乐厅</h1>
          <p className="screen-sub">从你自己的曲库和播放记录里翻出来的内容</p>
        </div>
      </header>

      <section>
        <SectionHeader title="最近常听" subtitle={artists.length ? '按播放记录聚合的歌手' : undefined} />
        {artists.length ? (
          <div className="artist-row">
            {artists.map(artist => (
              <button type="button" key={artist.name} className="artist-card" onClick={() => onSearchArtist(artist.name)}>
                <Cover src={artist.coverUrl} size={92} radius={46} />
                <span className="artist-name">{artist.name}</span>
                <span className="artist-sub">播过 {artist.plays} 首</span>
              </button>
            ))}
          </div>
        ) : (
          <EmptyState title="还没有播放记录" hint="听几首歌之后这里会长出歌手" />
        )}
      </section>

      <section>
        <SectionHeader title="我的歌单" subtitle={playlists.length ? `共 ${playlists.length} 个` : undefined} />
        {loading && playlists.length === 0 ? (
          <SkeletonRows count={2} />
        ) : playlists.length ? (
          <div className="card-grid">
            {playlists.map(playlist => (
              <button type="button" key={playlist.id} className="card" onClick={() => onOpenPlaylist(playlist)}>
                <span className="card-art">
                  <Cover src={playlist.coverUrl} radius={12} />
                  <span className="card-play">
                    <ListMusic size={16} />
                  </span>
                </span>
                <span className="card-title">{playlist.title}</span>
                <span className="card-sub">{playlist.count ? `${playlist.count} 首` : '歌单'}</span>
              </button>
            ))}
          </div>
        ) : (
          <EmptyState title="还没有歌单" hint="在华为音乐里建的歌单会同步到这里" />
        )}
      </section>

      <section>
        <SectionHeader
          title="收藏精选"
          subtitle={picks.length ? '从收藏里随手抽的 18 首' : undefined}
          action={
            favorites.length > 18 ? (
              <button type="button" className="ghost-link" onClick={() => setSeed(value => value + 1)}>
                <RefreshCw size={13} /> 换一批
              </button>
            ) : undefined
          }
        />
        {picks.length ? (
          <div className="card-grid">
            {picks.map((track, i) => (
              <button
                type="button"
                key={track.id}
                className={`card ${currentId === track.id ? 'is-active' : ''}`}
                onClick={() => onPlay(picks, i)}
              >
                <span className="card-art">
                  <Cover src={track.coverUrl} radius={12} />
                  <span className="card-play">
                    <Play size={15} fill="currentColor" />
                  </span>
                </span>
                <span className="card-title">{track.title}</span>
                <span className="card-sub">{artistsOf(track)}</span>
              </button>
            ))}
          </div>
        ) : (
          <EmptyState title="收藏还是空的" hint="红心几首之后这里就有东西了" />
        )}
      </section>
    </div>
  );
}

/* ── 歌单详情 ───────────────────────────────────────────── */

const PAGE_SIZE = 50;

export function PlaylistScreen({
  playlist,
  currentId,
  playing,
  onPlay,
  onBack,
  onTrackMenu,
}: {
  playlist: Playlist;
  currentId?: string;
  playing: boolean;
  onPlay: PlayHandler;
  onBack: () => void;
  onTrackMenu?: (track: Track, event: React.MouseEvent) => void;
}) {
  const [tracks, setTracks] = useState<Track[]>([]);
  const [nextStart, setNextStart] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);

  const load = useCallback(
    async (start: number) => {
      if (start === 0) setLoading(true);
      else setLoadingMore(true);
      try {
        const page = await api.playlistDetail({ id: playlist.id, kind: playlist.kind, start, limit: PAGE_SIZE });
        setTracks(previous => {
          const base = start === 0 ? [] : previous;
          const seen = new Set(base.map(item => item.id));
          return [...base, ...page.tracks.filter(item => !seen.has(item.id))];
        });
        setNextStart(page.nextStart);
        setHasMore(page.hasMore && page.tracks.length > 0);
        setError(undefined);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause));
        setHasMore(false);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [playlist.id, playlist.kind],
  );

  useEffect(() => {
    void load(0);
  }, [load]);

  const count = playlist.count || tracks.length;

  /**
   * 播放全部必须是「整列」，不能只把当前已加载的那一页塞进队列 —— 否则播到
   * 页尾就绕回开头，听感上就是「反复那几首」。没加载完就先把剩下几页拉全。
   */
  const playAll = useCallback(async () => {
    if (tracks.length === 0) return;
    if (!hasMore) {
      onPlay(tracks, 0);
      return;
    }
    setPreparing(true);
    try {
      let all = tracks;
      const seen = new Set(tracks.map(track => track.id));
      let start = nextStart;
      let more: boolean = hasMore;
      for (let page = 0; page < 10 && more; page += 1) {
        const next = await api.playlistDetail({ id: playlist.id, kind: playlist.kind, start, limit: PAGE_SIZE });
        const fresh = next.tracks.filter(track => !seen.has(track.id));
        fresh.forEach(track => seen.add(track.id));
        all = [...all, ...fresh];
        start = next.nextStart;
        more = next.hasMore && next.tracks.length > 0;
      }
      setTracks(all);
      setNextStart(start);
      setHasMore(more);
      onPlay(all, 0);
    } catch {
      // 补页失败就把手上这些播掉，别让按钮卡住
      onPlay(tracks, 0);
    } finally {
      setPreparing(false);
    }
  }, [tracks, hasMore, nextStart, playlist.id, playlist.kind, onPlay]);

  return (
    <div className="screen">
      <button type="button" className="detail-back" onClick={onBack}>
        <ChevronLeft size={14} /> 我的歌单
      </button>
      <header className="detail-head">
        <Cover src={playlist.coverUrl} size={132} radius={14} className="detail-cover" />
        <div className="detail-meta">
          <span className="detail-kind">{playlist.kind === 'chart' ? '榜单' : playlist.kind === 'collected' ? '收藏的歌单' : '歌单'}</span>
          <h1>{playlist.title}</h1>
          <p className="screen-sub">{loading && tracks.length === 0 ? '正在读取…' : `${count} 首`}</p>
          <div className="detail-actions">
            <button type="button" className="primary-button" disabled={tracks.length === 0 || preparing} onClick={() => void playAll()}>
              <Play size={15} fill="currentColor" />
              <span>{preparing ? '正在准备…' : '播放全部'}</span>
            </button>
          </div>
        </div>
      </header>

      {error ? <div className="inline-error">{error}</div> : null}

      {loading && tracks.length === 0 ? (
        <SkeletonRows count={10} />
      ) : tracks.length === 0 ? (
        error ? null : <EmptyState title="这个歌单还没有歌" hint="换一个歌单看看" />
      ) : (
        <div className="track-list">
          <div className="track-list-head">
            <span className="track-index">#</span>
            <span />
            <span>标题</span>
            <span className="track-album">专辑</span>
            <span />
          </div>
          {tracks.map((track, i) => (
            <TrackRow
              key={`${track.id}-${i}`}
              track={track}
              order={i + 1}
              active={currentId === track.id}
              playing={playing && currentId === track.id}
              onPlay={() => onPlay(tracks, i)}
              onMenu={event => onTrackMenu?.(track, event)}
            />
          ))}
        </div>
      )}

      <LoadMore loading={loadingMore} hasMore={hasMore} onClick={() => void load(nextStart)} />
    </div>
  );
}

/* ── 搜索 ───────────────────────────────────────────────── */

export function SearchScreen({
  query,
  currentId,
  playing,
  onPlay,
  onTrackMenu,
}: {
  query: string;
  currentId?: string;
  playing: boolean;
  onPlay: PlayHandler;
  onTrackMenu?: (track: Track, event: React.MouseEvent) => void;
}) {
  const [tracks, setTracks] = useState<Track[]>([]);
  const [total, setTotal] = useState(0);
  const [nextStart, setNextStart] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);

  const load = useCallback(
    async (start: number) => {
      if (start === 0) setLoading(true);
      else setLoadingMore(true);
      try {
        const page = await api.search(query, start, 30);
        setTracks(previous => {
          const base = start === 0 ? [] : previous;
          const seen = new Set(base.map(item => item.id));
          return [...base, ...page.tracks.filter(item => !seen.has(item.id))];
        });
        setTotal(page.total ?? 0);
        setNextStart(page.nextStart);
        setHasMore(page.hasMore && page.tracks.length > 0);
        setError(undefined);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause));
        setHasMore(false);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [query],
  );

  useEffect(() => {
    void load(0);
  }, [load]);

  return (
    <div className="screen">
      <header className="screen-head">
        <div>
          <h1>搜索</h1>
          <p className="screen-sub">
            {loading && tracks.length === 0
              ? `正在搜「${query}」…`
              : tracks.length
                ? `「${query}」找到 ${total || tracks.length} 首`
                : `「${query}」`}
          </p>
        </div>
      </header>

      {error ? <div className="inline-error">{error}</div> : null}

      {loading && tracks.length === 0 ? (
        <SkeletonRows count={10} />
      ) : tracks.length === 0 && !error ? (
        <EmptyState title="没有找到歌" hint="换个关键词，或者检查代理是否正常" />
      ) : (
        <div className="track-list">
          <div className="track-list-head">
            <span className="track-index">#</span>
            <span />
            <span>标题</span>
            <span className="track-album">专辑</span>
            <span />
          </div>
          {tracks.map((track, i) => (
            <TrackRow
              key={`${track.id}-${i}`}
              track={track}
              order={i + 1}
              active={currentId === track.id}
              playing={playing && currentId === track.id}
              onPlay={() => onPlay(tracks, i)}
              onMenu={event => onTrackMenu?.(track, event)}
            />
          ))}
        </div>
      )}

      <LoadMore loading={loadingMore} hasMore={hasMore} onClick={() => void load(nextStart)} />
    </div>
  );
}

/* ── 设置 ───────────────────────────────────────────────── */

function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

const lyricsPalettes = [
  { label: '珊瑚红', color: '#ff676f', gradientEnd: '#ff676f', outlineColor: '#181419', pendingColor: '#f3f1f5' },
  { label: '湖蓝', color: '#b6efff', gradientEnd: '#56c9f2', outlineColor: '#163b51', pendingColor: '#e6f6ff' },
  { label: '暖金', color: '#fff0b2', gradientEnd: '#ffb44c', outlineColor: '#553514', pendingColor: '#fff4df' },
];

type LyricsRangeField = 'fontSize' | 'outlineWidth';

function LyricsRange({ label, value, min, max, step, onPreview, onCommit, disabled = false }: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onPreview: (value: number) => void;
  onCommit: (value: number) => void;
  disabled?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const element = input.current;
    if (!element) return;
    // React reports every range input. The native change event commits the final drag value.
    const commit = () => onCommit(element.valueAsNumber);
    element.addEventListener('change', commit);
    return () => element.removeEventListener('change', commit);
  }, [onCommit]);

  return (
    <label className="desktop-lyrics-field desktop-lyrics-range-field">
      <span className="desktop-lyrics-range-label"><span>{label}</span><output>{value} px</output></span>
      <input ref={input} type="range" min={min} max={max} step={step} value={value} disabled={disabled}
        aria-label={label} aria-valuetext={`${value} 像素`}
        style={{ '--lyrics-range-progress': `${(value - min) * 100 / (max - min)}%` } as CSSProperties}
        onChange={event => onPreview(event.currentTarget.valueAsNumber)} />
    </label>
  );
}

function LyricsSelect<T extends string | number>({ label, value, options, onChange }: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <label className="desktop-lyrics-field">
      <span>{label}</span>
      <select className="desktop-lyrics-select" aria-label={label} value={value} onChange={event => {
        const selected = options[event.currentTarget.selectedIndex];
        if (selected) onChange(selected.value);
      }}>
        {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  );
}

function DesktopLyricsSettings({ style, visible, onUpdate, onToggle }: {
  style: DesktopLyricsStyle;
  visible: boolean;
  onUpdate: (patch: Partial<DesktopLyricsStyle>) => void;
  onToggle: () => void;
}) {
  const [fonts, setFonts] = useState<string[]>([]);
  const [editingPlayedColors, setEditingPlayedColors] = useState(false);
  const [rangeDraft, setRangeDraft] = useState<Partial<Pick<DesktopLyricsStyle, LyricsRangeField>>>({});
  useEffect(() => {
    let active = true;
    void api.systemFonts().then(families => { if (active) setFonts(families); }).catch(() => undefined);
    return () => { active = false; };
  }, []);
  const fontFamilies = Array.from(new Set([style.fontFamily, ...fonts])).filter(Boolean);
  const previewStyle = { ...style, ...rangeDraft };
  const palette = lyricsPalettes.findIndex(item => item.color === style.color && item.gradientEnd === style.gradientEnd
    && item.outlineColor === style.outlineColor && item.pendingColor === style.pendingColor);

  const toggles = [
    { label: '显示桌面歌词', checked: visible, change: onToggle },
    { label: '歌词置顶', checked: style.alwaysOnTop, change: () => onUpdate({ alwaysOnTop: !style.alwaysOnTop }) },
    { label: '显示歌词翻译', checked: style.showTranslation, change: () => onUpdate({ showTranslation: !style.showTranslation }) },
  ];

  function previewRange(field: LyricsRangeField, value: number) {
    setRangeDraft(previous => ({ ...previous, [field]: value }));
  }

  function commitRange(field: LyricsRangeField, value: number) {
    setRangeDraft(previous => {
      const next = { ...previous };
      delete next[field];
      return next;
    });
    onUpdate({ [field]: value });
  }

  return (
    <section className="settings-group" id="desktop-lyrics-settings">
      <div className="desktop-lyrics-heading">
        <h2 className="settings-group-title">桌面歌词</h2>
        <Segmented<DesktopLyricsStyle['direction']> label="歌词排版模式" value={style.direction}
          onChange={direction => onUpdate({ direction })}
          options={[{ value: 'horizontal', label: '横排' }, { value: 'vertical', label: '竖排' }]} />
      </div>
      <div className="desktop-lyrics-toggles">
        {toggles.map(({ label, checked, change }) => (
          <label key={label}><input type="checkbox" checked={checked} onChange={change} />{label}</label>
        ))}
      </div>

      <div className="desktop-lyrics-workspace">
        <div className="desktop-lyrics-controls">
          <div className="desktop-lyrics-card">
            <h3 className="desktop-lyrics-subtitle">字体与描边</h3>
            <div className="desktop-lyrics-fields desktop-lyrics-font-fields">
              <LyricsSelect label="歌词字体" value={style.fontFamily} onChange={fontFamily => onUpdate({ fontFamily })}
                options={[{ value: '', label: '系统默认' }, ...fontFamilies.map(family => ({ value: family, label: family }))]} />
              <LyricsSelect<DesktopLyricsStyle['fontWeight']> label="字重" value={style.fontWeight}
                onChange={fontWeight => onUpdate({ fontWeight })}
                options={[{ value: 400, label: '标准' }, { value: 700, label: '加粗' }]} />
            </div>
            <LyricsRange label="字号" value={previewStyle.fontSize} min={16} max={48} step={1}
              onPreview={value => previewRange('fontSize', value)} onCommit={value => commitRange('fontSize', value)} />
            <div className="desktop-lyrics-fields desktop-lyrics-outline-fields">
              <LyricsSelect label="描边" value={style.outline ? 'on' : 'off'} onChange={value => onUpdate({ outline: value === 'on' })}
                options={[{ value: 'on', label: '有描边' }, { value: 'off', label: '无描边' }]} />
              <LyricsRange label="描边粗细" value={previewStyle.outlineWidth} min={0.5} max={3} step={0.25} disabled={!style.outline}
                onPreview={value => previewRange('outlineWidth', value)} onCommit={value => commitRange('outlineWidth', value)} />
            </div>
          </div>

          <div className="desktop-lyrics-card">
            <h3 className="desktop-lyrics-subtitle">排版</h3>
            <div className="desktop-lyrics-fields">
              <LyricsSelect<DesktopLyricsStyle['lineCount']> label="显示行数" value={style.lineCount}
                onChange={lineCount => onUpdate({ lineCount })} options={[{ value: 1, label: '单行' }, { value: 2, label: '双行' }]} />
              <LyricsSelect<DesktopLyricsStyle['alignment']> label="对齐" value={style.alignment} onChange={alignment => onUpdate({ alignment })}
                options={[
                  { value: 'start', label: style.direction === 'vertical' ? '靠上' : '靠左' },
                  { value: 'center', label: '居中' },
                  { value: 'end', label: style.direction === 'vertical' ? '靠下' : '靠右' },
                ]} />
            </div>
          </div>

          <div className="desktop-lyrics-card">
            <h3 className="desktop-lyrics-subtitle">配色</h3>
            <div className="desktop-lyrics-palette">
              <label className="desktop-lyrics-field">
                <span>配色方案</span>
                <select className="desktop-lyrics-select" value={palette} onChange={event => {
                  const selected = lyricsPalettes[Number(event.currentTarget.value)];
                  if (selected) {
                    const { color, gradientEnd, outlineColor, pendingColor } = selected;
                    onUpdate({ color, gradientEnd, outlineColor, pendingColor });
                  }
                }}>
                  <option value={-1} disabled>自定义</option>
                  {lyricsPalettes.map(({ label }, index) => <option key={label} value={index}>{label}</option>)}
                </select>
              </label>
              <div className="desktop-lyrics-color-actions">
                <button type="button" className="desktop-lyrics-color-button" aria-haspopup="dialog" onClick={() => setEditingPlayedColors(true)}>
                  <LyricsColorSwatch {...style} />已播放
                </button>
                <label className="desktop-lyrics-color-button">
                  <LyricsColorSwatch color={style.pendingColor} />未播放
                  <input type="color" value={style.pendingColor}
                    onChange={event => onUpdate({ pendingColor: event.currentTarget.value })} />
                </label>
              </div>
            </div>
          </div>
        </div>

        <div className="desktop-lyrics-card desktop-lyrics-preview-card" aria-label="歌词预览">
          <h3 className="desktop-lyrics-subtitle">预览</h3>
          <div className={`desktop-lyrics-preview is-${style.direction}`}>
            <LyricsCaption text="听见此刻" playedLength={2} translation="Hear this moment" nextText="下一句歌词" style={previewStyle} playing />
          </div>
          <p className="desktop-lyrics-font-note">字体缺少的字符会使用系统字体显示。</p>
        </div>
      </div>
      {editingPlayedColors && <PlayedLyricsColors colors={style} onClose={() => setEditingPlayedColors(false)}
        onConfirm={colors => { onUpdate(colors); setEditingPlayedColors(false); }} />}
    </section>
  );
}

export function SettingsScreen({
  auth,
  settings,
  desktopLyricsVisible,
  lyricsStyle,
  onLyricsStyle,
  onToggleDesktopLyrics,
  cache,
  displayName,
  onUpdate,
  onCloseBehavior,
  onLogout,
  onLogin,
  onClearCache,
  onQuit,
}: {
  auth: AuthStatus | null;
  settings: AppSettings | null;
  desktopLyricsVisible: boolean;
  lyricsStyle?: DesktopLyricsStyle;
  onLyricsStyle: (patch: Partial<DesktopLyricsStyle>) => void;
  onToggleDesktopLyrics: () => void;
  cache: LyricsCacheInfo | null;
  displayName?: string;
  onUpdate: (patch: AppSettingsPatch) => void;
  onCloseBehavior: (value: AppSettings['closeBehavior']) => void;
  onLogout: () => void;
  onLogin: () => void;
  onClearCache: (local: boolean) => void;
  onQuit: () => void;
}) {
  const authenticated = Boolean(auth?.authenticated);
  return (
    <div className="screen settings-screen">
      <header className="screen-head">
        <div>
          <h1>设置</h1>
          <p className="screen-sub">账号、播放行为、缓存和版本信息</p>
        </div>
      </header>

      <section className="settings-group">
        <h2 className="settings-group-title">账号</h2>
        <div className="account-card">
          <span className="avatar avatar-lg">{displayName?.[0] ?? (authenticated ? '华' : '?')}</span>
          <div className="account-text">
            <span className="account-name">{authenticated ? displayName ?? '已登录' : '未登录'}</span>
            <span className="account-sub">
              {authenticated ? '华为账号' : '登录后才能读取收藏和歌单'}
              {authenticated && auth?.persistence === 'memory-only' ? ' · 安全存储不可用，退出后需重新登录' : ''}
            </span>
          </div>
          {authenticated ? (
            <button type="button" className="ghost-button" onClick={onLogout}>
              <LogOut size={14} /> 退出登录
            </button>
          ) : (
            <button type="button" className="primary-button" onClick={onLogin}>
              <LogIn size={15} /> <span>登录华为账号</span>
            </button>
          )}
        </div>
        <p className="settings-note">
          <ShieldCheck size={13} /> 登录在华为官方页面完成，客户端不接触密码；凭据只存在本机系统安全存储里。
        </p>
      </section>

      <section className="settings-group">
        <h2 className="settings-group-title">播放</h2>
        <SettingRow
          title="默认音质"
          hint="无损需要会员；解析不到时会回落到标准"
          control={
            <Segmented
              label="默认音质"
              value={settings?.quality ?? 'lossless'}
              options={[
                { value: 'lossless', label: '无损' },
                { value: 'standard', label: '标准' },
              ]}
              onChange={value => onUpdate({ quality: value })}
            />
          }
        />
        <SettingRow
          title="关闭窗口时"
          hint={settings?.closeBehavior === 'tray' ? '收进托盘，音乐继续放' : '直接退出程序'}
          control={
            <Segmented
              label="关闭窗口时"
              value={settings?.closeBehavior ?? 'quit'}
              options={[
                { value: 'quit', label: '退出' },
                { value: 'tray', label: '收进托盘' },
              ]}
              onChange={onCloseBehavior}
            />
          }
        />
        <SettingRow
          title="上报播放历史"
          hint="播放时同步到华为音乐的历史记录"
          control={
            <Switch
              label="上报播放历史"
              checked={Boolean(settings?.syncHistory)}
              onChange={next => onUpdate({ syncHistory: next })}
            />
          }
        />
        <SettingRow
          title="第三方歌词匹配"
          hint="华为没提供歌词时，去酷狗 / LRCLIB 按歌名和时长找"
          control={
            <Switch
              label="第三方歌词匹配"
              checked={Boolean(settings?.thirdPartyLyrics)}
              onChange={next => onUpdate({ thirdPartyLyrics: next })}
            />
          }
        />
      </section>

      {lyricsStyle && <DesktopLyricsSettings style={lyricsStyle} visible={desktopLyricsVisible}
        onUpdate={onLyricsStyle} onToggle={onToggleDesktopLyrics} />}

      <section className="settings-group">
        <h2 className="settings-group-title">歌词缓存</h2>
        <SettingRow
          title="网络歌词"
          hint={cache ? `${cache.entries} 首 · ${formatBytes(cache.bytes)}` : '正在统计…'}
          control={
            <button type="button" className="ghost-button" onClick={() => onClearCache(false)} disabled={!cache?.entries}>
              <Trash2 size={13} /> 清空
            </button>
          }
        />
        <SettingRow
          title="本地导入歌词"
          hint={cache ? `${cache.localEntries} 首 · ${formatBytes(cache.localBytes)}` : '正在统计…'}
          control={
            <button type="button" className="ghost-button" onClick={() => onClearCache(true)} disabled={!cache?.localEntries}>
              <Trash2 size={13} /> 清空
            </button>
          }
        />
      </section>

      <section className="settings-group">
        <h2 className="settings-group-title">关于</h2>
        <SettingRow
          title="华为音乐 · 非官方客户端"
          hint="0.1.0 · AGPL-3.0 · 与华为无隶属或授权关系"
          control={
            <button type="button" className="ghost-button" onClick={onQuit}>
              退出程序
            </button>
          }
        />
        <p className="settings-note">
          <Info size={13} /> 音乐与账号数据来自华为音乐官方接口；客户端不代理、不分发任何内容，OAuth 身份属于华为官方应用。
        </p>
        <p className="settings-note">
          <Info size={13} /> 本项目基于 talongao/huawei-music-desktop（AGPL-3.0）修改而来，修改声明见仓库根目录的 NOTICE。
        </p>
      </section>
    </div>
  );
}

/* ── 我的歌单（整页）────────────────────────────────────── */

export function PlaylistsScreen({
  playlists,
  loading,
  onOpen,
}: {
  playlists: Playlist[];
  loading: boolean;
  onOpen: (playlist: Playlist) => void;
}) {
  return (
    <div className="screen">
      <header className="screen-head">
        <div>
          <h1>我的歌单</h1>
          <p className="screen-sub">{playlists.length ? `共 ${playlists.length} 个` : '华为音乐里的自建歌单'}</p>
        </div>
      </header>

      {loading && playlists.length === 0 ? (
        <SkeletonRows count={4} />
      ) : playlists.length === 0 ? (
        <EmptyState title="还没有歌单" hint="在华为音乐里建的歌单会同步到这里" />
      ) : (
        <div className="card-grid">
          {playlists.map(playlist => (
            <button type="button" key={playlist.id} className="card" onClick={() => onOpen(playlist)}>
              <span className="card-art">
                <Cover src={playlist.coverUrl} radius={12} />
                <span className="card-play">
                  <ListMusic size={16} />
                </span>
              </span>
              <span className="card-title">{playlist.title}</span>
              <span className="card-sub">{playlist.count ? `${playlist.count} 首` : '歌单'}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** 侧栏底部：设置入口（账号卡已经搬进设置页）。 */
export function SidebarFooter({ onOpenSettings, active }: { onOpenSettings: () => void; active: boolean }) {
  return (
    <button
      type="button"
      className={`nav-item side-settings ${active ? 'is-active' : ''}`}
      onClick={onOpenSettings}
      title="设置"
    >
      <Settings size={17} />
      <span>设置</span>
    </button>
  );
}
