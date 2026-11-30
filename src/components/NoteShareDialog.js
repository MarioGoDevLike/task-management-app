import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import styled from 'styled-components';
import toast from 'react-hot-toast';
import { X, Search, Users, Loader2 } from 'lucide-react';
import { notesAPI } from '../services/api';

const ACCESS = [
  { value: 'none', label: 'No access' },
  { value: 'view', label: 'Can view' },
  { value: 'edit', label: 'Can edit' },
];

function initials(name) {
  const parts = String(name || '?').trim().split(/\s+/);
  return (parts.length > 1 ? parts[0][0] + parts[1][0] : parts[0].slice(0, 2)).toUpperCase();
}

function errorMessage(err, fallback) {
  return err?.response?.data?.message || err?.message || fallback;
}

/** Owner-only dialog: choose which teammates can view or edit a note. */
export default function NoteShareDialog({ note, names, onClose }) {
  // Snapshot what the dialog opened with; live updates to the note shouldn't reset the form.
  const initial = useRef({ sharedWith: note.sharedWith, editorIds: note.editorIds, names }).current;
  const [people, setPeople] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [access, setAccess] = useState(() =>
    Object.fromEntries(initial.sharedWith.map((id) => [id, initial.editorIds.includes(id) ? 'edit' : 'view']))
  );
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const panelRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    let cancelled = false;
    notesAPI
      .listTeammates()
      .then(({ data }) => {
        if (cancelled) return;
        // Keep people it's already shared with even if they've left the team,
        // so the owner can still see and remove them.
        const known = new Set(data.users.map((u) => u.id));
        const former = initial.sharedWith
          .filter((id) => !known.has(id))
          .map((id) => ({ id, name: initial.names[id] || 'Former teammate', email: '', former: true }));
        setPeople([...data.users, ...former]);
      })
      .catch((err) => !cancelled && setLoadError(errorMessage(err, 'Could not load your team')));
    return () => {
      cancelled = true;
    };
  }, [initial]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    panelRef.current?.querySelector('input, select')?.focus();
  }, [people]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = people || [];
    return q ? list.filter((p) => `${p.name} ${p.email}`.toLowerCase().includes(q)) : list;
  }, [people, query]);

  const sharedCount = Object.values(access).filter((v) => v !== 'none').length;

  const setAll = (value) =>
    setAccess((prev) => ({ ...prev, ...Object.fromEntries(visible.map((p) => [p.id, value])) }));

  const save = async () => {
    setSaving(true);
    try {
      const shares = Object.entries(access)
        .filter(([, role]) => role !== 'none')
        .map(([userId, role]) => ({ userId, role }));
      await notesAPI.shareNote(note.id, shares);
      toast.success(
        shares.length ? `Shared with ${shares.length} ${shares.length === 1 ? 'person' : 'people'}` : 'Note is private again'
      );
      onClose();
    } catch (err) {
      toast.error(errorMessage(err, "Couldn't update sharing"));
      setSaving(false);
    }
  };

  return createPortal(
    <Overlay onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <Panel ref={panelRef} role="dialog" aria-modal="true" aria-labelledby="note-share-title">
        <Head>
          <div>
            <h2 id="note-share-title">Share “{note.title.trim() || 'Untitled'}”</h2>
            <p>
              Pick people from your teams. Viewers can read the note, editors can also change it. Only you can delete it
              or change who has access.
            </p>
          </div>
          <CloseButton type="button" onClick={onClose} aria-label="Close">
            <X size={16} aria-hidden />
          </CloseButton>
        </Head>

        {loadError ? (
          <Message>{loadError}</Message>
        ) : !people ? (
          <Message>
            <Loader2 size={16} className="spin" aria-hidden /> Loading your team…
          </Message>
        ) : !people.length ? (
          <Message>
            <Users size={20} aria-hidden />
            You're not in a team with anyone yet. An admin can add you to a team from the Dashboard.
          </Message>
        ) : (
          <>
            <Tools>
              {people.length > 5 && (
                <SearchBox>
                  <Search size={14} aria-hidden />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Find a teammate"
                    aria-label="Find a teammate"
                  />
                </SearchBox>
              )}
              <BulkSelect
                aria-label={query ? 'Set access for everyone listed' : 'Set access for everyone'}
                value=""
                onChange={(e) => e.target.value && setAll(e.target.value)}
              >
                <option value="">{query ? 'Everyone listed…' : 'Everyone…'}</option>
                {ACCESS.map((a) => (
                  <option key={a.value} value={a.value}>
                    {a.label}
                  </option>
                ))}
              </BulkSelect>
            </Tools>
            <People>
              {visible.map((p) => {
                const value = access[p.id] || 'none';
                return (
                  <li key={p.id}>
                    <Avatar aria-hidden $on={value !== 'none'}>
                      {initials(p.name)}
                    </Avatar>
                    <div className="who">
                      <span className="name">{p.name}</span>
                      <span className="email">{p.former ? 'No longer in your teams' : p.email}</span>
                    </div>
                    <RoleSelect
                      aria-label={`Access for ${p.name}`}
                      value={value}
                      $on={value !== 'none'}
                      onChange={(e) => setAccess((prev) => ({ ...prev, [p.id]: e.target.value }))}
                    >
                      {ACCESS.map((a) => (
                        <option key={a.value} value={a.value}>
                          {a.label}
                        </option>
                      ))}
                    </RoleSelect>
                  </li>
                );
              })}
              {!visible.length && <li className="none">No teammates match “{query}”.</li>}
            </People>
          </>
        )}

        <Foot>
          <span className="summary">{sharedCount ? `${sharedCount} with access` : 'Only you'}</span>
          <GhostButton type="button" onClick={onClose}>
            Cancel
          </GhostButton>
          <PrimaryButton type="button" onClick={save} disabled={saving || !people || !!loadError}>
            {saving ? 'Saving…' : 'Save'}
          </PrimaryButton>
        </Foot>
      </Panel>
    </Overlay>,
    document.body
  );
}

