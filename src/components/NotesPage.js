import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import styled, { keyframes } from 'styled-components';
import toast from 'react-hot-toast';
import {
  Plus,
  Search,
  Pin,
  PinOff,
  Copy,
  Trash2,
  ArrowLeft,
  NotebookPen,
  Check,
  Loader2,
  AlertCircle,
  Users,
  Share2,
  LogOut,
  Eye,
} from 'lucide-react';
import { notesAPI } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import NoteEditor from './NoteEditor';
import NoteShareDialog from './NoteShareDialog';
import { UNTITLED_NOTE, filterNotes, notePreviewText, sortNotes } from '../utils/notes';

const SAVE_DELAY_MS = 700;

const SCOPES = [
  { value: 'all', label: 'All' },
  { value: 'mine', label: 'Mine' },
  { value: 'shared', label: 'Shared with me' },
];

function errorMessage(err, fallback) {
  return err?.response?.data?.message || err?.message || fallback;
}

/** Errors after which keeping the edit for a retry is pointless: the note is gone or no longer ours to edit. */
function isAccessLost(err) {
  const status = err?.response?.status;
  return status === 403 || status === 404 || err?.code === 'permission-denied';
}

function formatWhen(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });
}

/**
 * Plain text per note, recomputed only when that note's content changes, so
 * typing in one note doesn't re-parse every other note's HTML.
 */
function useNoteText(notes) {
  const cache = useRef(new Map());
  return useMemo(() => {
    const next = new Map();
    notes.forEach((n) => {
      const hit = cache.current.get(n.id);
      next.set(
        n.id,
        hit && hit.content === n.content ? hit : { content: n.content, text: notePreviewText(n.content, Infinity) }
      );
    });
    cache.current = next;
    return (note) => next.get(note.id)?.text || '';
  }, [notes]);
}

/** Display names for note owners and last editors, fetched once per person. */
function useUserNames(notes, myId) {
  const [names, setNames] = useState({});
  const requested = useRef(new Set());
  useEffect(() => {
    const missing = new Set();
    notes.forEach((n) => {
      [n.ownerId, n.updatedBy, ...n.sharedWith].forEach((id) => {
        if (id && id !== myId && !requested.current.has(id)) missing.add(id);
      });
    });
    if (!missing.size) return;
    missing.forEach((id) => requested.current.add(id));
    notesAPI
      .getUserNames([...missing])
      .then(({ data }) => setNames((prev) => ({ ...prev, ...Object.fromEntries(data.users.map((u) => [u.id, u.name])) })))
      .catch(() => missing.forEach((id) => requested.current.delete(id)));
  }, [notes, myId]);
  return names;
}

