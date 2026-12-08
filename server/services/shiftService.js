const pool = require('../db/pool');

const MORNING_SHIFT_START_HOUR = 8;
const MORNING_SHIFT_END_HOUR = 19;
const AUTO_CHECKIN_NOTE = 'Presença automática do Turno Manhã (08:00)';
const AUTO_CHECKOUT_NOTE = 'Saída automática do Turno Manhã (19:00)';
const OFF_DUTY_STATUSES = new Set(['fim_expediente', 'ausente', 'falta']);

function getSaoPauloParts(date = new Date()) {
    const d = (date instanceof Date) ? date : new Date(date);
    try {
        const parts = new Intl.DateTimeFormat('en-US', {
            timeZone: 'America/Sao_Paulo',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false
        }).formatToParts(d);
        const get = (type) => parts.find(p => p.type === type)?.value || '00';
        const rawHour = parseInt(get('hour'), 10);
        const hour = rawHour === 24 ? 0 : rawHour;
        const year = get('year');
        const month = get('month');
        const day = get('day');
        return {
            year,
            month,
            day,
            hour,
            minute: parseInt(get('minute'), 10),
            second: parseInt(get('second'), 10),
            dateKey: `${year}-${month}-${day}`
        };
    } catch {
        const year = String(d.getFullYear());
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return {
            year,
            month,
            day,
            hour: d.getHours(),
            minute: d.getMinutes(),
            second: d.getSeconds(),
            dateKey: `${year}-${month}-${day}`
        };
    }
}

function makeSaoPauloIso(dateKey, hour, minute = 0) {
    const hh = String(hour).padStart(2, '0');
    const mm = String(minute).padStart(2, '0');
    return new Date(`${dateKey}T${hh}:${mm}:00-03:00`).toISOString();
}

