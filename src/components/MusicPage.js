import React, { useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import toast from 'react-hot-toast';
import {
  Search,
  X,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Shuffle,
  Repeat,
  Repeat1,
  Volume2,
  Volume1,
  VolumeX,
  Heart,
  ListPlus,
  ListEnd,
  Trash2,
  History,
  Music2,
  Loader2,
  KeyRound,
  ListMusic,
  Pencil,
  ChevronLeft,
  Check,
} from 'lucide-react';
import { useMusic } from '../contexts/MusicContext';
import {
  searchYouTube,
  fetchVideos,
  fetchPlaylistInfo,
  fetchPlaylistTracks,
  parseYouTubeId,
  parsePlaylistId,
  hasYouTubeKey,
  formatTime,
} from '../services/youtube';
import { SeekBar, Slider, TimeReadout } from './MusicMiniPlayer';

/* ----------------------------------------------------------------- layout */

const Page = styled.div`
  padding: 20px 20px 32px;
  display: grid;
  grid-template-columns: minmax(300px, 380px) minmax(0, 1fr);
  grid-template-areas:
    'search search'
    'player lists';
  gap: 16px;
  align-items: start;

  .spin {
    animation: wl-spin 0.9s linear infinite;
  }
  @keyframes wl-spin {
    to { transform: rotate(360deg); }
  }

  @media (max-width: 1100px) {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: 'search' 'player' 'lists';
  }
  @media (max-width: 768px) {
    padding: 12px;
  }
`;

const Glass = styled.section`
  background: var(--wp-surface);
  backdrop-filter: var(--wp-glass-blur);
  -webkit-backdrop-filter: var(--wp-glass-blur);
  border: 1px solid var(--wp-border);
  border-radius: var(--wp-radius-lg);
  box-shadow: var(--wp-shadow-sm);
`;

/* ----------------------------------------------------------------- search */

const SearchArea = styled.div`
  grid-area: search;
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
`;

const SearchForm = styled.form`
  display: flex;
  align-items: center;
  gap: 10px;
  height: 48px;
  padding: 0 6px 0 16px;
  background: var(--wp-surface);
  backdrop-filter: var(--wp-glass-blur);
  -webkit-backdrop-filter: var(--wp-glass-blur);
  border: 1px solid var(--wp-border);
  border-radius: 14px;
  box-shadow: var(--wp-shadow-sm);
  transition: border-color var(--wp-dur-fast) var(--wp-ease-out), box-shadow var(--wp-dur-fast) var(--wp-ease-out);

  &:focus-within {
    border-color: var(--wp-primary-border);
    box-shadow: 0 0 0 3px var(--wp-focus-ring);
  }

  > svg {
    color: var(--wp-text-subtle);
    flex-shrink: 0;
  }

  input {
    flex: 1;
    min-width: 0;
    height: 100%;
    border: none;
    background: transparent;
    color: var(--wp-text);
    font: inherit;
    font-size: 15px;
    outline: none;

    &::placeholder {
      color: var(--wp-text-subtle);
    }
    &::-webkit-search-cancel-button {
      display: none;
    }
  }
`;

const SubmitBtn = styled.button`
  height: 36px;
  padding: 0 16px;
  border: none;
  border-radius: 10px;
  background: var(--wp-primary);
  color: var(--wp-on-primary);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;

  &:hover:not(:disabled) {
    background: var(--wp-primary-hover);
  }
  &:disabled {
    opacity: 0.6;
    cursor: default;
  }
`;

const ClearBtn = styled.button`
  width: 28px;
  height: 28px;
  display: grid;
  place-items: center;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--wp-text-subtle);
  cursor: pointer;
  flex-shrink: 0;

  &:hover {
    background: var(--wp-hover);
    color: var(--wp-text);
  }
`;

const Chips = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;

  .label {
    font-size: 12px;
    color: var(--wp-text-subtle);
    margin-right: 2px;
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
`;

const Chip = styled.span`
  display: inline-flex;
  align-items: center;
  height: 26px;
  border-radius: 999px;
  border: 1px solid var(--wp-border);
  background: var(--wp-surface);
  font-size: 12px;
  color: var(--wp-text-muted);
  overflow: hidden;

  button {
    height: 100%;
    border: none;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  .go {
    padding: 0 4px 0 10px;
    max-width: 220px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .x {
    width: 22px;
    display: grid;
    place-items: center;
    opacity: 0.6;
  }
  &:hover {
    border-color: var(--wp-border-strong);
    color: var(--wp-text);
  }
  .x:hover {
    opacity: 1;
  }
`;

/* ------------------------------------------------------------ now playing */

const PlayerCard = styled(Glass)`
  grid-area: player;
  position: sticky;
  top: 16px;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 14px;

  @media (max-width: 1100px) {
    position: static;
  }
`;

const Stage = styled.div`
  position: relative;
  aspect-ratio: 16 / 9;
  border-radius: 14px;
  overflow: hidden;
  background:
    radial-gradient(120% 120% at 0% 0%, rgba(111, 155, 255, 0.45), transparent 60%),
    radial-gradient(120% 120% at 100% 100%, rgba(139, 92, 246, 0.45), transparent 60%),
    #0d1020;
  display: grid;
  place-items: center;
  color: rgba(255, 255, 255, 0.8);
  text-align: center;

  .empty {
    display: grid;
    gap: 8px;
    justify-items: center;
    font-size: 13px;
    padding: 16px;
  }
  .disc {
    width: 52px;
    height: 52px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: rgba(255, 255, 255, 0.12);
    border: 1px solid rgba(255, 255, 255, 0.2);
  }

  /* Audio only: the song's artwork stands in for the video. */
  .backdrop {
    position: absolute;
    inset: -20px;
    background-size: cover;
    background-position: center;
    filter: blur(28px) saturate(1.3) brightness(0.55);
  }
  .art {
    position: relative;
    height: 62%;
    aspect-ratio: 1;
    border-radius: 12px;
    overflow: hidden;
    box-shadow: 0 14px 40px rgba(0, 0, 0, 0.45);
    transition: transform 400ms var(--wp-ease-spring);
    transform: scale(0.94);

    &.playing {
      transform: scale(1);
    }
    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      transform: scale(1.35); /* crops YouTube's letterboxing to a square */
    }
  }
  .eq {
    position: absolute;
    right: 14px;
    bottom: 12px;
    height: 18px;
    display: flex;
    align-items: flex-end;
    gap: 3px;

    i {
      width: 3px;
      height: 100%;
      border-radius: 2px;
      background: #fff;
      transform-origin: bottom;
      transform: scaleY(0.25);
      animation: stage-eq 900ms ease-in-out infinite;
      animation-play-state: paused;
    }
    i:nth-child(2) { animation-delay: -300ms; }
    i:nth-child(3) { animation-delay: -600ms; }
    i:nth-child(4) { animation-delay: -150ms; }
    &.on i {
      animation-play-state: running;
    }
  }
  @keyframes stage-eq {
    0%, 100% { transform: scaleY(0.25); }
    50% { transform: scaleY(1); }
  }
  @media (prefers-reduced-motion: reduce) {
    .eq i { animation: none; }
    .art { transition: none; }
  }
`;

const NowMeta = styled.div`
  display: flex;
  align-items: flex-start;
  gap: 10px;

  .text {
    flex: 1;
    min-width: 0;
  }
  .title {
    font-size: 15px;
    font-weight: 600;
    color: var(--wp-text);
    line-height: 1.3;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .channel {
    margin-top: 2px;
    font-size: 13px;
    color: var(--wp-text-muted);
  }
`;

const Times = styled(TimeReadout)`
  display: flex;
  justify-content: space-between;
  margin-top: 6px;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: var(--wp-text-subtle);
`;

const Transport = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
`;

const Btn = styled.button`
  width: 36px;
  height: 36px;
  display: grid;
  place-items: center;
  border: none;
  border-radius: 10px;
  background: transparent;
  color: var(--wp-text-muted);
  cursor: pointer;
  position: relative;
  flex-shrink: 0;
  transition: transform var(--wp-dur-fast) var(--wp-ease-out), color var(--wp-dur-fast) var(--wp-ease-out);

  &:hover:not(:disabled) {
    background: var(--wp-hover);
    color: var(--wp-text);
  }
  &:disabled {
    opacity: 0.35;
    cursor: default;
  }
  &.active {
    color: var(--wp-primary);
  }
  &.active::after {
    content: '';
    position: absolute;
    bottom: 3px;
    width: 4px;
    height: 4px;
    border-radius: 50%;
    background: currentColor;
  }
  &.liked {
    color: #ff4d84;
  }
  &.play {
    width: 52px;
    height: 52px;
    border-radius: 50%;
    color: #fff;
    background: linear-gradient(135deg, #6f9bff 0%, #4a6cf7 50%, #8b5cf6 100%);
    box-shadow: 0 10px 24px -8px rgba(74, 108, 247, 0.7), inset 0 1px 0 rgba(255, 255, 255, 0.35);

    &:hover:not(:disabled) {
      background: linear-gradient(135deg, #6f9bff 0%, #4a6cf7 50%, #8b5cf6 100%);
      color: #fff;
      transform: scale(1.05);
    }
  }
`;

const VolumeRow = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 4px;
`;

/* ------------------------------------------------------------------ lists */

const ListCard = styled(Glass)`
  grid-area: lists;
  min-width: 0;
  overflow: hidden;
`;

const Tabs = styled.div`
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 8px;
  border-bottom: 1px solid var(--wp-border);
  overflow-x: auto;

  .spacer {
    flex: 1;
  }
`;

const Tab = styled.button`
  height: 32px;
  padding: 0 12px;
  border: none;
  border-radius: 8px;
  background: ${({ $active }) => ($active ? 'var(--wp-active)' : 'transparent')};
  color: ${({ $active }) => ($active ? 'var(--wp-text)' : 'var(--wp-text-muted)')};
  font-size: 13px;
  font-weight: ${({ $active }) => ($active ? 600 : 500)};
  cursor: pointer;
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  gap: 6px;

  .n {
    font-size: 11px;
    padding: 1px 6px;
    border-radius: 999px;
    background: var(--wp-surface-3);
    color: var(--wp-text-subtle);
  }
  &:hover {
    color: var(--wp-text);
  }
`;

const TextBtn = styled.button`
  height: 32px;
  padding: 0 10px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--wp-text-muted);
  font-size: 12px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;

  &:hover {
    background: var(--wp-hover);
    color: var(--wp-text);
  }
`;

const Rows = styled.ol`
  list-style: none;
  margin: 0;
  padding: 6px;
`;

const Row = styled.li`
  display: grid;
  grid-template-columns: 88px minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px;
  padding: 6px;
  border-radius: 10px;
  background: ${({ $current }) => ($current ? 'var(--wp-primary-muted)' : 'transparent')};

  &:hover {
    background: ${({ $current }) => ($current ? 'var(--wp-primary-muted)' : 'var(--wp-hover)')};
  }

  .thumb {
    position: relative;
    width: 88px;
    aspect-ratio: 16 / 9;
    border: none;
    padding: 0;
    border-radius: 8px;
    overflow: hidden;
    cursor: pointer;
    background: var(--wp-surface-3);

    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .overlay {
      position: absolute;
      inset: 0;
      display: grid;
      place-items: center;
      background: rgba(0, 0, 0, 0.45);
      color: #fff;
      opacity: ${({ $current }) => ($current ? 1 : 0)};
      transition: opacity var(--wp-dur-fast) var(--wp-ease-out);
    }
    .dur {
      position: absolute;
      right: 4px;
      bottom: 4px;
      padding: 0 4px;
      border-radius: 4px;
      background: rgba(0, 0, 0, 0.75);
      color: #fff;
      font-size: 10px;
      line-height: 16px;
      font-variant-numeric: tabular-nums;
    }
  }
  &:hover .thumb .overlay,
  .thumb:focus-visible .overlay {
    opacity: 1;
  }

  .info {
    min-width: 0;
    cursor: pointer;
  }
  .title {
    font-size: 13px;
    font-weight: 600;
    color: ${({ $current }) => ($current ? 'var(--wp-primary)' : 'var(--wp-text)')};
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .sub {
    margin-top: 2px;
    font-size: 12px;
    color: var(--wp-text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .actions {
    display: flex;
    gap: 2px;
    opacity: 0.55;
    transition: opacity var(--wp-dur-fast) var(--wp-ease-out);
  }
  &:hover .actions,
  .actions:focus-within {
    opacity: 1;
  }

  @media (max-width: 520px) {
    grid-template-columns: 72px minmax(0, 1fr) auto;
    .thumb {
      width: 72px;
    }
    .actions .opt {
      display: none;
    }
  }
`;

const RowBtn = styled(Btn)`
  width: 30px;
  height: 30px;
  border-radius: 8px;
`;

const Empty = styled.div`
  padding: 48px 20px;
  text-align: center;
  color: var(--wp-text-muted);
  font-size: 13px;
  line-height: 1.5;
  display: grid;
  justify-items: center;
  gap: 8px;

  strong {
    color: var(--wp-text);
    font-size: 14px;
  }
  code {
    font-family: var(--wp-font-mono);
    font-size: 12px;
    padding: 2px 6px;
    border-radius: 6px;
    background: var(--wp-surface-3);
    color: var(--wp-text);
  }
  .icon {
    width: 44px;
    height: 44px;
    border-radius: 12px;
    display: grid;
    place-items: center;
    background: var(--wp-primary-muted);
    color: var(--wp-primary);
    margin-bottom: 4px;
  }
`;

const ErrorNote = styled.div`
  margin: 10px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--wp-error-border);
  background: var(--wp-error-bg);
  color: var(--wp-error);
  font-size: 13px;
`;

/* -------------------------------------------------------------- component */

function relTime(ts) {
  if (!ts) return '';
  const mins = Math.round((Date.now() - ts) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const h = Math.round(mins / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  return d < 7 ? `${d}d ago` : new Date(ts).toLocaleDateString();
}

function TrackRow({ track, list, index, music, mode }) {
  const isCurrent = music.current?.id === track.id && (mode !== 'queue' || index === music.index);
  const liked = music.isFavorite(track.id);
  const playing = isCurrent && music.isPlaying;

  const play = () => {
    if (isCurrent) music.toggle();
    else if (mode === 'queue') music.jumpTo(index);
    else music.playTrack(track, list);
  };

  const sub = mode === 'history' ? `${track.channel} · ${relTime(track.playedAt)}` : track.channel;

  return (
    <Row $current={isCurrent}>
      <button type="button" className="thumb" onClick={play} aria-label={`${playing ? 'Pause' : 'Play'} ${track.title}`}>
        <img src={track.thumb} alt="" loading="lazy" />
        <span className="overlay" aria-hidden>
          {playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
        </span>
        {track.duration > 0 && <span className="dur">{formatTime(track.duration)}</span>}
      </button>
      <div className="info" onClick={play} title={track.title}>
        <div className="title">{track.title}</div>
        <div className="sub">{sub}</div>
      </div>
      <div className="actions">
        <RowBtn
          type="button"
          className={liked ? 'liked' : ''}
          onClick={() => music.toggleFavorite(track)}
          aria-label={liked ? 'Remove from Liked' : 'Add to Liked'}
          aria-pressed={liked}
          title={liked ? 'Remove from Liked' : 'Like'}
        >
          <Heart size={15} fill={liked ? 'currentColor' : 'none'} />
        </RowBtn>
        {mode === 'queue' ? (
          <RowBtn type="button" onClick={() => music.removeFromQueue(index)} aria-label="Remove from queue" title="Remove from queue">
            <Trash2 size={15} />
          </RowBtn>
        ) : (
          <>
            <RowBtn type="button" className="opt" onClick={() => music.playNext(track)} aria-label="Play next" title="Play next">
              <ListPlus size={15} />
            </RowBtn>
            <RowBtn type="button" onClick={() => music.addToQueue(track)} aria-label="Add to queue" title="Add to queue">
              <ListEnd size={15} />
            </RowBtn>
          </>
        )}
      </div>
    </Row>
  );
}

/* -------------------------------------------------------------- playlists */

const PlaylistForm = styled.form`
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 1fr) auto;
  gap: 8px;
  padding: 10px;
  border-bottom: 1px solid var(--wp-border);

  input {
    height: 38px;
    min-width: 0;
    padding: 0 12px;
    border: 1px solid var(--wp-border);
    border-radius: 10px;
    background: var(--wp-surface);
    color: var(--wp-text);
    font: inherit;
    font-size: 13px;
    outline: none;

    &::placeholder {
      color: var(--wp-text-subtle);
    }
    &:focus {
      border-color: var(--wp-primary-border);
      box-shadow: 0 0 0 3px var(--wp-focus-ring);
    }
  }
  ${SubmitBtn} {
    height: 38px;
  }

  @media (max-width: 640px) {
    grid-template-columns: minmax(0, 1fr) auto;
    .url {
      grid-column: 1 / -1;
    }
  }
`;

const RenameInput = styled.input`
  width: 100%;
  height: 30px;
  padding: 0 8px;
  border: 1px solid var(--wp-primary-border);
  border-radius: 8px;
  background: var(--wp-surface);
  color: var(--wp-text);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  outline: none;
  box-shadow: 0 0 0 3px var(--wp-focus-ring);
`;

const PlaylistHead = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 10px 4px;

  .name {
    flex: 1;
    min-width: 0;
    font-size: 14px;
    font-weight: 600;
    color: var(--wp-text);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
`;

function PlaylistRow({ playlist, loading, onPlay, onOpen, music }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(playlist.name);

  const finish = (save) => {
    if (save) music.renamePlaylist(playlist.listId, draft);
    else setDraft(playlist.name);
    setEditing(false);
  };

  return (
    <Row>
      <button type="button" className="thumb" onClick={onPlay} aria-label={`Play ${playlist.name}`} disabled={loading}>
        {playlist.thumb ? <img src={playlist.thumb} alt="" loading="lazy" /> : null}
        <span className="overlay" aria-hidden style={loading ? { opacity: 1 } : undefined}>
          {loading ? <Loader2 size={18} className="spin" /> : <Play size={18} fill="currentColor" />}
        </span>
        {playlist.count > 0 && <span className="dur">{playlist.count}</span>}
      </button>
      {editing ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            finish(true);
          }}
        >
          <RenameInput
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => finish(true)}
            onKeyDown={(e) => e.key === 'Escape' && finish(false)}
            aria-label="Playlist name"
            maxLength={80}
          />
        </form>
      ) : (
        <div className="info" onClick={onOpen} title={`Open ${playlist.name}`}>
          <div className="title">{playlist.name}</div>
          <div className="sub">
            {playlist.count ? `${playlist.count} songs` : 'Playlist'}
            {playlist.name !== playlist.title ? ` · ${playlist.title}` : playlist.channel ? ` · ${playlist.channel}` : ''}
          </div>
        </div>
      )}
      <div className="actions">
        {editing ? (
          <RowBtn type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => finish(true)} aria-label="Save name" title="Save name">
            <Check size={15} />
          </RowBtn>
        ) : (
          <RowBtn
            type="button"
            onClick={() => {
              setDraft(playlist.name);
              setEditing(true);
            }}
            aria-label={`Rename ${playlist.name}`}
            title="Rename"
          >
            <Pencil size={15} />
          </RowBtn>
        )}
        <RowBtn type="button" className="opt" onClick={onOpen} aria-label={`Show songs in ${playlist.name}`} title="Show songs">
          <ListMusic size={15} />
        </RowBtn>
        <RowBtn
          type="button"
          onClick={() => {
            music.removePlaylist(playlist.listId);
            toast(`Removed “${playlist.name}”`);
          }}
          aria-label={`Delete ${playlist.name}`}
          title="Delete playlist"
        >
          <Trash2 size={15} />
        </RowBtn>
      </div>
    </Row>
  );
}

