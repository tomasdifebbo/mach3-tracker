const fs = require('fs');
const path = require('path');

function extractProjectName(filePath) {
  if (!filePath) return 'Geral';
  const normalized = String(filePath).replace(/\//g, '\\');
  const parts = normalized.split('\\').filter(Boolean);
  const generic = new Set(['router', 'routers', 'base', 'cod', 'cnc', 'oficina', '3 - oficina', 'arquivos 2026', 'arquivos 2024', 'mach3']);
  for (let i = parts.length - 2; i >= 0; i--) {
    const seg = parts[i].trim();
    if (!seg || seg.includes(':')) continue;
    if (!generic.has(seg.toLowerCase())) {
      return seg;
    }
  }
  return 'Geral';
}

function parseMach3Timestamp(dateStr, timeStr) {
  const now = new Date();
  try {
    const dParts = String(dateStr || '').trim().split(/[/\-.]/);
    const tParts = String(timeStr || '').trim().split(':');
    if (dParts.length === 3 && tParts.length >= 2) {
      let day, month, year;
      if (dParts[0].length === 4) {
        year = Number(dParts[0]);
        month = Number(dParts[1]) - 1;
        day = Number(dParts[2]);
      } else {
        day = Number(dParts[0]);
        month = Number(dParts[1]) - 1;
        year = Number(dParts[2]);
        if (year < 100) year += 2000;
      }
      const hh = Number(tParts[0]) || 0;
      const mm = Number(tParts[1]) || 0;
      const ss = Number(tParts[2]) || 0;
      const parsed = new Date(year, month, day, hh, mm, ss);
      if (!Number.isNaN(parsed.getTime())) {
        return parsed.toISOString();
      }
    }
  } catch {
    // fallback to now
  }
  return now.toISOString();
}

function estimateGcodeMetrics(filePath) {
  try {
    if (!filePath || !fs.existsSync(filePath)) return {};
    const stat = fs.statSync(filePath);
    if (stat.size > 12 * 1024 * 1024) return {};
    const text = fs.readFileSync(filePath, 'latin1');
    const lines = text.split(/\r?\n/);
    let x = 0, y = 0, z = 0;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    let feed = 1800;
    let totalMinutes = 0;

    for (const raw of lines) {
      const line = raw.split('(')[0].toUpperCase();
      if (!line) continue;
      const mf = line.match(/F([\d.]+)/);
      if (mf) {
        const fVal = Number(mf[1]);
        if (fVal > 10) feed = fVal;
      }
      const mx = line.match(/X([-+]?[\d.]+)/);
      const my = line.match(/Y([-+]?[\d.]+)/);
      const mz = line.match(/Z([-+]?[\d.]+)/);
      const nx = mx ? Number(mx[1]) : x;
      const ny = my ? Number(my[1]) : y;
      const nz = mz ? Number(mz[1]) : z;
      const dist = Math.hypot(nx - x, ny - y, nz - z);
      if (dist > 0) {
        const isRapid = line.includes('G00') || /\bG0\b/.test(line);
        totalMinutes += dist / (isRapid ? 6000 : Math.max(200, feed));
      }
      if (mx) {
        minX = Math.min(minX, nx);
        maxX = Math.max(maxX, nx);
      }
      if (my) {
        minY = Math.min(minY, ny);
        maxY = Math.max(maxY, ny);
      }
      x = nx;
      y = ny;
      z = nz;
    }

    const res = {};
    if (totalMinutes > 0.1) res.estimated_minutes = Number((totalMinutes * 1.15).toFixed(2));
    if (Number.isFinite(minX) && Number.isFinite(maxX) && Number.isFinite(minY) && Number.isFinite(maxY)) {
      const spanX = Math.max(0, maxX - minX);
      const spanY = Math.max(0, maxY - minY);
      res.max_x = Number(spanX.toFixed(1));
      res.max_y = Number(spanY.toFixed(1));
      res.bounding_area_m2 = Number(((spanX * spanY) / 1e6).toFixed(4));
    }
    return res;
  } catch {
    return {};
  }
}

class Mach3MonitorService {
  constructor(configStore, onNotify, onStatusChange) {
    this.store = configStore;
    this.onNotify = onNotify;
    this.onStatusChange = onStatusChange;
    this.statePath = path.join(configStore.userDataDir, 'monitor_state.json');
    this.queuePath = path.join(configStore.userDataDir, 'sync_queue.json');
    this.state = this.loadJson(this.statePath, {});
    this.queue = this.loadJson(this.queuePath, []);
    this.routerHealth = {};
    this.lastStartedByRouter = {};
    this.timer = null;
    this.isRunning = false;
    this.isPolling = false;
    this.lastPollAt = null;
    this.eventsSentSession = 0;
  }

  loadJson(filePath, fallback) {
    try {
      if (fs.existsSync(filePath)) {
        return JSON.parse(fs.readFileSync(filePath, 'utf8'));
      }
    } catch {
      // ignore
    }
    return fallback;
  }

  saveJson(filePath, data) {
    try {
      fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
    } catch {
      // ignore
    }
  }

  start() {
    this.stop();
    const cfg = this.store.getConfig().mach3Monitor;
    if (!cfg.enabled) {
      this.isRunning = false;
      this.onStatusChange?.();
      return;
    }
    this.isRunning = true;
    const intervalMs = Math.max(2, Number(cfg.pollIntervalSeconds) || 3) * 1000;
    this.store.addLog('mach3Monitor', 'info', `Monitor Mach3 iniciado (${(cfg.routers || []).length} máquina(s), intervalo ${intervalMs / 1000}s).`);
    this.pollOnce().catch(() => {});
    this.timer = setInterval(() => {
      this.pollOnce().catch(() => {});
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
      this.store.addLog('mach3Monitor', 'info', 'Monitor Mach3 pausado.');
      this.onStatusChange?.();
    }
  }

  async sendOrQueue(method, endpointPath, payload) {
    const { apiBaseUrl } = this.store.getConfig();
    const { token } = this.store.getAuthSession();
    const url = `${apiBaseUrl.replace(/\/$/, '')}${endpointPath}`;

    if (token && this.queue.length === 0) {
      try {
        const resp = await fetch(url, {
          method,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(payload),
        });
        if (resp.ok || resp.status === 404) {
          this.eventsSentSession += 1;
          return true;
        }
      } catch {
        // fallback to offline queue
      }
    }

    this.queue.push({ method, endpointPath, payload, queuedAt: new Date().toISOString() });
    if (this.queue.length > 200) this.queue.shift();
    this.saveJson(this.queuePath, this.queue);
    return false;
  }

  async flushQueue() {
    if (this.queue.length === 0) return;
    const { apiBaseUrl } = this.store.getConfig();
    const { token } = this.store.getAuthSession();
    if (!token || !apiBaseUrl) return;

    while (this.queue.length > 0) {
      const item = this.queue[0];
      const url = `${apiBaseUrl.replace(/\/$/, '')}${item.endpointPath}`;
      try {
        const resp = await fetch(url, {
          method: item.method,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(item.payload),
        });
        if (resp.ok || resp.status === 404) {
          this.queue.shift();
          this.eventsSentSession += 1;
          this.saveJson(this.queuePath, this.queue);
        } else {
          break;
        }
      } catch {
        break;
      }
    }
  }

  async processLogLine(routerName, rawLine) {
    const line = String(rawLine || '').trim();
    if (!line) return;
    const sep = line.includes(';') ? ';' : ',';
    const cols = line.split(sep).map((c) => c.trim().replace(/^"|"$/g, ''));
    if (cols.length < 3) return;

    const lastColUpper = cols[cols.length - 1].toUpperCase();
    const firstColUpper = cols[0].toUpperCase();
    const thirdColUpper = cols[2].toUpperCase();

    const isInicio =
      lastColUpper.includes('INICIO') ||
      lastColUpper.includes('START') ||
      thirdColUpper === 'INICIO' ||
      firstColUpper.includes('INICIO');
    const isFim =
      !isInicio &&
      (lastColUpper.includes('FIM') ||
        lastColUpper.includes('FINISH') ||
        lastColUpper.includes('END') ||
        thirdColUpper === 'FIM' ||
        firstColUpper.includes('FIM'));

    if (!isInicio && !isFim) return;

    // Formatos reais do Mach3:
    // 4 cols: DATA, HORA, CAMINHO_ARQUIVO, INICIO|FIM
    // 5 cols: DATA, HORA, CAMINHO_ARQUIVO, HOST(ex: ACT10), INICIO|FIM
    // Legado: DATA;HORA;INICIO|FIM;CAMINHO_ARQUIVO
    let dateStr = cols[0];
    let timeStr = cols[1];
    let filePath = '';

    if (firstColUpper.includes('INICIO') || firstColUpper.includes('FIM')) {
      dateStr = cols[1];
      timeStr = cols[2];
      filePath = cols[3] || '';
    } else if (thirdColUpper === 'INICIO' || thirdColUpper === 'FIM') {
      filePath = cols[3] || '';
    } else {
      filePath = cols[2] || '';
    }

    const isoTime = parseMach3Timestamp(dateStr, timeStr);

    if (isInicio) {
      const normalizedKey = `${routerName}::${filePath.toLowerCase()}`;
      if (this.lastStartedByRouter[routerName] === normalizedKey) {
        // Evita duplicar jobs quando o Mach3 grava múltiplos INICIO seguidos para o mesmo arquivo
        return;
      }
      this.lastStartedByRouter[routerName] = normalizedKey;

      const fileName = filePath && filePath.toLowerCase() !== 'desconhecido' ? path.basename(filePath) : 'Corte Mach3';
      const projectName = extractProjectName(filePath);
      const metrics = estimateGcodeMetrics(filePath);
      const payload = {
        file_name: fileName,
        folder: `${routerName} | ${projectName}`,
        file_path: filePath,
        start_time: isoTime,
        router_name: routerName,
        ...metrics,
      };
      await this.sendOrQueue('POST', '/api/jobs', payload);
      this.store.addLog('mach3Monitor', 'success', `[${routerName}] Corte iniciado: ${fileName}`);
    } else if (isFim) {
      this.lastStartedByRouter[routerName] = null;
      const payload = {
        end_time: isoTime,
        router_name: routerName,
      };
      await this.sendOrQueue('PATCH', '/api/jobs/latest', payload);
      this.store.addLog('mach3Monitor', 'success', `[${routerName}] Corte finalizado.`);
      if (this.store.getConfig().folderAssistant?.notifyPopup && this.onNotify) {
        this.onNotify(`Corte Concluído — ${routerName}`, 'A máquina finalizou o ciclo atual.');
      }
    }
  }

  readTailLines(filePath, fileSize, maxBytes = 8192) {
    const start = Math.max(0, fileSize - maxBytes);
    const len = fileSize - start;
    if (len <= 0) return [];
    const fd = fs.openSync(filePath, 'r');
    try {
      const buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, start);
      const lines = buf.toString('latin1').split(/\r?\n/).filter((l) => l.trim().length > 0);
      if (start > 0 && lines.length > 1) lines.shift(); // descarta primeira linha possivelmente cortada
      return lines;
    } finally {
      fs.closeSync(fd);
    }
  }

  async pollOnce() {
    if (this.isPolling) return { skipped: true };
    this.isPolling = true;
    try {
      await this.flushQueue();
      const routers = this.store.getConfig().mach3Monitor.routers || [];

      for (const r of routers) {
        if (!r.name || !r.logFile) continue;
        const key = `${r.name}::${r.logFile}`;
        try {
          if (!fs.existsSync(r.logFile)) {
            this.routerHealth[r.name] = { online: false, error: 'Arquivo não encontrado', logFile: r.logFile };
            continue;
          }
          const stat = fs.statSync(r.logFile);
          this.routerHealth[r.name] = {
            online: true,
            error: null,
            logFile: r.logFile,
            size: stat.size,
            lastCheckedAt: new Date().toISOString(),
          };

          const prevOffset = this.state[key];
          if (prevOffset === undefined) {
            // Na primeira leitura, verifica se há um corte EM ANDAMENTO na última linha (INICIO recente sem FIM)
            const tailLines = this.readTailLines(r.logFile, stat.size);
            const lastLine = tailLines[tailLines.length - 1];
            if (lastLine) {
              const upperLast = lastLine.toUpperCase();
              const isOpenStart = (upperLast.includes('INICIO') || upperLast.includes('START')) && !upperLast.includes(',FIM') && !upperLast.includes(';FIM');
              if (isOpenStart) {
                const sep = lastLine.includes(';') ? ';' : ',';
                const cols = lastLine.split(sep).map((c) => c.trim().replace(/^"|"$/g, ''));
                const parsedIso = parseMach3Timestamp(cols[0], cols[1]);
                const ageMs = Date.now() - new Date(parsedIso).getTime();
                if (ageMs >= -3600000 && ageMs <= 12 * 3600000) {
                  await this.processLogLine(r.name, lastLine);
                }
              }
            }
            this.state[key] = stat.size;
            this.saveJson(this.statePath, this.state);
            continue;
          }

          let readFrom = prevOffset;
          if (stat.size < prevOffset) {
            // Log foi rotacionado/limpo
            readFrom = 0;
          }
          if (stat.size > readFrom) {
            const fd = fs.openSync(r.logFile, 'r');
            try {
              const len = stat.size - readFrom;
              const buf = Buffer.alloc(len);
              fs.readSync(fd, buf, 0, len, readFrom);
              const chunk = buf.toString('latin1');
              const newLines = chunk.split(/\r?\n/).filter((l) => l.trim().length > 0);
              for (const l of newLines) {
                await this.processLogLine(r.name, l);
              }
            } finally {
              fs.closeSync(fd);
            }
            this.state[key] = stat.size;
            this.saveJson(this.statePath, this.state);
          }
        } catch (err) {
          this.routerHealth[r.name] = { online: false, error: err.message, logFile: r.logFile };
        }
      }

      this.lastPollAt = new Date().toISOString();
      return { ok: true };
    } finally {
      this.isPolling = false;
      this.onStatusChange?.();
    }
  }

  getStatus() {
    return {
      enabled: this.store.getConfig().mach3Monitor.enabled,
      running: this.isRunning,
      lastPollAt: this.lastPollAt,
      queuedEvents: this.queue.length,
      eventsSentSession: this.eventsSentSession,
      routersCount: (this.store.getConfig().mach3Monitor.routers || []).length,
      routerHealth: this.routerHealth,
    };
  }
}

module.exports = { Mach3MonitorService };