export default function NotesPage() {
  const { user } = useAuth();
  const myId = user?.id || user?._id;
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState('all');
  const [saveState, setSaveState] = useState('saved'); // saved | pending | saving | error
  const [creating, setCreating] = useState(false);
  const [freshId, setFreshId] = useState(null);
  const [sharing, setSharing] = useState(false);
  const [mobileView, setMobileView] = useState('list'); // small screens show one pane at a time

  // Autosave: edits collect per note and are written after a short pause, one
  // batch at a time so writes for the same note never race each other. Notes
  // with unsaved or in-flight edits keep their local text when live updates
  // arrive, so a teammate's older copy never overwrites what you just typed.
  const pendingRef = useRef(new Map());
  const inflightRef = useRef(new Set());
  const timerRef = useRef(null);
  const saveChainRef = useRef(Promise.resolve());

  const flush = useCallback(() => {
    clearTimeout(timerRef.current);
    timerRef.current = null;
    const batch = pendingRef.current;
    if (!batch.size) return saveChainRef.current;
    pendingRef.current = new Map();
    batch.forEach((_, id) => inflightRef.current.add(id));
    setSaveState('saving');
    saveChainRef.current = saveChainRef.current.then(async () => {
      let failure = null;
      for (const [id, patch] of batch) {
        try {
          await notesAPI.updateNote(id, patch);
        } catch (err) {
          if (isAccessLost(err)) {
            toast.error(errorMessage(err, 'This note is no longer available'), { id: `note-lost-${id}` });
          } else {
            failure = err;
            // Keep it for a retry; anything typed since then wins.
            pendingRef.current.set(id, { ...patch, ...(pendingRef.current.get(id) || {}) });
          }
        } finally {
          inflightRef.current.delete(id);
        }
      }
      if (failure) {
        setSaveState('error');
        toast.error(errorMessage(failure, "Couldn't save your note"), { id: 'note-save' });
      } else {
        setSaveState(pendingRef.current.size ? 'pending' : 'saved');
      }
    });
    return saveChainRef.current;
  }, []);

  const queue = useCallback(
    (id, patch) => {
      pendingRef.current.set(id, { ...(pendingRef.current.get(id) || {}), ...patch });
      setNotes((list) =>
        list.map((n) => (n.id === id ? { ...n, ...patch, updatedBy: myId, updatedAt: new Date().toISOString() } : n))
      );
      setSaveState('pending');
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(flush, SAVE_DELAY_MS);
    },
    [flush, myId]
  );

  // Save whatever is pending when leaving the page or closing the window.
  useEffect(() => {
    const onUnload = () => flush();
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      flush();
    };
  }, [flush]);

  // Live list: your notes plus notes shared with you.
  useEffect(() => {
    let first = true;
    const unsubscribe = notesAPI.subscribeNotes(
      (remote) => {
        setNotes((local) => {
          const localById = new Map(local.map((n) => [n.id, n]));
          return remote.map((r) => {
            const l = localById.get(r.id);
            const dirty = pendingRef.current.has(r.id) || inflightRef.current.has(r.id);
            return l && dirty ? { ...r, title: l.title, content: l.content, updatedAt: l.updatedAt, updatedBy: l.updatedBy } : r;
          });
        });
        if (first) {
          first = false;
          setSelectedId((cur) => cur || sortNotes(remote)[0]?.id || null);
          setLoading(false);
        }
      },
      (err) => {
        setLoadError(errorMessage(err, "Couldn't load your notes"));
        setLoading(false);
      }
    );
    return unsubscribe;
  }, []);

  const textOf = useNoteText(notes);
  const names = useUserNames(notes, myId);
  const nameOf = (id) => (id === myId ? 'you' : names[id] || '…');
  const sorted = useMemo(() => sortNotes(notes), [notes]);
  const scoped = useMemo(
    () =>
      scope === 'all' ? sorted : sorted.filter((n) => (scope === 'mine' ? n.role === 'owner' : n.role !== 'owner')),
    [sorted, scope]
  );
  const visible = useMemo(() => filterNotes(scoped, query, textOf), [scoped, query, textOf]);
  const selected = notes.find((n) => n.id === selectedId) || null;
  const sharedWithMeCount = notes.filter((n) => n.role !== 'owner').length;

  // The open note vanished (deleted by its owner, or access removed): move on.
  useEffect(() => {
    if (loading || !selectedId || selected) return;
    pendingRef.current.delete(selectedId);
    setSelectedId(sorted[0]?.id || null);
    setSharing(false);
    setMobileView('list');
  }, [loading, selectedId, selected, sorted]);

  const select = (id) => {
    if (id !== selectedId) flush();
    setSelectedId(id);
    setFreshId(null);
    setMobileView('editor');
  };

  const create = async (body) => {
    if (creating) return;
    setCreating(true);
    flush();
    try {
      const { data } = await notesAPI.createNote(body);
      // The live listener usually delivers it first; don't add it twice.
      setNotes((list) => (list.some((n) => n.id === data.note.id) ? list : [data.note, ...list]));
      setSelectedId(data.note.id);
      setFreshId(body ? null : data.note.id);
      setQuery('');
      setScope('all');
      setMobileView('editor');
      if (body) toast.success('Copy created in your notes');
    } catch (err) {
      toast.error(errorMessage(err, "Couldn't create a note"));
    } finally {
      setCreating(false);
    }
  };

  const togglePin = async (note) => {
    const pinned = !note.pinned;
    setNotes((list) => list.map((n) => (n.id === note.id ? { ...n, pinned } : n)));
    try {
      await notesAPI.setPinned(note.id, pinned);
    } catch (err) {
      setNotes((list) => list.map((n) => (n.id === note.id ? { ...n, pinned: !pinned } : n)));
      toast.error(errorMessage(err, "Couldn't update the pin"));
    }
  };

  /** Owner deletes for everyone; a recipient only removes it from their own list. */
  const remove = async (note) => {
    const name = note.title.trim() || UNTITLED_NOTE;
    const isOwner = note.role === 'owner';
    const question = isOwner
      ? `Delete "${name}"?${note.sharedWith.length ? ' Everyone you shared it with will lose it too.' : ''} This can't be undone.`
      : `Remove "${name}" from your notes? ${nameOf(note.ownerId)} would need to share it again.`;
    if (!window.confirm(question)) return;
    pendingRef.current.delete(note.id);
    try {
      await saveChainRef.current; // let an in-flight save for this note finish first
      if (isOwner) await notesAPI.deleteNote(note.id);
      else await notesAPI.leaveNote(note.id);
      const idx = visible.findIndex((n) => n.id === note.id);
      const rest = visible.filter((n) => n.id !== note.id);
      setNotes((list) => list.filter((n) => n.id !== note.id));
      if (selectedId === note.id) {
        setSelectedId(rest[Math.max(0, Math.min(idx, rest.length - 1))]?.id || null);
        setMobileView('list');
      }
      toast.success(isOwner ? 'Note deleted' : 'Removed from your notes');
    } catch (err) {
      toast.error(errorMessage(err, isOwner ? "Couldn't delete the note" : "Couldn't remove the note"));
    }
  };

  if (loading) {
    return (
      <Page aria-busy="true" aria-label="Loading notes">
        <ListPane>
          <ListHeader>
            <Bone style={{ flex: 1, height: 34 }} />
          </ListHeader>
          {[0, 1, 2, 3].map((i) => (
            <SkeletonItem key={i}>
              <Bone style={{ width: '60%', height: 12 }} />
              <Bone style={{ width: '90%', height: 10 }} />
            </SkeletonItem>
          ))}
        </ListPane>
        <EditorPane />
      </Page>
    );
  }

  if (loadError) {
    return (
      <Page $single>
        <Empty>
          <AlertCircle size={28} aria-hidden />
          <h2>Couldn't load your notes</h2>
          <p>{loadError}</p>
          <PrimaryButton type="button" onClick={() => window.location.reload()}>
            Try again
          </PrimaryButton>
        </Empty>
      </Page>
    );
  }

  if (!notes.length) {
    return (
      <Page $single>
        <Empty>
          <NotebookPen size={32} aria-hidden />
          <h2>Your notes live here</h2>
          <p>
            Private until you share them with your team. Use headings, colors, checklists, tables and images, whatever
            helps you think.
          </p>
          <PrimaryButton type="button" onClick={() => create()} disabled={creating}>
            <Plus size={15} aria-hidden /> New note
          </PrimaryButton>
        </Empty>
      </Page>
    );
  }

  const isOwner = selected?.role === 'owner';
  const canEdit = selected && selected.role !== 'viewer';
  const isShared = selected && (selected.role !== 'owner' || selected.sharedWith.length > 0);

  return (
    <Page $mobileView={mobileView}>
      <ListPane aria-label="Your notes">
        <ListHeader>
          <SearchBox>
            <Search size={14} aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search notes"
              aria-label="Search notes"
            />
          </SearchBox>
          <IconButton type="button" $primary onClick={() => create()} disabled={creating} aria-label="New note" title="New note">
            <Plus size={16} aria-hidden />
          </IconButton>
        </ListHeader>

        {sharedWithMeCount > 0 && (
          <Scopes role="tablist" aria-label="Show">
            {SCOPES.map((s) => (
              <button
                key={s.value}
                type="button"
                role="tab"
                aria-selected={scope === s.value}
                className={scope === s.value ? 'on' : ''}
                onClick={() => setScope(s.value)}
              >
                {s.label}
                {s.value === 'shared' && <span className="count">{sharedWithMeCount}</span>}
              </button>
            ))}
          </Scopes>
        )}

        <NoteList>
          {visible.map((n) => (
            <li key={n.id}>
              <NoteItem
                type="button"
                $active={n.id === selectedId}
                aria-current={n.id === selectedId ? 'true' : undefined}
                onClick={() => select(n.id)}
              >
                <div className="row">
                  <span className={`title${n.title.trim() ? '' : ' untitled'}`}>{n.title.trim() || UNTITLED_NOTE}</span>
                  {(n.role !== 'owner' || n.sharedWith.length > 0) && (
                    <Users size={12} className="shared" aria-label="Shared" />
                  )}
                  {n.pinned && <Pin size={12} className="pin" aria-label="Pinned" />}
                </div>
                <div className="row meta">
                  <span className="when">{formatWhen(n.updatedAt)}</span>
                  {n.role !== 'owner' && <span className="owner">{nameOf(n.ownerId)}</span>}
                  <span className="preview">{textOf(n).slice(0, 120) || 'No content'}</span>
                </div>
              </NoteItem>
            </li>
          ))}
          {!visible.length && (
            <NoMatch>
              {query ? `No notes match “${query}”.` : scope === 'mine' ? "You haven't written any notes yet." : 'Nothing here yet.'}
            </NoMatch>
          )}
        </NoteList>
        <ListFooter>
          {notes.length} {notes.length === 1 ? 'note' : 'notes'}
          {sharedWithMeCount > 0 && ` · ${sharedWithMeCount} shared with you`}
        </ListFooter>
      </ListPane>

      <EditorPane>
        {selected ? (
          <>
            <EditorHeader>
              <IconButton type="button" className="back" onClick={() => setMobileView('list')} aria-label="Back to notes">
                <ArrowLeft size={16} aria-hidden />
              </IconButton>
              {canEdit && <SaveStatus state={saveState} onRetry={flush} />}
              {!isOwner && (
                <AccessBadge $view={!canEdit}>
                  {canEdit ? <Users size={12} aria-hidden /> : <Eye size={12} aria-hidden />}
                  {nameOf(selected.ownerId)}'s note · {canEdit ? 'you can edit' : 'view only'}
                </AccessBadge>
              )}
              {isShared && (
                <LastEdit title={new Date(selected.updatedAt).toLocaleString()}>
                  Edited by {nameOf(selected.updatedBy)} · {formatWhen(selected.updatedAt)}
                </LastEdit>
              )}
              <span className="spacer" />
              {isOwner && (
                <ShareButton type="button" onClick={() => setSharing(true)} aria-haspopup="dialog">
                  <Share2 size={14} aria-hidden />
                  <span className="label">Share</span>
                  {selected.sharedWith.length > 0 && <span className="count">{selected.sharedWith.length}</span>}
                </ShareButton>
              )}
              <IconButton
                type="button"
                onClick={() => togglePin(selected)}
                aria-pressed={selected.pinned}
                aria-label={selected.pinned ? 'Unpin note' : 'Pin note'}
                title={selected.pinned ? 'Unpin' : 'Pin to top (just for you)'}
              >
                {selected.pinned ? <PinOff size={16} aria-hidden /> : <Pin size={16} aria-hidden />}
              </IconButton>
              <IconButton
                type="button"
                onClick={() =>
                  create({ title: `${selected.title.trim() || UNTITLED_NOTE} (copy)`, content: selected.content })
                }
                disabled={creating}
                aria-label="Duplicate note"
                title={isOwner ? 'Duplicate' : 'Make your own copy'}
              >
                <Copy size={16} aria-hidden />
              </IconButton>
              {isOwner ? (
                <IconButton type="button" $danger onClick={() => remove(selected)} aria-label="Delete note" title="Delete">
                  <Trash2 size={16} aria-hidden />
                </IconButton>
              ) : (
                <IconButton
                  type="button"
                  $danger
                  onClick={() => remove(selected)}
                  aria-label="Remove from my notes"
                  title="Remove from my notes"
                >
                  <LogOut size={16} aria-hidden />
                </IconButton>
              )}
            </EditorHeader>
            <NoteEditor
              key={selected.id}
              content={selected.content}
              title={selected.title}
              editable={canEdit}
              autoFocusTitle={freshId === selected.id}
              onTitleChange={(title) => queue(selected.id, { title })}
              onContentChange={(content) => queue(selected.id, { content })}
            />
            {sharing && isOwner && (
              <NoteShareDialog note={selected} names={names} onClose={() => setSharing(false)} />
            )}
          </>
        ) : (
          <Empty>
            <NotebookPen size={28} aria-hidden />
            <p>Pick a note, or start a new one.</p>
          </Empty>
        )}
      </EditorPane>
    </Page>
  );
}