/** Saved playlists: paste a link, name it, play it whenever. Songs are fetched on first use each session. */
function PlaylistsPanel({ music, url, setUrl }) {
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [loadingId, setLoadingId] = useState(null);
  const [open, setOpen] = useState(null); // { listId, tracks }
  const tracksCache = useRef(new Map());
  const abortRef = useRef(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const save = async (e) => {
    e.preventDefault();
    setError('');
    const listId = parsePlaylistId(url);
    if (!listId) {
      setError('Paste a YouTube playlist link — it has “list=” in the address.');
      return;
    }
    const existing = music.playlists.find((p) => p.listId === listId);
    if (existing) {
      setError(`Already saved as “${existing.name}”.`);
      return;
    }
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setSaving(true);
    try {
      const info = await fetchPlaylistInfo(listId, ctrl.signal);
      const finalName = name.trim() || info.title;
      music.savePlaylist({ listId, name: finalName, ...info });
      toast.success(`Saved “${finalName}”`);
      setUrl('');
      setName('');
    } catch (err) {
      if (err.name !== 'AbortError') setError(err.message);
    } finally {
      if (abortRef.current === ctrl) setSaving(false);
    }
  };

  const withTracks = async (playlist, then) => {
    setError('');
    setLoadingId(playlist.listId);
    try {
      let tracks = tracksCache.current.get(playlist.listId);
      if (!tracks) {
        tracks = await fetchPlaylistTracks(playlist.listId);
        tracksCache.current.set(playlist.listId, tracks);
      }
      if (!tracks.length) setError(`“${playlist.name}” has no songs that can be played here.`);
      else then(tracks);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingId(null);
    }
  };

  const play = (playlist) =>
    withTracks(playlist, (tracks) => {
      const start = music.shuffle ? tracks[Math.floor(Math.random() * tracks.length)] : tracks[0];
      music.playTrack(start, tracks);
    });

  const openPlaylist = open && music.playlists.find((p) => p.listId === open.listId);

  if (openPlaylist) {
    return (
      <>
        <PlaylistHead>
          <TextBtn type="button" onClick={() => setOpen(null)}>
            <ChevronLeft size={15} /> Playlists
          </TextBtn>
          <span className="name" title={openPlaylist.name}>{openPlaylist.name}</span>
          <TextBtn type="button" onClick={() => music.playTrack(open.tracks[0], open.tracks)}>
            <Play size={13} fill="currentColor" /> Play all
          </TextBtn>
        </PlaylistHead>
        <Rows role="tabpanel" aria-label={openPlaylist.name}>
          {open.tracks.map((t, i) => (
            <TrackRow key={`${t.id}-${i}`} track={t} list={open.tracks} index={i} music={music} mode="playlist" />
          ))}
        </Rows>
      </>
    );
  }

  return (
    <>
      <PlaylistForm onSubmit={save} aria-label="Save a playlist">
        <input
          className="url"
          type="text"
          inputMode="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="Paste a YouTube playlist link"
          aria-label="Playlist link"
          disabled={!hasYouTubeKey}
          autoComplete="off"
        />
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Name it (optional)"
          aria-label="Playlist name"
          maxLength={80}
          disabled={!hasYouTubeKey}
          autoComplete="off"
        />
        <SubmitBtn type="submit" disabled={!hasYouTubeKey || saving || !url.trim()}>
          {saving ? <Loader2 size={14} className="spin" /> : <ListPlus size={14} />}
          Save
        </SubmitBtn>
      </PlaylistForm>

      {error && <ErrorNote role="alert">{error}</ErrorNote>}

      {music.playlists.length ? (
        <Rows role="tabpanel" aria-label="Saved playlists">
          {music.playlists.map((p) => (
            <PlaylistRow
              key={p.listId}
              playlist={p}
              music={music}
              loading={loadingId === p.listId}
              onPlay={() => play(p)}
              onOpen={() => withTracks(p, (tracks) => setOpen({ listId: p.listId, tracks }))}
            />
          ))}
        </Rows>
      ) : (
        <Empty>
          <span className="icon"><ListMusic size={20} /></span>
          <strong>No saved playlists yet</strong>
          {hasYouTubeKey
            ? 'Paste a YouTube playlist link above, give it a name, and play it any time.'
            : 'Saving playlists needs the YouTube API key (see the Results tab).'}
        </Empty>
      )}
    </>
  );
}

const TAB_KEY = 'workly-music-tab';
const TABS = ['results', 'playlists', 'queue', 'liked', 'history'];

export default function MusicPage() {
  const music = useMusic();
  const { current, isPlaying } = music;
  const [query, setQuery] = useState(music.lastSearch?.query || '');
  const [results, setResults] = useState(music.lastSearch?.results || []);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');
  const [playlistUrl, setPlaylistUrl] = useState('');
  const [tab, setTab] = useState(() => {
    try {
      const saved = localStorage.getItem(TAB_KEY);
      return TABS.includes(saved) ? saved : 'results';
    } catch {
      return 'results';
    }
  });
  const abortRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    try {
      localStorage.setItem(TAB_KEY, tab);
    } catch {
      /* not remembered */
    }
  }, [tab]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const runSearch = async (raw) => {
    const q = raw.trim();
    if (!q) return;
    setQuery(q);
    setTab('results');
    setError('');

    const linkId = parseYouTubeId(q);
    // A playlist link (no single video in it) goes to the Playlists tab, ready to save.
    if (!linkId && parsePlaylistId(q)) {
      setPlaylistUrl(q);
      setQuery('');
      setTab('playlists');
      return;
    }
    const cached = linkId ? null : music.cachedSearch(q);
    if (cached) {
      setResults(cached);
      music.rememberSearch(q, cached);
      return;
    }

    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setSearching(true);
    try {
      const found = linkId ? await fetchVideos([linkId], ctrl.signal) : await searchYouTube(q, ctrl.signal);
      setResults(found);
      if (linkId) {
        if (found[0]) music.playTrack(found[0]);
        else setError("That video can't be played outside YouTube.");
      } else {
        music.rememberSearch(q, found);
      }
    } catch (err) {
      if (err.name !== 'AbortError') setError(err.message);
    } finally {
      if (abortRef.current === ctrl) setSearching(false);
    }
  };

  const lists = {
    results,
    playlists: [],
    queue: music.queue,
    liked: music.favorites,
    history: music.history,
  };
  const list = lists[tab];
  const liked = current ? music.isFavorite(current.id) : false;
  const repeatLabel = { off: 'Repeat off', all: 'Repeat all', one: 'Repeat one' }[music.repeat];
  const VolumeIcon = music.muted || music.volume === 0 ? VolumeX : music.volume < 50 ? Volume1 : Volume2;

  const emptyState = {
    results: hasYouTubeKey ? (
      <Empty>
        <span className="icon"><Search size={20} /></span>
        <strong>Find something to work to</strong>
        Search for a song, artist or mix, or paste a YouTube link.
      </Empty>
    ) : (
      <Empty>
        <span className="icon"><KeyRound size={20} /></span>
        <strong>Connect YouTube search</strong>
        <span>
          Add <code>REACT_APP_YOUTUBE_API_KEY=…</code> to <code>.env.local</code> and restart the app.
        </span>
        <span>Create the key in Google Cloud → APIs &amp; Services, with YouTube Data API v3 enabled.</span>
      </Empty>
    ),
    queue: (
      <Empty>
        <span className="icon"><ListEnd size={20} /></span>
        <strong>Your queue is empty</strong>
        Play a song or use “Add to queue” on any result.
      </Empty>
    ),
    liked: (
      <Empty>
        <span className="icon"><Heart size={20} /></span>
        <strong>No liked songs yet</strong>
        Tap the heart on any song to keep it here.
      </Empty>
    ),
    history: (
      <Empty>
        <span className="icon"><History size={20} /></span>
        <strong>Nothing played yet</strong>
        Songs you play show up here.
      </Empty>
    ),
  };

  return (
    <Page>
      <SearchArea>
        <SearchForm
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            runSearch(query);
          }}
        >
          <Search size={18} aria-hidden />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={hasYouTubeKey ? 'Search songs, artists, lo-fi mixes… or paste a YouTube or playlist link' : 'YouTube search needs an API key'}
            aria-label="Search YouTube"
            disabled={!hasYouTubeKey}
            autoComplete="off"
          />
          {query && (
            <ClearBtn
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
            >
              <X size={15} />
            </ClearBtn>
          )}
          <SubmitBtn type="submit" disabled={!hasYouTubeKey || searching || !query.trim()}>
            {searching ? <Loader2 size={14} className="spin" /> : <Search size={14} />}
            Search
          </SubmitBtn>
        </SearchForm>

        {music.recentSearches.length > 0 && (
          <Chips aria-label="Recent searches">
            <span className="label"><History size={12} /> Recent</span>
            {music.recentSearches.map((s) => (
              <Chip key={s}>
                <button type="button" className="go" onClick={() => runSearch(s)} title={`Search “${s}”`} disabled={!hasYouTubeKey}>
                  {s}
                </button>
                <button type="button" className="x" onClick={() => music.forgetSearch(s)} aria-label={`Remove “${s}” from recent searches`}>
                  <X size={11} />
                </button>
              </Chip>
            ))}
          </Chips>
        )}
      </SearchArea>

      <PlayerCard aria-label="Now playing">
        <Stage>
          {current ? (
            <>
              <span className="backdrop" style={{ backgroundImage: `url("${current.thumb}")` }} aria-hidden />
              <span className={`art${isPlaying ? ' playing' : ''}`}>
                <img src={current.thumb} alt="" />
              </span>
              <span className={`eq${isPlaying ? ' on' : ''}`} aria-hidden>
                <i /><i /><i /><i />
              </span>
            </>
          ) : (
            <div className="empty">
              <span className="disc"><Music2 size={22} /></span>
              Pick a song. It keeps playing while you work.
            </div>
          )}
        </Stage>

        <NowMeta>
          <div className="text">
            <div className="title">{current?.title || 'Nothing playing'}</div>
            <div className="channel">{current?.channel || 'Search above to get started'}</div>
          </div>
          {current && (
            <Btn
              type="button"
              className={liked ? 'liked' : ''}
              onClick={() => music.toggleFavorite(current)}
              aria-label={liked ? 'Remove from Liked' : 'Add to Liked'}
              aria-pressed={liked}
            >
              <Heart size={18} fill={liked ? 'currentColor' : 'none'} />
            </Btn>
          )}
        </NowMeta>

        <div>
          <SeekBar />
          <Times />
        </div>

        <Transport>
          <Btn
            type="button"
            className={music.shuffle ? 'active' : ''}
            onClick={music.toggleShuffle}
            aria-label="Shuffle"
            aria-pressed={music.shuffle}
            title={music.shuffle ? 'Shuffle on' : 'Shuffle off'}
          >
            <Shuffle size={17} />
          </Btn>
          <Btn type="button" onClick={music.prev} disabled={!current} aria-label="Previous" title="Previous">
            <SkipBack size={19} fill="currentColor" />
          </Btn>
          <Btn type="button" className="play" onClick={music.toggle} disabled={!current} aria-label={isPlaying ? 'Pause' : 'Play'}>
            {isPlaying ? <Pause size={22} fill="currentColor" /> : <Play size={22} fill="currentColor" style={{ marginLeft: 3 }} />}
          </Btn>
          <Btn type="button" onClick={music.next} disabled={!music.hasNext} aria-label="Next" title="Next">
            <SkipForward size={19} fill="currentColor" />
          </Btn>
          <Btn
            type="button"
            className={music.repeat !== 'off' ? 'active' : ''}
            onClick={music.cycleRepeat}
            aria-label={repeatLabel}
            title={repeatLabel}
          >
            {music.repeat === 'one' ? <Repeat1 size={17} /> : <Repeat size={17} />}
          </Btn>
        </Transport>

        <VolumeRow>
          <Btn type="button" onClick={music.toggleMute} aria-label={music.muted ? 'Unmute' : 'Mute'} style={{ width: 30, height: 30 }}>
            <VolumeIcon size={16} />
          </Btn>
          <Slider
            value={music.muted ? 0 : music.volume}
            max={100}
            onChange={music.setVolume}
            label="Volume"
            valueText={`${music.muted ? 0 : music.volume}%`}
          />
        </VolumeRow>
      </PlayerCard>

      <ListCard aria-label="Music library">
        <Tabs role="tablist">
          {[
            ['results', 'Results', results.length],
            ['playlists', 'Playlists', music.playlists.length],
            ['queue', 'Queue', music.queue.length],
            ['liked', 'Liked', music.favorites.length],
            ['history', 'Recently played', music.history.length],
          ].map(([key, label, n]) => (
            <Tab key={key} type="button" role="tab" aria-selected={tab === key} $active={tab === key} onClick={() => setTab(key)}>
              {label}
              {n > 0 && <span className="n">{n}</span>}
            </Tab>
          ))}
          <span className="spacer" />
          {tab === 'queue' && music.queue.length > 1 && (
            <TextBtn type="button" onClick={music.clearQueue}>
              <Trash2 size={13} /> Clear queue
            </TextBtn>
          )}
          {tab === 'history' && music.history.length > 0 && (
            <TextBtn type="button" onClick={music.clearHistory}>
              <Trash2 size={13} /> Clear history
            </TextBtn>
          )}
          {(tab === 'results' || tab === 'liked') && list.length > 1 && (
            <TextBtn type="button" onClick={() => music.playTrack(list[0], list)}>
              <Play size={13} fill="currentColor" /> Play all
            </TextBtn>
          )}
        </Tabs>

        {tab === 'results' && error && <ErrorNote role="alert">{error}</ErrorNote>}

        {tab === 'playlists' ? (
          <PlaylistsPanel music={music} url={playlistUrl} setUrl={setPlaylistUrl} />
        ) : tab === 'results' && searching ? (
          <Empty>
            <Loader2 size={20} className="spin" />
            Searching YouTube…
          </Empty>
        ) : list.length ? (
          <Rows role="tabpanel">
            {list.map((t, i) => (
              <TrackRow key={`${t.id}-${i}`} track={t} list={list} index={i} music={music} mode={tab} />
            ))}
          </Rows>
        ) : (
          emptyState[tab]
        )}
      </ListCard>
    </Page>
  );
}
