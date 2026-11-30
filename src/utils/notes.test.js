import { TextEncoder } from 'util';
import {
  NOTE_CONTENT_MAX_BYTES,
  filterNotes,
  normalizeNoteTitle,
  notePreviewText,
  sortNotes,
  validateNoteContent,
} from './notes';

// CRA's jsdom lacks TextEncoder; browsers and Electron have it.
if (!global.TextEncoder) global.TextEncoder = TextEncoder;

describe('notes utils', () => {
  test('sortNotes puts pinned first, then newest edit, without mutating', () => {
    const input = [
      { id: 'old', updatedAt: '2026-01-01T00:00:00.000Z' },
      { id: 'pinned-old', pinned: true, updatedAt: '2025-01-01T00:00:00.000Z' },
      { id: 'new', updatedAt: '2026-06-01T00:00:00.000Z' },
    ];
    expect(sortNotes(input).map((n) => n.id)).toEqual(['pinned-old', 'new', 'old']);
    expect(input[0].id).toBe('old');
  });

  test('notePreviewText separates blocks and table cells and drops markup', () => {
    const html = '<h1>Plan</h1><p>Ship <b>it</b></p><table><tr><td>a</td><td>b</td></tr></table><img src="x.png">';
    expect(notePreviewText(html)).toBe('Plan Ship it a b');
    expect(notePreviewText('<p>abcdef</p>', 3)).toBe('abc');
    expect(notePreviewText('')).toBe('');
  });

  test('notePreviewText does not execute markup', () => {
    window.__notePwned = false;
    notePreviewText('<img src="nope" onerror="window.__notePwned = true"><p>hi</p>');
    expect(window.__notePwned).toBe(false);
  });

  test('filterNotes matches title or body, case-insensitively', () => {
    const notes = [
      { id: '1', title: 'Groceries', content: '<p>milk</p>' },
      { id: '2', title: 'Work', content: '<p>Quarterly <em>Roadmap</em></p>' },
    ];
    expect(filterNotes(notes, 'groc').map((n) => n.id)).toEqual(['1']);
    expect(filterNotes(notes, 'ROADMAP').map((n) => n.id)).toEqual(['2']);
    expect(filterNotes(notes, '   ')).toBe(notes);
  });

  test('validateNoteContent rejects content over the Firestore budget', () => {
    expect(validateNoteContent('<p>small</p>')).toBeNull();
    expect(validateNoteContent('x'.repeat(NOTE_CONTENT_MAX_BYTES + 1))).toMatch(/too large/);
  });

  test('normalizeNoteTitle collapses whitespace and caps length', () => {
    expect(normalizeNoteTitle('  a \n  b  ')).toBe('a b');
    expect(normalizeNoteTitle('x'.repeat(500))).toHaveLength(200);
    expect(normalizeNoteTitle(undefined)).toBe('');
  });
});
