/** Helpers for the Google Chat tab (the page itself runs in an Electron <webview>). */

export const GOOGLE_CHAT_URL = 'https://chat.google.com/';
/**
 * Where the Chat view starts: Google's sign-in, continuing into Chat. Signed-in
 * users pass straight through; signed-out users get the sign-in form instead of
 * the Chat marketing page. Keep in sync with START_URL in public/googleChat.js.
 */
export const GOOGLE_CHAT_START_URL = `https://accounts.google.com/ServiceLogin?continue=${encodeURIComponent(GOOGLE_CHAT_URL)}`;

/** The desktop bridge, or null when running in a plain browser (where Chat can't be embedded). */
export function googleChatBridge() {
  return (typeof window !== 'undefined' && window.electronAPI?.googleChat) || null;
}

/**
 * Unread count from the Chat page title. Google has used both "Chat (3)" and
 * "3 unread" styles; anything else counts as nothing unread.
 */
export function parseUnreadCount(title) {
  const text = String(title || '');
  const match = text.match(/\((\d+)\+?\)/) || text.match(/(\d+)\+?\s+unread/i);
  return match ? Number(match[1]) : 0;
}
