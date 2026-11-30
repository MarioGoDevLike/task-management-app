/**
 * Google Chat inside Workly: the real chat.google.com in an Electron <webview>.
 *
 * The guest page gets its own persistent session (so the Google sign-in is
 * remembered and isolated from the app), no preload, no Node, and a sandbox.
 * Only this one kind of webview may be attached, and only to Google Chat.
 */
const { app, ipcMain, session, shell } = require('electron');

const PARTITION = 'persist:google-chat';
const CHAT_URL = 'https://chat.google.com/';
// Must match GOOGLE_CHAT_START_URL in src/utils/googleChat.js.
const START_URL = `https://accounts.google.com/ServiceLogin?continue=${encodeURIComponent(CHAT_URL)}`;
const ALLOWED_PERMISSIONS = new Set(['notifications', 'clipboard-sanitized-write', 'fullscreen']);

function openExternally(url) {
  try {
    const { protocol } = new URL(url);
    if (protocol === 'https:' || protocol === 'http:' || protocol === 'mailto:') shell.openExternal(url);
  } catch {
    /* not a URL: ignore */
  }
}

/**
 * Google refuses sign-in in browsers that identify as embedded, so the Chat
 * session presents itself as the Chrome it is built on.
 */
function chromeIdentity() {
  const major = String(process.versions.chrome || '').split('.')[0];
  const appName = app.getName().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const userAgent = app.userAgentFallback
    .replace(/\sElectron\/\S+/, '')
    .replace(new RegExp(`\\s${appName}\\/\\S+`, 'i'), '');
  const brands = `"Chromium";v="${major}", "Google Chrome";v="${major}", "Not)A;Brand";v="24"`;
  return { userAgent, brands };
}

function configureSession() {
  const ses = session.fromPartition(PARTITION);
  const { userAgent, brands } = chromeIdentity();
  ses.setUserAgent(userAgent);
  ses.webRequest.onBeforeSendHeaders((details, callback) => {
    const headers = details.requestHeaders;
    const key = Object.keys(headers).find((k) => k.toLowerCase() === 'sec-ch-ua');
    if (key) {
      delete headers[key];
      headers['sec-ch-ua'] = brands;
    }
    callback({ requestHeaders: headers });
  });
  ses.setPermissionRequestHandler((_wc, permission, callback) => callback(ALLOWED_PERMISSIONS.has(permission)));
  ses.setPermissionCheckHandler((_wc, permission) => ALLOWED_PERMISSIONS.has(permission));
}

/** Rules for the Chat guest page itself. Returns true if `contents` is that guest. */
function secureGuest(contents) {
  if (contents.getType() !== 'webview' || contents.session !== session.fromPartition(PARTITION)) return false;
  // Links and pop-ups (attachments, Meet, docs) open in the user's browser.
  contents.setWindowOpenHandler(({ url }) => {
    openExternally(url);
    return { action: 'deny' };
  });
  // Inside the view, only https pages (Google, or a company's single sign-on page).
  contents.on('will-navigate', (event, url) => {
    if (!url.startsWith('https://')) {
      event.preventDefault();
      openExternally(url);
    }
  });
  return true;
}

/** Only the Chat webview may attach to the app window, and only with locked-down settings. */
function guardWebviews(hostContents) {
  hostContents.on('will-attach-webview', (event, webPreferences, params) => {
    const src = String(params.src || '');
    if (params.partition !== PARTITION || (src !== START_URL && !src.startsWith(CHAT_URL))) {
      event.preventDefault();
      return;
    }
    delete webPreferences.preload;
    webPreferences.nodeIntegration = false;
    webPreferences.nodeIntegrationInSubFrames = false;
    webPreferences.contextIsolation = true;
    webPreferences.sandbox = true;
    webPreferences.webSecurity = true;
  });
}

function registerGoogleChat() {
  configureSession();
  // Sign out by wiping only the Chat session's cookies and storage.
  ipcMain.handle('google-chat:sign-out', async () => {
    const ses = session.fromPartition(PARTITION);
    await ses.clearStorageData();
    await ses.clearCache();
    return true;
  });
  ipcMain.handle('google-chat:open-external', () => {
    shell.openExternal(CHAT_URL);
    return true;
  });
}

module.exports = { PARTITION, CHAT_URL, registerGoogleChat, guardWebviews, secureGuest };
