const dgram = require('dgram');
const { exec } = require('child_process');

const TROCEN_UDP_PORT = 2027;
const TROCEN_XOR_KEY = 0x7d;
const REG_WORK_STATUS = 0x0200;
const REG_WORK_STATUS_EX = 0x0201;

function xorTrocen(buf) {
    const out = Buffer.allocUnsafe(buf.length);
    for (let i = 0; i < buf.length; i++) {
        out[i] = buf[i] ^ TROCEN_XOR_KEY;
    }
    return out;
}

function buildTrocenReadPacket(seq, regs = [REG_WORK_STATUS, REG_WORK_STATUS_EX]) {
    const frame = Buffer.allocUnsafe(4 + regs.length * 4);
    frame.writeUInt32BE(seq >>> 0, 0);
    let off = 4;
    for (const r of regs) {
        frame[off++] = 0xd7;
        frame[off++] = 0x00;
        frame[off++] = (r >> 7) & 0x7f;
        frame[off++] = r & 0x7f;
    }
    return xorTrocen(frame);
}

function parseTrocenReadResponse(msg) {
    if (!msg || msg.length < 4) return null;
    const decoded = xorTrocen(msg);
    const respSeq = decoded.readUInt32BE(0);
    const regs = {};

    let i = 4;
    const n = decoded.length;
    while (i < n) {
        if (decoded[i] === 0xd7 && i + 1 < n && decoded[i + 1] === 0x01 && i + 9 <= n) {
            const rHi = decoded[i + 2];
            const rLo = decoded[i + 3];
            if ((rHi & 0x80) === 0 && (rLo & 0x80) === 0) {
                let valid = true;
                let val = 0;
                for (let k = 0; k < 5; k++) {
                    const vb = decoded[i + 4 + k];
                    if (vb & 0x80) {
                        valid = false;
                        break;
                    }
                    val = (((val << 7) | (vb & 0x7f)) >>> 0);
                }
                if (valid) {
                    const regId = ((rHi & 0x7f) << 7) | (rLo & 0x7f);
                    regs[regId] = val;
                    i += 9;
                    continue;
                }
            }
        }
        i += 1;
    }

    return { respSeq, regs };
}

class RuidaMonitor {
    constructor(pool, autoSyncKanban) {
        this.pool = pool;
        this.autoSyncKanban = autoSyncKanban;
        this.targetIp = '192.168.0.2';
        this.targetMacPrefix = '54-27-8d'; // Controladora Trocen AWC (LaserCAD)
        this.port = TROCEN_UDP_PORT;
        this.status = 'offline'; // 'offline' | 'idle' | 'working'
        this.currentJobId = null;
        this.currentFileName = null;
        this.socket = null;
        this.pollInterval = null;
        this.arpInterval = null;
        this.laserRouterId = null;
        this.laserRouterName = 'Laser CO₂ Ruida';

        this.udpSeq = 1;
        this.lastResponseTimestamp = 0;
        this.lastWorkingTimestamp = 0;
        this.firstWorkingTimestamp = 0;
        this.workingConfirmCount = 0;
        this.WORKING_CONFIRM_POLLS = 2; // Filtra o pulso de ~1s do 1º bipe (envio de arquivo)
        this.firstIdleTimestamp = 0;
        this.idleDebounceTimer = null;
        // 0x0200 bit 0 permanece 1 durante todo o corte (inclusive pausas) e volta a 0 no 2º bipe
        this.IDLE_DEBOUNCE_MS = 4000;
        this.OFFLINE_TIMEOUT_MS = 25000;
    }

    start() {
        console.log(`[RUIDA MONITOR] Inicializando monitorador Laser Trocen AWC (${this.targetIp}:${this.port})...`);
        this.initSocket();
        this.ensureRouterRecord();
        this.scanArpForRuidaIp();

        // Atualiza ARP a cada 60s para detectar eventual troca de IP via DHCP
        this.arpInterval = setInterval(() => {
            this.scanArpForRuidaIp();
        }, 60000);

        // Consulta read-only UDP 2027 a cada 3 segundos
        this.pollInterval = setInterval(() => {
            this.checkLaserStatus();
        }, 3000);
    }

    initSocket() {
        try {
            this.socket = dgram.createSocket('udp4');

            this.socket.on('error', (err) => {
                console.error('[RUIDA UDP ERROR]', err.message);
            });

            this.socket.on('message', (msg, rinfo) => {
                this.handleUdpResponse(msg, rinfo);
            });

            this.socket.bind(() => {
                try {
                    this.socket.setBroadcast(true);
                } catch { /* ignore */ }
            });
        } catch (err) {
            console.error('[RUIDA INIT ERROR]', err.message);
        }
    }

