import React, { useEffect, useRef, useState } from 'react';
import styled, { keyframes } from 'styled-components';
import { RotateCw, ExternalLink, LogOut, Loader2, AlertCircle } from 'lucide-react';
import { GOOGLE_CHAT_START_URL, googleChatBridge, parseUnreadCount } from '../utils/googleChat';

const USED_KEY = 'workly-google-chat-used';

function readUsed() {
  try {
    return localStorage.getItem(USED_KEY) === '1';
  } catch {
    return false;
  }
}

function markUsed() {
  try {
    localStorage.setItem(USED_KEY, '1');
  } catch {
    /* storage unavailable: Chat just loads on first visit each launch */
  }
}

/**
 * Google Chat, kept alive for the whole session like the music player: it is
 * laid over the page area while on /chat and hidden (but still running, so new
 * messages and notifications keep arriving) everywhere else. It loads on the
 * first visit, and at startup once you've used it before.
 * Desktop app only; renders nothing in a browser.
 */
export default function GoogleChatHost({ active, onUnreadChange }) {
  const bridge = googleChatBridge();
  const [mounted, setMounted] = useState(readUsed);

  useEffect(() => {
    if (active && !mounted) {
      setMounted(true);
      markUsed();
    }
  }, [active, mounted]);

  if (!bridge || !mounted) return null;
  return <ChatLayer bridge={bridge} active={active} onUnreadChange={onUnreadChange} />;
}

function ChatLayer({ bridge, active, onUnreadChange }) {
  const viewRef = useRef(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(null);
  const onUnreadRef = useRef(onUnreadChange);
  onUnreadRef.current = onUnreadChange;

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return undefined;
    const onTitle = (e) => onUnreadRef.current?.(parseUnreadCount(e.title));
    const onStart = () => {
      setLoading(true);
      setFailed(null);
    };
    const onStop = () => setLoading(false);
    const onFail = (e) => {
      // -3 is an aborted load (e.g. a redirect replaced it); not an error.
      if (!e.isMainFrame || e.errorCode === -3) return;
      setFailed(e.errorDescription || 'Could not reach Google Chat');
      setLoading(false);
    };
    view.addEventListener('page-title-updated', onTitle);
    view.addEventListener('did-start-loading', onStart);
    view.addEventListener('did-stop-loading', onStop);
    view.addEventListener('did-fail-load', onFail);
    return () => {
      view.removeEventListener('page-title-updated', onTitle);
      view.removeEventListener('did-start-loading', onStart);
      view.removeEventListener('did-stop-loading', onStop);
      view.removeEventListener('did-fail-load', onFail);
    };
  }, []);

  const reload = () => {
    setFailed(null);
    viewRef.current?.loadURL(GOOGLE_CHAT_START_URL);
  };

  const signOut = async () => {
    if (!window.confirm('Sign out of Google Chat in Workly? Your Google account stays signed in elsewhere.')) return;
    await bridge.signOut();
    onUnreadRef.current?.(0);
    reload();
  };

  const tab = active ? 0 : -1;

  return (
    <Layer $active={active} aria-hidden={!active}>
      <Bar>
        <span className="brand">Google Chat</span>
        {loading && <Loader2 size={13} className="spin" aria-label="Loading" />}
        <span className="spacer" />
        <BarButton type="button" onClick={reload} title="Reload" aria-label="Reload Google Chat" tabIndex={tab}>
          <RotateCw size={14} aria-hidden />
        </BarButton>
        <BarButton
          type="button"
          onClick={() => bridge.openExternal()}
          title="Open in your browser"
          aria-label="Open Google Chat in your browser"
          tabIndex={tab}
        >
          <ExternalLink size={14} aria-hidden />
        </BarButton>
        <BarButton type="button" onClick={signOut} title="Sign out of Google Chat" aria-label="Sign out of Google Chat" tabIndex={tab}>
          <LogOut size={14} aria-hidden />
        </BarButton>
      </Bar>
      <ViewWrap>
        <webview ref={viewRef} src={GOOGLE_CHAT_START_URL} partition={bridge.partition} allowpopups="true" title="Google Chat" />
        {failed && (
          <Failed role="alert">
            <AlertCircle size={22} aria-hidden />
            <strong>Google Chat didn't load</strong>
            <span>{failed}. Check your connection and try again.</span>
            <button type="button" onClick={reload}>
              Try again
            </button>
          </Failed>
        )}
      </ViewWrap>
    </Layer>
  );
}

/* ------------------------------------------------------------ styles */

const spin = keyframes`to { transform: rotate(360deg); }`;

const Layer = styled.div`
  position: absolute;
  top: 52px; /* below the app top bar */
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 5;
  display: flex;
  flex-direction: column;
  background: var(--wp-bg);
  /* Hidden but alive: visibility keeps the view sized and running. */
  visibility: ${({ $active }) => ($active ? 'visible' : 'hidden')};
  pointer-events: ${({ $active }) => ($active ? 'auto' : 'none')};
`;

const Bar = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 8px 0 14px;
  border-bottom: 1px solid var(--wp-border);
  background: var(--wp-surface-2);
  font-size: 12px;
  color: var(--wp-text-muted);

  .brand {
    font-weight: 600;
    color: var(--wp-text);
  }
  .spin {
    animation: ${spin} 0.9s linear infinite;
  }
  .spacer {
    flex: 1;
  }
`;

const BarButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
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

const ViewWrap = styled.div`
  position: relative;
  flex: 1;
  min-height: 0;
  background: #fff;

  webview {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
`;

const Failed = styled.div`
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 24px;
  text-align: center;
  background: var(--wp-bg);
  color: var(--wp-text-muted);
  font-size: 13px;

  strong {
    font-size: 15px;
    color: var(--wp-text);
  }
  button {
    margin-top: 6px;
    height: 32px;
    padding: 0 14px;
    border: 0;
    border-radius: var(--wp-radius-sm);
    background: var(--wp-primary);
    color: var(--wp-on-primary);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
`;