function SaveStatus({ state, onRetry }) {
  if (state === 'error') {
    return (
      <Saved $error role="status">
        <AlertCircle size={13} aria-hidden /> Not saved
        <button type="button" onClick={onRetry}>
          Retry
        </button>
      </Saved>
    );
  }
  if (state === 'saved') {
    return (
      <Saved role="status">
        <Check size={13} aria-hidden /> Saved
      </Saved>
    );
  }
  return (
    <Saved role="status">
      <Loader2 size={13} className="spin" aria-hidden /> Saving…
    </Saved>
  );
}

/* ------------------------------------------------------------ styles */

const spin = keyframes`to { transform: rotate(360deg); }`;
const pulse = keyframes`50% { opacity: 0.5; }`;

const glass = `
  background: var(--wp-surface);
  backdrop-filter: var(--wp-glass-blur);
  -webkit-backdrop-filter: var(--wp-glass-blur);
  border: 1px solid var(--wp-border);
  border-radius: var(--wp-radius-lg);
  box-shadow: var(--wp-shadow-sm);
`;

const Page = styled.div`
  box-sizing: border-box;
  height: calc(100dvh - 52px); /* below the 52px app top bar */
  padding: 16px;
  display: grid;
  grid-template-columns: ${({ $single }) => ($single ? '1fr' : 'minmax(240px, 300px) minmax(0, 1fr)')};
  gap: 16px;

  @media (max-width: 900px) {
    grid-template-columns: minmax(0, 1fr);
    padding: 10px;

    ${({ $mobileView }) =>
      $mobileView === 'editor'
        ? '> section:first-child { display: none; }'
        : $mobileView === 'list'
          ? '> section:last-child { display: none; }'
          : ''}
  }
`;

