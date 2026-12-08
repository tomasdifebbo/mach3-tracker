const fs = require('fs');
const path = require('path');

const DEFAULT_CONFIG = {
  setupCompleted: false,
  apiBaseUrl: 'https://mach3tracker.up.railway.app',
  autoLaunch: true,
  minimizeToTray: true,
  folderAssistant: {
    enabled: true,
    sourceDir: '',
    destDir: '',
    oficinaFolderPattern: '3 - OFICINA',
    scanIntervalSeconds: 25,
    autoCopyNew: true,
    patchGcodeMacros: true,
    targetSpindleSpeed: '18000',
    notifyPopup: true,
    soundAlert: true,
    ignoredSystemFolders: [
      '01 - JOBS EM ORÇAMENTO',
      '01 -  JOBS EM ORÇAMENTO',
      'DOCUMENTAÇÕES',
      'DOCUMENTACOES',
      'N1. JOB - DESCRIÇÃO JOB (PASTA MATRIZ - EXEMPLO)',
      'Nº JOB - JOB',
    ],
  },
  mach3Monitor: {
    enabled: true,
    pollIntervalSeconds: 3,
    routers: [],
  },
  pipelineSync: {
    enabled: true,
    syncIntervalSeconds: 60,
  },
};

function deepMerge(base, patch) {
  const out = { ...base };
  if (!patch || typeof patch !== 'object') return out;
  for (const [key, val] of Object.entries(patch)) {
    if (
      val &&
      typeof val === 'object' &&
      !Array.isArray(val) &&
      base[key] &&
      typeof base[key] === 'object' &&
      !Array.isArray(base[key])
    ) {
      out[key] = deepMerge(base[key], val);
    } else if (val !== undefined) {
      out[key] = val;
    }
  }
  return out;
}

class ConfigStore {
  constructor(userDataDir) {
    this.userDataDir = userDataDir;
    fs.mkdirSync(this.userDataDir, { recursive: true });
    this.configPath = path.join(this.userDataDir, 'config.json');
    this.config = this.load();
    this.logs = [];
    this.authSession = { token: '', user: null };
  }

  load() {
    try {
      if (fs.existsSync(this.configPath)) {
        const parsed = JSON.parse(fs.readFileSync(this.configPath, 'utf8'));
        return deepMerge(DEFAULT_CONFIG, parsed);
      }
    } catch (err) {
      console.error('[ConfigStore] Erro ao ler config.json:', err.message);
    }
    return deepMerge(DEFAULT_CONFIG, {});
  }

  getConfig() {
    return this.config;
  }

  saveConfig(partial) {
    this.config = deepMerge(this.config, partial);
    try {
      const tmp = `${this.configPath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.config, null, 2), 'utf8');
      fs.renameSync(tmp, this.configPath);
    } catch (err) {
      console.error('[ConfigStore] Erro ao salvar config.json:', err.message);
    }
    return this.config;
  }

  setAuthSession(session) {
    this.authSession = {
      token: session?.token || '',
      user: session?.user || null,
    };
  }

  getAuthSession() {
    return this.authSession;
  }

  addLog(service, level, message) {
    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      service,
      level,
      message,
    };
    this.logs.unshift(entry);
    if (this.logs.length > 150) {
      this.logs.length = 150;
    }
    return entry;
  }

  getLogs() {
    return this.logs;
  }
}

module.exports = { ConfigStore, DEFAULT_CONFIG };
