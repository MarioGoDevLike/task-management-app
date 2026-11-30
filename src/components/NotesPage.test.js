import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import NotesPage from './NotesPage';
import { notesAPI } from '../services/api';

jest.mock('../services/api', () => ({
  notesAPI: {
    subscribeNotes: jest.fn(),
    createNote: jest.fn(),
    updateNote: jest.fn(),
    setPinned: jest.fn(),
    shareNote: jest.fn(),
    leaveNote: jest.fn(),
    deleteNote: jest.fn(),
    listTeammates: jest.fn(),
    getUserNames: jest.fn(),
  },
}));

jest.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'me' } }),
}));

// The real editor (TipTap) is checked in the running app; here plain inputs stand
// in so the page's list, autosave, live-update and sharing logic can be tested.
jest.mock('./NoteEditor', () => {
  const ReactLib = require('react');
  return function FakeEditor({ title, content, editable, onTitleChange, onContentChange }) {
    return ReactLib.createElement(
      'div',
      { 'data-testid': 'editor', 'data-editable': String(editable), 'data-content': content },
      ReactLib.createElement('input', {
        'data-testid': 'title',
        value: title,
        readOnly: !editable,
        onChange: (e) => onTitleChange(e.target.value),
      }),
      ReactLib.createElement('textarea', {
        'data-testid': 'body',
        onChange: (e) => onContentChange(e.target.value),
      })
    );
  };
});

jest.mock('./NoteShareDialog', () => () => null);

global.IS_REACT_ACT_ENVIRONMENT = true;

const note = (over) => ({
  ownerId: 'me',
  role: 'owner',
  sharedWith: [],
  editorIds: [],
  pinned: false,
  updatedBy: 'me',
  ...over,
});

const NOTES = [
  note({ id: 'a', title: 'Older', content: '<p>first</p>', updatedAt: '2026-01-01T00:00:00.000Z' }),
  note({ id: 'b', title: 'Pinned', content: '<p>second</p>', pinned: true, updatedAt: '2025-01-01T00:00:00.000Z' }),
  note({ id: 'c', title: 'Newest', content: '<p>third</p>', updatedAt: '2026-05-01T00:00:00.000Z' }),
];

let pushRemote;

function setValue(el, value) {
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

async function render(initial = NOTES) {
  notesAPI.subscribeNotes.mockImplementation((onChange) => {
    pushRemote = (list) => act(() => onChange(list.map((n) => ({ ...n }))));
    onChange(initial.map((n) => ({ ...n })));
    return () => {};
  });
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => root.render(<NotesPage />));
  return { el, unmount: () => act(() => root.unmount()) };
}

const listTitles = (el) => Array.from(el.querySelectorAll('ul li .title')).map((n) => n.textContent);
const byTestId = (el, id) => el.querySelector(`[data-testid="${id}"]`);
const button = (el, label) => el.querySelector(`button[aria-label="${label}"]`);
const openNote = (el, title) =>
  act(() => Array.from(el.querySelectorAll('ul li button')).find((b) => b.textContent.startsWith(title)).click());
const shareButton = (el) => el.querySelector('button[aria-haspopup="dialog"]');
const advance = (ms) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
  });

beforeEach(() => {
  jest.useFakeTimers();
  notesAPI.updateNote.mockResolvedValue({ data: {} });
  notesAPI.deleteNote.mockResolvedValue({ data: {} });
  notesAPI.leaveNote.mockResolvedValue({ data: {} });
  notesAPI.setPinned.mockResolvedValue({ data: {} });
  notesAPI.getUserNames.mockResolvedValue({ data: { users: [{ id: 'sam', name: 'Sam Lee' }] } });
});

afterEach(() => {
  jest.useRealTimers();
  jest.clearAllMocks();
  document.body.innerHTML = '';
});

test('lists notes pinned first, then newest, and opens the first one', async () => {
  const { el, unmount } = await render();
  expect(listTitles(el)).toEqual(['Pinned', 'Newest', 'Older']);
  expect(byTestId(el, 'title').value).toBe('Pinned');
  unmount();
});

test('typing is saved once after a pause, with title and content together', async () => {
  const { el, unmount } = await render();
  act(() => {
    setValue(byTestId(el, 'title'), 'Pinned v2');
    setValue(byTestId(el, 'body'), '<p>a</p>');
    setValue(byTestId(el, 'body'), '<p>ab</p>');
  });
  expect(notesAPI.updateNote).not.toHaveBeenCalled();
  expect(el.textContent).toContain('Saving');

  await advance(700);
  expect(notesAPI.updateNote).toHaveBeenCalledTimes(1);
  expect(notesAPI.updateNote).toHaveBeenCalledWith('b', { title: 'Pinned v2', content: '<p>ab</p>' });
  expect(el.textContent).toContain('Saved');
  unmount();
});

test('a failed save shows "Not saved" and Retry sends it again', async () => {
  notesAPI.updateNote.mockRejectedValueOnce(new Error('offline'));
  const { el, unmount } = await render();
  act(() => setValue(byTestId(el, 'title'), 'T1'));
  await advance(700);
  expect(el.textContent).toContain('Not saved');

  const retry = Array.from(el.querySelectorAll('button')).find((b) => b.textContent === 'Retry');
  await act(async () => retry.click());
  expect(notesAPI.updateNote).toHaveBeenCalledTimes(2);
  expect(notesAPI.updateNote).toHaveBeenLastCalledWith('b', { title: 'T1' });
  expect(el.textContent).toContain('Saved');
  unmount();
});

