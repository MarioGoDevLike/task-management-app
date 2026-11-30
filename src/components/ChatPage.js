import React from 'react';
import styled from 'styled-components';
import { MessagesSquare, ExternalLink } from 'lucide-react';
import { GOOGLE_CHAT_URL, googleChatBridge } from '../utils/googleChat';

/**
 * /chat route. In the desktop app the always-mounted GoogleChatHost covers this
 * area, so there is nothing to draw. In a browser, Google doesn't allow Chat to
 * be embedded, so point people at the desktop app or a new tab.
 */
export default function ChatPage() {
  if (googleChatBridge()) return null;
  return (
    <Wrap>
      <MessagesSquare size={32} aria-hidden />
      <h2>Google Chat works in the Workly desktop app</h2>
      <p>Google doesn't allow Chat to be shown inside a web page, so this tab only works in the desktop app.</p>
      <a href={GOOGLE_CHAT_URL} target="_blank" rel="noopener noreferrer">
        Open Google Chat in a new tab <ExternalLink size={14} aria-hidden />
      </a>
    </Wrap>
  );
}

const Wrap = styled.div`
  max-width: 420px;
  margin: 12vh auto 0;
  padding: 0 20px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  text-align: center;
  color: var(--wp-text-muted);

  h2 {
    margin: 6px 0 0;
    font-size: 18px;
    color: var(--wp-text);
  }
  p {
    margin: 0 0 8px;
    font-size: 14px;
    line-height: 1.5;
  }
  a {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 34px;
    padding: 0 14px;
    border-radius: var(--wp-radius-sm);
    background: var(--wp-primary);
    color: var(--wp-on-primary);
    font-size: 13px;
    font-weight: 600;
    text-decoration: none;
  }
`;
