const fs = require('fs');
const path = require('path');

const GCODE_EXTENSIONS = new Set(['.txt', '.tap', '.nc', '.cnc', '.gcode']);
const SKIP_FILENAMES = new Set(['desktop.ini', 'thumbs.db', '.ds_store']);
const SKIP_SUFFIXES = ['.tmp', '.part', '.crdownload', '.onedrive'];

function normalizeSpaces(text) {
  return String(text || '').trim().replace(/\s+/g, ' ').toUpperCase();
}

function normalizeFolderMatch(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s*-\s*/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

function createSubfolderMatcher(patternInput) {
  const raw = String(patternInput || '').trim();
  if (!raw) return null; // Vazio = usa a própria pasta do projeto inteira

  // Compatibilidade com configs antigas que usavam regex (^...$)
  if (raw.startsWith('^') || raw.endsWith('$')) {
    try {
      const rx = new RegExp(raw, 'i');
      return (name) => rx.test(name);
    } catch {
      // fallback para texto simples
    }
  }

  // Aceita um ou mais nomes separados por vírgula (ex: "3 - OFICINA, CNC")
  const targets = raw
    .split(',')
    .map((s) => normalizeFolderMatch(s))
    .filter(Boolean);

  return (name) => targets.includes(normalizeFolderMatch(name));
}

function isIgnoredFolder(folderName, ignoredList) {
  const norm = normalizeSpaces(folderName);
  for (const item of ignoredList || []) {
    if (norm === normalizeSpaces(item)) return true;
  }
  if (
    norm.includes('PASTA MATRIZ') ||
    norm.includes('JOBS EM ORÇAMENTO') ||
    norm.includes('JOBS EM ORCAMENTO')
  ) {
    return true;
  }
  if (norm === 'Nº JOB - JOB' || norm === 'N° JOB - JOB' || norm === 'DOCUMENTAÇÕES' || norm === 'DOCUMENTACOES') {
    return true;
  }
  return false;
}

function patchGcodeText(content, targetSpeed = '18000') {
  const rawLines = content.split(/\r?\n/);
  const cleanLines = rawLines.filter((l) => {
    const t = l.trim().toUpperCase();
    return t !== 'M101' && t !== 'M102';
  });

  const withM101 = [];
  let m101Inserted = false;
  for (let line of cleanLines) {
    if (targetSpeed) {
      line = line.replace(/S12000/g, `S${targetSpeed}`);
    }
    withM101.push(line);
    const codePart = line.split('(')[0].toUpperCase();
    if ((codePart.includes('M03') || /\bM3\b/.test(codePart)) && !codePart.includes('M30') && !m101Inserted) {
      withM101.push('M101');
      m101Inserted = true;
    }
  }

  if (!m101Inserted && withM101.length > 0) {
    withM101.splice(Math.min(2, withM101.length), 0, 'M101');
  }

  const finalLines = [];
  let m102Inserted = false;
  for (const line of withM101) {
    const codePart = line.split('(')[0].toUpperCase();
    if (codePart.includes('M30') && !m102Inserted) {
      finalLines.push('M102');
      m102Inserted = true;
    }
    finalLines.push(line);
  }
  if (!m102Inserted) {
    finalLines.push('M102');
  }

  return finalLines.join('\r\n');
}

function tryPatchGcodeFile(filePath, targetSpeed = '18000') {
  const ext = path.extname(filePath).toLowerCase();
  if (!GCODE_EXTENSIONS.has(ext)) return false;
  try {
    const buf = fs.readFileSync(filePath);
    const text = buf.toString('latin1');
    const sample = text.slice(0, 3000).toUpperCase();
    if (!/(G00|G01|G0|G1|M03|M3|M30)/.test(sample)) {
      return false;
    }
    const patched = patchGcodeText(text, targetSpeed);
    fs.writeFileSync(filePath, Buffer.from(patched, 'latin1'));
    return true;
  } catch {
    return false;
  }
}

function walkFiles(rootDir) {
  const out = [];
  function walk(dir) {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile()) {
        const lower = entry.name.toLowerCase();
        if (SKIP_FILENAMES.has(lower) || SKIP_SUFFIXES.some((s) => lower.endsWith(s))) continue;
        try {
          const stat = fs.statSync(fullPath);
          const relPath = path.relative(rootDir, fullPath).replace(/\\/g, '/');
          out.push({
            fullPath,
            relPath,
            name: entry.name,
            size: stat.size,
            mtimeMs: stat.mtimeMs,
          });
        } catch {
          // ignore unreadable file
        }
      }
    }
  }
  walk(rootDir);
  return out;
}

