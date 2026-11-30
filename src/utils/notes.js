/** Pure helpers for the Notes page: limits, ordering, previews. */

/** Firestore caps a document at 1 MiB; keep a margin for the other note fields. */
export const NOTE_CONTENT_MAX_BYTES = 900_000;
export const NOTE_TITLE_MAX_LENGTH = 200;
export const UNTITLED_NOTE = 'Untitled';

export function noteContentBytes(html) {
  return html ? new TextEncoder().encode(html).length : 0;
}

/** @returns {string|null} error message, or null when the content fits. */
export function validateNoteContent(html) {
  const bytes = noteContentBytes(html);
  if (bytes <= NOTE_CONTENT_MAX_BYTES) return null;
  const kb = Math.round(bytes / 1024);
  const maxKb = Math.round(NOTE_CONTENT_MAX_BYTES / 1024);
  return `This note is too large to save (${kb}KB of ${maxKb}KB). Remove an image or use smaller ones.`;
}

export function normalizeNoteTitle(title) {
  return String(title ?? '').replace(/\s+/g, ' ').trim().slice(0, NOTE_TITLE_MAX_LENGTH);
}

/** Pinned first, then most recently edited. Does not mutate the input. */
export function sortNotes(notes) {
  return [...notes].sort((a, b) => {
    if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1;
    return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
  });
}

/** Plain-text snippet of note HTML for the list and search. */
export function notePreviewText(html, max = 140) {
  if (!html) return '';
  // DOMParser builds an inert document: images in it never load, scripts never run.
  const body = new DOMParser().parseFromString(html, 'text/html').body;
  // Keep words in adjacent blocks/cells from running together.
  body.querySelectorAll('p,h1,h2,h3,h4,li,td,th,blockquote,pre,br').forEach((el) => el.append(' '));
  return (body.textContent || '').replace(/\s+/g, ' ').trim().slice(0, max);
}

/** Case-insensitive match on title or body text. `textOf` lets callers pass cached text. */
export function filterNotes(notes, query, textOf = (n) => notePreviewText(n.content, Infinity)) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return notes;
  return notes.filter((n) => (n.title || '').toLowerCase().includes(q) || textOf(n).toLowerCase().includes(q));
}