test('an edit made after a failure is saved together with the failed one', async () => {
  notesAPI.updateNote.mockRejectedValueOnce(new Error('offline'));
  const { el, unmount } = await render();
  act(() => setValue(byTestId(el, 'title'), 'T1'));
  await advance(700);
  act(() => setValue(byTestId(el, 'body'), '<p>x</p>'));
  await advance(700);
  expect(notesAPI.updateNote).toHaveBeenLastCalledWith('b', { title: 'T1', content: '<p>x</p>' });
  unmount();
});

test('unsaved edits are flushed when leaving the page', async () => {
  const { el, unmount } = await render();
  act(() => setValue(byTestId(el, 'body'), '<p>late</p>'));
  await act(async () => unmount());
  expect(notesAPI.updateNote).toHaveBeenCalledWith('b', { content: '<p>late</p>' });
});

test('deleting your own note asks first, then removes it and opens the next one', async () => {
  const confirm = jest.spyOn(window, 'confirm').mockReturnValue(true);
  const { el, unmount } = await render();
  await act(async () => button(el, 'Delete note').click());
  expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Pinned'));
  expect(notesAPI.deleteNote).toHaveBeenCalledWith('b');
  expect(listTitles(el)).toEqual(['Newest', 'Older']);
  expect(byTestId(el, 'title').value).toBe('Newest');
  confirm.mockRestore();
  unmount();
});

describe('live updates', () => {
  test("a teammate's change shows up when you have nothing unsaved", async () => {
    const { el, unmount } = await render();
    pushRemote([...NOTES.filter((n) => n.id !== 'b'), { ...NOTES[1], content: '<p>from Sam</p>', updatedBy: 'sam' }]);
    expect(byTestId(el, 'editor').dataset.content).toBe('<p>from Sam</p>');
    unmount();
  });

  test('your unsaved typing is never replaced by an incoming copy', async () => {
    const { el, unmount } = await render();
    act(() => setValue(byTestId(el, 'body'), '<p>mine</p>'));
    pushRemote([...NOTES.filter((n) => n.id !== 'b'), { ...NOTES[1], content: '<p>older</p>' }]);
    expect(byTestId(el, 'editor').dataset.content).toBe('<p>mine</p>');
    await advance(700);
    expect(notesAPI.updateNote).toHaveBeenCalledWith('b', { content: '<p>mine</p>' });
    unmount();
  });

  test('when the open note disappears (deleted or unshared), the next one opens', async () => {
    const { el, unmount } = await render();
    pushRemote(NOTES.filter((n) => n.id !== 'b'));
    expect(listTitles(el)).toEqual(['Newest', 'Older']);
    expect(byTestId(el, 'title').value).toBe('Newest');
    unmount();
  });
});

describe('shared notes', () => {
  const shared = (role) =>
    note({
      id: 's',
      ownerId: 'sam',
      role,
      title: 'Team plan',
      content: '<p>plan</p>',
      sharedWith: ['me'],
      editorIds: role === 'editor' ? ['me'] : [],
      updatedBy: 'sam',
      updatedAt: '2026-07-01T00:00:00.000Z',
    });

  test('a view-only note opens read-only, names its owner, and offers to leave instead of delete', async () => {
    const confirm = jest.spyOn(window, 'confirm').mockReturnValue(true);
    const { el, unmount } = await render([shared('viewer'), ...NOTES]);
    openNote(el, 'Team plan');
    expect(byTestId(el, 'title').value).toBe('Team plan');
    expect(byTestId(el, 'editor').dataset.editable).toBe('false');
    expect(el.textContent).toContain("Sam Lee's note · view only");
    expect(button(el, 'Delete note')).toBeNull();
    expect(el.textContent).not.toMatch(/Saved|Saving/);

    await act(async () => button(el, 'Remove from my notes').click());
    expect(notesAPI.leaveNote).toHaveBeenCalledWith('s');
    expect(notesAPI.deleteNote).not.toHaveBeenCalled();
    confirm.mockRestore();
    unmount();
  });

  test('an editor can edit, but cannot share or delete', async () => {
    const { el, unmount } = await render([shared('editor'), ...NOTES]);
    expect(shareButton(el)).not.toBeNull(); // own pinned note opens first: owner sees Share
    openNote(el, 'Team plan');
    expect(byTestId(el, 'editor').dataset.editable).toBe('true');
    expect(el.textContent).toContain('you can edit');
    expect(shareButton(el)).toBeNull();
    expect(button(el, 'Delete note')).toBeNull();
    act(() => setValue(byTestId(el, 'body'), '<p>edited</p>'));
    await advance(700);
    expect(notesAPI.updateNote).toHaveBeenCalledWith('s', { content: '<p>edited</p>' });
    unmount();
  });

  test('the Mine / Shared with me filter splits the list', async () => {
    const { el, unmount } = await render([shared('viewer'), ...NOTES]);
    const tab = (label) => Array.from(el.querySelectorAll('[role="tab"]')).find((b) => b.textContent.startsWith(label));
    act(() => tab('Shared with me').click());
    expect(listTitles(el)).toEqual(['Team plan']);
    act(() => tab('Mine').click());
    expect(listTitles(el)).toEqual(['Pinned', 'Newest', 'Older']);
    unmount();
  });

  test('pinning is personal and goes straight to the server', async () => {
    const { el, unmount } = await render([shared('viewer'), ...NOTES]);
    openNote(el, 'Team plan');
    await act(async () => button(el, 'Pin note').click());
    expect(notesAPI.setPinned).toHaveBeenCalledWith('s', true);
    // Optimistically pinned: both pinned notes now lead the list, newest first.
    expect(listTitles(el).slice(0, 2)).toEqual(['Team plan', 'Pinned']);
    unmount();
  });
});