    async ensureRouterRecord() {
        try {
            const res = await this.pool.query("SELECT id, name FROM routers WHERE name ILIKE '%laser%' LIMIT 1");
            if (res.rows.length > 0) {
                this.laserRouterId = res.rows[0].id;
                this.laserRouterName = res.rows[0].name;
            } else {
                const newRec = await this.pool.query(
                    "INSERT INTO routers (name, status, status_note) VALUES ($1, $2, $3) RETURNING id, name",
                    ['Laser CO₂ Ruida', 'active', `Conectada na rede local via Trocen AWC UDP ${this.port}`]
                );
                this.laserRouterId = newRec.rows[0].id;
                this.laserRouterName = newRec.rows[0].name;
                console.log(`[RUIDA MONITOR] Máquina '${this.laserRouterName}' registrada no DB com ID ${this.laserRouterId}`);
            }
        } catch (err) {
            console.error('[RUIDA DB INIT ERROR]', err.message);
        }
    }

    scanArpForRuidaIp() {
        exec('arp -a', (err, stdout) => {
            if (err || !stdout) return;
            const lines = stdout.split('\n');
            for (const line of lines) {
                const lower = line.toLowerCase();
                if (lower.includes(this.targetMacPrefix)) {
                    const match = lower.trim().match(/(\d+\.\d+\.\d+\.\d+)/);
                    if (match && match[1]) {
                        if (this.targetIp !== match[1]) {
                            console.log(`[RUIDA MONITOR] IP da Laser AWC atualizado via ARP: ${this.targetIp} -> ${match[1]}`);
                            this.targetIp = match[1];
                        }
                        break;
                    }
                }
            }
        });
    }

    checkLaserStatus() {
        if (!this.socket) return;

        // Trocen AWC reinicia a sequência a cada comando standalone em seq = 1 (respSeq = 2)
        const pollCmd = buildTrocenReadPacket(1, [REG_WORK_STATUS, REG_WORK_STATUS_EX]);
        this.socket.send(pollCmd, this.port, this.targetIp, (err) => {
            if (err && this.status !== 'working' && this.status !== 'offline') {
                this.updateStatus('offline');
            }
        });

        // Verifica se a controladora ficou sem responder por mais de OFFLINE_TIMEOUT_MS
        if (this.lastResponseTimestamp > 0 && (Date.now() - this.lastResponseTimestamp) > this.OFFLINE_TIMEOUT_MS) {
            if (this.status !== 'offline') {
                console.log(`[RUIDA MONITOR] Controladora Trocen AWC (${this.targetIp}:${this.port}) sem resposta há mais de ${this.OFFLINE_TIMEOUT_MS / 1000}s.`);
                this.updateStatus('offline');
            }
        }
    }

    handleUdpResponse(msg, rinfo) {
        if (rinfo.address !== this.targetIp) return;

        const parsed = parseTrocenReadResponse(msg);
        if (!parsed || parsed.respSeq !== 2 || !(REG_WORK_STATUS in parsed.regs)) return;

        this.lastResponseTimestamp = Date.now();

        if (this.status === 'offline') {
            console.log(`[RUIDA MONITOR] Laser Trocen AWC (${this.targetIp}:${this.port}) ONLINE!`);
            this.updateStatus('idle');
        }

        const reg200 = parsed.regs[REG_WORK_STATUS];
        const isWorking = (reg200 & 1) === 1; // bit 0 == 1 => Working ou Pausing; 0 => Idle (após 2º bipe)

        if (isWorking) {
            this.lastWorkingTimestamp = Date.now();
            this.firstIdleTimestamp = 0;

            if (this.idleDebounceTimer) {
                clearTimeout(this.idleDebounceTimer);
                this.idleDebounceTimer = null;
            }

            if (this.status !== 'working') {
                this.workingConfirmCount += 1;
                if (this.workingConfirmCount === 1) {
                    this.firstWorkingTimestamp = Date.now();
                }
                if (this.workingConfirmCount >= this.WORKING_CONFIRM_POLLS) {
                    this.updateStatus('working');
                }
            }
        } else {
            this.workingConfirmCount = 0;
            this.firstWorkingTimestamp = 0;
            if (this.status === 'working') {
                if (!this.firstIdleTimestamp) {
                    this.firstIdleTimestamp = Date.now();
                }
                this.scheduleStatusChange('idle');
            }
        }
    }

