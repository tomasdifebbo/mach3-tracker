const test = require('node:test');
const assert = require('node:assert/strict');

const pool = require('../db/pool');
const { DEFAULT_PLAN_FEATURES, getEffectiveFeatures } = require('../config/constants');
const { normalizeStr, matchKanbanTitle, autoSyncKanban } = require('../services/kanbanSyncService');
const {
    isNightShift,
    isMorningShiftOperator,
    getNightOperator,
    getDayOperator,
    applyShiftAllocationRule,
    applyMorningShiftAttendanceRule,
    AUTO_CHECKIN_NOTE,
    AUTO_CHECKOUT_NOTE
} = require('../services/shiftService');
const { isGenericFolderSegment, resolveProjectFolder, sanitizeMach3Timestamp } = require('../services/jobFolderService');

test('getEffectiveFeatures merges overrides safely and handles invalid JSON', () => {
    assert.deepEqual(getEffectiveFeatures('starter', null), DEFAULT_PLAN_FEATURES.starter);
    assert.deepEqual(getEffectiveFeatures('unknown_plan', null), DEFAULT_PLAN_FEATURES.starter);

    const withOverride = getEffectiveFeatures('starter', JSON.stringify({ encarregado: true, m2_calculation: true }));
    assert.equal(withOverride.encarregado, true);
    assert.equal(withOverride.m2_calculation, true);
    assert.equal(withOverride.dashboard, true);

    const corruptOverride = getEffectiveFeatures('pro', '{invalid-json');
    assert.deepEqual(corruptOverride, DEFAULT_PLAN_FEATURES.pro);
});

test('kanbanSyncService matches G-code files cleanly without generic false positives', () => {
    assert.equal(normalizeStr('Peça Ação #10.txt'), 'peca acao 10');

    assert.equal(matchKanbanTitle('Fachada Hogwarts.txt', '2640', 'Fachada Hogwarts'), true);
    assert.equal(matchKanbanTitle('chapa 2 MDF 9MM VETOR LOGO TARTARUGA e4mm.txt', 'GERAL', 'chapa 2 MDF 9MM VETOR LOGO TARTARUGA e4mm'), true);

    // Generic G-Code must NOT steal a specific card containing extra distinguishing keywords
    assert.equal(matchKanbanTitle('mdf 9mm.txt', '', 'chapa 2 MDF 9MM VETOR LOGO TARTARUGA e4mm'), false);
    assert.equal(matchKanbanTitle('corte.txt', '', ''), false);
});

test('autoSyncKanban promotes matching todo card and completes prior active card on same machine', async (t) => {
    const origQuery = pool.query.bind(pool);
    const executed = [];

    pool.query = async (sql, params = []) => {
        executed.push({ sql, params });
        if (sql.startsWith('SELECT * FROM kanban_tasks')) {
            return {
                rows: [
                    { id: 10, title: 'Frente Loja XPTO', machine: 'Router Central', column_id: 'todo' },
                    { id: 11, title: 'Servico Anterior Antigo', machine: 'Router Central', column_id: 'doing' }
                ]
            };
        }
        return { rows: [], rowCount: 1 };
    };
    t.after(() => { pool.query = origQuery; });

    await autoSyncKanban(1, 'Frente Loja XPTO.txt', 'Clientes', 'Router Central', 'doing', 'Tomas');

    const updatesToDoing = executed.filter(q => q.sql.includes('UPDATE kanban_tasks SET column_id = $1, machine'));
    const updatesToDone = executed.filter(q => q.sql.includes('UPDATE kanban_tasks SET column_id = $1 WHERE id = $2'));
    assert.equal(updatesToDoing.length, 1);
    assert.equal(updatesToDoing[0].params[3], 10);
    assert.equal(updatesToDone.length, 1);
    assert.equal(updatesToDone[0].params[1], 11);
});

