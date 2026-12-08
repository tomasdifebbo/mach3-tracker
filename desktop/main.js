const { app, BrowserWindow, ipcMain, dialog, shell, Tray, Menu, Notification, nativeImage, session } = require('electron');
const fs = require('fs');
const path = require('path');

const { ConfigStore } = require('./services/configStore');
const { FolderAssistantService } = require('./services/folderAssistantService');
const { Mach3MonitorService } = require('./services/mach3MonitorService');
const { PipelineSyncService } = require('./services/pipelineSyncService');
const { installMach3Macros, exportMach3MacrosPackage } = require('./services/mach3MacroInstaller');

// Garante instância única do App Windows
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

let mainWindow = null;
let tray = null;
let store = null;
let folderAssistant = null;
let mach3Monitor = null;
let pipelineSync = null;
app.isQuitting = false;

function getIconPath() {
  const candidates = [
    path.join(__dirname, 'assets', 'icon.ico'),
    path.join(__dirname, '..', 'assistente_pastas', 'data', 'oficina_icon.ico'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return undefined;
}

function sendDesktopNotification(title, body) {
  // Notificações nativas do Electron desativadas para evitar o popup "electron.app.MACH3 Tracker"
  // e deixar os avisos visuais apenas com o robô Mark.
  if (store && title) {
    store.addLog('mark', 'info', `${title}${body ? ` — ${body}` : ''}`);
  }
}

function buildStatusPayload() {
  return {
    config: store ? store.getConfig() : null,
    authenticated: Boolean(store?.getAuthSession()?.token),
    userEmail: store?.getAuthSession()?.user?.email || null,
    services: {
      folderAssistant: folderAssistant ? folderAssistant.getStatus() : null,
      mach3Monitor: mach3Monitor ? mach3Monitor.getStatus() : null,
      pipelineSync: pipelineSync ? pipelineSync.getStatus() : null,
    },
    logs: store ? store.getLogs() : [],
  };
}

function broadcastStatus() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('desktop:status-update', buildStatusPayload());
  }
}

function applyAutoLaunch(enabled) {
  try {
    if (app.isPackaged) {
      app.setLoginItemSettings({
        openAtLogin: Boolean(enabled),
        path: process.execPath,
      });
    }
  } catch (err) {
    console.warn('[AutoLaunch] Aviso:', err.message);
  }
}

function restartAutomationServices() {
  const cfg = store.getConfig();
  applyAutoLaunch(cfg.autoLaunch);

  if (cfg.folderAssistant?.enabled) folderAssistant.start();
  else folderAssistant.stop();

  if (cfg.mach3Monitor?.enabled) mach3Monitor.start();
  else mach3Monitor.stop();

  if (cfg.pipelineSync?.enabled) pipelineSync.start();
  else pipelineSync.stop();

  broadcastStatus();
}

