import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { MemoryRouter } from 'react-router-dom';
import { MusicProvider, useMusic } from './MusicContext';
import MusicPage from '../components/MusicPage';
import MusicMiniPlayer from '../components/MusicMiniPlayer';

jest.mock('react-hot-toast', () => {
  const t = jest.fn();
  t.success = jest.fn();
  t.error = jest.fn();
  return { __esModule: true, default: t };
});

// Fake IFrame Player: records calls and lets tests fire player events.
const mockPlayers = [];
let mockHasKey = false;
const mockPlaylistTracks = jest.fn();
jest.mock('../services/youtube', () => {
  const actual = jest.requireActual('../services/youtube');
  return {
    ...actual,
    get hasYouTubeKey() {
      return mockHasKey;
    },
    fetchPlaylistInfo: async () => ({ title: 'Deep Focus', channel: 'Lofi Co', thumb: '', count: 3 }),
    fetchPlaylistTracks: (...a) => mockPlaylistTracks(...a),
    loadYouTubeApi: () =>
      Promise.resolve({
        Player: function Player(_el, opts) {
          this.calls = [];
          this.time = 0;
          this.opts = opts;
          ['loadVideoById', 'cueVideoById', 'playVideo', 'pauseVideo', 'stopVideo', 'setVolume', 'mute', 'unMute', 'destroy'].forEach(
            (m) => {
              this[m] = (...a) => this.calls.push([m, ...a]);
            }
          );
          this.seekTo = (t) => {
            this.time = t;
            this.calls.push(['seekTo', t]);
          };
          this.getCurrentTime = () => this.time;
          this.getDuration = () => 200;
          mockPlayers.push(this);
          setTimeout(() => opts.events.onReady(), 0);
        },
      }),
  };
});

global.IS_REACT_ACT_ENVIRONMENT = true;

const A = { id: 'aaaaaaaaaaa', title: 'Song A', channel: 'Chan A', thumb: '', duration: 100 };
const B = { id: 'bbbbbbbbbbb', title: 'Song B', channel: 'Chan B', thumb: '', duration: 120 };
const C = { id: 'ccccccccccc', title: 'Song C', channel: 'Chan C', thumb: '', duration: 140 };

let api;
function Grab() {
  api = useMusic();
  return null;
}

const flush = () => act(() => new Promise((r) => setTimeout(r, 5)));

const roots = [];
function mount(user = 'u1') {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  act(() =>
    root.render(
      <MemoryRouter>
        <MusicProvider userKey={user}>
          <Grab />
          <MusicMiniPlayer />
          <MusicPage />
        </MusicProvider>
      </MemoryRouter>
    )
  );
  const handle = { el, unmount: () => act(() => root.unmount()) };
  roots.push(handle);
  return handle;
}

beforeEach(() => {
  mockPlayers.length = 0;
  mockHasKey = false;
  localStorage.clear();
});
afterEach(() => {
  roots.splice(0).forEach((r) => {
    try {
      r.unmount();
    } catch {
      /* already unmounted */
    }
    r.el.remove();
  });
});

test('plays a list, advances on end, and remembers everything per user', async () => {
  const first = mount();
  act(() => api.playTrack(B, [A, B, C]));
  await flush();
  const p = mockPlayers[0];
  expect(p.calls).toContainEqual(['loadVideoById', { videoId: B.id, startSeconds: 0 }]);
  expect(api.current.id).toBe(B.id);

  // YouTube reports "ended" → next track loads
  act(() => p.opts.events.onStateChange({ data: 0 }));
  await flush();
  expect(api.current.id).toBe(C.id);

  act(() => api.toggleFavorite(C));
  act(() => api.setVolume(35));
  act(() => api.rememberSearch('lofi', [A, B]));
  expect(document.body.textContent).toContain('Song C');
  first.unmount();

  const saved = JSON.parse(localStorage.getItem('workly-music:u1'));
  expect(saved.queue.map((t) => t.id)).toEqual([A.id, B.id, C.id]);
  expect(saved.index).toBe(2);
  expect(saved.favorites[0].id).toBe(C.id);
  expect(saved.history.map((t) => t.id)).toEqual([C.id, B.id]);
  expect(saved.volume).toBe(35);
  expect(saved.recentSearches).toEqual(['lofi']);

  // Coming back restores the track, cued (not autoplaying), at the saved position
  localStorage.setItem('workly-music:u1', JSON.stringify({ ...saved, position: 42 }));
  const second = mount();
  await flush();
  expect(api.current.id).toBe(C.id);
  expect(mockPlayers[1].calls).toContainEqual(['cueVideoById', { videoId: C.id, startSeconds: 42 }]);
  expect(mockPlayers[1].calls).toContainEqual(['setVolume', 35]);
  expect(second.el.querySelector('input[type="search"]').value).toBe('lofi');
  second.unmount();

  // A different user gets their own, empty library
  mount('u2');
  expect(api.current).toBeNull();
  expect(api.favorites).toEqual([]);
});