test('autoSyncKanban creates a new doing card when unmatched', async (t) => {
    const origQuery = pool.query.bind(pool);
    const inserts = [];

    pool.query = async (sql, params = []) => {
        if (sql.startsWith('SELECT * FROM kanban_tasks')) {
            return { rows: [] };
        }
        if (sql.includes('INSERT INTO kanban_tasks')) {
            inserts.push(params);
        }
        return { rows: [], rowCount: 1 };
    };
    t.after(() => { pool.query = origQuery; });

    await autoSyncKanban(7, 'PECA_NOVA_123.txt', 'Stand', 'Router 2', 'doing', 'Brenno');

    assert.equal(inserts.length, 1);
    assert.equal(inserts[0][0], 'PECA_NOVA_123.txt');
    assert.equal(inserts[0][1], 'Router 2');
    assert.equal(inserts[0][2], 'Brenno');
    assert.equal(inserts[0][5], 'doing');
    assert.equal(inserts[0][6], 7);
});

test('shiftService.isNightShift applies America/Sao_Paulo 22:00-05:59 night rule', () => {
    assert.equal(isNightShift(new Date('2026-06-15T21:59:00-03:00')), false);
    assert.equal(isNightShift(new Date('2026-06-15T22:00:00-03:00')), true);
    assert.equal(isNightShift(new Date('2026-06-16T03:30:00-03:00')), true);
    assert.equal(isNightShift(new Date('2026-06-16T05:59:00-03:00')), true);
    assert.equal(isNightShift(new Date('2026-06-16T06:00:00-03:00')), false);
});

test('shiftService resolves configured tenant operators and falls back safely without personal defaults', async () => {
    const origQuery = pool.query.bind(pool);
    const queriesExecuted = [];

    try {
        pool.query = async (sql) => {
            if (sql.includes('FROM operators')) return { rows: [] };
            if (sql.includes('FROM users')) {
                if (sql.includes('default_night_operator')) return { rows: [{ op_name: 'Carlos Noite' }] };
                if (sql.includes('default_day_operator')) return { rows: [{ op_name: 'Ana Dia' }] };
            }
            throw new Error(`Unexpected SQL: ${sql}`);
        };

        const nightConfigured = await getNightOperator(7);
        assert.deepEqual(nightConfigured, { id: null, name: 'Carlos Noite' });

        const dayConfigured = await getDayOperator(7);
        assert.deepEqual(dayConfigured, { id: null, name: 'Ana Dia' });

        pool.query = async (sql) => {
            queriesExecuted.push(sql);
            return { rows: [] };
        };

        const nightFallback = await getNightOperator(99);
        assert.deepEqual(nightFallback, { id: null, name: 'Operador Noite' });

        const dayFallback = await getDayOperator(99);
        assert.deepEqual(dayFallback, { id: null, name: 'Operador' });

        // Regardless of day/night shift, missing operator row (id === null) must NOT run UPDATE operators WHERE id = $1
        queriesExecuted.length = 0;
        await applyShiftAllocationRule(99);
        assert.equal(queriesExecuted.some(sql => /UPDATE\s+operators\b[\s\S]*WHERE\s+id\s*=/i.test(sql)), false);
    } finally {
        pool.query = origQuery;
    }
});