function isMorningShiftOperator(shift) {
    const normalized = String(shift || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .toLowerCase();
    return normalized === 'manha';
}

// ===== REGRAS DE TURNO E ALOCAÇÃO AUTOMÁTICA DE OPERADORES =====
// Regra 1: Turno Manhã entra automaticamente presente às 08:00 e sai às 19:00 (BRT),
//          respeitando falta marcada pelo encarregado ou saída antecipada (sem última hora extra).
// Regra 2: Todas as operações após as 22:00 (Período Noturno: 22:00 às 05:59:59)
//          são vinculadas ao operador do período noturno do tenant e ele é automaticamente alocado nas máquinas.
function isNightShift(date = new Date()) {
    const { hour } = getSaoPauloParts(date);
    return hour >= 22 || hour < 6;
}

async function closeOpenOperatorLogs(userId, operatorId, defaultCloseIso) {
    const openLogs = (await pool.query(
        `SELECT id, start_time, status, job_id FROM operator_time_logs
         WHERE "userId" = $1 AND operator_id = $2 AND end_time IS NULL`,
        [userId, operatorId]
    )).rows;

    const defaultCloseMs = new Date(defaultCloseIso).getTime();
    for (const log of openLogs) {
        if (log.job_id) continue; // Logs de corte de máquina fecham pelo ciclo do job
        const startDt = new Date(log.start_time);
        const startMs = startDt.getTime();
        if (Number.isNaN(startMs)) continue;

        let closeMs = defaultCloseMs;
        // Se um log ativo de dia anterior ficou aberto, encerra no máximo às 19:00 BRT daquele dia
        if (!OFF_DUTY_STATUSES.has(log.status)) {
            const logSp = getSaoPauloParts(startDt);
            const defaultSp = getSaoPauloParts(new Date(defaultCloseMs));
            if (logSp.dateKey < defaultSp.dateKey) {
                const logDayEndMs = new Date(makeSaoPauloIso(logSp.dateKey, MORNING_SHIFT_END_HOUR)).getTime();
                if (logDayEndMs > startMs) {
                    closeMs = logDayEndMs;
                }
            }
        }
        if (closeMs <= startMs) {
            closeMs = startMs + 6000;
        }
        const durMin = parseFloat(Math.max(0.1, (closeMs - startMs) / 60000).toFixed(2));
        await pool.query(
            'UPDATE operator_time_logs SET end_time = $1, duration_minutes = $2 WHERE id = $3',
            [new Date(closeMs).toISOString(), durMin, log.id]
        );
    }
}

async function applyMorningShiftAttendanceRule(userId, now = new Date()) {
    const sp = getSaoPauloParts(now);
    const opsRes = await pool.query(
        'SELECT id, name, shift, status, location FROM operators WHERE "userId" = $1 ORDER BY id ASC',
        [userId]
    );
    const morningOps = (opsRes.rows || []).filter(op => isMorningShiftOperator(op.shift));
    if (morningOps.length === 0) return;

    const todayStartIso = makeSaoPauloIso(sp.dateKey, MORNING_SHIFT_START_HOUR);
    const todayEndIso = makeSaoPauloIso(sp.dateKey, MORNING_SHIFT_END_HOUR);

    if (sp.hour >= MORNING_SHIFT_START_HOUR && sp.hour < MORNING_SHIFT_END_HOUR) {
        // Janela 08:00–18:59 BRT: todos do Turno Manhã entram presentes às 08:00 (exceto se já houve registro hoje, ex: falta ou saída)
        for (const op of morningOps) {
            const todayLogsRes = await pool.query(
                `SELECT id, status, start_time FROM operator_time_logs
                 WHERE "userId" = $1 AND operator_id = $2 AND start_time >= $3
                 ORDER BY start_time DESC LIMIT 1`,
                [userId, op.id, todayStartIso]
            );
            if ((todayLogsRes.rows || []).length > 0) continue;

            await closeOpenOperatorLogs(userId, op.id, todayStartIso);
            await pool.query(
                'UPDATE operators SET status = $1, location = $2 WHERE id = $3 AND "userId" = $4',
                ['disponivel', 'Na Fábrica', op.id, userId]
            );
            await pool.query(
                `INSERT INTO operator_time_logs (
                    "userId", operator_id, operator_name, status, location, start_time, notes
                ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
                [userId, op.id, op.name, 'disponivel', 'Na Fábrica', todayStartIso, AUTO_CHECKIN_NOTE]
            );
        }
        return;
    }

    if (sp.hour >= MORNING_SHIFT_END_HOUR) {
        // A partir das 19:00 BRT: encerra automaticamente quem ainda está ativo (sem sobrescrever saída antecipada ou falta)
        for (const op of morningOps) {
            const currentStatus = op.status || 'disponivel';
            if (OFF_DUTY_STATUSES.has(currentStatus)) continue;

            const postEndLogsRes = await pool.query(
                `SELECT id, status, start_time FROM operator_time_logs
                 WHERE "userId" = $1 AND operator_id = $2 AND start_time >= $3
                 ORDER BY start_time DESC LIMIT 1`,
                [userId, op.id, todayEndIso]
            );
            if ((postEndLogsRes.rows || []).length > 0) continue;

            await closeOpenOperatorLogs(userId, op.id, todayEndIso);
            await pool.query(
                'UPDATE operators SET status = $1, location = $2 WHERE id = $3 AND "userId" = $4',
                ['fim_expediente', 'Fim de Expediente (19:00)', op.id, userId]
            );
            await pool.query(
                `INSERT INTO operator_time_logs (
                    "userId", operator_id, operator_name, status, location, start_time, notes
                ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
                [userId, op.id, op.name, 'fim_expediente', 'Fim de Expediente (19:00)', todayEndIso, AUTO_CHECKOUT_NOTE]
            );
        }
        return;
    }

    // Antes das 08:00 BRT: garante que operadores do turno manhã sem saída de ontem não fiquem abertos até a manhã seguinte
    for (const op of morningOps) {
        const currentStatus = op.status || 'disponivel';
        if (OFF_DUTY_STATUSES.has(currentStatus)) continue;
        await closeOpenOperatorLogs(userId, op.id, now.toISOString());
        await pool.query(
            'UPDATE operators SET status = $1, location = $2 WHERE id = $3 AND "userId" = $4',
            ['fim_expediente', 'Fim de Expediente (19:00)', op.id, userId]
        );
    }
}

async function resolveShiftOperator({ userId = 1, shiftValues, userColumn, envKey, defaultLabel }) {
    const envDefault = (process.env[envKey] || '').trim();
    try {
        const opRes = await pool.query(
            `SELECT id, name FROM operators
             WHERE LOWER(COALESCE(shift, '')) = ANY($1::text[]) AND "userId" = $2
             ORDER BY id ASC LIMIT 1`,
            [shiftValues, userId]
        );
        if (opRes.rows.length > 0 && opRes.rows[0].name) return opRes.rows[0];

        const userRes = await pool.query(
            `SELECT ${userColumn} AS op_name FROM users WHERE id = $1 LIMIT 1`,
            [userId]
        );
        const configured = (userRes.rows[0]?.op_name || '').trim();
        if (configured) return { id: null, name: configured };

        return { id: null, name: envDefault || defaultLabel };
    } catch {
        return { id: null, name: envDefault || defaultLabel };
    }
}

async function getNightOperator(userId = 1) {
    return resolveShiftOperator({
        userId,
        shiftValues: ['noite', 'night', 'noturno'],
        userColumn: 'default_night_operator',
        envKey: 'DEFAULT_NIGHT_OPERATOR',
        defaultLabel: 'Operador Noite'
    });
}

async function getDayOperator(userId = 1) {
    return resolveShiftOperator({
        userId,
        shiftValues: ['manha', 'manhã', 'dia', 'day', 'diurno', 'tarde'],
        userColumn: 'default_day_operator',
        envKey: 'DEFAULT_DAY_OPERATOR',
        defaultLabel: 'Operador'
    });
}

const lastShiftRuleRun = new Map();

async function applyShiftAllocationRule(targetUserId = null, { throttleMs = 0 } = {}) {
    const key = String(targetUserId ?? 'all');
    if (throttleMs > 0) {
        const lastRun = lastShiftRuleRun.get(key) || 0;
        if (Date.now() - lastRun < throttleMs) return;
    }
    try {
        const now = new Date();
        const night = isNightShift(now);

        const usersQuery = targetUserId
            ? { rows: [{ id: targetUserId }] }
            : await pool.query('SELECT DISTINCT "userId" AS id FROM operators WHERE "userId" IS NOT NULL');

        const userIds = usersQuery.rows.map(u => u.id);
        if (!userIds.includes(1)) userIds.push(1);

        for (const uId of userIds) {
            await applyMorningShiftAttendanceRule(uId, now);

            if (night) {
                const nightOp = await getNightOperator(uId);
                if (!nightOp || !nightOp.name) continue;

                // 1. Aloca automaticamente o operador do período noturno em todas as máquinas de corte ativas / routers
                await pool.query(
                    `UPDATE routers 
                     SET operator_name = $1 
                     WHERE "userId" = $2 
                       AND (operator_name IS NULL OR LOWER(operator_name) != LOWER($1))`,
                    [nightOp.name, uId]
                );

                // 2. Vincula qualquer job que iniciou ou está rodando no período noturno ao operador noturno
                await pool.query(
                    `UPDATE jobs 
                     SET operator_name = $1 
                     WHERE "userId" = $2 
                       AND (
                         EXTRACT(HOUR FROM (start_time AT TIME ZONE 'America/Sao_Paulo')) >= 22 
                         OR EXTRACT(HOUR FROM (start_time AT TIME ZONE 'America/Sao_Paulo')) < 6
                       )
                       AND (operator_name IS NULL OR LOWER(operator_name) != LOWER($1))`,
                    [nightOp.name, uId]
                );

                // 3. Atualiza o status do operador noturno para disponível e alocado nas máquinas (se cadastrado)
                if (nightOp.id) {
                    await pool.query(
                        `UPDATE operators 
                         SET status = 'disponivel', location = '⚙️ Routers CNC (Turno Noite)' 
                         WHERE id = $1`,
                        [nightOp.id]
                    );
                }

                // 4. Marca operadores diurnos como ausentes/fora do turno durante a madrugada
                await pool.query(
                    `UPDATE operators 
                     SET status = 'ausente', location = 'Fora do Turno' 
                     WHERE "userId" = $1 AND LOWER(shift) != 'noite' AND status = 'disponivel'`,
                    [uId]
                );
            } else {
                // Período Diurno (06:00 às 21:59)
                const dayOp = await getDayOperator(uId);
                const nightOp = await getNightOperator(uId);
                if (dayOp && dayOp.name && nightOp && nightOp.name) {
                    // Transfere as máquinas de volta para o operador diurno se ainda estiverem com o da noite
                    await pool.query(
                        `UPDATE routers 
                         SET operator_name = $1 
                         WHERE "userId" = $2 AND LOWER(operator_name) = LOWER($3)`,
                        [dayOp.name, uId, nightOp.name]
                    );

                    // Coloca o operador noturno como fora do turno (se cadastrado)
                    if (nightOp.id) {
                        await pool.query(
                            `UPDATE operators 
                             SET status = 'ausente', location = 'Fora do Turno (Turno Noturno)' 
                             WHERE id = $1 AND status = 'disponivel'`,
                            [nightOp.id]
                        );
                    }
                }
            }
        }
        lastShiftRuleRun.set(key, Date.now());
    } catch (err) {
        console.error('Erro em applyShiftAllocationRule:', err);
    }
}

module.exports = {
    MORNING_SHIFT_START_HOUR,
    MORNING_SHIFT_END_HOUR,
    AUTO_CHECKIN_NOTE,
    AUTO_CHECKOUT_NOTE,
    getSaoPauloParts,
    makeSaoPauloIso,
    isMorningShiftOperator,
    isNightShift,
    getNightOperator,
    getDayOperator,
    applyMorningShiftAttendanceRule,
    applyShiftAllocationRule
};