test('queue editing: add, play next, remove current', async () => {
  mount();
  act(() => api.addToQueue(A)); // empty queue → starts playing A
  await flush();
  act(() => api.addToQueue(B));
  act(() => api.playNext(C));
  expect(api.queue.map((t) => t.id)).toEqual([A.id, C.id, B.id]);

  act(() => api.removeFromQueue(0)); // removing the current track moves on to the next
  await flush();
  expect(api.current.id).toBe(C.id);
  expect(api.queue.map((t) => t.id)).toEqual([C.id, B.id]);
});

test('unplayable videos are skipped, and it stops when the whole queue fails', async () => {
  mount();
  act(() => api.playTrack(A, [A, B]));
  await flush();
  const p = mockPlayers[0];
  act(() => p.opts.events.onError({ data: 150 }));
  await flush();
  expect(api.current.id).toBe(B.id);
  act(() => p.opts.events.onError({ data: 150 }));
  await flush();
  expect(api.current.id).toBe(B.id); // did not loop back around
});

test('Music page shows setup guidance when no API key is configured', () => {
  const { el } = mount();
  expect(el.textContent).toContain('Connect YouTube search');
  const liked = [...el.querySelectorAll('[role="tab"]')].find((t) => t.textContent.startsWith('Liked'));
  act(() => liked.click());
  expect(el.textContent).toContain('No liked songs yet');
});

test('parsePlaylistId reads the list param from playlist and watch links', () => {
  const { parsePlaylistId } = jest.requireActual('../services/youtube');
  expect(parsePlaylistId('https://www.youtube.com/playlist?list=PLabc123DEF456')).toBe('PLabc123DEF456');
  expect(parsePlaylistId('https://youtube.com/watch?v=aaaaaaaaaaa&list=PLxyz987654321&index=2')).toBe('PLxyz987654321');
  expect(parsePlaylistId('https://music.youtube.com/playlist?list=OLAK5uy_abcdefghij')).toBe('OLAK5uy_abcdefghij');
  expect(parsePlaylistId(' PLabc123DEF456 ')).toBe('PLabc123DEF456');
  expect(parsePlaylistId('https://youtube.com/watch?v=aaaaaaaaaaa')).toBeNull();
  expect(parsePlaylistId('https://example.com/?list=PLabc123DEF456')).toBeNull();
  expect(parsePlaylistId('lofi beats')).toBeNull();
});

function setInput(input, value) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  act(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

test('playlists: paste a link, name it, rename, play it, and it is remembered', async () => {
  mockHasKey = true;
  mockPlaylistTracks.mockResolvedValue([A, B, C]);
  const first = mount();
  const tab = [...first.el.querySelectorAll('[role="tab"]')].find((t) => t.textContent.startsWith('Playlists'));
  act(() => tab.click());

  const urlInput = first.el.querySelector('input[aria-label="Playlist link"]');
  const nameInput = first.el.querySelector('input[aria-label="Playlist name"]');
  const form = first.el.querySelector('form[aria-label="Save a playlist"]');

  // Not a playlist link → explained, nothing saved
  setInput(urlInput, 'https://youtube.com/watch?v=aaaaaaaaaaa');
  act(() => form.requestSubmit());
  expect(first.el.textContent).toContain('list=');
  expect(api.playlists).toEqual([]);

  setInput(urlInput, 'https://www.youtube.com/playlist?list=PLfocus1234567');
  setInput(nameInput, 'Morning focus');
  await act(async () => form.requestSubmit());
  await flush();
  expect(api.playlists.map((p) => [p.listId, p.name])).toEqual([['PLfocus1234567', 'Morning focus']]);
  expect(first.el.textContent).toContain('Morning focus');

  // Same playlist again → rejected as a duplicate
  setInput(urlInput, 'https://youtube.com/watch?v=bbbbbbbbbbb&list=PLfocus1234567');
  await act(async () => form.requestSubmit());
  expect(first.el.textContent).toContain('Already saved as “Morning focus”');
  expect(api.playlists).toHaveLength(1);

  act(() => api.renamePlaylist('PLfocus1234567', '  Deep work  '));
  expect(api.playlists[0].name).toBe('Deep work');
  act(() => api.renamePlaylist('PLfocus1234567', '   ')); // blank names are ignored
  expect(api.playlists[0].name).toBe('Deep work');

  // Playing it loads the songs as the queue
  const playBtn = first.el.querySelector('button[aria-label="Play Deep work"]');
  await act(async () => playBtn.click());
  await flush();
  expect(mockPlaylistTracks).toHaveBeenCalledWith('PLfocus1234567');
  expect(api.queue.map((t) => t.id)).toEqual([A.id, B.id, C.id]);
  expect(api.current.id).toBe(A.id);
  first.unmount();

  const saved = JSON.parse(localStorage.getItem('workly-music:u1'));
  expect(saved.playlists[0]).toMatchObject({ listId: 'PLfocus1234567', name: 'Deep work', title: 'Deep Focus', count: 3 });

  mount();
  expect(api.playlists[0].name).toBe('Deep work');
  act(() => api.removePlaylist('PLfocus1234567'));
  expect(api.playlists).toEqual([]);
});