    scheduleStatusChange(targetStatus) {
        if (this.idleDebounceTimer) return;

        console.log(`[RUIDA MONITOR] Laser sinalizou IDLE (2º bipe). Aguardando ${this.IDLE_DEBOUNCE_MS / 1000}s de confirmação...`);
        this.idleDebounceTimer = setTimeout(() => {
            const timeSinceLastWorking = Date.now() - this.lastWorkingTimestamp;
            if (timeSinceLastWorking >= this.IDLE_DEBOUNCE_MS) {
                console.log(`[RUIDA MONITOR] Fim físico do corte confirmado após ${Math.round(timeSinceLastWorking / 1000)}s em IDLE.`);
                this.updateStatus(targetStatus);
            } else {
                console.log('[RUIDA MONITOR] Sinal de corte ativo retomado durante a confirmação.');
            }
            this.idleDebounceTimer = null;
        }, this.IDLE_DEBOUNCE_MS);
    }

    async updateStatus(newStatus, fileName = null) {
        if (this.status === newStatus && !fileName) return;
        const oldStatus = this.status;
        this.status = newStatus;
        console.log(`[RUIDA MONITOR] Status alterado: ${oldStatus} -> ${newStatus}`);

        try {
            if (this.laserRouterId) {
                const dbStatus = newStatus === 'offline' ? 'offline' : 'active';
                const note = newStatus === 'working'
                    ? `Em Corte: ${fileName || this.currentFileName || 'Corte Laser AWC'}`
                    : (newStatus === 'offline' ? `Offline (IP ${this.targetIp})` : `Online (IP ${this.targetIp}:${this.port})`);
                await this.pool.query(
                    'UPDATE routers SET status = $1, status_note = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $3',
                    [dbStatus, note, this.laserRouterId]
                );
            }

            if (newStatus === 'working' && oldStatus !== 'working') {
                // O monitor.py local captura nome real do arquivo (.cdr/.pw5), pasta, m² e tempo estimado no LaserCAD.
                // Aguarda 5s e apenas anexa ao job aberto pelo monitor.py sem criar linhas genéricas duplicadas ("Corte Laser HH:MM").
                await new Promise((resolve) => setTimeout(resolve, 5000));
                if (this.status !== 'working') return;

                const existing = await this.pool.query(
                    "SELECT id, file_name FROM jobs WHERE end_time IS NULL AND router_name ILIKE '%laser%' ORDER BY id DESC LIMIT 1"
                );
                if (existing.rows.length > 0) {
                    this.currentJobId = existing.rows[0].id;
                    this.currentFileName = existing.rows[0].file_name;
                    if (this.laserRouterId) {
                        await this.pool.query(
                            'UPDATE routers SET status = $1, status_note = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $3',
                            ['active', `Em Corte: ${this.currentFileName}`, this.laserRouterId]
                        );
                    }
                }
            } else if (oldStatus === 'working' && newStatus !== 'working') {
                // Aguarda 4s para permitir que o monitor.py encerre o job com o timestamp exato do 2º bipe;
                // atua como fallback de segurança caso o monitor.py não tenha encerrado.
                const finishDt = this.firstIdleTimestamp ? new Date(this.firstIdleTimestamp) : new Date();
                await new Promise((resolve) => setTimeout(resolve, 4000));

                const openJobs = (await this.pool.query(
                    "SELECT id, start_time, end_time, \"userId\", file_name FROM jobs WHERE end_time IS NULL AND router_name ILIKE '%laser%' ORDER BY id DESC LIMIT 1"
                )).rows;
                const job = openJobs[0];
                if (job && !job.end_time) {
                    const durationMinutes = Math.max(0.05, (finishDt - new Date(job.start_time)) / 60000);
                    await this.pool.query(
                        'UPDATE jobs SET end_time = $1, duration_minutes = $2 WHERE id = $3 AND end_time IS NULL',
                        [finishDt.toISOString(), durationMinutes, job.id]
                    );

                    if (this.autoSyncKanban) {
                        this.autoSyncKanban(job.userId, job.file_name || this.currentFileName, 'Laser', this.laserRouterName || 'Laser Ruida', 'done');
                    }
                }
                this.currentJobId = null;
                this.currentFileName = null;
                this.firstIdleTimestamp = 0;
            }
        } catch (err) {
            console.error('[RUIDA STATUS UPDATE ERROR]', err.message);
        }
    }

    stop() {
        if (this.idleDebounceTimer) clearTimeout(this.idleDebounceTimer);
        if (this.pollInterval) clearInterval(this.pollInterval);
        if (this.arpInterval) clearInterval(this.arpInterval);
        if (this.socket) this.socket.close();
    }
}

RuidaMonitor.buildTrocenReadPacket = buildTrocenReadPacket;
RuidaMonitor.parseTrocenReadResponse = parseTrocenReadResponse;
RuidaMonitor.TROCEN_UDP_PORT = TROCEN_UDP_PORT;

module.exports = RuidaMonitor;