test('jobFolderService ignores cod/isopor generic segments and sanitizes broken CMOS dates', () => {
    assert.equal(isGenericFolderSegment('cod'), true);
    assert.equal(isGenericFolderSegment('COD'), true);
    assert.equal(isGenericFolderSegment('ISOPOR'), true);
    assert.equal(isGenericFolderSegment('ARCO VITRAL'), false);

    assert.equal(
        resolveProjectFolder(
            'cod',
            '\\\\TOMAS\\arquivos 2024\\ARQUIVOS 2026\\router\\2640  - EXPRESSO HOGWARTS CCXP\\ROUTER\\GRANDE HALL\\ARCO VITRAL\\ISOPOR\\cod\\2 pvc100mm b10mm.txt'
        ),
        'ARCO VITRAL'
    );
    assert.equal(
        resolveProjectFolder(
            'Router Central | GRANDE HALL | ARCO VITRAL | cod',
            'E:\\ARQUIVOS 2026\\ROUTER\\GRANDE HALL\\ARCO VITRAL\\ISOPOR\\cod\\chapa1.txt'
        ),
        'ARCO VITRAL'
    );
    assert.equal(
        resolveProjectFolder(
            'COD',
            '\\\\TOMAS\\arquivos 2024\\ARQUIVOS 2026\\router\\2663A e B - PINGUINS HELLA REVESTIDOS\\ROUTER\\ISOPOR\\COD\\1PVC 100mm b10.txt'
        ),
        '2663A e B - PINGUINS HELLA REVESTIDOS'
    );

    const fallbackNow = new Date('2026-11-22T12:35:00Z');
    const fixedPast = sanitizeMach3Timestamp('2002-01-01T00:16:19-03:00', { fallbackDate: fallbackNow });
    assert.equal(fixedPast.toISOString(), fallbackNow.toISOString());

    const startDt = new Date('2026-11-22T12:00:00Z');
    const fixedEnd = sanitizeMach3Timestamp('2002-01-01T01:35:00-03:00', { minBoundDate: startDt, fallbackDate: fallbackNow });
    assert.equal(fixedEnd.toISOString(), fallbackNow.toISOString());

    const validDt = sanitizeMach3Timestamp('2026-11-22T12:15:00Z', { minBoundDate: startDt, fallbackDate: fallbackNow });
    assert.equal(validDt.toISOString(), '2026-11-22T12:15:00.000Z');
});

test('executeReportCycle does not mark sent when SMTP is absent and does not overwrite last_daily_report_at on idle trigger', async () => {
    const { executeReportCycle } = require('../services/reportService');
    const origQuery = pool.query;
    const origUser = process.env.EMAIL_USER;
    const origPass = process.env.EMAIL_PASS;
    delete process.env.EMAIL_USER;
    delete process.env.EMAIL_PASS;

    const executedSql = [];
    try {
        pool.query = async (sql) => {
            executedSql.push(sql);
            if (sql.includes('FROM users WHERE id = $1')) {
                return {
                    rows: [{
                        id: 77,
                        email: 'owner@teste.com',
                        report_email: 'owner@teste.com',
                        costPerHour: 50,
                        plannedHours: 8,
                        company_legal_name: 'Oficina Teste'
                    }]
                };
            }
            return { rows: [] };
        };

        const res = await executeReportCycle(77, { triggerType: 'idle' });
        assert.equal(res.emailSent, false);
        assert.equal(res.smtpConfigured, false);
        assert.ok(res.sendError);
        assert.equal(executedSql.some(s => s.includes('last_daily_report_at')), false);
        assert.equal(executedSql.some(s => s.includes('last_idle_alert_at')), true);
    } finally {
        pool.query = origQuery;
        if (origUser !== undefined) process.env.EMAIL_USER = origUser;
        if (origPass !== undefined) process.env.EMAIL_PASS = origPass;
    }
});