/* ------------------------------------------------------------ styles */

const Overlay = styled.div`
  position: fixed;
  inset: 0;
  z-index: 400;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: var(--wp-overlay);
  backdrop-filter: var(--wp-overlay-blur);
  -webkit-backdrop-filter: var(--wp-overlay-blur);
`;

const Panel = styled.div`
  width: min(520px, 100%);
  max-height: min(640px, calc(100dvh - 32px));
  display: flex;
  flex-direction: column;
  border: 1px solid var(--wp-border);
  border-radius: var(--wp-radius-lg);
  background: var(--wp-surface-elevated);
  backdrop-filter: var(--wp-glass-blur);
  -webkit-backdrop-filter: var(--wp-glass-blur);
  box-shadow: var(--wp-shadow-xl);
  color: var(--wp-text);

  .spin {
    animation: note-share-spin 0.9s linear infinite;
  }
  @keyframes note-share-spin {
    to {
      transform: rotate(360deg);
    }
  }
`;

const Head = styled.div`
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 18px 18px 12px;

  h2 {
    margin: 0;
    font-size: 16px;
    font-weight: 700;
    overflow-wrap: anywhere;
  }
  p {
    margin: 6px 0 0;
    font-size: 13px;
    line-height: 1.45;
    color: var(--wp-text-muted);
  }
`;

const CloseButton = styled.button`
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  margin-left: auto;
  border: 0;
  border-radius: var(--wp-radius-sm);
  background: transparent;
  color: var(--wp-text-muted);
  cursor: pointer;

  &:hover {
    background: var(--wp-hover);
    color: var(--wp-text);
  }
  &:focus-visible {
    outline: none;
    box-shadow: var(--wp-focus-ring);
  }
`;

const Message = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 28px 24px;
  text-align: center;
  font-size: 13px;
  line-height: 1.5;
  color: var(--wp-text-muted);
`;

const Tools = styled.div`
  display: flex;
  gap: 8px;
  padding: 0 18px 10px;
`;

const SearchBox = styled.label`
  flex: 1;
  display: flex;
  align-items: center;
  gap: 6px;
  height: 32px;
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
  }
`;

const selectBase = `
  height: 32px;
  padding: 0 8px;
  border: 1px solid var(--wp-input-border);
  border-radius: var(--wp-radius-sm);
  background: var(--wp-input-bg);
  color: var(--wp-text);
  font: inherit;
  font-size: 13px;
  cursor: pointer;

  &:focus-visible {
    outline: none;
    box-shadow: var(--wp-focus-ring);
  }
`;

const BulkSelect = styled.select`
  ${selectBase}
  margin-left: auto;
`;

const RoleSelect = styled.select`
  ${selectBase}
  flex-shrink: 0;
  width: 112px;
  color: ${({ $on }) => ($on ? 'var(--wp-primary)' : 'var(--wp-text-muted)')};
  font-weight: ${({ $on }) => ($on ? 600 : 400)};
`;

const People = styled.ul`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  list-style: none;
  margin: 0;
  padding: 0 10px 8px;

  li {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px;
    border-radius: var(--wp-radius-sm);

    &:hover {
      background: var(--wp-hover);
    }
  }
  li.none {
    justify-content: center;
    padding: 20px;
    font-size: 13px;
    color: var(--wp-text-subtle);
  }
  .who {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .name,
  .email {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .name {
    font-size: 13.5px;
    font-weight: 600;
  }
  .email {
    font-size: 12px;
    color: var(--wp-text-subtle);
  }
`;

const Avatar = styled.span`
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  font-size: 12px;
  font-weight: 700;
  background: ${({ $on }) => ($on ? 'var(--wp-primary)' : 'var(--wp-surface-3)')};
  color: ${({ $on }) => ($on ? 'var(--wp-on-primary)' : 'var(--wp-text-muted)')};
`;

const Foot = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 18px;
  border-top: 1px solid var(--wp-border);

  .summary {
    margin-right: auto;
    font-size: 12px;
    color: var(--wp-text-subtle);
  }
`;

const GhostButton = styled.button`
  height: 32px;
  padding: 0 14px;
  border: 1px solid var(--wp-border);
  border-radius: var(--wp-radius-sm);
  background: transparent;
  color: var(--wp-text);
  font: inherit;
  font-size: 13px;
  cursor: pointer;

  &:hover {
    background: var(--wp-hover);
  }
  &:focus-visible {
    outline: none;
    box-shadow: var(--wp-focus-ring);
  }
`;

const PrimaryButton = styled.button`
  height: 32px;
  padding: 0 16px;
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
    opacity: 0.55;
    cursor: default;
  }
  &:focus-visible {
    outline: none;
    box-shadow: var(--wp-focus-ring);
  }
`;
