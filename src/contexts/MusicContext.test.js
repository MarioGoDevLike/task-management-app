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
jest.mock('../services/youtube', () => {
  const actual = jest.requireActual('../services/youtube');
  return {
    ...actual,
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
