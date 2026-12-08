const { PORT } = require('./config/constants');
const pool = require('./db/pool');
const { initDb } = require('./db/initDb');
const { applyShiftAllocationRule } = require('./services/shiftService');
const { executeReportCycle } = require('./services/reportService');
const { autoSyncKanban } = require('./services/kanbanSyncService');
const { createApp } = require('./app');
const RuidaMonitor = require('./ruida_monitor');

const port = PORT;

process.on('uncaughtException', (err) => {
    console.error('[UNCAUGHT EXCEPTION PREVENTED CRASH]:', err.message);
});

process.on('unhandledRejection', (reason) => {
    console.error('[UNHANDLED REJECTION PREVENTED CRASH]:', reason ? (reason.message || reason) : 'desconhecido');
});

const app = createApp();

initDb().then(() => {
    try {
        const ruida = new RuidaMonitor(pool, autoSyncKanban);
        ruida.start();
    } catch (err) {
        console.error('[RUIDA MONITOR START ERROR]', err);
    }
});

// Automated Report & Machine Alert Scheduler (runs every 60s)
setInterval(async () => {
    try {
        // Regra contínua de alocação de turno nas máquinas (Período Noturno após as 22h / Diurno às 06h)
        await applyShiftAllocationRule().catch(e => console.error('[SHIFT ALLOCATION RULE ERROR]', e));

        const now = new Date();
        const spParts = new Intl.DateTimeFormat('en-US', {
            timeZone: 'America/Sao_Paulo',
            weekday: 'short',
            hour: 'numeric',
            minute: 'numeric',
            hour12: false
        }).formatToParts(now);

        const weekday = spParts.find(p => p.type === 'weekday')?.value || '';
        const rawHours = Number(spParts.find(p => p.type === 'hour')?.value || 0);
        const hours = rawHours === 24 ? 0 : rawHours;
        const minutes = Number(spParts.find(p => p.type === 'minute')?.value || 0);
        const hasGlobalSmtp = Boolean((process.env.EMAIL_USER || '').trim() && (process.env.EMAIL_PASS || '').trim());

        // Daily 18:00 Report (dispara a partir das 18:00 BRT uma vez por dia, sem depender do minuto exato)
        if (hours >= 18 && hours < 24) {
            const usersForDaily = (await pool.query(
                `SELECT id, smtp_user, smtp_pass FROM users 
                 WHERE daily_report = true 
                   AND (last_daily_report_at IS NULL 
                        OR (last_daily_report_at AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo')::date < (NOW() AT TIME ZONE 'America/Sao_Paulo')::date)`
            )).rows;

            for (const u of usersForDaily) {
                if (!hasGlobalSmtp && !(u.smtp_user && u.smtp_pass)) continue;
                console.log(`[SCHEDULED AUTOMATION] Triggering 18:00 daily report for user #${u.id}`);
                await executeReportCycle(u.id, { triggerType: 'daily' }).catch(e => console.error(`[DAILY REPORT ERROR user #${u.id}]`, e));
            }
        }

        // Weekly Report (segundas-feiras a partir das 18:00 BRT)
        if (weekday === 'Mon' && hours >= 18 && hours < 24) {
            const usersForWeekly = (await pool.query(
                `SELECT id, smtp_user, smtp_pass FROM users 
                 WHERE weekly_report = true 
                   AND (last_weekly_report_at IS NULL 
                        OR (last_weekly_report_at AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo')::date < (NOW() AT TIME ZONE 'America/Sao_Paulo')::date)`
            )).rows;

            for (const u of usersForWeekly) {
                if (!hasGlobalSmtp && !(u.smtp_user && u.smtp_pass)) continue;
                console.log(`[SCHEDULED AUTOMATION] Triggering weekly report for user #${u.id}`);
                await executeReportCycle(u.id, { period: 'week', days: 7, weekly: true, triggerType: 'weekly' }).catch(e => console.error(`[WEEKLY REPORT ERROR user #${u.id}]`, e));
            }
        }

        // Idle Machine Alert check (every 30 minutes, throttled to 2 hours between dispatches)
        if (minutes === 0 || minutes === 30) {
            const usersForIdle = (await pool.query(
                `SELECT id, smtp_user, smtp_pass FROM users 
                 WHERE idle_alert = true 
                   AND (last_idle_alert_at IS NULL OR last_idle_alert_at < NOW() - INTERVAL '2 HOURS')`
            )).rows;

            for (const u of usersForIdle) {
                if (!hasGlobalSmtp && !(u.smtp_user && u.smtp_pass)) continue;
                const routers = (await pool.query('SELECT * FROM routers WHERE "userId" = $1', [u.id])).rows;
                let hasIdleMachine = false;
                for (const r of routers) {
                    const lastJob = (await pool.query('SELECT * FROM jobs WHERE ("userId" = $1) AND (router_name ILIKE $2) ORDER BY id DESC LIMIT 1', [u.id, `%${r.name}%`])).rows[0];
                    if (lastJob) {
                        const t = new Date(lastJob.end_time || lastJob.start_time);
                        if (!isNaN(t.getTime()) && (now.getTime() - t.getTime()) >= 60 * 60 * 1000) {
                            hasIdleMachine = true;
                            break;
                        }
                    } else {
                        hasIdleMachine = true;
                        break;
                    }
                }

                if (hasIdleMachine) {
                    console.log(`[SCHEDULED AUTOMATION] Idle machine detected for user #${u.id}. Dispatching alert.`);
                    await executeReportCycle(u.id, { triggerType: 'idle' }).catch(e => console.error(`[IDLE ALERT ERROR user #${u.id}]`, e));
                }
            }
        }
    } catch (schedErr) {
        console.error('[SCHEDULER ERROR]', schedErr);
    }
}, 60000);

app.listen(port, '0.0.0.0', () => {
    console.log(`Premium Server (PostgreSQL) running on port ${port}`);
});