class FolderAssistantService {
  constructor(configStore, onNotify, onStatusChange) {
    this.store = configStore;
    this.onNotify = onNotify;
    this.onStatusChange = onStatusChange;
    this.timer = null;
    this.isRunning = false;
    this.isScanning = false;
    this.lastScanAt = null;
    this.lastError = null;
    this.stats = { jobsDetected: 0, filesCopiedSession: 0, filesPatchedSession: 0 };
  }

  start() {
    this.stop();
    const cfg = this.store.getConfig().folderAssistant;
    if (!cfg.enabled) {
      this.isRunning = false;
      this.onStatusChange?.();
      return;
    }
    this.isRunning = true;
    const intervalMs = Math.max(10, Number(cfg.scanIntervalSeconds) || 25) * 1000;
    this.store.addLog('folderAssistant', 'info', `Assistente de Pastas iniciado (intervalo ${intervalMs / 1000}s).`);
    this.scanOnce().catch(() => {});
    this.timer = setInterval(() => {
      this.scanOnce().catch(() => {});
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
      this.store.addLog('folderAssistant', 'info', 'Assistente de Pastas pausado.');
      this.onStatusChange?.();
    }
  }

  resolveDestJobDir(destDir, jobName) {
    const direct = path.join(destDir, jobName);
    if (fs.existsSync(direct)) return direct;
    const routerSub = path.join(destDir, 'router', jobName);
    if (fs.existsSync(routerSub)) return routerSub;
    const routerUpper = path.join(destDir, 'ROUTER', jobName);
    if (fs.existsSync(routerUpper)) return routerUpper;
    return direct;
  }

  async scanOnce() {
    if (this.isScanning) return { skipped: true };
    const fullCfg = this.store.getConfig();
    const cfg = fullCfg.folderAssistant;
    if (!cfg.sourceDir || !cfg.destDir) {
      this.lastError = 'Configure a Pasta de Origem e a Pasta de Destino CNC.';
      this.onStatusChange?.();
      return { ok: false, error: this.lastError };
    }
    if (!fs.existsSync(cfg.sourceDir)) {
      this.lastError = `Pasta de origem inacessível: ${cfg.sourceDir}`;
      this.onStatusChange?.();
      return { ok: false, error: this.lastError };
    }

    this.isScanning = true;
    this.lastError = null;
    let jobsDetected = 0;
    let copiedNow = 0;
    let patchedNow = 0;
    const jobSummaries = [];

    try {
      const subfolderMatcher = createSubfolderMatcher(cfg.oficinaFolderPattern);

      const topEntries = fs.readdirSync(cfg.sourceDir, { withFileTypes: true });
      for (const entry of topEntries) {
        if (!entry.isDirectory()) continue;
        if (isIgnoredFolder(entry.name, cfg.ignoredSystemFolders)) continue;

        const jobDir = path.join(cfg.sourceDir, entry.name);
        let oficinaDir = jobDir;

        if (subfolderMatcher) {
          let subEntries;
          try {
            subEntries = fs.readdirSync(jobDir, { withFileTypes: true });
          } catch {
            continue;
          }
          const oficinaDirEntry = subEntries.find((s) => s.isDirectory() && subfolderMatcher(s.name));
          if (!oficinaDirEntry) continue;
          oficinaDir = path.join(jobDir, oficinaDirEntry.name);
        }

        jobsDetected += 1;
        const sourceFiles = walkFiles(oficinaDir);
        const destJobDir = this.resolveDestJobDir(cfg.destDir, entry.name);

        let pendingCount = 0;
        for (const sf of sourceFiles) {
          const destFile = path.join(destJobDir, sf.relPath);
          let needsCopy = false;
          if (!fs.existsSync(destFile)) {
            needsCopy = true;
          } else {
            try {
              const dStat = fs.statSync(destFile);
              if (sf.mtimeMs - dStat.mtimeMs > 2000 && sf.size !== dStat.size) {
                needsCopy = true;
              }
            } catch {
              needsCopy = true;
            }
          }

          if (needsCopy) {
            if (cfg.autoCopyNew) {
              try {
                fs.mkdirSync(path.dirname(destFile), { recursive: true });
                fs.copyFileSync(sf.fullPath, destFile);
                copiedNow += 1;
                if (cfg.patchGcodeMacros && tryPatchGcodeFile(destFile, cfg.targetSpindleSpeed || '18000')) {
                  patchedNow += 1;
                }
              } catch (copyErr) {
                this.store.addLog('folderAssistant', 'warn', `Falha ao copiar ${sf.name}: ${copyErr.message}`);
              }
            } else {
              pendingCount += 1;
            }
          }
        }

        jobSummaries.push({
          job_name: entry.name,
          total_files: sourceFiles.length,
          pending_files: pendingCount,
          dest_path: destJobDir,
        });
      }

      this.lastScanAt = new Date().toISOString();
      this.stats.jobsDetected = jobsDetected;
      this.stats.filesCopiedSession += copiedNow;
      this.stats.filesPatchedSession += patchedNow;

      if (copiedNow > 0) {
        const msg = `${copiedNow} arquivo(s) copiado(s) para a pasta CNC${patchedNow > 0 ? ` (${patchedNow} G-code ajustado)` : ''}.`;
        this.store.addLog('folderAssistant', 'success', msg);
        if (cfg.notifyPopup && this.onNotify) {
          this.onNotify('Assistente de Pastas — Novos Arquivos', msg);
        }
      }

      await this.pushSyncToCloud(fullCfg, jobSummaries);
      return { ok: true, jobsDetected, copiedNow, patchedNow };
    } catch (err) {
      this.lastError = err.message;
      this.store.addLog('folderAssistant', 'error', `Erro na varredura: ${err.message}`);
      return { ok: false, error: err.message };
    } finally {
      this.isScanning = false;
      this.onStatusChange?.();
    }
  }

  async pushSyncToCloud(fullCfg, jobSummaries) {
    const { token } = this.store.getAuthSession();
    if (!token || !fullCfg.apiBaseUrl) return;
    try {
      const payload = {
        status: 'online',
        last_scan_time: this.lastScanAt,
        total_projects: jobSummaries.length,
        jobs: jobSummaries,
        active_config: {
          source_dir: fullCfg.folderAssistant.sourceDir,
          dest_dir: fullCfg.folderAssistant.destDir,
          oficina_folder_pattern: fullCfg.folderAssistant.oficinaFolderPattern,
          target_spindle_speed: fullCfg.folderAssistant.targetSpindleSpeed,
          patch_gcode_macros: fullCfg.folderAssistant.patchGcodeMacros,
        },
      };
      await fetch(`${fullCfg.apiBaseUrl.replace(/\/$/, '')}/api/oficina-sync`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
    } catch {
      // Cloud unreachable — silently retry on next scan
    }
  }

  getStatus() {
    return {
      enabled: this.store.getConfig().folderAssistant.enabled,
      running: this.isRunning,
      scanning: this.isScanning,
      lastScanAt: this.lastScanAt,
      lastError: this.lastError,
      stats: this.stats,
    };
  }
}

module.exports = { FolderAssistantService, patchGcodeText };