const ListPane = styled.section`
  ${glass}
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
`;

const EditorPane = styled.section`
  ${glass}
  display: flex;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
`;

const ListHeader = styled.div`
  display: flex;
  gap: 8px;
  padding: 12px;
  border-bottom: 1px solid var(--wp-border);
`;

const Scopes = styled.div`
  display: flex;
  gap: 2px;
  padding: 6px 12px;
  border-bottom: 1px solid var(--wp-border);

  button {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 26px;
    padding: 0 9px;
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: var(--wp-text-muted);
    font: inherit;
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;

    &:hover {
      background: var(--wp-hover);
      color: var(--wp-text);
    }
    &.on {
      background: var(--wp-primary-muted);
      color: var(--wp-primary);
    }
    &:focus-visible {
      outline: none;
      box-shadow: var(--wp-focus-ring);
    }
  }
  .count {
    min-width: 16px;
    padding: 0 4px;
    border-radius: 999px;
    background: var(--wp-primary);
    color: var(--wp-on-primary);
    font-size: 10px;
    font-weight: 700;
    line-height: 16px;
    text-align: center;
  }
`;

const SearchBox = styled.label`
  flex: 1;
  display: flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 10px;
  border: 1px solid var(--wp-input-border);
  border-radius: var(--wp-radius-sm);
  background: var(--wp-input-bg);
  color: var(--wp-text-subtle);

  &:focus-within {
    box-shadow: var(--wp-focus-ring);
  }
  input {
    flex: 1;
    min-width: 0;
    border: 0;
    outline: none;
    background: transparent;
    color: var(--wp-text);
    font: inherit;
    font-size: 13px;

    &::placeholder {
      color: var(--wp-input-placeholder);
    }
  }
`;

const IconButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 34px;
  height: 34px;
  border-radius: var(--wp-radius-sm);
  border: 1px solid ${({ $primary }) => ($primary ? 'transparent' : 'var(--wp-border)')};
  background: ${({ $primary }) => ($primary ? 'var(--wp-primary)' : 'transparent')};
  color: ${({ $primary, $danger }) =>
    $primary ? 'var(--wp-on-primary)' : $danger ? 'var(--wp-error)' : 'var(--wp-text-muted)'};
  cursor: pointer;
  transition: background var(--wp-dur-fast) ease, color var(--wp-dur-fast) ease;

  &:hover:not(:disabled) {
    background: ${({ $primary, $danger }) =>
      $primary ? 'var(--wp-primary-hover)' : $danger ? 'var(--wp-error-bg)' : 'var(--wp-hover)'};
    color: ${({ $primary, $danger }) =>
      $primary ? 'var(--wp-on-primary)' : $danger ? 'var(--wp-error)' : 'var(--wp-text)'};
  }
  &:disabled {
    opacity: 0.5;
    cursor: default;
  }
  &:focus-visible {
    outline: none;
    box-shadow: var(--wp-focus-ring);
  }
`;

const ShareButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 12px;
  border: 1px solid var(--wp-primary-border);
  border-radius: var(--wp-radius-sm);
  background: var(--wp-primary-muted);
  color: var(--wp-primary);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;

  &:hover {
    background: var(--wp-primary);
    color: var(--wp-on-primary);
  }
  &:focus-visible {
    outline: none;
    box-shadow: var(--wp-focus-ring);
  }
  .count {
    min-width: 18px;
    padding: 0 5px;
    border-radius: 999px;
    background: var(--wp-primary);
    color: var(--wp-on-primary);
    font-size: 11px;
    line-height: 18px;
    text-align: center;
  }
  &:hover .count {
    background: var(--wp-on-primary);
    color: var(--wp-primary);
  }
  @media (max-width: 480px) {
    .label {
      display: none;
    }
  }
`;

const AccessBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  padding: 3px 9px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  background: ${({ $view }) => ($view ? 'var(--wp-warning-bg)' : 'var(--wp-info-bg)')};
  color: ${({ $view }) => ($view ? 'var(--wp-warning)' : 'var(--wp-info)')};
`;

const LastEdit = styled.span`
  min-width: 0;
  font-size: 12px;
  color: var(--wp-text-subtle);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;

  @media (max-width: 640px) {
    display: none;
  }
`;

const NoteList = styled.ul`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  list-style: none;
  margin: 0;
  padding: 6px;
`;

const NoteItem = styled.button`
  display: block;
  width: 100%;
  text-align: left;
  padding: 9px 10px;
  margin-bottom: 2px;
  border: 0;
  border-radius: var(--wp-radius-sm);
  background: ${({ $active }) => ($active ? 'var(--wp-primary-muted)' : 'transparent')};
  box-shadow: ${({ $active }) => ($active ? 'inset 2px 0 0 var(--wp-primary)' : 'none')};
  color: var(--wp-text);
  font: inherit;
  cursor: pointer;

  &:hover {
    background: ${({ $active }) => ($active ? 'var(--wp-primary-muted)' : 'var(--wp-hover)')};
  }
  &:focus-visible {
    outline: none;
    box-shadow: var(--wp-focus-ring);
  }

  .row {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }
  .title {
    flex: 1;
    min-width: 0;
    font-size: 13.5px;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .untitled {
    color: var(--wp-text-subtle);
    font-style: italic;
  }
  .pin,
  .shared {
    flex-shrink: 0;
    color: var(--wp-primary);
  }
  .shared {
    color: var(--wp-text-subtle);
  }
  .meta {
    margin-top: 3px;
    font-size: 12px;
    color: var(--wp-text-subtle);
  }
  .when {
    flex-shrink: 0;
    font-variant-numeric: tabular-nums;
  }
  .owner {
    flex-shrink: 0;
    max-width: 40%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: 600;
    color: var(--wp-text-muted);
  }
  .preview {
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
`;

const NoMatch = styled.li`
  padding: 24px 12px;
  text-align: center;
  font-size: 13px;
  color: var(--wp-text-subtle);
`;

const ListFooter = styled.div`
  padding: 8px 14px;
  border-top: 1px solid var(--wp-border);
  font-size: 12px;
  color: var(--wp-text-subtle);
`;

const EditorHeader = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  padding: 8px 10px;
  border-bottom: 1px solid var(--wp-border);

  .spacer {
    flex: 1;
  }
  .back {
    display: none;
  }
  @media (max-width: 900px) {
    .back {
      display: inline-flex;
    }
  }
`;

const Saved = styled.span`
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  gap: 5px;
  padding-left: 4px;
  font-size: 12px;
  color: ${({ $error }) => ($error ? 'var(--wp-error)' : 'var(--wp-text-subtle)')};

  .spin {
    animation: ${spin} 0.9s linear infinite;
  }
  button {
    border: 0;
    background: none;
    padding: 0 2px;
    color: var(--wp-primary);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
    text-decoration: underline;
  }
`;

const Empty = styled.div`
  margin: auto;
  max-width: 380px;
  padding: 32px 20px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  text-align: center;
  color: var(--wp-text-muted);

  h2 {
    margin: 4px 0 0;
    font-size: 18px;
    color: var(--wp-text);
  }
  p {
    margin: 0 0 6px;
    font-size: 14px;
    line-height: 1.5;
  }
`;

const PrimaryButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 14px;
  border: 0;
  border-radius: var(--wp-radius-sm);
  background: var(--wp-primary);
  color: var(--wp-on-primary);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: var(--wp-primary-hover);
  }
  &:disabled {
    opacity: 0.6;
  }
  &:focus-visible {
    outline: none;
    box-shadow: var(--wp-focus-ring);
  }
`;

const SkeletonItem = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px 16px;
`;

const Bone = styled.div`
  border-radius: 6px;
  background: var(--wp-skeleton);
  animation: ${pulse} 1.4s ease-in-out infinite;
`;