test('applyMorningShiftAttendanceRule auto-checks-in morning shift at 08:00 and checks-out at 19:00 without overriding falta or early exit', async () => {
    const origQuery = pool.query;
    const updates = [];
    const inserts = [];

    try {
        assert.equal(isMorningShiftOperator('Manhã'), true);
        assert.equal(isMorningShiftOperator('manha'), true);
        assert.equal(isMorningShiftOperator('Noite'), false);
        assert.equal(isMorningShiftOperator('Tarde'), false);

        // Scenario 1: 08:05 BRT — op 1 has no log today (should auto check-in at 08:00);
        // op 2 was already marked falta today at 08:00 (must NOT be overridden).
        const at0805 = new Date('2026-12-09T08:05:00-03:00');
        const expected0800Iso = new Date('2026-12-09T08:00:00-03:00').toISOString();

        pool.query = async (sql, params = []) => {
            if (sql.includes('FROM operators') && sql.includes('"userId" = $1')) {
                return {
                    rows: [
                        { id: 1, name: 'Italo', shift: 'Manhã', status: 'fim_expediente', location: 'Fim de Expediente (19:00)' },
                        { id: 2, name: 'Tomas', shift: 'Manhã', status: 'falta', location: 'Falta' },
                        { id: 7, name: 'Brenno', shift: 'Noite', status: 'ausente', location: 'Fora do Turno' }
                    ]
                };
            }
            if (sql.includes('FROM operator_time_logs') && sql.includes('start_time >= $3')) {
                const opId = params[1];
                if (opId === 1) return { rows: [] };
                if (opId === 2) return { rows: [{ id: 500, status: 'falta', start_time: expected0800Iso }] };
                return { rows: [] };
            }
            if (sql.includes('FROM operator_time_logs') && sql.includes('end_time IS NULL')) {
                return { rows: [] };
            }
            if (sql.startsWith('UPDATE operators')) {
                updates.push({ sql, params });
                return { rows: [], rowCount: 1 };
            }
            if (sql.startsWith('INSERT INTO operator_time_logs')) {
                inserts.push({ sql, params });
                return { rows: [{ id: 999 }], rowCount: 1 };
            }
            return { rows: [], rowCount: 0 };
        };

        await applyMorningShiftAttendanceRule(1, at0805);

        assert.equal(updates.length, 1);
        assert.equal(updates[0].params[0], 'disponivel');
        assert.equal(updates[0].params[2], 1);
        assert.equal(inserts.length, 1);
        assert.equal(inserts[0].params[1], 1);
        assert.equal(inserts[0].params[3], 'disponivel');
        assert.equal(inserts[0].params[5], expected0800Iso);
        assert.equal(inserts[0].params[6], AUTO_CHECKIN_NOTE);

        // Scenario 2: 19:05 BRT — op 1 is still disponivel (should auto check-out at 19:00);
        // op 2 already exited early at 18:00 (fim_expediente) and op 3 was falta (both untouched).
        updates.length = 0;
        inserts.length = 0;
        const closedLogs = [];
        const at1905 = new Date('2026-12-09T19:05:00-03:00');
        const expected1900Iso = new Date('2026-12-09T19:00:00-03:00').toISOString();

        pool.query = async (sql, params = []) => {
            if (sql.includes('FROM operators') && sql.includes('"userId" = $1')) {
                return {
                    rows: [
                        { id: 1, name: 'Italo', shift: 'Manhã', status: 'disponivel', location: 'Na Fábrica' },
                        { id: 2, name: 'Tomas', shift: 'Manhã', status: 'fim_expediente', location: 'Fim de Expediente' },
                        { id: 3, name: 'Brenno Dia', shift: 'Manhã', status: 'falta', location: 'Falta' }
                    ]
                };
            }
            if (sql.includes('FROM operator_time_logs') && sql.includes('start_time >= $3')) {
                return { rows: [] };
            }
            if (sql.includes('FROM operator_time_logs') && sql.includes('end_time IS NULL')) {
                if (params[1] === 1) {
                    return { rows: [{ id: 801, start_time: expected0800Iso, status: 'disponivel', job_id: null }] };
                }
                return { rows: [] };
            }
            if (sql.startsWith('UPDATE operator_time_logs SET end_time')) {
                closedLogs.push(params);
                return { rows: [], rowCount: 1 };
            }
            if (sql.startsWith('UPDATE operators')) {
                updates.push({ sql, params });
                return { rows: [], rowCount: 1 };
            }
            if (sql.startsWith('INSERT INTO operator_time_logs')) {
                inserts.push({ sql, params });
                return { rows: [{ id: 1000 }], rowCount: 1 };
            }
            return { rows: [], rowCount: 0 };
        };

        await applyMorningShiftAttendanceRule(1, at1905);

        assert.equal(closedLogs.length, 1);
        assert.equal(closedLogs[0][0], expected1900Iso);
        assert.equal(closedLogs[0][1], 660); // 08:00 -> 19:00 = 11h = 660 min
        assert.equal(updates.length, 1);
        assert.equal(updates[0].params[0], 'fim_expediente');
        assert.equal(updates[0].params[2], 1);
        assert.equal(inserts.length, 1);
        assert.equal(inserts[0].params[3], 'fim_expediente');
        assert.equal(inserts[0].params[5], expected1900Iso);
        assert.equal(inserts[0].params[6], AUTO_CHECKOUT_NOTE);
    } finally {
        pool.query = origQuery;
    }
});
