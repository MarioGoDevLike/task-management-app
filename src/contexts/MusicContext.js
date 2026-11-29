import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import toast from 'react-hot-toast';
import { loadYouTubeApi } from '../services/youtube';

/**
 * Workspace music player.
 *
 * One YouTube iframe lives for as long as the dashboard is mounted, so playback
 * survives page changes. It sits in a fixed layer on <body>: on the Music page
 * it is laid over that page's "stage" element; everywhere else it is parked
 * off-screen and keeps playing.
 *
 * Library (queue, likes, saved playlists, history, searches, volume, last position) is kept per
 * user in localStorage, so it is remembered on this device.
 */

const MusicContext = createContext(null);

const MAX_HISTORY = 60;
const MAX_SEARCHES = 8;
const DEFAULTS = {
  queue: [],
  index: -1,
  history: [],
  favorites: [],
  recentSearches: [],
  lastSearch: null,
  playlists: [], // saved YouTube playlists: { listId, name, title, channel, thumb, count, addedAt }
  volume: 70,
  muted: false,
  shuffle: false,
  repeat: 'off', // 'off' | 'all' | 'one'
  position: 0,
};

function readLibrary(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...DEFAULTS, ...JSON.parse(raw) } : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

function writeLibrary(key, lib) {
  try {
    localStorage.setItem(key, JSON.stringify(lib));
  } catch {
    /* storage full or blocked: the library just isn't saved */
  }
}

const STATUS = { '-1': 'idle', 0: 'ended', 1: 'playing', 2: 'paused', 3: 'buffering', 5: 'cued' };
const OFFSCREEN = 'position:fixed;left:-10000px;top:0;width:320px;height:180px;pointer-events:none;';

