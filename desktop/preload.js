const { contextBridge, ipcRenderer } = require('electron');

const initialApiUrl = ipcRenderer.sendSync('desktop:get-api-url-sync') || 'https://mach3tracker.up.railway.app';
const appVersion = ipcRenderer.sendSync('desktop:get-version-sync') || '1.0.0';

contextBridge.exposeInMainWorld('mach3Desktop', {
  isDesktop: true,
  platform: process.platform,
  appVersion,
  apiBaseUrl: initialApiUrl,

  getConfig: () => ipcRenderer.invoke('desktop:get-config'),
  saveConfig: (partial) => ipcRenderer.invoke('desktop:save-config', partial),
  completeSetup: (partial) => ipcRenderer.invoke('desktop:complete-setup', partial),
  setAuthSession: (session) => ipcRenderer.invoke('desktop:set-auth-session', session),

  selectFolder: (title, defaultPath) => ipcRenderer.invoke('desktop:select-folder', { title, defaultPath }),
  selectFile: (title, defaultPath, filters) => ipcRenderer.invoke('desktop:select-file', { title, defaultPath, filters }),
  testPath: (targetPath) => ipcRenderer.invoke('desktop:test-path', targetPath),
  openPath: (targetPath) => ipcRenderer.invoke('desktop:open-path', targetPath),
  installMach3Macros: (mach3Dir, routerName) =>
    ipcRenderer.invoke('desktop:install-mach3-macros', { mach3Dir, routerName }),
  exportMach3Macros: (routerName) =>
    ipcRenderer.invoke('desktop:export-mach3-macros', { routerName }),

  getStatus: () => ipcRenderer.invoke('desktop:get-status'),
  toggleService: (serviceName, enabled) => ipcRenderer.invoke('desktop:toggle-service', { serviceName, enabled }),
  runNow: (serviceName) => ipcRenderer.invoke('desktop:run-now', serviceName),

  onStatusUpdate: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('desktop:status-update', listener);
    return () => ipcRenderer.removeListener('desktop:status-update', listener);
  },
});
