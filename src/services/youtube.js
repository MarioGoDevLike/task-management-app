/**
 * YouTube access for the Music feature: search (Data API v3) and the
 * IFrame Player API loader. The key is a browser key, like the Firebase one —
 * restrict it to your app's origins in Google Cloud.
 */

const API_KEY = process.env.REACT_APP_YOUTUBE_API_KEY || '';
const API = 'https://www.googleapis.com/youtube/v3';

export const hasYouTubeKey = Boolean(API_KEY);

const decoder = typeof document !== 'undefined' ? document.createElement('textarea') : null;
function decodeEntities(s = '') {
  if (!decoder) return s;
  decoder.innerHTML = s;
  return decoder.value;
}

/** "PT1H2M3S" → seconds */
function parseIsoDuration(iso = '') {
  const m = /P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(iso);
  if (!m) return 0;
  const [, d, h, min, s] = m.map((x) => Number(x) || 0);
  return d * 86400 + h * 3600 + min * 60 + s;
}

/** Pulls a video id out of a pasted YouTube link; null for anything else. */
export function parseYouTubeId(input = '') {
  try {
    const url = new URL(input.trim());
    const host = url.hostname.replace(/^(www|m|music)\./, '');
    if (host === 'youtu.be') return url.pathname.slice(1, 12) || null;
    if (host === 'youtube.com') {
      if (url.searchParams.get('v')) return url.searchParams.get('v');
      const parts = url.pathname.split('/');
      const i = parts.findIndex((p) => p === 'shorts' || p === 'embed' || p === 'live');
      if (i >= 0 && parts[i + 1]) return parts[i + 1];
    }
  } catch {
    /* not a URL */
  }
  return null;
}

/** Pulls a playlist id out of a pasted YouTube link (the `list` param), or accepts a bare id. */
export function parsePlaylistId(input = '') {
  const raw = input.trim();
  try {
    const url = new URL(raw);
    const host = url.hostname.replace(/^(www|m|music)\./, '');
    if (host === 'youtube.com' || host === 'youtu.be') return url.searchParams.get('list') || null;
    return null;
  } catch {
    return /^(PL|OL|UU|FL|LL)[\w-]{10,}$/.test(raw) ? raw : null;
  }
}

async function call(path, params, signal) {
  const qs = new URLSearchParams({ ...params, key: API_KEY });
  const res = await fetch(`${API}/${path}?${qs}`, { signal });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const reason = body?.error?.errors?.[0]?.reason;
    if (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded') {
      throw new Error("Today's YouTube search limit is used up. It resets at midnight Pacific time.");
    }
    if (reason === 'playlistNotFound' || reason === 'playlistItemsNotAccessible') {
      throw new Error("That playlist couldn't be opened. It may be private, deleted, or a YouTube Mix — use a public or unlisted playlist.");
    }
    if (res.status === 400 || res.status === 403) {
      throw new Error('YouTube rejected the API key. Check that YouTube Data API v3 is enabled for it.');
    }
    throw new Error(body?.error?.message || 'YouTube search failed. Try again.');
  }
  return body;
}

/** Title/channel/duration for the given ids, dropping ones that can't be embedded (1 quota unit). */
export async function fetchVideos(ids, signal) {
  if (!ids.length) return [];
  const data = await call('videos', { part: 'snippet,contentDetails,status', id: ids.join(','), maxResults: '50' }, signal);
  const byId = new Map(
    (data.items || [])
      .filter((v) => v.status?.embeddable !== false)
      .map((v) => [
        v.id,
        {
          id: v.id,
          title: decodeEntities(v.snippet?.title),
          channel: decodeEntities(v.snippet?.channelTitle),
          thumb: v.snippet?.thumbnails?.medium?.url || `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`,
          duration: parseIsoDuration(v.contentDetails?.duration),
        },
      ])
  );
  return ids.map((id) => byId.get(id)).filter(Boolean);
}

/** Searches embeddable videos (101 quota units per call). */
export async function searchYouTube(query, signal) {
  const data = await call(
    'search',
    { part: 'snippet', type: 'video', videoEmbeddable: 'true', maxResults: '20', q: query },
    signal
  );
  const ids = (data.items || []).map((i) => i.id?.videoId).filter(Boolean);
  return fetchVideos(ids, signal);
}

const MAX_PLAYLIST_TRACKS = 200;

/** Title and cover of a playlist (1 quota unit). */
export async function fetchPlaylistInfo(listId, signal) {
  const data = await call('playlists', { part: 'snippet,contentDetails', id: listId }, signal);
  const p = data.items?.[0];
  if (!p) {
    throw new Error("That playlist couldn't be opened. It may be private, deleted, or a YouTube Mix — use a public or unlisted playlist.");
  }
  const thumbs = p.snippet?.thumbnails || {};
  return {
    title: decodeEntities(p.snippet?.title) || 'Untitled playlist',
    channel: decodeEntities(p.snippet?.channelTitle),
    thumb: thumbs.medium?.url || thumbs.default?.url || '',
    count: p.contentDetails?.itemCount || 0,
  };
}

/** Playable tracks of a playlist, in order (≈2 quota units per 50 tracks, capped at 200 tracks). */
export async function fetchPlaylistTracks(listId, signal) {
  const ids = [];
  let pageToken;
  do {
    // eslint-disable-next-line no-await-in-loop
    const data = await call(
      'playlistItems',
      { part: 'contentDetails', playlistId: listId, maxResults: '50', ...(pageToken ? { pageToken } : {}) },
      signal
    );
    (data.items || []).forEach((i) => i.contentDetails?.videoId && ids.push(i.contentDetails.videoId));
    pageToken = data.nextPageToken;
  } while (pageToken && ids.length < MAX_PLAYLIST_TRACKS);

  const unique = [...new Set(ids)].slice(0, MAX_PLAYLIST_TRACKS);
  const chunks = [];
  for (let i = 0; i < unique.length; i += 50) chunks.push(unique.slice(i, i + 50));
  const pages = await Promise.all(chunks.map((c) => fetchVideos(c, signal)));
  return pages.flat();
}

let apiPromise = null;
/** Loads the IFrame Player API once; resolves with window.YT. */
export function loadYouTubeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!apiPromise) {
    apiPromise = new Promise((resolve, reject) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        prev?.();
        resolve(window.YT);
      };
      const s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      s.async = true;
      s.onerror = () => {
        apiPromise = null;
        s.remove();
        reject(new Error('Could not load the YouTube player. Check your connection.'));
      };
      document.head.appendChild(s);
    });
  }
  return apiPromise;
}

export function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const s = Math.floor(sec % 60);
  const m = Math.floor(sec / 60) % 60;
  const h = Math.floor(sec / 3600);
  const ss = String(s).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
