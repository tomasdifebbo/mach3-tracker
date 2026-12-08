const fs = require('fs');
const path = require('path');

const CAD_EXTS = new Set(['.cdr', '.dxf', '.dwg', '.ai', '.eps', '.svg']);
const ASPIRE_EXTS = new Set(['.crv3d', '.crv']);
const GCODE_EXTS = new Set(['.txt', '.tap', '.nc', '.cnc', '.gcode']);

function scanPipelineDir(rootDir, maxFiles = 2500) {
  const counts = { cad: 0, aspire: 0, gcode: 0, total: 0 };
  const recentJobs = new Set();

  function walk(dir, depth) {
    if (counts.total >= maxFiles || depth > 5) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (counts.total >= maxFiles) break;
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (depth === 0) recentJobs.add(entry.name);
        walk(fullPath, depth + 1);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (CAD_EXTS.has(ext)) counts.cad += 1;
        else if (ASPIRE_EXTS.has(ext)) counts.aspire += 1;
        else if (GCODE_EXTS.has(ext)) counts.gcode += 1;
        else continue;
        counts.total += 1;
      }
    }
  }

  walk(rootDir, 0);
  return { counts, jobsCount: recentJobs.size };
}

class PipelineSyncService {
  constructor(configStore, onStatusChange) {
    this.store = configStore;
    this.onStatusChange = onStatusChange;
    this.timer = null;
    this.isRunning = false;
    this.isSyncing = false;
    this.lastSyncAt = null;
    this.lastError = null;
    this.summary = { cad: 0, aspire: 0, gcode: 0, total: 0, jobsCount: 0 };
  }

  start() {
    this.stop();
    const cfg = this.store.getConfig().pipelineSync;
    if (!cfg.enabled) {
      this.isRunning = false;
      this.onStatusChange?.();
      return;
    }
    this.isRunning = true;
    const intervalMs = Math.max(20, Number(cfg.syncIntervalSeconds) || 60) * 1000;
    this.store.addLog('pipelineSync', 'info', `Sync de Pipeline iniciado (intervalo ${intervalMs / 1000}s).`);
    this.syncOnce().catch(() => {});
    this.timer = setInterval(() => {
      this.syncOnce().catch(() => {});
    }, intervalMs);
    this.onStatusChange?.();
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.isRunning) {
      this.isRunning = false;
      this.store.addLog('pipelineSync', 'info', 'Sync de Pipeline pausado.');
      this.onStatusChange?.();
    }
  }

  async syncOnce() {
    if (this.isSyncing) return { skipped: true };
    const cfg = this.store.getConfig();
    const destDir = cfg.folderAssistant?.destDir;
    if (!destDir) {
      this.lastError = 'Defina a Pasta de Destino CNC no Assistente de Pastas.';
      this.onStatusChange?.();
      return { ok: false, error: this.lastError };
    }
    if (!fs.existsSync(destDir)) {
      this.lastError = `Pasta CNC não acessível: ${destDir}`;
      this.onStatusChange?.();
      return { ok: false, error: this.lastError };
    }

    this.isSyncing = true;
    this.lastError = null;
    try {
      const { counts, jobsCount } = scanPipelineDir(destDir);
      this.summary = { ...counts, jobsCount };
      this.lastSyncAt = new Date().toISOString();

      // Sincroniza os caminhos configurados na conta SaaS do cliente (pipeline_local_root / pipeline_cloud_root)
      const { token } = this.store.getAuthSession();
      if (token && cfg.apiBaseUrl) {
        try {
          await fetch(`${cfg.apiBaseUrl.replace(/\/$/, '')}/api/user/settings`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              pipeline_local_root: destDir,
              pipeline_cloud_root: cfg.folderAssistant?.sourceDir || '',
            }),
          });
        } catch {
          // ignore offline cloud error
        }
      }

      return { ok: true, summary: this.summary };
    } catch (err) {
      this.lastError = err.message;
      this.store.addLog('pipelineSync', 'error', `Erro no sync de pipeline: ${err.message}`);
      return { ok: false, error: err.message };
    } finally {
      this.isSyncing = false;
      this.onStatusChange?.();
    }
  }

  getStatus() {
    return {
      enabled: this.store.getConfig().pipelineSync.enabled,
      running: this.isRunning,
      syncing: this.isSyncing,
      lastSyncAt: this.lastSyncAt,
      lastError: this.lastError,
      summary: this.summary,
    };
  }
}

module.exports = { PipelineSyncService };