function createTray() {
  const iconPath = getIconPath();
  const icon = iconPath ? nativeImage.createFromPath(iconPath) : nativeImage.createEmpty();
  tray = new Tray(icon);
  tray.setToolTip('MACH3 Tracker — Automação CNC');

  const menu = Menu.buildFromTemplate([
    {
      label: 'Abrir MACH3 Tracker',
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      },
    },
    {
      label: 'Sincronizar Pastas e Máquinas Agora',
      click: () => {
        folderAssistant?.scanOnce().catch(() => {});
        mach3Monitor?.pollOnce().catch(() => {});
        pipelineSync?.syncOnce().catch(() => {});
      },
    },
    { type: 'separator' },
    {
      label: 'Sair Completamente',
      click: () => {
        app.isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(menu);
  tray.on('double-click', () => {
    if (mainWindow) {
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    title: 'MACH3 Tracker — Central CNC SaaS',
    icon: getIconPath(),
    backgroundColor: '#0a0e1a',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  // Links externos abrem no navegador padrão
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  const devUrl = process.env.MACH3_DEV_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    const localIndex = path.join(__dirname, 'web', 'index.html');
    const fallbackIndex = path.join(__dirname, '..', 'server', 'public', 'index.html');
    if (fs.existsSync(localIndex)) {
      mainWindow.loadFile(localIndex);
    } else if (fs.existsSync(fallbackIndex)) {
      mainWindow.loadFile(fallbackIndex);
    } else {
      mainWindow.loadURL(store.getConfig().apiBaseUrl || 'https://mach3tracker.up.railway.app');
    }
  }

  mainWindow.on('close', (event) => {
    const cfg = store.getConfig();
    if (!app.isQuitting && cfg.minimizeToTray) {
      event.preventDefault();
      mainWindow.hide();
      sendDesktopNotification(
        'MACH3 Tracker continua em segundo plano',
        'O Assistente de Pastas e o Monitor Mach3 seguem ativos na bandeja do Windows.'
      );
    }
  });
}

function registerIpcHandlers() {
  ipcMain.on('desktop:get-api-url-sync', (event) => {
    event.returnValue = store?.getConfig()?.apiBaseUrl || 'https://mach3tracker.up.railway.app';
  });

  ipcMain.on('desktop:get-version-sync', (event) => {
    event.returnValue = app.getVersion();
  });

  ipcMain.handle('desktop:get-config', () => store.getConfig());

  ipcMain.handle('desktop:save-config', (_event, partial) => {
    const updated = store.saveConfig(partial);
    store.addLog('system', 'info', 'Configurações de automação local atualizadas.');
    restartAutomationServices();
    return updated;
  });

  ipcMain.handle('desktop:complete-setup', (_event, partial) => {
    const updated = store.saveConfig({ ...partial, setupCompleted: true });
    store.addLog('system', 'success', 'Configuração inicial do SaaS concluída com sucesso!');
    restartAutomationServices();
    return updated;
  });

  ipcMain.handle('desktop:set-auth-session', (_event, session) => {
    const prevToken = store.getAuthSession().token;
    store.setAuthSession(session);
    if (session?.token && session.token !== prevToken) {
      store.addLog('system', 'info', `Sessão conectada: ${session?.user?.email || 'cliente SaaS'}`);
      mach3Monitor?.flushQueue().catch(() => {});
    }
    broadcastStatus();
    return { ok: true };
  });

  ipcMain.handle('desktop:select-folder', async (_event, { title, defaultPath } = {}) => {
    const res = await dialog.showOpenDialog(mainWindow, {
      title: title || 'Selecionar Pasta',
      defaultPath: defaultPath && fs.existsSync(defaultPath) ? defaultPath : undefined,
      properties: ['openDirectory'],
    });
    if (res.canceled || !res.filePaths.length) return null;
    return res.filePaths[0];
  });

  ipcMain.handle('desktop:select-file', async (_event, { title, defaultPath, filters } = {}) => {
    const res = await dialog.showOpenDialog(mainWindow, {
      title: title || 'Selecionar Arquivo',
      defaultPath: defaultPath && fs.existsSync(defaultPath) ? defaultPath : undefined,
      filters: filters || [
        { name: 'Logs Mach3 (CSV)', extensions: ['csv', 'txt', 'log'] },
        { name: 'Todos os arquivos', extensions: ['*'] },
      ],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths.length) return null;
    return res.filePaths[0];
  });

  ipcMain.handle('desktop:test-path', (_event, targetPath) => {
    if (!targetPath || !String(targetPath).trim()) {
      return { exists: false, readable: false, error: 'Caminho vazio' };
    }
    try {
      const stat = fs.statSync(targetPath);
      fs.accessSync(targetPath, fs.constants.R_OK);
      return {
        exists: true,
        readable: true,
        isDirectory: stat.isDirectory(),
        isFile: stat.isFile(),
        size: stat.size,
        error: null,
      };
    } catch (err) {
      return {
        exists: false,
        readable: false,
        isDirectory: false,
        isFile: false,
        error: err.code === 'ENOENT' ? 'Caminho não encontrado' : err.message,
      };
    }
  });

  ipcMain.handle('desktop:open-path', async (_event, targetPath) => {
    if (!targetPath) return { ok: false, error: 'Caminho vazio' };
    const errMsg = await shell.openPath(targetPath);
    return { ok: !errMsg, error: errMsg || null };
  });

  ipcMain.handle('desktop:install-mach3-macros', async (_event, { mach3Dir, routerName } = {}) => {
    let targetDir = mach3Dir;
    if (!targetDir) {
      const res = await dialog.showOpenDialog(mainWindow, {
        title: 'Selecione a pasta Mach3 da Router (ex: C:\\Mach3 ou \\\\PC-ROUTER\\Mach3)',
        properties: ['openDirectory'],
      });
      if (res.canceled || !res.filePaths.length) {
        return { ok: false, canceled: true };
      }
      targetDir = res.filePaths[0];
    }
    const result = installMach3Macros(targetDir, routerName);
    if (result.ok) {
      store.addLog('mach3Monitor', 'success', `Macros M101/M102 instaladas para "${routerName || 'Router'}" nos perfis: ${result.profiles.join(', ')}.`);
    } else {
      store.addLog('mach3Monitor', 'error', `Erro ao instalar macros M101/M102: ${result.error}`);
    }
    broadcastStatus();
    return result;
  });

  ipcMain.handle('desktop:export-mach3-macros', async (_event, { routerName } = {}) => {
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Escolha o Pen Drive ou Pasta para salvar o Kit de Macros da Router',
      properties: ['openDirectory'],
    });
    if (res.canceled || !res.filePaths.length) {
      return { ok: false, canceled: true };
    }
    const result = exportMach3MacrosPackage(res.filePaths[0], routerName);
    if (result.ok) {
      store.addLog('mach3Monitor', 'success', `Kit Pen Drive (M101/M102 + .bat) exportado em: ${result.outDir}`);
      shell.openPath(result.outDir).catch(() => {});
    } else {
      store.addLog('mach3Monitor', 'error', `Erro ao exportar kit de macros: ${result.error}`);
    }
    broadcastStatus();
    return result;
  });

  ipcMain.handle('desktop:get-status', () => buildStatusPayload());

  ipcMain.handle('desktop:toggle-service', (_event, { serviceName, enabled }) => {
    if (serviceName === 'folderAssistant') {
      store.saveConfig({ folderAssistant: { enabled: Boolean(enabled) } });
      if (enabled) folderAssistant.start();
      else folderAssistant.stop();
    } else if (serviceName === 'mach3Monitor') {
      store.saveConfig({ mach3Monitor: { enabled: Boolean(enabled) } });
      if (enabled) mach3Monitor.start();
      else mach3Monitor.stop();
    } else if (serviceName === 'pipelineSync') {
      store.saveConfig({ pipelineSync: { enabled: Boolean(enabled) } });
      if (enabled) pipelineSync.start();
      else pipelineSync.stop();
    }
    broadcastStatus();
    return buildStatusPayload();
  });

  ipcMain.handle('desktop:run-now', async (_event, serviceName) => {
    if (serviceName === 'folderAssistant') return folderAssistant.scanOnce();
    if (serviceName === 'mach3Monitor') return mach3Monitor.pollOnce();
    if (serviceName === 'pipelineSync') return pipelineSync.syncOnce();
    if (serviceName === 'all') {
      const [a, b, c] = await Promise.all([
        folderAssistant.scanOnce(),
        mach3Monitor.pollOnce(),
        pipelineSync.syncOnce(),
      ]);
      return { folderAssistant: a, mach3Monitor: b, pipelineSync: c };
    }
    return { ok: false, error: 'Serviço desconhecido' };
  });
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
});

app.whenReady().then(() => {
  store = new ConfigStore(app.getPath('userData'));
  folderAssistant = new FolderAssistantService(store, sendDesktopNotification, broadcastStatus);
  mach3Monitor = new Mach3MonitorService(store, sendDesktopNotification, broadcastStatus);
  pipelineSync = new PipelineSyncService(store, broadcastStatus);

  // Permite que requisições feitas pela janela local (file://) para o servidor SaaS não sejam bloqueadas por CORS
  session.defaultSession.webRequest.onBeforeSendHeaders((details, callback) => {
    const apiBase = (store?.getConfig()?.apiBaseUrl || 'https://mach3tracker.up.railway.app').replace(/\/$/, '');
    if (details.url.startsWith(apiBase)) {
      details.requestHeaders['Origin'] = apiBase;
    }
    callback({ requestHeaders: details.requestHeaders });
  });

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const apiBase = (store?.getConfig()?.apiBaseUrl || 'https://mach3tracker.up.railway.app').replace(/\/$/, '');
    if (details.url.startsWith(apiBase)) {
      const headers = { ...(details.responseHeaders || {}) };
      delete headers['access-control-allow-origin'];
      delete headers['Access-Control-Allow-Origin'];
      headers['Access-Control-Allow-Origin'] = ['*'];
      headers['Access-Control-Allow-Headers'] = ['Content-Type, Authorization, Pragma, Cache-Control'];
      headers['Access-Control-Allow-Methods'] = ['GET, POST, PUT, PATCH, DELETE, OPTIONS'];
      callback({ responseHeaders: headers });
      return;
    }
    callback({ responseHeaders: details.responseHeaders });
  });

  registerIpcHandlers();
  createTray();
  createWindow();

  if (store.getConfig().setupCompleted) {
    restartAutomationServices();
  }
});

app.on('before-quit', () => {
  app.isQuitting = true;
  folderAssistant?.stop();
  mach3Monitor?.stop();
  pipelineSync?.stop();
});

app.on('window-all-closed', () => {
  // No Windows com Tray ativo, mantém rodando em segundo plano até clicar "Sair Completamente"
  if (app.isQuitting) {
    app.quit();
  }
});