export function MusicProvider({ userKey, children }) {
  const storeKey = `workly-music:${userKey || 'anon'}`;
  const [lib, setLib] = useState(() => readLibrary(storeKey));
  const [status, setStatus] = useState('idle');
  const [stageEl, setStageEl] = useState(null);

  const libRef = useRef(lib);
  const positionRef = useRef(lib.position || 0);
  const playerRef = useRef(null);
  const playerPromiseRef = useRef(null);
  const frameRef = useRef(null);
  const errorStreakRef = useRef(0);
  const searchCacheRef = useRef(new Map());

  const current = lib.index >= 0 ? lib.queue[lib.index] || null : null;

  const commit = useCallback((patch) => {
    const next = { ...libRef.current, ...(typeof patch === 'function' ? patch(libRef.current) : patch) };
    libRef.current = next;
    setLib(next);
    return next;
  }, []);

  useEffect(() => {
    writeLibrary(storeKey, { ...lib, position: positionRef.current });
  }, [lib, storeKey]);

  /* ---------------------------------------------------------------- player */

  // The player is created once; its events go through this ref so they always see the latest handlers.
  const handlersRef = useRef({});

  const ensurePlayer = useCallback(() => {
    if (!playerPromiseRef.current) {
      playerPromiseRef.current = loadYouTubeApi()
        .then(
          (YT) =>
            new Promise((resolve) => {
              const target = document.createElement('div');
              frameRef.current.appendChild(target);
              const player = new YT.Player(target, {
                width: '100%',
                height: '100%',
                playerVars: {
                  playsinline: 1,
                  rel: 0,
                  modestbranding: 1,
                  iv_load_policy: 3,
                  ...(window.location.protocol.startsWith('http') ? { origin: window.location.origin } : {}),
                },
                events: {
                  onReady: () => {
                    const { volume, muted } = libRef.current;
                    player.setVolume(volume);
                    if (muted) player.mute();
                    else player.unMute();
                    playerRef.current = player;
                    resolve(player);
                  },
                  onStateChange: (e) => handlersRef.current.onState(e),
                  onError: (e) => handlersRef.current.onError(e),
                },
              });
            })
        )
        .catch((err) => {
          playerPromiseRef.current = null;
          toast.error(err.message);
          throw err;
        });
    }
    return playerPromiseRef.current;
  }, []);

  const loadTrack = useCallback(
    async (track, { autoplay = true, start = 0 } = {}) => {
      positionRef.current = start;
      const player = await ensurePlayer();
      const args = { videoId: track.id, startSeconds: start };
      if (autoplay) player.loadVideoById(args);
      else player.cueVideoById(args);
    },
    [ensurePlayer]
  );

  const playAt = useCallback(
    (index, queue = libRef.current.queue) => {
      const track = queue[index];
      if (!track) return;
      commit((l) => ({
        queue,
        index,
        history: [{ ...track, playedAt: Date.now() }, ...l.history.filter((h) => h.id !== track.id)].slice(0, MAX_HISTORY),
      }));
      loadTrack(track).catch(() => {});
    },
    [commit, loadTrack]
  );

  const next = useCallback(
    ({ auto = false } = {}) => {
      const { queue, index, shuffle, repeat } = libRef.current;
      if (!queue.length) return;
      if (auto && repeat === 'one') {
        playerRef.current?.seekTo(0, true);
        playerRef.current?.playVideo();
        return;
      }
      let i;
      if (shuffle && queue.length > 1) {
        do i = Math.floor(Math.random() * queue.length);
        while (i === index);
      } else {
        i = index + 1;
        if (i >= queue.length) {
          if (repeat !== 'all') return; // end of queue
          i = 0;
        }
      }
      playAt(i);
    },
    [playAt]
  );

  handlersRef.current.onState = (e) => {
    const s = STATUS[e.data] || 'idle';
    setStatus(s);
    if (s === 'playing') errorStreakRef.current = 0;
    if (s === 'ended') next({ auto: true });
  };

  handlersRef.current.onError = (e) => {
    const track = libRef.current.queue[libRef.current.index];
    const name = track?.title ? `“${track.title}”` : 'This video';
    const blocked = e.data === 101 || e.data === 150;
    toast.error(blocked ? `${name} can't be played outside YouTube. Skipping.` : `${name} couldn't be played. Skipping.`);
    errorStreakRef.current += 1;
    // Stop once every track in the queue has failed in a row, instead of looping forever.
    if (errorStreakRef.current < libRef.current.queue.length) next({ auto: true });
    else setStatus('idle');
  };

  // Restore the last track (paused, at the saved position) when the workspace opens.
  useEffect(() => {
    const restored = libRef.current.queue[libRef.current.index];
    if (restored) loadTrack(restored, { autoplay: false, start: positionRef.current }).catch(() => {});
  }, [loadTrack]);

  // Remember the playback position: periodically while playing, and on pause / leaving the page.
  useEffect(() => {
    const save = () => {
      const t = playerRef.current?.getCurrentTime?.();
      if (Number.isFinite(t) && t > 0) positionRef.current = t;
      writeLibrary(storeKey, { ...libRef.current, position: positionRef.current });
    };
    const timer = status === 'playing' ? setInterval(save, 5000) : null;
    if (status === 'paused') save();
    window.addEventListener('pagehide', save);
    return () => {
      if (timer) clearInterval(timer);
      window.removeEventListener('pagehide', save);
    };
  }, [status, storeKey]);

  // Tear the player down with the workspace (sign-out).
  useEffect(
    () => () => {
      playerRef.current?.destroy?.();
      playerRef.current = null;
      playerPromiseRef.current = null;
    },
    []
  );

  /* ----------------------------------------------------- stage positioning */

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return undefined;
    if (!stageEl) {
      frame.style.cssText = OFFSCREEN;
      return undefined;
    }
    let raf;
    let last = '';
    const place = () => {
      const r = stageEl.getBoundingClientRect();
      const bounds = document.getElementById('main-content')?.getBoundingClientRect() || {
        top: 0,
        left: 0,
        right: window.innerWidth,
        bottom: window.innerHeight,
      };
      // Clip to the scroll area so the video never draws over the top bar.
      const clip = [
        Math.max(0, bounds.top - r.top),
        Math.max(0, r.right - bounds.right),
        Math.max(0, r.bottom - bounds.bottom),
        Math.max(0, bounds.left - r.left),
      ];
      const css =
        `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;` +
        'z-index:50;border-radius:14px;overflow:hidden;background:#000;' +
        `clip-path:inset(${clip.map((c) => `${c}px`).join(' ')} round 14px);`;
      if (css !== last) {
        frame.style.cssText = css;
        last = css;
      }
      raf = requestAnimationFrame(place);
    };
    place();
    return () => {
      cancelAnimationFrame(raf);
      frame.style.cssText = OFFSCREEN;
    };
  }, [stageEl]);

  /* --------------------------------------------------------------- actions */

  const actions = useMemo(() => {
    const player = () => playerRef.current;
    const findIn = (list, id) => list.findIndex((t) => t.id === id);

    return {
      /** Play `track`. With `list`, the list becomes the queue; otherwise it's slotted in after the current track. */
      playTrack(track, list) {
        if (list) {
          playAt(Math.max(0, findIn(list, track.id)), list);
          return;
        }
        const { queue, index } = libRef.current;
        let i = findIn(queue, track.id);
        let q = queue;
        if (i < 0) {
          i = index + 1;
          q = [...queue.slice(0, i), track, ...queue.slice(i)];
        }
        playAt(i, q);
      },
      addToQueue(track) {
        const { queue, index } = libRef.current;
        if (findIn(queue, track.id) >= 0) {
          toast('Already in your queue');
          return;
        }
        const q = [...queue, track];
        if (index < 0) playAt(q.length - 1, q);
        else {
          commit({ queue: q });
          toast.success('Added to queue');
        }
      },
      playNext(track) {
        const { queue, index } = libRef.current;
        if (index < 0) {
          playAt(0, [track]);
          return;
        }
        const cur = queue[index];
        if (cur.id === track.id) return;
        const rest = queue.filter((t) => t.id !== track.id);
        const at = findIn(rest, cur.id) + 1;
        const q = [...rest.slice(0, at), track, ...rest.slice(at)];
        commit({ queue: q, index: findIn(q, cur.id) });
        toast.success('Plays next');
      },
      removeFromQueue(i) {
        const { queue, index } = libRef.current;
        const q = queue.filter((_, k) => k !== i);
        if (i !== index) {
          commit({ queue: q, index: i < index ? index - 1 : index });
          return;
        }
        if (!q.length) {
          player()?.stopVideo?.();
          commit({ queue: [], index: -1 });
          setStatus('idle');
          return;
        }
        const ni = Math.min(i, q.length - 1);
        commit({ queue: q, index: ni });
        loadTrack(q[ni], { autoplay: status === 'playing' }).catch(() => {});
      },
      clearQueue() {
        const { queue, index } = libRef.current;
        const cur = queue[index];
        commit(cur ? { queue: [cur], index: 0 } : { queue: [], index: -1 });
      },
      jumpTo(i) {
        playAt(i);
      },
      toggle() {
        const cur = libRef.current.queue[libRef.current.index];
        if (!cur) return;
        const p = player();
        if (!p) {
          loadTrack(cur, { start: positionRef.current }).catch(() => {});
          return;
        }
        if (status === 'playing' || status === 'buffering') p.pauseVideo();
        else p.playVideo();
      },
      next: () => next(),
      prev() {
        const p = player();
        const { index } = libRef.current;
        if ((p?.getCurrentTime?.() || 0) > 3 || index <= 0) {
          p?.seekTo(0, true);
          positionRef.current = 0;
          return;
        }
        playAt(index - 1);
      },
      seek(sec) {
        positionRef.current = sec;
        player()?.seekTo(sec, true);
      },
      setVolume(v) {
        const volume = Math.max(0, Math.min(100, Math.round(v)));
        commit({ volume, muted: volume === 0 });
        const p = player();
        p?.setVolume(volume);
        if (volume > 0) p?.unMute();
        else p?.mute();
      },
      toggleMute() {
        const muted = !libRef.current.muted;
        const volume = !muted && libRef.current.volume === 0 ? 50 : libRef.current.volume;
        commit({ muted, volume });
        const p = player();
        if (muted) p?.mute();
        else {
          p?.setVolume(volume);
          p?.unMute();
        }
      },
      toggleShuffle() {
        commit((l) => ({ shuffle: !l.shuffle }));
      },
      cycleRepeat() {
        commit((l) => ({ repeat: l.repeat === 'off' ? 'all' : l.repeat === 'all' ? 'one' : 'off' }));
      },
      toggleFavorite(track) {
        commit((l) =>
          findIn(l.favorites, track.id) >= 0
            ? { favorites: l.favorites.filter((t) => t.id !== track.id) }
            : { favorites: [{ ...track, likedAt: Date.now() }, ...l.favorites] }
        );
      },
      clearHistory() {
        commit({ history: [] });
      },
      rememberSearch(query, results) {
        const q = query.trim();
        searchCacheRef.current.set(q.toLowerCase(), results);
        commit((l) => ({
          lastSearch: { query: q, results },
          recentSearches: [q, ...l.recentSearches.filter((s) => s.toLowerCase() !== q.toLowerCase())].slice(
            0,
            MAX_SEARCHES
          ),
        }));
      },
      cachedSearch(query) {
        return searchCacheRef.current.get(query.trim().toLowerCase()) || null;
      },
      forgetSearch(query) {
        commit((l) => ({ recentSearches: l.recentSearches.filter((s) => s !== query) }));
      },
      /** Saves a playlist (newest first). Returns false if that playlist is already saved. */
      savePlaylist(playlist) {
        if (libRef.current.playlists.some((p) => p.listId === playlist.listId)) return false;
        commit((l) => ({ playlists: [{ ...playlist, addedAt: Date.now() }, ...l.playlists] }));
        return true;
      },
      renamePlaylist(listId, name) {
        const n = name.trim();
        if (!n) return;
        commit((l) => ({ playlists: l.playlists.map((p) => (p.listId === listId ? { ...p, name: n } : p)) }));
      },
      removePlaylist(listId) {
        commit((l) => ({ playlists: l.playlists.filter((p) => p.listId !== listId) }));
      },
    };
  }, [commit, loadTrack, next, playAt, status]);

  const favoriteIds = useMemo(() => new Set(lib.favorites.map((t) => t.id)), [lib.favorites]);

  const value = useMemo(
    () => ({
      ...lib,
      ...actions,
      current,
      status,
      isPlaying: status === 'playing' || status === 'buffering',
      hasNext: lib.queue.length > 1 && (lib.shuffle || lib.repeat === 'all' || lib.index < lib.queue.length - 1),
      isFavorite: (id) => favoriteIds.has(id),
      playerRef,
      positionRef,
      registerStage: setStageEl,
    }),
    [lib, actions, current, status, favoriteIds]
  );

  return (
    <MusicContext.Provider value={value}>
      {children}
      {createPortal(<div ref={frameRef} style={{ position: 'fixed', left: -10000, top: 0, width: 320, height: 180 }} />, document.body)}
    </MusicContext.Provider>
  );
}

export function useMusic() {
  const ctx = useContext(MusicContext);
  if (!ctx) throw new Error('useMusic must be used inside MusicProvider');
  return ctx;
}

/** Live playback position, polled from the player (kept out of context to avoid app-wide re-renders). */
export function useMusicProgress() {
  const { playerRef, positionRef, current } = useMusic();
  const fallbackDuration = current?.duration || 0;
  const [progress, setProgress] = useState({ time: positionRef.current, duration: fallbackDuration });

  useEffect(() => {
    const tick = () => {
      const p = playerRef.current;
      const t = p?.getCurrentTime?.();
      const d = p?.getDuration?.();
      setProgress((prev) => {
        const time = Number.isFinite(t) && t > 0 ? t : positionRef.current;
        const duration = Number.isFinite(d) && d > 0 ? d : fallbackDuration;
        return prev.time === time && prev.duration === duration ? prev : { time, duration };
      });
    };
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [playerRef, positionRef, fallbackDuration]);

  return progress;
}
