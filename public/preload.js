const { contextBridge, ipcRenderer } = require('electron');

// Expose protected methods that allow the renderer process to use
// the ipcRenderer without exposing the entire object
contextBridge.exposeInMainWorld('electronAPI', {
  // Example: expose methods for communication between main and renderer
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  
  // Add more APIs as needed
  getVersion: () => ipcRenderer.invoke('get-version'),
  
  // Window controls
  minimize: () => ipcRenderer.invoke('minimize-window'),
  maximize: () => ipcRenderer.invoke('maximize-window'),
  close: () => ipcRenderer.invoke('close-window'),

  // Google Chat tab (the page itself runs in an isolated <webview>).
  googleChat: {
    partition: 'persist:google-chat',
    signOut: () => ipcRenderer.invoke('google-chat:sign-out'),
    openExternal: () => ipcRenderer.invoke('google-chat:open-external'),
  },
});

